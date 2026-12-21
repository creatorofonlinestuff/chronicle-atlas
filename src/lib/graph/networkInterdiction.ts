/**
 * Stochastic / budgeted network interdiction over the max-flow engine.
 *
 * The defender routes flow x through the network; the leader (blockading
 * power) selects an interdiction set y under a finite budget and the defender
 * responds optimally:
 *
 *   min_{y ∈ Y, cost(y) ≤ B}  max_{x ∈ X(y)}  Flow(x)
 *
 * This is the bi-level Stackelberg interdiction problem. It is NP-hard in
 * general, so `interdictNetwork` runs a deterministic greedy warm start and
 * then an exact branch-and-bound search with the incumbent as a pruning bound.
 * Every branch either proves the incumbent optimal or reports `optimal: false`
 * after `maxEvaluations` follower solves.
 *
 * An *asset* is the leader's unit of decision: it may sever one directed edge,
 * or a whole group (for example both directions of a naval corridor), at one
 * budget cost. Assets default to one per positive-capacity edge.
 *
 * The Go engine mirrors the solver in api/go/hydro-rail-flow.go.
 */

import { dinic, type FlowEdge, type MaxFlowResult } from './maxFlow';

export interface InterdictionAsset {
  id: string;
  /** Indices into the flow-edge array this asset affects. */
  edges: number[];
  /** Budget consumed by selecting the asset; defaults to 1. */
  cost?: number;
  /** Residual capacity applied to every affected edge; defaults to 0 (severed). */
  capacityAfter?: number;
}

export interface InterdictionOptions {
  budget: number;
  assets?: InterdictionAsset[];
  /** Follower-solve cap for the exact search (default 20 000). */
  maxEvaluations?: number;
  /** Skip branch-and-bound and return the greedy incumbent (default false). */
  greedyOnly?: boolean;
}

export interface InterdictionResult {
  /** Asset ids selected by the leader, in selection order. */
  selected: string[];
  /** Indices into the asset array. */
  selectedAssets: number[];
  /** Flow-edge indices affected by the selected assets. */
  selectedEdges: number[];
  baselineMaxFlow: number;
  residualMaxFlow: number;
  reduction: number;
  /** Reduction as a fraction of the baseline, in [0, 1]. */
  reductionFraction: number;
  budgetUsed: number;
  evaluations: number;
  optimal: boolean;
  /** `exact` when branch-and-bound proved the result, else `greedy`. */
  leaderStrategy: 'greedy' | 'exact';
}

const EPS = 1e-9;

const assetCost = (asset: InterdictionAsset) => asset.cost ?? 1;

function validate(
  edges: FlowEdge[],
  assets: InterdictionAsset[],
  budget: number,
  maxEvaluations: number,
): void {
  if (!Number.isFinite(budget) || budget < 0) throw new Error('interdiction budget must be non-negative');
  if (!Number.isInteger(maxEvaluations) || maxEvaluations <= 0) {
    throw new Error('interdiction evaluation cap must be a positive integer');
  }
  const ids = new Set<string>();
  assets.forEach((asset, position) => {
    if (!asset.id) throw new Error(`interdiction asset ${position} needs an id`);
    if (ids.has(asset.id)) throw new Error(`duplicate interdiction asset id: ${asset.id}`);
    ids.add(asset.id);
    if (!Array.isArray(asset.edges) || asset.edges.length === 0) {
      throw new Error(`interdiction asset ${asset.id} affects no edges`);
    }
    for (const edge of asset.edges) {
      if (!Number.isInteger(edge) || edge < 0 || edge >= edges.length) {
        throw new Error(`interdiction asset ${asset.id} references an unknown edge`);
      }
    }
    if (!Number.isFinite(assetCost(asset)) || assetCost(asset) <= 0) {
      throw new Error(`interdiction asset ${asset.id} has an invalid cost`);
    }
    if (
      asset.capacityAfter !== undefined &&
      (!Number.isFinite(asset.capacityAfter) || asset.capacityAfter < 0)
    ) {
      throw new Error(`interdiction asset ${asset.id} has an invalid residual capacity`);
    }
  });
}

/** One asset per positive-capacity edge, each costing one budget unit. */
export function defaultInterdictionAssets(edges: FlowEdge[]): InterdictionAsset[] {
  return edges.flatMap((edge, index) =>
    edge.capacity > 0 ? [{ id: `edge:${index}`, edges: [index], cost: 1 }] : [],
  );
}

/** Apply the leader's chosen assets to a copy of the edge list. */
export function applyInterdiction(
  edges: FlowEdge[],
  assets: InterdictionAsset[],
  selected: number[],
): FlowEdge[] {
  const capacity = edges.map((edge) => edge.capacity);
  const chosen = new Set(selected);
  assets.forEach((asset, index) => {
    if (!chosen.has(index)) return;
    const residual = Math.max(0, asset.capacityAfter ?? 0);
    for (const edge of asset.edges) {
      capacity[edge] = Math.min(capacity[edge], residual);
    }
  });
  return edges.map((edge, index) => ({ ...edge, capacity: capacity[index] }));
}

/** Follower's best response: max flow after the leader's interdiction set. */
export function interdictionFlow(
  nodeCount: number,
  edges: FlowEdge[],
  source: number,
  sink: number,
  assets: InterdictionAsset[],
  selected: number[],
): MaxFlowResult {
  return dinic(nodeCount, applyInterdiction(edges, assets, selected), source, sink);
}

interface Incumbent {
  selected: number[];
  flow: number;
  spent: number;
}

/**
 * Solve the Stackelberg interdiction problem with greedy warm start plus
 * exact branch-and-bound.
 */
export function interdictNetwork(
  nodeCount: number,
  edges: FlowEdge[],
  source: number,
  sink: number,
  options: InterdictionOptions,
): InterdictionResult {
  const budget = options.budget;
  const rawMaxEvaluations = options.maxEvaluations ?? 20_000;
  const assets = options.assets ?? defaultInterdictionAssets(edges);
  validate(edges, assets, budget, rawMaxEvaluations);
  const maxEvaluations = Math.max(1, Math.floor(rawMaxEvaluations));
  const baseline = dinic(nodeCount, edges, source, sink).maxFlow;
  let evaluations = 0;
  const cache = new Map<string, number>();
  const evaluate = (selected: number[]): number => {
    const key = [...selected].sort((a, b) => a - b).join(',');
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    evaluations++;
    const flow = interdictionFlow(nodeCount, edges, source, sink, assets, selected).maxFlow;
    cache.set(key, flow);
    return flow;
  };

  // Greedy warm start: repeatedly buy the asset with the largest flow cut.
  let incumbent: Incumbent = { selected: [], flow: baseline, spent: 0 };
  for (;;) {
    let bestIndex = -1;
    let bestFlow = incumbent.flow;
    let bestCost = Number.POSITIVE_INFINITY;
    for (let index = 0; index < assets.length; index++) {
      if (incumbent.selected.includes(index)) continue;
      const cost = assetCost(assets[index]);
      if (incumbent.spent + cost > budget + EPS) continue;
      const flow = evaluate([...incumbent.selected, index]);
      if (flow < bestFlow - EPS || (Math.abs(flow - bestFlow) <= EPS && cost < bestCost)) {
        bestIndex = index;
        bestFlow = flow;
        bestCost = cost;
      }
    }
    if (bestIndex < 0 || bestFlow >= incumbent.flow - EPS) break;
    incumbent = {
      selected: [...incumbent.selected, bestIndex],
      flow: bestFlow,
      spent: incumbent.spent + bestCost,
    };
    if (incumbent.flow <= EPS) break;
  }

  if (options.greedyOnly) {
    return finish(incumbent, baseline, evaluations, false, 'greedy', assets);
  }

  // Explore every affordable asset subset in a fixed order. Assets are sorted
  // by single-asset impact so strong cuts update the incumbent early.
  let truncated = false;
  const order = assets
    .map((asset, index) => ({ index, cost: assetCost(asset) }))
    .filter((entry) => entry.cost <= budget + EPS)
    .map((entry) => ({ ...entry, flow: evaluations < maxEvaluations ? evaluate([entry.index]) : baseline }))
    .sort((a, b) => a.flow - b.flow || a.cost - b.cost || a.index - b.index)
    .map((entry) => entry.index);
  if (evaluations >= maxEvaluations) truncated = true;

  const explore = (start: number, selected: number[], spent: number, flow: number): void => {
    if (truncated || flow <= EPS) return;
    for (let position = start; position < order.length; position++) {
      if (evaluations >= maxEvaluations) {
        truncated = true;
        return;
      }
      const index = order[position];
      const cost = assetCost(assets[index]);
      if (spent + cost > budget + EPS) continue;
      const next = [...selected, index];
      const nextFlow = evaluate(next);
      if (nextFlow < incumbent.flow - EPS) {
        incumbent = { selected: next, flow: nextFlow, spent: spent + cost };
      }
      explore(position + 1, next, spent + cost, nextFlow);
      if (truncated) return;
    }
  };
  explore(0, [], 0, baseline);
  return finish(incumbent, baseline, evaluations, !truncated, 'exact', assets);
}

function finish(
  incumbent: Incumbent,
  baseline: number,
  evaluations: number,
  optimal: boolean,
  leaderStrategy: 'greedy' | 'exact',
  assets: InterdictionAsset[],
): InterdictionResult {
  const selectedEdges = [...new Set(incumbent.selected.flatMap((index) => assets[index].edges))].sort(
    (a, b) => a - b,
  );
  return {
    selected: incumbent.selected.map((index) => assets[index].id),
    selectedAssets: [...incumbent.selected],
    selectedEdges,
    baselineMaxFlow: baseline,
    residualMaxFlow: incumbent.flow,
    reduction: baseline - incumbent.flow,
    reductionFraction: baseline > 0 ? (baseline - incumbent.flow) / baseline : 0,
    budgetUsed: incumbent.spent,
    evaluations,
    optimal,
    leaderStrategy,
  };
}

/** The leader's payoff in the bi-level game: the follower's residual flow. */
export function stackelbergValue(
  nodeCount: number,
  edges: FlowEdge[],
  source: number,
  sink: number,
  assets: InterdictionAsset[],
  selected: number[],
): number {
  return interdictionFlow(nodeCount, edges, source, sink, assets, selected).maxFlow;
}

export const INTERDICTION_EQUATIONS = {
  bilevel: 'min_{y∈Y, cost(y)≤B} max_{x∈X(y)} Flow(x)',
  follower: 'max Σ_e x_e · 1_{e∉y} s.t. conservation and 0 ≤ x_e ≤ c_e',
  dual: 'max flow = min cut ⇒ the follower’s value is a cut capacity',
  budget: 'Σ_{a∈y} cost(a) ≤ B',
} as const;
