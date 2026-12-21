# 06 · Diplomacy Bargaining & Multi-Era Campaigns

> **Modules:** `src/sim/diplomacyBargaining.ts`, `src/sim/eraCampaigns.ts`, `src/data/eraScenarios.ts`, `src/components/EraSheet.tsx`, `src/components/GrandStrategy.tsx`
> **Tests:** `src/sim/diplomacyBargaining.test.ts`, `src/sim/eraCampaigns.test.ts`, `src/data/eraScenarios.test.ts`, `src/App.logistics.test.tsx`, `src/components/GrandStrategy.test.tsx`, `tests/python/test_diplomacy_solver.py`
> **Python mirror:** `api/py/diplomacy_solver.py::pareto_frontier`, `nash_bargaining`, `kalai_smorodinsky`

## 1. Purpose & Simulation/Bandwidth Problem Solved

Two features close the loop between the wargame and the world it runs in.

**Treaty bargaining.** A ceasefire, a supply-corridor transit right or a defensive alliance is only worth signing if every signatory prefers it to walking away. `diplomacyBargaining.ts` models this as a two-player bargaining problem over a Pareto frontier and then checks coalition stability:

- the **Nash solution** maximises the product of gains over the disagreement point;
- the **Kalai-Smorodinsky solution** equalises each player's gain as a fraction of its ideal gain;
- **defection thresholds** rise with Lanchester casualty asymmetry, Sinkhorn supply bottlenecks and supply shortfall, and fall with resolve.

The inputs are live: the casualty asymmetry comes from `LanchesterResult.invariants`, supply satisfaction and bottleneck counts from `SupplyReport`, and resolve from the grand-strategy PSI. The output is the recommended coalition, its split, its thresholds and its defectors. This is all plain arithmetic on fewer than a few hundred payoff points - no network, no large matrices.

**Multi-era campaigns.** The same theater should feel different in the 1560s, the 1760s and 1914. `eraScenarios.ts` defines three complete scenarios, while `eraCampaigns.ts` binds each to a **terrain-friction tensor** (a cost multiplier per corridor mode), a **supply-capacity multiplier** for the Sinkhorn allocator and an **archival corpus label** for SourceDrawer. The switcher lives in the Era & Timeline sheet and reuses the existing scenario-entry path, so persistence, sharing and the map need no new format.

**Bandwidth/compute profile.** Bargaining enumerates at most `2^8` signatory subsets and each frontier has `O(terms)` points; the solvers scan segments linearly. Era switching changes two numbers passed to `supplyReport` (a friction record and a capacity scale) rather than duplicating scenario logic.

## 2. Architecture & Data Flow Diagram

```text
 ┌──────────────── diplomacyBargaining.ts ────────────────┐
 LanchesterResult.invariants ──► casualtyAsymmetry ──┐
 SupplyReport (colSums/alerts) ─► supplySatisfaction ─┼──► BargainingLeverage
 GrandStrategy PSI ────────────► resolve ─────────────┘            │
                                                                   ▼
 FactionStrength[] ──► factionUtility ──► disagreementUtility ──► treatyFrontier
       │                                              │                │
       │                                              ▼                ▼
       │                                       PayoffPoint[] ──► paretoFrontier
       │                                                               │
       │                                     ┌─────────────────────────┴──────────┐
       │                                     ▼                                    ▼
       │                              nashBargaining                    kalaiSmorodinsky
       │                                     └──────────────┬─────────────────────┘
       │                                                    ▼
       └──► defectionThreshold ──► solveCoalition (split, defectors, stable)
                                            │
                                            ▼
                            solveDiplomacyBargaining (all subsets, ranked)
                                            │
                                            ▼
                               GrandStrategy Logistics › Treaty desk

 ┌──────────────── multi-era campaigns ────────────────┐
 EraCampaign { terrainFriction, supplyCapacity, corpusLabel }
       │                       │                         │
       ▼                       ▼                         ▼
 eraScenarios.ts     supplyReport(scenario,        sourcesForScenario
 (full Scenario)      { modeFriction, capacityScale })  (SourceDrawer)
       │                       │
       ▼                       ▼
 EraSheet switcher ──► selectScenario ──► enterScenario (map, year, strategy, recon)
```

**Flow notes.**

1. Leverage is derived from the same objects the panels already hold; no new engine call is needed.
2. The frontier contains the status quo plus each term's natural payoff and three split variants of its surplus.
3. The Pareto staircase is the only structure the solvers see, so Nash and Kalai-Smorodinsky share one geometry.
4. A coalition is stable only when every member's split clears `disagreement + threshold`.
5. Entering an era calls the existing `selectScenario`, which already resets year, path, strategy and recon and persists the new scenario id.

## 3. Public TypeScript/Python Contracts & Governing Equations

### 3.1 Bargaining contracts

```ts
export type BargainMethod = 'nash' | 'kalai-smorodinsky';

export interface PayoffPoint { a: number; b: number; label?: string; }

export interface BargainResult {
  method: BargainMethod;
  point: PayoffPoint;
  disagreement: PayoffPoint;
  gains: { a: number; b: number };
  product: number;
  ratios: { a: number; b: number };
  ideal: PayoffPoint;
  pareto: PayoffPoint[];
  onFrontier: boolean;
}

export interface BargainingLeverage {
  casualtyAsymmetry: number;   // [-1, 1], positive favours the first faction
  supplySatisfaction: number;  // [0, 1]
  bottlenecks: number;
}

export interface FactionStrength {
  id: string; name: string; military: number; supply: number;
  casualties: number; resolve: number; wealth: number;
}

export interface TreatyTerm {
  id: string; kind: 'ceasefire' | 'transit' | 'alliance'; label: string;
  transfers: Record<string, number>; corridorIds?: string[];
}

export interface CoalitionOutcome {
  members: string[]; excluded: string[];
  method: BargainMethod;
  coalitionPayoff: number;
  split: Record<string, number>;
  thresholds: Record<string, number>;
  defectors: string[];
  stable: boolean;
  welfare: number;
  termId: string | null;
  point: PayoffPoint | null;
}
```

`DiplomacyInput` carries `factions`, `terms`, optional `leverage`, `method` and `maxFactions` (default 8). `DiplomacySolution` returns `outcomes`, `recommended`, `leverage`, `nash`, `kalaiSmorodinsky`, `thresholds` and `evaluated`.

### 3.2 Era contracts

```ts
export interface EraCampaign {
  id: string;
  scenarioId: string;
  title: string;
  era: string;
  blurb: string;
  terrainFriction: Record<CorridorMode, number>;
  supplyCapacity: number;
  corpusLabel: string;
}
```

`eraCampaignForScenario(scenarioId)`, `eraFriction(campaign, mode)`, `eraSupplyOptions(campaign)` and `eraFrictionLabel(campaign)` are the public helpers.

### 3.3 Governing equations

| Quantity | Equation |
| --- | --- |
| Nash solution | `argmax_{u∈F, u≥d} (u_A − d_A)(u_B − d_B)` |
| Kalai-Smorodinsky | `(u_A − d_A)/(max_A − d_A) = (u_B − d_B)/(max_B − d_B)` |
| Pressure | `pressure_i = casualtyAsymmetry · direction_i`, direction `+1` for the first faction, `−1` for the second |
| Defection threshold | `τ = 0.6 + 0.35·max(0, pressure) + 0.4·(1 − supply) + 0.15·min(1, bottlenecks/6) − 0.25·resolve` |
| Stability | `stable ⇔ ∀m ∈ C: u_m ≥ d_m + τ_m` |
| Disagreement | `d = utility − (max(0, −pressure)·4 + (1 − supply)·3)` |
| Faction utility | `√military·(0.6 + 0.4·resolve) + 30·supply − 0.35·casualties + 2·ln(1 + wealth) + 6·pressure` |
| Era edge cost | `(lengthKm / (capacity · supplyCapacity)) · friction[mode] + 40·tariff + 1` (×2.5 + 30 when raided) |

### 3.4 Python contract

```python
pareto_frontier(points) -> list[dict]
nash_bargaining(frontier, disagreement) -> dict | None
kalai_smorodinsky(frontier, disagreement) -> dict | None
# {"method", "point", "disagreement", "gains", "product", "ratios",
#  "ideal", "onFrontier"}
```

The `diplomacy_solver` route accepts an optional `bargaining: {frontier, disagreement}` object and returns `{pareto, nash, kalaiSmorodinsky}`.

## 4. Core Reference Implementation Code

### 4.1 Pareto staircase (`src/sim/diplomacyBargaining.ts`)

```ts
/** Keep only mutually non-dominated points as an increasing staircase. */
export function paretoFrontier(points: PayoffPoint[]): PayoffPoint[] {
  const unique = new Map<string, PayoffPoint>();
  for (const point of points) {
    if (!Number.isFinite(point.a) || !Number.isFinite(point.b)) continue;
    unique.set(`${point.a}|${point.b}`, point);
  }
  // Descending a: a point survives only if its b beats every point with more a.
  const sorted = [...unique.values()].sort((x, y) => y.a - x.a || y.b - x.b);
  const frontier: PayoffPoint[] = [];
  let maxB = Number.NEGATIVE_INFINITY;
  for (const point of sorted) {
    if (point.b > maxB) {
      frontier.push(point);
      maxB = point.b;
    }
  }
  return frontier.reverse();
}
```

### 4.2 Nash solution (`src/sim/diplomacyBargaining.ts`)

```ts
export function nashBargaining(frontier: PayoffPoint[], disagreement: PayoffPoint): BargainResult | null {
  const pareto = paretoFrontier(frontier);
  if (pareto.length === 0) return null;
  const holder: { best: { point: PayoffPoint; product: number } | null } = { best: null };
  const consider = (point: PayoffPoint) => {
    const ga = point.a - disagreement.a;
    const gb = point.b - disagreement.b;
    if (ga <= 0 || gb <= 0) return;
    const product = ga * gb;
    const best = holder.best;
    if (!best || product > best.product + 1e-12 || (Math.abs(product - best.product) <= 1e-12 && point.b > best.point.b)) {
      holder.best = { point: { a: point.a, b: point.b, label: point.label }, product };
    }
  };
  pareto.forEach(consider);
  for (let i = 1; i < pareto.length; i++) {
    const p = pareto[i - 1];
    const q = pareto[i];
    const da = p.a - disagreement.a;
    const db = p.b - disagreement.b;
    const ea = q.a - disagreement.a;
    const eb = q.b - disagreement.b;
    // f(t) = (da + t(ea-da))(db + t(eb-db)); solve f'(t) = 0.
    const quadratic = (ea - da) * (eb - db);
    const linear = da * (eb - db) + db * (ea - da);
    if (Math.abs(quadratic) < 1e-12) continue;
    const t = -linear / (2 * quadratic);
    if (t > 0 && t < 1) consider({ a: da + t * (ea - da) + disagreement.a, b: db + t * (eb - db) + disagreement.b });
  }
  if (!holder.best) return null;
  return result('nash', holder.best.point, disagreement, idealPoint(pareto), pareto);
}
```

The `holder` object (rather than a `let best`) keeps TypeScript's control-flow analysis from narrowing a closure-assigned variable to `never`.

### 4.3 Kalai-Smorodinsky ray intersection (`src/sim/diplomacyBargaining.ts`)

```ts
export function kalaiSmorodinsky(frontier: PayoffPoint[], disagreement: PayoffPoint): BargainResult | null {
  const pareto = paretoFrontier(frontier);
  if (pareto.length === 0) return null;
  const ideal = idealPoint(pareto);
  const spanA = ideal.a - disagreement.a;
  const spanB = ideal.b - disagreement.b;
  if (spanA <= 1e-12 || spanB <= 1e-12) return null;
  for (let i = 1; i < pareto.length; i++) {
    const p = pareto[i - 1];
    const q = pareto[i];
    const deltaA = q.a - p.a;
    const deltaB = q.b - p.b;
    // spanA·s - deltaA·t = p.a - d.a ; spanB·s - deltaB·t = p.b - d.b
    const det = spanA * -deltaB - spanB * -deltaA;
    if (Math.abs(det) < 1e-12) continue;
    const rhsA = p.a - disagreement.a;
    const rhsB = p.b - disagreement.b;
    const s = (rhsA * -deltaB - rhsB * -deltaA) / det;
    const t = (spanA * rhsB - spanB * rhsA) / det;
    if (s > 0 && s <= 1 + 1e-9 && t >= -1e-9 && t <= 1 + 1e-9) {
      const point = { a: disagreement.a + s * spanA, b: disagreement.b + s * spanB };
      return result('kalai-smorodinsky', point, disagreement, ideal, pareto);
    }
  }
  return null;
}
```

### 4.4 Leverage from the wargame (`src/sim/diplomacyBargaining.ts`)

```ts
export function leverageFromLanchester(result: {
  invariants: { attackerLosses: number; defenderLosses: number };
}): number {
  const attacker = Math.max(0, result.invariants.attackerLosses);
  const defender = Math.max(0, result.invariants.defenderLosses);
  const total = attacker + defender;
  if (total <= 1e-12) return 0;
  return clamp((defender - attacker) / total, -1, 1);
}

export function leverageFromSupply(report: {
  result: { colSums: number[]; totalDemand: number };
  alerts: unknown[];
}): { supplySatisfaction: number; bottlenecks: number } {
  const delivered = report.result.colSums.reduce((sum, value) => sum + value, 0);
  const satisfaction =
    report.result.totalDemand > 0 ? clamp(delivered / report.result.totalDemand, 0, 1) : 1;
  return { supplySatisfaction: satisfaction, bottlenecks: report.alerts.length };
}
```

### 4.5 Defection threshold and coalition stability (`src/sim/diplomacyBargaining.ts`)

```ts
export function defectionThreshold(
  faction: FactionStrength,
  leverage: BargainingLeverage,
  index: number,
  count: number,
): number {
  const pressure = pressureFor(leverage, index, count);
  const supplyPenalty = 1 - clamp(leverage.supplySatisfaction, 0, 1);
  const bottleneckPenalty = Math.min(1, leverage.bottlenecks / 6);
  const base =
    0.6 +
    0.35 * Math.max(0, pressure) +
    0.4 * supplyPenalty +
    0.15 * bottleneckPenalty -
    0.25 * clamp(faction.resolve, 0, 1);
  return round(Math.max(0.05, base));
}

// Inside solveCoalition:
left.forEach((faction, position) => {
  const base = disagreementUtility(faction, leverage, index.get(faction.id) as number, count);
  split[faction.id] = round(base + (gain * weights[position]) / totalWeight);
});

for (const faction of left) {
  const position = index.get(faction.id) as number;
  const threshold = defectionThreshold(faction, leverage, position, count);
  thresholds[faction.id] = threshold;
  const outside = disagreementUtility(faction, leverage, position, count) + threshold;
  if (split[faction.id] < outside - 1e-9) defectors.push(faction.id);
}
```

### 4.6 Era presets (`src/sim/eraCampaigns.ts`)

```ts
export const ERA_CAMPAIGNS: EraCampaign[] = [
  {
    id: 'mughal-1560',
    scenarioId: 'era-mughal-1560',
    title: 'Mughal-Rajput Consolidation',
    era: '1560s',
    blurb: 'Gunpowder forts, marriage alliances and the road through Rajputana.',
    terrainFriction: { road: 1, rail: 1.25, river: 0.85, canal: 1.1, sea: 1.4 },
    supplyCapacity: 0.85,
    corpusLabel: 'Mughal chronicles & Rajput treaties',
  },
  {
    id: 'deccan-1760',
    scenarioId: 'era-deccan-1760',
    title: 'Deccan-Maratha Logistics',
    era: '1760s',
    blurb: 'Monsoon roads, horse markets and the cost of a northern expedition.',
    terrainFriction: { road: 1.25, rail: 1.3, river: 0.75, canal: 1.1, sea: 1.15 },
    supplyCapacity: 0.72,
    corpusLabel: 'Peshwa daptar & Deccan bakhar',
  },
  {
    id: 'rail-1914',
    scenarioId: 'era-rail-1914',
    title: 'Continental Rail Mobilization',
    era: '1914',
    blurb: 'Timetables, frontier forts and the coal that feeds both.',
    terrainFriction: { road: 0.95, rail: 0.6, river: 1.1, canal: 1.05, sea: 1.3 },
    supplyCapacity: 1.35,
    corpusLabel: 'General staff plans & railway logs',
  },
];

/** Options understood by `supplyReport` for this era. */
export function eraSupplyOptions(campaign: EraCampaign): {
  modeFriction: Record<CorridorMode, number>;
  capacityScale: number;
} {
  return { modeFriction: campaign.terrainFriction, capacityScale: campaign.supplyCapacity };
}
```

### 4.7 Terrain-aware corridor cost (`src/sim/supplyTransport.ts`)

```ts
export interface TerrainOptions {
  modeFriction?: Partial<Record<CorridorMode, number>>;
  capacityScale?: number;
}

export function corridorEdgeCost(corridor: Corridor, raided: boolean, terrain: TerrainOptions = {}): number {
  const friction = Math.max(0.05, terrain.modeFriction?.[corridor.mode] ?? 1);
  const capacity = Math.max(1, corridor.capacity * Math.max(0.05, terrain.capacityScale ?? 1));
  const base = (corridor.lengthKm / capacity) * friction + corridor.tariff * 40 + 1;
  return raided ? base * 2.5 + 30 : base;
}
```

`shortestSupplyPath`, `supplyProblemFromScenario`, `planSupplyFlows` and `supplyReport` all forward the same `TerrainOptions`, so cost, routing and rendering agree.

### 4.8 Era switcher (`src/components/EraSheet.tsx`)

```tsx
<h3 className="section-title">
  <Landmark size={11} strokeWidth={1.8} aria-hidden /> Multi-era campaigns
</h3>
<div className="era-campaigns">
  {props.eras.map((campaign) => (
    <article key={campaign.id} className={`era-campaign ${campaign.id === props.activeEraId ? 'active' : ''}`}>
      <header className="era-campaign-head">
        <span className="kicker">{campaign.era}</span>
        <h4>{campaign.title}</h4>
      </header>
      <p className="muted small">{campaign.blurb}</p>
      <div className="era-campaign-meta">
        <Badge variant="outline">supply ×{campaign.supplyCapacity.toFixed(2)}</Badge>
        <Badge variant="outline">{campaign.corpusLabel}</Badge>
      </div>
      <code className="era-campaign-friction">{eraFrictionLabel(campaign)}</code>
      <button type="button" className="secondary-button" onClick={() => props.onEnterEra(campaign.id)}>
        {campaign.id === props.activeEraId ? 'Return to campaign' : 'Enter campaign'}
      </button>
    </article>
  ))}
</div>
```

### 4.9 Python mirror (`api/py/diplomacy_solver.py`)

```python
def nash_bargaining(frontier, disagreement):
    """Nash solution: maximise the product of gains over the frontier."""
    pareto = pareto_frontier(frontier)
    if not pareto:
        return None
    d_a, d_b = float(disagreement["a"]), float(disagreement["b"])
    best = None

    def consider(point):
        nonlocal best
        ga = point["a"] - d_a
        gb = point["b"] - d_b
        if ga <= 0 or gb <= 0:
            return
        product = ga * gb
        if (
            best is None
            or product > best["product"] + 1e-12
            or (abs(product - best["product"]) <= 1e-12 and point["b"] > best["point"]["b"])
        ):
            best = {"point": {"a": point["a"], "b": point["b"]}, "product": product}

    for point in pareto:
        consider(point)
    for i in range(1, len(pareto)):
        p, q = pareto[i - 1], pareto[i]
        da, db = p["a"] - d_a, p["b"] - d_b
        ea, eb = q["a"] - d_a, q["b"] - d_b
        quadratic = (ea - da) * (eb - db)
        linear = da * (eb - db) + db * (ea - da)
        if abs(quadratic) < 1e-12:
            continue
        t = -linear / (2 * quadratic)
        if 0 < t < 1:
            consider({"a": da + t * (ea - da) + d_a, "b": db + t * (eb - db) + d_b})
    if best is None:
        return None
    return _bargain_result("nash", best["point"], disagreement, pareto)
```

## 5. Failure Modes, MapLibre Test Rules & Vitest/pytest Invariants

### 5.1 Failure modes

| Failure | Symptom | Guard |
| --- | --- | --- |
| Degenerate frontier | Nash/KS return `null` | Callers fall back to the best improving point or the status quo |
| Disagreement above every point | No agreement | `null` result; coalition reports the status quo split |
| Non-monotone payoff list | Interior points dominate endpoints | `paretoFrontier` rebuilds the staircase first |
| Duplicate or non-finite points | Unstable tie-breaking | Deduplicated by `(a,b)`; non-finite entries dropped |
| `NaN` leverage | Threshold poisoning | `resolveLeverage` clamps to `[-1,1]` / `[0,1]` |
| Duplicate faction ids | Split collisions | `validateInput` throws |
| More than eight factions | Exponential blow-up | Capped at 8 (256 subsets) |
| Full coalition has no counterparty | One-dimensional frontier | Falls back to the best improving point |
| Fresh CRDT clock | Old strategy wins | `persistStrategy` merges the stored replica first |
| Unknown corridor ids in era data | Silent supply mismatch | `eraScenarios.test.ts` validates every corridor and basin reference |
| No era corpus | Empty Source Archive | Every era scenario has at least three sources |

### 5.2 MapLibre test rules

- The bargaining and era modules never import `maplibre-gl`.
- `EraSheet` is a Radix sheet, not a map panel; its switcher is tested through App with `MapWorkspace` mocked.
- Entering an era goes through `selectScenario`, so the map, year, path, strategy and recon all reset exactly as for any other scenario.
- Range sliders remain asserted as strings; the victory-threshold slider in the sandbox is a Radix slider driven through its value callback.
- The visual audit runs against a built preview so the MapLibre worker exists in `dist/`.

### 5.3 Vitest/pytest invariants

**Bargaining (`diplomacyBargaining.test.ts`)**

- the Pareto staircase drops dominated/duplicate points and handles single/non-finite inputs;
- Nash recovers `(20/3, 5)` on the asymmetric fixture and KS recovers `(40/7, 40/7)` with equal ideal-gain ratios;
- the two methods differ on the same frontier;
- an interior disagreement point yields positive gains that dominate it;
- nothing beats the disagreement point → both solvers return `null`;
- thresholds rise with supply stress/bottlenecks and asymmetry, fall with resolve;
- leverage derives from Lanchester losses and Sinkhorn reports;
- three factions produce 4 coalitions and four factions 11;
- a weak, unsupplied ally defects from a one-sided treaty;
- the full set is handled without a counterparty;
- invalid faction counts, duplicates and non-finite fields throw;
- repeated calls are byte-identical.

**Eras (`eraScenarios.test.ts`, `eraCampaigns.test.ts`)**

- three distinct era scenarios are registered in the library;
- hubs, corridors, decisions, options, events, basins and faction neighbours are internally consistent;
- every era has at least three archival sources;
- friction tensors, supply capacities, years and centers are all distinct;
- rail 1914 is more rail-efficient than Mughal 1560, and the Deccan has the lowest supply capacity;
- `eraSupplyOptions` forwards the tensor and capacity unchanged.

**App (`App.logistics.test.tsx`, `GrandStrategy.test.tsx`)**

- switching to the first era shows its title and marks it active on return;
- the Logistics tab renders the supply rows, recon actions and treaty desk.

**Python (`tests/python/test_diplomacy_solver.py`)**

- the frontier staircase matches;
- Nash and KS match the shared fixtures;
- the methods differ on the asymmetric frontier;
- an interior disagreement point yields positive gains;
- dominated frontiers return `None`;
- determinism and frontier membership.

**Command.**

```bash
npx vitest run src/sim/diplomacyBargaining.test.ts src/sim/eraCampaigns.test.ts src/data/eraScenarios.test.ts --reporter=dot --silent
python -m pytest tests/python/test_diplomacy_solver.py -q
```

## Level 10 extensions: weighted Nash, Shapley and the nucleolus

- **Weighted Nash** (`weightedNashBargaining`) maximises `?_i (u_i - d_i)^{a_i}` on each frontier segment. With `a = �` it reproduces Nash; the shared fixture (`frontier [(0,10),(8,4),(10,0)]`, `d = (0,0)`, weights `[4,1]`) returns `(8,4)` in both TypeScript and `api/py/diplomacy_solver.py::weighted_nash_bargaining`.
- **Shapley value** (`shapleyValue`) is exact over the `2^n` coalition values, `f_i = S_{S?N\{i}} |S|!(n-|S|-1)!/n! � (v(S?i) - v(S))`, and is efficient by construction.
- **Core check** (`coreStability`) reports every blocking coalition with `v(C) - x(C) > 0`, the maximum excess and the efficiency gap.
- **Nucleolus** (`nucleolus`) is exact for up to four players: stage 1 enumerates all vertices of the `(x, e)` polytope to find the least core `e*`; stage 2 enumerates vertices of the optimal face and keeps the allocation whose sorted excess vector is lexicographically smallest.

Invariants (`diplomacyBargaining.test.ts`): weighted Nash shifts toward the heavier player and recovers Nash at equal weights; Shapley is efficient and symmetric on `v(C)=|C|�`, gives a dummy its marginal, and validates players; the core flags the three blocking pairs of the majority game and is stable on the convex game; the nucleolus is `(3,3,3)`, `(5,5)` and `(1/3,1/3,1/3)` on the symmetric, two-player and majority games; the exact computation is capped at four players.
