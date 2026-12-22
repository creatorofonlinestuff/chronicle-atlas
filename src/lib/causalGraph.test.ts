import { describe, expect, it } from 'vitest';
import { CASE_STUDIES } from '../data/caseStudiesData';
import {
  buildCausalGraph,
  causalPath,
  edgeTypeCounts,
  edgesForCase,
  validateCausalGraph,
  type CausalGraph,
} from './causalGraph';

const graph = buildCausalGraph(CASE_STUDIES);

describe('historical causal graph', () => {
  it('builds thirty nodes and validates with no cycles', () => {
    expect(graph.nodes).toHaveLength(30);
    expect(validateCausalGraph(graph)).toEqual([]);
  });

  it('derives synchronous edges from meanwhile cross-links', () => {
    const parallel = graph.edges.filter((edge) => edge.type === 'PARALLEL_DEVELOPMENT');
    expect(parallel.length).toBeGreaterThan(0);
    expect(parallel.every((edge) => edge.evidence === 'meanwhile')).toBe(true);
    expect(parallel.some((edge) => [edge.from, edge.to].includes('muziris-trade'))).toBe(true);
  });

  it('keeps curated trade and succession edges conservative', () => {
    expect(graph.edges.some((edge) => edge.type === 'TRADE_LINKED' && edge.from === 'kushan-gandhara' && edge.to === 'muziris-trade')).toBe(true);
    expect(graph.edges.some((edge) => edge.type === 'SUZERAINTY_SHIFT' && edge.from === 'magadha-rise' && edge.to === 'ashoka-kalinga')).toBe(true);
    const counts = edgeTypeCounts(graph);
    expect(Object.values(counts).reduce((sum, count) => sum + count, 0)).toBe(graph.edges.length);
  });

  it('finds a multi-hop path across trade-linked cases', () => {
    const path = causalPath(graph, 'zhang-qian', 'muziris-trade');
    expect(path).toHaveLength(2);
    expect(path?.some((edge) => edge.type === 'TRADE_LINKED')).toBe(true);
    expect(path?.[0].type).toBe('TRADE_LINKED');
    expect(causalPath(graph, 'zhang-qian', 'zhang-qian')).toEqual([]);
    expect(causalPath(graph, 'not-a-node', 'meiji')).toBeNull();
  });

  it('detects an injected cycle in the asymmetric subgraph', () => {
    const cyclic: CausalGraph = {
      nodes: graph.nodes,
      edges: [
        ...graph.edges,
        { from: 'meiji', to: 'plassey', type: 'TRIGGERED', rationale: 'test', evidence: 'dossier' },
        { from: 'plassey', to: 'meiji', type: 'TRIGGERED', rationale: 'test', evidence: 'dossier' },
      ],
    };
    expect(validateCausalGraph(cyclic).some((error) => error.includes('cyclic'))).toBe(true);
  });

  it('does not treat symmetric edges as cycles', () => {
    const symmetric: CausalGraph = {
      nodes: graph.nodes,
      edges: [
        { from: 'meiji', to: 'plassey', type: 'PARALLEL_DEVELOPMENT', rationale: 'test', evidence: 'meanwhile' },
        { from: 'plassey', to: 'meiji', type: 'PARALLEL_DEVELOPMENT', rationale: 'test', evidence: 'meanwhile' },
      ],
    };
    expect(validateCausalGraph(symmetric)).toEqual([]);
  });

  it('lists incident edges for a case', () => {
    const edges = edgesForCase(graph, 'muziris-trade');
    expect(edges.length).toBeGreaterThan(0);
    expect(edges.every((edge) => edge.from === 'muziris-trade' || edge.to === 'muziris-trade')).toBe(true);
  });
});
