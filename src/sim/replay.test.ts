import { describe, expect, it } from 'vitest';
import { SCENARIO_BY_ID } from '../data/scenarios';
import {
  epidemicFront,
  fiedlerNow,
  interpolateSeries,
  isochroneBands,
  psiNow,
  realityDivergenceJs,
  replayDiagnostics,
} from './replay';
import { simulate } from './econ';
import { historicalChoices } from './timeline';

const scenario = SCENARIO_BY_ID['grand-trunk'];

describe('replay diagnostics', () => {
  it('samples the whole era and ends on the final year', () => {
    const diag = replayDiagnostics(scenario, [], {}, 25);
    expect(diag.years[0]).toBe(scenario.range[0]);
    expect(diag.years[diag.years.length - 1]).toBe(scenario.range[1]);
    expect(diag.fiedler).toHaveLength(diag.years.length);
    expect(diag.psi).toHaveLength(diag.years.length);
    expect(diag.fiedler.every((x) => Number.isFinite(x) && x >= 0)).toBe(true);
    expect(diag.psi.every((x) => Number.isFinite(x) && x >= 0 && x <= 100)).toBe(true);
  });

  it('is deterministic', () => {
    expect(replayDiagnostics(scenario, [], {}, 50)).toEqual(replayDiagnostics(scenario, [], {}, 50));
  });

  it('computes live values from a simulation state', () => {
    const sim = simulate(scenario, 1750, []);
    expect(fiedlerNow(scenario)).toBeGreaterThanOrEqual(0);
    const psi = psiNow(scenario, sim, 1750);
    expect(psi).toBeGreaterThanOrEqual(0);
    expect(psi).toBeLessThanOrEqual(100);
  });

  it('interpolates a series with clamped ends', () => {
    const years = [1000, 1100, 1200];
    const values = [10, 20, 40];
    expect(interpolateSeries(years, values, 900)).toBe(10);
    expect(interpolateSeries(years, values, 1100)).toBe(20);
    expect(interpolateSeries(years, values, 1150)).toBe(30);
    expect(interpolateSeries(years, values, 1300)).toBe(40);
    expect(interpolateSeries([], [], 1000)).toBe(0);
  });
});

describe('isochrone bands', () => {
  const times = { delhi: 0, surat: 30, kolkata: 60 };

  it('builds bands covering the reachable grid', () => {
    const bands = isochroneBands(scenario.hubs, times, [68, 8, 97, 36], 40);
    expect(bands).toHaveLength(5);
    expect(bands[0].cells).toBeGreaterThan(0);
    expect(bands.reduce((s, b) => s + b.cells, 0)).toBeGreaterThan(0);
    expect(bands.every((b) => b.rings.every((ring) => ring.length >= 5))).toBe(true);
  });

  it('is deterministic and expands with walk speed', () => {
    const slow = isochroneBands(scenario.hubs, times, [68, 8, 97, 36], 30, [50, 100], 15);
    const fast = isochroneBands(scenario.hubs, times, [68, 8, 97, 36], 30, [50, 100], 60);
    expect(slow).toEqual(isochroneBands(scenario.hubs, times, [68, 8, 97, 36], 30, [50, 100], 15));
    expect(fast.reduce((s, b) => s + b.cells, 0)).toBeGreaterThanOrEqual(
      slow.reduce((s, b) => s + b.cells, 0),
    );
  });

  it('renders nothing reachable without times', () => {
    const bands = isochroneBands(scenario.hubs, {}, [68, 8, 97, 36], 20);
    expect(bands.every((b) => b.rings.length === 0)).toBe(true);
  });
});

describe('epidemic front', () => {
  it('normalises intensities and seeds the busiest hub', () => {
    const sim = simulate(scenario, 1700, []);
    const front = epidemicFront(scenario, sim);
    expect(front).toHaveLength(scenario.hubs.length);
    expect(Math.max(...front.map((f) => f.intensity))).toBeCloseTo(1, 9);
    expect(front.every((f) => f.intensity >= 0 && f.intensity <= 1)).toBe(true);
    expect(front.filter((f) => f.intensity > 0.01).length).toBeGreaterThan(1);
    expect(front).toEqual(epidemicFront(scenario, simulate(scenario, 1700, [])));
  });

  it('cannot spread without corridors', () => {
    const sim = simulate(scenario, 1700, []);
    const isolated = epidemicFront({ ...scenario, corridors: [] }, sim);
    expect(isolated.filter((f) => f.intensity > 0).length).toBe(1);
  });
});

describe('reality divergence', () => {
  it('is zero for identical states and positive across a fork', () => {
    const sim = simulate(scenario, 1750, []);
    expect(realityDivergenceJs(sim, sim)).toBeCloseTo(0, 12);
    const alt = simulate(scenario, 1750, [
      { decisionId: scenario.decisions[0].id, optionId: scenario.decisions[0].options[2].id },
    ]);
    const ghost = simulate(scenario, 1750, historicalChoices(scenario, 1750));
    expect(realityDivergenceJs(alt, ghost)).toBeGreaterThan(0);
  });
});
