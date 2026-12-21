# 01 · Lanchester PDE & Sinkhorn Supply Transport

> **Modules:** `src/sim/lanchesterPde.ts`, `src/sim/supplyTransport.ts`
> **Tests:** `src/sim/lanchesterPde.test.ts`, `src/sim/supplyTransport.test.ts`, `tests/python/test_counterfactual.py`
> **Python mirror:** `api/py/counterfactual.py::sinkhorn_transport`

## 1. Purpose & Simulation/Bandwidth Problem Solved

The war game needs two things that a turn counter cannot provide: a continuous description of how two armies wear each other down across terrain, and a principled way to split finite depot rations between competing sectors when some roads are interdicted.

**Lanchester PDE.** `lanchesterPde.ts` integrates a 2D battlefield on a cell grid. Two attrition laws are available:

- **Square law** - aimed fire: a unit's losses are proportional to the enemy force facing it.
- **Linear law** - area fire: losses are proportional to the product of the engaged forces.

Supply is a diffusing scalar field with a source term and a draw proportional to engaged forces; combat effectiveness saturates with supply. The solver is explicit FTCS, so it is only conditionally stable. `cflLimit` computes the admissible step and `solveLanchester` clamps to 90% of it. The solver audits three invariants every run: non-negative forces and supply, exact booking of every removed unit as a loss, and supply in = supply out plus the diffusive residual.

**Sinkhorn transport.** `supplyTransport.ts` allocates depot rations `r` across sector requirements `c` over an interdiction cost matrix `C` by solving the entropic optimal-transport problem

```text
min_{P ∈ U(r,c)}  ⟨C, P⟩ − ε H(P)
```

Sinkhorn-Knopp alternates two matrix scalings, so each iteration is `O(R·C)` and converges geometrically for `ε > 0`. The problem is balanced with a dummy *unmet demand* row and a dummy *surplus* column, so short or over-full depots keep exact marginals. The UI receives only aggregated per-corridor flows (`SupplyFlow[]`, at most one entry per corridor) rather than the dense depot × sector plan; that is the bandwidth win for the map layer, while the dense plan stays in the strategy panel.

The same OT routine is mirrored in Python (`api/py/counterfactual.py`) and exposed as an optional `transport` field on the existing `counterfactual` route.

## 2. Architecture & Data Flow Diagram

```text
                       ┌─────────────────────────── src/sim/lanchesterPde.ts ───────────────────────────┐
 scenario.hubs ───────► battlefieldFromHubs ─────► LanchesterGrid ─────► cflLimit
                                                          │                │
                                                          ▼                ▼
                                                   solveLanchester ◄── dtUsed = min(dt, 0.9·limit)
                                                          │
                              ┌───────────────────────────┼────────────────────────────┐
                              ▼                           ▼                            ▼
                       frames[] (curves)          finalGrid               invariants (mass/supply/min force)
                              │
                              ▼
                    GrandStrategy Attrition tab (Sparkline + gauges)

                       ┌─────────────────────────── src/sim/supplyTransport.ts ──────────────────────────┐
 scenario.hubs + corridors ──► supplyProblemFromScenario ──► TransportProblem ──► sinkhornTransport
                                        │                           │                    │
                                 shortestSupplyPath          raided corridors           ▼
                                  (Dijkstra)                        │            TransportResult
                                        └──────────────┐            │             │        │
                                                       ▼            ▼             ▼        ▼
                                                  planSupplyFlows ──► SupplyFlow[]   supplyAlerts
                                                       │                 │              │
                                                       ▼                 ▼              ▼
                                              MapWorkspace      supply layers    GrandStrategy badges
                                                       └──────────► supplyReport() ◄──────┘
```

**Flow notes.**

1. The battlefield is seeded from hub coordinates, population and wealth; western hubs hold the attacker, eastern hubs the defender.
2. `cflLimit` runs before any integration. The binding constraint (diffusion or attrition) is surfaced in the UI badge.
3. Losses are subtracted from the force fields and accumulated in the same loop, so the only source of mass error is floating-point rounding.
4. The transport problem is built from capitals/ports (depots) and forts/cities/shrines (sectors); the cost between them is the cheapest corridor path.
5. `supplyReport` is the single UI entry point: it returns the plan, alerts and routed flows, and `MapWorkspace` turns the flows into line features through the pure `src/map/overlayData.ts` builders.

## 3. Public TypeScript/Python Contracts & Governing Equations

### 3.1 Lanchester contracts

```ts
export type AttritionLaw = 'square' | 'linear';

export interface LanchesterGrid {
  rows: number;
  cols: number;
  cellKm: number;
  attacker: Float64Array;
  defender: Float64Array;
  supply: Float64Array;
}

export interface LanchesterParams {
  law?: AttritionLaw;
  attackerEfficiency?: number;   // α: defender losses per attacker
  defenderEfficiency?: number;   // β: attacker losses per defender
  supplyDiffusion?: number;     // κ
  supplySource?: Float64Array;  // q per cell
  attackerSupplyDraw?: number;  // ρA
  defenderSupplyDraw?: number;  // ρD
  supplyHalfSaturation?: number;
  frontCoupling?: number;       // φ
  dt?: number;
  steps?: number;
  recordFields?: boolean;
}

export interface CflReport {
  limit: number;
  diffusionLimit: number;
  attritionLimit: number;
  binding: 'diffusion' | 'attrition' | 'none';
}
```

`LanchesterResult` carries `frames`, optional `fieldFrames`, `finalGrid`, `dtUsed`, `clamped`, `cfl` and an `invariants` record (`attackerMassError`, `defenderMassError`, `massError`, `minForce`, `minSupply`, `supplyAdded`, `supplyConsumed`, `supplyError`).

### 3.2 Transport contracts

```ts
export interface TransportProblem {
  supply: number[];    // depot rations  (rows)
  demand: number[];    // sector needs    (columns)
  cost: number[][];    // interdiction cost
  epsilon?: number;
  iterations?: number;
  tolerance?: number;
  unmetPenalty?: number;
  relaxation?: number; // Sinkhorn over-relaxation ω ∈ [1, 1.95]
}

export interface TransportResult {
  plan: number[][];
  rowSums: number[];
  colSums: number[];
  unmet: number[];
  surplus: number[];
  transportCost: number;
  sectorCost: number[];
  entropy: number;
  objective: number;
  epsilon: number;
  iterations: number;
  converged: boolean;
  rowError: number;
  colError: number;
  totalSupply: number;
  totalDemand: number;
}
```

### 3.3 Governing equations

| Quantity | Equation |
| --- | --- |
| Square-law attrition | `dA/dt = −β·D̃`, `dD/dt = −α·Ã` |
| Linear-law attrition | `dA/dt = −β·A·D̃/s`, `dD/dt = −α·D·Ã/s`, `s = max(1, A + D)` |
| Front kernel | `D̃ = (1−φ)·D + φ·mean(D_left, D_right, D_up, D_down)` |
| Supply diffusion | `∂S/∂t = κ∇²S + q − ρA·A − ρD·D` |
| Combat effectiveness | `e(S) = S / (S + S½)` |
| CFL bound | `Δt ≤ min(Δx² / 4κ, 1 / max(α, β))` |
| Sinkhorn fixed point | `u = r / (K v)`, `v = c / (Kᵀ u)`, `K = exp(−C/ε)` |
| OT objective | `min_{P∈U(r,c)} ⟨C,P⟩ − εH(P)` |
| Marginals | `Σ_j P_ij = r_i`, `Σ_i P_ij = c_j` |
| Balanced extension | `P_ext = [[P, surplus], [unmet, 0]]` |

The CFL bound follows from the 5-point Laplacian: explicit diffusion in 2D is monotone only when `κΔt/Δx² ≤ 1/4`. The attrition bound keeps each Euler step from removing more than the local force.

### 3.4 Python contract

```python
sinkhorn_transport(supply, demand, cost, epsilon=None, iterations=240,
                   tolerance=1e-9, unmet_penalty=None, relaxation=1.0) -> dict
```

The returned dictionary uses the same camelCase field names as the TypeScript result (`plan`, `rowSums`, `colSums`, `unmet`, `surplus`, `transportCost`, `sectorCost`, `entropy`, `objective`, `epsilon`, `iterations`, `converged`, `rowError`, `colError`, `totalSupply`, `totalDemand`).

## 4. Core Reference Implementation Code

### 4.1 CFL guard (`src/sim/lanchesterPde.ts`)

```ts
/** Largest explicit FTCS step that keeps diffusion and attrition monotone. */
export function cflLimit(grid: LanchesterGrid, params: LanchesterParams = {}): CflReport {
  requireGrid(grid);
  const law = params.law ?? 'square';
  const alpha = Math.max(0, params.attackerEfficiency ?? 0.024);
  const beta = Math.max(0, params.defenderEfficiency ?? 0.02);
  const diffusion = Math.max(0, params.supplyDiffusion ?? 8);
  const dx = grid.cellKm;
  const diffusionLimit = diffusion > 0 ? (dx * dx) / (4 * diffusion) : Number.POSITIVE_INFINITY;
  const peakForce = Math.max(1, maxField(grid.attacker), maxField(grid.defender));
  const rate = law === 'square' ? Math.max(alpha, beta) : Math.max(alpha, beta) * peakForce;
  const attritionLimit = rate > 0 ? 1 / rate : Number.POSITIVE_INFINITY;
  const limit = Math.min(diffusionLimit, attritionLimit);
  const binding: CflReport['binding'] =
    !Number.isFinite(limit) ? 'none' : diffusionLimit <= attritionLimit ? 'diffusion' : 'attrition';
  return { limit, diffusionLimit, attritionLimit, binding };
}
```

### 4.2 One explicit step (`src/sim/lanchesterPde.ts`, core loop)

```ts
const dx2 = cellKm * cellKm;
let attackerLosses = 0;
let defenderLosses = 0;
let supplyAdded = 0;
let supplyConsumed = 0;

for (let r = 0; r < rows; r++) {
  for (let c = 0; c < cols; c++) {
    const i = r * cols + c;
    // Neumann boundaries: clamp the neighbour index.
    const left = r * cols + Math.max(0, c - 1);
    const right = r * cols + Math.min(cols - 1, c + 1);
    const up = Math.max(0, r - 1) * cols + c;
    const down = Math.min(rows - 1, r + 1) * cols + c;
    const laplacian = (s[left] + s[right] + s[up] + s[down] - 4 * s[i]) / dx2;
    const replenish = Math.max(0, source ? source[i] : 0);
    const draw = drawA * a[i] + drawD * d[i];
    supplyAdded += replenish * dt;
    // Operator splitting: diffuse + replenish, then consume what is available.
    const available = Math.max(0, s[i] + dt * (diffusion * laplacian + replenish));
    const consumed = Math.min(available, draw * dt);
    supplyConsumed += consumed;
    next.supply[i] = available - consumed;

    // Supply modulates combat effectiveness with a saturating curve.
    const effectiveness = s[i] / (s[i] + half);
    const forceA = Math.max(0, a[i]);
    const forceD = Math.max(0, d[i]);
    // Attrition is driven by enemy strength in the cell and along the front.
    const enemyD = (1 - front) * forceD + (front * (d[left] + d[right] + d[up] + d[down])) / 4;
    const enemyA = (1 - front) * forceA + (front * (a[left] + a[right] + a[up] + a[down])) / 4;
    let rawLossA: number;
    let rawLossD: number;
    if (law === 'square') {
      rawLossA = beta * enemyD * effectiveness;
      rawLossD = alpha * enemyA * effectiveness;
    } else {
      const scale = Math.max(1, forceA + forceD);
      rawLossA = (beta * forceA * enemyD * effectiveness) / scale;
      rawLossD = (alpha * forceD * enemyA * effectiveness) / scale;
    }
    const lossA = Math.min(forceA, Math.max(0, rawLossA * dt));
    const lossD = Math.min(forceD, Math.max(0, rawLossD * dt));
    attackerLosses += lossA;
    defenderLosses += lossD;
    next.attacker[i] = forceA - lossA;
    next.defender[i] = forceD - lossD;
  }
}
```

### 4.2.1 Invariant audit (`src/sim/lanchesterPde.ts`)

```ts
const initial = initialAttacker + initialDefender;
const final = finalAttacker + finalDefender;
const losses = attackerLosses + defenderLosses;
const massError = initial - final - losses;
const supplyError = initialSupply + supplyAdded - supplyConsumed - finalSupply;
```

The result exposes `massError` and `supplyError` directly so tests can assert them without re-deriving the bookkeeping.

### 4.3 Sinkhorn core (`src/sim/supplyTransport.ts`)

```ts
// Balanced extended problem: extra row for unmet demand, extra column for surplus.
const extRows = rows + 1;
const extCols = cols + 1;
const supplyExt = new Float64Array(extRows);
const demandExt = new Float64Array(extCols);
problem.supply.forEach((value, index) => (supplyExt[index] = value));
problem.demand.forEach((value, index) => (demandExt[index] = value));
supplyExt[rows] = Math.max(0, totalDemand - totalSupply);
demandExt[cols] = Math.max(0, totalSupply - totalDemand);

const kernel = new Float64Array(extRows * extCols);
const shift = minCost;
for (let i = 0; i < rows; i++) {
  for (let j = 0; j < cols; j++) {
    kernel[i * extCols + j] = Math.exp(-clamp((problem.cost[i][j] - shift) / epsilon, 0, 700));
  }
  kernel[i * extCols + cols] = 1;
}
for (let j = 0; j < cols; j++) kernel[rows * extCols + j] = Math.exp(-clamp((unmetPenalty - shift) / epsilon, 0, 700));
kernel[rows * extCols + cols] = 1;

for (let iteration = 0; iteration < iterations; iteration++) {
  // u_i = r_i / (K v)_i
  for (let i = 0, base = 0; i < extRows; i++) {
    let denominator = 0;
    for (let j = 0; j < extCols; j++, base++) denominator += kernel[base] * v[j];
    u[i] = relaxed(u[i], denominator > 1e-300 ? supplyExt[i] / denominator : 0);
  }
  // v_j = c_j / (Kᵀ u)_j
  for (let j = 0; j < extCols; j++) {
    let denominator = 0;
    for (let i = 0, cursor = j; i < extRows; i++, cursor += extCols) denominator += kernel[cursor] * u[i];
    v[j] = relaxed(v[j], denominator > 1e-300 ? demandExt[j] / denominator : 0);
  }
  // ... periodic row-residual convergence check ...
}
```

### 4.4 Bottleneck classification (`src/sim/supplyTransport.ts`)

```ts
if (satisfaction < 0.5) {
  severity = 'critical';
  reason = 'depot rations cannot cover demand';
} else if (satisfaction < threshold) {
  severity = 'strained';
  reason = 'partial coverage';
} else if (averageCost > meanCost * 1.6 && meanCost > 0) {
  severity = 'strained';
  reason = 'interdicted route raises delivered cost';
}
```

### 4.5 UI aggregation (`src/sim/supplyTransport.ts`)

```ts
/** One-shot supply picture for the UI: allocation, alerts and routed flows. */
export function supplyReport(scenario: Scenario, options: SupplyReportOptions = {}): SupplyReport {
  const { problem, depotIds, sectorIds } = supplyProblemFromScenario(scenario, options);
  const result = sinkhornTransport({ ...problem, relaxation: options.relaxation ?? 1.6 });
  const raided = new Set(options.raidedCorridors ?? []);
  return {
    result,
    depotIds,
    sectorIds,
    alerts: supplyAlerts(result),
    flows: planSupplyFlows(scenario, result, depotIds, sectorIds, raided),
  };
}
```

### 4.6 Python mirror (`api/py/counterfactual.py`)

```python
def sinkhorn_transport(supply, demand, cost, epsilon=None, iterations=240,
                       tolerance=1e-9, unmet_penalty=None, relaxation=1.0):
    """Sinkhorn-Knopp entropic optimal transport with unmet/surplus balancing.

    Mirrors sinkhornTransport in src/sim/supplyTransport.ts: same extended
    problem, convergence checks and field names, so both engines agree.
    """
    # ... validation ...
    for iteration in range(iterations):
        for i in range(ext_rows):
            base = i * ext_cols
            denominator = 0.0
            for j in range(ext_cols):
                denominator += kernel[base + j] * v[j]
            u[i] = _transport_relax(u[i], supply_ext[i] / denominator if denominator > 1e-300 else 0.0, omega)
        for j in range(ext_cols):
            denominator = 0.0
            cursor = j
            for i in range(ext_rows):
                denominator += kernel[cursor] * u[i]
                cursor += ext_cols
            v[j] = _transport_relax(v[j], demand_ext[j] / denominator if denominator > 1e-300 else 0.0, omega)
        # ... row-residual convergence check every 8 iterations ...
```

The route handler accepts the same problem under an optional key:

```python
transport = data.get("transport")
if isinstance(transport, dict):
    result["transport"] = sinkhorn_transport(
        transport.get("supply") or [],
        transport.get("demand") or [],
        transport.get("cost") or [],
        epsilon=transport.get("epsilon"),
        iterations=transport.get("iterations") or 240,
        tolerance=transport.get("tolerance") or 1e-9,
        unmet_penalty=transport.get("unmetPenalty"),
        relaxation=transport.get("relaxation") or 1.0,
    )
```

## 5. Failure Modes, MapLibre Test Rules & Vitest/pytest Invariants

### 5.1 Failure modes

| Failure | Symptom | Guard |
| --- | --- | --- |
| Requested `Δt` above the CFL bound | Oscillating or negative supply | `dtUsed = min(dt, 0.9·limit)`, `clamped` reported |
| Attrition removes more than the local force | Negative armies | `loss = min(force, max(0, raw·dt))` |
| Losses not booked | Mass appears or vanishes | `massError = initial − final − losses` asserted `< 1e-6` |
| Supply consumed more than available | Supply balance drifts | `consumed = min(available, draw·dt)` |
| Kernel underflow at tiny `ε` | All-zero rows, NaN scalings | Cost shifted by `minCost`, exponent clamped to 700, denominator floored at `1e-300` |
| Depots short of demand | Sinkhorn marginals infeasible | Dummy unmet row with a penalty cost |
| Depots exceed demand | Mass has nowhere to go | Dummy surplus column |
| Non-convergence | Wrong-looking allocation | `converged`, `rowError` and `iterations` returned |
| NaN / negative / ragged inputs | Silent garbage | `validate` throws before any arithmetic |
| Disconnected depot/sector | Infinite path cost | Fallback `haversine·0.25 + 400` |

### 5.2 MapLibre test rules

- `maplibre-gl` is imported only by `MapWorkspace`. Unit tests mock the component (`vi.mock('./components/MapWorkspace', ...)`), never the real map.
- Supply line features are built by `src/map/overlayData.ts`, a pure module tested in jsdom. Assert on the GeoJSON (`coordinates`, `volume`), not on MapLibre layers.
- Range sliders are asserted as strings (`toHaveValue('1560')`); numeric inputs use `fireEvent.change`.
- The visual audit must run against a build (`npm run build`) so the MapLibre worker exists; the dev server cannot render the WebGL layers.

### 5.3 Vitest/pytest invariants

**Lanchester (`lanchesterPde.test.ts`)**

- invalid grid shapes throw;
- `cflLimit` reports the binding constraint (diffusion for tiny cells, attrition for large ones);
- an unstable requested step is clamped to 90% of the limit;
- 200 steps keep forces non-negative and mass/supply errors below `1e-6`;
- a supply spike diffuses while total supply is conserved;
- the higher-efficiency side prevails under the square law;
- repeated runs are identical and `recordFields` yields `steps + 1` frames;
- every removed unit is booked exactly once per step;
- `battlefieldFromHubs` produces two-sided, positive fields.

**Transport (`supplyTransport.test.ts`)**

- validation rejects empty, ragged, NaN, negative or zero-mass problems;
- a diagonal assignment is reproduced at low `ε`;
- `rowSums + surplus = supply` and `colSums + unmet = demand` for every entry;
- short depots produce unmet demand and a `critical` alert;
- surplus depots produce no alert;
- transposing the problem transposes the plan;
- entropy falls as `ε` falls and `objective = transportCost − ε·entropy`;
- interdiction moves allocation away from the raided edge and raises cost;
- a 12×16 problem solves under 2 ms at the median (with `ω = 1.6`);
- scenario routing yields finite costs, real corridor ids and sorted flows.

**Python (`tests/python/test_counterfactual.py`)**

- the shared fixture `[1,1]×[1,1]`, `C=[[0,2],[2,0]]`, `ε=0.4` gives `P₀₀ = 0.9933071490757152` in **both** engines;
- marginals and unmet/surplus balance;
- short depots leave unmet demand;
- invalid problems raise `ValueError`;
- transpose symmetry, entropy monotonicity and relaxation iteration count.

**Command.**

```bash
npx vitest run src/sim/lanchesterPde.test.ts src/sim/supplyTransport.test.ts --reporter=dot --silent
python -m pytest tests/python/test_counterfactual.py -q
```
