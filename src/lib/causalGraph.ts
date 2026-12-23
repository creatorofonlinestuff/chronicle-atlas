/**
 * Typed historical influence graph over the thirty case studies.
 *
 * Edges are conservative: synchronous cross-references are labelled
 * PARALLEL_DEVELOPMENT, trade-network continuities TRADE_LINKED, polity
 * successions SUZERAINTY_SHIFT, and pure sequence PRECEDED_BY. TRIGGERED is
 * reserved for a dossier that explicitly claims one case triggered another.
 * Only asymmetric edge types participate in the acyclic-causality check.
 */
import type { CaseStudy } from '../data/caseStudies';

export const CAUSAL_EDGE_TYPES = [
  'PRECEDED_BY',
  'TRIGGERED',
  'TRADE_LINKED',
  'SUZERAINTY_SHIFT',
  'PARALLEL_DEVELOPMENT',
] as const;

export type CausalEdgeType = (typeof CAUSAL_EDGE_TYPES)[number];

export const SYMMETRIC_EDGE_TYPES: ReadonlySet<CausalEdgeType> = new Set([
  'TRADE_LINKED',
  'PARALLEL_DEVELOPMENT',
]);

export interface CausalNode {
  id: string;
  title: string;
  year: number;
  region: string;
  span: [number, number];
}

export interface CausalEdge {
  from: string;
  to: string;
  type: CausalEdgeType;
  rationale: string;
  evidence: 'dossier' | 'meanwhile' | 'chronology';
}

export interface CausalGraph {
  nodes: CausalNode[];
  edges: CausalEdge[];
}

const CURATED_EDGES: CausalEdge[] = [
  {
    from: 'magadha-rise',
    to: 'ashoka-kalinga',
    type: 'SUZERAINTY_SHIFT',
    rationale:
      'Magadha is the core of the Mauryan state Ashoka ruled; the polity label shifts from Magadha to Maurya, not from one unrelated civilisation to another.',
    evidence: 'dossier',
  },
  {
    from: 'plassey',
    to: 'partition-1947',
    type: 'SUZERAINTY_SHIFT',
    rationale:
      'Company sovereignty in Bengal was formalised into the British Raj, which partitioned in 1947. This is institutional succession, not a claim that Plassey caused Partition.',
    evidence: 'chronology',
  },
  {
    from: 'manzikert',
    to: 'constantinople-1453',
    type: 'PRECEDED_BY',
    rationale:
      'Byzantine territorial contraction in Anatolia after 1071 preceded the 1453 fall. The edge records sequence and cumulative weakening, not a single cause.',
    evidence: 'chronology',
  },
  {
    from: 'zhang-qian',
    to: 'kushan-gandhara',
    type: 'TRADE_LINKED',
    rationale:
      'Han missions opened the overland Central Asian corridor that the Kushan exchange economy later taxed and supplied.',
    evidence: 'dossier',
  },
  {
    from: 'kushan-gandhara',
    to: 'muziris-trade',
    type: 'TRADE_LINKED',
    rationale:
      'Roman-era overland and maritime exchange shared bullion, merchant diasporas and Buddhist networks across Gandhara and the Malabar coast.',
    evidence: 'dossier',
  },
];

/** Build the graph from the corpus and deduplicate symmetric pairs. */
export function buildCausalGraph(studies: CaseStudy[]): CausalGraph {
  const nodes: CausalNode[] = studies.map((study) => ({
    id: study.id,
    title: study.title,
    year: study.span.anchor,
    region: study.region,
    span: [study.span.start, study.span.end],
  }));
  const known = new Set(nodes.map((node) => node.id));
  const edges: CausalEdge[] = [];
  const seen = new Set<string>();
  const add = (edge: CausalEdge) => {
    if (!known.has(edge.from) || !known.has(edge.to) || edge.from === edge.to) return;
    const key = SYMMETRIC_EDGE_TYPES.has(edge.type)
      ? `${edge.type}:${[edge.from, edge.to].sort().join('|')}`
      : `${edge.type}:${edge.from}->${edge.to}`;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push(edge);
  };
  for (const study of studies) {
    for (const note of study.meanwhile) {
      if (!note.caseStudyId) continue;
      add({
        from: study.id,
        to: note.caseStudyId,
        type: 'PARALLEL_DEVELOPMENT',
        rationale: `Simultaneous developments: ${note.region}. The dossier explicitly frames them as contemporaneous, not causal.`,
        evidence: 'meanwhile',
      });
    }
  }
  for (const edge of CURATED_EDGES) add(edge);
  return { nodes, edges };
}

/** Unknown endpoints, self-loops and cycles in the asymmetric causal subgraph. */
export function validateCausalGraph(graph: CausalGraph): string[] {
  const errors: string[] = [];
  const ids = new Set(graph.nodes.map((node) => node.id));
  for (const edge of graph.edges) {
    if (!ids.has(edge.from)) errors.push(`edge ${edge.from}->${edge.to}: unknown source`);
    if (!ids.has(edge.to)) errors.push(`edge ${edge.from}->${edge.to}: unknown target`);
    if (edge.from === edge.to) errors.push(`edge ${edge.from}->${edge.to}: self-loop`);
  }
  const adjacency = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (SYMMETRIC_EDGE_TYPES.has(edge.type)) continue;
    const list = adjacency.get(edge.from) ?? [];
    list.push(edge.to);
    adjacency.set(edge.from, list);
  }
  const state = new Map<string, 0 | 1 | 2>();
  const visit = (id: string): boolean => {
    const current = state.get(id) ?? 0;
    if (current === 1) return true;
    if (current === 2) return false;
    state.set(id, 1);
    for (const next of adjacency.get(id) ?? []) {
      if (visit(next)) return true;
    }
    state.set(id, 2);
    return false;
  };
  for (const node of graph.nodes) {
    if (visit(node.id)) {
      errors.push(`cyclic causal path involving ${node.id}`);
      break;
    }
  }
  return errors;
}

export function edgesForCase(graph: CausalGraph, id: string): CausalEdge[] {
  return graph.edges.filter((edge) => edge.from === id || edge.to === id);
}

/** Breadth-first path across the graph, traversing edges in either direction. */
export function causalPath(graph: CausalGraph, from: string, to: string): CausalEdge[] | null {
  if (from === to) return [];
  const adjacency = new Map<string, { next: string; edge: CausalEdge }[]>();
  for (const edge of graph.edges) {
    adjacency.set(edge.from, [...(adjacency.get(edge.from) ?? []), { next: edge.to, edge }]);
    adjacency.set(edge.to, [...(adjacency.get(edge.to) ?? []), { next: edge.from, edge }]);
  }
  const queue: string[] = [from];
  const visited = new Set<string>([from]);
  const previous = new Map<string, { node: string; edge: CausalEdge }>();
  while (queue.length) {
    const current = queue.shift() as string;
    if (current === to) {
      const path: CausalEdge[] = [];
      let cursor = to;
      while (cursor !== from) {
        const step = previous.get(cursor);
        if (!step) break;
        path.unshift(step.edge);
        cursor = step.node;
      }
      return path;
    }
    for (const { next, edge } of adjacency.get(current) ?? []) {
      if (visited.has(next)) continue;
      visited.add(next);
      previous.set(next, { node: current, edge });
      queue.push(next);
    }
  }
  return null;
}

export function edgeTypeCounts(graph: CausalGraph): Record<CausalEdgeType, number> {
  const counts = Object.fromEntries(CAUSAL_EDGE_TYPES.map((type) => [type, 0])) as Record<CausalEdgeType, number>;
  for (const edge of graph.edges) counts[edge.type] += 1;
  return counts;
}

/** Undirected, de-duplicated adjacency used by the structural analytics. */
function undirectedAdjacency(graph: CausalGraph): Map<string, string[]> {
  const adjacency = new Map<string, string[]>(graph.nodes.map((node) => [node.id, []]));
  const seen = new Set<string>();
  for (const edge of graph.edges) {
    if (!adjacency.has(edge.from) || !adjacency.has(edge.to) || edge.from === edge.to) continue;
    const key = [edge.from, edge.to].sort().join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    adjacency.get(edge.from)?.push(edge.to);
    adjacency.get(edge.to)?.push(edge.from);
  }
  for (const list of adjacency.values()) list.sort();
  return adjacency;
}

/**
 * Brandes betweenness centrality over the undirected projection of the graph.
 * High scores mark cases that sit on many shortest paths between other cases.
 */
export function betweennessCentrality(graph: CausalGraph): Record<string, number> {
  const ids = graph.nodes.map((node) => node.id);
  const adjacency = undirectedAdjacency(graph);
  const centrality = new Map<string, number>(ids.map((id) => [id, 0]));
  for (const source of ids) {
    const stack: string[] = [];
    const predecessors = new Map<string, string[]>(ids.map((id) => [id, []]));
    const sigma = new Map<string, number>(ids.map((id) => [id, 0]));
    const distance = new Map<string, number>(ids.map((id) => [id, -1]));
    sigma.set(source, 1);
    distance.set(source, 0);
    const queue: string[] = [source];
    while (queue.length) {
      const node = queue.shift() as string;
      stack.push(node);
      for (const next of adjacency.get(node) ?? []) {
        if ((distance.get(next) ?? -1) < 0) {
          distance.set(next, (distance.get(node) ?? 0) + 1);
          queue.push(next);
        }
        if (distance.get(next) === (distance.get(node) ?? 0) + 1) {
          sigma.set(next, (sigma.get(next) ?? 0) + (sigma.get(node) ?? 0));
          predecessors.get(next)?.push(node);
        }
      }
    }
    const delta = new Map<string, number>(ids.map((id) => [id, 0]));
    while (stack.length) {
      const node = stack.pop() as string;
      for (const previous of predecessors.get(node) ?? []) {
        const share = ((sigma.get(previous) ?? 0) / (sigma.get(node) ?? 1)) * (1 + (delta.get(node) ?? 0));
        delta.set(previous, (delta.get(previous) ?? 0) + share);
      }
      if (node !== source) centrality.set(node, (centrality.get(node) ?? 0) + (delta.get(node) ?? 0));
    }
  }
  // Undirected Brandes counts every pair twice.
  return Object.fromEntries(ids.map((id) => [id, (centrality.get(id) ?? 0) / 2]));
}

/**
 * Bridges of the undirected projection: edges whose removal disconnects a
 * component. Parallel edges are never bridges (Tarjan skips only the exact
 * edge used to enter a node, not every edge to the parent).
 */
export function bridgeEdges(graph: CausalGraph): CausalEdge[] {
  const ids = graph.nodes.map((node) => node.id);
  const adjacency = new Map<string, { next: string; edgeIndex: number }[]>(ids.map((id) => [id, []]));
  graph.edges.forEach((edge, edgeIndex) => {
    if (!adjacency.has(edge.from) || !adjacency.has(edge.to) || edge.from === edge.to) return;
    adjacency.get(edge.from)?.push({ next: edge.to, edgeIndex });
    adjacency.get(edge.to)?.push({ next: edge.from, edgeIndex });
  });
  const discovery = new Map<string, number>();
  const low = new Map<string, number>();
  const bridges = new Set<number>();
  let clock = 0;
  const visit = (id: string, viaEdge: number) => {
    discovery.set(id, clock);
    low.set(id, clock);
    clock += 1;
    for (const { next, edgeIndex } of adjacency.get(id) ?? []) {
      if (edgeIndex === viaEdge) continue;
      if (!discovery.has(next)) {
        visit(next, edgeIndex);
        low.set(id, Math.min(low.get(id) ?? 0, low.get(next) ?? 0));
        if ((low.get(next) ?? 0) > (discovery.get(id) ?? 0)) bridges.add(edgeIndex);
      } else {
        low.set(id, Math.min(low.get(id) ?? 0, discovery.get(next) ?? 0));
      }
    }
  };
  for (const id of ids) if (!discovery.has(id)) visit(id, -1);
  return graph.edges.filter((_, edgeIndex) => bridges.has(edgeIndex));
}

export interface WeightedCausalPath {
  distance: number;
  edges: CausalEdge[];
}

/**
 * Dijkstra over edges whose type passes the filter, traversed in either
 * direction (matching `causalPath`). An empty filter means every type. Edge
 * weights default to 1 and are overridable per type; ties prefer the smaller
 * node id so the result is deterministic.
 */
export function filteredCausalPath(
  graph: CausalGraph,
  from: string,
  to: string,
  types: readonly CausalEdgeType[] = [],
  weights: Partial<Record<CausalEdgeType, number>> = {},
): WeightedCausalPath | null {
  const ids = graph.nodes.map((node) => node.id);
  if (!ids.includes(from) || !ids.includes(to)) return null;
  if (from === to) return { distance: 0, edges: [] };
  const allowed = new Set<CausalEdgeType>(types.length ? types : CAUSAL_EDGE_TYPES);
  const adjacency = new Map<string, { next: string; edge: CausalEdge; cost: number }[]>(
    ids.map((id) => [id, []]),
  );
  for (const edge of graph.edges) {
    if (!allowed.has(edge.type)) continue;
    const raw = weights[edge.type] ?? 1;
    const cost = Number.isFinite(raw) && raw > 0 ? raw : 1;
    adjacency.get(edge.from)?.push({ next: edge.to, edge, cost });
    adjacency.get(edge.to)?.push({ next: edge.from, edge, cost });
  }
  const distance = new Map<string, number>(ids.map((id) => [id, Number.POSITIVE_INFINITY]));
  const previous = new Map<string, { node: string; edge: CausalEdge }>();
  const visited = new Set<string>();
  distance.set(from, 0);
  while (visited.size < ids.length) {
    let current: string | null = null;
    for (const id of ids) {
      if (visited.has(id) || !Number.isFinite(distance.get(id))) continue;
      if (
        current === null ||
        (distance.get(id) ?? 0) < (distance.get(current) ?? 0) ||
        ((distance.get(id) ?? 0) === (distance.get(current) ?? 0) && id < current)
      ) {
        current = id;
      }
    }
    if (current === null || current === to) break;
    visited.add(current);
    for (const { next, edge, cost } of adjacency.get(current) ?? []) {
      const candidate = (distance.get(current) ?? 0) + cost;
      if (candidate < (distance.get(next) ?? Number.POSITIVE_INFINITY)) {
        distance.set(next, candidate);
        previous.set(next, { node: current, edge });
      }
    }
  }
  const total = distance.get(to);
  if (total === undefined || !Number.isFinite(total)) return null;
  const edges: CausalEdge[] = [];
  let cursor = to;
  while (cursor !== from) {
    const step = previous.get(cursor);
    if (!step) return null;
    edges.unshift(step.edge);
    cursor = step.node;
  }
  return { distance: total, edges };
}
