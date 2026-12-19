import { describe, expect, it } from 'vitest';
import { SCENARIO_BY_ID } from '../data/scenarios';
import type { DecisionChoice } from '../data/types';
import {
  aggregateModifiers,
  dijkstra,
  effectiveCorridors,
  enginePayload,
  simulate,
  type WeightedEdge,
} from './econ';

const scenario = SCENARIO_BY_ID['grand-trunk'];
const decision = scenario.decisions[0];
const historical: DecisionChoice = { decisionId: decision.id, optionId: decision.options[0].id };
const alternate: DecisionChoice = { decisionId: decision.id, optionId: decision.options[1].id };

const edge = (id: string, from: string, to: string, weight: number): WeightedEdge => ({
  id,
  from,
  to,
  weight,
  capacity: 10,
  mode: 'road',
  tariff: 0,
});

describe('dijkstra routing', () => {
  it('finds the cheapest path', () => {
    const graph = {
      a: [edge('ab', 'a', 'b', 1), edge('ac', 'a', 'c', 10)],
      b: [edge('ab', 'b', 'a', 1), edge('bc', 'b', 'c', 1)],
      c: [edge('ac', 'c', 'a', 10), edge('bc', 'c', 'b', 1)],
    };
    const route = dijkstra(graph, 'a', 'c');
    expect(route?.path).toEqual(['a', 'b', 'c']);
    expect(route?.cost).toBe(2);
  });

  it('returns null when disconnected', () => {
    expect(dijkstra({ a: [], b: [] }, 'a', 'b')).toBeNull();
  });

  it('handles the trivial source-equals-target route', () => {
    expect(dijkstra({}, 'a', 'a')).toEqual({ path: ['a'], edges: [], cost: 0 });
  });
});

describe('simulation', () => {
  it('is deterministic', () => {
    const a = simulate(scenario, 1700, [historical]);
    const b = simulate(scenario, 1700, [historical]);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('produces hub, corridor and route states', () => {
    const sim = simulate(scenario, 1700, [historical]);
    expect(Object.keys(sim.hubs)).toHaveLength(scenario.hubs.length);
    expect(sim.corridors).toHaveLength(scenario.corridors.length);
    expect(sim.routes.length).toBeGreaterThan(0);
    expect(sim.metrics.gdpIndex).toBeGreaterThan(0);
    expect(sim.metrics.maxUtilization).toBeGreaterThan(0);
    expect(sim.hash).toMatch(/^[0-9a-f]{12}$/);
  });

  it('a punitive tariff branch changes the ledger', () => {
    const free = simulate(scenario, 1700, [historical]);
    const taxed = simulate(scenario, 1700, [alternate]);
    expect(taxed.metrics.avgProsperity).not.toBe(free.metrics.avgProsperity);
    expect(taxed.modifiers.tariff ?? 0).toBeGreaterThan(free.modifiers.tariff ?? 0);
  });

  it('clamps prosperity to sane bounds', () => {
    for (const state of Object.values(simulate(scenario, 1850, []).hubs)) {
      expect(state.prosperity).toBeGreaterThanOrEqual(5);
      expect(state.prosperity).toBeLessThanOrEqual(100);
      expect(Number.isFinite(state.gdp)).toBe(true);
    }
  });

  it('monsoon failure lowers river capacity', () => {
    const mods = aggregateModifiers(scenario, []);
    const normal = effectiveCorridors(scenario, mods, { monsoon: 'normal' });
    const failure = effectiveCorridors(scenario, mods, { monsoon: 'failure' });
    const river = scenario.corridors.find((c) => c.mode === 'river');
    if (!river) throw new Error('scenario needs a river corridor');
    const a = normal.find((c) => c.id === river.id);
    const b = failure.find((c) => c.id === river.id);
    expect(a && b && a.capacity > b.capacity).toBe(true);
  });

  it('enginePayload mirrors the effective graph', () => {
    const payload = enginePayload(scenario, 1700, [alternate], { monsoon: 'failure' });
    expect(payload.hubs).toHaveLength(scenario.hubs.length);
    expect(payload.corridors).toHaveLength(scenario.corridors.length);
    expect(payload.corridors.every((c) => c.capacity > 0)).toBe(true);
  });
});
