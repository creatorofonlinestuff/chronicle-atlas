import { describe, expect, it } from 'vitest';
import { ARCHIVAL_SOURCES } from '../data/sources';
import { SCENARIOS } from '../data/scenarios';
import {
  RECON_ACTIONS,
  archivalContact,
  chiSquare2,
  confidenceEllipse,
  createReconSession,
  decoyPosterior,
  diag,
  ellipsePolygon,
  fuseContact,
  fuseContacts,
  gateMeasurement,
  identity,
  initialRecon,
  invert,
  matMul,
  matVec,
  observeTruth,
  predict,
  reconReadout,
  reconTruth,
  transpose,
  update,
  type ReconContact,
} from './reconKalman';

const scenario = SCENARIOS[0];

const contact = (x: number, y: number, variance = 5): ReconContact => ({
  id: `c-${x}-${y}`,
  source: 'recon',
  z: [x, y],
  variance,
});

describe('matrix algebra', () => {
  it('multiplies, transposes and inverts', () => {
    const a = [
      [4, 7],
      [2, 6],
    ];
    const inverse = invert(a);
    const product = matMul(a, inverse);
    product.forEach((row, i) => row.forEach((value, j) => expect(value).toBeCloseTo(i === j ? 1 : 0, 12)));
    expect(transpose(a)).toEqual([
      [4, 2],
      [7, 6],
    ]);
    expect(matVec(a, [1, 2])).toEqual([18, 14]);
    expect(identity(2)).toEqual([
      [1, 0],
      [0, 1],
    ]);
    expect(() => invert([[1, 2], [2, 4]])).toThrow(/singular/);
  });
});

describe('Kalman predict/update', () => {
  const transition = [
    [1, 0, 1, 0],
    [0, 1, 0, 1],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ];
  const H = [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
  ];

  it('moves the mean and grows the covariance before a measurement', () => {
    const state = { mean: [1, 2, 0.5, -0.5], covariance: diag([1, 1, 0.1, 0.1]) };
    const predicted = predict(state, transition, diag([0.01, 0.01, 0.001, 0.001]));
    expect(predicted.mean[0]).toBeCloseTo(1.5, 12);
    expect(predicted.mean[1]).toBeCloseTo(1.5, 12);
    expect(predicted.covariance[0][0]).toBeGreaterThan(state.covariance[0][0]);
  });

  it('pulls toward the measurement and shrinks uncertainty', () => {
    const state = { mean: [0, 0, 0, 0], covariance: diag([4, 4, 1, 1]) };
    const result = update(state, [2, -1], H, diag([1, 1]));
    expect(result.state.mean[0]).toBeGreaterThan(0);
    expect(result.state.mean[0]).toBeLessThan(2);
    expect(result.state.mean[1]).toBeLessThan(0);
    expect(result.state.covariance[0][0]).toBeLessThan(4);
    expect(result.mahalanobis).toBeGreaterThan(0);
    const centred = update({ mean: [0, 0, 0, 0], covariance: diag([4, 4, 1, 1]) }, [0, 0], H, diag([1, 1]));
    expect(centred.mahalanobis).toBeCloseTo(0, 12);
  });
});

describe('confidence ellipses and deception', () => {
  it('uses the 2-DOF chi-square quantile', () => {
    expect(chiSquare2(0.95)).toBeCloseTo(5.9914645, 6);
    expect(chiSquare2(0.99)).toBeCloseTo(9.2103403, 6);
    expect(chiSquare2(0.5)).toBeCloseTo(1.3862943, 6);
  });

  it('derives axes, angle and area from the position covariance', () => {
    const axisAligned = confidenceEllipse({ mean: [10, 20, 0, 0], covariance: diag([4, 1, 1, 1]) }, 0.95);
    const k = chiSquare2(0.95);
    expect(axisAligned.center).toEqual([10, 20]);
    expect(axisAligned.semiMajor).toBeCloseTo(Math.sqrt(k * 4), 9);
    expect(axisAligned.semiMinor).toBeCloseTo(Math.sqrt(k * 1), 9);
    expect(axisAligned.angle).toBeCloseTo(0, 9);
    expect(axisAligned.area).toBeCloseTo(Math.PI * k * 2, 9);

    const rotated = confidenceEllipse(
      {
        mean: [0, 0, 0, 0],
        covariance: [
          [1, 1, 0, 0],
          [1, 1, 0, 0],
        ],
      },
      0.95,
    );
    expect(rotated.angle).toBeCloseTo(45, 6);
    expect(rotated.semiMinor).toBeCloseTo(0, 9);
  });

  it('builds a closed polygon ring', () => {
    const ellipse = confidenceEllipse({ mean: [5, 5, 0, 0], covariance: diag([1, 0.25, 1, 1]) }, 0.9);
    const ring = ellipsePolygon(ellipse, 16);
    expect(ring).toHaveLength(17);
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    for (const [x, y] of ring) {
      expect(Math.abs(x - 5)).toBeLessThanOrEqual(ellipse.semiMajor + 1e-9);
      expect(Math.abs(y - 5)).toBeLessThanOrEqual(ellipse.semiMajor + 1e-9);
    }
  });

  it('raises the decoy posterior with distance and gates outliers', () => {
    expect(decoyPosterior(0, 0.2)).toBeCloseTo(0.2, 9);
    expect(decoyPosterior(4, 0.2)).toBeGreaterThan(0.5);
    expect(decoyPosterior(40, 0.2)).toBeGreaterThan(0.999);
    expect(gateMeasurement(4, 0.99)).toBe(false);
    expect(gateMeasurement(12, 0.99)).toBe(true);
  });
});

describe('recon sessions', () => {
  it('tightens the ellipse as contacts arrive', () => {
    let session = createReconSession([80, 25]);
    const initialArea = reconReadout(session).ellipse.area;
    for (let i = 0; i < 8; i++) session = fuseContact(session, contact(80.4, 25.2));
    const finalArea = reconReadout(session).ellipse.area;
    expect(finalArea).toBeLessThan(initialArea * 0.3);
    expect(session.accepted).toBe(8);
    expect(session.gated).toBe(0);
    expect(session.epoch).toBe(8);
    expect(session.history).toHaveLength(8);
  });

  it('gates a distant decoy without moving the estimate', () => {
    const session = createReconSession([80, 25]);
    const next = fuseContact(session, contact(120, 60, 4));
    expect(next.gated).toBe(1);
    expect(next.accepted).toBe(0);
    expect(next.state.mean[0]).toBeCloseTo(80, 9);
    expect(next.state.mean[1]).toBeCloseTo(25, 9);
    expect(next.history[0].decoyProbability).toBeGreaterThan(0.9);
    expect(next.history[0].accepted).toBe(false);
  });

  it('counts every contact exactly once', () => {
    let session = createReconSession([80, 25]);
    session = fuseContacts(session, [contact(80.2, 25.1), contact(120, 60, 4), contact(80.1, 24.9), contact(-40, -10, 4)]);
    expect(session.epoch).toBe(4);
    expect(session.accepted + session.gated).toBe(4);
    expect(session.history).toHaveLength(4);
    expect(() => fuseContact(session, contact(0, 0, 0))).toThrow(/variance/);
  });

  it('rejects a non-positive variance', () => {
    expect(() => fuseContact(createReconSession([0, 0]), contact(0, 0, -1))).toThrow(/variance/);
  });
});

describe('intelligence sources', () => {
  it('places hidden truth at the population-weighted centroid', () => {
    const truth = reconTruth(scenario);
    expect(Number.isFinite(truth[0])).toBe(true);
    expect(Number.isFinite(truth[1])).toBe(true);
    const lons = scenario.hubs.map((hub) => hub.lon);
    expect(truth[0]).toBeGreaterThanOrEqual(Math.min(...lons));
    expect(truth[0]).toBeLessThanOrEqual(Math.max(...lons));
  });

  it('observes the truth deterministically through each action', () => {
    const truth = reconTruth(scenario);
    for (const action of RECON_ACTIONS) {
      const a = observeTruth(action.id, truth, 'seed');
      const b = observeTruth(action.id, truth, 'seed');
      const c = observeTruth(action.id, truth, 'other');
      expect(a).toEqual(b);
      expect(a.z).not.toEqual(c.z);
      expect(Math.abs(a.z[0] - truth[0])).toBeLessThan(Math.sqrt(action.variance) * 5);
      expect(a.variance).toBe(action.variance);
    }
  });

  it('derives deterministic archival bearings whose variance follows source kind', () => {
    const primary = ARCHIVAL_SOURCES.find((source) => source.kind === 'primary') as (typeof ARCHIVAL_SOURCES)[number];
    const debate = ARCHIVAL_SOURCES.find((source) => source.kind === 'debate') as (typeof ARCHIVAL_SOURCES)[number];
    const a = archivalContact(primary, scenario);
    const b = archivalContact(primary, scenario);
    const d = archivalContact(debate, scenario);
    expect(a).toEqual(b);
    expect(a.source).toBe('archive');
    expect(a.variance).toBeLessThan(d.variance);
    expect(initialRecon([0, 0]).covariance[0][0]).toBeGreaterThan(0);
  });
});
