/**
 * Information-Set Monte Carlo Tree Search (IS-MCTS).
 *
 * Unlike plain MCTS, a tree node is an *information set* - everything the
 * commander knows: its own action history plus the observations received -
 * not a single hidden state. Each simulation samples one world consistent
 * with the root information set, plays a determinized game inside it, and
 * aggregates visits and values at information-set/action statistics. The
 * selection rule is UCB1:
 *
 *   UCB1 = mean + c · sqrt(ln(parentVisits) / visits)
 *
 * Rollouts are scored by the Kalai-Smorodinsky bargaining utility over the
 * Pareto frontier of payoff vectors met along the rollout:
 *
 *   KS(u) = max_{u∈F} min_i (u_i - d_i) / (ideal_i - d_i)
 *
 * The concrete `treatyGame` hides frontier resolve and need from the court;
 * the same observation can be produced by several worlds, which is exactly
 * the case IS-MCTS is built for.
 */

import { ucb1 } from './gameTheoryAi';
import { Pcg64 } from './merkleTimeline';

export interface IsMctsGame<State, Action, Observation> {
  actions(state: State): Action[];
  actionKey(action: Action): string;
  apply(state: State, action: Action): State;
  observe(state: State): Observation;
  terminal(state: State): boolean;
  payoffs(state: State): number[];
  /** Sample a world consistent with the known action/observation history. */
  determinize(actions: Action[], observations: Observation[], rng: Pcg64): State;
  rolloutPolicy?(state: State, rng: Pcg64): Action | null;
  informationKey?(actions: Action[], observations: Observation[]): string;
}

export interface IsMctsConfig {
  simulations?: number;
  exploration?: number;
  horizon?: number;
  seed?: string | bigint | number;
  /** Disagreement point for the KS utility; defaults to the origin. */
  disagreement?: number[];
  /** Global ideal point for the KS utility; defaults to the rollout frontier maxima. */
  ideal?: number[];
  maxNodes?: number;
}

export interface IsMctsActionStat<Action> {
  action: Action;
  key: string;
  visits: number;
  meanValue: number;
}

export interface IsMctsResult<Action> {
  bestAction: Action | null;
  bestKey: string | null;
  actions: IsMctsActionStat<Action>[];
  simulations: number;
  infoSets: number;
  nodes: number;
  horizon: number;
  exploration: number;
  seedLabel: string;
  meanValue: number;
}

const EPS = 1e-12;
const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));

/** Non-dominated subset of a payoff-vector list (maximisation). */
export function paretoFrontierPoints(points: number[][]): number[][] {
  if (points.length === 0) return [];
  const dimension = points[0].length;
  if (dimension === 0) return [];
  for (const point of points) {
    if (point.length !== dimension) throw new Error('payoff vectors must share a dimension');
    if (point.some((value) => !Number.isFinite(value))) throw new Error('payoff vectors must be finite');
  }
  return points.filter(
    (point) =>
      !points.some(
        (other) =>
          other.every((value, index) => value >= point[index] - EPS) &&
          other.some((value, index) => value > point[index] + EPS),
      ),
  );
}

/**
 * Kalai-Smorodinsky utility: the largest equal-gain fraction s such that
 * d + s·(ideal - d) is dominated by a frontier point. Returns 0 when no point
 * improves on the disagreement point. `idealPoint` defaults to the coordinate
 * maxima of the frontier; pass a global ideal to compare rollouts on one scale.
 */
export function kalaiSmorodinskyUtility(
  points: number[][],
  disagreement?: number[],
  idealPoint?: number[],
): number {
  const frontier = paretoFrontierPoints(points);
  if (frontier.length === 0) return 0;
  const dimension = frontier[0].length;
  const disagreementPoint = disagreement ?? new Array<number>(dimension).fill(0);
  if (disagreementPoint.length !== dimension) throw new Error('disagreement point must match the payoff dimension');
  if (disagreementPoint.some((value) => !Number.isFinite(value))) {
    throw new Error('disagreement point must be finite');
  }
  const ideal = idealPoint ?? Array.from({ length: dimension }, (_, index) =>
    Math.max(...frontier.map((point) => point[index])),
  );
  if (ideal.length !== dimension) throw new Error('ideal point must match the payoff dimension');
  if (ideal.some((value) => !Number.isFinite(value))) throw new Error('ideal point must be finite');
  let best = 0;
  for (const point of frontier) {
    let score = Number.POSITIVE_INFINITY;
    let feasible = true;
    for (let index = 0; index < dimension; index++) {
      const span = ideal[index] - disagreementPoint[index];
      if (span <= EPS) {
        if (point[index] < disagreementPoint[index] - EPS) feasible = false;
        continue;
      }
      score = Math.min(score, (point[index] - disagreementPoint[index]) / span);
    }
    if (feasible && Number.isFinite(score)) best = Math.max(best, clamp(score, 0, 1));
  }
  return best;
}

export function defaultInformationKey<Action, Observation>(
  actions: Action[],
  observations: Observation[],
  actionKey: (action: Action) => string,
): string {
  return JSON.stringify([actions.map(actionKey), observations]);
}

interface ActionStat<Action> {
  action: Action;
  visits: number;
  value: number;
}

interface InfoNode<Action, Observation> {
  key: string;
  actions: Action[];
  observations: Observation[];
  depth: number;
  visits: number;
  value: number;
  stats: Map<string, ActionStat<Action>>;
  children: Map<string, InfoNode<Action, Observation>>;
  untried: Action[];
}

function uniqueActions<State, Action, Observation>(
  game: IsMctsGame<State, Action, Observation>,
  state: State,
): Action[] {
  const actions = game.actions(state);
  const seen = new Set<string>();
  for (const action of actions) {
    const key = game.actionKey(action);
    if (seen.has(key)) throw new Error(`duplicate action key: ${key}`);
    seen.add(key);
  }
  return actions;
}

function makeNode<State, Action, Observation>(
  game: IsMctsGame<State, Action, Observation>,
  key: string,
  actions: Action[],
  observations: Observation[],
  depth: number,
  state: State,
): InfoNode<Action, Observation> {
  return {
    key,
    actions,
    observations,
    depth,
    visits: 0,
    value: 0,
    stats: new Map(),
    children: new Map(),
    untried: game.terminal(state) ? [] : uniqueActions(game, state),
  };
}

/** Run information-set MCTS and return the root action statistics. */
export function isMcts<State, Action, Observation>(
  game: IsMctsGame<State, Action, Observation>,
  config: IsMctsConfig = {},
): IsMctsResult<Action> {
  const simulations = Math.max(1, Math.floor(config.simulations ?? 64));
  const exploration = Math.max(0, config.exploration ?? 1.15);
  const horizon = Math.max(1, Math.floor(config.horizon ?? 4));
  const seed = config.seed ?? 'is-mcts';
  const disagreement = config.disagreement;
  const ideal = config.ideal;
  const maxNodes = config.maxNodes === undefined ? Number.POSITIVE_INFINITY : Math.max(1, Math.floor(config.maxNodes));

  const rootRng = new Pcg64(seed, 0x15a0);
  const rootWorld = game.determinize([], [], rootRng);
  const root = makeNode(game, 'root', [], [], 0, rootWorld);
  let nodes = 1;

  for (let simulation = 0; simulation < simulations; simulation++) {
    const rng = new Pcg64(seed, 0x15a0 + simulation + 1);
    let world = game.determinize([], [], rng);
    let node = root;
    const path: InfoNode<Action, Observation>[] = [node];
    const statPath: { node: InfoNode<Action, Observation>; key: string }[] = [];
    let expanded = false;

    while (!game.terminal(world) && node.depth < horizon && !expanded && nodes < maxNodes) {
      let action: Action;
      if (node.untried.length > 0) {
        const index = rng.int(node.untried.length);
        action = node.untried.splice(index, 1)[0];
        expanded = true;
      } else if (node.stats.size > 0) {
        let bestKey: string | null = null;
        let bestScore = Number.NEGATIVE_INFINITY;
        for (const [key, stat] of node.stats) {
          const score = ucb1(node.visits, stat.visits, stat.value, exploration);
          if (score > bestScore || (score === bestScore && bestKey !== null && key < bestKey)) {
            bestScore = score;
            bestKey = key;
          }
        }
        if (bestKey === null) break;
        action = node.stats.get(bestKey)!.action;
      } else {
        break;
      }

      world = game.apply(world, action);
      const observation = game.observe(world);
      const actions = [...node.actions, action];
      const observations = [...node.observations, observation];
      const key = game.informationKey
        ? game.informationKey(actions, observations)
        : defaultInformationKey(actions, observations, (item) => game.actionKey(item));
      let child = node.children.get(key);
      if (!child) {
        child = makeNode(game, key, actions, observations, node.depth + 1, world);
        node.children.set(key, child);
        nodes++;
      }
      const actionKey = game.actionKey(action);
      if (!node.stats.has(actionKey)) node.stats.set(actionKey, { action, visits: 0, value: 0 });
      statPath.push({ node, key: actionKey });
      node = child;
      path.push(node);
    }

    // Rollout under the sampled world, scoring the frontier it traces.
    let rollout = world;
    const points: number[][] = [];
    for (let step = 0; step < horizon - node.depth && !game.terminal(rollout); step++) {
      const actions = game.actions(rollout);
      if (actions.length === 0) break;
      const action = game.rolloutPolicy?.(rollout, rng) ?? actions[rng.int(actions.length)];
      if (action === null) break;
      rollout = game.apply(rollout, action);
      points.push(game.payoffs(rollout));
    }
    points.push(game.payoffs(rollout));
    const reward = kalaiSmorodinskyUtility(points, disagreement, ideal);

    for (const visited of path) {
      visited.visits += 1;
      visited.value += reward;
    }
    for (const { node: parent, key } of statPath) {
      const stat = parent.stats.get(key)!;
      stat.visits += 1;
      stat.value += reward;
    }
  }

  const actions: IsMctsActionStat<Action>[] = [...root.stats.values()]
    .map((stat) => ({
      action: stat.action,
      key: game.actionKey(stat.action),
      visits: stat.visits,
      meanValue: stat.visits > 0 ? stat.value / stat.visits : 0,
    }))
    .sort((a, b) => b.visits - a.visits || b.meanValue - a.meanValue || a.key.localeCompare(b.key));
  const best = actions[0] ?? null;
  return {
    bestAction: best?.action ?? null,
    bestKey: best?.key ?? null,
    actions,
    simulations,
    infoSets: nodes,
    nodes,
    horizon,
    exploration,
    seedLabel: String(seed),
    meanValue: best?.meanValue ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Treaty negotiation game: the frontier's resolve and need are hidden.
// ---------------------------------------------------------------------------

export type TreatyAction = 'concession' | 'bargain' | 'pressure' | 'withdraw';
export type TreatyResponse = 'warm' | 'cool' | 'reject';

export const TREATY_ACTIONS: TreatyAction[] = ['concession', 'bargain', 'pressure', 'withdraw'];

export const TREATY_LABELS: Record<TreatyAction, string> = {
  concession: 'Concession',
  bargain: 'Bargain',
  pressure: 'Pressure',
  withdraw: 'Withdraw',
};

export interface TreatyWorld {
  resolve: number;
  need: number;
}

export interface TreatyState {
  world: TreatyWorld;
  round: number;
  rounds: number;
  actions: TreatyAction[];
  responses: TreatyResponse[];
  surplus: number;
  stability: number;
  done: boolean;
}

export interface TreatyGameOptions {
  rounds?: number;
  resolveLevels?: number[];
  needLevels?: number[];
}

export function treatyWorlds(options: TreatyGameOptions = {}): TreatyWorld[] {
  const resolveLevels = options.resolveLevels ?? [0.25, 0.5, 0.75];
  const needLevels = options.needLevels ?? [0.4, 0.7];
  const worlds: TreatyWorld[] = [];
  for (const resolve of resolveLevels) {
    for (const need of needLevels) {
      if (!Number.isFinite(resolve) || !Number.isFinite(need)) throw new Error('treaty world values must be finite');
      worlds.push({ resolve: clamp(resolve, 0, 1), need: clamp(need, 0, 1) });
    }
  }
  return worlds;
}

/** How firmly the frontier is likely to respond to a given action. */
export function treatyEmission(
  world: TreatyWorld,
  action: TreatyAction,
  round = 0,
): Record<TreatyResponse, number> {
  const stance = clamp(0.65 * world.resolve + 0.35 * world.need, 0, 1);
  const cooperation: Record<TreatyAction, number> = {
    concession: 0.75 - 0.45 * stance,
    bargain: 0.55 - 0.35 * stance,
    pressure: 0.35 - 0.3 * stance,
    withdraw: 0.05,
  };
  const rejection: Record<TreatyAction, number> = {
    concession: 0.05,
    bargain: 0.1,
    pressure: 0.3,
    withdraw: 0.85,
  };
  const reject = clamp(rejection[action] + 0.25 * stance + 0.03 * round, 0, 0.95);
  const warm = clamp(cooperation[action], 0, 1 - reject);
  return { warm, cool: Math.max(0, 1 - warm - reject), reject };
}

/** Deterministic response draw for a world/action/round triple. */
export function treatyResponse(world: TreatyWorld, action: TreatyAction, round = 0): TreatyResponse {
  const rng = new Pcg64(`${world.resolve}:${world.need}:${action}:${round}`, 0x7ea7);
  const probabilities = treatyEmission(world, action, round);
  const draw = rng.next();
  if (draw < probabilities.warm) return 'warm';
  if (draw < probabilities.warm + probabilities.cool) return 'cool';
  return 'reject';
}

export function treatyRoundPayoffs(
  world: TreatyWorld,
  action: TreatyAction,
  response: TreatyResponse,
  round = 0,
): [number, number] {
  const signed = response !== 'reject';
  const base: Record<TreatyAction, number> = {
    concession: 38 + 18 * (1 - world.resolve),
    bargain: 48 + 20 * world.resolve,
    pressure: 66 - 34 * world.resolve,
    withdraw: 14,
  };
  const surplus = signed ? base[action] + round * 2 : 10 + 12 * (1 - world.resolve);
  const stability = signed
    ? 42 + (response === 'warm' ? 18 : 2) + 14 * (1 - world.resolve) - (action === 'pressure' ? 8 : 0)
    : 28 - 10 * world.resolve + (action === 'withdraw' ? 8 : 0);
  return [Math.max(0, surplus), clamp(stability, 0, 100)];
}

function initialTreatyState(world: TreatyWorld, rounds: number): TreatyState {
  return { world, round: 0, rounds, actions: [], responses: [], surplus: 0, stability: 0, done: false };
}

function advanceTreaty(state: TreatyState, action: TreatyAction): TreatyState {
  if (state.done) return state;
  const response = treatyResponse(state.world, action, state.round);
  const [surplus, stability] = treatyRoundPayoffs(state.world, action, response, state.round);
  const round = state.round + 1;
  return {
    ...state,
    round,
    actions: [...state.actions, action],
    responses: [...state.responses, response],
    surplus: state.surplus + surplus,
    stability: state.stability + stability,
    done: round >= state.rounds || action === 'withdraw' || response === 'reject',
  };
}

/** The treaty game used by the commander and the treaty desk. */
export function createTreatyGame(
  options: TreatyGameOptions = {},
): IsMctsGame<TreatyState, TreatyAction, TreatyResponse> {
  const rounds = Math.max(1, Math.floor(options.rounds ?? 3));
  const worlds = treatyWorlds(options);
  if (worlds.length === 0) throw new Error('treaty game needs at least one world');
  return {
    actions: () => [...TREATY_ACTIONS],
    actionKey: (action) => action,
    apply: advanceTreaty,
    observe: (state) => state.responses[state.responses.length - 1] ?? 'cool',
    terminal: (state) => state.done,
    payoffs: (state) => {
      const played = Math.max(1, state.actions.length);
      return [state.surplus / played, state.stability / played];
    },
    determinize: (actions, observations, rng) => {
      const weights = worlds.map((world) => {
        let likelihood = 1;
        for (let index = 0; index < actions.length; index++) {
          likelihood *= treatyEmission(world, actions[index], index)[observations[index]] ?? 0;
        }
        return likelihood;
      });
      const total = weights.reduce((sum, value) => sum + value, 0);
      let world = worlds[0];
      if (total > 0) {
        const draw = rng.next() * total;
        let running = 0;
        for (let index = 0; index < worlds.length; index++) {
          running += weights[index];
          if (draw <= running) {
            world = worlds[index];
            break;
          }
        }
      }
      let state = initialTreatyState(world, rounds);
      for (const action of actions) state = advanceTreaty(state, action);
      return state;
    },
    rolloutPolicy: (state, rng) => {
      const last = state.responses[state.responses.length - 1];
      const heuristic: TreatyAction | null =
        last === 'warm' ? 'pressure' : last === 'cool' ? 'bargain' : last === 'reject' ? 'concession' : null;
      if (heuristic && rng.next() < 0.7) return heuristic;
      return TREATY_ACTIONS[rng.int(TREATY_ACTIONS.length)];
    },
    informationKey: (actions, observations) => defaultInformationKey(actions, observations, (action) => action),
  };
}

export interface TreatyReport extends IsMctsResult<TreatyAction> {
  worlds: TreatyWorld[];
  recommendedLabel: string | null;
}

/** Run IS-MCTS for the treaty desk in one call. */
export function treatyReport(config: IsMctsConfig & TreatyGameOptions = {}): TreatyReport {
  const game = createTreatyGame(config);
  const result = isMcts(game, { ideal: [100, 100], ...config });
  return {
    ...result,
    worlds: treatyWorlds(config),
    recommendedLabel: result.bestAction ? TREATY_LABELS[result.bestAction] : null,
  };
}

export const IS_MCTS_EQUATIONS = {
  ucb1: 'UCB1 = mean + c · sqrt(ln(parentVisits) / visits)',
  informationSet: 'I(h) = { s : obs(s) = h },  a* = argmax_a Q(I, a) + c sqrt(ln N(I)/N(I,a))',
  kalai: 'KS(u) = max_{u∈F} min_i (u_i - d_i) / (ideal_i - d_i)',
  determinization: 's ~ p(s | h) ∝ p(s) Π_t p(o_t | s, a_t)',
} as const;
