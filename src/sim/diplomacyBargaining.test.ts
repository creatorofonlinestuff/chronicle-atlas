import { describe, expect, it } from 'vitest';
import {
  bargainingLeverage,
  coreStability,
  defaultTreatyTerms,
  defectionThreshold,
  disagreementUtility,
  factionUtility,
  kalaiSmorodinsky,
  leverageFromLanchester,
  leverageFromSupply,
  nashBargaining,
  nucleolus,
  paretoFrontier,
  resolveLeverage,
  shapleyValue,
  solveCoalition,
  solveDiplomacyBargaining,
  treatyFrontier,
  weightedNashBargaining,
  type FactionStrength,
} from './diplomacyBargaining';

const FACTIONS: FactionStrength[] = [
  { id: 'alpha', name: 'Alpha', military: 120, supply: 0.8, casualties: 10, resolve: 0.7, wealth: 60 },
  { id: 'beta', name: 'Beta', military: 90, supply: 0.6, casualties: 25, resolve: 0.4, wealth: 45 },
  { id: 'gamma', name: 'Gamma', military: 60, supply: 0.5, casualties: 5, resolve: 0.5, wealth: 30 },
];

describe('Pareto frontier', () => {
  it('drops dominated and duplicate points and keeps the staircase', () => {
    const frontier = paretoFrontier([
      { a: 0, b: 10 },
      { a: 5, b: 5 },
      { a: 10, b: 0 },
      { a: 4, b: 4 },
      { a: 5, b: 5 },
      { a: 5, b: 6 },
    ]);
    expect(frontier).toEqual([
      { a: 0, b: 10 },
      { a: 5, b: 6 },
      { a: 10, b: 0 },
    ]);
  });

  it('handles a single point and non-finite entries', () => {
    expect(paretoFrontier([{ a: 2, b: 3 }])).toEqual([{ a: 2, b: 3 }]);
    expect(paretoFrontier([{ a: Number.NaN, b: 1 }, { a: 1, b: Number.POSITIVE_INFINITY }])).toEqual([]);
    expect(paretoFrontier([])).toEqual([]);
  });
});

describe('Nash and Kalai-Smorodinsky', () => {
  const frontier = [
    { a: 0, b: 10 },
    { a: 8, b: 4 },
    { a: 10, b: 0 },
  ];

  it('maximises the product of gains for Nash', () => {
    const result = nashBargaining(frontier, { a: 0, b: 0 });
    expect(result).not.toBeNull();
    expect(result?.point.a).toBeCloseTo(20 / 3, 6);
    expect(result?.point.b).toBeCloseTo(5, 6);
    expect(result?.product).toBeCloseTo(100 / 3, 5);
    expect(result?.product).toBeGreaterThan(32);
  });

  it('equalises ideal-gain fractions for Kalai-Smorodinsky', () => {
    const result = kalaiSmorodinsky(frontier, { a: 0, b: 0 });
    expect(result).not.toBeNull();
    expect(result?.ratios.a).toBeCloseTo(result?.ratios.b ?? -1, 9);
    expect(result?.point.a).toBeCloseTo(40 / 7, 6);
    expect(result?.point.b).toBeCloseTo(40 / 7, 6);
    expect(result?.point).not.toEqual(nashBargaining(frontier, { a: 0, b: 0 })?.point);
  });

  it('respects an interior disagreement point', () => {
    const interior = [
      { a: 2, b: 8 },
      { a: 6, b: 6 },
      { a: 9, b: 2 },
    ];
    for (const solve of [nashBargaining, kalaiSmorodinsky]) {
      const result = solve(interior, { a: 1, b: 1 });
      expect(result).not.toBeNull();
      expect(result?.gains.a).toBeGreaterThan(0);
      expect(result?.gains.b).toBeGreaterThan(0);
      expect(result?.point.a).toBeGreaterThan(1);
      expect(result?.point.b).toBeGreaterThan(1);
    }
  });

  it('returns null when nothing beats the disagreement point', () => {
    const dominated = [
      { a: 0, b: 0 },
      { a: 1, b: 0 },
      { a: 0, b: 1 },
    ];
    expect(nashBargaining(dominated, { a: 2, b: 2 })).toBeNull();
    expect(kalaiSmorodinsky(dominated, { a: 2, b: 2 })).toBeNull();
    expect(nashBargaining([], { a: 0, b: 0 })).toBeNull();
  });
});

describe('faction utilities and thresholds', () => {
  const calm = resolveLeverage({ casualtyAsymmetry: 0, supplySatisfaction: 1, bottlenecks: 0 });
  const stressed = resolveLeverage({ casualtyAsymmetry: 0, supplySatisfaction: 0.2, bottlenecks: 5 });

  it('raises thresholds under supply stress and bottlenecks', () => {
    expect(defectionThreshold(FACTIONS[0], stressed, 0, 3)).toBeGreaterThan(
      defectionThreshold(FACTIONS[0], calm, 0, 3),
    );
  });

  it('lowers thresholds with resolve', () => {
    const resolute = defectionThreshold({ ...FACTIONS[0], resolve: 1 }, calm, 0, 3);
    const wavering = defectionThreshold({ ...FACTIONS[0], resolve: 0 }, calm, 0, 3);
    expect(resolute).toBeLessThan(wavering);
  });

  it('tilts the threshold with casualty asymmetry', () => {
    const asymmetric = resolveLeverage({ casualtyAsymmetry: 0.8, supplySatisfaction: 1, bottlenecks: 0 });
    expect(defectionThreshold(FACTIONS[0], asymmetric, 0, 3)).toBeGreaterThan(
      defectionThreshold(FACTIONS[0], asymmetric, 1, 3),
    );
  });

  it('derives leverage from Lanchester losses and Sinkhorn reports', () => {
    expect(leverageFromLanchester({ invariants: { attackerLosses: 30, defenderLosses: 10 } })).toBeCloseTo(-0.5, 9);
    expect(leverageFromLanchester({ invariants: { attackerLosses: 0, defenderLosses: 0 } })).toBe(0);
    expect(
      leverageFromSupply({ result: { colSums: [5, 5], totalDemand: 20 }, alerts: [{}, {}] }),
    ).toEqual({ supplySatisfaction: 0.5, bottlenecks: 2 });
    const combined = bargainingLeverage({
      lanchester: { invariants: { attackerLosses: 30, defenderLosses: 10 } },
      supply: { result: { colSums: [5, 5], totalDemand: 20 }, alerts: [{}] },
    });
    expect(combined.casualtyAsymmetry).toBeCloseTo(-0.5, 9);
    expect(combined.supplySatisfaction).toBeCloseTo(0.5, 9);
    expect(combined.bottlenecks).toBe(1);
  });

  it('clamps leverage and utility stays finite', () => {
    const leverage = resolveLeverage({ casualtyAsymmetry: 9, supplySatisfaction: -3, bottlenecks: -1 });
    expect(leverage).toEqual({ casualtyAsymmetry: 1, supplySatisfaction: 0, bottlenecks: 0 });
    for (let index = 0; index < FACTIONS.length; index++) {
      expect(Number.isFinite(factionUtility(FACTIONS[index], leverage, index, 3))).toBe(true);
      expect(Number.isFinite(disagreementUtility(FACTIONS[index], leverage, index, 3))).toBe(true);
    }
  });
});

describe('coalition solver', () => {
  const terms = defaultTreatyTerms(FACTIONS);
  const baseInput = {
    factions: FACTIONS,
    terms,
    leverage: { casualtyAsymmetry: 0.2, supplySatisfaction: 0.85, bottlenecks: 1 },
  };

  it('builds a feasible frontier from the terms', () => {
    const frontier = treatyFrontier({ factions: FACTIONS, terms, leverage: resolveLeverage(baseInput.leverage) });
    expect(frontier.length).toBeGreaterThan(1);
    for (const point of frontier) {
      expect(Number.isFinite(point.a)).toBe(true);
      expect(Number.isFinite(point.b)).toBe(true);
    }
  });

  it('enumerates every signatory subset and recommends a stable bargain', () => {
    const solution = solveDiplomacyBargaining(baseInput);
    expect(solution.evaluated).toBe(4); // n = 3: 3 pairs + the full set
    expect(solution.outcomes).toHaveLength(4);
    expect(solution.recommended).not.toBeNull();
    expect(solution.nash).not.toBeNull();
    expect(solution.kalaiSmorodinsky).not.toBeNull();
    expect(Object.keys(solution.thresholds)).toEqual(['alpha', 'beta', 'gamma']);
  });

  it('is deterministic', () => {
    expect(JSON.stringify(solveDiplomacyBargaining(baseInput))).toBe(
      JSON.stringify(solveDiplomacyBargaining(baseInput)),
    );
  });

  it('flags defectors when supply collapses and asymmetry is severe', () => {
    const weakAlly: FactionStrength = { ...FACTIONS[1], military: 1, supply: 0, resolve: 0 };
    const harsh = solveCoalition(
      {
        factions: [FACTIONS[0], weakAlly, FACTIONS[2]],
        terms: [{ id: 'transit', kind: 'transit', label: 'One-sided transit', transfers: { alpha: 8 } }],
        leverage: { casualtyAsymmetry: 1, supplySatisfaction: 0, bottlenecks: 12 },
      },
      ['alpha', 'beta'],
    );
    expect(harsh.members).toEqual(['alpha', 'beta']);
    expect(harsh.excluded).toEqual(['gamma']);
    expect(harsh.defectors).toContain('beta');
    expect(harsh.stable).toBe(false);
  });

  it('handles the full set without a counterparty', () => {
    const full = solveCoalition(baseInput, ['alpha', 'beta', 'gamma']);
    expect(full.excluded).toEqual([]);
    expect(full.members).toHaveLength(3);
    expect(Number.isFinite(full.coalitionPayoff)).toBe(true);
  });

  it('counts 11 coalitions for four factions', () => {
    const four = [...FACTIONS, { id: 'delta', name: 'Delta', military: 40, supply: 0.4, casualties: 2, resolve: 0.3, wealth: 20 }];
    const solution = solveDiplomacyBargaining({ factions: four, terms: defaultTreatyTerms(four) });
    expect(solution.evaluated).toBe(11);
  });

  it('validates the input', () => {
    expect(() => solveDiplomacyBargaining({ factions: [FACTIONS[0]], terms })).toThrow(/two factions/);
    expect(() =>
      solveDiplomacyBargaining({ factions: [FACTIONS[0], FACTIONS[0]], terms }),
    ).toThrow(/duplicate/);
    expect(() =>
      solveDiplomacyBargaining({
        factions: Array.from({ length: 9 }, (_, i) => ({ ...FACTIONS[0], id: `f${i}` })),
        terms,
      }),
    ).toThrow(/at most 8/);
    expect(() =>
      solveDiplomacyBargaining({
        factions: [FACTIONS[0], { ...FACTIONS[1], military: Number.NaN }],
        terms,
      }),
    ).toThrow(/non-finite/);
  });

  it('always offers the three treaty kinds', () => {
    const defaults = defaultTreatyTerms(FACTIONS);
    expect(defaults.map((term) => term.kind)).toEqual(['ceasefire', 'transit', 'alliance']);
    expect(defaults.every((term) => Object.keys(term.transfers).length > 0)).toBe(true);
    expect(defaultTreatyTerms([])).toEqual([]);
  });
});

describe('weighted Nash', () => {
  const frontier = [
    { a: 0, b: 10 },
    { a: 8, b: 4 },
    { a: 10, b: 0 },
  ];

  it('shifts the solution toward the heavier player', () => {
    const plain = nashBargaining(frontier, { a: 0, b: 0 });
    const weighted = weightedNashBargaining(frontier, { a: 0, b: 0 }, [4, 1]);
    expect(weighted).not.toBeNull();
    expect(weighted?.method).toBe('weighted-nash');
    expect(weighted?.weights).toEqual({ a: 4, b: 1 });
    expect(weighted!.point.a).toBeGreaterThan(plain!.point.a);
    expect(weighted!.point.b).toBeLessThan(plain!.point.b);
    // Pinned for Python parity (tests/python/test_diplomacy_solver.py).
    expect(weighted!.point.a).toBeCloseTo(8, 6);
    expect(weighted!.point.b).toBeCloseTo(4, 6);
  });

  it('recovers Nash at equal weights and rejects bad weights', () => {
    const plain = nashBargaining(frontier, { a: 0, b: 0 });
    const weighted = weightedNashBargaining(frontier, { a: 0, b: 0 }, [1, 1]);
    expect(weighted?.point.a).toBeCloseTo(plain!.point.a, 6);
    expect(weighted?.point.b).toBeCloseTo(plain!.point.b, 6);
    expect(() => weightedNashBargaining(frontier, { a: 0, b: 0 }, [0, 1])).toThrow(/positive/);
    expect(() => weightedNashBargaining(frontier, { a: 0, b: 0 }, [1, Number.NaN])).toThrow(/positive/);
  });
});

describe('Shapley value and core', () => {
  it('is efficient and symmetric on a symmetric game', () => {
    const players = ['a', 'b', 'c'];
    const characteristic = (coalition: string[]) => coalition.length ** 2;
    const phi = shapleyValue(players, characteristic);
    expect(phi.a).toBeCloseTo(3, 9);
    expect(phi.b).toBeCloseTo(3, 9);
    expect(phi.c).toBeCloseTo(3, 9);
    expect(phi.a + phi.b + phi.c).toBeCloseTo(characteristic(players), 9);
  });

  it('gives a dummy player its marginal contribution', () => {
    const characteristic = (coalition: string[]) =>
      (coalition.includes('king') ? 10 : 0) + coalition.filter((id) => id === 'pawn').length * 2;
    const phi = shapleyValue(['king', 'pawn'], characteristic);
    expect(phi.king).toBeCloseTo(10, 9);
    expect(phi.pawn).toBeCloseTo(2, 9);
  });

  it('validates the player list', () => {
    expect(() => shapleyValue([], () => 0)).toThrow(/at least one/);
    expect(() => shapleyValue(['a', 'a'], () => 0)).toThrow(/unique/);
    expect(() => shapleyValue(Array.from({ length: 11 }, (_, i) => `p${i}`), () => 0)).toThrow(/ten players/);
    expect(() => shapleyValue(['a'], () => Number.NaN)).toThrow(/finite/);
  });

  it('detects blocking coalitions outside the core', () => {
    const players = ['a', 'b', 'c'];
    const majority = (coalition: string[]) => (coalition.length >= 2 ? 1 : 0);
    const unstable = coreStability(players, majority, { a: 1 / 3, b: 1 / 3, c: 1 / 3 });
    expect(unstable.stable).toBe(false);
    expect(unstable.blocking).toHaveLength(3);
    expect(unstable.blocking[0].coalition).toHaveLength(2);
    expect(unstable.excess).toBeCloseTo(1 / 3, 9);

    const convex = (coalition: string[]) => coalition.length ** 2;
    const stable = coreStability(players, convex, shapleyValue(players, convex));
    expect(stable.stable).toBe(true);
    expect(stable.blocking).toEqual([]);
    expect(stable.efficiencyGap).toBeCloseTo(0, 9);
  });
});

describe('nucleolus', () => {
  it('is the symmetric center for a symmetric game', () => {
    const result = nucleolus(['a', 'b', 'c'], (coalition) => coalition.length ** 2);
    expect(result).not.toBeNull();
    expect(result?.a).toBeCloseTo(3, 6);
    expect(result?.b).toBeCloseTo(3, 6);
    expect(result?.c).toBeCloseTo(3, 6);
  });

  it('splits a two-player surplus equally', () => {
    const result = nucleolus(['a', 'b'], (coalition) => (coalition.length === 2 ? 10 : 0));
    expect(result?.a).toBeCloseTo(5, 6);
    expect(result?.b).toBeCloseTo(5, 6);
  });

  it('balances the three-player majority game', () => {
    const result = nucleolus(['a', 'b', 'c'], (coalition) => (coalition.length >= 2 ? 1 : 0));
    expect(result).not.toBeNull();
    for (const value of Object.values(result!)) expect(value).toBeCloseTo(1 / 3, 6);
  });

  it('caps the exact computation at four players', () => {
    expect(() => nucleolus(['a'], () => 0)).toThrow(/two players/);
    expect(() => nucleolus(['a', 'b', 'c', 'd', 'e'], () => 0)).toThrow(/four players/);
    expect(() => nucleolus(['a', 'a'], () => 0)).toThrow(/unique/);
  });
});
