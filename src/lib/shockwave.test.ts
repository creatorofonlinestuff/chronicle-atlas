import { describe, expect, it } from 'vitest';
import type { CausalGraph } from './causalGraph';
import { propagateAfterSevering, propagateShockwave } from './shockwave';

const graph: CausalGraph = {
  nodes: [
    { id: 'a', title: 'A', year: 10, region: 'x', span: [-50, 50] },
    { id: 'b', title: 'B', year: 20, region: 'x', span: [20, 20] },
    { id: 'c', title: 'C', year: 30, region: 'x', span: [30, 30] },
    { id: 'd', title: 'D', year: 40, region: 'x', span: [40, 40] },
    { id: 'e', title: 'E', year: 50, region: 'x', span: [50, 50] },
  ],
  edges: [
    { from: 'a', to: 'b', type: 'TRIGGERED', rationale: 't', evidence: 'dossier' },
    { from: 'a', to: 'c', type: 'TRADE_LINKED', rationale: 't', evidence: 'dossier' },
    { from: 'b', to: 'c', type: 'TRIGGERED', rationale: 't', evidence: 'dossier' },
    { from: 'c', to: 'd', type: 'SUZERAINTY_SHIFT', rationale: 't', evidence: 'dossier' },
    { from: 'b', to: 'd', type: 'TRADE_LINKED', rationale: 't', evidence: 'dossier' },
    { from: 'd', to: 'e', type: 'TRIGGERED', rationale: 't', evidence: 'dossier' },
    { from: 'd', to: 'a', type: 'PRECEDED_BY', rationale: 't', evidence: 'chronology' },
  ],
};

describe('damped temporal shockwave', () => {
  it('reaches every forward node with monotone decay', () => {
    const result = propagateShockwave(graph, { seeds: ['a'], impulse: 1, attenuation: 0.05 });
    expect(result.originYear).toBe(10);
    expect(result.arrivals.map((arrival) => arrival.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    const a = result.byId.get('a');
    const b = result.byId.get('b');
    const c = result.byId.get('c');
    const d = result.byId.get('d');
    const e = result.byId.get('e');
    expect(a?.amplitude).toBe(1);
    expect(b?.amplitude).toBeCloseTo(Math.exp(-0.5), 12);
    // b -> c dominates the direct trade edge.
    expect(c?.amplitude).toBeCloseTo(Math.exp(-1), 9);
    expect(c?.path).toEqual(['a', 'b', 'c']);
    expect(d?.amplitude).toBeLessThan(c?.amplitude ?? 0);
    expect(e?.amplitude).toBeLessThan(d?.amplitude ?? 0);
    expect(e?.path).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('does not propagate backwards in time', () => {
    const result = propagateShockwave(graph, { seeds: ['e'], impulse: 1, attenuation: 0 });
    expect(result.arrivals.map((arrival) => arrival.id)).toEqual(['e']);
  });

  it('honours a horizon and multiple seeds', () => {
    const horizon = propagateShockwave(graph, { seeds: ['a'], impulse: 1, attenuation: 0, maxYears: 20 });
    expect(horizon.arrivals.map((arrival) => arrival.id)).toEqual(['a', 'b', 'c']);
    const multi = propagateShockwave(graph, { seeds: ['a', 'd'], impulse: 1, attenuation: 0 });
    expect(multi.originYear).toBe(10);
    // d also seeds e directly.
    expect(multi.byId.get('e')?.path).toEqual(['d', 'e']);
  });

  it('ignores unknown seeds and non-finite input', () => {
    expect(propagateShockwave(graph, { seeds: ['missing'], impulse: 1, attenuation: 0 }).arrivals).toEqual([]);
    const weird = propagateShockwave(graph, { seeds: ['a'], impulse: Number.NaN, attenuation: Number.NaN });
    expect(weird.byId.get('a')?.amplitude).toBe(1);
    expect(Number.isFinite(weird.byId.get('b')?.amplitude ?? Number.NaN)).toBe(true);
  });

  it('reroutes or dies when an edge is severed', () => {
    const before = propagateShockwave(graph, { seeds: ['a'], impulse: 1, attenuation: 0 });
    expect(before.byId.get('e')).toBeDefined();
    const cut = propagateAfterSevering(
      graph,
      new Set(['TRIGGERED:d->e', 'SUZERAINTY_SHIFT:c->d', 'TRADE_LINKED:b->d']),
      { seeds: ['a'], impulse: 1, attenuation: 0 },
    );
    expect(cut.byId.get('e')).toBeUndefined();
    expect(cut.byId.get('d')).toBeUndefined();
    expect(cut.byId.get('c')).toBeDefined();
    const rerouted = propagateAfterSevering(graph, new Set(['TRIGGERED:b->c']), {
      seeds: ['a'],
      impulse: 1,
      attenuation: 0,
    });
    expect(rerouted.byId.get('c')?.path).toEqual(['a', 'c']);
  });

  it('is deterministic across repeated runs', () => {
    const options = { seeds: ['a'], impulse: 2, attenuation: 0.1 } as const;
    expect(propagateShockwave(graph, options)).toEqual(propagateShockwave(graph, options));
  });
});
