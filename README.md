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
- **Interactive timeline** with a year scrubber, 1x/2x/5x playback, event ticks, decision diamonds, and keyboard control (`Space`, `←`/`→`, `G`, `B`, `Esc`).
- **Branching tree** of every fork you take, with one-click jumps between parallel timelines and side-by-side branch comparison.
- **Zero-cost cartography**: MapLibre GL JS over OpenFreeMap vector tiles and a custom parchment style. No Google Maps keys.
- **Map overlays**: animated trade arcs, prosperity rings, weighted Voronoi spheres of influence, basin rivers, decision pins, camera fly-to, and a dotted **historical ghost overlay** of the recorded timeline beneath your branch.
- **War Room**: reality diff (alternate vs recorded metrics), divergence hash, GDP/risk sparklines, monsoon failure/flood toggles, barrage construction, rail gauge rerouting, max-flow hydrology report, and a Nash-equilibrium diplomacy board with imposable policies.
- **Archival dossiers** for every city: simulated census, GDP index, throughput, corridor utilisation, and commodity quotations.
- **Procedural dispatch engine**: every alternate branch can generate a period newspaper front page and a secret diplomatic cable. If `GEMINI_API_KEY` or `OPENROUTER_API_KEY` is configured, `/api/dispatch` can rewrite it through the oracle; otherwise the deterministic archive edition stands.
- **Share & export**: the URL always encodes your exact branch; export a JSON snapshot or a Markdown Chronicle Report.
- **Self-healing local persistence**: branches, sandbox hubs/corridors, hydrology settings and map camera are autosaved to a versioned `localStorage` envelope. Corrupt, stale-version or unreadable entries are discarded and rebuilt instead of crashing the app; an in-memory fallback keeps working when storage is blocked.
- **Fourteen-model math inspector**: every metric carries a medallion that opens the exact equation, variable legend and analytical interpretation. The War Room's Models tab evaluates all fourteen against the live branch.

All numbers are **fictional simulation outputs**, not historical statistics or forecasts.

---

## Fourteen models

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

The canonical TypeScript implementations and their equation metadata live in `src/sim/models.ts`; Go and Python mirror their groups in the serverless engines, and `rust-timeline/` mirrors the hash and Voronoi kernels for Wasm.

---

## Architecture

| Layer | Language | Location | Role | TS fallback |
| --- | --- | --- | --- | --- |
| UI | TypeScript + React + Vite | `src/` | Map workspace, timeline, drawers, dispatch, war room | — |
| Trade ticks & Dijkstra routing | Go | `api/go/sim-engine.go` | Multi-decade socio-economic ticks, shortest-path trade routing, bottleneck stress, fast-fail validation | `src/sim/econ.ts` |
| Hydrology & rail flow | Go | `api/go/hydro-rail-flow.go` | Dinic max-flow over monsoon basins, canals and rail links; conservation checks | `src/sim/hydro.ts` |
| Timeline diff & Voronoi | Rust → Wasm | `rust-timeline/` | Rolling timeline hashes, branch divergence, weighted Voronoi area solver | `src/sim/timeline.ts`, `src/sim/voronoi.ts` |
| Counterfactual economics | Python | `api/py/counterfactual.py` | Trade elasticity, urbanisation curves, causal chains, Turchin PSI, Fisher–KPP | `src/sim/econ.ts`, `src/sim/models.ts` |
| Diplomacy solver | Python | `api/py/diplomacy_solver.py` | Payoff matrices, best-response Nash, blocs, QRE, Richardson stability | `src/sim/diplomacy.ts`, `src/sim/models.ts` |
| AI/archival dispatch | TypeScript | `api/dispatch.ts` | Optional Gemini/OpenRouter oracle + archive fallback | `src/sim/dispatch.ts` |
| Fourteen-model registry | TypeScript | `src/sim/models.ts` | Exact equations, interpretations and live model evaluation | — |
| Resilient local state | TypeScript | `src/lib/resilientStorage.ts`, `src/lib/session.ts` | Versioned, self-healing session persistence | — |

The front end always computes local results first, then upgrades to a deployed engine's response when it is reachable. Engine chips in the War Room show which runtimes answered (`Go`, `Python`, `Rust/Wasm`) versus `TS fallback`.

### API routes

| Route | Method | Runtime | Purpose |
| --- | --- | --- | --- |
| `/api/go/sim-engine` | POST | Go | Validate a trade graph and return corridor flows / peak utilisation |
| `/api/go/hydro-rail-flow` | POST | Go | Solve max flow for a basin–canal–rail network |
| `/api/py/counterfactual` | POST | Python | Elasticity, urbanisation curve, causal chain |
| `/api/py/diplomacy_solver` | POST | Python | Payoff utilities, best-response equilibrium, blocs |
| `/api/dispatch` | POST | Node/TS | Optional AI newspaper/cable rewrite, archive fallback |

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

Never commit real values. Add them to Vercel with `vercel env add GEMINI_API_KEY` (stdin, `--sensitive`). If the OpenRouter account has no credits, point `OPENROUTER_MODEL` at a currently available free model; otherwise the archive edition is returned.

---

## Testing

```bash
npm test                                          # Vitest: UI + engines + models (102)
python -m pytest tests/python -q                   # Python engines (27)
go test ./...                                     # Go engines (22) - needs Go 1.22+
cargo test --manifest-path rust-timeline/Cargo.toml # Rust crate (9) - needs Rust
```

The Go tests live in `go-tests/` so that the Vercel Go functions in `api/go/` stay clean. They cover gravity symmetry/friction, Krugman determinism, max-flow/min-cut equality, Muskingum weight and attenuation invariants, Strahler orders and flow conservation. Rust tests cover hash determinism, divergence symmetry and Voronoi area/weight invariants. Python tests cover elasticity monotonicity, urbanisation curves, causal chains, payoff symmetry, Nash verification, imposed policies, QRE probability sums and concentration limits, Richardson stability, Turchin PSI bounds and Fisher–KPP front growth.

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
│   │   └── hydro-rail-flow.go   # Dinic max flow
│   └── py/
│       ├── counterfactual.py
│       └── diplomacy_solver.py
├── go-tests/                    # Go test package importing api/go
├── go.mod
├── rust-timeline/               # Rust crate (Wasm-capable)
├── src/
│   ├── components/              # map, scrubber, drawers, war room…
│   ├── data/                    # scenarios + domain types
│   ├── lib/                     # share codec, audio, API helper, geo
│   ├── map/                     # archival MapLibre style
│   └── sim/                     # TS engines + fallbacks
├── tests/python/
├── vercel.json
└── vite.config.ts
```

### Design notes

- **No generic SaaS chrome.** Parchment (`#FAF8F5`), charcoal ink (`#1C1917`), burgundy (`#6B1D2F`), midnight (`#12100E`), antique gold (`#B45309`), editorial serif display with tabular monospace telemetry.
- **Papertrail read-only audit.** Papertrail · TEA's current stylesheet is a midnight editorial system (`#14100E` paper, `#FAF3E8` ink, `#E5A93C` action gold) that also uses `#B45309`. Chronicle keeps its parchment/burgundy identity per the brief and adopts midnight only for dark surfaces (cables, scrims). No file in `paper-trail-assessment` was modified.
- **Local-first**. Simulation, dispatch, branch tree and dossiers are deterministic and computed in the browser. Serverless engines are upgrades, never prerequisites.
- **Deterministic by construction.** Seeded PRNGs and canonical path keys mean the same branch always produces the same ledger, hash and dispatch.
- **Resilient by construction.** Saved sessions are validated field by field on load; bad entries are healed rather than trusted.
