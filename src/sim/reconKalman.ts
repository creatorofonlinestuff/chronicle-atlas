/**
 * Discrete Kalman filter for fog-of-war reconnaissance.
 *
 * State: [lon, lat, vLon, vLat] with a constant-velocity transition. Recon
 * actions and archival dispatches arrive as noisy position measurements with
 * different variance. Each innovation is scored by its Mahalanobis distance:
 * far contacts are treated as deception decoys, gated out, and reported with a
 * Bayesian decoy posterior instead of corrupting the estimate.
 *
 * The 95% confidence ellipse comes from the 2x2 position block:
 *   k = -2 ln(1 - p),  semi-axis = sqrt(k * eigenvalue).
 */

import type { ArchivalSource } from '../data/sources';
import type { Scenario } from '../data/types';
import { Pcg64, sha256Hex } from './merkleTimeline';

export type Matrix = number[][];

export function identity(size: number): Matrix {
  return Array.from({ length: size }, (_, i) => Array.from({ length: size }, (_, j) => (i === j ? 1 : 0)));
}

export function zeros(size: number): Matrix {
  return Array.from({ length: size }, () => new Array<number>(size).fill(0));
}

export function transpose(a: Matrix): Matrix {
  if (a.length === 0) return [];
  return a[0].map((_, j) => a.map((row) => row[j]));
}

export function matMul(a: Matrix, b: Matrix): Matrix {
  if (a.length === 0 || b.length === 0) return [];
  if (a[0].length !== b.length) throw new Error('matrix dimensions do not multiply');
  return a.map((row) =>
    b[0].map((_, j) => row.reduce((sum, value, k) => sum + value * b[k][j], 0)),
  );
}

export function matVec(a: Matrix, v: number[]): number[] {
  if (a.length === 0) return [];
  if (a[0].length !== v.length) throw new Error('matrix and vector dimensions differ');
  return a.map((row) => row.reduce((sum, value, j) => sum + value * v[j], 0));
}

export function addMat(a: Matrix, b: Matrix): Matrix {
  return a.map((row, i) => row.map((value, j) => value + b[i][j]));
}

export function subMat(a: Matrix, b: Matrix): Matrix {
  return a.map((row, i) => row.map((value, j) => value - b[i][j]));
}

export function scaleMat(a: Matrix, scalar: number): Matrix {
  return a.map((row) => row.map((value) => value * scalar));
}

export function diag(values: number[]): Matrix {
  return Array.from({ length: values.length }, (_, i) =>
    Array.from({ length: values.length }, (_, j) => (i === j ? values[i] : 0)),
  );
}

/** Gauss-Jordan inverse with partial pivoting. */
export function invert(a: Matrix): Matrix {
  const n = a.length;
  if (n === 0 || a.some((row) => row.length !== n)) throw new Error('inverse needs a square matrix');
  const work = a.map((row, i) => [...row, ...identity(n)[i]]);
  for (let column = 0; column < n; column++) {
    let pivot = column;
    for (let row = column + 1; row < n; row++) {
      if (Math.abs(work[row][column]) > Math.abs(work[pivot][column])) pivot = row;
    }
    if (Math.abs(work[pivot][column]) < 1e-12) throw new Error('matrix is singular');
    [work[column], work[pivot]] = [work[pivot], work[column]];
    const divisor = work[column][column];
    for (let j = 0; j < 2 * n; j++) work[column][j] /= divisor;
    for (let row = 0; row < n; row++) {
      if (row === column) continue;
      const factor = work[row][column];
      if (factor === 0) continue;
      for (let j = 0; j < 2 * n; j++) work[row][j] -= factor * work[column][j];
    }
  }
  return work.map((row) => row.slice(n));
}

export interface KalmanState {
  mean: number[];
  covariance: Matrix;
}

export interface MeasurementUpdate {
  state: KalmanState;
  innovation: number[];
  innovationCovariance: Matrix;
  gain: Matrix;
  mahalanobis: number;
}

function symmetrise(matrix: Matrix): Matrix {
  return matrix.map((row, i) => row.map((value, j) => (value + matrix[j][i]) / 2));
}

/** x' = Fx, P' = FPFᵀ + Q. */
export function predict(state: KalmanState, transition: Matrix, processNoise: Matrix): KalmanState {
  const mean = matVec(transition, state.mean);
  const covariance = addMat(
    matMul(transition, matMul(state.covariance, transpose(transition))),
    processNoise,
  );
  return { mean, covariance: symmetrise(covariance) };
}

/** Standard Kalman update in Joseph form for numerical stability. */
export function update(state: KalmanState, measurement: number[], H: Matrix, R: Matrix): MeasurementUpdate {
  if (measurement.length !== H.length) throw new Error('measurement and observation matrix disagree');
  const n = state.mean.length;
  const innovation = measurement.map((value, i) => value - matVec(H, state.mean)[i]);
  const HT = transpose(H);
  const S = addMat(matMul(H, matMul(state.covariance, HT)), R);
  const SInv = invert(S);
  const K = matMul(matMul(state.covariance, HT), SInv);
  const mean = state.mean.map(
    (value, i) => value + K[i].reduce((sum, kij, j) => sum + kij * innovation[j], 0),
  );
  const IKH = subMat(identity(n), matMul(K, H));
  const covariance = addMat(
    matMul(IKH, matMul(state.covariance, transpose(IKH))),
    matMul(K, matMul(R, transpose(K))),
  );
  const mahalanobis = innovation.reduce(
    (sum, value, i) => sum + value * SInv[i].reduce((inner, sij, j) => inner + sij * innovation[j], 0),
    0,
  );
  return {
    state: { mean, covariance: symmetrise(covariance) },
    innovation,
    innovationCovariance: S,
    gain: K,
    mahalanobis,
  };
}

/** 2-degree-of-freedom chi-square quantile: k = -2 ln(1 - p). */
export function chiSquare2(confidence: number): number {
  const p = Math.min(1 - 1e-9, Math.max(1e-9, confidence));
  return -2 * Math.log(1 - p);
}

export interface ConfidenceEllipse {
  center: [number, number];
  semiMajor: number;
  semiMinor: number;
  /** Degrees, direction of the major axis. */
  angle: number;
  area: number;
  confidence: number;
  chiSquare: number;
}

/** Bayesian confidence ellipse from the position block of the covariance. */
export function confidenceEllipse(state: KalmanState, confidence = 0.95): ConfidenceEllipse {
  if (state.mean.length < 2) throw new Error('an ellipse needs a 2D position');
  const a = state.covariance[0][0];
  const b = (state.covariance[0][1] + state.covariance[1][0]) / 2;
  const c = state.covariance[1][1];
  const trace = a + c;
  const root = Math.sqrt(Math.max(0, ((a - c) / 2) ** 2 + b * b));
  const lambdaMajor = Math.max(0, trace / 2 + root);
  const lambdaMinor = Math.max(0, trace / 2 - root);
  const chi = chiSquare2(confidence);
  const angle = (0.5 * Math.atan2(2 * b, a - c) * 180) / Math.PI;
  return {
    center: [state.mean[0], state.mean[1]],
    semiMajor: Math.sqrt(chi * lambdaMajor),
    semiMinor: Math.sqrt(chi * lambdaMinor),
    angle,
    area: Math.PI * chi * Math.sqrt(Math.max(0, lambdaMajor * lambdaMinor)),
    confidence,
    chiSquare: chi,
  };
}

/** Closed lon/lat ring for the ellipse, suitable for a GeoJSON polygon. */
export function ellipsePolygon(ellipse: ConfidenceEllipse, points = 48): [number, number][] {
  const ring: [number, number][] = [];
  const radians = (ellipse.angle * Math.PI) / 180;
  const cosA = Math.cos(radians);
  const sinA = Math.sin(radians);
  for (let i = 0; i <= points; i++) {
    const t = (i / points) * Math.PI * 2;
    const x = ellipse.semiMajor * Math.cos(t);
    const y = ellipse.semiMinor * Math.sin(t);
    ring.push([ellipse.center[0] + x * cosA - y * sinA, ellipse.center[1] + x * sinA + y * cosA]);
  }
  return ring;
}

/**
 * Posterior probability that a contact is a decoy given its Mahalanobis
 * distance. The true-target likelihood is exp(-d²/2); decoys are uniform in
 * the search area, so their likelihood is flat and only the prior matters.
 */
export function decoyPosterior(mahalanobis: number, decoyPrior = 0.2): number {
  const prior = Math.min(1 - 1e-9, Math.max(1e-9, decoyPrior));
  const trueLikelihood = Math.exp(-0.5 * Math.max(0, mahalanobis));
  return prior / (prior + (1 - prior) * trueLikelihood);
}

/** True when a contact is outside the chi-square gate (likely a decoy). */
export function gateMeasurement(mahalanobis: number, confidence = 0.99): boolean {
  return mahalanobis > chiSquare2(confidence);
}

export type ReconSource = 'recon' | 'archive';

export interface ReconContact {
  id: string;
  source: ReconSource;
  z: [number, number];
  variance: number;
  label?: string;
  year?: number;
}

export interface ReconOptions {
  dt?: number;
  processNoise?: number;
  velocityNoise?: number;
  decoyPrior?: number;
  gateConfidence?: number;
  ellipseConfidence?: number;
}

export interface ReconStep {
  contact: ReconContact;
  state: KalmanState;
  ellipse: ConfidenceEllipse;
  mahalanobis: number;
  decoyProbability: number;
  gated: boolean;
  accepted: boolean;
}

export interface ReconSession {
  state: KalmanState;
  epoch: number;
  accepted: number;
  gated: number;
  history: ReconStep[];
}

export function initialRecon(center: [number, number], spread = 2.5): KalmanState {
  return {
    mean: [center[0], center[1], 0, 0],
    covariance: diag([spread * spread, spread * spread, 0.4, 0.4]),
  };
}

export function createReconSession(center: [number, number]): ReconSession {
  return { state: initialRecon(center), epoch: 0, accepted: 0, gated: 0, history: [] };
}

const OBSERVATION: Matrix = [
  [1, 0, 0, 0],
  [0, 1, 0, 0],
];

/** Fuse one contact into the session; gated decoys leave the mean untouched. */
export function fuseContact(session: ReconSession, contact: ReconContact, options: ReconOptions = {}): ReconSession {
  if (!Number.isFinite(contact.variance) || contact.variance <= 0) {
    throw new Error('contact variance must be positive');
  }
  const dt = Math.max(1e-6, options.dt ?? 1);
  const processNoise = Math.max(0, options.processNoise ?? 0.04);
  const velocityNoise = Math.max(0, options.velocityNoise ?? 0.01);
  const transition: Matrix = [
    [1, 0, dt, 0],
    [0, 1, 0, dt],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ];
  const Q = diag([processNoise, processNoise, velocityNoise, velocityNoise]);
  const R = diag([contact.variance, contact.variance]);
  const predicted = predict(session.state, transition, Q);
  const measurement = update(predicted, contact.z, OBSERVATION, R);
  const decoyProbability = decoyPosterior(measurement.mahalanobis, options.decoyPrior ?? 0.2);
  const gated = gateMeasurement(measurement.mahalanobis, options.gateConfidence ?? 0.99);
  const accepted = !gated;
  const state = accepted ? measurement.state : predicted;
  const step: ReconStep = {
    contact,
    state,
    ellipse: confidenceEllipse(state, options.ellipseConfidence ?? 0.95),
    mahalanobis: measurement.mahalanobis,
    decoyProbability,
    gated,
    accepted,
  };
  return {
    state,
    epoch: session.epoch + 1,
    accepted: session.accepted + (accepted ? 1 : 0),
    gated: session.gated + (gated ? 1 : 0),
    history: [...session.history, step].slice(-60),
  };
}

export function fuseContacts(session: ReconSession, contacts: ReconContact[], options: ReconOptions = {}): ReconSession {
  return contacts.reduce((current, contact) => fuseContact(current, contact, options), session);
}

export type ReconActionId = 'patrol' | 'intercept' | 'archive';

export interface ReconAction {
  id: ReconActionId;
  label: string;
  variance: number;
  description: string;
}

export const RECON_ACTIONS: ReconAction[] = [
  { id: 'patrol', label: 'Coastal patrol', variance: 9, description: 'Wide sweep; moderate noise, covers the littoral.' },
  { id: 'intercept', label: 'Signal intercept', variance: 5, description: 'Precise bearing; tight variance around the contact.' },
  { id: 'archive', label: 'Archive cross-reference', variance: 16, description: 'Slow, noisy, but immune to jamming.' },
];

/** Hidden enemy concentration: the population-weighted hub centroid. */
export function reconTruth(scenario: Scenario): [number, number] {
  const total = scenario.hubs.reduce((sum, hub) => sum + Math.max(1, hub.basePop), 0);
  if (total <= 0 || scenario.hubs.length === 0) return [scenario.center[0], scenario.center[1]];
  const lon = scenario.hubs.reduce((sum, hub) => sum + hub.lon * Math.max(1, hub.basePop), 0) / total;
  const lat = scenario.hubs.reduce((sum, hub) => sum + hub.lat * Math.max(1, hub.basePop), 0) / total;
  return [lon, lat];
}

const actionIndex = (id: ReconActionId) => Math.max(0, RECON_ACTIONS.findIndex((action) => action.id === id));

/** Deterministic noisy observation of the hidden truth for a recon action. */
export function observeTruth(
  action: ReconActionId,
  truth: [number, number],
  seed: string | bigint | number,
): ReconContact {
  const definition = RECON_ACTIONS[actionIndex(action)];
  const rng = new Pcg64(seed, 0x0b5e + actionIndex(action));
  const sigma = Math.sqrt(definition.variance);
  return {
    id: `recon:${action}:${String(seed).slice(0, 24)}`,
    source: 'recon',
    z: [truth[0] + rng.normal() * sigma, truth[1] + rng.normal() * sigma],
    variance: definition.variance,
    label: definition.label,
  };
}

/**
 * Simulated archival bearing for a source. The position is a deterministic
 * editorial stand-in derived from the source id - it is not a georeference -
 * while the variance reflects the source kind's reliability.
 */
export function archivalContact(source: ArchivalSource, scenario: Scenario): ReconContact {
  const hash = sha256Hex(`${source.id}:${source.year}:${source.kind}`);
  const rng = new Pcg64(hash, 0x4a11);
  const spread = Math.max(1.5, Math.min(12, Math.hypot(scenario.range[1] - scenario.range[0], 40) / 18));
  const variance = source.kind === 'primary' ? 6 : source.kind === 'ledger' ? 10 : 16;
  return {
    id: `archive:${source.id}`,
    source: 'archive',
    z: [
      scenario.center[0] + (rng.next() - 0.5) * spread,
      scenario.center[1] + (rng.next() - 0.5) * spread,
    ],
    variance,
    label: source.title,
    year: source.year,
  };
}

export function fuseArchivalSource(
  session: ReconSession,
  source: ArchivalSource,
  scenario: Scenario,
  options: ReconOptions = {},
): ReconSession {
  return fuseContact(session, archivalContact(source, scenario), options);
}

/** Run one recon action against the hidden truth and fuse the observation. */
export function applyReconAction(
  session: ReconSession,
  action: ReconActionId,
  truth: [number, number],
  seed: string | bigint | number,
): ReconSession {
  return fuseContact(session, observeTruth(action, truth, seed));
}

/** Compact readout for the map and the strategy panel. */
export function reconReadout(session: ReconSession): {
  ellipse: ConfidenceEllipse;
  accepted: number;
  gated: number;
  last: ReconStep | null;
  decoyProbability: number;
} {
  const ellipse = confidenceEllipse(session.state, 0.95);
  const last = session.history[session.history.length - 1] ?? null;
  return {
    ellipse,
    accepted: session.accepted,
    gated: session.gated,
    last,
    decoyProbability: last?.decoyProbability ?? 0,
  };
}

export const RECON_EQUATIONS = {
  predict: 'x⁻ = Fx, P⁻ = FPFᵀ + Q',
  update: 'K = P⁻Hᵀ(HP⁻Hᵀ + R)⁻¹, x = x⁻ + K(z - Hx⁻)',
  joseph: 'P = (I-KH)P⁻(I-KH)ᵀ + KRKᵀ',
  gate: 'd² = νᵀS⁻¹ν > χ²₂(0.99) ⇒ decoy',
  ellipse: 'k = -2 ln(1-p), a = √(kλ₁), b = √(kλ₂)',
} as const;
