import { describe, expect, it } from 'vitest';
import { Pcg64 } from './merkleTimeline';
import {
  PARTICLE_EQUATIONS,
  createParticleFilter,
  defaultBounds,
  effectiveSampleSize,
  entropyGrid,
  normaliseProbabilities,
  measurementWeights,
  particleCentroid,
  particleFilterStep,
  particleReadout,
  particleSpread,
  predictParticles,
  shannonEntropy,
  systematicResample,
  updateParticles,
  type Particle,
} from './particleFilter';

const uniform = (count: number): Particle[] =>
  Array.from({ length: count }, (_, index) => ({
    lon: 70 + (index % 4) * 0.5,
    lat: 20 + Math.floor(index / 4) * 0.5,
    weight: 1 / count,
  }));

describe('probability primitives', () => {
  it('normalises weights and refuses invalid masses', () => {
    expect(normaliseProbabilities([1, 1, 2])).toEqual([0.25, 0.25, 0.5]);
    expect(normaliseProbabilities([0, 0])).toEqual([0, 0]);
    expect(() => normaliseProbabilities([1, -1])).toThrow(/non-negative/);
    expect(() => normaliseProbabilities([1, Number.NaN])).toThrow(/finite/);
  });

  it('computes Shannon entropy in bits', () => {
    expect(shannonEntropy([0.5, 0.25, 0.25])).toBeCloseTo(1.5, 12);
    expect(shannonEntropy([1, 1, 1, 1])).toBeCloseTo(2, 12);
    expect(shannonEntropy([1, 0, 0, 0])).toBeCloseTo(0, 12);
    expect(shannonEntropy([])).toBe(0);
    expect(shannonEntropy([1, 1], Math.E)).toBeCloseTo(Math.LN2, 12);
    expect(() => shannonEntropy([1, 1], 1)).toThrow(/base/);
  });

  it('computes the effective sample size', () => {
    expect(effectiveSampleSize([1, 1, 1, 1])).toBeCloseTo(4, 12);
    expect(effectiveSampleSize([2, 2])).toBeCloseTo(2, 12);
    expect(effectiveSampleSize([1, 0, 0, 0])).toBeCloseTo(1, 12);
    expect(effectiveSampleSize([0, 0])).toBe(0);
    // Collapsed weights have ESS 1 no matter how many particles exist.
    expect(effectiveSampleSize([1, 1e-12, 1e-12, 1e-12])).toBeLessThan(1.0001);
  });
});

describe('entropy grids', () => {
  it('bins the posterior and sums per-cell entropy to the total', () => {
    const particles = uniform(16);
    const bounds = { minLon: 69.5, maxLon: 72, minLat: 19.5, maxLat: 22 };
    const grid = entropyGrid(particles, bounds, 4, 4);
    expect(grid.cells).toHaveLength(16);
    expect(grid.probabilityMass).toBeCloseTo(1, 12);
    expect(grid.occupied).toBe(16);
    const total = grid.cells.reduce((sum, cell) => sum + cell.entropy, 0);
    expect(total).toBeCloseTo(grid.entropy, 12);
    expect(grid.entropy).toBeCloseTo(4, 12);
    for (const cell of grid.cells) {
      expect(cell.center[0]).toBeGreaterThanOrEqual(cell.bounds.minLon);
      expect(cell.center[0]).toBeLessThanOrEqual(cell.bounds.maxLon);
      expect(cell.probability).toBeGreaterThanOrEqual(0);
    }
  });

  it('concentrates mass when the cloud is tight', () => {
    const tight = Array.from({ length: 30 }, (_, index) => ({
      lon: 80 + (index % 3) * 1e-3,
      lat: 25 + Math.floor(index / 3) * 1e-3,
      weight: 1 / 30,
    }));
    const bounds = defaultBounds([80, 25], 3);
    const tightGrid = entropyGrid(tight, bounds, 8, 8);
    const broadGrid = entropyGrid(uniform(30), bounds, 8, 8);
    expect(tightGrid.entropy).toBeLessThan(broadGrid.entropy);
    expect(tightGrid.occupied).toBeLessThan(4);
  });

  it('validates bounds and grid dimensions', () => {
    const particles = uniform(4);
    expect(() => entropyGrid(particles, { minLon: 0, minLat: 0, maxLon: 0, maxLat: 1 })).toThrow(/extent/);
    expect(() =>
      entropyGrid(particles, { minLon: 0, minLat: 0, maxLon: 1, maxLat: Number.NaN }),
    ).toThrow(/finite/);
    expect(() => entropyGrid(particles, defaultBounds([0, 0], 1), 0, 4)).toThrow(/dimensions/);
  });
});

describe('SIR particle filter', () => {
  it('initialises a deterministic cloud with normalised weights', () => {
    const a = createParticleFilter([80, 25], { particles: 128, spread: 2, seed: 'fog-test' });
    const b = createParticleFilter([80, 25], { particles: 128, spread: 2, seed: 'fog-test' });
    expect(a).toEqual(b);
    expect(a.particles).toHaveLength(128);
    const total = a.particles.reduce((sum, particle) => sum + particle.weight, 0);
    expect(total).toBeCloseTo(1, 12);
    expect(a.ess).toBeCloseTo(128, 9);
    expect(a.entropy).toBeGreaterThan(0);
    expect(a.bounds.maxLon).toBeGreaterThan(a.bounds.minLon);
    expect(PARTICLE_EQUATIONS.entropy).toContain('log₂');
  });

  it('moves particles without changing their weights when predicting', () => {
    const state = createParticleFilter([80, 25], { particles: 64, seed: 'predict' });
    const predicted = predictParticles(state);
    expect(predicted.particles).toHaveLength(64);
    expect(predicted.epoch).toBe(state.epoch);
    expect(predicted.particles.map((particle) => particle.weight)).toEqual(
      state.particles.map((particle) => particle.weight),
    );
    expect(predicted.particles).not.toEqual(state.particles);
  });

  it('pulls the posterior toward an informative measurement and lowers entropy', () => {
    const state = createParticleFilter([80, 25], { particles: 256, spread: 3, seed: 'update' });
    const updated = updateParticles(state, { lon: 82, lat: 27, variance: 0.2 });
    const before = particleCentroid(state.particles);
    const after = particleCentroid(updated.particles);
    expect(after[0]).toBeGreaterThan(before[0]);
    expect(after[1]).toBeGreaterThan(before[1]);
    expect(updated.entropy).toBeLessThan(state.entropy);
    expect(updated.ess).toBeLessThan(state.ess);
    expect(updated.epoch).toBe(state.epoch + 1);
    const weights = updated.particles.reduce((sum, particle) => sum + particle.weight, 0);
    expect(weights).toBeCloseTo(1, 12);
  });

  it('leaves a broad measurement nearly uninformative', () => {
    const state = createParticleFilter([80, 25], { particles: 128, seed: 'broad' });
    const updated = updateParticles(state, { lon: 80, lat: 25, variance: 1e6 });
    expect(updated.entropy).toBeCloseTo(state.entropy, 1);
    expect(updated.ess).toBeGreaterThan(state.ess * 0.9);
  });

  it('matches the shared likelihood fixture', () => {
    const weights = measurementWeights(
      [
        { lon: 0, lat: 0, weight: 0.5 },
        { lon: 1, lat: 0, weight: 0.5 },
      ],
      { lon: 0.2, lat: 0, variance: 1 },
    );
    expect(weights[0]).toBeCloseTo(0.574442516811659, 12);
    expect(weights[1]).toBeCloseTo(0.4255574831883411, 12);
    expect(measurementWeights([], { lon: 0, lat: 0, variance: 1 })).toEqual([]);
  });

  it('systematically resamples with one uniform draw', () => {
    const particles: Particle[] = [
      { lon: 1, lat: 1, weight: 0.7 },
      { lon: 2, lat: 2, weight: 0.2 },
      { lon: 3, lat: 3, weight: 0.1 },
    ];
    const rng = new Pcg64('resample', 1);
    const a = systematicResample(particles, 10, rng);
    const b = systematicResample(particles, 10, new Pcg64('resample', 1));
    expect(a).toEqual(b);
    expect(a).toHaveLength(10);
    expect(a.every((particle) => Math.abs(particle.weight - 0.1) < 1e-12)).toBe(true);
    expect(a.filter((particle) => particle.lon === 1).length).toBeGreaterThan(5);
    expect(() => systematicResample([], 4, rng)).toThrow(/empty/);
    expect(() => systematicResample(particles, 0, rng)).toThrow(/count/);
  });

  it('resamples in the step only when ESS collapses below the threshold', () => {
    const state = createParticleFilter([80, 25], { particles: 128, seed: 'step', resampleThreshold: 0.9 });
    const tight = particleFilterStep(state, { lon: 80, lat: 25, variance: 0.002 });
    expect(tight.resamples).toBe(1);
    expect(tight.ess).toBeCloseTo(128, 9);
    const loose = particleFilterStep(state, { lon: 80, lat: 25, variance: 1e6 });
    expect(loose.resamples).toBe(0);
    expect(loose.ess).toBeLessThan(128);
  });

  it('is deterministic across repeated runs', () => {
    const run = () =>
      particleFilterStep(createParticleFilter([76, 22], { particles: 96, seed: 'repeat' }), {
        lon: 77,
        lat: 23,
        variance: 0.5,
      });
    expect(run()).toEqual(run());
  });

  it('summarises the posterior for the map and panel', () => {
    const state = createParticleFilter([80, 25], { particles: 64, seed: 'readout' });
    const readout = particleReadout(state);
    expect(readout.count).toBe(64);
    expect(readout.centroid[0]).toBeGreaterThan(74);
    expect(readout.centroid[1]).toBeGreaterThan(19);
    expect(readout.spread).toBeGreaterThan(0);
    expect(readout.entropy).toBeCloseTo(state.entropy, 9);
    expect(readout.occupied).toBeGreaterThan(0);
    expect(particleSpread([])).toBe(0);
    expect(particleCentroid([])).toEqual([0, 0]);
  });

  it('validates measurements and centres', () => {
    const state = createParticleFilter([80, 25]);
    expect(() => createParticleFilter([Number.NaN, 0])).toThrow(/finite center/);
    expect(() => updateParticles(state, { lon: 1, lat: 2, variance: 0 })).toThrow(/variance/);
    expect(() => updateParticles(state, { lon: Number.NaN, lat: 2, variance: 1 })).toThrow(/coordinates/);
  });
});
