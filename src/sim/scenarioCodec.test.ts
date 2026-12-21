import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { Pcg64 } from './merkleTimeline';
import {
  PACK_VERSION,
  eliasFanoBits,
  eliasFanoDecode,
  eliasFanoEncode,
  eliasFanoPlainBits,
  encodeScenarioPack,
  decodeScenarioPack,
  fromBase64Url,
  merkleDagCommit,
  normaliseScenarioPack,
  scenarioPackFromScenario,
  scenarioPackMerkleRoot,
  scenarioPackSummary,
  toBase64Url,
  verifyMerkleDag,
  type ScenarioPack,
} from './scenarioCodec';

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe('Elias-Fano', () => {
  const roundTrip = (values: number[], universe?: number) => {
    const decoded = eliasFanoDecode(eliasFanoEncode(values, universe));
    expect(decoded).toEqual(values);
  };

  it('round-trips edge cases', () => {
    roundTrip([]);
    roundTrip([0]);
    roundTrip([0, 0, 0, 0]);
    roundTrip([7, 7, 7]);
    roundTrip(Array.from({ length: 1000 }, (_, i) => i));
    roundTrip([5, 100, 1000, 100000]);
    roundTrip([0, 3, 4, 9, 10, 11, 40]);
  });

  it('round-trips random monotone sequences', () => {
    const rng = new Pcg64('elias-fano');
    for (let trial = 0; trial < 20; trial++) {
      const values: number[] = [];
      let cursor = 0;
      const length = 1 + rng.int(40);
      for (let i = 0; i < length; i++) {
        cursor += rng.int(50);
        values.push(cursor);
      }
      roundTrip(values);
    }
  });

  it('beats a plain 32-bit array on dense sequences', () => {
    const values = Array.from({ length: 1000 }, (_, i) => i);
    const encoding = eliasFanoEncode(values);
    expect(eliasFanoBits(encoding)).toBeLessThan(eliasFanoPlainBits(values) / 4);
    expect(encoding.count).toBe(1000);
    expect(encoding.lowBits).toBe(0);
  });

  it('rejects invalid sequences', () => {
    expect(() => eliasFanoEncode([2, 1])).toThrow(/non-decreasing/);
    expect(() => eliasFanoEncode([-1])).toThrow(/non-negative/);
    expect(() => eliasFanoEncode([1.5])).toThrow(/non-negative integers/);
    expect(() => eliasFanoEncode([5], 5)).toThrow(/universe/);
  });
});

describe('Merkle-DAG commitment', () => {
  it('is deterministic and independent of field order', () => {
    const a = merkleDagCommit({ x: 1, y: [2, 3], z: 'text' });
    const b = merkleDagCommit({ z: 'text', y: [2, 3], x: 1 });
    expect(a.root).toBe(b.root);
    expect(a.root).toHaveLength(64);
    expect(a.layers).toBeGreaterThan(1);
    expect(a.leaves.map((leaf) => leaf.key)).toEqual(['x', 'y', 'z']);
  });

  it('changes when any field changes and verifies the original', () => {
    const fields = { x: 1, y: [2, 3] };
    const commit = merkleDagCommit(fields);
    expect(verifyMerkleDag(commit, fields)).toBe(true);
    expect(verifyMerkleDag(commit, { x: 1, y: [2, 4] })).toBe(false);
    expect(verifyMerkleDag(commit, { x: 2, y: [2, 3] })).toBe(false);
    expect(verifyMerkleDag(commit, { x: 1 })).toBe(false);
    expect(merkleDagCommit({}).root).toBe(merkleDagCommit({}).root);
  });
});

describe('scenario pack codec', () => {
  const pack = scenarioPackFromScenario(SCENARIOS[0], 42);

  it('round-trips a scenario pack under the 3 KB budget', () => {
    const encoded = encodeScenarioPack(pack);
    expect(encoded.length).toBeLessThan(3072);
    const decoded = decodeScenarioPack(encoded);
    expect(decoded).toEqual(normaliseScenarioPack(pack));
    expect(decoded.version).toBe(PACK_VERSION);
    expect(decoded.victory).toEqual(pack.victory);
  });

  it('is deterministic and commits the same Merkle root', () => {
    const a = encodeScenarioPack(pack);
    const b = encodeScenarioPack(clone(pack));
    expect(a).toBe(b);
    const decoded = decodeScenarioPack(a);
    expect(scenarioPackMerkleRoot(decoded)).toBe(scenarioPackMerkleRoot(pack));
    const reseeded = encodeScenarioPack({ ...pack, seed: 43 });
    expect(reseeded).not.toBe(a);
    expect(scenarioPackMerkleRoot({ ...pack, seed: 43 })).not.toBe(scenarioPackMerkleRoot(pack));
  });

  it('canonicalises ordering and rounding', () => {
    const shuffled = clone(pack);
    shuffled.forces.reverse();
    shuffled.depots.reverse();
    shuffled.victory.threshold = 0.444;
    shuffled.startYear = 1540.4;
    const decoded = decodeScenarioPack(encodeScenarioPack(shuffled));
    expect(decoded.forces).toEqual(normaliseScenarioPack(pack).forces);
    expect(decoded.victory.threshold).toBe(0.44);
    expect(decoded.startYear).toBe(1540);
  });

  it('rejects tampered, truncated and mislabelled packs', () => {
    const encoded = encodeScenarioPack(pack);
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const index = Math.floor(encoded.length / 2);
    const replacement = alphabet[(alphabet.indexOf(encoded[index]) + 7) % alphabet.length];
    const tampered = encoded.slice(0, index) + replacement + encoded.slice(index + 1);
    expect(() => decodeScenarioPack(tampered)).toThrow();
    expect(() => decodeScenarioPack(encoded.slice(0, 20))).toThrow(/truncated/);
    expect(() => decodeScenarioPack('!!!!')).toThrow(/base64url/);

    const bytes = fromBase64Url(encoded);
    bytes[3] = 9;
    expect(() => decodeScenarioPack(toBase64Url(bytes))).toThrow(/version/);
    const magic = fromBase64Url(encoded);
    magic[0] = 0x58;
    expect(() => decodeScenarioPack(toBase64Url(magic))).toThrow(/Chronicle/);
  });

  it('rejects duplicate hubs, unknown victory kinds and oversized packs', () => {
    expect(() =>
      encodeScenarioPack({ ...pack, forces: [pack.forces[0], pack.forces[0]] }),
    ).toThrow(/duplicate/);
    expect(() =>
      encodeScenarioPack({ ...pack, victory: { ...pack.victory, kind: 'nonsense' as never } }),
    ).toThrow(/victory kind/);
    const huge: ScenarioPack = {
      ...pack,
      forces: Array.from({ length: 120 }, (_, i) => ({ hubId: `hub-${String(i).padStart(3, '0')}-${'x'.repeat(60)}`, attacker: 10, defender: 20 })),
      depots: Array.from({ length: 60 }, (_, i) => ({ hubId: `depot-${String(i).padStart(3, '0')}-${'y'.repeat(50)}`, rations: 100 })),
    };
    expect(() => encodeScenarioPack(huge)).toThrow(/budget/);
  });

  it('summarises the pack for the builder UI', () => {
    const summary = scenarioPackSummary(pack);
    expect(summary).toContain('forces');
    expect(summary).toContain('depots');
    expect(summary).toContain('attrition');
  });

  it('round-trips base64url bytes', () => {
    const bytes = Uint8Array.from([0, 1, 2, 253, 254, 255]);
    expect(fromBase64Url(toBase64Url(bytes))).toEqual(bytes);
    expect(toBase64Url(new Uint8Array(0))).toBe('');
  });
});
