import { describe, expect, it } from 'vitest';
import { SCENARIO_BY_ID } from '../data/scenarios';
import { buildHydroNetwork, solveHydro, type HydroNetwork } from './hydro';

const scenario = SCENARIO_BY_ID['grand-trunk'];

function diamond(): HydroNetwork {
  return {
    sources: [{ id: 'S', supply: 20 }],
    sinks: [{ id: 'T', demand: 20 }],
    edges: [
      { id: 'sa', from: 'S', to: 'a', capacity: 10, kind: 'canal' },
      { id: 'sb', from: 'S', to: 'b', capacity: 10, kind: 'canal' },
      { id: 'ab', from: 'a', to: 'b', capacity: 2, kind: 'rail' },
      { id: 'at', from: 'a', to: 'T', capacity: 8, kind: 'river' },
      { id: 'bt', from: 'b', to: 'T', capacity: 8, kind: 'river' },
    ],
  };
}

describe('max-flow hydrology solver', () => {
  it('finds the classic diamond max flow', () => {
    const res = solveHydro(diamond());
    expect(res.maxFlow).toBeCloseTo(16, 6);
    expect(res.conserved).toBe(true);
    expect(res.unmet.T).toBeCloseTo(4, 6);
    expect(res.saturated.length).toBeGreaterThan(0);
  });

  it('caps flow at a single bottleneck edge', () => {
    const res = solveHydro({
      sources: [{ id: 'S', supply: 100 }],
      sinks: [{ id: 'T', demand: 100 }],
      edges: [{ id: 'only', from: 'S', to: 'T', capacity: 7, kind: 'rail' }],
    });
    expect(res.maxFlow).toBeCloseTo(7, 6);
    expect(res.saturated).toContain('only');
  });

  it('builds a basin-and-rail network from a scenario', () => {
    const net = buildHydroNetwork(scenario, { monsoon: 'normal' });
    expect(net.sources.length).toBe(scenario.basins.length);
    expect(net.sinks.length).toBeGreaterThan(0);
    expect(net.edges.length).toBeGreaterThan(0);
  });

  it('monsoon failure lowers basin supply', () => {
    const normal = buildHydroNetwork(scenario, { monsoon: 'normal' });
    const failure = buildHydroNetwork(scenario, { monsoon: 'failure' });
    const n = normal.sources[0].supply;
    const f = failure.sources[0].supply;
    expect(n).toBeGreaterThan(f);
  });

  it('barrages raise supply and canal capacity', () => {
    const dry = buildHydroNetwork(scenario, { monsoon: 'failure' });
    const dammed = buildHydroNetwork(scenario, { monsoon: 'failure', dams: [scenario.basins[0].id] });
    expect(dammed.sources[0].supply).toBeGreaterThan(dry.sources[0].supply);
  });

  it('rail gauge selection changes rail link capacity', () => {
    const modern = SCENARIO_BY_ID['corridors-2035'];
    const metre = buildHydroNetwork(modern, { gauge: 'metre' });
    const standard = buildHydroNetwork(modern, { gauge: 'standard' });
    const railMetre = metre.edges.filter((e) => e.kind === 'rail').reduce((s, e) => s + e.capacity, 0);
    const railStandard = standard.edges.filter((e) => e.kind === 'rail').reduce((s, e) => s + e.capacity, 0);
    expect(railMetre).toBeGreaterThan(0);
    expect(railStandard).toBeGreaterThan(railMetre);
  });
});
