# AGENTS.md · chronicle-atlas

Project-specific instructions. The global AGENTS.md still applies.

## What this is

Chronicle · Atlas - a zero-login, local-first counterfactual cartography studio: React/Vite UI, Go/Python Vercel API engines, a Rust/Wasm timeline crate, and TypeScript fallbacks for every serverless or Wasm feature. Simulation figures are explicitly fictional; never present them as historical statistics.

## Commands

```bash
npm install
npm run dev        # Vite dev server
npm run typecheck  # tsc --noEmit
npm test           # Vitest (466 tests)
npm run build      # typecheck + vite build + copy MapLibre worker
npm run preview    # serve dist at http://localhost:4173
npm run test:py    # python -m pytest tests/python -q (77 tests)
npm run test:go    # go test ./go-tests/... (34 tests; needs Go)
npm run test:rust  # cargo test --manifest-path rust-timeline/Cargo.toml (9 tests; needs Rust)
```

Always run `npm run typecheck` and `npm test` before claiming a front-end change is done. The Go and Rust suites are `npm run test:go` and `npm run test:rust`; they run whenever the toolchains are on PATH (both are available in this environment), otherwise say so explicitly rather than pretending those suites ran.

## Routes

- `/` - the single-page workspace.
- `POST /api/go/sim-engine` - trade ticks/routing (`api/go/sim-engine.go`, handler `SimEngine`).
- `POST /api/go/hydro-rail-flow` - Dinic max flow (`api/go/hydro-rail-flow.go`, handler `HydroRailFlow`).
- `POST /api/go/level4-models` - Group A spatial models (`api/go/level4-models.go`, handler `Level4Engine`).
- `POST /api/py/counterfactual` - elasticity/causal chain + Sinkhorn supply transport (`api/py/counterfactual.py`, class `handler`).
- `POST /api/py/diplomacy_solver` - Nash/QRE/bargaining solver (`api/py/diplomacy_solver.py`, class `handler`).
- `POST /api/py/level4_models` - Group B cliodynamics models (`api/py/level4_models.py`, class `handler`).
- `POST /api/dispatch` - optional AI dispatch oracle with archive fallback (`api/dispatch.ts`).

## Environment variables

Optional only; the app must keep working with none set. Never commit values (`.env*` is ignored except `.env.example`):

- `GEMINI_API_KEY`
- `OPENROUTER_API_KEY`
- `OPENROUTER_MODEL`

## Deploy (Vercel)

```bash
vercel link --yes
vercel git connect
vercel --prod
vercel env add GEMINI_API_KEY
```

Verify locally first with `npm run build; npm run preview` (http://localhost:4173). `vercel.json` sets the Vite preset, `dist` output and per-runtime function timeouts. The root `go.mod` is required for file-based Go functions. Each `.go` file in `api/go/` must export a uniquely named `http.HandlerFunc`; do not add plain `.go` helper files to `api/` (shared logic belongs in the same file or a package outside `api/`). Go tests live in `go-tests/`, not in `api/go/`.

## Architecture rules

- **Local-first**: compute in TypeScript first; serverless engines are optional upgrades. The map, branch tree, dispatch and export must never depend on a network call.
- **Polyglot parity**: changing a formula in `src/sim/econ.ts`, `hydro.ts`, `diplomacy.ts`, `timeline.ts` or a Level 4 model means mirroring it in the matching Go/Python/Rust source and updating the tests in the same change.
- **Determinism**: seeded PRNGs (`mulberry32`), canonical sorted path keys, tabular iteration order. Tests assert repeated runs are byte-identical.
- **Model registry**: 34 models total - 14 in `src/sim/models.ts`, 10 Group A in `src/sim/modelsSpatial.ts`, 10 Group B in `src/sim/modelsCliodynamics.ts`. `src/sim/modelIndex.ts` composes `ALL_MODELS`/`MODEL_BY_ID_ALL`; the UI must read that index, never a partial registry. Every model keeps an exact equation string, an interpretation and a variable legend.
- **Scenarios** live in `src/data/scenarios.ts`; every `hubWealth`/`corridorCapacity` key must reference an existing hub/corridor id - unknown ids are silently ignored by the simulator, which hides typos.
- **Styling** is the single hand-written `src/styles.css` (no Tailwind). Preserve the parchment/burgundy palette and editorial type scale; dark command surfaces use the `.dark-panel` scope.
- **Persistence** goes through `src/lib/resilientStorage.ts` + `src/lib/session.ts`. Saved envelopes are versioned and validated field by field - bump the version when `SessionSnapshot` changes and extend `parseSession`. Never trust stored data.
- **Ephemeral overlays**: shocks (`src/lib/shocks.ts`) and strategy policies (`src/sim/strategy.ts`) transform scenario copies and are intentionally never written to `SessionSnapshot`; never mutate the base scenario.
- **Capture archive**: `docs/assets/` and `docs/visual-audit/` are append-only (add captures, never delete) and are recorded in `docs/visual-audit.md`. The broadsheet builder (`src/lib/broadsheet.ts`) must pass every user-derived string through `escapeXml`.

## Gotchas

- All `.go` files in `api/go/` share one package: handler and helper names must be unique across files.
- `api/dispatch.ts` declares `process` locally because `@types/node` is intentionally not installed.
- Vitest runs jsdom with `maplibre-gl` mocked in `src/App.test.tsx`; do not import the real map in unit tests.
- Range inputs are asserted as strings: `toHaveValue('1560')`.
- `npm run build` also runs `scripts/copy-maplibre-worker.mjs`; the MapLibre worker must be copied into `dist` for the map to work in preview.
- `npm run audit:visual` drives the Playwright capture script (`scripts/visual-audit.mjs`).

## Module blueprints

`docs/modules/` holds code-complete blueprints for the simulation, graph, retrieval and persistence cores; `docs/modules/README.md` indexes them. Every blueprint follows the same five sections: purpose and bandwidth problem, architecture and data flow, public contracts and governing equations, core reference implementation code, and failure modes plus test invariants. When a module's public contract or formula changes, update its blueprint in the same change.

## Current test tallies

Vitest 703, pytest 89, Go 42, Rust 20. Playwright E2E 18 (`npm run test:e2e`).

## Phase 7 additions

- **Multi-origin shockwave superposition** (`src/lib/shockwave.ts::propagateMultiShockwave`) - independent sources propagate with their own attenuation, transmission and staggered delay, then interfere via the saturating rule `A_net = 1 - Π(1 - clamp(A_k, 0, 1))`. Each arrival records its per-source contributions, dominant path, primary source and ranked secondary sources. Mirrored in `rust-timeline/src/lib.rs` (`propagate_multi_shockwave`), Python and Go against the extended `multi_shockwave` fixture (<= 1e-9).
- **Trade/treaty bottleneck flow** (`src/lib/graph/tradeFlow.ts`) - undirected capacitated projection of TRADE_LINKED and SUZERAINTY_SHIFT edges; Dinic max flow recovers the minimum cut, every edge is priced by the flow lost when severed, and a deterministic widest path gives the single best route. The comparison view lists the strongest choke points with the same sever/restore controls used by the counterfactual lens. Parity checked in all four runtimes against the `trade_flow` fixture.
- **Second shockwave origin in deep links** (`src/lib/deepLink.ts`) - `?shock2=` round-trips beside `?shock=`, validated against known case ids and dropped when equal to the primary or when no primary exists.
- **Sovereign border volatility** (`src/map/polityLayer.ts::comparePolityEras`) - runtime diff of two LRU-cached era snapshots into emerged, dissolved and retained polities plus bounding-box frontier overlaps and a repeated-handover ranking across a longer era history. The map inspector compares against the previous compiled era on demand and shows the diff.
- **Chronological succession chain** (`successionChain`) - predecessor -> current -> successor steps from lineage edges, suzerains and partOf links, rendered in the polity inspector with localized relation labels.
- **Oracle citation auto-repair** (`api/case-oracle.ts::repairCitations`) - case, whitespace, underscore, full-width colon and punctuation drift are normalised into canonical `[CS:id]` before pruning; year ranges are reordered and comma-grouped era years expanded, while year zero, unattested years and inverted TRIGGERED directions remain hard rejections.
- **Deterministic archive enrichment** (`enrichArchiveAnswer`) - when providers time out or the source is `archive`, the response carries a bounded, validated summary of bridge paths, trade bottleneck, choke points and shockwave arrivals computed from the local graph; the client sends those exact metrics with the oracle request.
- **Mobile ergonomics** (`src/styles.css`) - `100dvh`, `env(safe-area-inset-*)` and a 480 px breakpoint keep drawers, the polity card and the scrubber clear of the iOS home indicator and Android navigation bars; search and deep-link inputs are 16 px so iOS Safari never zooms on focus.
- **Permanent E2E coverage** (`e2e/phase7-superposition-and-bottleneck.spec.ts`) - two-origin superposition, severing a trade choke point, `?severed=&shock=&shock2=&lang=` round-trip, plus the 5-locale x 3-viewport (1440x900, 390x844, 360x800) Axe and zero-overflow matrix.
- **Worker-safe test runs** - full Vitest suites run with `--maxWorkers=2` on shared desktops so parallel jsdom workers never starve the machine.

## Phase 6 additions

- **Compute-timed performance gate** (`scripts/perf-audit.mjs`) - rAF callbacks and input dispatch are timed directly, so the gate asserts main-thread work median < 2 ms and p99 < 8 ms alongside wall-clock median <= 16.7 ms and 0 MB heap growth. All nine passes (2,000 / 5,000 / 10,000 events x 3) recorded work median 0.2-0.3 ms and p99 <= 0.8 ms, immune to host preemption. The Wasm adapter caches its typed-array views and reuses one result object per query.
- **Damped temporal shockwave** (`src/lib/shockwave.ts`) - bounded relaxation over forward-in-time edges with per-type transmission and exp(-lambda*dt) attenuation; integrates with counterfactual severing. Mirrored in Rust (`propagate_shockwave`), Python and Go against the shared `shockwave` fixture (<= 1e-9). The comparison view exposes the seed selector, arrival/amplitude table and ripple tracing.
- **Five-locale i18n + RTL** (`src/i18n/`) - en/hi/es/fr/ar dictionaries with a zero-missing-key gate, `dir` switching, and logical CSS properties. Playwright verifies 0 px horizontal overflow and 0 Axe violations for every locale at 1440x900 and 390x844.
- **Full-state deep links** (`src/lib/deepLink.ts`) - `?severed=` edge keys, `?shock=` seed and `?lang=` round-trip with the existing year/pair/edges/camera parameters while preserving unknown parameters like `?stress=`.
- **Lazy cartographic exporter** (`src/lib/cartoExport.ts`, `ExportDrawer`) - stable JSON dossier, escaped BibTeX entry and a browser-composited PNG map snapshot with year, polity legend and GPL-3.0 attribution watermark.
- **Permanent E2E suite** (`e2e/`, `playwright.config.ts`) - `@playwright/test` + `@axe-core/playwright` wired as `npm run test:e2e`; polity/counterfactual inspection, shockwave/deep-link restoration and the locale/RTL/Axe matrix.

## Phase 5 additions

- **Packed Wasm spatial index** (`rust-timeline/src/lib.rs`) - CSR grid, per-event importance and a fused `scrub_frame(year, bbox, zoom)` with zoom-adaptive LOD decluttering into per-cell cluster counts. Release measurement: 0.0078 ms/query for 10,000 events (budget 0.025 ms). `?stress=` now caps at 10,000 and `audit:perf` covers 2,000 / 5,000 / 10,000.
- **Polity lineage** (`src/map/polityLayer.ts`, `public/data/polities/`) - a GPL-3.0 lineage manifest derived at build time from the era snapshots, runtime-fetched and validated. Clicking the map with historical borders resolves the contemporaneous polity, sovereign lineage, border-precision confidence and nearest dated toponym in the map's inspector card; vassal/disputed boundaries get their own dashed layer.
- **Counterfactual lens** (`src/lib/counterfactual.ts`) - sever edges or nodes and re-derive reachability, orphaned components, bridge criticality and Brandes betweenness shift, with amber dashed broken-cascade tracing on the map. Reachability and criticality are mirrored in Rust, Python and Go against the shared fixture.
- **Phase 5 i18n** (`src/i18n/`) - typed en/hi dictionaries with a zero-missing-key test; `?lang=` is validated and the Case Oracle prompt honours the active locale while keeping citation pruning unchanged.
- **Probe provisioning** - `ORACLE_PROBE_SECRET` is configured as a Vercel production Secret (48 random characters, never committed). Live checks: wrong secret 404, valid secret 200 with provider diagnostics and a <256-token budget, over-budget 400, no secret in headers or body.

## Phase 4 additions

- **Oracle gate** (`api/case-oracle.ts`, `tests/api/`) - the serverless function is self-contained because Vercel only bundles modules inside `api/`; grounding, causal-direction checks, probe authorization, provider payload parsing/repair, retry policy, circuit breakers and header accounting are exported and unit-tested. The runtime injects `crypto.timingSafeEqual` for the stealth probe (`X-Oracle-Probe`, `ORACLE_PROBE_SECRET` >= 32 chars, always 404 when unauthorized).
- **Era memory LRU** (`src/lib/eraBoundaries.ts`) - the six most recent parsed era collections are reused by reference; `MapWorkspace` gates `GeoJSONSource.setData()` on era transitions only, coalesced through one animation frame with an epoch token. The Wasm kernel gained the fused `scrub_frame(year, bbox)` entry point.
- **Lightweight case index** (`src/data/caseStudyIndex.ts`) - the shell, map pins and deep links use a small index; the 38 KB dossier corpus loads only with the lazy case studio or on demand. Panels, the map and the model lens are code-split; `npm run check:graph` enforces initial gzipped JS < 180 KB and Wasm < 100 KB.
- **Shareable deep links** (`src/lib/deepLink.ts`) - `?a=&b=&year=&edges=&lon=&lat=&zoom=` is validated, clamped and merged without dropping unknown parameters such as `?stress=`.
- **Graph analytics** (`src/lib/causalGraph.ts`) - Brandes betweenness, bridge detection and edge-type-filtered weighted shortest paths, surfaced by the comparison matrix and the animated causal-trace map overlay.
- **GPL-3.0 data boundary** - `DataAttribution` documents the pinned upstream commit (`2bc211ee…`), the era data license and its separation from application source; `check:graph` fails on any static import or `include_str!` of `public/data/eras/`.

## Level 7 additions

- **Lanchester PDE** (`src/sim/lanchesterPde.ts`) - explicit FTCS 2D solver for square/linear attrition with a spatial front kernel, supply diffusion, CFL clamping and audited invariants (non-negativity, booked-loss mass balance, supply balance). `battlefieldFromHubs` seeds the Grand Strategy Attrition panel.
- **Strategic commander** (`src/sim/gameTheoryAi.ts`) - logit QRE fixed point, MCTS-UCB1 search under fog-of-war observation noise, posture classification and maximum-likelihood λ calibration. The Python mirror `calibrate_logit_lambda` lives in `api/py/diplomacy_solver.py`; the existing `/api/py/diplomacy_solver` route accepts an optional `observations: {utilities, counts}` field. Both engines return λ = 1.25 for the shared fixture, so keep them in step.
- **PCG64 + Merkle-DAG** (`src/sim/merkleTimeline.ts`) - bit-exact PCG XSL RR 128/64 via BigInt, canonical JSON, SHA-256 content-addressed timeline nodes with turn deltas capped below 2 KB, branch forking/comparison and validated JSON round-trips. `commitPath`/`commitPathPair` power the SplitComparator Merkle card.
- **CSR theater graph** (`src/lib/graph/csrTheater.ts`) - typed-array CSR adjacency (offsets, targets, weights, corridor indices plus per-corridor side tables) with >75% payload reduction versus the JSON scenario, and an immutable succinct `BitVector` (O(1) `rank1`, indexed `select`) for O(1) encirclement checks and supply-cut BFS.
- **Semantic archive index** (`src/lib/semanticIndex.ts`) - 64-bit SimHash (BigInt) prefilter plus product-quantised hashed embeddings with ADC lookup; `SourceDrawer` cross-references folios fully offline.
- **Campaign persistence** (`src/lib/sync/campaignStore.ts` + `strategyCampaign.ts`) - LWW-register delta CRDT with validated envelopes, an IndexedDB backend and localStorage/memory fallbacks. The app restores the Long Game synchronously and mirrors it durably; `parseStoredStrategy` validates every field.
- **UI** - Grand Strategy gained Attrition/Commander/Timeline tabs (Lanchester curves and supply gauges, QRE/MCTS counsel, Merkle what-if forks); SplitComparator shows the A/B Merkle diff; new primitives `ui/card.tsx`, `ui/scroll-area.tsx` and `ui/resizable.tsx` follow the shadcn pattern without adding Tailwind or new dependencies.

## Level 8 additions

- **Sinkhorn supply transport** (`src/sim/supplyTransport.ts`) - entropic optimal transport with a dummy unmet/surplus row and column, optional over-relaxation, bottleneck alerts and corridor-routed flows (`supplyReport`). Mirrored in `api/py/counterfactual.py` as `sinkhorn_transport` (optional `transport` field on the existing route); the shared fixture pins both engines to the same plan.
- **Kalman reconnaissance** (`src/sim/reconKalman.ts`) - 4D constant-velocity filter with Joseph-form updates, chi-square confidence ellipses, Mahalanobis gating and Bayesian decoy posteriors. Recon actions (`applyReconAction`) and archival folios (`fuseArchivalSource`) feed the same session.
- **Scenario packs** (`src/sim/scenarioCodec.ts`) - Elias-Fano coded hub indices, varint fields and a binary Merkle-DAG root; packs are canonicalised and capped at 3 KB. `ScenarioBuilder` edits forces, depots and victory conditions and exports/imports share codes.
- **Map and panel wiring** - `MapWorkspace` draws OT supply flow lines, the recon confidence ellipse and sandbox depot markers; the Layers popover toggles Supply/Recon. `GrandStrategy` gained a Logistics tab (transport table, alerts, recon actions, sandbox entry), `SourceDrawer` can fuse a folio into the recon estimate, and `ArchiveSheet` forwards that callback.

## Level 9 additions

- **Diplomacy bargaining** (`src/sim/diplomacyBargaining.ts`) - Nash and Kalai-Smorodinsky solutions over a Pareto frontier, plus a coalition solver with defection thresholds fed by live Lanchester casualty asymmetry, Sinkhorn bottlenecks and grand-strategy resolve. Mirrored in `api/py/diplomacy_solver.py` (`pareto_frontier`, `nash_bargaining`, `kalai_smorodinsky`; optional `bargaining` field on the existing route). The GrandStrategy Logistics tab shows the treaty desk.
- **Multi-era campaigns** (`src/data/eraScenarios.ts`, `src/sim/eraCampaigns.ts`) - three complete scenarios (1560s Mughal-Rajput, 1760s Deccan-Maratha, 1914 rail mobilization) with distinct terrain-friction tensors, supply-capacity multipliers and archival corpora. They are registered in `SCENARIOS`; the Era & Timeline sheet switches between them and `supplyReport` receives the era friction/capacity.
- **Blueprint 06** - `docs/modules/06-diplomacy-and-multi-era.md` documents the contracts, equations, code and invariants for both modules.

## Level 10 additions

- **Max-flow / min-cut** (`src/lib/graph/maxFlow.ts`) - Dinic blocking flow and Edmonds-Karp, residual min-cut recovery, validated capacities. `supplyNetworkDiagnostics` in `supplyTransport.ts` turns the theater into source → depots → corridors → sectors → sink and reports throughput and the cut corridors.
- **Anisotropic friction tensor** (`src/lib/graph/frictionTensor.ts`) - SPD 2x2 tensor field `G(x,y)`, Sylvester validation, Cholesky/eigen decomposition, geodesic length `∫√(γ̇ᵀGγ̇)ds` by midpoint quadrature, metric ellipse and per-corridor anisotropy factors. Each era campaign carries its own tensor; `eraSupplyOptions` feeds the factors to the Sinkhorn allocator.
- **Bargaining and coalition stability** (`src/sim/diplomacyBargaining.ts`) - weighted Nash `argmax Π(u_i − d_i)^α_i`, exact Shapley values, core blocking-coalition checks and an exact nucleolus for ≤4 players by lexicographic vertex enumeration. The treaty desk shows the Shapley split, core status, nucleolus and weighted Nash point. Python mirror: `weighted_nash_bargaining` in `api/py/diplomacy_solver.py`.
- **Native verification** - Go (`go vet ./... && go test ./...`) and Rust (`cargo test`) run locally alongside Vitest and pytest.

## Level 11 additions

- **Particle-filter fog of war** (`src/sim/particleFilter.ts`) - SIR particle filter with Gaussian random-walk prediction, likelihood weighting, systematic resampling on ESS collapse, and Shannon entropy over a gridded posterior. The entropy cells are painted on the MapLibre canvas as a heatmap (`fog-heatmap` source) and toggled from Layers › Fog; GrandStrategy shows H, ESS, resamples and spread.
- **Stackelberg network interdiction** (`src/lib/graph/networkInterdiction.ts`) - `min_y max_x Flow(x)` over grouped assets under a finite budget, solved by greedy warm start plus exact subset search with an honest `optimal` flag. `supplyFlowNetwork` and `supplyInterdictionReport` in `supplyTransport.ts` power the Logistics › Interdiction desk. Go mirror: `SolveInterdiction` in `api/go/hydro-rail-flow.go` (optional `interdiction` request field).
- **Information-set MCTS** (`src/sim/informationSetMcts.ts`) - UCB1 selection over information-set nodes, world determinization, and Kalai-Smorodinsky rollout scoring over the traced Pareto frontier. The treaty game hides frontier resolve/need behind noisy responses; the Commander tab runs it via `treatyReport`.
- **Polyglot parity** - `api/py/strategic_ai.py` mirrors the deterministic likelihood, entropy, ESS, systematic-resample and KS utility formulas; `rust-timeline/src/lib.rs` mirrors entropy and ESS. Shared fixtures pin all engines.
- **Blueprint 07** - `docs/modules/07-fog-interdiction-and-is-mcts.md` documents the contracts, equations, code and invariants.
