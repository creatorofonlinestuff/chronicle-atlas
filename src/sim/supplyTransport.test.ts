import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { dinic } from '../lib/graph/maxFlow';
import {
  applyInterdiction,
  corridorEdgeCost,
  planSupplyFlows,
  shortestSupplyPath,
  sinkhornTransport,
  supplyAlerts,
  supplyFlowNetwork,
  supplyInterdictionReport,
  supplyNetworkDiagnostics,
  supplyProblemFromScenario,
  supplyReport,
} from './supplyTransport';

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

describe('Sinkhorn supply transport', () => {
  it('validates the problem', () => {
    expect(() => sinkhornTransport({ supply: [], demand: [], cost: [] })).toThrow(/at least one/);
    expect(() => sinkhornTransport({ supply: [1], demand: [1], cost: [] })).toThrow(/one row/);
    expect(() => sinkhornTransport({ supply: [1], demand: [1, 1], cost: [[1]] })).toThrow(/one entry/);
    expect(() => sinkhornTransport({ supply: [0], demand: [1], cost: [[1]] })).toThrow(/positive mass/);
    expect(() => sinkhornTransport({ supply: [1], demand: [0], cost: [[1]] })).toThrow(/positive mass/);
    expect(() => sinkhornTransport({ supply: [-1], demand: [1], cost: [[1]] })).toThrow(/non-negative/);
    expect(() => sinkhornTransport({ supply: [1], demand: [1], cost: [[Number.NaN]] })).toThrow(/finite/);
  });

  it('solves a diagonal assignment exactly at low entropy', () => {
    const result = sinkhornTransport({
      supply: [1, 1],
      demand: [1, 1],
      cost: [
        [0, 1],
        [1, 0],
      ],
      epsilon: 0.05,
      tolerance: 1e-12,
    });
    expect(result.converged).toBe(true);
    expect(result.plan[0][0]).toBeGreaterThan(0.999);
    expect(result.plan[1][1]).toBeGreaterThan(0.999);
    expect(result.plan[0][1]).toBeLessThan(1e-6);
    expect(result.transportCost).toBeLessThan(0.001);
    expect(result.unmet.every((value) => value < 1e-9)).toBe(true);
    expect(result.surplus.every((value) => value < 1e-9)).toBe(true);
  });

  it('satisfies both marginals and balances unmet/surplus', () => {
    const supply = [8, 5, 3, 6];
    const demand = [4, 7, 2, 5, 4];
    const cost = supply.map((_, i) => demand.map((_, j) => ((i * 7 + j * 3) % 11) + 0.5));
    const result = sinkhornTransport({ supply, demand, cost, epsilon: 0.6, tolerance: 1e-11 });
    supply.forEach((value, i) => expect(result.rowSums[i] + result.surplus[i]).toBeCloseTo(value, 8));
    demand.forEach((value, j) => expect(result.colSums[j] + result.unmet[j]).toBeCloseTo(value, 8));
    expect(result.rowError).toBeLessThan(1e-6);
    expect(result.colError).toBeLessThan(1e-6);
    expect(sum(result.rowSums)).toBeCloseTo(result.totalSupply - sum(result.surplus), 8);
  });

  it('allocates unmet demand when depots are short', () => {
    const result = sinkhornTransport({ supply: [1], demand: [3], cost: [[1]], epsilon: 0.2 });
    expect(result.plan[0][0]).toBeCloseTo(1, 6);
    expect(result.unmet[0]).toBeCloseTo(2, 6);
    expect(result.surplus[0]).toBeCloseTo(0, 9);
    const alerts = supplyAlerts(result);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].severity).toBe('critical');
    expect(alerts[0].satisfaction).toBeCloseTo(1 / 3, 6);
  });

  it('reports surplus when depots exceed demand', () => {
    const result = sinkhornTransport({ supply: [3], demand: [1], cost: [[1]], epsilon: 0.2 });
    expect(result.plan[0][0]).toBeCloseTo(1, 6);
    expect(result.surplus[0]).toBeCloseTo(2, 6);
    expect(result.unmet[0]).toBeCloseTo(0, 9);
    expect(supplyAlerts(result)).toHaveLength(0);
  });

  it('transposes symmetrically', () => {
    const supply = [2, 3, 1];
    const demand = [1, 2, 3];
    const cost = [
      [1, 4, 2],
      [3, 1, 5],
      [2, 2, 1],
    ];
    const a = sinkhornTransport({ supply, demand, cost, epsilon: 0.8, tolerance: 1e-12 });
    const b = sinkhornTransport({
      supply: demand,
      demand: supply,
      cost: cost[0].map((_, j) => cost.map((row) => row[j])),
      epsilon: 0.8,
      tolerance: 1e-12,
    });
    for (let i = 0; i < a.plan.length; i++) {
      for (let j = 0; j < a.plan[i].length; j++) expect(a.plan[i][j]).toBeCloseTo(b.plan[j][i], 7);
    }
  });

  it('matches the shared cross-engine fixture', () => {
    const result = sinkhornTransport({
      supply: [1, 1],
      demand: [1, 1],
      cost: [
        [0, 2],
        [2, 0],
      ],
      epsilon: 0.4,
      tolerance: 1e-12,
    });
    // Mirrored in tests/python/test_counterfactual.py.
    expect(result.plan[0][0]).toBeCloseTo(0.9933071490757152, 12);
    expect(result.plan[0][1]).toBeCloseTo(0.0066928509242848554, 12);
  });

  it('sharpens the plan as epsilon falls and keeps the objective identity', () => {
    const supply = [1, 1];
    const demand = [1, 1];
    const cost = [
      [0, 2],
      [2, 0],
    ];
    const diffuse = sinkhornTransport({ supply, demand, cost, epsilon: 8 });
    const sharp = sinkhornTransport({ supply, demand, cost, epsilon: 0.2 });
    expect(diffuse.entropy).toBeGreaterThan(sharp.entropy);
    expect(diffuse.plan[0][0]).toBeLessThan(sharp.plan[0][0]);
    expect(sharp.objective).toBeCloseTo(sharp.transportCost - sharp.epsilon * sharp.entropy, 9);
  });

  it('reallocates away from interdicted edges', () => {
    const base = [
      [1, 3],
      [3, 1],
    ];
    const raided = applyInterdiction(base, [{ from: 0, to: 0, cost: 8 }]);
    expect(raided).not.toBe(base);
    expect(base[0][0]).toBe(1);
    expect(raided[0][0]).toBe(9);
    expect(raided[0][1]).toBe(3);
    const clean = sinkhornTransport({ supply: [1, 1], demand: [1, 1], cost: base, epsilon: 0.4 });
    const hit = sinkhornTransport({ supply: [1, 1], demand: [1, 1], cost: raided, epsilon: 0.4 });
    expect(hit.plan[0][0]).toBeLessThan(clean.plan[0][0]);
    expect(hit.transportCost).toBeGreaterThan(clean.transportCost);
  });

  it('flags starved and interdicted sectors', () => {
    const result = sinkhornTransport({
      supply: [6, 6],
      demand: [2, 2, 16],
      cost: [
        [1, 1, 1],
        [1, 1, 1],
      ],
      epsilon: 0.5,
    });
    const alerts = supplyAlerts(result);
    expect(alerts.some((alert) => alert.sector === 2)).toBe(true);
    const starved = alerts.find((alert) => alert.sector === 2);
    expect(starved?.satisfaction).toBeLessThan(0.85);
    expect(['strained', 'critical']).toContain(starved?.severity);
  });

  it('solves a 12x16 problem in under 2 ms per call', () => {
    const supply = Array.from({ length: 12 }, (_, i) => 5 + (i % 4));
    const demand = Array.from({ length: 16 }, (_, j) => 3 + (j % 5));
    const cost = supply.map((_, i) => demand.map((_, j) => ((i * 13 + j * 7) % 17) + 1));
    const solve = () => sinkhornTransport({ supply, demand, cost, epsilon: 1.2, relaxation: 1.6 });
    // Warm up the JIT, then measure the median call.
    for (let i = 0; i < 5; i++) solve();
    const samples = Array.from({ length: 30 }, () => {
      const start = performance.now();
      solve();
      return performance.now() - start;
    }).sort((a, b) => a - b);
    const median = samples[Math.floor(samples.length / 2)];
    expect(median).toBeLessThan(2);
  });
});

describe('scenario supply routing', () => {
  const scenario = SCENARIOS[0];

  it('builds a finite depot/sector problem', () => {
    const { problem, depotIds, sectorIds } = supplyProblemFromScenario(scenario);
    expect(depotIds.length).toBeGreaterThan(0);
    expect(sectorIds.length).toBeGreaterThan(0);
    expect(problem.cost).toHaveLength(depotIds.length);
    for (const row of problem.cost) for (const value of row) expect(Number.isFinite(value)).toBe(true);
    const result = sinkhornTransport(problem);
    expect(result.converged).toBe(true);
  });

  it('finds cheapest corridor paths and avoids raided ones', () => {
    const corridor = scenario.corridors[0];
    const path = shortestSupplyPath(scenario, corridor.from, corridor.to);
    expect(path[0]).toBe(corridor.from);
    expect(path[path.length - 1]).toBe(corridor.to);
    const raidedCost = shortestSupplyPath(scenario, corridor.from, corridor.to, new Set([corridor.id])).length;
    expect(raidedCost).toBeGreaterThanOrEqual(path.length);
    expect(shortestSupplyPath(scenario, 'missing', corridor.to)).toEqual([]);
  });

  it('routes the plan onto real corridors', () => {
    const { problem, depotIds, sectorIds } = supplyProblemFromScenario(scenario);
    const result = sinkhornTransport(problem);
    const flows = planSupplyFlows(scenario, result, depotIds, sectorIds);
    expect(flows.length).toBeGreaterThan(0);
    const known = new Set(scenario.corridors.map((corridor) => corridor.id));
    for (const flow of flows) {
      expect(known.has(flow.corridorId)).toBe(true);
      expect(flow.volume).toBeGreaterThan(0);
    }
    for (let i = 1; i < flows.length; i++) expect(flows[i - 1].volume).toBeGreaterThanOrEqual(flows[i].volume);
  });

  it('assembles a UI supply report with alerts and flows', () => {
    const report = supplyReport(scenario);
    expect(report.result.converged).toBe(true);
    expect(report.depotIds.length).toBeGreaterThan(0);
    expect(report.flows.length).toBeGreaterThan(0);
    expect(Array.isArray(report.alerts)).toBe(true);
    for (const alert of report.alerts) expect(['critical', 'strained']).toContain(alert.severity);
  });

  it('applies terrain friction and capacity scaling', () => {
    const road = scenario.corridors.find((corridor) => corridor.mode === 'road');
    expect(road).toBeDefined();
    const plain = corridorEdgeCost(road!, false);
    expect(corridorEdgeCost(road!, false, { modeFriction: { road: 3 } })).toBeGreaterThan(plain);
    expect(corridorEdgeCost(road!, false, { capacityScale: 0.5 })).toBeGreaterThan(plain);
    expect(corridorEdgeCost(road!, false, { modeFriction: { sea: 3 } })).toBeCloseTo(plain, 12);
    const base = supplyProblemFromScenario(scenario);
    const heavy = supplyProblemFromScenario(scenario, {
      modeFriction: { road: 3, rail: 3, river: 3, canal: 3, sea: 3 },
      capacityScale: 0.5,
    });
    const total = (cost: number[][]) => cost.flat().reduce((sum, value) => sum + value, 0);
    expect(total(heavy.problem.cost)).toBeGreaterThan(total(base.problem.cost));
  });

  it('finds the min-cut bottleneck of the supply network', () => {
    const hubs = [
      { id: 'a', name: 'A', lon: 0, lat: 0, basePop: 10, baseWealth: 20, kind: 'capital' as const },
      { id: 'b', name: 'B', lon: 1, lat: 0, basePop: 10, baseWealth: 20, kind: 'city' as const },
      { id: 'c', name: 'C', lon: 2, lat: 0, basePop: 10, baseWealth: 20, kind: 'fort' as const },
    ];
    const corridors = [
      { id: 'ab', from: 'a', to: 'b', mode: 'road' as const, lengthKm: 10, capacity: 5, tariff: 0 },
      { id: 'bc', from: 'b', to: 'c', mode: 'road' as const, lengthKm: 10, capacity: 2, tariff: 0 },
    ];
    const diagnostics = supplyNetworkDiagnostics({ hubs, corridors }, ['a'], ['c'], [10], [10]);
    expect(diagnostics.maxFlow).toBe(2);
    expect(diagnostics.minCutCapacity).toBe(2);
    expect(diagnostics.minCutCorridorIds).toEqual(['bc']);
    expect(diagnostics.throughput).toBeCloseTo(0.2, 9);
  });

  it('includes max-flow diagnostics in the supply report', () => {
    const report = supplyReport(scenario);
    expect(report.network.maxFlow).toBeGreaterThan(0);
    expect(report.network.minCutCapacity).toBeCloseTo(report.network.maxFlow, 6);
    expect(report.network.throughput).toBeGreaterThan(0);
  });

  it('exposes one capacitated network for the cut and interdiction desks', () => {
    const network = supplyFlowNetwork(scenario, ['lahore'], ['kabul'], [10], [10]);
    const flow = dinic(network.nodeIds.length + 2, network.edges, network.source, network.sink);
    const diagnostics = supplyNetworkDiagnostics(scenario, ['lahore'], ['kabul'], [10], [10]);
    expect(flow.maxFlow).toBeCloseTo(diagnostics.maxFlow, 9);
    expect(network.corridorEdges.length).toBeGreaterThan(0);
    expect(network.depotEdges).toHaveLength(1);
    expect(network.sectorEdges).toHaveLength(1);
  });

  it('plans a Stackelberg blockade of the supply corridors', () => {
    const hubs = [
      { id: 'a', name: 'A', lon: 0, lat: 0, basePop: 10, baseWealth: 20, kind: 'capital' as const },
      { id: 'b', name: 'B', lon: 1, lat: 0, basePop: 10, baseWealth: 20, kind: 'city' as const },
      { id: 'c', name: 'C', lon: 2, lat: 0, basePop: 10, baseWealth: 20, kind: 'fort' as const },
    ];
    const corridors = [
      { id: 'ab', from: 'a', to: 'b', mode: 'road' as const, lengthKm: 10, capacity: 5, tariff: 0 },
      { id: 'bc', from: 'b', to: 'c', mode: 'road' as const, lengthKm: 10, capacity: 2, tariff: 0 },
    ];
    const blockaded = supplyInterdictionReport({ hubs, corridors }, ['a'], ['c'], [10], [10], 1);
    expect(blockaded.baselineMaxFlow).toBe(2);
    expect(blockaded.residualMaxFlow).toBe(0);
    expect(blockaded.reduction).toBe(2);
    expect(blockaded.interdictedCorridorIds).toHaveLength(1);
    expect(['ab', 'bc']).toContain(blockaded.interdictedCorridorIds[0]);
    expect(blockaded.optimal).toBe(true);

    const unraided = supplyInterdictionReport({ hubs, corridors }, ['a'], ['c'], [10], [10], 0);
    expect(unraided.residualMaxFlow).toBe(2);
    expect(unraided.interdictedCorridorIds).toEqual([]);

    const first = supplyInterdictionReport({ hubs, corridors }, ['a'], ['c'], [10], [10], 1);
    const second = supplyInterdictionReport({ hubs, corridors }, ['a'], ['c'], [10], [10], 1);
    expect(first).toEqual(second);
  });
});
