export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface Envelope {
  __chronicle: true;
  version: number;
  savedAt: string;
  data: unknown;
}

export const STORAGE_VERSION = 1;

function probeStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const probe = '__chronicle_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    return null;
  }
}

export class ResilientStore<T> {
  private memory: T | null = null;
  private dirty = false;
  private readonly storage: StorageLike | null;
  lastHealed = false;

  constructor(
    private readonly key: string,
    private readonly decode: (value: unknown) => T | null,
    private readonly version: number = STORAGE_VERSION,
    storage?: StorageLike | null,
  ) {
    this.storage = storage === undefined ? probeStorage() : storage;
  }

  get persisted(): boolean {
    return this.storage !== null;
  }

  load(): T | null {
    this.lastHealed = false;
    if (!this.storage) return this.memory;
    try {
      const raw = this.storage.getItem(this.key);
      if (!raw) return this.dirty ? this.memory : null;
      const parsed = JSON.parse(raw) as Partial<Envelope> | null;
      if (!parsed || parsed.__chronicle !== true || parsed.version !== this.version) {
        this.heal();
        return this.dirty ? this.memory : null;
      }
      const value = this.decode(parsed.data);
      if (value === null) {
        this.heal();
        return this.dirty ? this.memory : null;
      }
      this.memory = value;
      this.dirty = false;
      return value;
    } catch {
      this.heal();
      return this.memory;
    }
  }

  save(value: T): boolean {
    this.memory = value;
    if (!this.storage) {
      this.dirty = true;
      return false;
    }
    try {
      const envelope: Envelope = {
        __chronicle: true,
        version: this.version,
        savedAt: new Date().toISOString(),
        data: value,
      };
      this.storage.setItem(this.key, JSON.stringify(envelope));
      this.dirty = false;
      return true;
    } catch {
      this.dirty = true;
      return false;
    }
  }

  clear(): void {
    this.memory = null;
    this.dirty = false;
    try {
      this.storage?.removeItem(this.key);
    } catch {}
  }

  private heal(): void {
    this.lastHealed = true;
    try {
      this.storage?.removeItem(this.key);
    } catch {}
  }
}
