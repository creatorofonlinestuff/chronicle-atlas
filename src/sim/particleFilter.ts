/**
 * Sequential Importance Resampling (SIR) particle filter for fog-of-war.
 *
 * The hidden enemy force is a point mass on the theater plane. A cloud of
 * weighted particles approximates its posterior:
 *
 *   predict:  xₜ⁽ⁱ⁾ ~ p(xₜ | xₜ₋₁⁽ⁱ⁾)            (Gaussian random walk)
 *   update:   wₜ⁽ⁱ⁾ ∝ wₜ₋₁⁽ⁱ⁾ · p(zₜ | xₜ⁽ⁱ⁾)     (Gaussian likelihood)
 *   resample: systematic resampling when ESS < N/2
 *
 * Uncertainty is summarised by the Shannon entropy of the gridded posterior,
 * H(X) = -Σ pᵢ log₂ pᵢ, which `MapWorkspace` paints as a heatmap.
 *
 * The deterministic weight/entropy/ESS formulas are mirrored in
 * `api/py/strategic_ai.py` and `rust-timeline/src/lib.rs`.
 */

import { Pcg64 } from './merkleTimeline';

export interface Particle {
  lon: number;
  lat: number;
  weight: number;
}

export interface EntropyBounds {
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
}

export interface ParticleMeasurement {
  lon: number;
  lat: number;
  /** Observation variance in squared degrees; must be positive. */
  variance: number;
}

export interface ParticleFilterOptions {
  particles?: number;
  /** Initial position standard deviation in degrees. */
  spread?: number;
  /** Random-walk standard deviation per step, in degrees. */
  processNoise?: number;
  seed?: string | bigint | number;
  /** Resample when ESS falls below this fraction of N (default 0.5). */
  resampleThreshold?: number;
  /** Fixed entropy grid extent; defaults to center ± 4·spread. */
  bounds?: EntropyBounds;
  /** Heatmap cells per side (default 12). */
  gridSize?: number;
}

export interface ParticleFilterState {
  particles: Particle[];
  epoch: number;
  resamples: number;
  seed: string | bigint | number;
  processNoise: number;
  resampleThreshold: number;
  gridSize: number;
  bounds: EntropyBounds;
  /** Shannon entropy of the gridded posterior in bits. */
  entropy: number;
  ess: number;
}

export interface EntropyCell {
  index: number;
  row: number;
  col: number;
  bounds: EntropyBounds;
  center: [number, number];
  probability: number;
  /** Per-cell contribution -p log₂ p to the total entropy. */
  entropy: number;
}

export interface EntropyGrid {
  cells: EntropyCell[];
  /** H(X) = -Σ pᵢ log₂ pᵢ over the grid, in bits. */
  entropy: number;
  probabilityMass: number;
  /** Number of cells carrying non-zero probability. */
  occupied: number;
  cols: number;
  rows: number;
}

const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));

/** Normalise non-negative weights; an all-zero vector stays all-zero. */
export function normaliseProbabilities(values: number[]): number[] {
  if (values.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new Error('probabilities must be finite and non-negative');
  }
  const total = values.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return values.map(() => 0);
  return values.map((value) => value / total);
}

/** Shannon entropy in bits by default; `base` may be any positive number ≠ 1. */
export function shannonEntropy(values: number[], base = 2): number {
  if (!Number.isFinite(base) || base <= 0 || Math.abs(base - 1) < 1e-12) {
    throw new Error('entropy base must be positive and different from 1');
  }
  const probabilities = normaliseProbabilities(values);
  const scale = 1 / Math.log(base);
  const entropy = -probabilities.reduce(
    (sum, probability) => (probability > 0 ? sum + probability * Math.log(probability) * scale : sum),
    0,
  );
  // Avoid returning -0 for an empty or degenerate distribution.
  return entropy === 0 ? 0 : entropy;
}

/** Killworth–Nelson effective sample size: ESS = (Σw)² / Σw². */
export function effectiveSampleSize(weights: number[]): number {
  const probabilities = normaliseProbabilities(weights);
  const sumSquares = probabilities.reduce((sum, weight) => sum + weight * weight, 0);
  if (sumSquares <= 0) return 0;
  return 1 / sumSquares;
}

export function defaultBounds(center: [number, number], spread: number): EntropyBounds {
  const pad = Math.max(0.5, spread * 4);
  return {
    minLon: center[0] - pad,
    maxLon: center[0] + pad,
    minLat: Math.max(-85, center[1] - pad),
    maxLat: Math.min(85, center[1] + pad),
  };
}

function validateBounds(bounds: EntropyBounds): void {
  const values = [bounds.minLon, bounds.minLat, bounds.maxLon, bounds.maxLat];
  if (values.some((value) => !Number.isFinite(value))) throw new Error('entropy bounds must be finite');
  if (bounds.maxLon <= bounds.minLon || bounds.maxLat <= bounds.minLat) {
    throw new Error('entropy bounds must have positive extent');
  }
}

/** Grid the particle posterior and return per-cell Shannon contributions. */
export function entropyGrid(
  particles: Particle[],
  bounds: EntropyBounds,
  cols = 12,
  rows = cols,
): EntropyGrid {
  validateBounds(bounds);
  if (!Number.isInteger(cols) || cols <= 0 || !Number.isInteger(rows) || rows <= 0) {
    throw new Error('entropy grid needs positive integer dimensions');
  }
  if (particles.length === 0) {
    return { cells: [], entropy: 0, probabilityMass: 0, occupied: 0, cols, rows };
  }
  const weights = normaliseProbabilities(particles.map((particle) => particle.weight));
  const mass = new Float64Array(cols * rows);
  const width = (bounds.maxLon - bounds.minLon) / cols;
  const height = (bounds.maxLat - bounds.minLat) / rows;
  particles.forEach((particle, index) => {
    if (!Number.isFinite(particle.lon) || !Number.isFinite(particle.lat)) {
      throw new Error('particle coordinates must be finite');
    }
    const col = clamp(Math.floor((particle.lon - bounds.minLon) / width), 0, cols - 1);
    const row = clamp(Math.floor((particle.lat - bounds.minLat) / height), 0, rows - 1);
    mass[row * cols + col] += weights[index];
  });

  const cells: EntropyCell[] = [];
  let entropy = 0;
  let probabilityMass = 0;
  let occupied = 0;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const index = row * cols + col;
      const probability = mass[index];
      probabilityMass += probability;
      if (probability > 1e-15) occupied++;
      const contribution = probability > 1e-15 ? -probability * Math.log2(probability) : 0;
      entropy += contribution;
      const cellBounds: EntropyBounds = {
        minLon: bounds.minLon + col * width,
        maxLon: bounds.minLon + (col + 1) * width,
        minLat: bounds.minLat + row * height,
        maxLat: bounds.minLat + (row + 1) * height,
      };
      cells.push({
        index,
        row,
        col,
        bounds: cellBounds,
        center: [(cellBounds.minLon + cellBounds.maxLon) / 2, (cellBounds.minLat + cellBounds.maxLat) / 2],
        probability,
        entropy: contribution,
      });
    }
  }
  return { cells, entropy, probabilityMass, occupied, cols, rows };
}

export function createParticleFilter(
  center: [number, number],
  options: ParticleFilterOptions = {},
): ParticleFilterState {
  if (!Number.isFinite(center[0]) || !Number.isFinite(center[1])) {
    throw new Error('particle filter needs a finite center');
  }
  const count = clamp(Math.floor(options.particles ?? 240), 8, 4096);
  const spread = Math.max(1e-6, options.spread ?? 3);
  const processNoise = Math.max(1e-6, options.processNoise ?? spread * 0.12);
  const seed = options.seed ?? 'fog';
  const resampleThreshold = clamp(options.resampleThreshold ?? 0.5, 0, 1);
  const gridSize = clamp(Math.floor(options.gridSize ?? 12), 2, 64);
  const bounds = options.bounds ?? defaultBounds(center, spread);
  const rng = new Pcg64(seed, 0x0f06);
  const particles: Particle[] = Array.from({ length: count }, () => ({
    lon: center[0] + rng.normal() * spread,
    lat: center[1] + rng.normal() * spread,
    weight: 1 / count,
  }));
  const grid = entropyGrid(particles, bounds, gridSize, gridSize);
  return {
    particles,
    epoch: 0,
    resamples: 0,
    seed,
    processNoise,
    resampleThreshold,
    gridSize,
    bounds,
    entropy: grid.entropy,
    ess: effectiveSampleSize(particles.map((particle) => particle.weight)),
  };
}

/** Propagate particles through the Gaussian random-walk motion model. */
export function predictParticles(
  state: ParticleFilterState,
  options: ParticleFilterOptions = {},
): ParticleFilterState {
  const noise = Math.max(1e-6, options.processNoise ?? state.processNoise);
  const rng = new Pcg64(state.seed, 0x7100 + state.epoch);
  const particles = state.particles.map((particle) => ({
    lon: particle.lon + rng.normal() * noise,
    lat: particle.lat + rng.normal() * noise,
    weight: particle.weight,
  }));
  return { ...state, processNoise: noise, particles };
}

/** Normalised posterior weights for one Gaussian position measurement. */
export function measurementWeights(particles: Particle[], measurement: ParticleMeasurement): number[] {
  if (!Number.isFinite(measurement.lon) || !Number.isFinite(measurement.lat)) {
    throw new Error('measurement coordinates must be finite');
  }
  if (!Number.isFinite(measurement.variance) || measurement.variance <= 0) {
    throw new Error('measurement variance must be positive');
  }
  if (particles.length === 0) return [];
  if (particles.some((particle) => !Number.isFinite(particle.lon) || !Number.isFinite(particle.lat))) {
    throw new Error('particle coordinates must be finite');
  }
  const logWeights = particles.map((particle) => {
    const dx = particle.lon - measurement.lon;
    const dy = particle.lat - measurement.lat;
    const logPrior = particle.weight > 0 ? Math.log(particle.weight) : -700;
    return logPrior - 0.5 * (dx * dx + dy * dy) / measurement.variance;
  });
  const maxLog = Math.max(...logWeights);
  return normaliseProbabilities(logWeights.map((value) => Math.exp(Math.max(-700, value - maxLog))));
}

/** Bayesian weight update against one Gaussian position measurement. */
export function updateParticles(
  state: ParticleFilterState,
  measurement: ParticleMeasurement,
  options: ParticleFilterOptions = {},
): ParticleFilterState {
  const normalised = measurementWeights(state.particles, measurement);
  const particles = state.particles.map((particle, index) => ({ ...particle, weight: normalised[index] }));
  const gridSize = clamp(Math.floor(options.gridSize ?? state.gridSize), 2, 64);
  const bounds = options.bounds ?? state.bounds;
  const grid = entropyGrid(particles, bounds, gridSize, gridSize);
  return {
    ...state,
    particles,
    epoch: state.epoch + 1,
    gridSize,
    bounds,
    entropy: grid.entropy,
    ess: effectiveSampleSize(particles.map((particle) => particle.weight)),
  };
}

/** Systematic resampling: one uniform draw, N equally spaced strata. */
export function systematicResample(particles: Particle[], count: number, rng: Pcg64): Particle[] {
  if (!Number.isInteger(count) || count <= 0) throw new Error('resample count must be a positive integer');
  if (particles.length === 0) throw new Error('cannot resample an empty particle set');
  const weights = normaliseProbabilities(particles.map((particle) => particle.weight));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0) throw new Error('cannot resample zero-weight particles');
  const cumulative: number[] = [];
  let running = 0;
  for (const weight of weights) {
    running += weight;
    cumulative.push(running);
  }
  const step = 1 / count;
  const offset = rng.next() * step;
  const out: Particle[] = [];
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    const target = offset + i * step;
    while (cursor < cumulative.length - 1 && cumulative[cursor] < target - 1e-15) cursor++;
    const source = particles[cursor];
    out.push({ lon: source.lon, lat: source.lat, weight: 1 / count });
  }
  return out;
}

/** Predict → update → optional systematic resampling when ESS is low. */
export function particleFilterStep(
  state: ParticleFilterState,
  measurement: ParticleMeasurement,
  options: ParticleFilterOptions = {},
): ParticleFilterState {
  const predicted = predictParticles(state, options);
  const updated = updateParticles(predicted, measurement, options);
  const threshold = clamp(options.resampleThreshold ?? state.resampleThreshold, 0, 1);
  if (updated.ess >= threshold * updated.particles.length) {
    return { ...updated, resampleThreshold: threshold };
  }
  const rng = new Pcg64(state.seed, 0x5e50 + updated.epoch);
  const particles = systematicResample(updated.particles, updated.particles.length, rng);
  const grid = entropyGrid(particles, updated.bounds, updated.gridSize, updated.gridSize);
  return {
    ...updated,
    particles,
    resamples: updated.resamples + 1,
    resampleThreshold: threshold,
    ess: effectiveSampleSize(particles.map((particle) => particle.weight)),
    entropy: grid.entropy,
  };
}

/** Weighted posterior mean. */
export function particleCentroid(particles: Particle[]): [number, number] {
  if (particles.length === 0) return [0, 0];
  const weights = normaliseProbabilities(particles.map((particle) => particle.weight));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0) {
    return [
      particles.reduce((sum, particle) => sum + particle.lon, 0) / particles.length,
      particles.reduce((sum, particle) => sum + particle.lat, 0) / particles.length,
    ];
  }
  return [
    particles.reduce((sum, particle, index) => sum + particle.lon * weights[index], 0) / total,
    particles.reduce((sum, particle, index) => sum + particle.lat * weights[index], 0) / total,
  ];
}

/** Weighted root-mean-square radius around the centroid, in degrees. */
export function particleSpread(particles: Particle[]): number {
  if (particles.length === 0) return 0;
  const [lon, lat] = particleCentroid(particles);
  const weights = normaliseProbabilities(particles.map((particle) => particle.weight));
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  const variance =
    particles.reduce((sum, particle, index) => {
      const dx = particle.lon - lon;
      const dy = particle.lat - lat;
      return sum + weights[index] * (dx * dx + dy * dy);
    }, 0) / total;
  return Math.sqrt(Math.max(0, variance));
}

/** Compact readout for the map legend and the strategy panel. */
export interface ParticleReadout {
  centroid: [number, number];
  spread: number;
  entropy: number;
  ess: number;
  count: number;
  resamples: number;
  epoch: number;
  occupied: number;
}

export function particleReadout(state: ParticleFilterState): ParticleReadout {
  const grid = entropyGrid(state.particles, state.bounds, state.gridSize, state.gridSize);
  return {
    centroid: particleCentroid(state.particles),
    spread: particleSpread(state.particles),
    entropy: grid.entropy,
    ess: effectiveSampleSize(state.particles.map((particle) => particle.weight)),
    count: state.particles.length,
    resamples: state.resamples,
    epoch: state.epoch,
    occupied: grid.occupied,
  };
}

export const PARTICLE_EQUATIONS = {
  predict: 'xₜ⁽ⁱ⁾ ~ p(xₜ | xₜ₋₁⁽ⁱ⁾)',
  weight: 'wₜ⁽ⁱ⁾ ∝ wₜ₋₁⁽ⁱ⁾ · p(zₜ | xₜ⁽ⁱ⁾)',
  ess: 'ESS = (Σ w⁽ⁱ⁾)² / Σ (w⁽ⁱ⁾)²',
  entropy: 'H(X) = -Σ pᵢ log₂ pᵢ',
  resample: 'uᵢ = (i + u₀)/N, u₀ ~ U[0, 1/N)',
} as const;
