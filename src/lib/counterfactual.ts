/**
 * Counterfactual causal perturbations: sever an edge or node, then diff the
 * downstream cascade, orphaned components and Brandes betweenness centrality.
 */
import { betweennessCentrality, type CausalEdge, type CausalGraph } from './causalGraph';
import { edgeCriticality, reachableIds, type KernelEdge } from './timelineKernel';

export function edgeKey(edge: Pick<CausalEdge, 'type' | 'from' | 'to'>): string {
  return `${edge.type}:${edge.from}->${edge.to}`;
}

/** Copy of the graph with the selected edges removed (nodes are unchanged). */
export function severEdges(graph: CausalGraph, keys: ReadonlySet<string>): CausalGraph {
  return { nodes: graph.nodes, edges: graph.edges.filter((edge) => !keys.has(edgeKey(edge))) };
}

/** Copy of the graph with the selected nodes and every incident edge removed. */
export function severNodes(graph: CausalGraph, ids: ReadonlySet<string>): CausalGraph {
  return {
    nodes: graph.nodes.filter((node) => !ids.has(node.id)),
    edges: graph.edges.filter((edge) => !ids.has(edge.from) && !ids.has(edge.to)),
  };
}

export interface CentralityShift {
  id: string;
  before: number;
  after: number;
  delta: number;
}

export interface CounterfactualDiff {
  severed: CausalEdge[];
  reachableBefore: string[];
  reachableAfter: string[];
  /** Nodes no longer reachable from the origin. */
  lost: string[];
  /** Connected components in the perturbed graph, largest first, excluding the origin's. */
  orphanedComponents: string[][];
  /** Betweenness change per node, largest loss first. */
  centrality: CentralityShift[];
  /** Component-size product per severed edge (0 when the edge is redundant). */
  criticality: { key: string; pairs: number }[];
}

const kernelEdges = (graph: CausalGraph): KernelEdge[] =>
  graph.edges.map((edge) => ({ from: edge.from, to: edge.to, weight: 1 }));

export function counterfactualDiff(
  graph: CausalGraph,
  keys: ReadonlySet<string>,
  origin?: string,
): CounterfactualDiff {
  const severed = graph.edges.filter((edge) => keys.has(edgeKey(edge)));
  const after = severEdges(graph, keys);
  const ids = graph.nodes.map((node) => node.id);
  const reachableBefore = origin ? reachableIds(ids, kernelEdges(graph), origin) : [];
  const reachableAfter = origin ? reachableIds(ids, kernelEdges(after), origin) : [];
  const afterSet = new Set(reachableAfter);
  const lost = reachableBefore.filter((id) => !afterSet.has(id));

  const components: string[][] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    const component = reachableIds(ids, kernelEdges(after), id);
    for (const member of component) seen.add(member);
    components.push(component);
  }
  const originComponent = origin ? components.find((component) => component.includes(origin)) : undefined;
  const orphanedComponents = components
    .filter((component) => component !== originComponent && component.length < ids.length)
    .sort((a, b) => b.length - a.length || (a[0] ?? '').localeCompare(b[0] ?? ''));

  const beforeCentrality = betweennessCentrality(graph);
  const afterCentrality = betweennessCentrality(after);
  const centrality: CentralityShift[] = ids
    .map((id) => ({
      id,
      before: beforeCentrality[id] ?? 0,
      after: afterCentrality[id] ?? 0,
      delta: (afterCentrality[id] ?? 0) - (beforeCentrality[id] ?? 0),
    }))
    .sort((a, b) => a.delta - b.delta || a.id.localeCompare(b.id));

  const criticality = severed.map((edge) => ({
    key: edgeKey(edge),
    pairs: edgeCriticality(ids, kernelEdges(graph), edge.from, edge.to),
  }));

  return { severed, reachableBefore, reachableAfter, lost, orphanedComponents, centrality, criticality };
}
