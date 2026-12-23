import { describe, expect, it } from 'vitest';
import type { CausalGraph } from '../causalGraph';
import { tradeBottleneck, tradeEdges, widestPath } from './tradeFlow';

const graph: CausalGraph = {
  nodes: ['a', 'b', 'c', 'd', 'e', 'f'].map((id, index) => ({
    id,
    title: id.toUpperCase(),
    year: 10 + index * 10,
    region: 'fixture',
    span: [10 + index * 10, 10 + index * 10],
  })),
  edges: [
    { from: 'a', to: 'b', type: 'TRADE_LINKED', rationale: 't', evidence: 'dossier' },
    { from: 'a', to: 'c', type: 'SUZERAINTY_SHIFT', rationale: 't', evidence: 'dossier' },
    { from: 'b', to: 'd', type: 'TRADE_LINKED', rationale: 't', evidence: 'dossier' },
    { from: 'c', to: 'd', type: 'TRADE_LINKED', rationale: 't', evidence: 'dossier' },
    { from: 'b', to: 'c', type: 'TRADE_LINKED', rationale: 't', evidence: 'dossier' },
    { from: 'd', to: 'e', type: 'TRADE_LINKED', rationale: 't', evidence: 'dossier' },
    { from: 'e', to: 'f', type: 'SUZERAINTY_SHIFT', rationale: 't', evidence: 'dossier' },
    { from: 'a', to: 'f', type: 'PARALLEL_DEVELOPMENT', rationale: 't', evidence: 'meanwhile' },
  ],
};

describe('trade and treaty bottleneck flow', () => {
  it('keeps only capacitated trade/treaty edges, deduplicated', () => {
    const edges = tradeEdges(graph);
    expect(edges.map((edge) => edge.key)).toEqual([
      'TRADE_LINKED:a->b',
      'SUZERAINTY_SHIFT:a->c',
      'TRADE_LINKED:b->d',
      'TRADE_LINKED:c->d',
      'TRADE_LINKED:b->c',
      'TRADE_LINKED:d->e',
      'SUZERAINTY_SHIFT:e->f',
    ]);
    expect(edges.find((edge) => edge.key === 'SUZERAINTY_SHIFT:e->f')?.capacity).toBe(0.8);
    expect(tradeEdges(graph, { capacity: { TRADE_LINKED: 2.5 } })[0].capacity).toBe(2.5);
    expect(tradeEdges(graph, { types: ['TRADE_LINKED'] }).every((edge) => edge.type === 'TRADE_LINKED')).toBe(true);
    expect(tradeEdges(graph, { types: ['TRADE_LINKED'], capacity: { TRADE_LINKED: -1 } })).toEqual([]);
  });

  it('recovers the minimum cut and prices every choke point', () => {
    const result = tradeBottleneck(graph, 'a', 'f');
    expect(result.maxFlow).toBeCloseTo(0.8, 12);
    expect(result.minCutCapacity).toBeCloseTo(0.8, 12);
    expect(result.bottleneckCapacity).toBeCloseTo(0.8, 12);
    const impact = Object.fromEntries(result.chokepoints.map((edge) => [edge.key, edge.impact]));
    expect(impact['SUZERAINTY_SHIFT:e->f']).toBeCloseTo(0.8, 12);
    expect(impact['TRADE_LINKED:d->e']).toBeCloseTo(0.8, 12);
    expect(impact['TRADE_LINKED:a->b']).toBeCloseTo(0, 12);
    expect(result.chokepoints.filter((edge) => edge.minCut).map((edge) => edge.key)).toEqual([
      'SUZERAINTY_SHIFT:e->f',
    ]);
    // Strongest impact first, then canonical key order.
    expect(result.chokepoints[0].key).toBe('SUZERAINTY_SHIFT:e->f');
    expect(result.chokepoints[1].key).toBe('TRADE_LINKED:d->e');
  });

  it('finds the widest path deterministically', () => {
    const widest = widestPath(
      graph.nodes.map((node) => node.id),
      tradeEdges(graph),
      'a',
      'f',
    );
    expect(widest?.capacity).toBeCloseTo(0.8, 12);
    expect(widest?.path).toEqual(['a', 'b', 'd', 'e', 'f']);
    expect(widestPath(['a'], tradeEdges(graph), 'a', 'b')).toBeNull();
    expect(widestPath(['a'], [], 'a', 'a')).toEqual({ capacity: Number.POSITIVE_INFINITY, path: ['a'] });
  });

  it('drops to zero when the only frontier link is severed', () => {
    const severed: CausalGraph = {
      nodes: graph.nodes,
      edges: graph.edges.filter((edge) => !(edge.from === 'e' && edge.to === 'f')),
    };
    const result = tradeBottleneck(severed, 'a', 'f');
    expect(result.maxFlow).toBe(0);
    expect(result.bottleneckCapacity).toBe(0);
  });

  it('handles unknown endpoints and repeated runs', () => {
    expect(tradeBottleneck(graph, 'a', 'missing').maxFlow).toBe(0);
    expect(tradeBottleneck(graph, 'a', 'a').maxFlow).toBe(0);
    expect(tradeBottleneck(graph, 'a', 'f')).toEqual(tradeBottleneck(graph, 'a', 'f'));
  });
});
