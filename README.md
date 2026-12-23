# Chronicle · Atlas

**An interactive historical, geopolitical, hydrological and infrastructure "what-if" simulation studio.**

Open the app and you are on a full-screen archival map of the subcontinent. Choose a timeline, scrub through centuries, fork real history at decision points, and watch trade routes, prosperity rings, river basins, borders and newspaper dispatches re-draw themselves. No login, no API key required.

Built as a polyglot application: TypeScript/React (UI), Go (network engines), Rust/Wasm (timeline diff + spatial influence), Python (counterfactuals + diplomacy), with TypeScript fallbacks so every feature works even when a serverless runtime or toolchain is absent.

**Live:** https://chronicle-atlas.vercel.app · **Source:** https://github.com/creatorofonlinestuff/chronicle-atlas

---

## What it does

- **Four playable timelines**
  1. **Grand Trunk Road & Subcontinental Trade** (1540–1850) — caravanserais, river ports, tariff policy, the railway question.
  2. **1947 Indus Basin & Railway Partition** (1940–1980) — alternate Radcliffe lines, canal water, the Indus Waters Treaty, the eastern crisis.
  3. **Indian Expressways & Industrial Corridors** (1991–2035) — liberalisation, the Golden Quadrilateral, DMIC, Himalayan access, semiconductors.
  4. **Custom Sandbox** (2025–2075) — click the map to found hubs, draw rail/road/river/canal corridors between them, then simulate fifty years.
- **Interactive timeline** with a year scrubber, 1x–10x playback, event ticks, decision diamonds, live Fiedler λ₂ and Turchin PSI sparklines, and keyboard control (`Space`, `←`/`→`, `G`, `B`, `Esc`).
- **Animated replay layers**: flowing trade particles along routed corridors, SIR-V epidemic diffusion fronts, and Dijkstra–A* monsoon isochrones overlaid on the MapLibre canvas during playback.
- **What-if shock injector**: in shock mode, click any hub or corridor to stage *Monsoon Failure*, *Port Blockade*, *Silver Influx* or *Garrison Buildup*; a preview ranks the five models that move most before you inject it.
- **Archival broadsheet export**: one click captures the live map, reality divergence `D_JS`, the dispatch and the metric ledger into a printable, self-contained SVG editorial card.
- **Branching tree** of every fork you take, with one-click jumps between parallel timelines and side-by-side branch comparison.
- **Zero-cost cartography**: MapLibre GL JS over OpenFreeMap vector tiles and a custom parchment style. No Google Maps keys.
- **Map overlays**: animated trade arcs, prosperity rings, weighted Voronoi spheres of influence, basin rivers, decision pins, camera fly-to, and a dotted **historical ghost overlay** of the recorded timeline beneath your branch.
- **War Room**: reality diff (alternate vs recorded metrics), divergence hash, GDP/risk sparklines, monsoon failure/flood toggles, barrage construction, rail gauge rerouting, max-flow hydrology report, and a Nash-equilibrium diplomacy board with imposable policies.
- **Bayesian fog of war**: a 240-particle SIR filter fuses recon and archival bearings, resamples when ESS collapses, and paints the Shannon entropy heatmap directly on the MapLibre canvas (toggle it in Layers › Fog).
- **Stackelberg interdiction desk**: grouped naval/air assets sever enemy supply corridors under a finite blockade budget; the solver proves optimality or reports a bounded search honestly.
- **Information-set MCTS commander**: treaty decisions under hidden frontier resolve, using UCB1 over information sets and Kalai–Smorodinsky rollout utilities.
- **Archival dossiers** for every city: simulated census, GDP index, throughput, corridor utilisation, and commodity quotations.
- **Procedural dispatch engine**: every alternate branch can generate a period newspaper front page and a secret diplomatic cable. If `GEMINI_API_KEY` or `OPENROUTER_API_KEY` is configured, `/api/dispatch` can rewrite it through the oracle; otherwise the deterministic archive edition stands.
- **Share & export**: the URL always encodes your exact branch; export a JSON snapshot or a Markdown Chronicle Report.
- **Self-healing local persistence**: branches, sandbox hubs/corridors, hydrology settings and map camera are autosaved to a versioned `localStorage` envelope. Corrupt, stale-version or unreadable entries are discarded and rebuilt instead of crashing the app; an in-memory fallback keeps working when storage is blocked.
- **Thirty-four-model math inspector**: every metric carries a medallion that opens the exact equation, variable legend and analytical interpretation. The War Room's Models tab evaluates all thirty-four against the live branch.
- **Thirty case studies, 2600 BCE – 1991 CE**: a schema-validated comparative atlas with a global timeline, theme filters, clustered map pins, four-tab analysis (causes, consequences, historiography, meanwhile), validated Wikipedia/Wikidata/Commons dossiers, and a citation-grounded historian with a deterministic offline fallback.
- **Analytical studios**: a **File Analyzer** (PDF/TXT/MD/CSV/GeoJSON → TF-IDF/BM25 salience, lexical drift, place/year graph, scenario seed), **Chronicle Notes** (concept-graph centrality, Shannon density, causal-claim consistency checks), and a **Custom Topic Studio** that synthesises hubs, corridors, basins, factions and forks for any era or geography from a built-in world gazetteer.
- **Oracle grounding**: when the AI oracle rewrites a dispatch, it is briefed on the sharpest diverging model values and the grounding is shown as chips on the filed edition.

All numbers are **fictional simulation outputs**, not historical statistics or forecasts.

---

## Thirty-four models

| # | Model | Where it runs |
| --- | --- | --- |
| 1 | Tinbergen gravity trade with tariff and border friction | Go `sim-engine` · TS fallback |
| 2 | Dinic max-flow / min-cut supply-chain bottlenecks | Go `hydro-rail-flow` · TS fallback |
| 3 | Krugman core–periphery agglomeration ODE | Go `sim-engine` · TS fallback |
| 4 | Horton–Strahler basins + Muskingum monsoon routing | Go `hydro-rail-flow` · TS fallback |
| 5 | Quantal Response Equilibrium + Nash treaty payoffs | Python `diplomacy_solver` · TS fallback |
| 6 | Turchin cliometric Political Stress Index | Python `counterfactual` · TS fallback |
| 7 | Richardson arms-race eigenvalue stability | Python `diplomacy_solver` · TS fallback |
| 8 | Schelling tipping point / Fisher–KPP diffusion | Python `counterfactual` · TS fallback |
| 9 | Solow–Swan infrastructure growth and TFP | TypeScript |
| 10 | SEIR famine / epidemic shock propagation | TypeScript |
| 11 | Power-weighted multiplicative Voronoi influence | TypeScript (+ Rust/Wasm crate) |
| 12 | Great-circle geodesic and elevated Bézier arcs | TypeScript |
| 13 | KL timeline divergence and causal attribution | TypeScript |
| 14 | Monte Carlo shock sensitivity bands (100 runs) | TypeScript |

The Level 4 expansion adds twenty more models, bringing the registry to 34:

**Group A · spatial networks, geopolitics and economic flows (Go + TS fallback)** in `api/go/level4-models.go`:
Sinkhorn–Knopp entropic optimal transport · Gomory–Hu cut tree · spectral Fiedler connectivity · Katz/eigenvector centrality · RK4 Richardson arms race · Moran's I · Huff market capture · Cournot–Bertrand oligopoly · percolation resilience · time-dependent A* isochrones.

**Group B · climate, demography, cliodynamics and information (Python + TS fallback)** in `api/py/level4_models.py`:
Turchin SDT stress ODE · Stommel monsoon hysteresis · Malthus–Boserup carrying capacity · SIR-V metapopulation · Hawkes insurgency cascades · HMM regime switching (Viterbi + Baum–Welch) · Jensen–Shannon divergence + NCD · Leontief multipliers · Lotka–Volterra piracy cycles · PageRank/RWR knowledge diffusion.

The canonical TypeScript implementations live in `src/sim/models.ts`, `src/sim/modelsSpatial.ts` and `src/sim/modelsCliodynamics.ts`, combined by `src/sim/modelIndex.ts`; Go and Python mirror their groups in the serverless engines, and `rust-timeline/` mirrors the hash and Voronoi kernels for Wasm.

---

## Thirty case studies

The comparative atlas in `src/data/caseStudiesData.ts` ships all thirty studies
required by the brief, from Indus urban planning (2600 BCE) to the Berlin Wall and
the dissolution of the Soviet bloc (1989–1991). It is a first-class module, not a
list of title/year stubs.

- **Schema** (`src/data/caseStudies.ts`): signed BCE/CE spans with an anchor year,
  a validated coordinate, historical and modern place names, a polity id, themes,
  structural causes, an immediate trigger, first- and second-order consequences,
  primary evidence (quote, artifact or source summary), two or more competing
  historiographical interpretations, and at least two distinct "Meanwhile in…"
  regions. `validateCaseStudies` checks every field, unique ids/orders, span
  ordering, anchor containment, coordinates and cross-references.
- **No year zero**: `parseHistoricalYear` accepts `2600 BCE`, `c. 1200 BCE`,
  `1324 CE`, signed integers and bare years, rejects zero/garbage, and
  `formatHistoricalSpan` shares era suffixes only when the whole span is BCE or CE.
- **Timeline & map**: the Cases sheet has a 2600 BCE–1991 CE scrubber with
  year/decade precision, era bookmarks, theme chips, and a three-lane tick layout
  so dense centuries do not collapse into one blob. On the map the thirty pins are
  a clustered MapLibre GeoJSON source; cluster clicks expand the zoom, point
  clicks open the case sheet.
- **Historical borders**: bundled era polity snapshots load first
  (`src/lib/eraBoundaries.ts`, generated by `npm run build:eras` into
  `public/data/eras/`), then dated OpenHistoricalMap outlines
  (`src/lib/historicalBoundaries.ts`), then an optional CShapes/Pleiades/AWMC
  snapshot if one is dropped into `public/data/`. Every coordinate is validated,
  every file is schema-checked, and undated OHM features are rejected by design.
  When all layers are empty the overlay stays blank while the base style's modern
  boundaries are hidden: no modern border is ever substituted for a historical
  one. The source is historical-basemaps (GPL-3.0, attributed; approximate
  world-scale polygons, not survey boundaries). The data is isolated under
  `public/data/eras/` with its own LICENSE, README and a pinned upstream commit
  (`2bc211ee…`), and no GPL code lives in `src/`. The UI shows the exact era year
  and the polity at the selected coordinate.
- **Cartographic precision & toponyms**: the era builder preserves `NAME`,
  `SUBJECTO` (suzerain), `PARTOF` (cultural sphere) and `BORDERPRECISION`.
  MapLibre draws solid treaty lines for precision 3, dashed moderate lines for 2,
  and a wide feathered low-opacity frontier for 1, with hover popups reading
  *Polity → Suzerain → Cultural sphere*. A dated settlement layer combines the
  70 dated upstream places with the curated toponym gazetteer
  (Byzantion → Constantinople → Istanbul, Pataliputra → Patna), merging
  co-located names into one marker and filtering strictly by the active year.
- **Rust/Wasm timeline kernel**: `rust-timeline/` now exports a zero-copy
  spatiotemporal index alongside the hash and Voronoi kernels. JS receives
  `Float64Array` views into WebAssembly linear memory for inputs and
  `Uint32Array` views for results; Rust builds a preallocated interval segment
  tree plus a spatial grid and performs queries without heap allocation during
  scrubbing. `npm run build:wasm` compiles it into `public/wasm/`, and the Cases
  timeline uses it when `VITE_WASM_TIMELINE=1`, with a tested TypeScript fallback
  (`src/lib/wasmTimeline.ts`). Native release measurement: **0.0068 ms per query
  over 2,000 events**. The chip shows `Rust/Wasm` or `TS fallback`.
- **Compare two cases**: the Cases sheet has a split comparative synthesis with
  two selectors, then a matrix of elapsed historical years (no year zero),
  inclusive temporal overlap, great-circle distance, polity continuity and a
  bounded 0–100 structural-parallelism heuristic (`src/lib/caseComparison.ts`).
  A typed causal graph (`src/lib/causalGraph.ts`) adds direct edges and
  shortest typed paths, validates acyclic causality over asymmetric edge types,
  and feeds great-circle influence arcs on the map.
- **Open knowledge** (`src/lib/historicalKnowledge.ts`): Wikipedia REST,
  Wikidata's MediaWiki/SPARQL endpoints and Wikimedia Commons image metadata are
  fetched only on request, parsed defensively, coordinate-checked against the
  curated point, attributed, and cached in `localStorage` for a week. A failed
  image renders an editorial fallback card.
- **AI Historian** (`src/lib/historian.ts`, `api/case-oracle.ts`): the
  deterministic answer is composed only from the dossier. If the optional oracle
  is enabled, its answer is accepted only when every year-like number and every
  `[CS:id]` citation is traceable to the supplied context; otherwise the archive
  answer is shown with the rejection reason. The server cascades through
  Gemini → OpenAI → Mistral → OpenRouter, retries once per provider with a
  corrective prompt when grounding fails, skips providers whose best-effort
  circuit breaker is open, and returns the archive note when no provider key is
  configured. `X-Oracle-*` diagnostic headers report the configured providers,
  open breakers and final source. `VITE_ORACLE_ENABLED=1` opts into the route.
- **2,000-event stress mode**: `?stress=2000` seeds 2,000 deterministic synthetic
  events into the clustered map source and the timeline's canvas stress band.
  `npm run audit:perf` drives Chromium through 80 timeline scrubs and writes
  `docs/performance-audit.json`. Current measured result: **16.7 ms median frame
  time (59.9 FPS), p95 16.7 ms, worst 16.8 ms, 0/80 long frames and 0.0 MB heap
  delta** after forced GC, with the Rust/Wasm engine active.

`src/data/caseStudies.test.ts`, `src/lib/historicalKnowledge.test.ts`,
`src/lib/historicalBoundaries.test.ts`, `src/lib/eraBoundaries.test.ts`,
`src/lib/wasmTimeline.test.ts`, `src/lib/caseComparison.test.ts`,
`src/lib/causalGraph.test.ts`, `src/lib/geo.test.ts`,
`src/lib/historicalPlaces.test.ts`, `src/lib/stressBenchmark.test.ts` and
`src/lib/historian.test.ts` cover the corpus, BCE/CE parsing, coordinate guards,
GeoJSON validation, bundled-era selection and caching, zero-copy Wasm/TypeScript
parity, great-circle arcs, comparison synthesis, causal DAG validation, toponym
merging, frame statistics and citation grounding. A shared JSON fixture
(`tests/fixtures/timeline_kernel.json`) is consumed by the Rust, TypeScript,
Python and Go suites, asserting identical interval queries, lane packing, the
π ratio and point-in-polygon results in all four runtimes.

---

## Architecture

| Layer | Language | Location | Role | TS fallback |
| --- | --- | --- | --- | --- |
| UI | TypeScript + React + Vite | `src/` | Map workspace, timeline, drawers, dispatch, war room | — |
| Trade ticks & Dijkstra routing | Go | `api/go/sim-engine.go` | Multi-decade socio-economic ticks, shortest-path trade routing, bottleneck stress, fast-fail validation | `src/sim/econ.ts` |
| Hydrology & rail flow | Go | `api/go/hydro-rail-flow.go` | Dinic max-flow over monsoon basins, canals and rail links; conservation checks | `src/sim/hydro.ts` |
| Timeline diff, interval queries & Voronoi | Rust → Wasm | `rust-timeline/` | Rolling timeline hashes, branch divergence, BCE/CE interval queries, lane clustering, weighted Voronoi area solver | `src/sim/timeline.ts`, `src/lib/wasmTimeline.ts`, `src/sim/voronoi.ts` |
| Counterfactual economics | Python | `api/py/counterfactual.py` | Trade elasticity, urbanisation curves, causal chains, Turchin PSI, Fisher–KPP | `src/sim/econ.ts`, `src/sim/models.ts` |
| Diplomacy solver | Python | `api/py/diplomacy_solver.py` | Payoff matrices, best-response Nash, blocs, QRE, Richardson stability | `src/sim/diplomacy.ts`, `src/sim/models.ts` |
| Strategic AI parity | Python / Go / Rust | `api/py/strategic_ai.py`, `api/go/hydro-rail-flow.go`, `rust-timeline/` | Fog weights, entropy, ESS, systematic resampling, KS utility, Stackelberg interdiction | `src/sim/particleFilter.ts`, `src/lib/graph/networkInterdiction.ts`, `src/sim/informationSetMcts.ts` |
| AI/archival dispatch | TypeScript | `api/dispatch.ts` | Optional Gemini/OpenRouter oracle + archive fallback | `src/sim/dispatch.ts` |
| Group A models | Go | `api/go/level4-models.go` | Sinkhorn, Gomory–Hu, Fiedler, Katz, RK4, Moran, Huff, Cournot, percolation, A* | `src/sim/modelsSpatial.ts` |
| Group B models | Python | `api/py/level4_models.py` | SDT PSI, Stommel, Malthus–Boserup, SIR-V, Hawkes, HMM, JS/NCD, Leontief, Lotka–Volterra, PageRank | `src/sim/modelsCliodynamics.ts` |
| Model registry | TypeScript | `src/sim/models.ts`, `models4.ts`, `modelIndex.ts` | Exact equations, interpretations and live evaluation of all 34 | — |
| Document analysis | TypeScript | `src/lib/fileAnalyzer.ts` | PDF/text/CSV/GeoJSON extraction, salience, drift, seed forging | — |
| Notes & topics | TypeScript | `src/lib/notes.ts`, `src/lib/topicStudio.ts` | Concept graphs, claim checks, world synthesis | — |
| Resilient local state | TypeScript | `src/lib/resilientStorage.ts`, `src/lib/session.ts` | Versioned, self-healing session + custom-world persistence | — |

The front end always computes local results first, then upgrades to a deployed engine's response when it is reachable. Engine chips in the War Room show which runtimes answered (`Go`, `Python`, `Rust/Wasm`) versus `TS fallback`.

### API routes

| Route | Method | Runtime | Purpose |
| --- | --- | --- | --- |
| `/api/go/sim-engine` | POST | Go | Validate a trade graph and return corridor flows / peak utilisation |
| `/api/go/hydro-rail-flow` | POST | Go | Solve max flow for a basin–canal–rail network |
| `/api/py/counterfactual` | POST | Python | Elasticity, urbanisation curve, causal chain |
| `/api/py/diplomacy_solver` | POST | Python | Payoff utilities, best-response equilibrium, blocs |
| `/api/py/strategic_ai` | POST | Python | Fog weights, entropy, ESS, resampling indices, KS utility |
| `/api/go/level4-models` | POST | Go | Ten spatial-network models over a hub/corridor payload |
| `/api/py/level4_models` | POST | Python | Ten cliodynamics, climate, demographic and information models |
| `/api/dispatch` | POST | Node/TS | Optional AI newspaper/cable rewrite, archive fallback |
| `/api/case-oracle` | POST | Node/TS | Optional grounded case-study historian; the client validates years/citations and falls back deterministically |

Go functions are file-based Vercel Functions: each `.go` file exports a uniquely named `http.HandlerFunc` (`SimEngine`, `HydroRailFlow`) and shares the root `go.mod`. Python functions use `BaseHTTPRequestHandler` classes named `handler`.

---

## Local development

```bash
npm install
npm run dev          # Vite dev server
npm run typecheck    # tsc --noEmit
npm run build        # typecheck + production bundle
```

For the serverless routes locally, use `vercel dev` (requires the Vercel CLI and a linked project), or simply rely on the TypeScript fallbacks in `npm run dev`.

### Environment variables

The app is zero-key by design. Optional variables (see `.env.example`):

| Name | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | no | Enables Gemini dispatch generation |
| `OPENROUTER_API_KEY` | no | Enables OpenRouter dispatch generation |
| `OPENROUTER_MODEL` | no | OpenRouter model id (defaults to `openrouter/auto`; the free model catalogue rotates) |
| `OPENAI_API_KEY` | no | Enables the OpenAI fallback for the case historian |
| `OPENAI_MODEL` | no | OpenAI model id (defaults to `gpt-4o-mini`) |
| `MISTRAL_API_KEY` | no | Enables the Mistral fallback for the case historian |
| `MISTRAL_MODEL` | no | Mistral model id (defaults to `mistral-small-latest`) |
| `VITE_WASM_TIMELINE` | no | Set to `1` only after copying `rust-timeline/pkg/*` into `public/wasm/`; unset keeps the TS fallback and avoids a 404 |
| `VITE_ORACLE_ENABLED` | no | Set to `1` only when `/api/case-oracle` is deployed and reachable; unset uses the deterministic grounded historian |
| `ORACLE_PROBE_SECRET` | no | Server-side only. At least 32 characters; enables the stealth `X-Oracle-Probe` diagnostic on `/api/case-oracle`. Unset means every probe header gets a plain 404 |

Never commit real values. Add them to Vercel with `vercel env add GEMINI_API_KEY` (stdin, `--sensitive`). If the OpenRouter account has no credits, point `OPENROUTER_MODEL` at a currently available free model; otherwise the archive edition is returned.

---

## Testing

```bash
npm test                                          # Vitest: UI + engines + models + case studies (606)
python -m pytest tests/python -q                   # Python engines (84)
go test ./...                                     # Go engines (41) - needs Go 1.22+
cargo test --manifest-path rust-timeline/Cargo.toml # Rust crate (17) - needs Rust
```

The thirty-study suite adds BCE/CE parsing, all-corpus schema validation, coordinate and
GeoJSON guards, open-knowledge parsing and cache fallbacks, and grounded-historian
citation checks. The Go tests live in `go-tests/` so that the Vercel Go functions in `api/go/` stay clean. They cover gravity symmetry/friction, Krugman determinism, max-flow/min-cut equality, Muskingum weight and attenuation invariants, Strahler orders, flow conservation, Sinkhorn marginals, Gomory–Hu pairwise cuts, Fiedler values, Katz centrality, RK4 accuracy, Moran's I signs, Huff probability rows, Cournot toll responses, percolation monotonicity and A* optimality. Rust tests cover hash determinism, divergence symmetry and Voronoi area/weight invariants. Python tests cover elasticity monotonicity, urbanisation curves, causal chains, payoff symmetry, Nash verification, imposed policies, QRE probability sums and concentration limits, Richardson stability, Turchin PSI bounds, Fisher–KPP front growth, SDT trajectories, Stommel hysteresis, Malthus–Boserup capacity, SIR-V conservation, Hawkes branching recovery, HMM regime recovery, JS/NCD ordering, Leontief inversion, Lotka–Volterra invariants and PageRank stationarity. The Level 11 suites add Go interdiction budget/blockade tests, Rust entropy and ESS fixtures, and Python fog-likelihood, systematic-resampling and Kalai–Smorodinsky fixtures shared with TypeScript.

Rust/Wasm is optional at runtime: if `rust-timeline/pkg/chronicle_atlas.js` is copied to `public/wasm/`, the app loads it and reports `Rust/Wasm` in the engine chips; otherwise the TypeScript implementation is used.

---

## Deploy

### Git & GitHub

```bash
git init -b main
git add .
git commit -m "Chronicle · Atlas: polyglot counterfactual atlas"
gh repo create chronicle-atlas --public --source=. --remote=origin --push
```

If `gh` is unavailable or unauthenticated, create the repository in the GitHub UI and then:

```bash
git remote add origin https://github.com/<your-user>/chronicle-atlas.git
git push -u origin main
```

### Vercel

```bash
vercel link --yes
vercel git connect        # link the GitHub remote for push-to-deploy, if the CLI supports it
vercel --prod
```

`vercel.json` sets the Vite framework preset, build command, output directory, and function timeouts. Every push to `main` redeploys once the Git integration is connected.

---

## Project map

```
chronicle-atlas/
├── api/
│   ├── dispatch.ts              # Node dispatch oracle
│   ├── go/
│   │   ├── sim-engine.go        # trade ticks + Dijkstra
│   │   ├── hydro-rail-flow.go   # Dinic max flow + min cut
│   │   └── level4-models.go     # 10 Group A spatial models
│   └── py/
│       ├── counterfactual.py
│       ├── diplomacy_solver.py
│       ├── strategic_ai.py      # fog weights, entropy, ESS, KS utility
│       └── level4_models.py     # 10 Group B cliodynamics models
├── docs/
│   ├── visual-audit.md          # Papertrail vs Chronicle design record
│   └── assets/                  # stored screenshots (never delete)
├── go-tests/                    # Go test package importing api/go
├── go.mod
├── rust-timeline/               # Rust crate (Wasm-capable)
├── scripts/capture-audit.mjs    # refresh docs/assets screenshots
├── src/
│   ├── components/              # map, scrubber, case atlas, drawers, studios, war room…
│   ├── data/                    # scenarios, 30 case studies + domain types
│   ├── lib/                     # share codec, storage, notes, analyzers, geo
│   ├── map/                     # archival MapLibre style
│   └── sim/                     # 34 TS models + fallbacks
├── tests/python/
├── vercel.json
└── vite.config.ts
```

### Design notes

- **No generic SaaS chrome.** Parchment (`#FAF8F5`), charcoal ink (`#1C1917`), burgundy (`#6B1D2F`), midnight (`#12100E`), antique gold (`#B45309`), editorial serif display with tabular monospace telemetry.
- **Papertrail read-only audit.** Papertrail · TEA's current stylesheet is a midnight editorial system (`#14100E` paper, `#FAF3E8` ink, `#E5A93C` action gold) that also uses `#B45309`. Chronicle keeps its parchment/burgundy identity on the map and HUD, and adopts Papertrail's midnight surface, elevated cards, gold highlights and hairline dividers for the War Room, AI Dispatch, File Analyzer, Notes and Topic Studio. No file in `paper-trail-assessment` was modified. The full comparison is recorded in `docs/visual-audit.md`.
- **Image archive.** Design captures belong in `docs/assets/` and are referenced from `docs/visual-audit.md`; future agents must append rather than delete.
- **Figma UI system.** [Chronicle Atlas · Cartographic & Editorial UI System](https://www.figma.com/design/fCKepeo1vB0J3CgW8OCAo6) was created through the Figma MCP on 2026-12-22. The Figma Starter plan's MCP call limit was reached immediately afterwards, so the file could not be populated and no named version ID could be saved; `docs/assets/` holds the implemented UI captures until the plan limit allows further MCP writes.
- **Local-first**. Simulation, dispatch, branch tree and dossiers are deterministic and computed in the browser. Serverless engines are upgrades, never prerequisites.
- **Deterministic by construction.** Seeded PRNGs and canonical path keys mean the same branch always produces the same ledger, hash and dispatch.
- **Resilient by construction.** Saved sessions are validated field by field on load; bad entries are healed rather than trusted.
