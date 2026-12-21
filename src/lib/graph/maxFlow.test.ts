import { describe, expect, it } from 'vitest';
import { dinic, edmondsKarp, type FlowEdge } from './maxFlow';

// CLRS Figure 26.1 network: max flow 23.
const CLRS: FlowEdge[] = [
  { from: 0, to: 1, capacity: 16 },
  { from: 0, to: 2, capacity: 13 },
  { from: 1, to: 2, capacity: 10 },
  { from: 2, to: 1, capacity: 4 },
  { from: 1, to: 3, capacity: 12 },
  { from: 3, to: 2, capacity: 9 },
  { from: 2, to: 4, capacity: 14 },
  { from: 4, to: 3, capacity: 7 },
  { from: 3, to: 5, capacity: 20 },
  { from: 4, to: 5, capacity: 4 },
];

function checkConservation(edges: FlowEdge[], flows: number[], source: number, sink: number, nodeCount: number) {
  const net = new Array<number>(nodeCount).fill(0);
  edges.forEach((edge, index) => {
    expect(flows[index]).toBeGreaterThanOrEqual(-1e-9);
    expect(flows[index]).toBeLessThanOrEqual(edge.capacity + 1e-9);
    net[edge.from] -= flows[index];
    net[edge.to] += flows[index];
  });
  for (let node = 0; node < nodeCount; node++) {
    if (node === source) expect(net[node]).toBeCloseTo(-23, 9);
    else if (node === sink) expect(net[node]).toBeCloseTo(23, 9);
    else expect(net[node]).toBeCloseTo(0, 9);
  }
}

describe('max flow', () => {
  it('solves the CLRS network with both algorithms', () => {
    const a = dinic(6, CLRS, 0, 5);
    const b = edmondsKarp(6, CLRS, 0, 5);
    expect(a.maxFlow).toBe(23);
    expect(b.maxFlow).toBe(23);
    expect(a.minCutCapacity).toBe(23);
    expect(b.minCutCapacity).toBe(23);
    expect(a.minCutEdges.sort((x, y) => x - y)).toEqual([4, 7, 9]);
    checkConservation(CLRS, a.edgeFlows, 0, 5, 6);
    expect(a.sourceSide).toEqual([0, 1, 2, 4]);
    expect(a.sinkSide).toEqual([3, 5]);
  });

  it('is deterministic across runs', () => {
    expect(dinic(6, CLRS, 0, 5)).toEqual(dinic(6, CLRS, 0, 5));
    expect(edmondsKarp(6, CLRS, 0, 5)).toEqual(edmondsKarp(6, CLRS, 0, 5));
  });

  it('handles a single edge and parallel edges', () => {
    const single = dinic(2, [{ from: 0, to: 1, capacity: 5 }], 0, 1);
    expect(single.maxFlow).toBe(5);
    expect(single.minCutEdges).toEqual([0]);
    expect(single.sourceSide).toEqual([0]);
    const parallel = edmondsKarp(
      2,
      [
        { from: 0, to: 1, capacity: 2 },
        { from: 0, to: 1, capacity: 3 },
      ],
      0,
      1,
    );
    expect(parallel.maxFlow).toBe(5);
    expect(parallel.minCutCapacity).toBe(5);
  });

  it('returns zero when the sink is unreachable', () => {
    const result = dinic(3, [{ from: 0, to: 1, capacity: 4 }], 0, 2);
    expect(result.maxFlow).toBe(0);
    expect(result.minCutEdges).toEqual([]);
    expect(result.minCutCapacity).toBe(0);
    expect(result.sourceSide).toEqual([0, 1]);
    expect(result.sinkSide).toEqual([2]);
  });

  it('ignores zero-capacity edges', () => {
    const result = dinic(
      2,
      [
        { from: 0, to: 1, capacity: 0 },
        { from: 0, to: 1, capacity: 3 },
      ],
      0,
      1,
    );
    expect(result.maxFlow).toBe(3);
    expect(result.edgeFlows).toEqual([0, 3]);
  });

  it('validates the network', () => {
    expect(() => dinic(0, [], 0, 0)).toThrow(/positive node count/);
    expect(() => dinic(2, [], -1, 1)).toThrow(/source/);
    expect(() => dinic(2, [], 0, 2)).toThrow(/sink/);
    expect(() => dinic(2, [], 1, 1)).toThrow(/differ/);
    expect(() => dinic(2, [{ from: 0, to: 2, capacity: 1 }], 0, 1)).toThrow(/target/);
    expect(() => dinic(2, [{ from: 0, to: 1, capacity: -1 }], 0, 1)).toThrow(/capacity/);
    expect(() => edmondsKarp(2, [{ from: 0, to: 1, capacity: Number.NaN }], 0, 1)).toThrow(/capacity/);
  });
});
