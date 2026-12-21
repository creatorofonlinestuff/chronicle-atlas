import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../../data/scenarios';
import { Pcg64 } from '../../sim/merkleTimeline';
import {
  BitVector,
  buildTheaterGraph,
  degree,
  isEncircled,
  modeName,
  payloadReduction,
  severCorridors,
  severedDegree,
  supplyCutNodes,
  supplyReachable,
} from './csrTheater';

const scenario = SCENARIOS[0];
const graph = buildTheaterGraph(scenario);

function naiveReachable(severedCorridors: Set<string>, roots: string[]): Set<string> {
  const seen = new Set(roots);
  const queue = [...roots];
  while (queue.length) {
    const node = queue.shift() as string;
    for (const corridor of scenario.corridors) {
      if (severedCorridors.has(corridor.id)) continue;
      let next: string | null = null;
      if (corridor.from === node) next = corridor.to;
      else if (corridor.to === node) next = corridor.from;
      if (next && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

describe('CSR theater graph', () => {
  it('builds monotone offsets and mirrored directed edges', () => {
    expect(graph.offsets[0]).toBe(0);
    expect(graph.offsets[graph.nodeIds.length]).toBe(graph.edges);
    expect(graph.edges).toBe(graph.corridorIds.length * 2);
    for (let node = 0; node < graph.nodeIds.length; node++) {
      expect(graph.offsets[node]).toBeLessThanOrEqual(graph.offsets[node + 1]);
      expect(degree(graph, node)).toBe(graph.offsets[node + 1] - graph.offsets[node]);
    }
    const directed = new Set<string>();
    for (let node = 0; node < graph.nodeIds.length; node++) {
      for (let edge = graph.offsets[node]; edge < graph.offsets[node + 1]; edge++) {
        expect(graph.targets[edge]).toBeLessThan(graph.nodeIds.length);
        directed.add(`${node}->${graph.targets[edge]}:${graph.corridorIndex[edge]}`);
      }
    }
    expect(directed.size).toBe(graph.edges);
    for (const key of directed) {
      const [pair, corridor] = key.split(':');
      const [from, to] = pair.split('->');
      expect(directed.has(`${to}->${from}:${corridor}`)).toBe(true);
    }
  });

  it('beats the 75% payload target on every shipped scenario', () => {
    for (const item of SCENARIOS) {
      const built = buildTheaterGraph(item);
      expect(built.csrBytes).toBeLessThan(built.naiveBytes);
      expect(payloadReduction(built)).toBeGreaterThan(0.75);
    }
  });

  it('ignores dangling and duplicate corridors', () => {
    const built = buildTheaterGraph({
      hubs: scenario.hubs.slice(0, 2),
      corridors: [
        { ...scenario.corridors[0], id: 'ok', from: scenario.hubs[0].id, to: scenario.hubs[1].id },
        { ...scenario.corridors[0], id: 'dangling', from: scenario.hubs[0].id, to: 'missing' },
        { ...scenario.corridors[0], id: 'ok', from: scenario.hubs[1].id, to: scenario.hubs[0].id },
      ],
    });
    expect(built.corridorIds).toEqual(['ok']);
    expect(built.edges).toBe(2);
  });

  it('is deterministic', () => {
    const a = buildTheaterGraph(scenario);
    const b = buildTheaterGraph(scenario);
    expect(a.nodeIds).toEqual(b.nodeIds);
    expect(Array.from(a.targets)).toEqual(Array.from(b.targets));
    expect(Array.from(a.corridorIndex)).toEqual(Array.from(b.corridorIndex));
  });

  it('decodes corridor modes', () => {
    const corridorId = graph.corridorIds[0];
    const position = graph.corridorIds.indexOf(corridorId);
    expect(modeName(graph.corridorModes[position])).toBe(
      scenario.corridors.find((c) => c.id === corridorId)?.mode,
    );
    expect(modeName(99)).toBe('road');
  });
});

describe('succinct bitvector', () => {
  it('matches a naive rank/select over random bits', () => {
    const rng = new Pcg64('bitvector');
    const bits = Array.from({ length: 1000 }, () => (rng.next() < 0.42 ? 1 : 0));
    const vector = BitVector.fromBits(bits);
    const ones = bits.reduce<number>((sum, bit) => sum + bit, 0);
    expect(vector.count1()).toBe(ones);
    for (let i = 0; i <= bits.length; i += 7) {
      expect(vector.rank1(i)).toBe(bits.slice(0, i).reduce<number>((sum, bit) => sum + bit, 0));
      expect(vector.rank0(i)).toBe(i - vector.rank1(i));
    }
    const positions = bits.flatMap((bit, index) => (bit ? [index] : []));
    positions.forEach((position, rank) => {
      expect(vector.select1(rank)).toBe(position);
      expect(vector.get(position)).toBe(1);
    });
    expect(vector.select1(ones)).toBe(-1);
    expect(vector.select0(vector.size - ones)).toBe(-1);
  });

  it('handles word boundaries and out-of-range indices', () => {
    const vector = BitVector.fromPositions(100, [0, 31, 32, 33, 63, 64, 99]);
    expect(vector.rank1(0)).toBe(0);
    expect(vector.rank1(1)).toBe(1);
    expect(vector.rank1(32)).toBe(2);
    expect(vector.rank1(33)).toBe(3);
    expect(vector.rank1(64)).toBe(5);
    expect(vector.rank1(100)).toBe(7);
    expect(vector.rank1(1000)).toBe(7);
    expect(vector.get(-1)).toBe(0);
    expect(vector.get(100)).toBe(0);
    expect(vector.select1(0)).toBe(0);
    expect(vector.select1(6)).toBe(99);
    expect(() => BitVector.fromPositions(4, [4])).toThrow(/outside/);
  });

  it('supports boolean algebra', () => {
    const a = BitVector.fromPositions(70, [1, 5, 33, 69]);
    const b = BitVector.fromPositions(70, [5, 6, 33]);
    expect(a.and(b).toBits()).toEqual(BitVector.fromPositions(70, [5, 33]).toBits());
    expect(a.or(b).toBits()).toEqual(BitVector.fromPositions(70, [1, 5, 6, 33, 69]).toBits());
    expect(a.xor(b).toBits()).toEqual(BitVector.fromPositions(70, [1, 6, 69]).toBits());
    expect(a.not().count1()).toBe(70 - 4);
    expect(() => a.and(BitVector.empty(10))).toThrow(/share a size/);
  });
});

describe('encirclement and supply cuts', () => {
  const hub = (id: string): { id: string; name: string; lon: number; lat: number; basePop: number; baseWealth: number } => ({
    id,
    name: id.toUpperCase(),
    lon: 0,
    lat: 0,
    basePop: 10,
    baseWealth: 20,
  });
  const link = (id: string, from: string, to: string) => ({
    id,
    from,
    to,
    mode: 'road' as const,
    lengthKm: 100,
    capacity: 10,
    tariff: 0.1,
  });

  it('detects a fully severed node in O(1) rank queries', () => {
    const tiny = buildTheaterGraph({ hubs: [hub('a'), hub('b')], corridors: [link('ab', 'a', 'b')] });
    const severed = severCorridors(tiny, ['ab']);
    expect(severedDegree(tiny, 0, severed)).toBe(1);
    expect(isEncircled(tiny, 0, severed)).toBe(true);
    expect(isEncircled(tiny, 0, BitVector.empty(tiny.edges))).toBe(false);
  });

  it('keeps half-cut nodes open', () => {
    const tiny = buildTheaterGraph({
      hubs: [hub('a'), hub('b'), hub('c')],
      corridors: [link('ab', 'a', 'b'), link('ac', 'a', 'c')],
    });
    const severed = severCorridors(tiny, ['ab']);
    expect(severedDegree(tiny, 0, severed)).toBe(1);
    expect(isEncircled(tiny, 0, severed)).toBe(false);
  });

  it('matches a naive BFS for supply reachability', () => {
    const roots = [scenario.hubs[0].id];
    const bridge = scenario.corridors[Math.floor(scenario.corridors.length / 2)].id;
    const severedIds = [bridge];
    const severed = severCorridors(graph, severedIds);
    const reachable = supplyReachable(graph, severed, roots);
    const expected = naiveReachable(new Set(severedIds), roots);
    for (const id of graph.nodeIds) {
      expect(reachable.get(graph.index.get(id) as number)).toBe(expected.has(id) ? 1 : 0);
    }
    const cut = supplyCutNodes(graph, severed, roots);
    expect(new Set(cut)).toEqual(new Set(graph.nodeIds.filter((id) => !expected.has(id))));
  });
});
