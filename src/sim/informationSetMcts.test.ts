import { describe, expect, it } from 'vitest';
import { Pcg64 } from './merkleTimeline';
import {
  IS_MCTS_EQUATIONS,
  TREATY_ACTIONS,
  TREATY_LABELS,
  createTreatyGame,
  isMcts,
  kalaiSmorodinskyUtility,
  paretoFrontierPoints,
  treatyEmission,
  treatyReport,
  treatyResponse,
  treatyWorlds,
  type IsMctsGame,
  type TreatyAction,
  type TreatyResponse,
} from './informationSetMcts';

describe('Kalai-Smorodinsky utility', () => {
  it('keeps only non-dominated points', () => {
    expect(paretoFrontierPoints([[1, 2], [2, 1], [0.5, 0.5]])).toEqual([
      [1, 2],
      [2, 1],
    ]);
    expect(paretoFrontierPoints([])).toEqual([]);
    expect(() => paretoFrontierPoints([[1, 2], [1]])).toThrow(/dimension/);
    expect(() => paretoFrontierPoints([[1, Number.NaN]])).toThrow(/finite/);
  });

  it('equalises ideal-gain fractions', () => {
    expect(kalaiSmorodinskyUtility([[1, 0], [0, 1]])).toBeCloseTo(0, 12);
    expect(kalaiSmorodinskyUtility([[1, 0], [0, 1], [0.5, 0.5]])).toBeCloseTo(0.5, 12);
    expect(kalaiSmorodinskyUtility([[2, 1], [1, 2]])).toBeCloseTo(0.5, 12);
    expect(kalaiSmorodinskyUtility([[2, 1], [1, 2]], [1, 1])).toBeCloseTo(0, 12);
    expect(kalaiSmorodinskyUtility([[3, 3]], [1, 1], [3, 3])).toBeCloseTo(1, 12);
    expect(kalaiSmorodinskyUtility([[0.8, 0.2]], [0, 0], [1, 1])).toBeCloseTo(0.2, 12);
    expect(kalaiSmorodinskyUtility([])).toBe(0);
    expect(() => kalaiSmorodinskyUtility([[1, 1]], [0])).toThrow(/disagreement/);
    expect(() => kalaiSmorodinskyUtility([[1, 1]], [0, 0], [1])).toThrow(/ideal/);
  });
});

interface CoinState {
  world: number;
  revealed: boolean;
  done: boolean;
  last: CoinAction | null;
}

type CoinAction = 'probe' | 'blind' | 'bet';

function coinGame(distinguish = true): IsMctsGame<CoinState, CoinAction, number> {
  return {
    actions: (state) => (state.done ? [] : state.revealed ? ['blind'] : ['probe', 'blind', 'bet']),
    actionKey: (action) => action,
    apply: (state, action) =>
      action === 'probe'
        ? { ...state, revealed: true }
        : { ...state, done: true, last: action },
    observe: (state) => (distinguish ? state.world : 0),
    terminal: (state) => state.done,
    payoffs: (state) => {
      if (!state.done) return state.revealed ? [0.9, 0.9] : [0.5, 0.5];
      if (state.revealed) return [1, 1];
      if (state.last === 'blind') return [0.6, 0.6];
      return state.world === 0 ? [0.8, 0.2] : [0.2, 0.8];
    },
    determinize: (_actions, observations, rng) => ({
      world: rng.int(2),
      revealed: observations.length > 0,
      done: false,
      last: null,
    }),
    rolloutPolicy: (state) => (state.revealed ? 'blind' : 'probe'),
  };
}

describe('information-set MCTS', () => {
  it('prefers the information-gathering action under a KS rollout', () => {
    const result = isMcts(coinGame(), {
      simulations: 240,
      horizon: 3,
      seed: 'coin',
      ideal: [1, 1],
      exploration: 1.1,
    });
    expect(result.bestAction).toBe('probe');
    expect(result.bestKey).toBe('probe');
    const visits = result.actions.reduce((sum, action) => sum + action.visits, 0);
    expect(visits).toBe(240);
    expect(result.infoSets).toBeGreaterThan(1);
    expect(result.nodes).toBe(result.infoSets);
    expect(IS_MCTS_EQUATIONS.ucb1).toContain('sqrt');
  });

  it('is deterministic for a fixed seed', () => {
    const run = () => isMcts(coinGame(), { simulations: 80, seed: 'repeat', ideal: [1, 1] });
    expect(run()).toEqual(run());
  });

  it('aggregates worlds that produce the same observation', () => {
    const shared = isMcts(coinGame(false), { simulations: 120, horizon: 2, seed: 'shared', ideal: [1, 1] });
    const split = isMcts(coinGame(true), { simulations: 120, horizon: 2, seed: 'shared', ideal: [1, 1] });
    expect(shared.infoSets).toBeLessThan(split.infoSets);
  });

  it('rejects duplicate action keys', () => {
    const duplicate: IsMctsGame<{ done: boolean }, string, number> = {
      actions: () => ['a', 'a'],
      actionKey: (action) => action,
      apply: (state) => state,
      observe: () => 0,
      terminal: (state) => state.done,
      payoffs: () => [1, 1],
      determinize: () => ({ done: false }),
    };
    expect(() => isMcts(duplicate, { simulations: 4 })).toThrow(/duplicate action key/);
  });
});

describe('treaty negotiation game', () => {
  it('builds six worlds by default and clamps levels', () => {
    expect(treatyWorlds()).toHaveLength(6);
    const clamped = treatyWorlds({ resolveLevels: [-1, 2], needLevels: [0.5] });
    expect(clamped.map((world) => world.resolve)).toEqual([0, 1]);
    expect(() => treatyWorlds({ resolveLevels: [Number.NaN] })).toThrow(/finite/);
  });

  it('emits a proper distribution for every action and world', () => {
    for (const world of treatyWorlds()) {
      for (const action of TREATY_ACTIONS) {
        const emission = treatyEmission(world, action, 1);
        const total = emission.warm + emission.cool + emission.reject;
        expect(total).toBeCloseTo(1, 12);
        expect(emission.warm).toBeGreaterThanOrEqual(0);
        expect(emission.reject).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('draws responses deterministically', () => {
    const world = { resolve: 0.5, need: 0.4 };
    expect(treatyResponse(world, 'bargain', 0)).toBe(treatyResponse(world, 'bargain', 0));
    expect(['warm', 'cool', 'reject']).toContain(treatyResponse(world, 'pressure', 2));
  });

  it('conditions determinizations on the observed signals', () => {
    const game = createTreatyGame();
    const actions: TreatyAction[] = ['concession', 'concession', 'concession'];
    const observations: TreatyResponse[] = ['warm', 'warm', 'warm'];
    let total = 0;
    const samples = 240;
    for (let index = 0; index < samples; index++) {
      const state = game.determinize(actions, observations, new Pcg64(`condition-${index}`, 9));
      total += state.world.resolve;
    }
    // Prior mean resolve is 0.5; warmth in the face of concessions signals a
    // softer frontier, so the posterior mean must shift down.
    expect(total / samples).toBeLessThan(0.45);
  });

  it('produces a commander report with a valid recommendation', () => {
    const report = treatyReport({ simulations: 120, horizon: 3, seed: 'treaty' });
    expect(report.worlds).toHaveLength(6);
    expect(report.actions.length).toBeGreaterThan(0);
    expect(TREATY_ACTIONS).toContain(report.bestAction);
    expect(report.recommendedLabel).toBe(TREATY_LABELS[report.bestAction!]);
    const visits = report.actions.reduce((sum, action) => sum + action.visits, 0);
    expect(visits).toBe(120);
    expect(report.meanValue).toBeGreaterThanOrEqual(0);
    expect(report.meanValue).toBeLessThanOrEqual(1);
  });
});
