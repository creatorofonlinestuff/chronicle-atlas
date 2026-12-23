# Module Blueprints

Code-complete engineering blueprints for the simulation, graph, retrieval and persistence cores of **Chronicle · Atlas**. Each document is self-contained: it states the problem, the architecture and data flow, the public contracts and governing equations, the production reference implementation, and the failure modes and test invariants that keep it honest.

| # | Blueprint | Production modules | Primary tests | Polyglot mirror |
| --- | --- | --- | --- | --- |
| 01 | [Lanchester PDE & supply transport](./01-lanchester-pde-and-supply-transport.md) | `src/sim/lanchesterPde.ts`, `src/sim/supplyTransport.ts` | `lanchesterPde.test.ts`, `supplyTransport.test.ts` | `api/py/counterfactual.py::sinkhorn_transport` |
| 02 | [QRE/MCTS AI & Kalman recon](./02-qre-mcts-ai-and-kalman-recon.md) | `src/sim/gameTheoryAi.ts`, `src/sim/reconKalman.ts` | `gameTheoryAi.test.ts`, `reconKalman.test.ts` | `api/py/diplomacy_solver.py::calibrate_logit_lambda` |
| 03 | [Merkle timeline & SplitComparator](./03-merkle-timeline-and-split-comparator.md) | `src/sim/merkleTimeline.ts`, `src/sim/strategyTimeline.ts`, `src/components/SplitComparator.tsx` | `merkleTimeline.test.ts`, `strategyTimeline.test.ts` | Rust/Wasm timeline crate (optional) |
| 04 | [CSR theater graph & bitvectors](./04-csr-theater-graph-and-bitvectors.md) | `src/lib/graph/csrTheater.ts` | `csrTheater.test.ts` | Go max-flow engine (optional) |
| 05 | [PQ/SimHash archive & IndexedDB](./05-pq-simhash-archival-search-and-idb.md) | `src/lib/semanticIndex.ts`, `src/lib/sync/campaignStore.ts`, `src/lib/sync/strategyCampaign.ts` | `semanticIndex.test.ts`, `campaignStore.test.ts`, `strategyCampaign.test.ts` | - |
| 06 | [Diplomacy bargaining & multi-era campaigns](./06-diplomacy-and-multi-era.md) | `src/sim/diplomacyBargaining.ts`, `src/sim/eraCampaigns.ts`, `src/data/eraScenarios.ts` | `diplomacyBargaining.test.ts`, `eraCampaigns.test.ts`, `eraScenarios.test.ts` | `api/py/diplomacy_solver.py` (Nash/KS bargaining) |
| 07 | [Bayesian fog-of-war, Stackelberg interdiction & IS-MCTS](./07-fog-interdiction-and-is-mcts.md) | `src/sim/particleFilter.ts`, `src/lib/graph/networkInterdiction.ts`, `src/sim/informationSetMcts.ts` | `particleFilter.test.ts`, `networkInterdiction.test.ts`, `informationSetMcts.test.ts` | `api/py/strategic_ai.py`, `api/go/hydro-rail-flow.go`, `rust-timeline/src/lib.rs` |
| 08 | [Multi-origin shockwaves, trade bottleneck flow & sovereign era diff](./08-multi-shockwave-trade-flow-and-era-diff.md) | `src/lib/shockwave.ts`, `src/lib/graph/tradeFlow.ts`, `src/map/polityLayer.ts`, `api/case-oracle.ts` | `shockwave.test.ts`, `tradeFlow.test.ts`, `timelineKernelFixture.test.ts`, `polityLayer.test.ts`, `oracleGate.test.ts` | `rust-timeline/src/lib.rs`, `tests/python/test_timeline_kernel.py`, `go-tests/timeline_kernel_test.go` |

## Conventions

- **Local-first.** Every module is pure TypeScript with no network dependency. Serverless engines in `api/` are optional upgrades; the map, branch tree, dispatch and exports keep working offline.
- **Determinism.** Seeded PRNGs (PCG64, `mulberry32`), canonical sorted keys and fixed iteration order. Tests assert repeated runs are byte-identical.
- **Fictional figures.** Every number produced by these modules is simulation output, never a historical statistic.
- **No new UI dependencies.** The UI primitives live in `src/components/ui/` and follow the shadcn pattern with plain class names in the single hand-written `src/styles.css`. Tailwind is not used.
- **MapLibre isolation.** `maplibre-gl` is imported only by `src/components/MapWorkspace.tsx` (and its style module). Unit tests mock the component in `App.test.tsx` / `App.logistics.test.tsx`; pure overlay data lives in `src/map/overlayData.ts` so it can be tested in jsdom without the real map.

## Verification

```bash
npx tsc --noEmit
npx vitest run --reporter=dot --silent
python -m pytest tests/python -q
go test ./go-tests/...
cargo test --manifest-path rust-timeline/Cargo.toml
npm run build      # also copies the MapLibre worker into dist/
```

Go and Rust toolchains are available in this environment, so their suites are part of the local gate.
