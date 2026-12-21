import { describe, expect, it } from 'vitest';
import { dinic, type FlowEdge } from './maxFlow';
import {
  INTERDICTION_EQUATIONS,
  applyInterdiction,
  defaultInterdictionAssets,
  interdictNetwork,
  interdictionFlow,
  stackelbergValue,
  type InterdictionAsset,
} from './networkInterdiction';

// Diamond: S -> a,b -> T with a cross link. Baseline max flow is 16.
const DIAMOND: FlowEdge[] = [
  { from: 0, to: 1, capacity: 10 },
  { from: 0, to: 2, capacity: 10 },
  { from: 1, to: 2, capacity: 2 },
  { from: 1, to: 3, capacity: 8 },
  { from: 2, to: 3, capacity: 8 },
];

describe('Stackelberg interdiction', () => {
  it('severs a single link and proves optimality', () => {
    const result = interdictNetwork(2, [{ from: 0, to: 1, capacity: 5 }], 0, 1, { budget: 1 });
    expect(result.baselineMaxFlow).toBe(5);
    expect(result.residualMaxFlow).toBe(0);
    expect(result.reduction).toBe(5);
    expect(result.reductionFraction).toBe(1);
    expect(result.selected).toEqual(['edge:0']);
    expect(result.selectedEdges).toEqual([0]);
    expect(result.optimal).toBe(true);
    expect(result.budgetUsed).toBe(1);
  });

  it('halves parallel capacity with a unit budget', () => {
    const edges: FlowEdge[] = [
      { from: 0, to: 1, capacity: 2 },
      { from: 0, to: 1, capacity: 3 },
    ];
    const result = interdictNetwork(2, edges, 0, 1, { budget: 1 });
    expect(result.baselineMaxFlow).toBe(5);
    expect(result.residualMaxFlow).toBe(2);
    expect(result.reduction).toBe(3);
    expect(result.selected).toEqual(['edge:1']);
  });

  it('returns the baseline when the budget is zero', () => {
    const result = interdictNetwork(4, DIAMOND, 0, 3, { budget: 0 });
    expect(result.residualMaxFlow).toBe(16);
    expect(result.selected).toEqual([]);
    expect(result.optimal).toBe(true);
    expect(result.budgetUsed).toBe(0);
  });

  it('cuts both bottlenecks of the diamond with two units', () => {
    const one = interdictNetwork(4, DIAMOND, 0, 3, { budget: 1 });
    expect(one.residualMaxFlow).toBe(8);
    expect(one.optimal).toBe(true);
    const two = interdictNetwork(4, DIAMOND, 0, 3, { budget: 2 });
    expect(two.residualMaxFlow).toBe(0);
    expect(two.selected).toHaveLength(2);
    expect(two.optimal).toBe(true);
  });

  it('lets one asset sever a whole grouped corridor', () => {
    const assets: InterdictionAsset[] = [{ id: 'lower-trunk', edges: [0, 1], cost: 1 }];
    const result = interdictNetwork(4, DIAMOND, 0, 3, { budget: 1, assets });
    expect(result.residualMaxFlow).toBe(0);
    expect(result.selected).toEqual(['lower-trunk']);
    expect(result.selectedEdges).toEqual([0, 1]);
  });

  it('respects asset costs and partial capacity reduction', () => {
    const edges: FlowEdge[] = [
      { from: 0, to: 1, capacity: 5 },
      { from: 0, to: 1, capacity: 5 },
    ];
    const assets: InterdictionAsset[] = [
      { id: 'expensive', edges: [0], cost: 2 },
      { id: 'cheap', edges: [1], cost: 1 },
    ];
    const budget = interdictNetwork(2, edges, 0, 1, { budget: 1, assets });
    expect(budget.selected).toEqual(['cheap']);
    expect(budget.residualMaxFlow).toBe(5);
    const partial = interdictNetwork(2, edges, 0, 1, {
      budget: 1,
      assets: [{ id: 'raid', edges: [0], cost: 1, capacityAfter: 2 }],
    });
    expect(partial.residualMaxFlow).toBe(7);
    expect(applyInterdiction(edges, [{ id: 'raid', edges: [0], capacityAfter: 2 }], [0])[0].capacity).toBe(2);
  });

  it('matches brute-force enumeration on a small network', () => {
    const edges: FlowEdge[] = [
      { from: 0, to: 1, capacity: 6 },
      { from: 0, to: 2, capacity: 4 },
      { from: 1, to: 2, capacity: 3 },
      { from: 1, to: 3, capacity: 5 },
      { from: 2, to: 3, capacity: 5 },
    ];
    const assets = defaultInterdictionAssets(edges);
    let best = dinic(4, edges, 0, 3).maxFlow;
    for (let a = 0; a < assets.length; a++) {
      for (let b = a + 1; b < assets.length; b++) {
        best = Math.min(best, dinic(4, applyInterdiction(edges, assets, [a, b]), 0, 3).maxFlow);
      }
    }
    const result = interdictNetwork(4, edges, 0, 3, { budget: 2 });
    expect(result.residualMaxFlow).toBeCloseTo(best, 9);
    expect(result.optimal).toBe(true);
    expect(stackelbergValue(4, edges, 0, 3, assets, result.selectedAssets)).toBeCloseTo(best, 9);
  });

  it('is deterministic across runs', () => {
    const run = () => interdictNetwork(4, DIAMOND, 0, 3, { budget: 2 });
    expect(run()).toEqual(run());
    expect(INTERDICTION_EQUATIONS.bilevel).toContain('min');
  });

  it('does not spend budget on assets that cannot reduce flow', () => {
    const edges: FlowEdge[] = [
      { from: 0, to: 1, capacity: 5 },
      { from: 2, to: 3, capacity: 5 },
    ];
    const result = interdictNetwork(4, edges, 0, 1, {
      budget: 1,
      assets: [{ id: 'off-path', edges: [1] }],
    });
    expect(result.selected).toEqual([]);
    expect(result.reduction).toBe(0);
    expect(result.optimal).toBe(true);
  });

  it('reports a truncated search honestly', () => {
    const edges: FlowEdge[] = Array.from({ length: 8 }, (_, index) => ({
      from: 0,
      to: 1,
      capacity: index + 1,
    }));
    const result = interdictNetwork(2, edges, 0, 1, { budget: 3, maxEvaluations: 2 });
    expect(result.optimal).toBe(false);
    expect(result.leaderStrategy).toBe('exact');
    const greedy = interdictNetwork(2, edges, 0, 1, { budget: 3, greedyOnly: true });
    expect(greedy.optimal).toBe(false);
    expect(greedy.leaderStrategy).toBe('greedy');
  });

  it('validates budgets, assets and evaluation caps', () => {
    expect(() => interdictNetwork(2, DIAMOND.slice(0, 1), 0, 1, { budget: -1 })).toThrow(/budget/);
    expect(() =>
      interdictNetwork(2, [{ from: 0, to: 1, capacity: 1 }], 0, 1, {
        budget: 1,
        assets: [
          { id: 'a', edges: [0] },
          { id: 'a', edges: [0] },
        ],
      }),
    ).toThrow(/duplicate/);
    expect(() =>
      interdictNetwork(2, [{ from: 0, to: 1, capacity: 1 }], 0, 1, {
        budget: 1,
        assets: [{ id: 'bad', edges: [4] }],
      }),
    ).toThrow(/unknown edge/);
    expect(() =>
      interdictNetwork(2, [{ from: 0, to: 1, capacity: 1 }], 0, 1, {
        budget: 1,
        assets: [{ id: 'bad', edges: [0], cost: 0 }],
      }),
    ).toThrow(/cost/);
    expect(() => interdictNetwork(2, [{ from: 0, to: 1, capacity: 1 }], 0, 1, { budget: 1, maxEvaluations: 0 })).toThrow(
      /cap/,
    );
    expect(interdictionFlow(2, [{ from: 0, to: 1, capacity: 3 }], 0, 1, [], []).maxFlow).toBe(3);
  });
});
