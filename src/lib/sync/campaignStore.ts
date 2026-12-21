/**
 * Offline campaign persistence: a delta-state CRDT on top of IndexedDB,
 * with localStorage and in-memory fallbacks.
 *
 * The document is a map of last-writer-wins registers ordered by the
 * lexicographic pair (timestamp, actor). Merge is commutative, associative
 * and idempotent, so replicas that were edited offline converge regardless of
 * the order in which deltas arrive. Persisted envelopes are versioned and
 * validated field by field before use - stored data is never trusted.
 */

import type { StorageLike } from '../resilientStorage';

export interface CampaignRegister<T = unknown> {
  value: T;
  ts: number;
  actor: string;
}

export interface CampaignDoc {
  actor: string;
  clock: number;
  fields: Record<string, CampaignRegister>;
}

export type CampaignDelta = Record<string, CampaignRegister>;

const isObj = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isNum = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isStr = (value: unknown): value is string => typeof value === 'string';

const MAX_FIELDS = 4000;
const MAX_KEY_LENGTH = 120;
const MAX_ACTOR_LENGTH = 80;

export const CAMPAIGN_ENVELOPE_VERSION = 1;

export function createCampaign(actor: string, clock = 0): CampaignDoc {
  if (!isStr(actor) || actor.length === 0) throw new Error('campaign actor must be a non-empty string');
  if (!Number.isInteger(clock) || clock < 0) throw new Error('campaign clock must be a non-negative integer');
  return { actor, clock, fields: {} };
}

/** Compare two registers by (timestamp, actor). */
export function compareRegisters(a: CampaignRegister, b: CampaignRegister): number {
  if (a.ts !== b.ts) return a.ts - b.ts;
  return a.actor < b.actor ? -1 : a.actor > b.actor ? 1 : 0;
}

/** Set a field as a new LWW register; returns a new document. */
export function setField<T>(doc: CampaignDoc, key: string, value: T): CampaignDoc {
  if (!isStr(key) || key.length === 0 || key.length > MAX_KEY_LENGTH) {
    throw new Error(`campaign field key must be 1-${MAX_KEY_LENGTH} characters`);
  }
  const clock = doc.clock + 1;
  return { ...doc, clock, fields: { ...doc.fields, [key]: { value, ts: clock, actor: doc.actor } } };
}

/** Tombstone a field (a register whose value is null). */
export function removeField(doc: CampaignDoc, key: string): CampaignDoc {
  return setField(doc, key, null);
}

export function readField<T>(doc: CampaignDoc, key: string): T | null {
  const register = doc.fields[key];
  if (!register || register.value === null || register.value === undefined) return null;
  return register.value as T;
}

export function hasField(doc: CampaignDoc, key: string): boolean {
  return doc.fields[key] !== undefined;
}

export function mergeRegisters(a?: CampaignRegister, b?: CampaignRegister): CampaignRegister | undefined {
  if (!a) return b;
  if (!b) return a;
  return compareRegisters(a, b) >= 0 ? a : b;
}

/** Join two replicas; commutative, associative and idempotent. */
export function mergeDocs(a: CampaignDoc, b: CampaignDoc): CampaignDoc {
  const fields: Record<string, CampaignRegister> = { ...a.fields };
  for (const [key, register] of Object.entries(b.fields)) {
    fields[key] = mergeRegisters(fields[key], register) as CampaignRegister;
  }
  let clock = Math.max(a.clock, b.clock);
  for (const register of Object.values(fields)) clock = Math.max(clock, register.ts);
  const actor = a.actor <= b.actor ? a.actor : b.actor;
  return { actor, clock, fields };
}

/** Registers written after the given clock value. */
export function deltaSince(doc: CampaignDoc, clock: number): CampaignDelta {
  const delta: CampaignDelta = {};
  for (const [key, register] of Object.entries(doc.fields)) {
    if (register.ts > clock) delta[key] = register;
  }
  return delta;
}

export function applyDelta(doc: CampaignDoc, delta: CampaignDelta): CampaignDoc {
  return mergeDocs(doc, { actor: doc.actor, clock: doc.clock, fields: delta });
}

export function docClock(doc: CampaignDoc): number {
  return doc.clock;
}

interface CampaignEnvelope {
  __chronicleCampaign: true;
  version: number;
  savedAt: string;
  doc: CampaignDoc;
}

export function encodeCampaign(doc: CampaignDoc): string {
  const envelope: CampaignEnvelope = {
    __chronicleCampaign: true,
    version: CAMPAIGN_ENVELOPE_VERSION,
    savedAt: new Date().toISOString(),
    doc,
  };
  return JSON.stringify(envelope);
}

/** Strictly validate a stored envelope; returns null on any malformed data. */
export function decodeCampaign(raw: string | null): CampaignDoc | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isObj(parsed) || parsed.__chronicleCampaign !== true || parsed.version !== CAMPAIGN_ENVELOPE_VERSION) {
      return null;
    }
    if (!isObj(parsed.doc)) return null;
    const doc = parsed.doc;
    if (!isStr(doc.actor) || doc.actor.length === 0 || doc.actor.length > MAX_ACTOR_LENGTH) return null;
    if (!isNum(doc.clock) || !Number.isInteger(doc.clock) || doc.clock < 0) return null;
    if (!isObj(doc.fields)) return null;
    const entries = Object.entries(doc.fields);
    if (entries.length > MAX_FIELDS) return null;
    const fields: Record<string, CampaignRegister> = {};
    let maxTs = 0;
    for (const [key, register] of entries) {
      if (key.length === 0 || key.length > MAX_KEY_LENGTH || !isObj(register)) return null;
      if (!isNum(register.ts) || !Number.isInteger(register.ts) || register.ts < 0) return null;
      if (!isStr(register.actor) || register.actor.length === 0 || register.actor.length > MAX_ACTOR_LENGTH) return null;
      maxTs = Math.max(maxTs, register.ts);
      fields[key] = { value: register.value, ts: register.ts, actor: register.actor };
    }
    return { actor: doc.actor, clock: Math.max(doc.clock, maxTs), fields };
  } catch {
    return null;
  }
}

export interface CampaignBackend {
  readonly kind: 'indexeddb' | 'localstorage' | 'memory';
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
  /** Synchronous read, when the backend can offer one. */
  getSync?(key: string): string | null;
}

export class MemoryBackend implements CampaignBackend {
  readonly kind = 'memory' as const;
  private readonly map = new Map<string, string>();

  async get(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }

  async remove(key: string): Promise<void> {
    this.map.delete(key);
  }

  getSync(key: string): string | null {
    return this.map.get(key) ?? null;
  }
}

export class LocalStorageBackend implements CampaignBackend {
  readonly kind = 'localstorage' as const;

  constructor(private readonly storage: StorageLike) {}

  async get(key: string): Promise<string | null> {
    return this.storage.getItem(key);
  }

  async set(key: string, value: string): Promise<void> {
    this.storage.setItem(key, value);
  }

  async remove(key: string): Promise<void> {
    this.storage.removeItem(key);
  }

  getSync(key: string): string | null {
    return this.storage.getItem(key);
  }
}

export class IndexedDbBackend implements CampaignBackend {
  readonly kind = 'indexeddb' as const;

  private constructor(
    private readonly db: IDBDatabase,
    private readonly storeName: string,
  ) {}

  static open(dbName = 'chronicle-atlas', storeName = 'campaigns'): Promise<IndexedDbBackend> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName);
      };
      request.onsuccess = () => resolve(new IndexedDbBackend(request.result, storeName));
      request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
    });
  }

  private request<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction(this.storeName, mode);
      const request = run(transaction.objectStore(this.storeName));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
      transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted'));
    });
  }

  async get(key: string): Promise<string | null> {
    const value = await this.request<unknown>('readonly', (store) => store.get(key));
    return typeof value === 'string' ? value : null;
  }

  async set(key: string, value: string): Promise<void> {
    await this.request('readwrite', (store) => store.put(value, key));
  }

  async remove(key: string): Promise<void> {
    await this.request('readwrite', (store) => store.delete(key));
  }

  close(): void {
    this.db.close();
  }
}

/** Prefer IndexedDB, then localStorage, then memory. */
export async function openCampaignBackend(dbName?: string, storeName?: string): Promise<CampaignBackend> {
  if (typeof indexedDB !== 'undefined') {
    try {
      return await IndexedDbBackend.open(dbName, storeName);
    } catch {
      // Fall through to the synchronous backends.
    }
  }
  return fallbackBackend();
}

/** Synchronous backend for boot-time reads (localStorage or memory). */
export function fallbackBackend(): CampaignBackend {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const probe = '__chronicle_campaign_probe__';
      window.localStorage.setItem(probe, '1');
      window.localStorage.removeItem(probe);
      return new LocalStorageBackend(window.localStorage);
    }
  } catch {
    // Storage can be blocked in private modes; fall back to memory.
  }
  return new MemoryBackend();
}

/**
 * A CRDT replica bound to one storage key. Writes are serialised through a
 * promise queue so concurrent mutations cannot interleave.
 */
export class CampaignStore {
  private doc: CampaignDoc;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    readonly backend: CampaignBackend,
    readonly key: string,
    actor: string,
    initial?: CampaignDoc,
  ) {
    this.doc = initial ?? createCampaign(actor);
  }

  get actor(): string {
    return this.doc.actor;
  }

  snapshot(): CampaignDoc {
    return this.doc;
  }

  deltaSince(clock: number): CampaignDelta {
    return deltaSince(this.doc, clock);
  }

  /** Boot-time read for backends with a synchronous mirror. */
  restoreSync(): CampaignDoc | null {
    if (!this.backend.getSync) return null;
    const doc = decodeCampaign(this.backend.getSync(this.key));
    if (doc) this.doc = mergeDocs(this.doc, doc);
    return doc;
  }

  async load(): Promise<CampaignDoc | null> {
    const doc = decodeCampaign(await this.backend.get(this.key));
    if (doc) {
      this.doc = mergeDocs(this.doc, doc);
      return doc;
    }
    // Heal corrupted envelopes rather than resurrecting them.
    if (this.backend.getSync ? this.backend.getSync(this.key) !== null : true) {
      await this.backend.remove(this.key).catch(() => {});
    }
    return null;
  }

  async save(): Promise<void> {
    await this.backend.set(this.key, encodeCampaign(this.doc));
  }

  /** Apply a local update and persist it, serialised with earlier writes. */
  async mutate(update: (doc: CampaignDoc) => CampaignDoc): Promise<CampaignDoc> {
    this.doc = update(this.doc);
    this.queue = this.queue.then(() => this.save()).catch(() => {});
    await this.queue;
    return this.doc;
  }

  /** Merge a remote replica or delta and persist the join. */
  async merge(remote: CampaignDoc): Promise<CampaignDoc> {
    return this.mutate((doc) => mergeDocs(doc, remote));
  }

  async clear(): Promise<void> {
    this.doc = createCampaign(this.doc.actor);
    await this.backend.remove(this.key);
  }
}
