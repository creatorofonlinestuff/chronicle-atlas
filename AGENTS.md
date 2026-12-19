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
