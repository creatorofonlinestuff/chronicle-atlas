import { describe, expect, it } from 'vitest';
import {
  MAX_TURN_DELTA_BYTES,
  MerkleTimeline,
  Pcg64,
  canonicalJson,
  commitPath,
  commitPathPair,
  replayChoiceStream,
  seedFromKey,
  sha256Hex,
  type TurnDelta,
} from './merkleTimeline';

const turn = (index: number, overrides: Partial<TurnDelta> = {}): TurnDelta => ({
  turn: index,
  year: 1500 + index * 10,
  policy: index % 2 === 0 ? 'naval' : null,
  trade: 50 + index,
  psi: 0.3,
  prosperity: 55,
  ...overrides,
});

describe('PCG64', () => {
  it('replays the same stream for the same seed and stream id', () => {
    const a = new Pcg64('chronicle', 7);
    const b = new Pcg64('chronicle', 7);
    const left = Array.from({ length: 16 }, () => a.nextUint64());
    const right = Array.from({ length: 16 }, () => b.nextUint64());
    expect(left).toEqual(right);
  });

  it('separates streams and seeds', () => {
    const base = new Pcg64(42, 1).nextUint64();
    expect(new Pcg64(42, 2).nextUint64()).not.toBe(base);
    expect(new Pcg64(43, 1).nextUint64()).not.toBe(base);
  });

  it('matches a recorded reference vector', () => {
    const rng = new Pcg64(1234, 99);
    const first = rng.nextUint64();
    const second = rng.nextUint64();
    const third = rng.nextUint64();
    // Reference values produced by this implementation; a change here means
    // the generator drifted and every stored replay would break.
    expect(first).toBe(0x7c746efb17cb295en);
    expect(second).toBe(0x7ab68198ee90220an);
    expect(third).toBe(0x16ba27463d243377n);
  });

  it('draws unbiased bounded integers', () => {
    const rng = new Pcg64('bounded');
    const counts = new Map<number, number>();
    for (let i = 0; i < 7000; i++) {
      const value = rng.int(7);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(7);
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    expect(counts.size).toBe(7);
    for (const count of counts.values()) expect(count).toBeGreaterThan(700);
    expect(() => rng.int(0)).toThrow(/positive/);
  });

  it('shuffles deterministically and produces finite normals', () => {
    const a = new Pcg64('shuffle').shuffle([1, 2, 3, 4, 5, 6]);
    const b = new Pcg64('shuffle').shuffle([1, 2, 3, 4, 5, 6]);
    expect(a).toEqual(b);
    expect([...a].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    const rng = new Pcg64('normal');
    for (let i = 0; i < 100; i++) expect(Number.isFinite(rng.normal())).toBe(true);
  });

  it('forks into an independent reproducible stream', () => {
    const parent = new Pcg64('fork');
    const childA = parent.fork(3);
    const expected = childA.nextUint64();
    const parentAgain = new Pcg64('fork');
    expect(parentAgain.fork(3).nextUint64()).toBe(expected);
  });
});

describe('canonical JSON', () => {
  it('sorts keys, keeps arrays ordered and drops undefined members', () => {
    expect(canonicalJson({ b: 1, a: [2, undefined, { d: 4, c: 3 }], skip: undefined })).toBe(
      '{"a":[2,null,{"c":3,"d":4}],"b":1}',
    );
    expect(canonicalJson(undefined)).toBe('null');
  });
});

describe('Merkle timeline', () => {
  it('is content addressed: equal deltas share ids, labels do not hash', () => {
    const a = new MerkleTimeline();
    const b = new MerkleTimeline();
    const na = a.append(a.rootId, turn(1), 'first');
    const nb = b.append(b.rootId, turn(1), 'second');
    expect(na.id).toBe(nb.id);
    expect(a.label(na.id)).toBe('first');
    expect(b.label(nb.id)).toBe('second');
    expect(na.id).toHaveLength(64);
  });

  it('deduplicates an identical append and rejects a wrong turn number', () => {
    const timeline = new MerkleTimeline();
    const first = timeline.append(timeline.rootId, turn(1));
    const again = timeline.append(timeline.rootId, turn(1));
    expect(again.id).toBe(first.id);
    expect(timeline.size).toBe(2);
    expect(() => timeline.append(timeline.rootId, turn(2))).toThrow(/depth/);
  });

  it('enforces the sub-2 KB delta budget', () => {
    const timeline = new MerkleTimeline();
    const big = turn(1, { note: 'x'.repeat(MAX_TURN_DELTA_BYTES) });
    expect(() => timeline.append(timeline.rootId, big)).toThrow(/Merkle budget/);
  });

  it('branches from an old node and diffs the two histories', () => {
    const timeline = new MerkleTimeline();
    const one = timeline.append(timeline.rootId, turn(1));
    const two = timeline.append(one.id, turn(2, { policy: null }));
    const alt = timeline.append(one.id, turn(2, { policy: 'tariff', trade: 40 }), 'what-if');
    timeline.append(two.id, turn(3));
    timeline.append(alt.id, turn(3, { policy: 'granary', trade: 44 }));

    const diff = timeline.compare(two.id, alt.id);
    expect(diff.diverged).toBe(true);
    expect(diff.commonAncestor).toBe(one.id);
    expect(diff.sharedDepth).toBe(2);
    expect(diff.aOnly[0].policy).toBeNull();
    expect(diff.bOnly[0].policy).toBe('tariff');
    expect(diff.metricDelta.trade).toBe(-12);
    expect(timeline.replay(alt.id)).toHaveLength(2);
    expect(timeline.branches().length).toBe(2);
  });

  it('round-trips through JSON and rejects tampering', () => {
    const timeline = new MerkleTimeline();
    const one = timeline.append(timeline.rootId, turn(1));
    const two = timeline.append(one.id, turn(2));
    timeline.fork(one.id, 'fork');
    timeline.append(one.id, turn(2, { policy: 'alliance' }));

    const restored = MerkleTimeline.fromJSON(JSON.parse(JSON.stringify(timeline.toJSON())));
    expect(restored.size).toBe(timeline.size);
    expect(restored.replay(two.id)).toEqual(timeline.replay(two.id));

    const tampered = JSON.parse(JSON.stringify(timeline.toJSON()));
    const victim = tampered.nodes.find((node: { depth: number }) => node.depth === 1);
    victim.delta.trade = 999;
    expect(() => MerkleTimeline.fromJSON(tampered)).toThrow(/content check/);
  });

  it('commits decision paths deterministically', () => {
    const path = [
      { decisionId: 'd1', optionId: 'o1' },
      { decisionId: 'd2', optionId: 'o2' },
    ];
    const a = commitPath(path, 'A');
    const b = commitPath(path, 'B');
    expect(a.head).toBe(b.head);
    expect(a.count).toBe(2);
    const other = commitPath([path[0], { decisionId: 'd2', optionId: 'o3' }]);
    expect(other.head).not.toBe(a.head);
    expect(commitPath([]).head).toBe(commitPath([]).root);
  });

  it('diffs two committed paths on a shared DAG', () => {
    const shared = [
      { decisionId: 'd1', optionId: 'o1' },
      { decisionId: 'd2', optionId: 'o2' },
    ];
    const pair = commitPathPair(
      [...shared, { decisionId: 'd3', optionId: 'o3' }],
      [...shared, { decisionId: 'd3', optionId: 'o4' }],
    );
    expect(pair.diff.diverged).toBe(true);
    expect(pair.diff.sharedDepth).toBe(3);
    expect(pair.diff.commonAncestor).toBe(pair.timeline.pathTo(pair.a)[2].id);
    expect(pair.diff.aOnly).toHaveLength(1);
    expect(pair.diff.bOnly).toHaveLength(1);
    const same = commitPathPair(shared, shared);
    expect(same.diff.diverged).toBe(false);
    expect(same.a).toBe(same.b);
  });

  it('replays choice streams from a seed', () => {
    const choices = ['tariff', 'naval', 'granary'];
    expect(replayChoiceStream('seed', 12, choices)).toEqual(replayChoiceStream('seed', 12, choices));
    expect(replayChoiceStream('seed', 12, choices)).not.toEqual(replayChoiceStream('other', 12, choices));
    expect(() => replayChoiceStream('seed', 2, [])).toThrow(/at least one/);
  });

  it('hashes and derives stable seeds', () => {
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(seedFromKey('branch/a')).toBe(seedFromKey('branch/a'));
    expect(seedFromKey('branch/a')).not.toBe(seedFromKey('branch/b'));
  });
});
