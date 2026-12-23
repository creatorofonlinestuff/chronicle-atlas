import { describe, expect, it } from 'vitest';
import { CASE_STUDIES } from '../data/caseStudiesData';
import {
  betweennessCentrality,
  bridgeEdges,
  buildCausalGraph,
  causalPath,
  edgeTypeCounts,
  edgesForCase,
  filteredCausalPath,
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

  it('scores betweenness centrality on a path graph', () => {
    const path: CausalGraph = {
      nodes: [
        { id: 'a', title: 'A', year: 1, region: 'x', span: [1, 1] },
        { id: 'b', title: 'B', year: 2, region: 'x', span: [2, 2] },
        { id: 'c', title: 'C', year: 3, region: 'x', span: [3, 3] },
      ],
      edges: [
        { from: 'a', to: 'b', type: 'PRECEDED_BY', rationale: 'test', evidence: 'chronology' },
        { from: 'b', to: 'c', type: 'PRECEDED_BY', rationale: 'test', evidence: 'chronology' },
      ],
    };
    const scores = betweennessCentrality(path);
    expect(scores.b).toBeGreaterThan(0);
    expect(scores.a).toBe(0);
    expect(scores.c).toBe(0);
    const real = betweennessCentrality(graph);
    expect(Object.keys(real)).toHaveLength(30);
    expect(Object.values(real).every((score) => Number.isFinite(score) && score >= 0)).toBe(true);
    expect(Math.max(...Object.values(real))).toBeGreaterThan(0);
  });

  it('finds bridge edges but not triangle edges', () => {
    const path: CausalGraph = {
      nodes: ['a', 'b', 'c'].map((id, index) => ({ id, title: id, year: index, region: 'x', span: [index, index] })),
      edges: [
        { from: 'a', to: 'b', type: 'TRIGGERED', rationale: 'test', evidence: 'dossier' },
        { from: 'b', to: 'c', type: 'TRIGGERED', rationale: 'test', evidence: 'dossier' },
      ],
    };
    expect(bridgeEdges(path)).toHaveLength(2);
    const triangle: CausalGraph = {
      nodes: path.nodes,
      edges: [
        ...path.edges,
        { from: 'a', to: 'c', type: 'TRADE_LINKED', rationale: 'test', evidence: 'dossier' },
      ],
    };
    expect(bridgeEdges(triangle)).toEqual([]);
  });

  it('filters weighted causal paths by edge type', () => {
    const trade = filteredCausalPath(graph, 'zhang-qian', 'muziris-trade', ['TRADE_LINKED']);
    expect(trade?.edges).toHaveLength(2);
    expect(trade?.edges.every((edge) => edge.type === 'TRADE_LINKED')).toBe(true);
    const custom: CausalGraph = {
      nodes: ['a', 'b', 'c'].map((id, index) => ({ id, title: id, year: index, region: 'x', span: [index, index] })),
      edges: [
        { from: 'a', to: 'b', type: 'TRIGGERED', rationale: 'test', evidence: 'dossier' },
        { from: 'a', to: 'c', type: 'PRECEDED_BY', rationale: 'test', evidence: 'chronology' },
        { from: 'c', to: 'b', type: 'PRECEDED_BY', rationale: 'test', evidence: 'chronology' },
      ],
    };
    expect(filteredCausalPath(custom, 'a', 'b')?.distance).toBe(1);
    const weighted = filteredCausalPath(custom, 'a', 'b', [], { TRIGGERED: 5, PRECEDED_BY: 1 });
    expect(weighted?.distance).toBe(2);
    expect(weighted?.edges.map((edge) => edge.type)).toEqual(['PRECEDED_BY', 'PRECEDED_BY']);
    expect(filteredCausalPath(custom, 'a', 'a')?.distance).toBe(0);
    expect(filteredCausalPath(custom, 'a', 'missing')).toBeNull();
  });
});
