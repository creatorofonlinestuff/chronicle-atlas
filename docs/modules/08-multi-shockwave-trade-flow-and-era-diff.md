# 08 · Multi-origin shockwaves, trade bottleneck flow & sovereign era diff

Production modules: `src/lib/shockwave.ts`, `src/lib/graph/tradeFlow.ts`, `src/map/polityLayer.ts`, `api/case-oracle.ts`.

Primary tests: `shockwave.test.ts`, `tradeFlow.test.ts`, `timelineKernelFixture.test.ts`, `polityLayer.test.ts`, `oracleGate.test.ts`.

Polyglot mirrors: `rust-timeline/src/lib.rs`, `tests/python/test_timeline_kernel.py`, `go-tests/timeline_kernel_test.go`.

---

## 1. Purpose and the bandwidth problem

A single shockwave answers "where did one crisis travel?". Researchers usually
face several at once - a trade collapse and a succession crisis in the same
decade - and a linear sum of amplitudes is wrong: two half-strength shocks
should not exceed certainty, and a shock that has already saturated a node
cannot be doubled by a second one.

The same graph carries a second question: where is the *capacity* limit? Trade
and treaty links are not uniform pipes. The interesting edge is the choke point
whose severing cuts the most downstream influence, which is a max-flow /
min-cut question, not a shortest-path one.

Finally, sovereign borders are a time series. Comparing two era snapshots must
answer "what appeared, what vanished, where did sovereignty change hands?"
without fetching or parsing the same GeoJSON twice, and without blocking the
map's animation frame.

Bandwidth constraints: era snapshots are up to 900 features each and are
GPL-3.0 runtime data (never bundled); the shared fixture must keep four
runtimes bit-comparable at `<= 1e-9`; the initial JS chunk stays under 180 KB
gzip, so every consumer of these modules is behind a dynamic `import()`.

## 2. Architecture and data flow

```
CausalGraph ──> propagateShockwave ──> per-source arrivals ──> saturating
             (same routine, one per source)                   superposition
                                                                │
             ┌──────────────────────────────────────────────────┘
             v
   MultiShockwaveResult { contributions[], primary, secondary, path }

CausalGraph ──> tradeEdges (TRADE_LINKED, SUZERAINTY_SHIFT, undirected)
                  │
                  ├─> Dinic max flow ──> min cut ──> per-edge impact
                  └─> widest path (max-min Dijkstra) ──> best route

BoundaryCollection (era A) ─┐
BoundaryCollection (era B) ─┴─> comparePolityEras ──> emerged / dissolved /
                                (bbox overlap)        retained / frontier /
                                                      volatile
```

The client computes bridge paths, bottleneck values, choke-point keys and
shockwave arrivals before calling `/api/case-oracle`; the server validates and
formats them only when it falls back to the archive.

## 3. Public contracts and governing equations

### 3.1 Multi-origin superposition

For source `k` with seeds `S_k`, impulse `I_k`, attenuation `λ_k`, transmission
`w_k(e)` and delay `δ_k`, the single-source arrival at node `v` is the existing
damped relaxation:

```
A_k(v) = max over paths P: S_k → v of  I_k · Π_{e∈P} w_k(e) · e^(−λ_k · span(P))
```

A staggered source loses amplitude while waiting: `A_k(v) ← A_k(v) · e^(−λ_k δ_k)`.

The combined amplitude is the noisy-OR / saturating interference:

```
A_net(v) = 1 − Π_k (1 − clamp(A_k(v), 0, 1))
```

Properties: monotone in every contribution, bounded by 1, associative, and
`A_net = 1` as soon as one source is certain. The primary source is the largest
contribution (ties keep the earliest source index); the path is the primary
source's dominant path; secondary sources are ranked by contribution then index.

### 3.2 Trade bottleneck flow

The trade network is the undirected projection of edges whose type is in
`TRADE_FLOW_TYPES` (`TRADE_LINKED`, `SUZERAINTY_SHIFT`). Each undirected edge is
represented as two directed arcs with the same capacity `c(e)`.

```
F = max_x  Σ_e x(e)          s.t. conservation at every node but s, t
                                   0 <= x(e) <= c(e)
```

Dinic's blocking-flow algorithm computes `F` in `O(V²E)`; the minimum cut is the
set of original edges from the residual-reachable source side to the sink side,
with `Σ c(e) = F` by max-flow/min-cut.

Per-edge impact prices each edge honestly:

```
impact(e) = F(G) − F(G − e)
```

The widest path maximises the minimum edge along a path:

```
B(s,t) = max over paths P: s→t of  min_{e∈P} c(e)
```

Ties resolve to the shorter path, then the lexicographically smaller node
sequence, so the route is deterministic across runtimes.

### 3.4 Sovereign era diff and succession

For feature sets `A` (earlier) and `B` (later) with bounding boxes `box(f)`:

```
emerged   = names(B) \ names(A)
dissolved = names(A) \ names(B)
retained  = names(A) ∩ names(B)
frontier  = { (a,b) : name(a) ≠ name(b), box(a) ∩ box(b) ≠ ∅ }
            aggregated by name pair, area = overlap of boxes
```

Bounding-box overlap is a deliberate cheap approximation of polygon
intersection; the UI labels it as an approximation. Volatility counts, across
consecutive era pairs, how many distinct handovers mention each name.

`successionChain(manifest, name)` orders predecessors by first year, inserts the
current polity, then successors by first year. Lineage edges are authoritative;
`suzerains` / `partsOf` fill gaps and children that name this polity are added
as successors. Cycles are impossible because the result is a bounded slice.

### 3.5 Oracle citation repair

`repairCitations` folds case, whitespace, underscores, full-width colons and
punctuation into `[CS:id]` only when the normalised id is in the allowed set.
Unresolvable tokens are left for the strict grounder. `normalizeYearClaims`
reorders reversed ranges (`1947–1757 → 1757 1947`) and expands comma-grouped
era years (`1,600 CE → 1600 CE`), but year zero, unattested years and inverted
`TRIGGERED` claims remain hard rejections.

## 4. Core reference implementation code

```ts
export function combineAmplitudes(amplitudes: readonly number[]): number {
  let remaining = 1;
  for (const value of amplitudes) {
    const clamped = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
    remaining *= 1 - clamped;
  }
  return 1 - remaining;
}

export function propagateMultiShockwave(graph, options) {
  // One independent propagateShockwave() per source, scaled by
  // exp(-lambda * delay), then combined per node with combineAmplitudes().
  // The primary path comes from the strongest contribution.
}
```

```ts
export function tradeBottleneck(graph, from, to, options = {}) {
  const edges = tradeEdges(graph, options);           // undirected capacities
  const baseline = solve({ nodeCount, source, sink, edges, index });
  const chokepoints = edges.map((edge, position) => {
    const without = solve({ ...input, edges: edges.filter((_, i) => i !== position) });
    return { ...edge, impact: baseline.maxFlow - without.maxFlow,
             minCut: baseline.minCut.has(position) };
  }).sort((a, b) => b.impact - a.impact || a.key.localeCompare(b.key));
  return { maxFlow: baseline.maxFlow, minCutCapacity, bottleneckCapacity, chokepoints };
}
```

The Rust mirror follows the same loop structure: `propagate_shockwave` per
source, `combine_amplitudes`, and a recursive Dinic DFS with copy-before-recurse
borrow discipline.

## 5. Failure modes and test invariants

- **Duplicate seeds / sources.** Two sources seeding the same node must not
  double the amplitude past 1; the fixture pins `d` to exactly 1.
- **Backward-in-time edges.** A shock never travels to an earlier event; the
  existing single-seed rule is reused unchanged per source.
- **Non-finite inputs.** `NaN` impulse or attenuation falls back to `1` / `0`;
  `NaN` capacities are rejected before the flow solve.
- **Disconnected endpoints.** Unknown or identical endpoints return zero flow,
  an empty cut and zero bottleneck rather than throwing.
- **Parallel and reverse edges.** The undirected projection deduplicates a
  symmetric pair; min-cut positions map back to the original edge index by
  `directedIndex / 2`.
- **Era data trust.** Malformed features and missing geometry are dropped;
  the diff never throws on an empty collection and never imports GPL data.
- **Citation repair cannot launder bad evidence.** A repaired token still has
  to be in the allowed set, years still have to be attested, and an inverted
  `TRIGGERED` direction is rejected after repair.
- **Cross-runtime parity.** `tests/fixtures/timeline_kernel.json` carries
  `multi_shockwave` and `trade_flow`; TypeScript, Rust, Python and Go all assert
  the same amplitudes, contributions, primary/secondary sources, paths, max
  flow, min-cut keys, bottleneck and per-edge impacts within `1e-9`.
