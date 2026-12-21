# 04 · CSR Theater Graph & Bitvectors

> **Module:** `src/lib/graph/csrTheater.ts`
> **Tests:** `src/lib/graph/csrTheater.test.ts`
> **Optional native mirror:** `api/go/hydro-rail-flow.go` (Dinic max flow over the same corridor network)

## 1. Purpose & Simulation/Bandwidth Problem Solved

The theater is a sparse graph: a few dozen hubs connected by a few dozen corridors, with capacities, tariffs, lengths and modes. Two workloads consume it:

1. **Adjacency and supply queries.** Which hubs touch a province? Which corridors feed a sector? A dense `n × n` matrix wastes memory on a graph whose edges are `O(n)`, and an array of JavaScript objects (`{ from, to, mode, lengthKm, capacity, tariff }`) wastes bytes on per-edge boxing, string keys and repeated corridor objects.
2. **Encirclement and supply cuts.** "Is every edge into this hub severed?" and "Which hubs lost contact with a supply root?" must be cheap enough to run for every hub on every shock. A bitvector with a rank directory answers the first in **O(1)** per hub; a BFS over the CSR slices answers the second in `O(n + m)`.

**Bandwidth profile.** The CSR layout stores only the topology and a weight per directed edge (`targets`, `weights`, `corridorIndex`), while per-corridor attributes live once in side tables. Compared with the JSON scenario payload it replaces, the packed form clears **>75% reduction on every shipped scenario**. Succinct bitvectors add `1 bit per edge` plus a `32-bit rank directory per 32 bits` - a constant overhead that buys O(1) rank.

## 2. Architecture & Data Flow Diagram

```text
 Scenario { hubs, corridors }
            │
            ▼
 buildTheaterGraph
   ├─ nodeIds = sorted unique hub ids            (n)
   ├─ validCorridors = unique, non-dangling, non-self-loop
   ├─ corridorIds = sorted                     (c)
   ├─ per-corridor side tables: mode, length, tariff
   └─ adjacency lists sorted by (corridorId, target)
            │
            ▼
 TheaterGraph
   offsets : Uint32Array(n + 1)  ──┐
   targets : Uint32Array(2c)      │
   weights : Float32Array(2c)     ├──► neighborRange(node) = [offsets[n], offsets[n+1])
   corridorIndex : Uint32Array(2c)┘
   corridorIds / corridorModes / corridorLengths / corridorTariffs
            │
            ├──► severCorridors(ids) ──► BitVector(2c)
            │            │
            │            ├──► isEncircled(node)  = rank1(end) - rank1(start) == degree   (O(1))
            │            ├──► severedDegree(node)                                     (O(1))
            │            └──► supplyReachable(roots) ──► BFS over non-severed edges ──► supplyCutNodes()
            │
            └──► payloadReduction() = 1 - csrBytes / naiveBytes   (> 0.75)

 BitVector
   words : Uint32Array          (little-endian bits)
   rankDirectory : Uint32Array  (ones before each word)
   get / rank1 / rank0 / select1 / select0 / and / or / xor / not
```

**Flow notes.**

1. Node ids are sorted so the CSR layout is deterministic regardless of input order.
2. Each corridor becomes two directed edges with the same corridor index; severing a corridor sets both edge bits.
3. `rank1` is a directory lookup plus one popcount. `select1` binary-searches the directory and scans one word.
4. Supply reachability is a BFS whose frontier is ordinary node indices; the severed-edge test inside it is the O(1) bitvector lookup.
5. The module is pure: no DOM, no map, no network.

## 3. Public TypeScript/Python Contracts & Governing Equations

### 3.1 Theater graph contract

```ts
export interface TheaterGraph {
  nodeIds: string[];
  index: Map<string, number>;
  offsets: Uint32Array;       // n + 1
  targets: Uint32Array;       // m directed edges
  weights: Float32Array;      // capacity per edge
  corridorIndex: Uint32Array; // edge -> corridor position
  corridorIds: string[];
  corridorModes: Uint8Array;
  corridorLengths: Float32Array;
  corridorTariffs: Float32Array;
  edges: number;
  naiveBytes: number;
  csrBytes: number;
}

export function buildTheaterGraph(scenario: TheaterInput): TheaterGraph;
export function payloadReduction(graph: TheaterGraph): number;
export function degree(graph: TheaterGraph, node: number): number;
export function neighborRange(graph: TheaterGraph, node: number): [number, number];
export function severCorridors(graph: TheaterGraph, corridorIds: Iterable<string>): BitVector;
export function isEncircled(graph: TheaterGraph, node: number, severed: BitVector): boolean;
export function supplyReachable(graph: TheaterGraph, severed: BitVector, supplyNodes: Iterable<string>): BitVector;
export function supplyCutNodes(graph: TheaterGraph, severed: BitVector, supplyNodes: Iterable<string>): string[];
export function severedDegree(graph: TheaterGraph, node: number, severed: BitVector): number;
```

### 3.2 Bitvector contract

```ts
export class BitVector {
  static fromBits(bits: ArrayLike<number>): BitVector;
  static fromPositions(size: number, positions: Iterable<number>): BitVector;
  static fromPackedWords(size: number, words: Uint32Array): BitVector;
  static empty(size: number): BitVector;
  readonly size: number;
  readonly words: Uint32Array;
  readonly ones: number;
  get(index: number): 0 | 1;
  rank1(index: number): number;   // O(1)
  rank0(index: number): number;
  select1(k: number): number;     // indexed, O(log words + 32)
  select0(k: number): number;
  count1(): number;
  and(other: BitVector): BitVector;
  or(other: BitVector): BitVector;
  xor(other: BitVector): BitVector;
  not(): BitVector;
  toBits(): Uint8Array;
}
```

### 3.3 Governing equations

| Quantity | Equation |
| --- | --- |
| CSR slicing | Node `v` owns directed edges `[offsets[v], offsets[v+1])` |
| Payload reduction | `1 − csrBytes / naiveBytes` |
| Popcount | Bit-parallel SWAR popcount of a 32-bit word |
| Rank | `rank1(i) = directory[i >> 5] + popcount(word & ((1 << (i & 31)) − 1))` |
| Select | binary search the rank directory, then scan one word's set bits |
| Encirclement | `rank1(end) − rank1(start) = end − start` |
| Supply reachability | BFS on `{ (u,v) : ¬severed(u→v) }` from the roots |
| Directed edges | `m = 2 · validCorridors` |

## 4. Core Reference Implementation Code

### 4.1 Packed words and the rank directory (`src/lib/graph/csrTheater.ts`)

```ts
function popcount32(value: number): number {
  let x = value >>> 0;
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return ((((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24) & 0x3f;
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
```

### 4.2 O(1) rank and indexed select (`src/lib/graph/csrTheater.ts`)

```ts
/** Number of set bits in [0, index), O(1). */
rank1(index: number): number {
  const bounded = Math.min(this.size, Math.max(0, index));
  const word = bounded >>> 5;
  const offset = bounded & 31;
  const base = this.rankDirectory[word] ?? this.ones;
  if (offset === 0 || word >= this.words.length) return base;
  return base + popcount32(this.words[word] & ((1 << offset) - 1));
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
```

### 4.3 Building the CSR (`src/lib/graph/csrTheater.ts`)

```ts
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
  // ... per-corridor side tables ...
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
  // ... naiveBytes = TextEncoder.encode(JSON.stringify({ hubs, corridors })).length ...
  // ... csrBytes = typed-array byteLengths + encoded id tables ...
}
```

### 4.4 Encirclement and supply cuts (`src/lib/graph/csrTheater.ts`)

```ts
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

/** Count of severed edges incident to a node, via rank in O(1). */
export function severedDegree(graph: TheaterGraph, node: number, severed: BitVector): number {
  const [start, end] = neighborRange(graph, node);
  return severed.rank1(end) - severed.rank1(start);
}
```

## 5. Failure Modes, MapLibre Test Rules & Vitest/pytest Invariants

### 5.1 Failure modes

| Failure | Symptom | Guard |
| --- | --- | --- |
| Dangling corridor endpoint | Out-of-range index | Skipped during build |
| Duplicate corridor id | Double-counted edges | First occurrence wins |
| Self-loop corridor | `offsets` inconsistency | Skipped (`from === to`) |
| Stale tail bits in the last word | Phantom ones beyond `size` | Masked in `fromPackedWords` |
| Rank at a word boundary | Off-by-one | Directory + `offset === 0` branch |
| Select past the last one | Silent garbage | Returns `-1` |
| Mismatched bitvector sizes | Out-of-bounds reads | `requireSameSize` throws |
| Isolated hub | `start === end` division by zero | `isEncircled` returns false |
| Unreachable supply root | Empty reachable set | BFS returns an all-zero bitvector, `supplyCutNodes` lists every hub |
| Non-monotone naive comparison | Misleading reduction | `csrBytes` accounts for every typed array and id table |

### 5.2 MapLibre test rules

- `csrTheater.ts` is a pure library: no `maplibre-gl` import, no DOM. It is tested directly in jsdom.
- The map consumes CSR output only indirectly (supply flows and severed corridors), and overlay GeoJSON is tested through `src/map/overlayData.ts`.
- Do not assert on MapLibre layers from this module's tests; assert on typed arrays, rank/select results and reachability sets.

### 5.3 Vitest invariants (`src/lib/graph/csrTheater.test.ts`)

- offsets are monotone, `offsets[0] = 0`, `offsets[n] = m = 2·corridors`;
- every directed edge has a mirrored reverse edge with the same corridor;
- `payloadReduction > 0.75` for every shipped scenario and `csrBytes < naiveBytes`;
- dangling and duplicate corridors are ignored;
- two builds are byte-identical;
- corridor modes decode through the side table;
- random bitvectors match a naive rank/select for every position;
- rank/select work at word boundaries (31/32/33, 63/64) and out-of-range indices are safe;
- boolean algebra matches set operations and size mismatches throw;
- a fully severed node is encircled, a half-cut node is not;
- supply reachability matches a naive BFS for every hub and the cut set is its complement.

**Command.**

```bash
npx vitest run src/lib/graph/csrTheater.test.ts --reporter=dot --silent
```

## Level 10 extensions: max-flow and anisotropic friction

Two graph modules extend the theater beyond adjacency:

**`src/lib/graph/maxFlow.ts`** - Dinic blocking flow and Edmonds-Karp over a residual network, with the minimum cut recovered from residual reachability.

| Quantity | Equation |
| --- | --- |
| Flow conservation | `S_in f = S_out f` for every node except source/sink |
| Capacity | `0 = f_e = c_e` |
| Max-flow min-cut | `max f = min_{S?s, t?S} S_{e ? d?(S)} c_e` |
| Residual edge | `c_f(u?v) = c(u?v) - f(u?v) + f(v?u)` |

`supplyNetworkDiagnostics` builds `source ? depots ? corridor edges ? sectors ? sink` and reports `maxFlow`, `throughput`, `minCutCapacity`, `minCutCorridorIds`, `cutDepotIds` and `cutSectorIds`. Invariants in `maxFlow.test.ts`: CLRS max flow 23 with cut capacity 23, both algorithms agree, per-edge capacity and node conservation hold, parallel edges add, unreachable sinks give zero, and invalid networks throw.

**`src/lib/graph/frictionTensor.ts`** - a 2D symmetric positive-definite tensor field defining a Riemannian metric.

| Quantity | Equation |
| --- | --- |
| Traversal cost | `L(?) = ?_? v(??? G(?) ??) ds` |
| Straight segment | `?0� v(?? G(a + s?) ?) ds` (midpoint quadrature) |
| SPD test | `G_xx > 0` and `det G = G_xx G_yy - G_xy� > 0` |
| Cholesky | `G = L L?` |
| Eigen-axes | `?� = tr/2 � v(((G_xx-G_yy)/2)� + G_xy�)`, `? = � atan2(2G_xy, G_xx-G_yy)` |
| Corridor factor | `metricLength / EuclideanLength` |

`EraCampaign.frictionTensor` supplies one tensor per era; `eraSupplyOptions` converts it into per-corridor factors consumed by `corridorEdgeCost`. Invariants in `frictionTensor.test.ts`: SPD rejection, Cholesky reconstruction, inverse identity, eigen angle/axes, identity metric equals Euclidean, stiff-axis stretching, endpoint symmetry, quadrature against a closed-form varying field, non-SPD fields throw, ellipse points satisfy `v?Gv = 1`, and corridor factors are exactly 1 for the identity tensor.
