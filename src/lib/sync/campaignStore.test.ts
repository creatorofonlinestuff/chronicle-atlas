import { describe, expect, it } from 'vitest';
import type { StorageLike } from '../resilientStorage';
import {
  CampaignStore,
  LocalStorageBackend,
  MemoryBackend,
  applyDelta,
  createCampaign,
  decodeCampaign,
  deltaSince,
  encodeCampaign,
  fallbackBackend,
  mergeDocs,
  openCampaignBackend,
  readField,
  removeField,
  setField,
  type CampaignDoc,
  type CampaignRegister,
} from './campaignStore';

class FakeStorage implements StorageLike {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

const canon = (doc: CampaignDoc): string =>
  JSON.stringify({
    clock: doc.clock,
    fields: Object.fromEntries(Object.entries(doc.fields).sort(([a], [b]) => a.localeCompare(b))),
  });

const register = (value: unknown, ts: number, actor: string): CampaignRegister => ({ value, ts, actor });

describe('delta CRDT', () => {
  it('writes immutable LWW registers and tombstones', () => {
    const base = createCampaign('alice');
    const once = setField(base, 'strategy', { turn: 1 });
    expect(base.fields.strategy).toBeUndefined();
    expect(once.clock).toBe(1);
    expect(readField<{ turn: number }>(once, 'strategy')).toEqual({ turn: 1 });
    const twice = setField(once, 'strategy', { turn: 2 });
    expect(twice.clock).toBe(2);
    expect(readField(twice, 'strategy')).toEqual({ turn: 2 });
    const removed = removeField(twice, 'strategy');
    expect(readField(removed, 'strategy')).toBeNull();
    expect(removed.fields.strategy.value).toBeNull();
    expect(() => setField(base, '', 1)).toThrow(/1-120/);
  });

  it('merges commutatively, associatively and idempotently', () => {
    const a = setField(setField(createCampaign('alice'), 'x', 1), 'shared', 'a');
    const b = setField(setField(createCampaign('bob'), 'y', 2), 'shared', 'b');
    const c = setField(removeField(createCampaign('carol'), 'x'), 'z', 3);
    expect(canon(mergeDocs(a, b))).toBe(canon(mergeDocs(b, a)));
    expect(canon(mergeDocs(mergeDocs(a, b), c))).toBe(canon(mergeDocs(a, mergeDocs(b, c))));
    expect(canon(mergeDocs(a, a))).toBe(canon(a));
    // 'bob' > 'alice' at equal timestamps.
    expect(readField(mergeDocs(a, b), 'shared')).toBe('b');
  });

  it('respects the (timestamp, actor) total order', () => {
    const older = createCampaign('zed');
    older.fields.k = register('old', 4, 'zed');
    const newer = createCampaign('amy');
    newer.fields.k = register('new', 5, 'amy');
    expect(readField(mergeDocs(older, newer), 'k')).toBe('new');
    const tieA = createCampaign('a');
    tieA.fields.k = register('a', 7, 'a');
    const tieB = createCampaign('b');
    tieB.fields.k = register('b', 7, 'b');
    expect(readField(mergeDocs(tieA, tieB), 'k')).toBe('b');
    expect(readField(mergeDocs(tieB, tieA), 'k')).toBe('b');
  });

  it('propagates deltas to converge offline replicas', () => {
    const base = setField(createCampaign('alice'), 'seed', 1);
    const clock = base.clock;
    const alice = setField(base, 'x', 'from-alice');
    const bob = setField({ ...base, actor: 'bob' }, 'y', 'from-bob');
    const aliceDelta = deltaSince(alice, clock);
    const bobDelta = deltaSince(bob, clock);
    expect(Object.keys(aliceDelta)).toEqual(['x']);
    expect(Object.keys(bobDelta)).toEqual(['y']);
    const aliceMerged = applyDelta(alice, bobDelta);
    const bobMerged = applyDelta(bob, aliceDelta);
    expect(canon(aliceMerged)).toBe(canon(bobMerged));
    expect(readField(aliceMerged, 'x')).toBe('from-alice');
    expect(readField(aliceMerged, 'y')).toBe('from-bob');
  });

  it('resolves concurrent writes to the same field identically', () => {
    const base = createCampaign('base');
    const alice = setField(base, 'k', 'alice');
    const bob = setField({ ...base, actor: 'bob' }, 'k', 'bob');
    expect(readField(mergeDocs(alice, bob), 'k')).toBe('bob');
    expect(readField(mergeDocs(bob, alice), 'k')).toBe('bob');
  });
});

describe('campaign persistence', () => {
  it('round-trips through a memory backend across store instances', async () => {
    const backend = new MemoryBackend();
    const first = new CampaignStore(backend, 'campaign:test', 'alice');
    await first.mutate((doc) => setField(doc, 'branch', { head: 'abc' }));

    const second = new CampaignStore(backend, 'campaign:test', 'bob');
    const restored = second.restoreSync();
    expect(restored).not.toBeNull();
    expect(readField(second.snapshot(), 'branch')).toEqual({ head: 'abc' });
    await second.load();
    await second.mutate((doc) => setField(doc, 'branch', { head: 'def' }));
    expect(readField(first.snapshot(), 'branch')).toEqual({ head: 'abc' });
    await first.load();
    expect(readField(first.snapshot(), 'branch')).toEqual({ head: 'def' });
  });

  it('survives a reload through local storage', async () => {
    const storage = new FakeStorage();
    const backend = new LocalStorageBackend(storage);
    const before = new CampaignStore(backend, 'strategy:grand-trunk', 'studio');
    await before.mutate((doc) => setField(doc, 'state', { turn: 4, psi: 0.4 }));

    // A fresh process over the same storage.
    const after = new CampaignStore(new LocalStorageBackend(storage), 'strategy:grand-trunk', 'studio');
    expect(after.restoreSync()).not.toBeNull();
    expect(readField(after.snapshot(), 'state')).toEqual({ turn: 4, psi: 0.4 });
  });

  it('discards corrupt or stale envelopes and heals the key', async () => {
    const backend = new MemoryBackend();
    await backend.set('bad', '{not json');
    const store = new CampaignStore(backend, 'bad', 'alice');
    expect(await store.load()).toBeNull();
    expect(await backend.get('bad')).toBeNull();

    const good = encodeCampaign(setField(createCampaign('alice'), 'k', 1));
    const stale = good.replace('"version":1', '"version":0');
    await backend.set('stale', stale);
    expect(await new CampaignStore(backend, 'stale', 'alice').load()).toBeNull();
    expect(await backend.get('stale')).toBeNull();
  });

  it('validates every field of a stored envelope', () => {
    const doc = setField(createCampaign('alice'), 'k', 1);
    expect(decodeCampaign(encodeCampaign(doc))?.fields.k.value).toBe(1);
    expect(decodeCampaign(null)).toBeNull();
    expect(decodeCampaign('42')).toBeNull();

    const negative = JSON.parse(encodeCampaign(doc));
    negative.doc.fields.k.ts = -1;
    expect(decodeCampaign(JSON.stringify(negative))).toBeNull();

    const hugeActor = JSON.parse(encodeCampaign(doc));
    hugeActor.doc.fields.k.actor = 'x'.repeat(500);
    expect(decodeCampaign(JSON.stringify(hugeActor))).toBeNull();

    const badClock = JSON.parse(encodeCampaign(doc));
    badClock.doc.clock = 1.5;
    expect(decodeCampaign(JSON.stringify(badClock))).toBeNull();
  });

  it('selects a synchronous fallback in jsdom', async () => {
    const backend = await openCampaignBackend();
    expect(backend.kind).not.toBe('indexeddb');
    expect(typeof backend.getSync).toBe('function');
    expect(fallbackBackend().getSync).toBeDefined();
  });

  it('serialises concurrent mutations', async () => {
    const backend = new MemoryBackend();
    const store = new CampaignStore(backend, 'queue', 'alice');
    await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        store.mutate((doc) => setField(doc, 'counter', index)),
      ),
    );
    expect(readField(store.snapshot(), 'counter')).toBe(19);
    const persisted = decodeCampaign(await backend.get('queue'));
    expect(readField(persisted as CampaignDoc, 'counter')).toBe(19);
  });
});
