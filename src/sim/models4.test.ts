import { describe, expect, it } from 'vitest';
import { SCENARIO_BY_ID } from '../data/scenarios';
import { simulate } from './econ';
import { mulberry32 } from './hash';
import { historicalChoices } from './timeline';
import { MODEL_REGISTRY, type ModelContext } from './models';
import { evaluateAllModels } from './modelIndex';
import { ADVANCED_MODELS, evaluateAdvancedModels } from './models4';
import {
  aStar,
  armsRaceRk4,
  cournotBertrand,
  dijkstraTimes,
  edmondsKarp,
  fiedlerValue,
  gomoryHu,
  huffProbabilities,
  katzCentrality,
  moransI,
  percolationThreshold,
  rk4Trajectory,
  seasonalGraph,
  sinkhornKnopp,
} from './modelsSpatial';
import {
  entropy,
  estimateBranching,
  hawkesExpected,
  hawkesSimulate,
  hmmFit,
  jsDivergence,
  leontiefInverse,
  leontiefShock,
  lotkaVolterra,
  malthusBoserupOde,
  normalizedCompressionDistance,
  pageRank,
  sdtPsiOde,
  sirvMetapopulation,
  stommelHysteresis,
} from './modelsCliodynamics';

function contextFor(id: string, year: number): ModelContext {
  const scenario = SCENARIO_BY_ID[id];
  const sim = simulate(scenario, year, []);
  const ghost = simulate(scenario, year, historicalChoices(scenario, year));
  return { scenario, year, sim, ghost, path: [], monsoon: 'normal', dams: [], gauge: 'auto' };
}

const spatialCtx = contextFor('corridors-2035', 2020);
const trunkCtx = contextFor('grand-trunk', 1700);

describe('model registry · level 4', () => {
  it('adds exactly 20 documented models numbered 15–34', () => {
    expect(ADVANCED_MODELS).toHaveLength(20);
    expect(ADVANCED_MODELS.map((m) => m.number)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 15),
    );
    expect(new Set(ADVANCED_MODELS.map((m) => m.id)).size).toBe(20);
    for (const meta of ADVANCED_MODELS) {
      expect(meta.equation.length).toBeGreaterThan(10);
      expect(meta.analysis.length).toBeGreaterThan(40);
      expect(meta.variables.length).toBeGreaterThan(0);
    }
  });

  it('evaluates all 34 models through the combined index', () => {
    const results = evaluateAllModels(trunkCtx);
    expect(results).toHaveLength(34);
    expect(results.map((r) => r.id)).toEqual([
      ...MODEL_REGISTRY.map((m) => m.id),
      ...ADVANCED_MODELS.map((m) => m.id),
    ]);
  }, 30000);

  it('produces finite values for every advanced model', () => {
    const results = evaluateAdvancedModels(spatialCtx);
    expect(results.map((r) => r.id)).toEqual(ADVANCED_MODELS.map((m) => m.id));
    for (const result of results) {
      expect(Number.isFinite(result.value)).toBe(true);
      expect(result.display.length).toBeGreaterThan(0);
      expect(result.detail.length).toBeGreaterThan(10);
    }
  }, 30000);
});

describe('15 · Sinkhorn-Knopp optimal transport', () => {
  it('matches the target marginals', () => {
    const supply = [0.2, 0.3, 0.5];
    const demand = [0.5, 0.25, 0.25];
    const cost = [
      [0, 1, 2],
      [1, 0, 1],
      [2, 1, 0],
    ];
    const res = sinkhornKnopp(supply, demand, cost, 0.6, 1000);
    const rows = res.transport.map((row) => row.reduce((s, x) => s + x, 0));
    const cols = supply.map((_, j) => res.transport.reduce((s, row) => s + row[j], 0));
    supply.forEach((x, i) => expect(rows[i]).toBeCloseTo(x, 5));
    demand.forEach((x, j) => expect(cols[j]).toBeCloseTo(x, 5));
    expect(res.cost).toBeGreaterThan(0);
  });

  it('is deterministic and reports an imbalance', () => {
    const a = sinkhornKnopp([1, 1], [1, 1], [[0, 2], [2, 0]]);
    const b = sinkhornKnopp([1, 1], [1, 1], [[0, 2], [2, 0]]);
    expect(a.transport).toEqual(b.transport);
    expect(a.imbalance).toBeLessThan(1e-6);
  });
});

describe('16 · Gomory-Hu cut tree', () => {
  const nodes = ['A', 'B', 'C', 'D'];
  const links = [
    { from: 'A', to: 'B', capacity: 2 },
    { from: 'B', to: 'C', capacity: 3 },
    { from: 'C', to: 'A', capacity: 4 },
    { from: 'C', to: 'D', capacity: 5 },
    { from: 'D', to: 'A', capacity: 1 },
  ];

  it('builds n−1 tree edges', () => {
    const res = gomoryHu(nodes, links);
    expect(res.tree).toHaveLength(nodes.length - 1);
  });

  it('reproduces every pairwise min-cut', () => {
    const res = gomoryHu(nodes, links);
    for (const a of nodes) {
      for (const b of nodes) {
        if (a === b) continue;
        const direct = edmondsKarp(nodes, links, a, b).value;
        expect(res.minCuts[a][b]).toBeCloseTo(direct, 9);
      }
    }
  });

  it('exposes the global min-cut as the weakest tree edge', () => {
    const res = gomoryHu(nodes, links);
    const global = Math.min(...res.tree.map((e) => e.cut));
    const pairwise = Math.min(
      ...nodes.flatMap((a) => nodes.filter((b) => b !== a).map((b) => res.minCuts[a][b])),
    );
    expect(global).toBeCloseTo(pairwise, 9);
  });
});

describe('17 · Fiedler connectivity', () => {
  it('yields n/(n−1) for a complete graph', () => {
    const K4 = [
      [0, 1, 1, 1],
      [1, 0, 1, 1],
      [1, 1, 0, 1],
      [1, 1, 1, 0],
    ];
    expect(fiedlerValue(K4).lambda2).toBeCloseTo(4 / 3, 6);
  });

  it('is zero for a disconnected graph', () => {
    const split = [
      [0, 1, 0, 0],
      [1, 0, 0, 0],
      [0, 0, 0, 1],
      [0, 0, 1, 0],
    ];
    expect(fiedlerValue(split).lambda2).toBeLessThan(1e-6);
  });

  it('rises when a path is closed into a cycle', () => {
    const path = [
      [0, 1, 0, 0],
      [1, 0, 1, 0],
      [0, 1, 0, 1],
      [0, 0, 1, 0],
    ];
    const cycle = path.map((row) => [...row]);
    cycle[0][3] = 1;
    cycle[3][0] = 1;
    expect(fiedlerValue(cycle).lambda2).toBeGreaterThan(fiedlerValue(path).lambda2);
  });
});

describe('18 · Katz and eigenvector centrality', () => {
  it('is uniform on a complete graph', () => {
    const K4 = [
      [0, 1, 1, 1],
      [1, 0, 1, 1],
      [1, 1, 0, 1],
      [1, 1, 1, 0],
    ];
    const res = katzCentrality(K4);
    for (const x of res.katz) expect(x).toBeCloseTo(0.25, 6);
    expect(res.katz.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 9);
    expect(res.lambdaMax).toBeGreaterThan(0);
  });

  it('ranks the star centre above its leaves', () => {
    const star = [
      [0, 1, 1, 1],
      [1, 0, 0, 0],
      [1, 0, 0, 0],
      [1, 0, 0, 0],
    ];
    const res = katzCentrality(star);
    expect(res.katz[0]).toBeGreaterThan(res.katz[1]);
    expect(res.eigenvector[0]).toBeGreaterThan(res.eigenvector[1]);
  });
});

describe('19 · RK4 arms race', () => {
  it('matches the analytic solution for a decoupled linear system', () => {
    const path = rk4Trajectory(([x, y]) => [-x, -2 * y], [1, 1], 0.01, 100);
    const [x, y] = path[path.length - 1];
    expect(x).toBeCloseTo(Math.exp(-1), 5);
    expect(y).toBeCloseTo(Math.exp(-2), 5);
  });

  it('stays at equilibrium when started there', () => {
    const p = { a: 0.25, b: 0.2, m: 0.35, n: 0.4, r: 0.1, s: 0.12 };
    const det = p.m * p.n - p.a * p.b;
    const x = (p.a * p.s + p.n * p.r) / det;
    const y = (p.m * p.s + p.b * p.r) / det;
    const res = armsRaceRk4(p, [x, y], 0.05, 100);
    expect(res.final[0]).toBeCloseTo(x, 6);
    expect(res.final[1]).toBeCloseTo(y, 6);
  });

  it('classifies stability from mn − ab', () => {
    expect(armsRaceRk4({ a: 0.1, b: 0.1, m: 0.5, n: 0.5, r: 0, s: 0 }).stable).toBe(true);
    expect(armsRaceRk4({ a: 1, b: 1, m: 0.2, n: 0.2, r: 0, s: 0 }).stable).toBe(false);
  });
});

describe('20 · Moran’s I', () => {
  const line: [number, number][] = [
    [77, 28],
    [78, 28],
    [79, 28],
    [80, 28],
    [81, 28],
    [82, 28],
  ];

  it('is positive for clustered values', () => {
    expect(moransI([1, 1, 1, 2, 2, 2], line, 150).i).toBeGreaterThan(0);
  });

  it('is negative for a checkerboard', () => {
    expect(moransI([1, 2, 1, 2, 1, 2], line, 150).i).toBeLessThan(0);
  });

  it('is deterministic and reports the expected value', () => {
    const a = moransI([3, 4, 6, 9], line);
    const b = moransI([3, 4, 6, 9], line);
    expect(a).toEqual(b);
    expect(a.expected).toBeCloseTo(-1 / 3, 9);
  });
});

describe('21 · Huff market capture', () => {
  it('produces probability rows that sum to one', () => {
    const matrix = huffProbabilities(
      [[77, 28], [72, 19]],
      [[77, 28], [88, 22], [72, 19]],
      [10, 5, 8],
    );
    for (const row of matrix) {
      expect(row.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 12);
    }
  });

  it('favours closer and more attractive hubs', () => {
    const matrix = huffProbabilities([[77, 28]], [[77.1, 28], [90, 20]], [1, 1]);
    expect(matrix[0][0]).toBeGreaterThan(matrix[0][1]);
    const stronger = huffProbabilities([[77, 28]], [[77.1, 28], [90, 20]], [10, 1]);
    expect(stronger[0][0]).toBeGreaterThan(matrix[0][0]);
  });
});

describe('22 · Cournot-Bertrand oligopoly', () => {
  it('is symmetric with equal costs', () => {
    const res = cournotBertrand({
      intercept: 100,
      slope: 1,
      costs: [20, 20],
      tolls: [0, 0],
      distances: [100, 100],
    });
    expect(res.quantities[0]).toBeCloseTo(res.quantities[1], 9);
    expect(res.profits[0]).toBeCloseTo(res.profits[1], 9);
    expect(res.price).toBeCloseTo(140 / 3, 6);
  });

  it('raises price and lowers quantity under a toll', () => {
    const free = cournotBertrand({ intercept: 100, slope: 1, costs: [20, 22], tolls: [0, 0], distances: [100, 90] });
    const taxed = cournotBertrand({ intercept: 100, slope: 1, costs: [20, 22], tolls: [0.1, 0.1], distances: [100, 90] });
    expect(taxed.price).toBeGreaterThan(free.price);
    expect(taxed.quantities[0] + taxed.quantities[1]).toBeLessThan(free.quantities[0] + free.quantities[1]);
    expect(taxed.tariffRevenue).toBeGreaterThan(0);
  });
});

describe('23 · Percolation resilience', () => {
  const nodes = 6;
  const chain = Array.from({ length: nodes - 1 }, (_, i) => ({ a: i, b: i + 1 }));
  const complete = Array.from({ length: nodes }, (_, i) =>
    Array.from({ length: nodes }, (_, j) => ({ a: i, b: j })),
  )
    .flat()
    .filter((e) => e.a < e.b);

  it('is deterministic with a non-decreasing giant component', () => {
    const a = percolationThreshold(nodes, chain, 20, 3);
    const b = percolationThreshold(nodes, chain, 20, 3);
    expect(a).toEqual(b);
    for (let i = 1; i < a.curve.length; i++) {
      expect(a.curve[i].giant).toBeGreaterThanOrEqual(a.curve[i - 1].giant - 1e-12);
    }
  });

  it('collapses at p = 1 without any edges', () => {
    expect(percolationThreshold(nodes, [], 10, 1).pc).toBe(1);
  });

  it('is more resilient with a denser network', () => {
    const sparse = percolationThreshold(nodes, chain, 30, 5).pc;
    const dense = percolationThreshold(nodes, complete, 30, 5).pc;
    expect(dense).toBeLessThanOrEqual(sparse);
  });
});

describe('24 · Time-dependent A* isochrones', () => {
  const graph = {
    a: [{ to: 'b', hours: 1 }, { to: 'c', hours: 4 }],
    b: [{ to: 'a', hours: 1 }, { to: 'c', hours: 1 }],
    c: [{ to: 'a', hours: 4 }, { to: 'b', hours: 1 }],
  };

  it('matches Dijkstra with a zero heuristic', () => {
    const dist = dijkstraTimes(graph, 'a');
    const route = aStar(graph, 'a', 'c', () => 0);
    expect(route?.cost).toBeCloseTo(dist.c, 9);
  });

  it('matches Dijkstra with an admissible heuristic', () => {
    const heuristic = (node: string) => (node === 'c' ? 0 : node === 'b' ? 1 : 2);
    const dist = dijkstraTimes(graph, 'a');
    expect(aStar(graph, 'a', 'c', heuristic)?.cost).toBeCloseTo(dist.c, 9);
  });

  it('returns null for unreachable targets', () => {
    expect(aStar({ a: [] }, 'a', 'b', () => 0)).toBeNull();
  });

  it('slows river travel in a monsoon failure', () => {
    const river = trunkCtx.scenario.corridors.find((c) => c.mode === 'river');
    if (!river) throw new Error('expected a river corridor');
    const normal = seasonalGraph(trunkCtx);
    const failure = seasonalGraph({ ...trunkCtx, monsoon: 'failure' });
    const n = normal[river.from].find((l) => l.to === river.to)?.hours ?? 0;
    const f = failure[river.from].find((l) => l.to === river.to)?.hours ?? 0;
    expect(f).toBeGreaterThan(n);
  });
});

describe('25 · Turchin SDT PSI ODE', () => {
  const base = {
    population: 1000,
    elites: 50,
    wage: 1,
    capacity: 1200,
    offices: 10,
    fiscal: 1.2,
    years: 80,
  };

  it('produces a bounded trajectory and a peak', () => {
    const res = sdtPsiOde(base);
    expect(res.trajectory).toHaveLength(81);
    expect(res.trajectory.every((x) => x >= 0 && x <= 1)).toBe(true);
    expect(res.peak).toBeGreaterThan(0);
    expect(res.peakYear).toBeGreaterThanOrEqual(0);
    expect(res.peakYear).toBeLessThanOrEqual(80);
  });

  it('is deterministic', () => {
    expect(sdtPsiOde(base)).toEqual(sdtPsiOde(base));
  });

  it('responds to elite overproduction', () => {
    const calm = sdtPsiOde({ ...base, eliteGrowth: 0.01 });
    const stressed = sdtPsiOde({ ...base, eliteGrowth: 0.06 });
    expect(stressed.peak).toBeGreaterThanOrEqual(calm.peak);
  });
});

describe('26 · Stommel monsoon hysteresis', () => {
  it('has distinct tipping points and a positive width', () => {
    const res = stommelHysteresis({ coupling: 1.2 });
    expect(res.tippingUp).toBeGreaterThan(res.tippingDown);
    expect(res.width).toBeGreaterThan(0);
  });

  it('tracks the analytic hysteresis width', () => {
    const res = stommelHysteresis({ coupling: 1.2, resolution: 120 });
    expect(Math.abs(res.width - res.analyticWidth)).toBeLessThan(0.25);
  });

  it('widens with stronger coupling and is deterministic', () => {
    const weak = stommelHysteresis({ coupling: 0.8 });
    const strong = stommelHysteresis({ coupling: 1.6 });
    expect(strong.width).toBeGreaterThan(weak.width);
    expect(strong).toEqual(stommelHysteresis({ coupling: 1.6 }));
  });
});

describe('27 · Malthus-Boserup dynamics', () => {
  const base = {
    population: 1000,
    productivity: 1,
    growth: 0.02,
    innovation: 0.0005,
    mortality: 0.01,
    carryingBase: 1000,
    tech: 500,
    years: 60,
  };

  it('produces parallel population and productivity histories', () => {
    const res = malthusBoserupOde(base);
    expect(res.population).toHaveLength(61);
    expect(res.productivity).toHaveLength(61);
    expect(res.population.every((x) => x >= 0)).toBe(true);
  });

  it('raises the carrying capacity with innovation', () => {
    const slow = malthusBoserupOde({ ...base, innovation: 0.0001 });
    const fast = malthusBoserupOde({ ...base, innovation: 0.002 });
    expect(fast.peak).toBeGreaterThan(slow.peak);
  });

  it('flags famine on an initial overshoot', () => {
    expect(
      malthusBoserupOde({ ...base, population: 1200, carryingBase: 500, tech: 0, growth: 0.04 }).famine,
    ).toBe(true);
  });

  it('is deterministic', () => {
    expect(malthusBoserupOde(base)).toEqual(malthusBoserupOde(base));
  });
});

describe('28 · SIR-V metapopulation', () => {
  const patches = [
    { s: 9990, i: 10, r: 0, v: 0 },
    { s: 10000, i: 0, r: 0, v: 0 },
    { s: 8000, i: 0, r: 0, v: 0 },
  ];
  const mobility = [
    [0, 0.5, 0.5],
    [0.5, 0, 0.5],
    [0.5, 0.5, 0],
  ];
  const base = {
    patches,
    mobility,
    beta: 0.6,
    gamma: 0.1,
    nu: 0.01,
    tau: 0.005,
    days: 120,
    dt: 0.5,
  };

  it('conserves population and produces an epidemic peak', () => {
    const res = sirvMetapopulation(base);
    expect(res.conserved).toBe(true);
    expect(res.peak).toBeGreaterThan(10);
    expect(res.attack).toBeGreaterThan(0);
    expect(res.attack).toBeLessThanOrEqual(1);
  });

  it('spreads to connected patches through mobility', () => {
    const res = sirvMetapopulation(base);
    const maxPatch2 = Math.max(...res.series.map((row) => row[1]));
    expect(maxPatch2).toBeGreaterThan(0);
    const isolated = sirvMetapopulation({
      ...base,
      mobility: [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ],
    });
    expect(Math.max(...isolated.series.map((row) => row[1]))).toBe(0);
  });

  it('vaccinates more with a higher rate', () => {
    const low = sirvMetapopulation(base).vaccinated.reduce((s, x) => s + x, 0);
    const high = sirvMetapopulation({ ...base, nu: 0.05 }).vaccinated.reduce((s, x) => s + x, 0);
    expect(high).toBeGreaterThan(low);
  });
});

describe('29 · Hawkes cascades', () => {
  it('computes the branching ratio and expected count', () => {
    const res = hawkesExpected(1, 0.4, 1, 100);
    expect(res.branching).toBeCloseTo(0.4, 9);
    expect(res.expected).toBeCloseTo(100 / 0.6, 9);
    expect(res.stable).toBe(true);
    expect(hawkesExpected(1, 2, 1, 100).stable).toBe(false);
  });

  it('simulates deterministically and recovers the branching ratio', () => {
    const first = hawkesSimulate(0.5, 0.5, 1, 200, 3);
    const second = hawkesSimulate(0.5, 0.5, 1, 200, 3);
    expect(first).toEqual(second);
    const estimate = estimateBranching(first.length, 0.5, 200);
    expect(Math.abs(estimate - 0.5)).toBeLessThan(0.2);
  });

  it('estimates zero branching when events equal the background', () => {
    expect(estimateBranching(100, 0.5, 200)).toBe(0);
  });
});

describe('30 · HMM regime switching', () => {
  it('recovers four synthetic regimes and improves likelihood', () => {
    const rnd = mulberry32(42);
    const clusters = [10, 22, 35, 48];
    const observations = Array.from({ length: 64 }, (_, i) => clusters[i % 4] + (rnd() - 0.5) * 2);
    const res = hmmFit(observations, 4, 15);
    const means = [...res.means].sort((a, b) => a - b);
    clusters.forEach((c, i) => expect(Math.abs(means[i] - c)).toBeLessThan(5));
    expect(res.path).toHaveLength(observations.length);
    expect(res.history[res.history.length - 1]).toBeGreaterThan(res.history[0]);
    expect(res.logLikelihood).toBeLessThan(Infinity);
  });

  it('is deterministic', () => {
    const obs = [1, 1.1, 5, 5.2, 1.2, 5.1, 9, 9.1, 5, 1];
    expect(hmmFit(obs, 3, 5)).toEqual(hmmFit(obs, 3, 5));
  });
});

describe('31 · JS divergence & NCD', () => {
  it('is zero for identical distributions and symmetric otherwise', () => {
    expect(jsDivergence([0.5, 0.5], [0.5, 0.5])).toBeCloseTo(0, 12);
    const p = [0.7, 0.2, 0.1];
    const q = [0.2, 0.3, 0.5];
    expect(jsDivergence(p, q)).toBeCloseTo(jsDivergence(q, p), 12);
    expect(jsDivergence(p, q)).toBeGreaterThan(0);
    expect(jsDivergence(p, q)).toBeLessThanOrEqual(Math.log(2) + 1e-12);
  });

  it('orders divergence by similarity', () => {
    const base = [0.5, 0.3, 0.2];
    const near = [0.48, 0.31, 0.21];
    const far = [0.1, 0.1, 0.8];
    expect(jsDivergence(base, near)).toBeLessThan(jsDivergence(base, far));
  });

  it('separates similar from unrelated strings with NCD', () => {
    const a = 'the atlas chronicle records the road';
    const same = a;
    const other = 'zzzz qqqq xxxx vvvv';
    expect(normalizedCompressionDistance(a, same)).toBeLessThan(
      normalizedCompressionDistance(a, other),
    );
  });

  it('reports entropy extremes', () => {
    expect(entropy([1, 1, 1, 1])).toBeCloseTo(Math.log(4), 12);
    expect(entropy([1, 0, 0, 0])).toBeCloseTo(0, 12);
  });
});

describe('32 · Leontief multipliers', () => {
  const A = [
    [0.2, 0.1],
    [0.15, 0.25],
  ];

  it('inverts I − A', () => {
    const inverse = leontiefInverse(A);
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 2; j++) {
        const value = inverse[i].reduce((s, x, k) => s + x * ((k === j ? 1 : 0) - A[k][j]), 0);
        expect(value).toBeCloseTo(i === j ? 1 : 0, 12);
      }
    }
  });

  it('matches the analytic 2×2 inverse', () => {
    const inverse = leontiefInverse(A);
    const det = 0.8 * 0.75 - 0.1 * 0.15;
    expect(inverse[0][0]).toBeCloseTo(0.75 / det, 12);
    expect(inverse[0][1]).toBeCloseTo(0.1 / det, 12);
    expect(inverse[1][0]).toBeCloseTo(0.15 / det, 12);
    expect(inverse[1][1]).toBeCloseTo(0.8 / det, 12);
  });

  it('propagates a demand shock with multipliers above one', () => {
    const res = leontiefShock(A, [10, 5]);
    expect(res.total).toBeGreaterThan(15);
    expect(res.multipliers.every((m) => m > 1)).toBe(true);
    expect(leontiefShock(A, [20, 5]).total).toBeGreaterThan(res.total);
  });
});

describe('33 · Lotka-Volterra cycles', () => {
  const base = { prey: 40, predator: 12, alpha: 0.6, beta: 0.015, delta: 0.008, gamma: 0.3, dt: 0.01, steps: 800 };

  it('stays at equilibrium when started there', () => {
    const eq: [number, number] = [0.3 / 0.008, 0.6 / 0.015];
    const res = lotkaVolterra({ ...base, prey: eq[0], predator: eq[1] });
    expect(res.prey[res.prey.length - 1]).toBeCloseTo(eq[0], 4);
    expect(res.predator[res.predator.length - 1]).toBeCloseTo(eq[1], 4);
  });

  it('conserves the first integral and oscillates', () => {
    const res = lotkaVolterra(base);
    expect(res.invariantVariation).toBeLessThan(1e-4);
    expect(res.amplitude).toBeGreaterThan(0.5);
  });

  it('is deterministic', () => {
    expect(lotkaVolterra(base).prey).toEqual(lotkaVolterra(base).prey);
  });
});

describe('34 · PageRank / random walk with restart', () => {
  const complete = [
    [0, 1, 1, 1],
    [1, 0, 1, 1],
    [1, 1, 0, 1],
    [1, 1, 1, 0],
  ];

  it('normalises to a probability distribution', () => {
    const rank = pageRank(complete);
    expect(rank.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 12);
    for (const x of rank) expect(x).toBeCloseTo(0.25, 9);
  });

  it('returns the restart vector with zero damping', () => {
    const rank = pageRank(complete, 0, [0, 1, 0, 0]);
    expect(rank).toEqual([0, 1, 0, 0]);
  });

  it('concentrates on the restart node', () => {
    const rank = pageRank([[0, 0, 0], [0, 0, 0], [0, 0, 0]], 0.85, [1, 0, 0]);
    expect(rank[0]).toBeGreaterThan(0.99);
  });

  it('shifts mass toward a sink as damping rises', () => {
    const weights = [
      [0, 1, 0],
      [0, 0, 1],
      [0, 0, 1],
    ];
    const low = pageRank(weights, 0.2);
    const high = pageRank(weights, 0.95);
    expect(high[2]).toBeGreaterThan(low[2]);
  });
});
