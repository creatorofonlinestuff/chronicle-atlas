/**
 * PCG64 deterministic replay and a content-addressed Merkle-DAG timeline.
 *
 * - `Pcg64` is the PCG XSL RR 128/64 generator (128-bit LCG state, 64-bit
 *   output) implemented with BigInt so it is bit-exact across JS engines.
 * - `MerkleTimeline` stores turn deltas as canonical JSON, hashes
 *   `parent || depth || delta` with SHA-256 and deduplicates identical
 *   content. Deltas are capped at `MAX_TURN_DELTA_BYTES` (< 2 KB).
 */

import { sha256 } from '@noble/hashes/sha2.js';

const MASK64 = (1n << 64n) - 1n;
const MASK128 = (1n << 128n) - 1n;
const PCG_MULTIPLIER = 0x2360ed051fc65da44385df649fccf645n;
const TEXT = new TextEncoder();

function rotr64(value: bigint, rotation: number): bigint {
  const r = BigInt(rotation & 63);
  if (r === 0n) return value & MASK64;
  return ((value >> r) | (value << (64n - r))) & MASK64;
}

function bytesToBigInt(bytes: Uint8Array): bigint {
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  return value;
}

export function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

export function sha256Hex(text: string): string {
  return bytesToHex(sha256(TEXT.encode(text)));
}

function seedToBigInt(seed: bigint | string | number): bigint {
  if (typeof seed === 'bigint') return seed & MASK128;
  if (typeof seed === 'number') {
    if (!Number.isFinite(seed)) throw new Error('PCG64 seed must be finite');
    return BigInt(Math.trunc(seed)) & MASK128;
  }
  return bytesToBigInt(sha256(TEXT.encode(seed)).slice(0, 16));
}

/** Deterministic PCG XSL RR 128/64 generator. */
export class Pcg64 {
  private state: bigint;
  private readonly inc: bigint;
  private spare: number | null = null;

  constructor(seed: bigint | string | number = 0n, stream: bigint | number = 0n) {
    const streamBig = typeof stream === 'bigint' ? stream : BigInt(Math.trunc(stream));
    this.inc = ((streamBig << 1n) | 1n) & MASK128;
    // Canonical PCG seeding: step twice around adding the seed.
    this.state = 0n;
    this.nextUint64();
    this.state = (this.state + seedToBigInt(seed)) & MASK128;
    this.nextUint64();
  }

  /** Copy the generator (including cached normals) for a reproducible fork. */
  clone(): Pcg64 {
    const copy = Object.create(Pcg64.prototype) as Pcg64;
    Object.assign(copy, this);
    return copy;
  }

  nextUint64(): bigint {
    const old = this.state;
    this.state = (old * PCG_MULTIPLIER + this.inc) & MASK128;
    const xorshifted = ((old >> 64n) ^ old) & MASK64;
    const rotation = Number((old >> 122n) & 63n);
    return rotr64(xorshifted, rotation);
  }

  /** Uniform double in [0, 1) with 53 bits of precision. */
  next(): number {
    return Number(this.nextUint64() >> 11n) / 9007199254740992;
  }

  /** Unbiased integer in [0, bound). */
  int(bound: number): number {
    if (!Number.isInteger(bound) || bound <= 0) throw new Error('PCG64 bound must be a positive integer');
    const limit = BigInt(bound);
    const threshold = (1n << 64n) - ((1n << 64n) % limit);
    for (;;) {
      const value = this.nextUint64();
      if (value < threshold) return Number(value % limit);
    }
  }

  intRange(min: number, max: number): number {
    if (max < min) throw new Error('PCG64 range is inverted');
    return min + this.int(max - min + 1);
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('PCG64 cannot pick from an empty list');
    return items[this.int(items.length)];
  }

  shuffle<T>(items: readonly T[]): T[] {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  /** Standard normal via Box-Muller, caching the second variate. */
  normal(): number {
    if (this.spare !== null) {
      const value = this.spare;
      this.spare = null;
      return value;
    }
    let u = 0;
    let v = 0;
    while (u <= Number.EPSILON) u = this.next();
    v = this.next();
    const radius = Math.sqrt(-2 * Math.log(u));
    this.spare = radius * Math.sin(2 * Math.PI * v);
    return radius * Math.cos(2 * Math.PI * v);
  }

  /** Derive an independent generator with the given stream id. */
  fork(stream: bigint | number): Pcg64 {
    return new Pcg64(this.nextUint64(), stream);
  }
}

/** Stable JSON with sorted object keys; undefined members are dropped as in JSON. */
export function canonicalJson(value: unknown): string {
  if (value === undefined || value === null) return 'null';
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item ?? null)).join(',')}]`;
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const parts: string[] = [];
    for (const key of Object.keys(record).sort()) {
      if (record[key] === undefined) continue;
      parts.push(`${JSON.stringify(key)}:${canonicalJson(record[key])}`);
    }
    return `{${parts.join(',')}}`;
  }
  if (typeof value === 'number' && !Number.isFinite(value)) return 'null';
  return JSON.stringify(value);
}

export const MAX_TURN_DELTA_BYTES = 2048;

export interface TurnDelta {
  turn: number;
  year: number;
  policy: string | null;
  trade: number;
  psi: number;
  prosperity: number;
  note?: string;
}

export interface TimelineNode {
  id: string;
  parent: string | null;
  depth: number;
  delta: TurnDelta | null;
  children: string[];
}

export interface TimelineBranch {
  head: string;
  label: string;
  depth: number;
  tip: string;
}

export interface TimelineDiff {
  a: string;
  b: string;
  commonAncestor: string | null;
  sharedDepth: number;
  diverged: boolean;
  aOnly: TurnDelta[];
  bOnly: TurnDelta[];
  metricDelta: { trade: number; psi: number; prosperity: number };
}

export interface TimelineSnapshot {
  rootId: string;
  nodes: TimelineNode[];
  labels: [string, string][];
}

/**
 * Append-only Merkle-DAG of turn deltas. Every node id is the SHA-256 of its
 * parent, depth and canonical delta, so equal histories always share ids and
 * any edit changes every descendant id.
 */
export class MerkleTimeline {
  readonly rootId: string;
  private readonly nodes = new Map<string, TimelineNode>();
  private readonly labels = new Map<string, string>();

  constructor(rootLabel = 'genesis') {
    const delta: TurnDelta = { turn: 0, year: 0, policy: null, trade: 0, psi: 0, prosperity: 0, note: 'genesis' };
    const id = sha256Hex(`root\n${canonicalJson(delta)}`);
    this.nodes.set(id, { id, parent: null, depth: 0, delta, children: [] });
    this.labels.set(id, rootLabel);
    this.rootId = id;
  }

  get size(): number {
    return this.nodes.size;
  }

  node(id: string): TimelineNode {
    const node = this.nodes.get(id);
    if (!node) throw new Error(`Unknown timeline node ${id}`);
    return node;
  }

  has(id: string): boolean {
    return this.nodes.has(id);
  }

  label(id: string): string | null {
    return this.labels.get(id) ?? null;
  }

  /** Append a turn delta under `parentId`, returning the (possibly existing) node. */
  append(parentId: string, delta: TurnDelta, label?: string): TimelineNode {
    const parent = this.node(parentId);
    const canonical = canonicalJson(delta);
    const bytes = TEXT.encode(canonical).length;
    if (bytes >= MAX_TURN_DELTA_BYTES) {
      throw new Error(`Turn delta is ${bytes} bytes; the Merkle budget is ${MAX_TURN_DELTA_BYTES}`);
    }
    if (delta.turn !== parent.depth + 1) {
      throw new Error(`Turn ${delta.turn} does not extend a depth-${parent.depth} node`);
    }
    const id = sha256Hex(`${parent.id}\n${parent.depth + 1}\n${canonical}`);
    const existing = this.nodes.get(id);
    if (existing) {
      if (label && !this.labels.has(id)) this.labels.set(id, label);
      return existing;
    }
    const node: TimelineNode = { id, parent: parent.id, depth: parent.depth + 1, delta, children: [] };
    this.nodes.set(id, node);
    parent.children.push(id);
    parent.children.sort();
    if (label) this.labels.set(id, label);
    return node;
  }

  /** Name a branch head; labels live outside the content address. */
  fork(nodeId: string, label: string): TimelineBranch {
    const node = this.node(nodeId);
    this.labels.set(nodeId, label);
    return { head: nodeId, label, depth: node.depth, tip: this.tipOf(nodeId) };
  }

  /** Follow the most recently appended child to the tip of a branch. */
  tipOf(nodeId: string): string {
    let current = this.node(nodeId);
    while (current.children.length > 0) {
      current = this.node(current.children[current.children.length - 1]);
    }
    return current.id;
  }

  pathTo(nodeId: string): TimelineNode[] {
    const path: TimelineNode[] = [];
    let current: TimelineNode | undefined = this.node(nodeId);
    while (current) {
      path.push(current);
      current = current.parent ? this.nodes.get(current.parent) : undefined;
    }
    return path.reverse();
  }

  replay(nodeId: string): TurnDelta[] {
    return this.pathTo(nodeId)
      .map((node) => node.delta)
      .filter((delta): delta is TurnDelta => delta !== null)
      .slice(1);
  }

  leaves(): string[] {
    return [...this.nodes.values()].filter((node) => node.children.length === 0).map((node) => node.id);
  }

  branches(): TimelineBranch[] {
    return this.leaves().map((tip) => ({
      head: tip,
      tip,
      depth: this.node(tip).depth,
      label: this.labels.get(tip) ?? `branch-${tip.slice(0, 8)}`,
    }));
  }

  compare(aId: string, bId: string): TimelineDiff {
    const aPath = this.pathTo(aId);
    const bPath = this.pathTo(bId);
    let shared = 0;
    while (shared < aPath.length && shared < bPath.length && aPath[shared].id === bPath[shared].id) shared++;
    const aOnly = aPath.slice(shared).flatMap((node) => (node.delta ? [node.delta] : []));
    const bOnly = bPath.slice(shared).flatMap((node) => (node.delta ? [node.delta] : []));
    const lastA = aPath[aPath.length - 1]?.delta;
    const lastB = bPath[bPath.length - 1]?.delta;
    const commonAncestor = shared > 0 ? aPath[shared - 1].id : null;
    return {
      a: aId,
      b: bId,
      commonAncestor,
      sharedDepth: shared,
      diverged: aId !== bId,
      aOnly,
      bOnly,
      metricDelta: {
        trade: (lastB?.trade ?? 0) - (lastA?.trade ?? 0),
        psi: (lastB?.psi ?? 0) - (lastA?.psi ?? 0),
        prosperity: (lastB?.prosperity ?? 0) - (lastA?.prosperity ?? 0),
      },
    };
  }

  toJSON(): TimelineSnapshot {
    return {
      rootId: this.rootId,
      nodes: [...this.nodes.values()].map((node) => ({ ...node, children: [...node.children], delta: node.delta ? { ...node.delta } : null })),
      labels: [...this.labels.entries()],
    };
  }

  static fromJSON(snapshot: TimelineSnapshot): MerkleTimeline {
    const timeline = new MerkleTimeline();
    if (snapshot.rootId !== timeline.rootId) throw new Error('Timeline root does not match its content address');
    for (const node of snapshot.nodes) {
      if (node.id === timeline.rootId) continue;
      const parent = timeline.nodes.get(node.parent ?? '');
      if (!parent || !node.delta) throw new Error(`Timeline node ${node.id} is orphaned`);
      const appended = timeline.append(node.parent as string, node.delta);
      if (appended.id !== node.id) throw new Error(`Timeline node ${node.id} failed its content check`);
    }
    for (const [id, label] of snapshot.labels) if (timeline.nodes.has(id)) timeline.labels.set(id, label);
    return timeline;
  }
}

export interface PathCommit {
  root: string;
  head: string;
  count: number;
  timeline: MerkleTimeline;
}

/** Commit a decision path as a Merkle-DAG so two branches can be diffed. */
export function commitPath(path: { decisionId: string; optionId: string }[], label = 'path'): PathCommit {
  const timeline = new MerkleTimeline(label);
  let head = timeline.rootId;
  path.forEach((choice, index) => {
    head = timeline.append(head, pathDelta(choice, index + 1)).id;
  });
  timeline.fork(head, label);
  return { root: timeline.rootId, head, count: path.length, timeline };
}

function pathDelta(choice: { decisionId: string; optionId: string }, turn: number): TurnDelta {
  return {
    turn,
    year: turn,
    policy: null,
    trade: 0,
    psi: 0,
    prosperity: 0,
    note: `${choice.decisionId}:${choice.optionId}`,
  };
}

export interface PathPairCommit {
  timeline: MerkleTimeline;
  a: string;
  b: string;
  diff: TimelineDiff;
}

/** Commit two decision paths into one DAG and diff their heads. */
export function commitPathPair(
  pathA: { decisionId: string; optionId: string }[],
  pathB: { decisionId: string; optionId: string }[],
  labels: [string, string] = ['A', 'B'],
): PathPairCommit {
  const timeline = new MerkleTimeline('split');
  let a = timeline.rootId;
  let b = timeline.rootId;
  const steps = Math.max(pathA.length, pathB.length);
  for (let index = 0; index < steps; index++) {
    if (pathA[index]) a = timeline.append(a, pathDelta(pathA[index], index + 1)).id;
    if (pathB[index]) b = timeline.append(b, pathDelta(pathB[index], index + 1)).id;
  }
  timeline.fork(a, labels[0]);
  timeline.fork(b, labels[1]);
  return { timeline, a, b, diff: timeline.compare(a, b) };
}

/** Deterministic action replay: the same seed always yields the same stream. */
export function replayChoiceStream(
  seed: bigint | string | number,
  rounds: number,
  choices: readonly string[],
): string[] {
  if (choices.length === 0) throw new Error('replayChoiceStream needs at least one choice');
  const rng = new Pcg64(seed);
  return Array.from({ length: Math.max(0, Math.floor(rounds)) }, () => rng.pick(choices));
}

/** Deterministic seed derived from a branch key, so UI forks are stable. */
export function seedFromKey(key: string): bigint {
  return bytesToBigInt(sha256(TEXT.encode(key)).slice(0, 16));
}
