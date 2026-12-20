# AGENTS.md · chronicle-atlas

Project-specific instructions for AI agents working in this repository. The global AGENTS.md still applies.

## What this is

Chronicle · Atlas is a zero-login, local-first counterfactual cartography studio: React/Vite UI, Go/Python/Vercel API engines, a Rust/Wasm timeline crate, and TypeScript fallbacks for every server or Wasm feature.

## Commands

```bash
npm install
npm run dev                       # Vite dev server
npm run typecheck                 # tsc --noEmit
npm run build                     # typecheck + vite build
npm test                          # Vitest (47 tests)
python -m pytest tests/python -q  # Python engines (15 tests)
go test ./...                     # Go engines (13 tests; needs Go)
cargo test --manifest-path rust-timeline/Cargo.toml  # Rust (9 tests; needs Rust)
```

Always run `npm run typecheck` and `npm test` before claiming a front-end change is done. If Go/Rust toolchains are unavailable, say so explicitly rather than pretending those suites ran.

## Routes

- `/` — the single-page workspace.
- `POST /api/go/sim-engine` — Go trade routing (`api/go/sim-engine.go`, handler `SimEngine`).
- `POST /api/go/hydro-rail-flow` — Go max flow (`api/go/hydro-rail-flow.go`, handler `HydroRailFlow`).
- `POST /api/py/counterfactual` — Python elasticity/causal chain (`api/py/counterfactual.py`, class `handler`).
- `POST /api/py/diplomacy_solver` — Python Nash solver (`api/py/diplomacy_solver.py`, class `handler`).
- `POST /api/dispatch` — Node dispatch oracle (`api/dispatch.ts`).

## Environment variables

Names only; never commit values (`.env` is ignored, `.env.example` is not):

- `GEMINI_API_KEY` (optional)
- `OPENROUTER_API_KEY` (optional)
- `OPENROUTER_MODEL` (optional)

The app must keep working with none of these set.

## Vercel

```bash
vercel link --yes
vercel git connect   # after a GitHub remote exists
vercel --prod
vercel env add GEMINI_API_KEY
```

`vercel.json` sets the Vite preset, `dist` output, and function timeouts. A root `go.mod` is required for file-based Go functions. Each `.go` file in `api/go/` must export a uniquely named `http.HandlerFunc`; do not add plain `.go` helper files to `api/` (put shared logic in the same file or a package outside `api/`).

## Architecture rules

- **Local-first**: compute in TypeScript first; serverless engines are optional upgrades. Never make the map, branch tree, dispatch or export depend on a network call.
- **Polyglot parity**: when changing a formula in `src/sim/econ.ts`, `hydro.ts`, `diplomacy.ts` or `timeline.ts`, mirror it in the corresponding Go/Python/Rust source and update the tests.
- **Determinism**: use seeded PRNGs (`mulberry32`), canonical sorted path keys, and tabular iteration order. Tests assert repeated runs are byte-identical.
- **Scenarios** live in `src/data/scenarios.ts`. Every `hubWealth` / `corridorCapacity` key must reference an existing hub/corridor id; unknown ids are silently ignored by the simulator, which hides typos.
- **Styling** is a single hand-written `src/styles.css` (no Tailwind). Preserve the archival palette and editorial type scale.

## Gotchas

- Go functions in the same directory share one package; handler names and helper names must be unique across `api/go/*.go`.
- `api/dispatch.ts` declares `process` locally because `@types/node` is intentionally not installed.
- Vitest runs jsdom with `maplibre-gl` mocked out in `src/App.test.tsx`; do not import the real map in unit tests.
- Range inputs in tests are asserted with `toHaveValue('1560')` (string).
- Simulation figures are explicitly fictional; never present them as historical statistics.

## Level 3 additions

- **Fourteen mathematical models** live canonically in `src/sim/models.ts` (`MODEL_REGISTRY` + pure evaluators). Every model must keep an exact equation string, an analytical interpretation and a variable legend; the UI inspector reads that registry.
- **Group A** (Tinbergen gravity, Dinic max-flow/min-cut, Krugman NEG, Horton-Strahler/Muskingum) is mirrored in `api/go/*.go`; **Group B** (QRE/Nash, Turchin PSI, Richardson, Fisher-KPP) in `api/py/*.py`. When changing a formula, update the TS model, the Go/Python mirror and the matching test together.
- **Session persistence** goes through `src/lib/resilientStorage.ts` + `src/lib/session.ts`. Saved envelopes are versioned and validated field by field; bump the version when `SessionSnapshot` changes and extend `parseSession`. Never trust stored data.
- **Secrets**: never print or commit key values. AI keys live in Vercel as sensitive environment variables (Production and Preview). `paper-trail-assessment` is strictly read-only - do not create, edit or delete anything there.
- **Papertrail CSS audit** is read-only too. Chronicle keeps its own parchment/burgundy palette; midnight is reserved for dark surfaces.

Updated test tallies: Vitest 102, pytest 27, Go 22, Rust 9 (Rust requires a toolchain).

## Level 4 additions

- **34 models total**: 14 in `src/sim/models.ts`, 10 Group A in `src/sim/modelsSpatial.ts`, 10 Group B in `src/sim/modelsCliodynamics.ts`. `src/sim/modelIndex.ts` composes `ALL_MODELS` and `MODEL_BY_ID_ALL`; the UI must use that index, never a partial registry.
- **Go mirror** of Group A lives in `api/go/level4-models.go` (Vercel handler `Level4Engine`, route `/api/go/level4-models`); **Python mirror** of Group B lives in `api/py/level4_models.py` (route `/api/py/level4_models`). When changing a formula, update the TS model, the mirror and the matching test together.
- **Custom worlds** are `Scenario` objects with ids beginning `custom-`, synthesised by `src/lib/topicStudio.ts` and persisted inside `SessionSnapshot.customScenarios`. `parseCustomScenario` in `src/lib/session.ts` must validate them field by field before use.
- **Notes** use a separate `ResilientStore` (`chronicle-atlas:notes`, see `src/lib/notes.ts`). Claim checks are advisory, never authoritative.
- **File Analyzer** (`src/lib/fileAnalyzer.ts`) extracts PDF/text/CSV/GeoJSON deterministically; never upload user files anywhere.
- **Dark command surfaces** use the `.dark-panel` scope (Papertrail midnight/gold tokens). The map, HUD, branch tree and dossiers stay parchment. The printed newspaper inside the dispatch stays parchment even on the dark dispatch surface.
- **Image archive**: design captures live in `docs/assets/` and are recorded in `docs/visual-audit.md`. Never delete them; append a dated entry instead.

Updated test tallies: Vitest 190, pytest 57, Go 34, Rust 9 (Rust requires a toolchain).

## Replay & shock additions

- Replay diagnostics live in `src/sim/replay.ts`: `replayDiagnostics` samples Fiedler λ₂ and Turchin PSI across the era, `isochroneBands` builds the time-space contour grid, `epidemicFront` runs SIR-V across the corridor graph, and `realityDivergenceJs` computes the exported `D_JS`.
- Shocks are ephemeral working-session overlays (`src/lib/shocks.ts`); they are intentionally **not** written into `SessionSnapshot` so the v2 persistence contract stays intact. `applyShocks` transforms a scenario copy; never mutate the base scenario.
- The archival broadsheet is a pure SVG builder (`src/lib/broadsheet.ts`). Every user-derived string must pass through `escapeXml`.
- `MapWorkspace` keeps `canvasContextAttributes.preserveDrawingBuffer: true` so the broadsheet can capture the WebGL canvas. Overlay layers are toggled from `MapOverlays`; particles animate only while `playing`.
- `docs/assets/` is append-only; add captures rather than deleting them.

Updated test tallies: Vitest 223, pytest 57, Go 34, Rust 9 (Rust requires a toolchain).

## Cryptographic ledger additions

- `src/lib/poseidon.ts` - Poseidon sponge (width 3, rate 2, capacity 1, 8 full + 57 partial rounds, x^5) over the BLS12-381 scalar field using `@noble/curves/abstract/poseidon.js`; exports `branchCommitment` and `commitDagNode`.
- `src/lib/bls.ts` - BLS12-381 short-signature aggregate attestations via `@noble/curves/bls12-381.js`; author keys derive deterministically from author ids (a studio convenience, not secret storage).
- `src/lib/ascon.ts` - Ascon-AEAD128 (Ascon-128a) implemented in-repo and validated against the official ascon-c KATs; paired with XChaCha20-Poly1305 in `src/lib/seal.ts` for sealed scenario envelopes.
- The War Room has a fifth **Cipher** tab (`src/components/CipherLedger.tsx`) that shows the commitments, cosigners and seal round-trip.

Updated test tallies: Vitest 242, pytest 57, Go 34, Rust 9.

## Level 5 additions

- **Grand strategy turn engine** lives in `src/sim/strategy.ts` (`PolicyLevels`, `advanceDecade`, `sinkhorn`, `sinkhornFlow`, `lotkaVolterraStep`, `psiStep`). Policies are ephemeral overlays like shocks: `applyStrategyPolicies` returns a transformed scenario copy and is never written to `SessionSnapshot`. The panel is `src/components/GrandStrategy.tsx` (dock: Long Game).
- **Archival grounding** is `src/data/sources.ts` - excerpts are editorial paraphrases with citations, never invented quotations - rendered by `src/components/SourceDrawer.tsx` in the Archive sheet's fourth tab (Studio > Source Archive).
- **Split comparator** is `src/components/SplitComparator.tsx`: two `MapWorkspace` instances, the B pane clipped by `curtainClip`, with camera sync through `MapHandle.jumpTo` and deltas from `src/lib/split.ts`.
- Strategy policies feed the main simulation through `policyScenario` in `App.tsx`; do not persist them or mutate the base scenario.

Updated test tallies: Vitest 260, pytest 57, Go 34, Rust 9 (Go and Rust require toolchains).

## Level 6 additions

- **Archival Command Rail** (`src/components/ArchivalRail.tsx`) replaces the bottom command dock and the always-visible scrubber: the map is full-bleed and the five rail clusters open Sheets - Era & Timeline (`EraSheet`), 34-Model Lens (`ModelsSheet`), Shock Injector (`ShockSheet`), War Room & Oracle (`WarRoomSheet` embedding `WarRoom`) and Source Analyzers (`ArchiveSheet`).
- Map-layer toggles, the split comparator and broadsheet export live in the readout's Layers popover (`src/components/ui/popover.tsx`).
- `WarRoom` supports `embedded` mode for Sheet hosting; keep the midnight/gold/parchment tokens and do not add Tailwind.
- The Shock Injector builds its delta cards with `splitDeltas` from `src/lib/split.ts`; injected shocks stay ephemeral and are never written to `SessionSnapshot`.

Updated test tallies: Vitest 261, pytest 57, Go 34, Rust 9 (Go and Rust require toolchains).

