/**
 * Edge-capacitated trade and treaty flow over the causal graph.
 *
 * The trade/influence subgraph is the undirected projection of TRADE_LINKED
 * and SUZERAINTY_SHIFT edges, each carrying a capacity. Max flow between two
 * polities or events recovers the minimum cut: the choke points whose
 * severing constrains the most downstream supply. Every edge is also priced
 * by the flow actually lost when it is severed, and the widest (maximum
 * bottleneck) path names the best single route.
 */
import type { CausalEdgeType, CausalGraph } from '../causalGraph';
import { dinic, type FlowEdge } from './maxFlow';

export const TRADE_FLOW_TYPES: readonly CausalEdgeType[] = ['TRADE_LINKED', 'SUZERAINTY_SHIFT'];

export const DEFAULT_TRADE_CAPACITY: Partial<Record<CausalEdgeType, number>> = {
  TRADE_LINKED: 1,
  SUZERAINTY_SHIFT: 0.8,
};

export interface TradeFlowOptions {
  types?: readonly CausalEdgeType[];
  capacity?: Partial<Record<CausalEdgeType, number>>;
}

export interface TradeFlowEdge {
  key: string;
  from: string;
  to: string;
  type: CausalEdgeType;
  capacity: number;
}

export interface TradeChokepoint extends TradeFlowEdge {
  /** Max flow lost when this edge alone is severed. */
  impact: number;
  /** Whether the edge crosses the recovered minimum cut. */
  minCut: boolean;
}

export interface TradeBottleneckResult {
  from: string;
  to: string;
  maxFlow: number;
  minCutCapacity: number;
  /** Capacity of the widest path (maximum over paths of the minimum edge). */
  bottleneckCapacity: number;
  /** Every trade edge, strongest choke point first. */
  chokepoints: TradeChokepoint[];
}

const EPSILON = 1e-12;

export function tradeEdgeKey(edge: { type: CausalEdgeType; from: string; to: string }): string {
  return `${edge.type}:${edge.from}->${edge.to}`;
}

function capacityFor(
  type: CausalEdgeType,
  capacity: Partial<Record<CausalEdgeType, number>>,
): number {
  if (!TRADE_FLOW_TYPES.includes(type)) return 0;
  const raw = capacity[type] ?? DEFAULT_TRADE_CAPACITY[type] ?? 0;
  return Number.isFinite(raw) && raw > 0 ? raw : 0;
}

/** Usable trade edges, canonicalised so a symmetric pair appears once. */
export function tradeEdges(graph: CausalGraph, options: TradeFlowOptions = {}): TradeFlowEdge[] {
  const allowed = new Set(options.types?.length ? options.types : TRADE_FLOW_TYPES);
  const capacity = options.capacity ?? {};
  const known = new Set(graph.nodes.map((node) => node.id));
  const seen = new Set<string>();
  const out: TradeFlowEdge[] = [];
  for (const edge of graph.edges) {
    if (!known.has(edge.from) || !known.has(edge.to) || edge.from === edge.to) continue;
    if (!allowed.has(edge.type)) continue;
    const value = capacityFor(edge.type, capacity);
    if (value <= 0) continue;
    const pair = [edge.from, edge.to].sort().join('|');
    const key = `${edge.type}:${pair}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      key: tradeEdgeKey(edge),
      from: edge.from,
      to: edge.to,
      type: edge.type,
      capacity: value,
    });
  }
  return out;
}

interface FlowInput {
  nodeCount: number;
  source: number;
  sink: number;
  edges: TradeFlowEdge[];
  index: Map<string, number>;
}

function directedEdges(edges: TradeFlowEdge[], index: Map<string, number>): FlowEdge[] {
  const flow: FlowEdge[] = [];
  for (const edge of edges) {
    const from = index.get(edge.from);
    const to = index.get(edge.to);
    if (from === undefined || to === undefined) continue;
    // Undirected influence: both orientations carry the same capacity.
    flow.push({ from, to, capacity: edge.capacity });
    flow.push({ from, to: from, capacity: edge.capacity });
  }
  return flow;
}

function solve(input: FlowInput) {
  const { nodeCount, source, sink, edges, index } = input;
  if (source === sink || !edges.length) {
    return { maxFlow: 0, minCut: new Set<number>() };
  }
  const flowEdges = directedEdges(edges, index);
  const result = dinic(nodeCount, flowEdges, source, sink);
  const minCut = new Set<number>();
  for (const directed of result.minCutEdges) minCut.add(Math.floor(directed / 2));
  return { maxFlow: result.maxFlow, minCut };
}

/**
 * Maximum-bottleneck path by a widest-path Dijkstra. Ties resolve to the
 * shorter path, then the lexicographically smaller node sequence, so the
 * answer is deterministic across runtimes.
 */
export function widestPath(
  nodeIds: readonly string[],
  edges: readonly TradeFlowEdge[],
  from: string,
  to: string,
): { capacity: number; path: string[] } | null {
  if (from === to) return { capacity: Number.POSITIVE_INFINITY, path: [from] };
  if (!nodeIds.includes(from) || !nodeIds.includes(to)) return null;
  const adjacency = new Map<string, { next: string; capacity: number }[]>(
    nodeIds.map((id) => [id, []]),
  );
  for (const edge of edges) {
    adjacency.get(edge.from)?.push({ next: edge.to, capacity: edge.capacity });
    adjacency.get(edge.to)?.push({ next: edge.from, capacity: edge.capacity });
  }
  const best = new Map<string, number>(nodeIds.map((id) => [id, 0]));
  const paths = new Map<string, string[]>(nodeIds.map((id) => [id, []]));
  best.set(from, Number.POSITIVE_INFINITY);
  paths.set(from, [from]);
  const settled = new Set<string>();
  while (settled.size < nodeIds.length) {
    let current: string | null = null;
    for (const id of nodeIds) {
      if (settled.has(id)) continue;
      if (current === null || best.get(id)! > best.get(current)! + EPSILON) current = id;
      else if (
        Math.abs(best.get(id)! - best.get(current)!) <= EPSILON &&
        comparePaths(paths.get(id) ?? [], paths.get(current) ?? []) < 0
      ) {
        current = id;
      }
    }
    if (current === null || best.get(current)! <= EPSILON) break;
    if (current === to) break;
    settled.add(current);
    for (const { next, capacity } of adjacency.get(current) ?? []) {
      const candidate = Math.min(best.get(current)!, capacity);
      const candidatePath = [...(paths.get(current) ?? [current]), next];
      if (candidate > best.get(next)! + EPSILON) {
        best.set(next, candidate);
        paths.set(next, candidatePath);
      } else if (
        Math.abs(candidate - best.get(next)!) <= EPSILON &&
        best.get(next)! > 0 &&
        comparePaths(candidatePath, paths.get(next) ?? []) < 0
      ) {
        paths.set(next, candidatePath);
      }
    }
  }
  const capacity = best.get(to) ?? 0;
  return capacity > EPSILON ? { capacity, path: paths.get(to) ?? [] } : null;
}

function comparePaths(a: readonly string[], b: readonly string[]): number {
  if (!b.length) return -1;
  if (!a.length) return 1;
  if (a.length !== b.length) return a.length - b.length;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return a[index] < b[index] ? -1 : 1;
  }
  return 0;
}

/** Max flow, min cut, widest path and per-edge choke-point impact. */
export function tradeBottleneck(
  graph: CausalGraph,
  from: string,
  to: string,
  options: TradeFlowOptions = {},
): TradeBottleneckResult {
  const nodeIds = graph.nodes.map((node) => node.id);
  const index = new Map(nodeIds.map((id, position) => [id, position]));
  const edges = tradeEdges(graph, options);
  const source = index.get(from);
  const sink = index.get(to);
  const widest = widestPath(nodeIds, edges, from, to);
  if (source === undefined || sink === undefined || source === sink) {
    return {
      from,
      to,
      maxFlow: 0,
      minCutCapacity: 0,
      bottleneckCapacity: widest && Number.isFinite(widest.capacity) ? widest.capacity : 0,
      chokepoints: edges.map((edge) => ({ ...edge, impact: 0, minCut: false })),
    };
  }
  const input: FlowInput = { nodeCount: nodeIds.length, source, sink, edges, index };
  const baseline = solve(input);
  const minCutCapacity = edges
    .filter((_, position) => baseline.minCut.has(position))
    .reduce((sum, edge) => sum + edge.capacity, 0);
  const chokepoints = edges.map((edge, position) => {
    const without = solve({ ...input, edges: edges.filter((_, entry) => entry !== position) });
    return {
      ...edge,
      minCut: baseline.minCut.has(position),
      impact: Math.max(0, baseline.maxFlow - without.maxFlow),
    };
  });
  chokepoints.sort((a, b) => b.impact - a.impact || a.key.localeCompare(b.key));
  return {
    from,
    to,
    maxFlow: baseline.maxFlow,
    minCutCapacity,
    bottleneckCapacity: widest && Number.isFinite(widest.capacity) ? widest.capacity : 0,
    chokepoints,
  };
}
