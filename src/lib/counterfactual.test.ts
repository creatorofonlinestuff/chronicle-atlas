import { describe, expect, it } from 'vitest';
import type { CausalEdgeType, CausalGraph } from './causalGraph';
import { counterfactualDiff, edgeKey, severEdges, severNodes } from './counterfactual';

const graph: CausalGraph = {
  nodes: ['a', 'b', 'c', 'd', 'e'].map((id, index) => ({
    id,
    title: id.toUpperCase(),
    year: index,
    region: 'x',
    span: [index, index],
  })),
  edges: [
    { from: 'a', to: 'b', type: 'PRECEDED_BY', rationale: 't', evidence: 'chronology' },
    { from: 'b', to: 'c', type: 'TRIGGERED', rationale: 't', evidence: 'dossier' },
    { from: 'a', to: 'c', type: 'TRADE_LINKED', rationale: 't', evidence: 'dossier' },
    { from: 'c', to: 'd', type: 'TRIGGERED', rationale: 't', evidence: 'dossier' },
    { from: 'd', to: 'b', type: 'PARALLEL_DEVELOPMENT', rationale: 't', evidence: 'meanwhile' },
    { from: 'd', to: 'e', type: 'TRIGGERED', rationale: 't', evidence: 'dossier' },
  ],
};

const keyOf = (from: string, to: string, type: CausalEdgeType = 'TRIGGERED') => edgeKey({ from, to, type });

describe('counterfactual causal perturbations', () => {
  it('severs edges and nodes without mutating the original graph', () => {
    const cut = severEdges(graph, new Set([keyOf('d', 'e')]));
    expect(graph.edges).toHaveLength(6);
    expect(cut.edges).toHaveLength(5);
    expect(cut.nodes).toBe(graph.nodes);
    const pruned = severNodes(graph, new Set(['d']));
    expect(pruned.nodes.map((node) => node.id)).toEqual(['a', 'b', 'c', 'e']);
    expect(pruned.edges.every((edge) => edge.from !== 'd' && edge.to !== 'd')).toBe(true);
  });

  it('diffs a downstream cascade with criticality and orphaned components', () => {
    const diff = counterfactualDiff(graph, new Set([keyOf('d', 'e')]), 'a');
    expect(diff.severed.map((edge) => edgeKey(edge))).toEqual([keyOf('d', 'e')]);
    expect(diff.reachableBefore).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(diff.reachableAfter).toEqual(['a', 'b', 'c', 'd']);
    expect(diff.lost).toEqual(['e']);
    expect(diff.orphanedComponents).toEqual([['e']]);
    expect(diff.criticality).toEqual([{ key: keyOf('d', 'e'), pairs: 4 }]);
  });

  it('reports zero criticality for a redundant edge', () => {
    const diff = counterfactualDiff(graph, new Set([keyOf('c', 'd')]), 'a');
    expect(diff.lost).toEqual([]);
    expect(diff.orphanedComponents).toEqual([]);
    expect(diff.criticality).toEqual([{ key: keyOf('c', 'd'), pairs: 0 }]);
  });

  it('shifts betweenness away from isolated nodes', () => {
    const diff = counterfactualDiff(graph, new Set([keyOf('d', 'e')]), 'a');
    const e = diff.centrality.find((entry) => entry.id === 'e');
    expect(e?.before).toBe(0);
    expect(e?.after).toBe(0);
    const d = diff.centrality.find((entry) => entry.id === 'd');
    expect(d?.delta).toBeLessThan(0);
    expect(diff.centrality[0].delta).toBeLessThanOrEqual(0);
  });

  it('is a no-op for unknown keys and absent origins', () => {
    const diff = counterfactualDiff(graph, new Set(['TRIGGERED:nope->nowhere']), 'a');
    expect(diff.severed).toEqual([]);
    expect(diff.reachableBefore).toEqual(diff.reachableAfter);
    const noOrigin = counterfactualDiff(graph, new Set([keyOf('d', 'e')]));
    expect(noOrigin.reachableBefore).toEqual([]);
  });
});
