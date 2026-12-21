/**
 * Shareable scenario packs: a compact binary codec for custom force
 * allocations, supply depots and victory conditions.
 *
 * Layout (base64url text):
 *   magic "CA7" | version | scenario id | title | start year | seed
 *   victory kind/threshold/decades
 *   hub dictionary
 *   forces: Elias-Fano hub indices + varint attacker/defender
 *   depots: Elias-Fano hub indices + varint rations
 *   Merkle-DAG root (32 bytes)
 *
 * Elias-Fano stores a monotone integer sequence in near-optimal space:
 *   l = floor(log2(U/n)),  low bits = l per value,
 *   high bits = unary select positions, total n + (U >> l) bits.
 *
 * The Merkle-DAG commits to every field as a leaf and pairs leaves up a
 * binary tree, so any edited field changes the root and is rejected on decode.
 */

import { BitVector } from '../lib/graph/csrTheater';
import { canonicalJson, sha256Hex } from './merkleTimeline';

const TEXT = new TextEncoder();
const DECODER = new TextDecoder();

export const PACK_MAGIC = 'CA7';
export const PACK_VERSION = 1;
export const MAX_PACK_CHARS = 3072;

export const VICTORY_KINDS = ['attrition', 'territory', 'supply'] as const;
export type VictoryKind = (typeof VICTORY_KINDS)[number];

export interface ForceAllocation {
  hubId: string;
  attacker: number;
  defender: number;
}

export interface SupplyDepot {
  hubId: string;
  rations: number;
}

export interface VictoryCondition {
  kind: VictoryKind;
  /** Fraction of the starting force or network needed, 0-1. */
  threshold: number;
  decades: number;
}

export interface ScenarioPack {
  version: number;
  scenarioId: string;
  title: string;
  startYear: number;
  seed: number;
  forces: ForceAllocation[];
  depots: SupplyDepot[];
  victory: VictoryCondition;
}

// ---------------------------------------------------------------- bit I/O

function writeBits(words: Uint32Array, bitOffset: number, value: number, width: number): void {
  for (let i = 0; i < width; i++) {
    if ((value >>> i) & 1) {
      const position = bitOffset + i;
      words[position >>> 5] |= 1 << (position & 31);
    }
  }
}

function readBits(words: Uint32Array, bitOffset: number, width: number): number {
  let value = 0;
  for (let i = 0; i < width; i++) {
    const position = bitOffset + i;
    if ((words[position >>> 5] >>> (position & 31)) & 1) value |= 1 << i;
  }
  return value >>> 0;
}

// ------------------------------------------------------------ Elias-Fano

export interface EliasFanoEncoding {
  count: number;
  universe: number;
  lowBits: number;
  lowWords: Uint32Array;
  high: BitVector;
}

export function eliasFanoEncode(values: number[], universe?: number): EliasFanoEncoding {
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if (!Number.isInteger(value) || value < 0) throw new Error('Elias-Fano values must be non-negative integers');
    if (i > 0 && value < values[i - 1]) throw new Error('Elias-Fano values must be non-decreasing');
  }
  if (values.length === 0) {
    return {
      count: 0,
      universe: Math.max(0, universe ?? 0),
      lowBits: 0,
      lowWords: new Uint32Array(0),
      high: BitVector.empty(0),
    };
  }
  const n = values.length;
  const max = values[n - 1];
  const U = Math.max(0, universe ?? max + 1);
  if (max >= U) throw new Error('Elias-Fano universe must exceed every value');
  const lowBits = Math.min(31, Math.max(0, Math.floor(Math.log2(U / n))));
  const width = 2 ** lowBits;
  const highSize = n + Math.floor(U / width);
  const lowWords = new Uint32Array(Math.max(1, Math.ceil((n * lowBits) / 32)));
  const highPositions: number[] = [];
  values.forEach((value, index) => {
    const high = Math.floor(value / width);
    const low = value - high * width;
    highPositions.push(high + index);
    writeBits(lowWords, index * lowBits, low, lowBits);
  });
  return {
    count: n,
    universe: U,
    lowBits,
    lowWords,
    high: BitVector.fromPositions(highSize, highPositions),
  };
}

export function eliasFanoDecode(encoding: EliasFanoEncoding): number[] {
  const values: number[] = [];
  const width = 2 ** encoding.lowBits;
  for (let i = 0; i < encoding.count; i++) {
    const high = encoding.high.select1(i) - i;
    if (high < 0) throw new Error('Elias-Fano high bits are corrupt');
    values.push(high * width + readBits(encoding.lowWords, i * encoding.lowBits, encoding.lowBits));
  }
  return values;
}

/** Bits actually stored by the succinct encoding. */
export function eliasFanoBits(encoding: EliasFanoEncoding): number {
  return encoding.count * encoding.lowBits + encoding.high.size;
}

/** Bits needed by a plain 32-bit-per-value array. */
export function eliasFanoPlainBits(values: number[]): number {
  return values.length * 32;
}

// --------------------------------------------------------------- byte I/O

class ByteWriter {
  private readonly bytes: number[] = [];

  writeByte(value: number): void {
    this.bytes.push(value & 0xff);
  }

  writeVarint(value: number): void {
    if (!Number.isInteger(value) || value < 0) throw new Error('varint must be a non-negative integer');
    let rest = value;
    while (rest >= 0x80) {
      this.bytes.push((rest & 0x7f) | 0x80);
      rest = Math.floor(rest / 128);
    }
    this.bytes.push(rest);
  }

  writeZigZag(value: number): void {
    if (!Number.isInteger(value)) throw new Error('zigzag needs an integer');
    this.writeVarint(value < 0 ? -value * 2 - 1 : value * 2);
  }

  writeBytes(values: Uint8Array): void {
    for (const value of values) this.bytes.push(value);
  }

  writeString(text: string, max = 160): void {
    const encoded = TEXT.encode(text);
    if (encoded.length > max) throw new Error(`string exceeds ${max} bytes`);
    this.writeVarint(encoded.length);
    this.writeBytes(encoded);
  }

  finish(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

class ByteReader {
  private offset = 0;

  constructor(private readonly bytes: Uint8Array) {}

  get remaining(): number {
    return this.bytes.length - this.offset;
  }

  readByte(): number {
    if (this.offset >= this.bytes.length) throw new Error('scenario pack is truncated');
    return this.bytes[this.offset++];
  }

  readVarint(): number {
    let value = 0;
    let multiplier = 1;
    for (let i = 0; i < 8; i++) {
      const byte = this.readByte();
      value += (byte & 0x7f) * multiplier;
      if ((byte & 0x80) === 0) return value;
      multiplier *= 128;
    }
    throw new Error('varint is too long');
  }

  readZigZag(): number {
    const value = this.readVarint();
    return value % 2 === 0 ? value / 2 : -(value + 1) / 2;
  }

  readBytes(length: number): Uint8Array {
    if (length < 0 || this.offset + length > this.bytes.length) throw new Error('scenario pack is truncated');
    const slice = this.bytes.slice(this.offset, this.offset + length);
    this.offset += length;
    return slice;
  }

  readString(max = 160): string {
    const length = this.readVarint();
    if (length > max) throw new Error('string exceeds its budget');
    return DECODER.decode(this.readBytes(length));
  }
}

function writeEliasFano(writer: ByteWriter, encoding: EliasFanoEncoding): void {
  writer.writeVarint(encoding.count);
  writer.writeVarint(encoding.universe);
  writer.writeVarint(encoding.lowBits);
  writer.writeVarint(encoding.lowWords.length);
  for (const word of encoding.lowWords) writer.writeVarint(word);
  writer.writeVarint(encoding.high.size);
  writer.writeVarint(encoding.high.words.length);
  for (const word of encoding.high.words) writer.writeVarint(word);
}

function readEliasFano(reader: ByteReader): EliasFanoEncoding {
  const count = reader.readVarint();
  const universe = reader.readVarint();
  const lowBits = reader.readVarint();
  if (lowBits > 31) throw new Error('Elias-Fano low-bit width is invalid');
  const lowLength = reader.readVarint();
  if (lowLength > 1_000_000) throw new Error('Elias-Fano low words are too long');
  const lowWords = new Uint32Array(lowLength);
  for (let i = 0; i < lowLength; i++) lowWords[i] = reader.readVarint();
  const highSize = reader.readVarint();
  const highLength = reader.readVarint();
  if (highLength > 1_000_000) throw new Error('Elias-Fano high words are too long');
  const highWords = new Uint32Array(highLength);
  for (let i = 0; i < highLength; i++) highWords[i] = reader.readVarint();
  const high = BitVector.fromPackedWords(highSize, highWords);
  return { count, universe, lowBits, lowWords, high };
}

// ------------------------------------------------------------ Merkle-DAG

export interface MerkleDagLeaf {
  key: string;
  hash: string;
}

export interface MerkleDagCommit {
  root: string;
  leaves: MerkleDagLeaf[];
  layers: number;
}

/** Binary Merkle-DAG over canonically sorted field leaves. */
export function merkleDagCommit(fields: Record<string, unknown>): MerkleDagCommit {
  const leaves = Object.keys(fields)
    .sort()
    .map((key) => ({ key, hash: sha256Hex(canonicalJson({ key, value: fields[key] })) }));
  if (leaves.length === 0) return { root: sha256Hex('empty'), leaves, layers: 0 };
  let layer = leaves.map((leaf) => leaf.hash);
  let layers = 1;
  while (layer.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < layer.length; i += 2) {
      const left = layer[i];
      const right = layer[i + 1] ?? layer[i];
      next.push(sha256Hex(`${left}\n${right}`));
    }
    layer = next;
    layers++;
  }
  return { root: layer[0], leaves, layers };
}

export function verifyMerkleDag(commit: MerkleDagCommit, fields: Record<string, unknown>): boolean {
  const fresh = merkleDagCommit(fields);
  if (fresh.root !== commit.root || fresh.leaves.length !== commit.leaves.length) return false;
  return fresh.leaves.every((leaf, index) => leaf.key === commit.leaves[index].key && leaf.hash === commit.leaves[index].hash);
}

// ----------------------------------------------------------- base64url

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function toBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    out += ALPHABET[b0 >> 2];
    out += ALPHABET[((b0 & 3) << 4) | ((b1 ?? 0) >> 4)];
    if (b1 !== undefined) out += ALPHABET[((b1 & 15) << 2) | ((b2 ?? 0) >> 6)];
    if (b2 !== undefined) out += ALPHABET[b2 & 63];
  }
  return out;
}

export function fromBase64Url(text: string): Uint8Array {
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of text.trim()) {
    const value = ALPHABET.indexOf(char);
    if (value < 0) throw new Error(`invalid base64url character ${char}`);
    buffer = ((buffer << 6) | value) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  return Uint8Array.from(bytes);
}

function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0 || /[^0-9a-f]/.test(hex)) throw new Error('invalid hex');
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

function bytesToHexLocal(bytes: Uint8Array): string {
  let out = '';
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
  return out;
}

// ------------------------------------------------------------ pack codec

function packFields(pack: ScenarioPack): Record<string, unknown> {
  return {
    scenarioId: pack.scenarioId,
    title: pack.title,
    startYear: pack.startYear,
    seed: pack.seed,
    forces: pack.forces,
    depots: pack.depots,
    victory: pack.victory,
  };
}

/** Canonical form: sorted unique hubs, integer values and a 2-decimal threshold. */
export function normaliseScenarioPack(pack: ScenarioPack): ScenarioPack {
  const forces = pack.forces
    .map((force) => ({
      hubId: force.hubId,
      attacker: Math.max(0, Math.round(force.attacker)),
      defender: Math.max(0, Math.round(force.defender)),
    }))
    .sort((a, b) => a.hubId.localeCompare(b.hubId));
  const depots = pack.depots
    .map((depot) => ({ hubId: depot.hubId, rations: Math.max(0, Math.round(depot.rations)) }))
    .sort((a, b) => a.hubId.localeCompare(b.hubId));
  for (let i = 1; i < forces.length; i++) if (forces[i].hubId === forces[i - 1].hubId) throw new Error('duplicate force hub');
  for (let i = 1; i < depots.length; i++) if (depots[i].hubId === depots[i - 1].hubId) throw new Error('duplicate depot hub');
  return {
    version: PACK_VERSION,
    scenarioId: pack.scenarioId,
    title: pack.title,
    startYear: Math.round(pack.startYear),
    seed: pack.seed >>> 0,
    forces,
    depots,
    victory: {
      kind: pack.victory.kind,
      threshold: Math.round(pack.victory.threshold * 100) / 100,
      decades: Math.max(1, Math.round(pack.victory.decades)),
    },
  };
}

export function scenarioPackMerkleRoot(pack: ScenarioPack): string {
  return merkleDagCommit(packFields(normaliseScenarioPack(pack))).root;
}

export function encodeScenarioPack(pack: ScenarioPack): string {
  const canonical = normaliseScenarioPack(pack);
  if (!Number.isInteger(canonical.seed) || canonical.seed < 0) throw new Error('scenario seed must be a non-negative integer');
  if (!VICTORY_KINDS.includes(canonical.victory.kind)) throw new Error('unknown victory kind');
  const hubIds = [
    ...new Set([...canonical.forces.map((force) => force.hubId), ...canonical.depots.map((depot) => depot.hubId)]),
  ].sort();
  if (hubIds.length > 200) throw new Error('scenario pack has too many hubs');
  const hubIndex = new Map(hubIds.map((id, index) => [id, index]));
  const forces = canonical.forces;
  const depots = canonical.depots;

  const writer = new ByteWriter();
  writer.writeBytes(TEXT.encode(PACK_MAGIC));
  writer.writeByte(PACK_VERSION);
  writer.writeString(canonical.scenarioId, 100);
  writer.writeString(canonical.title, 120);
  writer.writeZigZag(canonical.startYear);
  writer.writeVarint(canonical.seed >>> 0);
  writer.writeByte(VICTORY_KINDS.indexOf(canonical.victory.kind));
  writer.writeVarint(Math.max(0, Math.round(canonical.victory.threshold * 100)));
  writer.writeVarint(Math.max(1, Math.round(canonical.victory.decades)));
  writer.writeVarint(hubIds.length);
  for (const id of hubIds) writer.writeString(id, 80);

  writer.writeVarint(forces.length);
  writeEliasFano(writer, eliasFanoEncode(forces.map((force) => hubIndex.get(force.hubId) as number), hubIds.length));
  for (const force of forces) {
    writer.writeVarint(force.attacker);
    writer.writeVarint(force.defender);
  }
  writer.writeVarint(depots.length);
  writeEliasFano(writer, eliasFanoEncode(depots.map((depot) => hubIndex.get(depot.hubId) as number), hubIds.length));
  for (const depot of depots) writer.writeVarint(depot.rations);

  writer.writeBytes(hexToBytes(scenarioPackMerkleRoot(canonical)));
  const encoded = toBase64Url(writer.finish());
  if (encoded.length >= MAX_PACK_CHARS) {
    throw new Error(`scenario pack is ${encoded.length} characters; the budget is ${MAX_PACK_CHARS}`);
  }
  return encoded;
}

function uniqueIndices(values: number[], limit: number): number[] {
  for (let i = 0; i < values.length; i++) {
    if (values[i] >= limit) throw new Error('scenario pack references an unknown hub');
    if (i > 0 && values[i] <= values[i - 1]) throw new Error('scenario pack hub indices must be strictly increasing');
  }
  return values;
}

export function decodeScenarioPack(encoded: string): ScenarioPack {
  const reader = new ByteReader(fromBase64Url(encoded));
  const magic = DECODER.decode(reader.readBytes(PACK_MAGIC.length));
  if (magic !== PACK_MAGIC) throw new Error('not a Chronicle scenario pack');
  const version = reader.readByte();
  if (version !== PACK_VERSION) throw new Error(`unsupported scenario pack version ${version}`);
  const scenarioId = reader.readString(100);
  const title = reader.readString(120);
  const startYear = reader.readZigZag();
  const seed = reader.readVarint() >>> 0;
  const victoryCode = reader.readByte();
  if (victoryCode >= VICTORY_KINDS.length) throw new Error('unknown victory kind');
  const threshold = reader.readVarint() / 100;
  const decades = reader.readVarint();
  const hubCount = reader.readVarint();
  if (hubCount > 200) throw new Error('scenario pack has too many hubs');
  const hubIds: string[] = [];
  for (let i = 0; i < hubCount; i++) hubIds.push(reader.readString(80));

  const forceCount = reader.readVarint();
  if (forceCount > hubCount) throw new Error('scenario pack has more forces than hubs');
  const forceIndices = uniqueIndices(eliasFanoDecode(readEliasFano(reader)), hubCount);
  if (forceIndices.length !== forceCount) throw new Error('force index count does not match');
  const forces: ForceAllocation[] = forceIndices.map((index) => ({
    hubId: hubIds[index],
    attacker: reader.readVarint(),
    defender: reader.readVarint(),
  }));

  const depotCount = reader.readVarint();
  if (depotCount > hubCount) throw new Error('scenario pack has more depots than hubs');
  const depotIndices = uniqueIndices(eliasFanoDecode(readEliasFano(reader)), hubCount);
  if (depotIndices.length !== depotCount) throw new Error('depot index count does not match');
  const depots: SupplyDepot[] = depotIndices.map((index) => ({
    hubId: hubIds[index],
    rations: reader.readVarint(),
  }));

  const storedRoot = bytesToHexLocal(reader.readBytes(32));
  const pack: ScenarioPack = {
    version,
    scenarioId,
    title,
    startYear,
    seed,
    forces,
    depots,
    victory: { kind: VICTORY_KINDS[victoryCode], threshold, decades },
  };
  if (scenarioPackMerkleRoot(pack) !== storedRoot) throw new Error('scenario pack failed its Merkle commitment');
  return pack;
}

/** Seed a pack from a scenario's hubs. */
export function scenarioPackFromScenario(
  scenario: { id: string; title: string; startYear: number; hubs: { id: string; basePop: number; baseWealth: number; kind?: string }[] },
  seed = 1,
): ScenarioPack {
  return {
    version: PACK_VERSION,
    scenarioId: scenario.id,
    title: scenario.title,
    startYear: scenario.startYear,
    seed,
    forces: scenario.hubs.map((hub) => ({
      hubId: hub.id,
      attacker: Math.max(1, Math.round(hub.basePop * 0.4)),
      defender: Math.max(1, Math.round(hub.baseWealth * 1.5)),
    })),
    depots: scenario.hubs
      .filter((hub) => hub.kind === 'capital' || hub.kind === 'port')
      .map((hub) => ({ hubId: hub.id, rations: Math.max(5, Math.round(hub.baseWealth * 2)) })),
    victory: { kind: 'attrition', threshold: 0.4, decades: 6 },
  };
}

export function scenarioPackSummary(pack: ScenarioPack): string {
  const attackers = pack.forces.reduce((sum, force) => sum + force.attacker, 0);
  const defenders = pack.forces.reduce((sum, force) => sum + force.defender, 0);
  const rations = pack.depots.reduce((sum, depot) => sum + depot.rations, 0);
  return `${pack.forces.length} forces · ${attackers} atk / ${defenders} def · ${pack.depots.length} depots (${rations} rations) · ${pack.victory.kind} ≥ ${Math.round(
    pack.victory.threshold * 100,
  )}% in ${pack.victory.decades} decades`;
}

export const CODEC_EQUATIONS = {
  eliasFano: 'l = ⌊log₂(U/n)⌋, high = select₁(i) - i, value = high·2ˡ + low',
  merkle: 'root = H(H(leaf₀ ‖ leaf₁) ‖ H(leaf₂ ‖ leaf₃))…',
  leaf: 'leafₖ = SHA-256(canonicalJSON({key, value}))',
} as const;
