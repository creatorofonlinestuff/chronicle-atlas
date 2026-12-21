# 05 · PQ/SimHash Archival Search & IndexedDB

> **Modules:** `src/lib/semanticIndex.ts`, `src/lib/sync/campaignStore.ts`, `src/lib/sync/strategyCampaign.ts`
> **Tests:** `src/lib/semanticIndex.test.ts`, `src/lib/sync/campaignStore.test.ts`, `src/lib/sync/strategyCampaign.test.ts`
> **UI consumers:** `src/components/SourceDrawer.tsx`, `src/App.tsx`

## 1. Purpose & Simulation/Bandwidth Problem Solved

Two offline problems share one constraint: the studio must work with no network and no server-side model.

**Archival retrieval.** `SourceDrawer` shows curated folios for the current timeline. A reader wants to cross-reference them by meaning, not by exact substring. `semanticIndex.ts` builds a fully local index:

- **64-bit SimHash** over token features gives a cheap Hamming-distance prefilter. Hashing uses BigInt (`FNV-1a 64` plus a splitmix64 finalizer), so no bits are lost to JavaScript's 53-bit number precision.
- **Product Quantization (PQ)** splits a hashed 32-dimensional embedding into `M` subspaces, learns `K` centroids per subspace with deterministic k-means, and stores **one byte per subspace**. A query builds an `M × K` asymmetric distance table once, then each document costs `M` table lookups (ADC).

The storage win is concrete: a 32-dim `Float32Array` is 128 bytes per document; a 4-subspace PQ code is 4 bytes - a 32× reduction, with the index exposing `codeBytes` and `rawBytes` so tests can assert at least 8×. The SimHash band prunes candidates before ADC; when the band is too narrow for `k` results it is widened with the closest hashes rather than returning an empty panel.

**Campaign persistence.** `campaignStore.ts` is a delta-state CRDT of last-writer-wins registers. IndexedDB is the durable backend in browsers (`chronicle-atlas` / `campaigns`), with localStorage and memory fallbacks for jsdom, blocked storage and private modes. `strategyCampaign.ts` binds the Long Game to it: the stored strategy is validated field by field before it is trusted, restored synchronously at boot from the fallback backend, and mirrored asynchronously into IndexedDB when available. Registers are tiny (a strategy snapshot plus metadata), and a delta is only the registers changed since a clock value.

## 2. Architecture & Data Flow Diagram

```text
 ┌───────────────────── src/lib/semanticIndex.ts ──────────────────────┐
 Source text ──► tokenize ──┬──► hashToken64 ──► simhash64 (64 bits) ──┐
                           │                                          │
                           └──► embedText (signed feature hashing)     │
                                        │                             │
                                        ▼                             │
                          trainProductQuantizer (k-means, K×subDim)   │
                                        │                             │
                                        ▼                             │
                                    encode ──► code (M bytes)         │
                                                                      │
 query ──► tokenize/embed ──► distanceTable (M×K) ──► ADC per doc      │
                     │                                │                │
                     └──► query SimHash ──► Hamming ─┴──► ranked hits ◄┘
                                                              │
                                                              ▼
                                                    SourceDrawer folio list

 ┌───────────────────── src/lib/sync/campaignStore.ts ─────────────────┐
 CampaignDoc { actor, clock, fields: { key: { value, ts, actor } } }
        │                    │                      │
        ▼                    ▼                      ▼
   setField/remove      deltaSince(clock)      mergeDocs(a, b)
        │                    │                      │
        ▼                    ▼                      ▼
   encodeCampaign ──► envelope ──► backend (IndexedDB | localStorage | memory)
        │                                            │
        └────────────► decodeCampaign (strict) ◄─────┘
                                   │
                                   ▼
                          CampaignStore.load/mutate/merge
                                   │
                                   ▼
                     strategyCampaign.parseStoredStrategy
                       │                        │
                       ▼                        ▼
                   restoreStrategy         persistStrategy / mirrorStrategy
                   (App boot)              (App effect)
```

**Flow notes.**

1. Tokenisation lowercases, strips punctuation and drops a fixed stopword set; the same tokens feed SimHash and the embedding.
2. PQ codebooks are trained deterministically from a PCG64 seed, so the same archive produces the same codes.
3. Search computes Hamming distances first, takes the SimHash band as a candidate set, and runs ADC only on those candidates.
4. The campaign document is a map of registers; every mutation increments a logical clock.
5. Merging two replicas is a per-key maximum under `(ts, actor)`, making the join commutative, associative and idempotent.
6. Persisted envelopes are versioned and validated; corrupt data is removed rather than trusted.

## 3. Public TypeScript/Python Contracts & Governing Equations

### 3.1 Semantic index contracts

```ts
export interface SemanticDocument { id: string; text: string; }

export interface PqConfig {
  subspaces?: number;   // M, bytes per code
  centroids?: number;   // K <= 256
  iterations?: number;
  seed?: bigint | string | number;
}

export interface ProductQuantizer {
  subspaces: number;
  centroids: number;
  dimension: number;
  subDimension: number;
  codebooks: Float32Array[];
  encode(vector: Float32Array): Uint8Array;
  distanceTable(query: Float32Array): Float32Array;
  tableDistance(table: Float32Array, code: Uint8Array): number;
}

export interface SemanticHit {
  id: string;
  distance: number;
  simhashDistance: number;
  rank: number;
}

export class SemanticIndex {
  readonly documents: SemanticDocument[];
  readonly quantizer: ProductQuantizer;
  readonly codes: Uint8Array[];
  readonly hashes: bigint[];
  readonly embeddings: Float32Array[];
  readonly simhashThreshold: number;
  readonly dimension: number;
  get size(): number;
  get codeBytes(): number;
  get rawBytes(): number;
  search(query: string, k?: number): SemanticHit[];
}
```

### 3.2 Campaign CRDT contracts

```ts
export interface CampaignRegister<T = unknown> { value: T; ts: number; actor: string; }
export interface CampaignDoc { actor: string; clock: number; fields: Record<string, CampaignRegister>; }
export type CampaignDelta = Record<string, CampaignRegister>;

export interface CampaignBackend {
  readonly kind: 'indexeddb' | 'localstorage' | 'memory';
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
  getSync?(key: string): string | null;
}

export class CampaignStore {
  constructor(backend: CampaignBackend, key: string, actor: string, initial?: CampaignDoc);
  get actor(): string;
  snapshot(): CampaignDoc;
  deltaSince(clock: number): CampaignDelta;
  restoreSync(): CampaignDoc | null;
  load(): Promise<CampaignDoc | null>;
  save(): Promise<void>;
  mutate(update: (doc: CampaignDoc) => CampaignDoc): Promise<CampaignDoc>;
  merge(remote: CampaignDoc): Promise<CampaignDoc>;
  clear(): Promise<void>;
}
```

`strategyCampaign.ts` adds `strategyCampaignKey`, `createStrategyCampaign`, `parseStoredStrategy`, `restoreStrategy`, `persistStrategy` and `mirrorStrategy`.

### 3.3 Governing equations

| Quantity | Equation |
| --- | --- |
| Token hash | `h = FNV1a64(token)`, then splitmix64 finalizer `h ^= h>>33; h *= C; …` |
| SimHash | `bit_j = 1 iff Σ_i w_i · (2·bit_j(h_i) − 1) > 0` |
| Feature hashing | `index = h mod D`, `sign = bit₆₃(h) ? −1 : +1`, then L2 normalisation |
| PQ objective | `min_{C} Σ_x ‖x − c_{code(x)}‖²` per subspace |
| ADC distance | `d(q, code) = Σ_m ‖q_m − c_{m,code_m}‖²` |
| Hamming | `popcount64(a XOR b)` |
| Register order | `(ts, actor)` lexicographic |
| CRDT merge | `merge(a,b)[k] = max_{(ts,actor)}(a[k], b[k])` |
| Delta | `delta(clock) = { k : register[k].ts > clock }` |
| Join properties | commutative, associative, idempotent |

## 4. Core Reference Implementation Code

### 4.1 Tokenisation, SimHash and embeddings (`src/lib/semanticIndex.ts`)

```ts
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 1 && !STOPWORDS.has(token));
}

/** FNV-1a 64 with a splitmix64 finalizer. */
export function hashToken64(token: string): bigint {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  for (const byte of TEXT.encode(token)) {
    hash ^= BigInt(byte);
    hash = BigInt.asUintN(64, hash * prime);
  }
  hash ^= hash >> 33n;
  hash = BigInt.asUintN(64, hash * 0xff51afd7ed558ccdn);
  hash ^= hash >> 33n;
  hash = BigInt.asUintN(64, hash * 0xc4ceb9fe1a85ec53n);
  hash ^= hash >> 33n;
  return BigInt.asUintN(64, hash);
}

export function simhash64(tokens: string[], weights?: number[]): bigint {
  const vector = new Float64Array(64);
  tokens.forEach((token, index) => {
    const hash = hashToken64(token);
    const weight = weights?.[index] ?? 1;
    for (let bit = 0; bit < 64; bit++) {
      vector[bit] += ((hash >> BigInt(bit)) & 1n) === 1n ? weight : -weight;
    }
  });
  let out = 0n;
  for (let bit = 0; bit < 64; bit++) if (vector[bit] > 0) out |= 1n << BigInt(bit);
  return out;
}

/** Signed feature hashing with L2 normalisation. */
export function embedText(text: string, dimension = DEFAULT_EMBED_DIM): Float32Array {
  if (!Number.isInteger(dimension) || dimension <= 0) throw new Error('embedding dimension must be positive');
  const vector = new Float32Array(dimension);
  for (const token of tokenize(text)) {
    const hash = hashToken64(token);
    const index = Number(hash % BigInt(dimension));
    const sign = ((hash >> 63n) & 1n) === 1n ? -1 : 1;
    vector[index] += sign * (1 + Math.log(1 + token.length));
  }
  let norm = 0;
  for (const value of vector) norm += value * value;
  norm = Math.sqrt(norm);
  if (norm > 0) for (let i = 0; i < dimension; i++) vector[i] /= norm;
  return vector;
}
```

### 4.2 Deterministic k-means training (`src/lib/semanticIndex.ts`)

```ts
export function trainProductQuantizer(vectors: Float32Array[], config: PqConfig = {}): ProductQuantizer {
  if (vectors.length === 0) throw new Error('PQ training needs at least one vector');
  const dimension = vectors[0].length;
  // ... validate shared dimension, M divides D, K <= 256 ...
  const rng = new Pcg64(config.seed ?? 'pq', 0x9e37);
  const codebooks: Float32Array[] = [];
  for (let subspace = 0; subspace < subspaces; subspace++) {
    const offset = subspace * subDimension;
    const points = vectors.map((vector) => vector.subarray(offset, offset + subDimension));
    const book = new Float32Array(centroids * subDimension);
    // Deterministic k-means++ style seeding: first point random, then farthest.
    // ... chosen set ...
    const assignment = new Uint16Array(points.length);
    for (let iteration = 0; iteration < iterations; iteration++) {
      let moved = 0;
      for (let i = 0; i < points.length; i++) {
        let best = 0;
        let bestDistance = Number.POSITIVE_INFINITY;
        for (let k = 0; k < centroids; k++) {
          const distance = squaredDistance(points[i], 0, book, k * subDimension, subDimension);
          if (distance < bestDistance) { bestDistance = distance; best = k; }
        }
        if (assignment[i] !== best) { assignment[i] = best; moved++; }
      }
      // ... accumulate sums/counts, reseed empty centroids, write means ...
      if (moved === 0) break;
    }
    codebooks.push(book);
  }
  // ... return { encode, distanceTable, tableDistance } closures ...
}
```

### 4.3 ADC search with SimHash widening (`src/lib/semanticIndex.ts`)

```ts
search(query: string, k = 8): SemanticHit[] {
  if (this.documents.length === 0) return [];
  const embedding = embedText(query, this.dimension);
  const queryHash = simhash64(tokenize(query));
  const table = this.quantizer.distanceTable(embedding);
  const hamming = this.hashes.map((hash) => hamming64(queryHash, hash));
  const passing = hamming.flatMap((distance, index) => (distance <= this.simhashThreshold ? [index] : []));
  // The SimHash band is a prefilter, not a hard gate: when it is too narrow
  // fill the candidate set with the closest hashes so a short query still
  // returns k results. ADC runs only on the resulting candidates.
  let candidates = passing;
  if (passing.length < k) {
    const rest = hamming
      .flatMap((distance, index) => (distance > this.simhashThreshold ? [index] : []))
      .sort((a, b) => hamming[a] - hamming[b] || a - b);
    candidates = [...passing, ...rest];
  }
  return candidates
    .map((index) => ({
      id: this.documents[index].id,
      distance: this.quantizer.tableDistance(table, this.codes[index]),
      simhashDistance: hamming[index],
    }))
    .sort((a, b) => a.distance - b.distance || a.simhashDistance - b.simhashDistance || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, k))
    .map((hit, rank) => ({ ...hit, rank }));
}
```

### 4.4 LWW register merge and deltas (`src/lib/sync/campaignStore.ts`)

```ts
export function compareRegisters(a: CampaignRegister, b: CampaignRegister): number {
  if (a.ts !== b.ts) return a.ts - b.ts;
  return a.actor < b.actor ? -1 : a.actor > b.actor ? 1 : 0;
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
```

### 4.5 Validated envelopes (`src/lib/sync/campaignStore.ts`)

```ts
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
```

### 4.6 Strategy restore and persistence (`src/lib/sync/strategyCampaign.ts`)

```ts
export function parseStoredStrategy(value: unknown, scenarioId: string): StrategyState | null {
  if (!isObj(value) || value.scenarioId !== scenarioId) return null;
  if (!isNum(value.turn) || !Number.isInteger(value.turn) || value.turn < 0) return null;
  // ... bounds-check year, psi, ecology, policies (0..MAX_POLICY_LEVEL),
  //     flow entries and every history turn, rebuilding fresh objects ...
  return {
    scenarioId,
    turn: value.turn,
    year: Math.round(value.year),
    policies,
    ecology: { trade: value.ecology.trade, predation: value.ecology.predation },
    psi: value.psi,
    flow,
    history,
    done: value.done,
  };
}

export function restoreStrategy(scenarioId: string): StrategyState | null {
  const store = createStrategyCampaign(scenarioId);
  const doc = store.restoreSync();
  if (!doc) return null;
  return parseStoredStrategy(readField(doc, STRATEGY_CAMPAIGN_FIELD), scenarioId);
}

export async function persistStrategy(store: CampaignStore, state: StrategyState): Promise<void> {
  // Merge the stored replica first so the new register's timestamp exceeds
  // every persisted one; otherwise an old snapshot would win the LWW join.
  store.restoreSync();
  await store.mutate((doc) => setField(doc, STRATEGY_CAMPAIGN_FIELD, state));
}
```

The App keeps the Long Game across reloads with a single effect:

```ts
useEffect(() => {
  // Persist the Long Game across reloads: synchronous localStorage first,
  // then a best-effort durable mirror (IndexedDB in browsers).
  void persistStrategy(strategyCampaign, strategy).catch(() => {});
  void mirrorStrategy(scenarioId, strategy).catch(() => {});
}, [strategyCampaign, scenarioId, strategy]);
```

### 4.7 SourceDrawer wiring

```tsx
const index = useMemo(
  () =>
    buildSemanticIndex(
      sources.map((source) => ({
        id: source.id,
        text: `${source.title} ${source.title} ${source.excerpt} ${source.context} ${source.citation} ${SOURCE_KIND_LABEL[source.kind]}`,
      })),
      { subspaces: 4, centroids: 12, seed: props.scenario.id },
    ),
  [sources, props.scenario.id],
);
const hits = useMemo(() => (trimmed ? index.search(trimmed, sources.length) : []), [index, trimmed, sources.length]);
```

## 5. Failure Modes, MapLibre Test Rules & Vitest/pytest Invariants

### 5.1 Failure modes

| Failure | Symptom | Guard |
| --- | --- | --- |
| Empty archive | Training crash | `buildSemanticIndex` trains a quantizer on one zero vector and returns an empty index |
| Dimension not divisible by `M` | Ragged subspaces | `trainProductQuantizer` throws |
| `K > 256` | Code byte overflow | Clamped to 256 |
| Empty cluster | Dead centroid | Reseeded with the worst-represented point |
| Short query, narrow SimHash band | Fewer than `k` results | Band widened with the closest hashes |
| Zero-length query | Uniform embedding | `embedText` returns a zero vector; search still ranks by Hamming |
| Corrupt envelope | Crash or garbage restore | `decodeCampaign` returns null and the key is removed |
| Stale register written by a fresh store | Old snapshot wins LWW | `persistStrategy` merges the stored replica first |
| Concurrent mutations | Out-of-order writes | `CampaignStore` serialises writes through a promise queue |
| IndexedDB unavailable / blocked | Persistence lost | falls back to localStorage, then memory |
| Stored strategy tampered | Invalid UI state | `parseStoredStrategy` validates every field and rebuilds fresh objects |

### 5.2 MapLibre test rules

- `semanticIndex.ts` and `campaignStore.ts` never import `maplibre-gl`; they are tested directly in jsdom.
- `SourceDrawer` renders a normal panel inside `ArchiveSheet`; its test does not render the map at all.
- `campaignStore.test.ts` runs in jsdom where `indexedDB` is undefined: `openCampaignBackend()` must resolve to the localStorage fallback. The IndexedDB backend is exercised through injected fake backends rather than a real database.
- App-level persistence is covered by `App.logistics.test.tsx`, which mocks `MapWorkspace` and clears `localStorage` between tests.

### 5.3 Vitest invariants

**`semanticIndex.test.ts`**

- tokenisation lowercases, strips punctuation and drops stopwords;
- token hashes are deterministic and stay in 64 bits;
- Hamming/popcount agree with bit counts;
- related text is closer in SimHash and cosine space than unrelated text;
- embeddings are L2 normalised and reject dimension 0;
- PQ training is deterministic for a seed; codes are `M` bytes;
- ADC equals the exact squared distance to the decoded centroid vector;
- invalid PQ configurations throw;
- the index compresses embeddings by at least 8×;
- topical queries rank the expected folio;
- results are ranked, bounded, deterministic, and empty archives return `[]`;
- 100 queries average well under 5 ms.

**`campaignStore.test.ts`**

- registers are immutable and tombstones read as null;
- merge is commutative, associative and idempotent, with `(ts, actor)` tie-breaking;
- deltas applied to replicas converge to the same document;
- memory and localStorage backends round-trip across store instances;
- corrupt or stale envelopes are discarded and healed;
- every stored field is validated;
- `openCampaignBackend` selects a synchronous fallback in jsdom;
- concurrent mutations are serialised and the final value is persisted.

**`strategyCampaign.test.ts`**

- a played strategy round-trips across a reload as a fresh object;
- snapshots from another scenario are ignored;
- malformed snapshots are rejected field by field;
- restored state cannot mutate the stored document;
- storage keys are namespaced per scenario;
- a fresh store's clock stays monotone over an older persisted replica.

**Command.**

```bash
npx vitest run src/lib/semanticIndex.test.ts src/lib/sync/campaignStore.test.ts src/lib/sync/strategyCampaign.test.ts --reporter=dot --silent
```
