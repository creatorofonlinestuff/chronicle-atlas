import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { initialStrategy, runDecades, type PolicyLever } from './strategy';
import {
  buildStrategyTimeline,
  calibrateLogitLambda,
  commanderReward,
  forkWhatIf,
  hawkDoveGame,
  logitChoice,
  logitQre,
  mctsCommand,
  policyPosture,
  ucb1,
} from './gameTheoryAi';

const scenario = SCENARIOS[0];

const distribution = (): Record<PolicyLever | 'hold', number> => ({
  tariff: 0,
  naval: 0,
  granary: 0,
  debasement: 0,
  alliance: 0,
  hold: 0,
});

describe('logit QRE', () => {
  it('normalises softmax choices and sharpens with lambda', () => {
    const uniform = logitChoice([1, 1, 1, 1], 3);
    uniform.forEach((p) => expect(p).toBeCloseTo(0.25, 12));
    const sharp = logitChoice([0, 2, 0], 20);
    expect(sharp[1]).toBeGreaterThan(0.999);
    expect(sharp.reduce((sum, p) => sum + p, 0)).toBeCloseTo(1, 12);
    const flat = logitChoice([0, 2, 0], 0);
    flat.forEach((p) => expect(p).toBeCloseTo(1 / 3, 12));
    expect(() => logitChoice([1], -1)).toThrow(/non-negative/);
  });

  it('solves matching pennies at the uniform equilibrium', () => {
    const game = {
      rowPayoffs: [
        [1, -1],
        [-1, 1],
      ],
      colPayoffs: [
        [-1, 1],
        [1, -1],
      ],
    };
    for (const lambda of [0.5, 5, 40]) {
      const qre = logitQre(game, lambda);
      expect(qre.row[0]).toBeCloseTo(0.5, 9);
      expect(qre.col[0]).toBeCloseTo(0.5, 9);
      expect(qre.residual).toBeLessThan(1e-8);
    }
  });

  it('converges to a pure best response at high lambda in hawk-dove', () => {
    const game = hawkDoveGame();
    const low = logitQre(game, 0);
    expect(low.row[0]).toBeCloseTo(0.5, 12);
    const high = logitQre(game, 30);
    expect(Math.max(...high.row)).toBeGreaterThan(0.97);
    expect(high.iterations).toBeLessThanOrEqual(400);
  });

  it('rejects malformed games', () => {
    expect(() => logitQre({ rowPayoffs: [], colPayoffs: [] }, 1)).toThrow(/non-empty/);
    expect(() =>
      logitQre({ rowPayoffs: [[1, 2]], colPayoffs: [] }, 1),
    ).toThrow(/row count/);
    expect(() =>
      logitQre({ rowPayoffs: [[1, 2]], colPayoffs: [[1, 2, 3]] }, 1),
    ).toThrow(/rectangular/);
  });
});

describe('MCTS-UCB1 commander', () => {
  it('scores UCB1 with exploration', () => {
    expect(ucb1(10, 0, 0)).toBe(Number.POSITIVE_INFINITY);
    const value = ucb1(100, 10, 7, 1.15);
    expect(value).toBeCloseTo(0.7 + 1.15 * Math.sqrt(Math.log(100) / 10), 12);
    expect(ucb1(100, 10, 7, 0)).toBeCloseTo(0.7, 12);
  });

  it('is deterministic for a fixed seed and spends every simulation', () => {
    const state = initialStrategy(scenario);
    const config = { simulations: 16, horizon: 2, seed: 'test-commander' };
    const a = mctsCommand(state, scenario, config);
    const b = mctsCommand(state, scenario, config);
    expect(a.recommendation).toBe(b.recommendation);
    expect(a.qre).toEqual(b.qre);
    expect(a.moves.reduce((sum, move) => sum + move.visits, 0)).toBe(16);
    expect(a.nodes).toBeGreaterThan(1);
    expect(a.moves.some((move) => move.policy === a.recommendation)).toBe(true);
    expect(['hawk', 'dove', 'balanced', 'gambit']).toContain(a.posture);
  });

  it('changes its counsel when the fog seed changes', () => {
    const state = initialStrategy(scenario);
    const a = mctsCommand(state, scenario, { simulations: 12, horizon: 2, fog: 3, seed: 'fog-a' });
    const b = mctsCommand(state, scenario, { simulations: 12, horizon: 2, fog: 3, seed: 'fog-b' });
    expect(a.qre).not.toEqual(b.qre);
  });

  it('stops searching at the horizon', () => {
    const state = { ...initialStrategy(scenario), done: true };
    const report = mctsCommand(state, scenario, { simulations: 8 });
    expect(report.simulations).toBe(0);
    expect(report.recommendation).toBeNull();
    expect(report.moves.every((move) => move.visits === 0)).toBe(true);
  });

  it('rewards prosperity and penalises stress', () => {
    const base = initialStrategy(scenario);
    const prosperous = { ...base, psi: 0.1, ecology: { trade: 90, predation: 5 } };
    const stressed = { ...base, psi: 0.9, ecology: { trade: 20, predation: 30 } };
    expect(commanderReward(prosperous)).toBeGreaterThan(commanderReward(stressed));
  });
});

describe('posture', () => {
  it('reads the dominant lever family', () => {
    const hawk = { ...distribution(), naval: 0.6, tariff: 0.2 };
    const dove = { ...distribution(), granary: 0.5, alliance: 0.3 };
    const gambit = { ...distribution(), debasement: 0.6 };
    const balanced = { ...distribution(), hold: 0.55, granary: 0.2, naval: 0.2 };
    expect(policyPosture(hawk)).toBe('hawk');
    expect(policyPosture(dove)).toBe('dove');
    expect(policyPosture(gambit)).toBe('gambit');
    expect(policyPosture(balanced)).toBe('balanced');
  });
});

describe('lambda calibration', () => {  it('recovers the maximum-likelihood bounded rationality', () => {
    const utilities = [0, 1, 0.5, -0.5];
    const counts = [10, 40, 30, 5];
    const result = calibrateLogitLambda(utilities, counts);
    expect(result.lambda).toBeCloseTo(1.25, 6);
    expect(result.probabilities.reduce((sum, p) => sum + p, 0)).toBeCloseTo(1, 12);
    expect(result.gridPoints).toBe(81);
    expect(Number.isFinite(result.logLikelihood)).toBe(true);
  });

  it('prefers sharper rationality when choices are more decisive', () => {
    const utilities = [0, 1, 2];
    const diffuse = calibrateLogitLambda(utilities, [10, 10, 10]);
    const decisive = calibrateLogitLambda(utilities, [1, 5, 40]);
    expect(decisive.lambda).toBeGreaterThan(diffuse.lambda);
  });

  it('validates the observations', () => {
    expect(() => calibrateLogitLambda([1, 2], [1])).toThrow(/one count/);
    expect(() => calibrateLogitLambda([1, 2], [1, -1])).toThrow(/non-negative/);
    expect(() => calibrateLogitLambda([1, 2], [0, 0])).toThrow(/at least one/);
  });
});

describe('strategy Merkle timeline', () => {
  const history = runDecades(
    initialStrategy(scenario),
    ['naval', 'granary', null, 'alliance', 'tariff', 'debasement'],
    scenario,
  ).history;

  it('commits a history deterministically with sub-2 KB turn deltas', () => {
    const a = buildStrategyTimeline(history);
    const b = buildStrategyTimeline(history);
    expect(a.tip).toBe(b.tip);
    expect(a.timeline.pathTo(a.tip)).toHaveLength(history.length + 1);
    for (const delta of a.timeline.replay(a.tip)) {
      expect(new TextEncoder().encode(JSON.stringify(delta)).length).toBeLessThan(2048);
    }
  });

  it('forks deterministically and diffs against the main branch', () => {
    const { timeline, tip } = buildStrategyTimeline(history);
    const a = forkWhatIf(timeline, tip, 'what-if-seed', 3);
    const b = forkWhatIf(timeline, tip, 'what-if-seed', 3);
    const c = forkWhatIf(timeline, tip, 'another-seed', 3);
    expect(a.head).toBe(b.head);
    expect(c.head).not.toBe(a.head);
    expect(a.diff.diverged).toBe(true);
    expect(a.diff.commonAncestor).toBe(timeline.pathTo(tip)[history.length - 3].id);
    expect(a.diff.bOnly).toHaveLength(3);
    expect(a.timeline.branches().length).toBeGreaterThanOrEqual(2);
  });
});
