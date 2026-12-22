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
