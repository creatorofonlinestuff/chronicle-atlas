/**
 * Strategic AI commander: bounded-rationality logit QRE plus MCTS-UCB1 search
 * under fog of war, built on the grand-strategy turn engine.
 *
 * The QRE fixed point solves
 *   p_i ∝ exp(λ · u_i(q)),   q_j ∝ exp(λ · v_j(p))
 * and MCTS selects policy levers by UCB1
 *   UCB1 = mean + c · sqrt(ln(parentVisits) / visits).
 *
 * The λ calibration (maximum likelihood over a logit choice grid) is mirrored
 * in api/py/diplomacy_solver.py as `calibrate_logit_lambda`.
 */

import type { Scenario } from '../data/types';
import { MerkleTimeline, Pcg64, type TimelineDiff, type TurnDelta } from './merkleTimeline';
import {
  POLICY_LEVERS,
  advanceDecade,
  type PolicyLever,
  type StrategyState,
  type StrategyTurn,
} from './strategy';

export interface NormalFormGame {
  rowPayoffs: number[][];
  colPayoffs: number[][];
  rowActions?: string[];
  colActions?: string[];
}

export interface QreOptions {
  maxIterations?: number;
  tolerance?: number;
}

export interface QreResult {
  row: number[];
  col: number[];
  lambda: number;
  iterations: number;
  residual: number;
}

export type Posture = 'hawk' | 'dove' | 'balanced' | 'gambit';

export interface PostureMeta {
  label: string;
  tone: 'gold' | 'pos' | 'outline' | 'neg';
  description: string;
}

export const POSTURE_META: Record<Posture, PostureMeta> = {
  hawk: {
    label: 'Hawk',
    tone: 'neg',
    description: 'Coercive posture: escorts and tariffs dominate the response distribution.',
  },
  dove: {
    label: 'Dove',
    tone: 'pos',
    description: 'Conciliatory posture: granaries, alliances and relief dominate.',
  },
  balanced: {
    label: 'Balanced',
    tone: 'outline',
    description: 'No lever family dominates; the commander is hedging.',
  },
  gambit: {
    label: 'Gambit',
    tone: 'gold',
    description: 'Debasement leads: a high-variance fiscal gamble.',
  },
};

const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));

function validateGame(game: NormalFormGame): void {
  const { rowPayoffs, colPayoffs } = game;
  if (rowPayoffs.length === 0 || rowPayoffs[0].length === 0) throw new Error('QRE needs a non-empty game');
  if (colPayoffs.length !== rowPayoffs.length) throw new Error('QRE payoff matrices must share row count');
  const cols = rowPayoffs[0].length;
  for (const row of rowPayoffs) if (row.length !== cols) throw new Error('QRE row payoffs must be rectangular');
  for (const row of colPayoffs) if (row.length !== cols) throw new Error('QRE column payoffs must be rectangular');
}

/** Stable softmax over utilities: p_i ∝ exp(λ (u_i - max u)). */
export function logitChoice(utilities: number[], lambda: number): number[] {
  if (utilities.length === 0) return [];
  if (!Number.isFinite(lambda) || lambda < 0) throw new Error('logit lambda must be finite and non-negative');
  const top = Math.max(...utilities);
  const exps = utilities.map((value) => Math.exp(lambda * (value - top)));
  const total = exps.reduce((sum, value) => sum + value, 0) || 1;
  return exps.map((value) => value / total);
}

/** Logit quantal-response equilibrium by simultaneous softmax best response. */
export function logitQre(game: NormalFormGame, lambda: number, options: QreOptions = {}): QreResult {
  validateGame(game);
  const lambdaUsed = clamp(lambda, 0, 200);
  const maxIterations = Math.max(1, Math.floor(options.maxIterations ?? 400));
  const tolerance = Math.max(1e-12, options.tolerance ?? 1e-10);
  const rows = game.rowPayoffs.length;
  const cols = game.rowPayoffs[0].length;
  let row = new Array<number>(rows).fill(1 / rows);
  let col = new Array<number>(cols).fill(1 / cols);
  let iterations = 0;
  let residual = Number.POSITIVE_INFINITY;
  for (let iteration = 0; iteration < maxIterations; iteration++) {
    iterations = iteration + 1;
    const rowUtilities = game.rowPayoffs.map((payoffs) =>
      payoffs.reduce((sum, payoff, j) => sum + payoff * col[j], 0),
    );
    const colUtilities = Array.from({ length: cols }, (_, j) =>
      game.colPayoffs.reduce((sum, payoffs, i) => sum + row[i] * payoffs[j], 0),
    );
    const nextRow = logitChoice(rowUtilities, lambdaUsed);
    const nextCol = logitChoice(colUtilities, lambdaUsed);
    residual = Math.max(
      ...nextRow.map((value, i) => Math.abs(value - row[i])),
      ...nextCol.map((value, j) => Math.abs(value - col[j])),
    );
    row = nextRow;
    col = nextCol;
    if (residual < tolerance) break;
  }
  return { row, col, lambda: lambdaUsed, iterations, residual };
}

/** Map a distribution over policy levers (plus hold) to a posture label. */
export function policyPosture(probabilities: Record<PolicyLever | 'hold', number>): Posture {
  const aggression: Record<PolicyLever | 'hold', number> = {
    tariff: 1,
    naval: 0.8,
    debasement: 0.6,
    granary: -0.6,
    alliance: -0.8,
    hold: 0,
  };
  let score = 0;
  let total = 0;
  for (const key of Object.keys(aggression) as (PolicyLever | 'hold')[]) {
    score += aggression[key] * (probabilities[key] ?? 0);
    total += probabilities[key] ?? 0;
  }
  const normalised = total > 0 ? score / total : 0;
  if ((probabilities.debasement ?? 0) > 0.34) return 'gambit';
  if (normalised > 0.22) return 'hawk';
  if (normalised < -0.22) return 'dove';
  return 'balanced';
}

export const COMMANDER_MOVES: (PolicyLever | null)[] = [...POLICY_LEVERS.map((lever) => lever.id), null];

export const moveKey = (move: PolicyLever | null): PolicyLever | 'hold' => move ?? 'hold';

/** UCB1 score for a child; unvisited children are infinitely promising. */
export function ucb1(parentVisits: number, childVisits: number, childValue: number, exploration = 1.15): number {
  if (childVisits === 0) return Number.POSITIVE_INFINITY;
  return childValue / childVisits + exploration * Math.sqrt(Math.log(Math.max(1, parentVisits)) / childVisits);
}

export function commanderReward(state: StrategyState): number {
  const last = state.history[state.history.length - 1];
  const prosperity = last?.prosperity ?? 50;
  return prosperity + state.ecology.trade * 0.2 - state.psi * 20;
}

export interface CommanderConfig {
  simulations?: number;
  exploration?: number;
  /** Bounded rationality of the rollout / prior policy. */
  lambda?: number;
  /** Standard deviation of the observation noise (fog of war). */
  fog?: number;
  /** Decades to look ahead in each rollout. */
  horizon?: number;
  seed?: bigint | string | number;
}

export interface CommanderMove {
  policy: PolicyLever | null;
  key: PolicyLever | 'hold';
  visits: number;
  meanValue: number;
}

export interface CommanderReport {
  recommendation: PolicyLever | null;
  moves: CommanderMove[];
  qre: Record<PolicyLever | 'hold', number>;
  posture: Posture;
  postureMeta: PostureMeta;
  simulations: number;
  nodes: number;
  fog: number;
  horizon: number;
  seedLabel: string;
}

interface MctsNode {
  state: StrategyState;
  visits: number;
  value: number;
  children: Map<PolicyLever | 'hold', MctsNode>;
  untried: (PolicyLever | null)[];
}

function makeNode(state: StrategyState, untried: (PolicyLever | null)[] = [...COMMANDER_MOVES]): MctsNode {
  return { state, visits: 0, value: 0, children: new Map(), untried };
}

function rolloutPolicy(state: StrategyState, scenario: Scenario, probabilities: number[], rng: Pcg64, horizon: number): StrategyState {
  let current = state;
  for (let depth = 0; depth < horizon && !current.done; depth++) {
    const draw = rng.next();
    let cumulative = 0;
    let move: PolicyLever | null = null;
    for (let i = 0; i < COMMANDER_MOVES.length; i++) {
      cumulative += probabilities[i];
      if (draw <= cumulative) {
        move = COMMANDER_MOVES[i];
        break;
      }
    }
    current = advanceDecade(current, move, scenario);
  }
  return current;
}

/**
 * Run MCTS-UCB1 for the next decade. Deterministic for a fixed state and seed;
 * fog of war perturbs the commander's evaluation, never the underlying engine.
 */
export function mctsCommand(state: StrategyState, scenario: Scenario, config: CommanderConfig = {}): CommanderReport {
  const simulations = Math.max(1, Math.floor(config.simulations ?? 48));
  const exploration = Math.max(0, config.exploration ?? 1.15);
  const lambda = clamp(config.lambda ?? 2.4, 0.01, 20);
  const fog = Math.max(0, config.fog ?? 0.6);
  const horizon = Math.max(1, Math.floor(config.horizon ?? 3));
  const seed = config.seed ?? 'commander';
  const rng = new Pcg64(seed, 0x5eed);

  // Prior: one-decade lookahead utilities under fog, softened by λ.
  const priorUtilities = COMMANDER_MOVES.map((move) => {
    const next = advanceDecade(state, move, scenario);
    return commanderReward(next) + rng.normal() * fog;
  });
  const prior = logitChoice(priorUtilities, lambda);
  const qre = Object.fromEntries(
    COMMANDER_MOVES.map((move, index) => [moveKey(move), prior[index]]),
  ) as Record<PolicyLever | 'hold', number>;
  const posture = policyPosture(qre);

  if (state.done) {
    return {
      recommendation: null,
      moves: COMMANDER_MOVES.map((move) => ({ policy: move, key: moveKey(move), visits: 0, meanValue: 0 })),
      qre,
      posture,
      postureMeta: POSTURE_META[posture],
      simulations: 0,
      nodes: 1,
      fog,
      horizon,
      seedLabel: String(seed),
    };
  }

  const root = makeNode(state);
  let nodes = 1;
  for (let simulation = 0; simulation < simulations; simulation++) {
    const path: MctsNode[] = [root];
    let node = root;
    // Selection.
    while (node.untried.length === 0 && node.children.size > 0 && !node.state.done) {
      let best: MctsNode | null = null;
      let bestScore = Number.NEGATIVE_INFINITY;
      for (const child of node.children.values()) {
        const score = ucb1(node.visits, child.visits, child.value, exploration);
        if (score > bestScore) {
          bestScore = score;
          best = child;
        }
      }
      if (!best) break;
      node = best;
      path.push(node);
    }
    // Expansion.
    if (node.untried.length > 0 && !node.state.done) {
      const index = rng.int(node.untried.length);
      const [move] = node.untried.splice(index, 1);
      const nextState = advanceDecade(node.state, move, scenario);
      const child = makeNode(nextState);
      node.children.set(moveKey(move), child);
      node = child;
      nodes++;
      path.push(node);
    }
    // Rollout.
    const depth = path.length - 1;
    const finalState = rolloutPolicy(node.state, scenario, prior, rng, Math.max(0, horizon - depth));
    const reward = commanderReward(finalState) + rng.normal() * fog;
    // Backpropagation.
    for (const visited of path) {
      visited.visits++;
      visited.value += reward;
    }
  }

  const moves: CommanderMove[] = COMMANDER_MOVES.map((move) => {
    const child = root.children.get(moveKey(move));
    return {
      policy: move,
      key: moveKey(move),
      visits: child?.visits ?? 0,
      meanValue: child && child.visits > 0 ? child.value / child.visits : 0,
    };
  });
  const ranked = [...moves].sort((a, b) => b.visits - a.visits || b.meanValue - a.meanValue);
  return {
    recommendation: ranked[0]?.policy ?? null,
    moves,
    qre,
    posture,
    postureMeta: POSTURE_META[posture],
    simulations,
    nodes,
    fog,
    horizon,
    seedLabel: String(seed),
  };
}

export interface CalibrationResult {
  lambda: number;
  logLikelihood: number;
  probabilities: number[];
  gridPoints: number;
}

/**
 * Maximum-likelihood λ for a logit choice model. Mirrors
 * `calibrate_logit_lambda` in api/py/diplomacy_solver.py: the same grid,
 * tie-breaking and epsilon are used so both engines agree exactly.
 */
export function calibrateLogitLambda(
  utilities: number[],
  counts: number[],
  grid?: number[],
): CalibrationResult {
  if (utilities.length === 0 || utilities.length !== counts.length) {
    throw new Error('calibration needs one count per utility');
  }
  if (counts.some((count) => !Number.isFinite(count) || count < 0)) {
    throw new Error('calibration counts must be non-negative');
  }
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total <= 0) throw new Error('calibration needs at least one observation');
  const lambdas = grid ?? Array.from({ length: 81 }, (_, index) => index * 0.25);
  let best: CalibrationResult = { lambda: 0, logLikelihood: Number.NEGATIVE_INFINITY, probabilities: [], gridPoints: lambdas.length };
  for (const lambda of lambdas) {
    const probabilities = logitChoice(utilities, lambda);
    let logLikelihood = 0;
    for (let i = 0; i < probabilities.length; i++) {
      logLikelihood += counts[i] * Math.log(Math.max(probabilities[i], 1e-12));
    }
    if (logLikelihood > best.logLikelihood) {
      best = { lambda, logLikelihood, probabilities, gridPoints: lambdas.length };
    }
  }
  return best;
}

/** Net payoff matrix for a symmetric 2x2 game, useful for the QRE panel. */
export function hawkDoveGame(
  resource = 10,
  injury = 6,
  cost = 2,
): NormalFormGame {
  const hawkHawk = (resource - injury) / 2;
  const doveDove = resource / 2 - cost / 2;
  const rowPayoffs = [
    [hawkHawk, resource],
    [0, doveDove],
  ];
  const colPayoffs = [
    [hawkHawk, 0],
    [resource, doveDove],
  ];
  return { rowPayoffs, colPayoffs, rowActions: ['hawk', 'dove'], colActions: ['hawk', 'dove'] };
}

/** Compact, sub-2 KB Merkle delta for one grand-strategy turn. */
export function strategyTurnDelta(turn: StrategyTurn): TurnDelta {
  return {
    turn: turn.index + 1,
    year: turn.year,
    policy: turn.policy,
    trade: Number(turn.trade.toFixed(4)),
    psi: Number(turn.psi.toFixed(5)),
    prosperity: turn.prosperity,
    note: turn.policy ? `enact:${turn.policy}` : 'hold',
  };
}

/** Commit a strategy history as a Merkle-DAG and label its tip. */
export function buildStrategyTimeline(
  history: StrategyTurn[],
  label = 'strategy',
): { timeline: MerkleTimeline; tip: string } {
  const timeline = new MerkleTimeline('strategy');
  let tip = timeline.rootId;
  for (const turn of history) tip = timeline.append(tip, strategyTurnDelta(turn)).id;
  timeline.fork(tip, label);
  return { timeline, tip };
}

/**
 * Fork a timeline `rounds` turns back and replay a deterministic PCG64
 * "what-if" run, returning the diverged timeline and its diff.
 */
export function forkWhatIf(
  base: MerkleTimeline,
  tip: string,
  seed: bigint | string | number,
  rounds = 3,
  rootYear = 0,
): { timeline: MerkleTimeline; head: string; diff: TimelineDiff } {
  const timeline = MerkleTimeline.fromJSON(base.toJSON());
  const path = timeline.pathTo(tip);
  const forkPoint = path[Math.max(0, path.length - 1 - rounds)] ?? path[path.length - 1];
  const rng = new Pcg64(seed, 0x4b1d);
  const choices = POLICY_LEVERS.map((lever) => lever.id);
  let head = forkPoint.id;
  let year = forkPoint.delta?.year || rootYear;
  for (let index = 0; index < rounds; index++) {
    const policy = rng.pick(choices);
    const previous = timeline.node(head).delta;
    year = (previous?.year || year) + 10;
    head = timeline.append(head, {
      turn: forkPoint.depth + index + 1,
      year,
      policy,
      trade: Math.max(0, Number(((previous?.trade ?? 50) + (rng.next() - 0.4) * 12).toFixed(4))),
      psi: Math.min(0.98, Math.max(0.02, Number(((previous?.psi ?? 0.3) + (rng.next() - 0.45) * 0.08).toFixed(5)))),
      prosperity: Math.round(Math.min(100, Math.max(5, (previous?.prosperity ?? 50) + (rng.next() - 0.35) * 10))),
      note: `what-if:${policy}`,
    }).id;
  }
  timeline.fork(head, 'what-if');
  return { timeline, head, diff: timeline.compare(tip, head) };
}
