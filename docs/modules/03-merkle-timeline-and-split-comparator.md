# 03 · Merkle Timeline & SplitComparator

> **Modules:** `src/sim/merkleTimeline.ts`, `src/sim/strategyTimeline.ts`, `src/components/SplitComparator.tsx`
> **Tests:** `src/sim/merkleTimeline.test.ts`, `src/sim/strategyTimeline.test.ts`, `src/App.test.tsx`
> **Optional native mirror:** `rust-timeline/` (Rust/Wasm timeline crate; not built locally)

## 1. Purpose & Simulation/Bandwidth Problem Solved

A counterfactual studio lets the player fork history. Two problems follow immediately:

1. **Deterministic replay.** A branch must be reproducible from a seed, byte for byte, or "what-if" comparisons are meaningless. `Pcg64` is the PCG XSL RR 128/64 generator implemented with BigInt so the 128-bit state is exact on every JS engine; the same seed and stream always produce the same sequence.
2. **Content-addressed branching.** A branch is a sequence of turn deltas. Storing every delta on every branch duplicates the shared prefix. `MerkleTimeline` hashes each delta with its parent, forming a DAG: equal histories share node ids, any edit changes every descendant id, and branches share all nodes before the fork. Each turn delta is capped below **2 KB**, so a branch is cheap to persist and diff.

The `SplitComparator` is the visual counterpart: it renders two branches on two MapLibre panes, clipped by a draggable curtain, with live metric deltas and a Merkle branch card showing the A/B head hashes, shared depth and common ancestor.

**Bandwidth profile.** A node id is 32 bytes (SHA-256). A delta is canonical JSON below 2 KB. `commitPathPair` builds both paths into one DAG, so the shared prefix is stored once. The comparator only keeps two head ids and a depth counter in React state - the curtain itself is a percentage and a CSS `clip-path`.

## 2. Architecture & Data Flow Diagram

```text
 seed/stream ──► Pcg64 ──► nextUint64/next/int/pick/shuffle/normal ──► replayChoiceStream
                                                                          │
 StrategyState.history ──► strategyTurnDelta ──► MerkleTimeline.append ◄──┘
                                   │                     │
                                   ▼                     ▼
                          buildStrategyTimeline    nodes: Map<id, TimelineNode>
                                   │                     │
                                   ▼                     ├──► fork(node, label)
                             GrandStrategy              ├──► pathTo / replay
                             Timeline tab               ├──► compare(a,b) ──► TimelineDiff
                                                        └──► toJSON/fromJSON (validated)

 pathA ─┐
        ├──► commitPathPair ──► shared MerkleTimeline ──► diff (shared depth, ancestor, A/B-only)
 pathB ─┘                              │
                                       ▼
                           SplitComparator Merkle card
                                       │
                                       ▼
                     curtain position % ──► clip-path: inset(0 0 0 p%)
                                       │
                                       ▼
                       MapWorkspace A (full) + MapWorkspace B (clipped veil)
```

**Flow notes.**

1. The root is a fixed genesis delta, so every timeline has the same root hash and two independently built timelines can be compared.
2. Labels are stored outside the content address: renaming a branch never changes its hash.
3. `append` deduplicates identical content, so replaying the same history twice yields the same DAG.
4. `commitPathPair` interleaves A and B appends on one timeline; shared decisions collapse to one node.
5. The curtain uses pointer capture; camera sync is guarded by an `applied` ref to stop feedback loops.

## 3. Public TypeScript/Python Contracts & Governing Equations

### 3.1 PRNG and timeline contracts

```ts
export class Pcg64 {
  constructor(seed?: bigint | string | number, stream?: bigint | number);
  clone(): Pcg64;
  nextUint64(): bigint;
  next(): number;                 // [0, 1) with 53 bits
  int(bound: number): number;      // unbiased rejection sampling
  intRange(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  shuffle<T>(items: readonly T[]): T[];
  normal(): number;               // Box-Muller with cached second variate
  fork(stream: bigint | number): Pcg64;
}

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
```

The timeline exposes `append(parentId, delta, label?)`, `fork(nodeId, label)`, `tipOf`, `pathTo`, `replay`, `leaves`, `branches`, `compare`, `toJSON` and the validating `MerkleTimeline.fromJSON`.

### 3.2 Strategy timeline contracts (`src/sim/strategyTimeline.ts`)

```ts
export function strategyTurnDelta(turn: StrategyTurn): TurnDelta;
export function buildStrategyTimeline(history: StrategyTurn[], label?: string): { timeline: MerkleTimeline; tip: string };
export function forkWhatIf(
  base: MerkleTimeline,
  tip: string,
  seed: bigint | string | number,
  rounds?: number,
  rootYear?: number,
): { timeline: MerkleTimeline; head: string; diff: TimelineDiff };
```

### 3.3 SplitComparator contract

```ts
interface SplitComparatorProps {
  scenario: Scenario;
  year: number;
  pathA: DecisionChoice[];
  pathB: DecisionChoice[];
  labelA: string;
  labelB: string;
  monsoon: Monsoon;
  dams: string[];
  gauge: Gauge | 'auto';
  initialCamera?: CameraLike | null;
  onHubClick: (hub: Hub) => void;
  onDecisionClick: (decision: Decision) => void;
  onClose: () => void;
}
```

### 3.4 Governing equations

| Quantity | Equation |
| --- | --- |
| PCG state transition | `s' = s·M + i (mod 2¹²⁸)`, `M = 0x2360ED051FC65DA44385DF649FCCF645` |
| PCG output (XSL RR) | `out = rotr64((s >> 64) ⊕ s, s >> 122)` |
| Stream increment | `i = (stream << 1) \| 1 (mod 2¹²⁸)` |
| Node content address | `id = SHA-256(parentId ‖ "\n" ‖ depth ‖ "\n" ‖ canonicalJson(delta))` |
| Root address | `root = SHA-256("root\n" ‖ canonicalJson(genesis))` |
| Canonical JSON | Object keys sorted; `undefined` object members dropped; non-finite numbers → `null` |
| Shared prefix | `shared = max k such that A[0..k) = B[0..k)` |
| Curtain clip | `clip-path: inset(0 0 0 p%)`, `p ∈ [2, 98]` |

## 4. Core Reference Implementation Code

### 4.1 PCG64 (`src/sim/merkleTimeline.ts`)

```ts
const MASK64 = (1n << 64n) - 1n;
const MASK128 = (1n << 128n) - 1n;
const PCG_MULTIPLIER = 0x2360ed051fc65da44385df649fccf645n;

function rotr64(value: bigint, rotation: number): bigint {
  const r = BigInt(rotation & 63);
  if (r === 0n) return value & MASK64;
  return ((value >> r) | (value << (64n - r))) & MASK64;
}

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

  nextUint64(): bigint {
    const old = this.state;
    this.state = (old * PCG_MULTIPLIER + this.inc) & MASK128;
    const xorshifted = ((old >> 64n) ^ old) & MASK64;
    const rotation = Number((old >> 122n) & 63n);
    return rotr64(xorshifted, rotation);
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
}
```

### 4.2 Canonical JSON and content addressing (`src/sim/merkleTimeline.ts`)

```ts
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
```

### 4.3 Append, dedupe and compare (`src/sim/merkleTimeline.ts`)

```ts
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
    a: aId, b: bId, commonAncestor, sharedDepth: shared, diverged: aId !== bId, aOnly, bOnly,
    metricDelta: {
      trade: (lastB?.trade ?? 0) - (lastA?.trade ?? 0),
      psi: (lastB?.psi ?? 0) - (lastA?.psi ?? 0),
      prosperity: (lastB?.prosperity ?? 0) - (lastA?.prosperity ?? 0),
    },
  };
}
```

### 4.4 Committing two paths into one DAG (`src/sim/merkleTimeline.ts`)

```ts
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
```

### 4.5 Strategy deltas and what-if forks (`src/sim/strategyTimeline.ts`)

```ts
/** Compact, sub-2 KB Merkle delta for one grand-strategy turn. */
export function strategyTurnDelta(turn: StrategyTurn): TurnDelta {
  return {
    turn: turn.index + 1,
    year: turn.year,
    policy: turn.policy,
    trade: Number(turn.trade.toFixed(4)),
    psi: Number(turn.psi.toFixed(5)),
    prosperity: turn.prosperity,
    note: turn.policy ? `enact:${turn.policy}` : 'hold',
  };
}

export function forkWhatIf(base: MerkleTimeline, tip: string, seed: bigint | string | number, rounds = 3, rootYear = 0) {
  const timeline = MerkleTimeline.fromJSON(base.toJSON());
  const path = timeline.pathTo(tip);
  const forkPoint = path[Math.max(0, path.length - 1 - rounds)] ?? path[path.length - 1];
  const rng = new Pcg64(seed, 0x4b1d);
  const choices = POLICY_LEVERS.map((lever) => lever.id);
  let head = forkPoint.id;
  let year = forkPoint.delta?.year || rootYear;
  for (let index = 0; index < rounds; index++) {
    const policy = rng.pick(choices);
    const previous = timeline.node(head).delta;
    year = (previous?.year || year) + 10;
    head = timeline.append(head, {
      turn: forkPoint.depth + index + 1,
      year,
      policy,
      trade: Math.max(0, Number(((previous?.trade ?? 50) + (rng.next() - 0.4) * 12).toFixed(4))),
      psi: Math.min(0.98, Math.max(0.02, Number(((previous?.psi ?? 0.3) + (rng.next() - 0.45) * 0.08).toFixed(5)))),
      prosperity: Math.round(Math.min(100, Math.max(5, (previous?.prosperity ?? 50) + (rng.next() - 0.35) * 10))),
      note: `what-if:${policy}`,
    }).id;
  }
  timeline.fork(head, 'what-if');
  return { timeline, head, diff: timeline.compare(tip, head) };
}
```

### 4.6 SplitComparator Merkle card and curtain (`src/components/SplitComparator.tsx`)

```tsx
const merkle = useMemo(
  () => commitPathPair(pathA, pathB, [props.labelA, props.labelB]),
  [pathA, pathB, props.labelA, props.labelB],
);

const moveCurtain = (clientX: number) => {
  const rect = containerRef.current?.getBoundingClientRect();
  if (!rect || rect.width <= 0) return;
  setPosition(clampCurtain(((clientX - rect.left) / rect.width) * 100));
};

<div className="split-pane split-veil" style={{ clipPath: curtainClip(position) }}>
  {/* second MapWorkspace */}
</div>

<div className="split-curtain" style={{ left: `${position}%` }}>
  <button
    type="button"
    className={`split-handle ${dragging ? 'dragging' : ''}`}
    role="slider"
    aria-label="Split curtain"
    aria-valuemin={2}
    aria-valuemax={98}
    aria-valuenow={Math.round(position)}
    onPointerDown={(event) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(true);
    }}
    onPointerMove={(event) => {
      if (dragging) moveCurtain(event.clientX);
    }}
    onKeyDown={(event) => {
      if (event.key === 'ArrowLeft') setPosition((value) => clampCurtain(value - 2));
      if (event.key === 'ArrowRight') setPosition((value) => clampCurtain(value + 2));
    }}
  >
    <GripVertical size={13} strokeWidth={1.9} aria-hidden />
  </button>
</div>

<Card className="split-merkle" aria-label="Merkle branch diff">
  <CardHeader>
    <CardTitle><GitBranch size={11} strokeWidth={1.9} aria-hidden /> Merkle branches</CardTitle>
    <Badge variant="outline">shared depth {merkle.diff.sharedDepth}</Badge>
  </CardHeader>
  <CardContent>
    <div className="split-merkle-row">
      <Badge variant="midnight">A</Badge>
      <code title={merkle.a}>{merkle.a.slice(0, 12)}</code>
      <span className="muted small">+{merkle.diff.aOnly.length}</span>
    </div>
    {/* B and common ancestor rows */}
  </CardContent>
</Card>
```

## 5. Failure Modes, MapLibre Test Rules & Vitest/pytest Invariants

### 5.1 Failure modes

| Failure | Symptom | Guard |
| --- | --- | --- |
| Delta ≥ 2 KB | Unbounded storage | `append` throws at `MAX_TURN_DELTA_BYTES` |
| Wrong turn number | Gaps in replay | `delta.turn !== parent.depth + 1` throws |
| Unknown parent | Orphan branch | `node()` throws |
| Tampered snapshot | Wrong history restored | `fromJSON` re-derives every id and throws on mismatch |
| Label in the hash | Renaming changes ids | Labels live in a side map |
| Object key order | Same data, different hashes | `canonicalJson` sorts keys |
| Non-finite numbers | `NaN` in hashes | Canonical JSON maps them to `null` |
| Camera sync feedback | Jittering split panes | `applied` ref consumes the echoed camera |
| Curtain outside bounds | Pane disappears | `clampCurtain` to `[2, 98]` |
| Paths longer than the DAG | `compare` throws | `commitPathPair` appends both paths into one timeline |

### 5.2 MapLibre test rules

- `SplitComparator` renders two `MapWorkspace` instances; unit tests mock `MapWorkspace` (`vi.mock('./components/MapWorkspace', ...)`) and never import the real MapLibre map.
- The curtain slider is a Radix slider (`aria-label="Curtain position"`); the handle is `role="slider"` with `aria-valuenow`. Assert keyboard changes via `aria-valuenow`, not pixel positions.
- Camera sync is tested only through the mocked `MapHandle`; do not assert on real map cameras in jsdom.
- The visual audit runs against a built preview so the MapLibre worker exists.

### 5.3 Vitest/pytest invariants

**`merkleTimeline.test.ts`**

- PCG64 streams replay exactly for the same seed/stream, separate for different ones, and match the recorded reference vector (`0x7c746efb17cb295e`, `0x7ab68198ee90220a`, `0x16ba27463d243377` for `Pcg64(1234, 99)`);
- bounded integers stay in range with roughly uniform counts; shuffles are deterministic permutations; normals are finite;
- `fork(stream)` is independently reproducible;
- canonical JSON sorts keys, preserves array order and drops `undefined`;
- equal deltas share ids; labels do not hash; duplicate appends dedupe; wrong turn and oversized deltas throw;
- branching from an old node yields a shared ancestor and A/B-only deltas;
- JSON round-trip restores the DAG, tampering is rejected;
- `commitPath` is deterministic, and `commitPathPair` reports the common ancestor and A/B-only turns;
- `replayChoiceStream` is seed-deterministic; `sha256Hex('abc')` matches the known digest.

**`strategyTimeline.test.ts`**

- turn deltas are sub-2 KB and encode policy notes;
- a history commits deterministically and replays the same length;
- what-if forks are seed-deterministic, diverge for a different seed, share the expected ancestor and produce three B-only deltas;
- forking from genesis uses the supplied root year.

**`App.test.tsx`**

- toggling `Split A/B` opens the comparator region and its curtain slider, and closing it restores the map.

**Command.**

```bash
npx vitest run src/sim/merkleTimeline.test.ts src/sim/strategyTimeline.test.ts src/App.test.tsx --reporter=dot --silent
```
