import { describe, expect, it } from 'vitest';
import type { DiploAction } from '../data/types';
import { SCENARIO_BY_ID } from '../data/scenarios';
import { simulate } from './econ';
import { historicalChoices } from './timeline';
import {
  MODEL_REGISTRY,
  evaluateModels,
  fisherKppSpeed,
  fisherKppStep,
  gravityFlow,
  greatCircleArc,
  klDivergence,
  maxflowModel,
  monteCarloBands,
  muskingumRoute,
  normalize,
  qreModel,
  richardsonSystem,
  seir,
  solowPath,
  solowSteadyState,
  solveQre,
  strahlerOrder,
  turchinPsi,
  type ModelContext,
} from './models';

const scenario = SCENARIO_BY_ID['grand-trunk'];
const firstDecision = scenario.decisions[0];
const altPath = [{ decisionId: firstDecision.id, optionId: firstDecision.options[2].id }];
const year = 1700;
const sim = simulate(scenario, year, altPath);
const ghost = simulate(scenario, year, historicalChoices(scenario, year));
const ctx: ModelContext = {
  scenario,
  year,
  sim,
  ghost,
  path: altPath,
  monsoon: 'normal',
  dams: [],
  gauge: 'auto',
};

describe('model registry', () => {
  it('holds 14 unique, fully documented models', () => {
    expect(MODEL_REGISTRY).toHaveLength(14);
    expect(new Set(MODEL_REGISTRY.map((m) => m.id)).size).toBe(14);
    for (const meta of MODEL_REGISTRY) {
      expect(meta.equation.length).toBeGreaterThan(10);
      expect(meta.analysis.length).toBeGreaterThan(40);
      expect(meta.engine.length).toBeGreaterThan(3);
      expect(meta.variables.length).toBeGreaterThan(0);
      expect(['Go', 'Python', 'TypeScript']).toContain(meta.group);
    }
  });
});

describe('1 · Tinbergen gravity', () => {
  it('is symmetric in the two masses', () => {
    expect(gravityFlow(300, 200, 500, 0.1)).toBeCloseTo(gravityFlow(200, 300, 500, 0.1), 10);
  });

  it('decays with distance and tariff friction', () => {
    const near = gravityFlow(300, 200, 300, 0.1);
    const far = gravityFlow(300, 200, 1200, 0.1);
    const taxed = gravityFlow(300, 200, 300, 0.5);
    expect(near).toBeGreaterThan(far);
    expect(near).toBeGreaterThan(taxed);
  });

  it('penalises borders', () => {
    expect(gravityFlow(300, 200, 500, 0.1, 0)).toBeGreaterThan(gravityFlow(300, 200, 500, 0.1, 0.2));
  });
});

describe('2 · max flow / min cut', () => {
  it('reports a positive flow equal to the min-cut capacity', () => {
    const res = maxflowModel(ctx);
    expect(res.value).toBeGreaterThan(0);
    expect(res.detail).toContain('Min-cut');
    expect(res.detail).toContain('Conservation holds');
  });
});

describe('3 · Krugman agglomeration', () => {
  it('returns a finite share drift and a regime label', () => {
    const res = evaluateModels(ctx).find((m) => m.id === 'krugman')!;
    expect(Number.isFinite(res.value)).toBe(true);
    expect(res.value).toBeGreaterThanOrEqual(0);
    expect(res.detail).toMatch(/regime/);
    expect(res.series).toHaveLength(scenario.hubs.length);
  });
});

describe('4 · Muskingum routing & Strahler order', () => {
  it('has routing weights summing to one', () => {
    const res = muskingumRoute([1, 2, 3, 2, 1]);
    expect(res.c0 + res.c1 + res.c2).toBeCloseTo(1, 12);
  });

  it('preserves hydrograph length and attenuates the peak', () => {
    const inflow = Array.from({ length: 24 }, (_, t) => 10 + 8 * Math.sin((Math.PI * t) / 23));
    const res = muskingumRoute(inflow);
    expect(res.outflow).toHaveLength(inflow.length);
    expect(res.peakOut).toBeLessThanOrEqual(res.peakIn + 1e-9);
  });

  it('converges to a constant inflow', () => {
    const res = muskingumRoute(new Array(40).fill(5));
    expect(res.outflow[res.outflow.length - 1]).toBeCloseTo(5, 2);
  });

  it('computes Horton-Strahler stream orders', () => {
    expect(strahlerOrder([['a', 'b'], ['b', 'c']]).order).toBe(1);
    expect(strahlerOrder([['hub', 'x'], ['hub', 'y'], ['hub', 'z']]).order).toBe(2);
    expect(
      strahlerOrder([
        ['root', 'a'], ['root', 'b'],
        ['a', 'a1'], ['a', 'a2'],
        ['b', 'b1'], ['b', 'b2'],
      ]).order,
    ).toBe(3);
  });
});

describe('5 · QRE', () => {
  const actions: DiploAction[] = ['treaty', 'corridor', 'neutral', 'tariff'];
  const payoff = (a: DiploAction, b: DiploAction): [number, number] => [
    a === 'treaty' ? 3 : a === b ? 1 : 0,
    b === 'treaty' ? 3 : 0,
  ];

  it('produces probability distributions summing to one', () => {
    const res = solveQre(actions, payoff, 2);
    for (const dist of [res.a, res.b]) {
      expect(actions.reduce((s, a) => s + dist[a], 0)).toBeCloseTo(1, 10);
    }
  });

  it('approaches uniform play as λ → 0', () => {
    const res = solveQre(actions, payoff, 0.01);
    for (const a of actions) expect(res.a[a]).toBeCloseTo(0.25, 1);
  });

  it('concentrates on the best response as λ grows', () => {
    const low = solveQre(actions, payoff, 0.5);
    const high = solveQre(actions, payoff, 40);
    expect(Math.max(...actions.map((a) => high.a[a]))).toBeGreaterThan(
      Math.max(...actions.map((a) => low.a[a])),
    );
  });

  it('reports Nash alongside QRE in the model', () => {
    expect(qreModel(ctx).detail).toContain('Nash');
  });
});

describe('6 · Turchin PSI', () => {
  const base = {
    population: 1_000_000,
    realWage: 1.1,
    incomePerCapita: 800,
    elites: 40,
    offices: 8,
    debt: 300,
    revenue: 200,
  };

  it('stays inside its normalised bounds', () => {
    const res = turchinPsi(base);
    expect(res.psi).toBeGreaterThanOrEqual(0);
    expect(res.normalized).toBeGreaterThanOrEqual(0);
    expect(res.normalized).toBeLessThan(1);
  });

  it('matches the component definitions', () => {
    const res = turchinPsi(base);
    expect(res.mmp).toBeCloseTo(base.population / (base.realWage * base.incomePerCapita), 8);
    expect(res.emp).toBeCloseTo(base.elites / base.offices, 8);
    expect(res.sfd).toBeCloseTo(base.debt / base.revenue, 8);
    expect(res.psi).toBeCloseTo(res.mmp * res.emp * res.sfd, 8);
  });

  it('rises with fiscal distress', () => {
    expect(turchinPsi({ ...base, debt: 900 }).normalized).toBeGreaterThan(turchinPsi(base).normalized);
  });
});

describe('7 · Richardson arms race', () => {
  it('is stable when αβ > kl', () => {
    const res = richardsonSystem({ alpha: 1, beta: 1, k: 0.3, l: 0.3, g: 0.1, h: 0.1 });
    expect(res.margin).toBeCloseTo(0.91, 10);
    expect(res.stable).toBe(true);
    expect(res.eigenvalues[0]).toBeLessThan(0);
    expect(res.eigenvalues[1]).toBeLessThan(0);
  });

  it('escalates when kl > αβ', () => {
    const res = richardsonSystem({ alpha: 1, beta: 1, k: 2, l: 2, g: 0.1, h: 0.1 });
    expect(res.margin).toBeLessThan(0);
    expect(res.stable).toBe(false);
    expect(res.eigenvalues[0]).toBeGreaterThan(0);
  });

  it('solves the equilibrium of the linear system', () => {
    const p = { alpha: 1.2, beta: 0.9, k: 0.25, l: 0.3, g: 0.4, h: 0.2 };
    const res = richardsonSystem(p);
    const [x, y] = res.equilibrium;
    expect(-p.alpha * x + p.k * y + p.g).toBeCloseTo(0, 9);
    expect(p.l * x - p.beta * y + p.h).toBeCloseTo(0, 9);
  });
});

describe('8 · Fisher-KPP diffusion', () => {
  it('uses the exact wave-speed formula', () => {
    expect(fisherKppSpeed(2, 0.5)).toBeCloseTo(2 * Math.sqrt(1), 12);
    expect(fisherKppSpeed(2, 0.5, 0.5)).toBeCloseTo(1.5, 12);
    expect(fisherKppSpeed(0, 0.5)).toBe(0);
  });

  it('keeps adoption fraction bounded in [0,1]', () => {
    const next = fisherKppStep([0, 0.2, 0.5, 0.9, 1], 1, 0.1, 0.2, 0.5);
    for (const v of next) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('grows a seeded front but leaves an empty map empty', () => {
    const seeded = [1, 0, 0, 0, 0, 0, 0, 0];
    const grown = fisherKppStep(seeded, 1, 0.1, 0.2, 0.6);
    expect(grown.reduce((s, v) => s + v, 0)).toBeGreaterThan(0);
    const empty = fisherKppStep(new Array(8).fill(0), 1, 0.1, 0.2, 0.6);
    expect(empty.every((v) => v === 0)).toBe(true);
  });
});

describe('9 · Solow-Swan', () => {
  const p = { saving: 0.2, tfp: 1.2, depreciation: 0.05, populationGrowth: 0.01, alpha: 0.35 };

  it('computes the steady state analytically', () => {
    const res = solowSteadyState(p);
    expect(res.capital).toBeCloseTo(Math.pow((0.2 * 1.2) / 0.06, 1 / 0.65), 8);
    expect(res.output).toBeCloseTo(1.2 * Math.pow(res.capital, 0.35), 8);
  });

  it('raises steady-state output with a higher saving rate', () => {
    expect(solowSteadyState({ ...p, saving: 0.35 }).output).toBeGreaterThan(solowSteadyState(p).output);
  });

  it('converges toward the steady state', () => {
    const target = solowSteadyState(p).capital;
    const path = solowPath(0.1, p, 80);
    expect(Math.abs(path[path.length - 1] - target)).toBeLessThan(Math.abs(path[0] - target));
  });
});

describe('10 · SEIR', () => {
  const p = { population: 1_000_000, beta: 0.45, sigma: 1 / 5, gamma: 1 / 10, days: 160, initialInfected: 10, buffer: 0 };

  it('conserves the population through the compartments', () => {
    const res = seir(p);
    for (const point of res.series) {
      expect(point.s + point.e + point.i + point.r).toBeCloseTo(p.population, 2);
    }
  });

  it('produces an epidemic peak above the seed', () => {
    const res = seir(p);
    expect(res.peakInfected).toBeGreaterThan(p.initialInfected);
    expect(res.attackRate).toBeGreaterThan(0);
    expect(res.attackRate).toBeLessThanOrEqual(1);
  });

  it('grain buffers suppress the peak', () => {
    expect(seir({ ...p, buffer: 0.9 }).peakInfected).toBeLessThan(seir(p).peakInfected);
  });

  it('decays with zero transmission', () => {
    expect(seir({ ...p, beta: 0 }).peakInfected).toBe(p.initialInfected);
  });
});

describe('12 · great-circle geometry', () => {
  const delhi = { lon: 77.209, lat: 28.613 };
  const lahore = { lon: 74.358, lat: 31.52 };

  it('returns matching endpoints and symmetric distance', () => {
    const arc = greatCircleArc(delhi, lahore, 24);
    const [lon0, lat0] = arc.coordinates[0];
    expect(lon0).toBeCloseTo(delhi.lon, 6);
    expect(lat0).toBeCloseTo(delhi.lat, 6);
    const back = greatCircleArc(lahore, delhi, 24);
    expect(arc.distanceKm).toBeCloseTo(back.distanceKm, 9);
  });

  it('puts the midpoint equidistant from both ends', () => {
    const arc = greatCircleArc(delhi, lahore, 24);
    const mid = arc.coordinates[12];
    const midPoint = { lon: mid[0], lat: mid[1] };
    const d1 = greatCircleArc(delhi, midPoint, 8).distanceKm;
    const d2 = greatCircleArc(midPoint, lahore, 8).distanceKm;
    expect(Math.abs(d1 - d2)).toBeLessThan(arc.distanceKm * 0.01);
  });

  it('elevates the Bézier arc in the middle', () => {
    const arc = greatCircleArc(delhi, lahore, 24);
    expect(arc.elevation[0]).toBe(0);
    expect(arc.elevation[12]).toBeCloseTo(1, 10);
    expect(arc.elevation[24]).toBeCloseTo(0, 10);
  });
});

describe('13 · KL divergence', () => {
  it('is zero for identical distributions', () => {
    expect(klDivergence([0.2, 0.3, 0.5], [0.2, 0.3, 0.5])).toBeCloseTo(0, 12);
  });

  it('is non-negative and asymmetric', () => {
    const p = [0.8, 0.2];
    const q = [0.5, 0.5];
    const forward = klDivergence(p, q);
    const backward = klDivergence(q, p);
    expect(forward).toBeGreaterThan(0);
    expect(backward).toBeGreaterThan(0);
    expect(Math.abs(forward - backward)).toBeGreaterThan(0.01);
  });

  it('is invariant to input scaling', () => {
    expect(klDivergence([2, 1], [1, 1])).toBeCloseTo(klDivergence([20, 10], [1, 1]), 12);
  });

  it('normalises zero vectors safely', () => {
    expect(normalize([0, 0, 0])).toEqual([0, 0, 0]);
  });
});

describe('14 · Monte Carlo bands', () => {
  it('is deterministic and ordered', () => {
    const a = monteCarloBands(ctx, 12);
    const b = monteCarloBands(ctx, 12);
    expect(a).toEqual(b);
    expect(a.samples).toHaveLength(12);
    expect(a.p10).toBeLessThanOrEqual(a.median);
    expect(a.median).toBeLessThanOrEqual(a.p90);
    expect(a.samples.every((x) => Number.isFinite(x))).toBe(true);
  });
});

describe('evaluateModels', () => {
  it('returns every registered model with a finite value and display', () => {
    const results = evaluateModels(ctx);
    expect(results.map((r) => r.id)).toEqual(MODEL_REGISTRY.map((m) => m.id));
    for (const r of results) {
      expect(Number.isFinite(r.value)).toBe(true);
      expect(r.display.length).toBeGreaterThan(0);
      expect(r.detail.length).toBeGreaterThan(10);
    }
    const mc = results.find((r) => r.id === 'monte-carlo');
    expect(mc?.bands).toBeDefined();
  }, 30000);
});
