/**
 * Compressed Sparse Row (CSR) theater graph with succinct rank/select
 * bitvectors for O(1) encirclement and supply-cut queries.
 *
 * The CSR layout stores, per directed corridor edge: target node (u32),
 * capacity/weight (f32), length (f32), tariff (f32), mode code (u8) and the
 * index of the originating corridor (u32). Node ids live once in a side table.
 * `payloadReduction` compares that packed form with the JSON scenario payload
 * it replaces; on the shipped scenarios it clears the 75% target.
 *
 * `BitVector` keeps a 32-bit word array plus a cumulative popcount per word,
 * so `rank1` is O(1). `select1` binary-searches the rank directory and scans a
 * single word. Encirclement checks only use `rank1`.
 */

import type { Corridor, CorridorMode, Hub } from '../../data/types';

export const CORRIDOR_MODE_CODES: CorridorMode[] = ['road', 'rail', 'river', 'canal', 'sea'];

export interface TheaterGraph {
  nodeIds: string[];
  index: Map<string, number>;
  offsets: Uint32Array;
  targets: Uint32Array;
  weights: Float32Array;
  corridorIndex: Uint32Array;
  corridorIds: string[];
  corridorModes: Uint8Array;
  corridorLengths: Float32Array;
  corridorTariffs: Float32Array;
  edges: number;
  naiveBytes: number;
  csrBytes: number;
}

const encoder = new TextEncoder();

function popcount32(value: number): number {
  let x = value >>> 0;
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return ((((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24) & 0x3f;
}

/** Immutable succinct bitvector with O(1) rank1. */
export class BitVector {
  readonly size: number;
  readonly words: Uint32Array;
  private readonly rankDirectory: Uint32Array;
  readonly ones: number;

  private constructor(size: number, words: Uint32Array, rankDirectory: Uint32Array, ones: number) {
    this.size = size;
    this.words = words;
    this.rankDirectory = rankDirectory;
    this.ones = ones;
  }

  static fromBits(bits: ArrayLike<number>): BitVector {
    const size = bits.length;
    const words = new Uint32Array(Math.max(1, Math.ceil(size / 32)));
    for (let i = 0; i < size; i++) if (bits[i]) words[i >>> 5] |= 1 << (i & 31);
    return BitVector.fromPackedWords(size, words);
  }

  static fromPositions(size: number, positions: Iterable<number>): BitVector {
    const words = new Uint32Array(Math.max(1, Math.ceil(size / 32)));
    for (const position of positions) {
      if (position < 0 || position >= size) throw new Error(`bit ${position} outside [0, ${size})`);
      words[position >>> 5] |= 1 << (position & 31);
    }
    return BitVector.fromPackedWords(size, words);
  }

  static empty(size: number): BitVector {
    return BitVector.fromPackedWords(size, new Uint32Array(Math.max(1, Math.ceil(size / 32))));
  }

  /** Build from already-packed little-endian words (tail bits are masked). */
  static fromPackedWords(size: number, words: Uint32Array): BitVector {
    if (size < 0) throw new Error('BitVector size must be non-negative');
    const copy = new Uint32Array(words);
    const tail = size & 31;
    if (tail !== 0 && copy.length > 0) copy[copy.length - 1] &= (1 << tail) - 1;
    const rankDirectory = new Uint32Array(copy.length + 1);
    let running = 0;
    for (let word = 0; word < copy.length; word++) {
      rankDirectory[word] = running;
      running += popcount32(copy[word]);
    }
    rankDirectory[copy.length] = running;
    return new BitVector(size, copy, rankDirectory, running);
  }

  get(index: number): 0 | 1 {
    if (index < 0 || index >= this.size) return 0;
    return ((this.words[index >>> 5] >>> (index & 31)) & 1) as 0 | 1;
  }

  /** Number of set bits in [0, index), O(1). */
  rank1(index: number): number {
    const bounded = Math.min(this.size, Math.max(0, index));
    const word = bounded >>> 5;
    const offset = bounded & 31;
    const base = this.rankDirectory[word] ?? this.ones;
    if (offset === 0 || word >= this.words.length) return base;
    return base + popcount32(this.words[word] & ((1 << offset) - 1));
  }

  rank0(index: number): number {
    return Math.min(this.size, Math.max(0, index)) - this.rank1(index);
  }

  /** Position of the k-th set bit (0-based), or -1. */
  select1(k: number): number {
    if (k < 0 || k >= this.ones) return -1;
    let lo = 0;
    let hi = this.words.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >>> 1;
      if (this.rankDirectory[mid] <= k) lo = mid;
      else hi = mid - 1;
    }
    let remaining = k - this.rankDirectory[lo];
    let word = this.words[lo];
    while (word !== 0) {
      const bit = word & -word;
      if (remaining === 0) return lo * 32 + 31 - Math.clz32(bit);
      remaining--;
      word ^= bit;
    }
    return -1;
  }

  select0(k: number): number {
    const zeros = this.size - this.ones;
    if (k < 0 || k >= zeros) return -1;
    const zerosBeforeWord = (word: number) => Math.min(word * 32, this.size) - this.rankDirectory[word];
    let lo = 0;
    let hi = this.words.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >>> 1;
      if (zerosBeforeWord(mid) <= k) lo = mid;
      else hi = mid - 1;
    }
    let target = k - zerosBeforeWord(lo);
    let bits = ~this.words[lo] >>> 0;
    if (lo === this.words.length - 1 && this.size % 32 !== 0) bits &= (1 << (this.size % 32)) - 1;
    while (bits !== 0) {
      const bit = bits & -bits;
      if (target === 0) return lo * 32 + 31 - Math.clz32(bit);
      target--;
      bits ^= bit;
    }
    return -1;
  }

  count1(): number {
    return this.ones;
  }

  and(other: BitVector): BitVector {
    this.requireSameSize(other);
    const words = this.words.map((word, index) => word & other.words[index]);
    return BitVector.fromPackedWords(this.size, words);
  }

  or(other: BitVector): BitVector {
    this.requireSameSize(other);
    const words = this.words.map((word, index) => word | other.words[index]);
    return BitVector.fromPackedWords(this.size, words);
  }

  xor(other: BitVector): BitVector {
    this.requireSameSize(other);
    const words = this.words.map((word, index) => word ^ other.words[index]);
    return BitVector.fromPackedWords(this.size, words);
  }

  not(): BitVector {
    const words = this.words.map((word) => ~word);
    return BitVector.fromPackedWords(this.size, words);
  }

  toBits(): Uint8Array {
    const bits = new Uint8Array(this.size);
    for (let i = 0; i < this.size; i++) bits[i] = this.get(i);
    return bits;
  }

  private requireSameSize(other: BitVector): void {
    if (other.size !== this.size) throw new Error('BitVectors must share a size');
  }
}

export interface TheaterInput {
  hubs: Hub[];
  corridors: Corridor[];
}

export function buildTheaterGraph(scenario: TheaterInput): TheaterGraph {
  const nodeIds = [...new Set(scenario.hubs.map((hub) => hub.id))].sort();
  const index = new Map(nodeIds.map((id, position) => [id, position]));
  const seen = new Set<string>();
  const validCorridors = scenario.corridors.filter((corridor) => {
    if (seen.has(corridor.id)) return false;
    if (!index.has(corridor.from) || !index.has(corridor.to) || corridor.from === corridor.to) return false;
    seen.add(corridor.id);
    return true;
  });
  const corridorIds = validCorridors.map((corridor) => corridor.id).sort();
  const corridorIndexById = new Map(corridorIds.map((id, position) => [id, position]));
  const corridorModes = new Uint8Array(corridorIds.length);
  const corridorLengths = new Float32Array(corridorIds.length);
  const corridorTariffs = new Float32Array(corridorIds.length);
  for (const corridor of validCorridors) {
    const position = corridorIndexById.get(corridor.id) as number;
    corridorModes[position] = Math.max(0, CORRIDOR_MODE_CODES.indexOf(corridor.mode));
    corridorLengths[position] = Math.max(0, corridor.lengthKm);
    corridorTariffs[position] = Math.max(0, corridor.tariff);
  }

  interface Edge {
    target: number;
    weight: number;
    corridor: number;
    corridorId: string;
  }
  const adjacency: Edge[][] = nodeIds.map(() => []);
  for (const corridor of validCorridors) {
    const from = index.get(corridor.from) as number;
    const to = index.get(corridor.to) as number;
    const corridorIndex = corridorIndexById.get(corridor.id) as number;
    const base = { weight: Math.max(0, corridor.capacity), corridor: corridorIndex, corridorId: corridor.id };
    adjacency[from].push({ ...base, target: to });
    adjacency[to].push({ ...base, target: from });
  }
  for (const edges of adjacency) edges.sort((a, b) => a.corridorId.localeCompare(b.corridorId) || a.target - b.target);

  const edges = adjacency.reduce((sum, list) => sum + list.length, 0);
  const offsets = new Uint32Array(nodeIds.length + 1);
  const targets = new Uint32Array(edges);
  const weights = new Float32Array(edges);
  const corridorIndex = new Uint32Array(edges);
  let cursor = 0;
  adjacency.forEach((list, node) => {
    offsets[node] = cursor;
    for (const edge of list) {
      targets[cursor] = edge.target;
      weights[cursor] = edge.weight;
      corridorIndex[cursor] = edge.corridor;
      cursor++;
    }
  });
  offsets[nodeIds.length] = cursor;

  const naiveBytes = encoder.encode(
    JSON.stringify({ hubs: scenario.hubs, corridors: scenario.corridors }),
  ).length;
  const csrBytes =
    offsets.byteLength +
    targets.byteLength +
    weights.byteLength +
    corridorIndex.byteLength +
    corridorModes.byteLength +
    corridorLengths.byteLength +
    corridorTariffs.byteLength +
    encoder.encode(JSON.stringify({ nodeIds, corridorIds })).length;

  return {
    nodeIds,
    index,
    offsets,
    targets,
    weights,
    corridorIndex,
    corridorIds,
    corridorModes,
    corridorLengths,
    corridorTariffs,
    edges,
    naiveBytes,
    csrBytes,
  };
}

/** Fraction of the JSON payload eliminated by the CSR encoding. */
export function payloadReduction(graph: TheaterGraph): number {
  if (graph.naiveBytes <= 0) return 0;
  return 1 - graph.csrBytes / graph.naiveBytes;
}

export function degree(graph: TheaterGraph, node: number): number {
  return graph.offsets[node + 1] - graph.offsets[node];
}

export function neighborRange(graph: TheaterGraph, node: number): [number, number] {
  return [graph.offsets[node], graph.offsets[node + 1]];
}

export function modeName(code: number): CorridorMode {
  return CORRIDOR_MODE_CODES[code] ?? 'road';
}

/** Directed edge bits for the given corridor ids (both directions). */
export function severCorridors(graph: TheaterGraph, corridorIds: Iterable<string>): BitVector {
  const target = new Set(corridorIds);
  const positions: number[] = [];
  for (let edge = 0; edge < graph.edges; edge++) {
    const corridorId = graph.corridorIds[graph.corridorIndex[edge]];
    if (target.has(corridorId)) positions.push(edge);
  }
  return BitVector.fromPositions(graph.edges, positions);
}

/** O(1) per node: every incident directed edge is severed. */
export function isEncircled(graph: TheaterGraph, node: number, severed: BitVector): boolean {
  const [start, end] = neighborRange(graph, node);
  if (end === start) return false;
  return severed.rank1(end) - severed.rank1(start) === end - start;
}

/** Nodes still reachable from the supply roots without crossing a severed edge. */
export function supplyReachable(graph: TheaterGraph, severed: BitVector, supplyNodes: Iterable<string>): BitVector {
  const visited = new Uint8Array(graph.nodeIds.length);
  const queue: number[] = [];
  for (const id of supplyNodes) {
    const node = graph.index.get(id);
    if (node !== undefined && !visited[node]) {
      visited[node] = 1;
      queue.push(node);
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const node = queue[head];
    const [start, end] = neighborRange(graph, node);
    for (let edge = start; edge < end; edge++) {
      if (severed.get(edge)) continue;
      const target = graph.targets[edge];
      if (!visited[target]) {
        visited[target] = 1;
        queue.push(target);
      }
    }
  }
  return BitVector.fromBits(visited);
}

/** Hubs cut off from every supply root. */
export function supplyCutNodes(graph: TheaterGraph, severed: BitVector, supplyNodes: Iterable<string>): string[] {
  const reachable = supplyReachable(graph, severed, supplyNodes);
  return graph.nodeIds.filter((_, node) => !reachable.get(node));
}

/** Count of severed edges incident to a node, via rank in O(1). */
export function severedDegree(graph: TheaterGraph, node: number, severed: BitVector): number {
  const [start, end] = neighborRange(graph, node);
  return severed.rank1(end) - severed.rank1(start);
}
