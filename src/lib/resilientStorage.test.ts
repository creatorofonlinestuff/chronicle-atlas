import { describe, expect, it } from 'vitest';
import { ResilientStore, type StorageLike } from './resilientStorage';

class MemoryStorage implements StorageLike {
  data = new Map<string, string>();
  failWrites = false;
  failReads = false;

  getItem(key: string): string | null {
    if (this.failReads) throw new Error('read blocked');
    return this.data.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error('quota exceeded');
    this.data.set(key, value);
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }
}

const decodeString = (value: unknown): string | null => (typeof value === 'string' ? value : null);

describe('ResilientStore', () => {
  it('round-trips a versioned envelope', () => {
    const storage = new MemoryStorage();
    const store = new ResilientStore<string>('chronicle', decodeString, 1, storage);
    expect(store.save('branch-a')).toBe(true);
    expect(store.load()).toBe('branch-a');
    expect(JSON.parse(storage.data.get('chronicle')!)).toMatchObject({
      __chronicle: true,
      version: 1,
      data: 'branch-a',
    });
  });

  it('heals corrupt JSON by removing the bad key', () => {
    const storage = new MemoryStorage();
    storage.data.set('chronicle', '{not valid json');
    const store = new ResilientStore<string>('chronicle', decodeString, 1, storage);
    expect(store.load()).toBeNull();
    expect(store.lastHealed).toBe(true);
    expect(storage.data.has('chronicle')).toBe(false);
  });

  it('discards entries from an older schema version', () => {
    const storage = new MemoryStorage();
    const old = new ResilientStore<string>('chronicle', decodeString, 1, storage);
    old.save('old-branch');
    const upgraded = new ResilientStore<string>('chronicle', decodeString, 2, storage);
    expect(upgraded.load()).toBeNull();
    expect(upgraded.lastHealed).toBe(true);
  });

  it('heals entries whose payload no longer validates', () => {
    const storage = new MemoryStorage();
    const store = new ResilientStore<string>('chronicle', decodeString, 1, storage);
    storage.data.set('chronicle', JSON.stringify({ __chronicle: true, version: 1, savedAt: '', data: 42 }));
    expect(store.load()).toBeNull();
    expect(store.lastHealed).toBe(true);
  });

  it('keeps an in-memory copy when writes fail', () => {
    const storage = new MemoryStorage();
    storage.failWrites = true;
    const store = new ResilientStore<string>('chronicle', decodeString, 1, storage);
    expect(store.save('volatile-branch')).toBe(false);
    expect(store.load()).toBe('volatile-branch');
  });

  it('survives storage read exceptions', () => {
    const storage = new MemoryStorage();
    storage.failReads = true;
    const store = new ResilientStore<string>('chronicle', decodeString, 1, storage);
    expect(() => store.load()).not.toThrow();
    expect(store.load()).toBeNull();
    expect(store.lastHealed).toBe(true);
  });

  it('works without any storage backend', () => {
    const store = new ResilientStore<string>('chronicle', decodeString, 1, null);
    expect(store.persisted).toBe(false);
    expect(store.save('memory-only')).toBe(false);
    expect(store.load()).toBe('memory-only');
  });

  it('clears both memory and storage', () => {
    const storage = new MemoryStorage();
    const store = new ResilientStore<string>('chronicle', decodeString, 1, storage);
    store.save('branch');
    store.clear();
    expect(store.load()).toBeNull();
    expect(storage.data.has('chronicle')).toBe(false);
  });
});
