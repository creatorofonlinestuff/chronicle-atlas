# 07 · Bayesian Fog-of-War, Stackelberg Interdiction & Information-Set MCTS

> **Modules:** `src/sim/particleFilter.ts`, `src/lib/graph/networkInterdiction.ts`, `src/sim/informationSetMcts.ts`, `src/sim/supplyTransport.ts`, `src/map/overlayData.ts`, `src/components/MapWorkspace.tsx`, `src/components/GrandStrategy.tsx`
> **Tests:** `src/sim/particleFilter.test.ts`, `src/lib/graph/networkInterdiction.test.ts`, `src/sim/informationSetMcts.test.ts`, `src/sim/supplyTransport.test.ts`, `src/map/overlayData.test.ts`, `src/components/GrandStrategy.test.tsx`, `tests/python/test_strategic_ai.py`, `go-tests/hydro_rail_flow_test.go`
> **Polyglot mirrors:** `api/py/strategic_ai.py` (weights, entropy, ESS, systematic resampling, KS utility), `api/go/hydro-rail-flow.go::SolveInterdiction`, `rust-timeline/src/lib.rs::shannon_entropy` / `effective_sample_size`

## 1. Purpose & Simulation/Bandwidth Problem Solved

Three linked questions sit behind the Level 11 theater.

**Where is the enemy, really?** A Kalman ellipse is a unimodal summary; a raider force that could be in two river valleys is not well represented by one Gaussian. `particleFilter.ts` runs a Sequential Importance Resampling (SIR) filter over a weighted point cloud. Recon and signals-intelligence contacts enter as Gaussian likelihoods, the cloud is resampled only when its effective sample size collapses, and uncertainty is measured by the Shannon entropy of the gridded posterior. That entropy field is what `MapWorkspace` paints as the fog heatmap.

**Which corridors should the blockade cut?** Max-flow tells the defender how much can get through; it does not tell the attacker where to spend a finite raid budget. `networkInterdiction.ts` solves the bi-level Stackelberg problem

```text
min_{y ∈ Y, cost(y) ≤ B}  max_{x ∈ X(y)}  Flow(x)
```

by a deterministic greedy warm start plus an exact subset search. An *asset* is the leader's decision unit: it can sever one directed edge or a whole group (both directions of a naval corridor) for one cost. The follower always re-solves max flow on the residual network.

**What should the court do when the frontier's resolve is hidden?** `informationSetMcts.ts` implements IS-MCTS: tree nodes are information sets (own actions plus observations), each simulation samples a world consistent with that information, UCB1 selects actions on aggregated statistics, and rollouts are scored by the Kalai-Smorodinsky equal-gain utility over the Pareto frontier traced along the rollout. `treatyGame` is the concrete instance used by the treaty desk.

**Bandwidth/compute profile.** The particle filter is `O(N)` per contact plus `O(cells)` for the heatmap (240 particles, 14² cells by default). Interdiction evaluates at most `maxEvaluations` follower max-flows (1 600 in the UI, 20 000 by default) over the corridor network, which has tens of nodes. IS-MCTS runs 160 simulations of a three-round, six-world treaty game. Nothing leaves the browser.

## 2. Architecture & Data Flow Diagram

```text
 recon/signals contact ─┐
 archival bearing ──────┼──► particleFilterStep
                        │      predict: x⁽ⁱ⁾ += N(0, σ²)
                        │      update:  w⁽ⁱ⁾ ∝ w⁽ⁱ⁾ · exp(-‖z-x⁽ⁱ⁾‖²/2R)
                        │      ESS < N/2 ⇒ systematicResample
                        ▼
              ParticleFilterState ──► entropyGrid ──► EntropyCell[]
                        │                                    │
                        ▼                                    ▼
              GrandStrategy › Logistics           entropyHeatmapFeatures
              (H bits, ESS, resamples)                       │
                                                             ▼
                                                   MapWorkspace fog-heatmap

 Scenario corridors ──► supplyFlowNetwork ──► FlowEdge[] + corridor groups
                                   │                    │
                                   ▼                    ▼
                         dinic max-flow       interdictNetwork
                         (baseline cut)       greedy + exact subset search
                                   │                    │
                                   └────────► SupplyInterdictionReport
                                                             │
                                                             ▼
                                            GrandStrategy › Logistics › Interdiction desk

 hidden worlds ──► determinize(h) ──► world
                                      │
                                      ▼
                       IS-MCTS tree (nodes = information sets)
                       select UCB1 ──► expand ──► rollout
                                                   │
                                                   ▼
                                      KS utility over rollout frontier
                                                   │
                                                   ▼
                                          treatyReport ──► Commander tab
```

**Flow notes.**

1. The particle filter is pure state: the seed and epoch derive every random draw, so a reload reproduces the same cloud and the same entropy.
2. The heatmap builder lives in `src/map/overlayData.ts`, not in the MapLibre component, so it is testable in jsdom.
3. The supply network is built once by `supplyFlowNetwork`; both the min-cut diagnostics and the interdiction desk consume the same edges and corridor metadata.
4. Interdiction assets group the two directed edges of a corridor, so a naval blockade severs both directions at one budget cost.
5. IS-MCTS aggregates statistics per information set, never per hidden world: two worlds that produce the same observations share one node.

## 3. Public Contracts & Governing Equations

### 3.1 Particle filter

```ts
export interface Particle { lon: number; lat: number; weight: number }

export function measurementWeights(particles: Particle[], measurement: ParticleMeasurement): number[];
export function particleFilterStep(state: ParticleFilterState, measurement: ParticleMeasurement, options?: ParticleFilterOptions): ParticleFilterState;
export function systematicResample(particles: Particle[], count: number, rng: Pcg64): Particle[];
export function entropyGrid(particles: Particle[], bounds: EntropyBounds, cols?: number, rows?: number): EntropyGrid;
export function particleReadout(state: ParticleFilterState): ParticleReadout;
```

```text
predict   xₜ⁽ⁱ⁾ ~ p(xₜ | xₜ₋₁⁽ⁱ⁾) = xₜ₋₁⁽ⁱ⁾ + N(0, σ²)
update    wₜ⁽ⁱ⁾ ∝ wₜ₋₁⁽ⁱ⁾ · exp(-[(x-z)² + (y-z)²] / 2R)
ESS       (Σ w⁽ⁱ⁾)² / Σ (w⁽ⁱ⁾)²
resample  uᵢ = (i + u₀)/N,  u₀ ~ U[0, 1/N)
entropy   H(X) = -Σ pᵢ log₂ pᵢ
```

### 3.2 Stackelberg interdiction

```ts
export interface InterdictionAsset { id: string; edges: number[]; cost?: number; capacityAfter?: number }
export interface InterdictionOptions { budget: number; assets?: InterdictionAsset[]; maxEvaluations?: number; greedyOnly?: boolean }
export function interdictNetwork(nodeCount: number, edges: FlowEdge[], source: number, sink: number, options: InterdictionOptions): InterdictionResult;
```

```text
leader    min_{y⊆Y, Σ_{a∈y} c(a) ≤ B}  v(y)
follower  v(y) = max { Σ_e x_e : conservation, 0 ≤ x_e ≤ c_e · 1_{e ∉ y} }
dual      v(y) = min cut capacity in the network with y removed
```

`optimal: true` means the subset search exhausted every affordable combination; a capped search reports `optimal: false` instead of pretending.

### 3.3 IS-MCTS

```ts
export interface IsMctsGame<State, Action, Observation> {
  actions(state: State): Action[];
  actionKey(action: Action): string;
  apply(state: State, action: Action): State;
  observe(state: State): Observation;
  terminal(state: State): boolean;
  payoffs(state: State): number[];
  determinize(actions: Action[], observations: Observation[], rng: Pcg64): State;
  rolloutPolicy?(state: State, rng: Pcg64): Action | null;
  informationKey?(actions: Action[], observations: Observation[]): string;
}
export function isMcts(game: IsMctsGame, config: IsMctsConfig): IsMctsResult;
export function kalaiSmorodinskyUtility(points: number[][], disagreement?: number[], idealPoint?: number[]): number;
export function treatyReport(config: IsMctsConfig & TreatyGameOptions): TreatyReport;
```

```text
information set  I(h) = { s : observations(s) = h }
selection         UCB1 = Q(I,a) + c √(ln N(I) / N(I,a))
determinization   s ~ p(s | h) ∝ p(s) Π_t p(o_t | s, a_t)
KS utility        KS(u) = max_{u∈F} min_i (u_i - d_i)/(ideal_i - d_i)
```

## 4. Core Reference Implementation

### 4.1 SIR step (abridged)

```ts
export function particleFilterStep(state, measurement, options = {}) {
  const predicted = predictParticles(state, options);
  const updated = updateParticles(predicted, measurement, options);
  const threshold = clamp(options.resampleThreshold ?? state.resampleThreshold, 0, 1);
  if (updated.ess >= threshold * updated.particles.length) return updated;
  const rng = new Pcg64(state.seed, 0x5e50 + updated.epoch);
  const particles = systematicResample(updated.particles, updated.particles.length, rng);
  return { ...updated, particles, resamples: updated.resamples + 1, ess: updated.particles.length };
}
```

### 4.2 Exact interdiction search (abridged)

```ts
const explore = (start, selected, spent, flow) => {
  if (truncated || flow <= EPS) return;
  for (let position = start; position < order.length; position++) {
    if (evaluations >= maxEvaluations) { truncated = true; return; }
    const index = order[position];
    const cost = assetCost(assets[index]);
    if (spent + cost > budget + EPS) continue;
    const next = [...selected, index];
    const nextFlow = evaluate(next);
    if (nextFlow < incumbent.flow - EPS) incumbent = { selected: next, flow: nextFlow, spent: spent + cost };
    explore(position + 1, next, spent + cost, nextFlow);
    if (truncated) return;
  }
};
```

### 4.3 IS-MCTS aggregation (abridged)

```ts
const observation = game.observe(world);
const actions = [...node.actions, action];
const observations = [...node.observations, observation];
const key = game.informationKey?.(actions, observations) ?? defaultInformationKey(actions, observations, game.actionKey);
let child = node.children.get(key);
if (!child) { child = makeNode(game, key, actions, observations, node.depth + 1, world); node.children.set(key, child); }
node.stats.get(game.actionKey(action))!.visits += 1;
```

## 5. Failure Modes & Test Invariants

- **Degenerate masses.** All-zero weights normalise to all-zero (never NaN); entropy of a point mass is exactly `0`, not `-0`. Non-finite or negative weights throw.
- **ESS collapse.** A tight contact must push ESS down and trigger exactly one resample; a broad contact must leave the cloud alone.
- **Heatmap mass.** Cell probabilities sum to one (particles outside the bounds clamp to the edge), per-cell entropy contributions sum to the reported total, and empty cells are skipped by the GeoJSON builder.
- **Budget honesty.** Interdiction without a budget returns the baseline; grouped assets sever every edge in the group; a capped search reports `optimal: false`; exact results match brute-force enumeration on small networks.
- **Bi-level consistency.** `stackelbergValue` re-solves the follower on the selected assets, so the reported residual flow is always a feasible defender response.
- **Information sets.** Two worlds that produce the same observation share a node (`shared.infoSets < split.infoSets`); duplicate action keys are rejected; KS utility is 0 when no frontier point clears the disagreement point.
- **Determinism.** Every module is seeded (PCG64) and tested for byte-identical repeated runs; Python and Rust mirrors assert the same entropy, ESS, likelihood and KS fixtures as TypeScript.
- **Fictional figures.** All flows, entropies and treaty payoffs are simulation output, never historical statistics.
