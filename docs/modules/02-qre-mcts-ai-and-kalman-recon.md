# 02 · QRE/MCTS AI & Kalman Recon

> **Modules:** `src/sim/gameTheoryAi.ts`, `src/sim/reconKalman.ts`
> **Tests:** `src/sim/gameTheoryAi.test.ts`, `src/sim/reconKalman.test.ts`
> **Python mirror:** `api/py/diplomacy_solver.py::calibrate_logit_lambda`

## 1. Purpose & Simulation/Bandwidth Problem Solved

The commander has to choose one policy lever per decade from a discrete set under two kinds of uncertainty: **strategic** (which move will pay off after several turns) and **informational** (what the enemy is actually doing behind fog of war).

**Bounded-rationality game theory.** `gameTheoryAi.ts` implements logit Quantal Response Equilibrium for normal-form games and an MCTS-UCB1 search over the grand-strategy turn engine. QRE replaces exact best response with a softmax over expected utilities, giving a one-parameter family of equilibria indexed by λ: λ → 0 is uniform play, λ → ∞ approaches Nash. The same λ calibrates the commander's prior and rollout policy, and can be fitted from observed choices by maximum likelihood. MCTS handles the sequential, stochastic part: UCB1 balances exploiting the best decade so far against exploring unvisited levers.

**Fog-of-war reconnaissance.** `reconKalman.ts` keeps a 4D Gaussian belief over `[lon, lat, vLon, vLat]` with a constant-velocity transition. Recon actions and archival folios arrive as noisy position measurements with different variances. Each innovation is scored by its Mahalanobis distance: contacts outside the χ² gate are treated as **deception decoys** and reported with a Bayesian decoy posterior instead of corrupting the mean. The 95% confidence ellipse is computed from the 2×2 position block and rendered on the map.

**Bandwidth/compute profile.** The Kalman state is a fixed 4-vector plus a 4×4 matrix - O(1) memory per step - and the session keeps at most 60 steps of history. MCTS allocates one node per simulation, so the tree is bounded by `simulations` (48 by default), and every leaf evaluation reuses the deterministic turn engine. Neither module touches the network.

## 2. Architecture & Data Flow Diagram

```text
 ┌──────────────────── src/sim/gameTheoryAi.ts ─────────────────────┐
 StrategyState ──► MCTS root ──► selection (UCB1) ──► expansion
                        ▲                                │
                        │                                ▼
                        │                        advanceDecade rollouts
                        │                                │
                        └──────── backprop ◄── reward ────┘
                        │
                        ▼
          prior = logitChoice(one-step utilities, λ)
                        │
            ┌───────────┴────────────┐
            ▼                        ▼
       CommanderReport        calibrateLogitLambda (λ̂ by MLE)
       (visits, QRE, posture)          │
            │                         ▼
            ▼                  api/py/diplomacy_solver.py
      GrandStrategy UI         calibrate_logit_lambda (parity)

 ┌──────────────────── src/sim/reconKalman.ts ──────────────────────┐
 ReconContact ──► predict ──► innovation ν ──► S = HP Hᵀ + R
 (recon | archive)     │            │                    │
                       ▼            ▼                    ▼
                 KalmanState   Mahalanobis d²     decoy posterior
                       │            │                    │
                       │      gate d² > χ²₂(0.99) ───────┤
                       ▼            │                    ▼
               confidenceEllipse  accepted?        ReconStep (gated)
                       │            │
                       ▼            ▼
              ellipsePolygon    ReconSession (state, accepted, gated, history)
                       │
                       ▼
               overlayData.reconEllipseFeature ──► MapWorkspace
```

**Flow notes.**

1. `mctsCommand` builds a QRE prior from a one-decade lookahead, then searches full decades with UCB1. The prior is also the rollout policy.
2. Fog of war enters only as observation noise on evaluations; the underlying simulation stays deterministic.
3. Every contact goes through `predict` first, so the covariance grows with elapsed time even when a contact is gated.
4. Accepted contacts use the Joseph-form update; gated contacts keep the prediction.
5. `reconReadout` is the compact interface consumed by the map and the strategy panel.

## 3. Public TypeScript/Python Contracts & Governing Equations

### 3.1 Game-theory contracts

```ts
export interface NormalFormGame {
  rowPayoffs: number[][];
  colPayoffs: number[][];
  rowActions?: string[];
  colActions?: string[];
}

export interface QreResult {
  row: number[];
  col: number[];
  lambda: number;
  iterations: number;
  residual: number;
}

export interface CommanderConfig {
  simulations?: number;
  exploration?: number;
  lambda?: number;
  fog?: number;
  horizon?: number;
  seed?: bigint | string | number;
}

export interface CommanderReport {
  recommendation: PolicyLever | null;
  moves: { policy: PolicyLever | null; key: PolicyLever | 'hold'; visits: number; meanValue: number }[];
  qre: Record<PolicyLever | 'hold', number>;
  posture: 'hawk' | 'dove' | 'balanced' | 'gambit';
  postureMeta: { label: string; tone: string; description: string };
  simulations: number;
  nodes: number;
  fog: number;
  horizon: number;
  seedLabel: string;
}

export interface CalibrationResult {
  lambda: number;
  logLikelihood: number;
  probabilities: number[];
  gridPoints: number;
}
```

### 3.2 Recon contracts

```ts
export type Matrix = number[][];

export interface KalmanState {
  mean: number[];
  covariance: Matrix;
}

export interface MeasurementUpdate {
  state: KalmanState;
  innovation: number[];
  innovationCovariance: Matrix;
  gain: Matrix;
  mahalanobis: number;
}

export interface ConfidenceEllipse {
  center: [number, number];
  semiMajor: number;
  semiMinor: number;
  angle: number;
  area: number;
  confidence: number;
  chiSquare: number;
}

export interface ReconContact {
  id: string;
  source: 'recon' | 'archive';
  z: [number, number];
  variance: number;
  label?: string;
  year?: number;
}

export interface ReconSession {
  state: KalmanState;
  epoch: number;
  accepted: number;
  gated: number;
  history: ReconStep[];
}
```

### 3.3 Governing equations

| Quantity | Equation |
| --- | --- |
| Logit choice | `p_i = exp(λ(u_i − max u)) / Σ_j exp(λ(u_j − max u))` |
| QRE fixed point | `p_i ∝ exp(λ·u_i(q))`, `q_j ∝ exp(λ·v_j(p))` |
| UCB1 | `mean + c·√(ln(parentVisits) / visits)` |
| Decoy posterior | `p(decoy \| d²) = π / (π + (1−π)·e^(−d²/2))` |
| χ² gate (2 DOF) | `d² > −2 ln(1−p)` |
| Kalman predict | `x⁻ = Fx`, `P⁻ = FPFᵀ + Q` |
| Kalman gain | `K = P⁻Hᵀ(HP⁻Hᵀ + R)⁻¹` |
| Kalman update | `x = x⁻ + K(z − Hx⁻)` |
| Joseph form | `P = (I−KH)P⁻(I−KH)ᵀ + KRKᵀ` |
| Mahalanobis | `d² = νᵀS⁻¹ν`, `S = HP⁻Hᵀ + R` |
| Ellipse | `k = −2 ln(1−p)`, `a = √(kλ₁)`, `b = √(kλ₂)`, area `π·k·√det P` |

### 3.4 Python contract

```python
calibrate_logit_lambda(utilities, counts, grid=None) -> dict
# {"lambda": float, "logLikelihood": float, "probabilities": list[float], "gridPoints": int}
```

The grid is `0, 0.25, …, 20` by default, ties keep the first maximum and probabilities are floored at `1e-12`, exactly as in TypeScript.

## 4. Core Reference Implementation Code

### 4.1 Logit choice and QRE (`src/sim/gameTheoryAi.ts`)

```ts
/** Stable softmax over utilities: p_i ∝ exp(λ (u_i - max u)). */
export function logitChoice(utilities: number[], lambda: number): number[] {
  if (utilities.length === 0) return [];
  if (!Number.isFinite(lambda) || lambda < 0) throw new Error('logit lambda must be finite and non-negative');
  const top = Math.max(...utilities);
  const exps = utilities.map((value) => Math.exp(lambda * (value - top)));
  const total = exps.reduce((sum, value) => sum + value, 0) || 1;
  return exps.map((value) => value / total);
}

/** Logit quantal-response equilibrium by simultaneous softmax best response. */
export function logitQre(game: NormalFormGame, lambda: number, options: QreOptions = {}): QreResult {
  validateGame(game);
  const lambdaUsed = clamp(lambda, 0, 200);
  const maxIterations = Math.max(1, Math.floor(options.maxIterations ?? 400));
  const tolerance = Math.max(1e-12, options.tolerance ?? 1e-10);
  const rows = game.rowPayoffs.length;
  const cols = game.rowPayoffs[0].length;
  let row = new Array<number>(rows).fill(1 / rows);
  let col = new Array<number>(cols).fill(1 / cols);
  let iterations = 0;
  let residual = Number.POSITIVE_INFINITY;
  for (let iteration = 0; iteration < maxIterations; iteration++) {
    iterations = iteration + 1;
    const rowUtilities = game.rowPayoffs.map((payoffs) =>
      payoffs.reduce((sum, payoff, j) => sum + payoff * col[j], 0),
    );
    const colUtilities = Array.from({ length: cols }, (_, j) =>
      game.colPayoffs.reduce((sum, payoffs, i) => sum + row[i] * payoffs[j], 0),
    );
    const nextRow = logitChoice(rowUtilities, lambdaUsed);
    const nextCol = logitChoice(colUtilities, lambdaUsed);
    residual = Math.max(
      ...nextRow.map((value, i) => Math.abs(value - row[i])),
      ...nextCol.map((value, j) => Math.abs(value - col[j])),
    );
    row = nextRow;
    col = nextCol;
    if (residual < tolerance) break;
  }
  return { row, col, lambda: lambdaUsed, iterations, residual };
}
```

### 4.2 UCB1 (`src/sim/gameTheoryAi.ts`)

```ts
/** UCB1 score for a child; unvisited children are infinitely promising. */
export function ucb1(parentVisits: number, childVisits: number, childValue: number, exploration = 1.15): number {
  if (childVisits === 0) return Number.POSITIVE_INFINITY;
  return childValue / childVisits + exploration * Math.sqrt(Math.log(Math.max(1, parentVisits)) / childVisits);
}
```

### 4.3 MCTS selection, expansion, rollout, backprop (`src/sim/gameTheoryAi.ts`)

```ts
const priorUtilities = COMMANDER_MOVES.map((move) => {
  const next = advanceDecade(state, move, scenario);
  return commanderReward(next) + rng.normal() * fog;
});
const prior = logitChoice(priorUtilities, lambda);

for (let simulation = 0; simulation < simulations; simulation++) {
  const path: MctsNode[] = [root];
  let node = root;
  // Selection.
  while (node.untried.length === 0 && node.children.size > 0 && !node.state.done) {
    let best: MctsNode | null = null;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const child of node.children.values()) {
      const score = ucb1(node.visits, child.visits, child.value, exploration);
      if (score > bestScore) {
        bestScore = score;
        best = child;
      }
    }
    if (!best) break;
    node = best;
    path.push(node);
  }
  // Expansion.
  if (node.untried.length > 0 && !node.state.done) {
    const index = rng.int(node.untried.length);
    const [move] = node.untried.splice(index, 1);
    const nextState = advanceDecade(node.state, move, scenario);
    const child = makeNode(nextState);
    node.children.set(moveKey(move), child);
    node = child;
    nodes++;
    path.push(node);
  }
  // Rollout.
  const depth = path.length - 1;
  const finalState = rolloutPolicy(node.state, scenario, prior, rng, Math.max(0, horizon - depth));
  const reward = commanderReward(finalState) + rng.normal() * fog;
  // Backpropagation.
  for (const visited of path) {
    visited.visits++;
    visited.value += reward;
  }
}
```

### 4.4 Posture and λ calibration (`src/sim/gameTheoryAi.ts`)

```ts
export function policyPosture(probabilities: Record<PolicyLever | 'hold', number>): Posture {
  const aggression: Record<PolicyLever | 'hold', number> = {
    tariff: 1, naval: 0.8, debasement: 0.6, granary: -0.6, alliance: -0.8, hold: 0,
  };
  let score = 0;
  let total = 0;
  for (const key of Object.keys(aggression) as (PolicyLever | 'hold')[]) {
    score += aggression[key] * (probabilities[key] ?? 0);
    total += probabilities[key] ?? 0;
  }
  const normalised = total > 0 ? score / total : 0;
  if ((probabilities.debasement ?? 0) > 0.34) return 'gambit';
  if (normalised > 0.22) return 'hawk';
  if (normalised < -0.22) return 'dove';
  return 'balanced';
}

export function calibrateLogitLambda(utilities: number[], counts: number[], grid?: number[]): CalibrationResult {
  // ... validation ...
  const lambdas = grid ?? Array.from({ length: 81 }, (_, index) => index * 0.25);
  let best: CalibrationResult = { lambda: 0, logLikelihood: Number.NEGATIVE_INFINITY, probabilities: [], gridPoints: lambdas.length };
  for (const lambda of lambdas) {
    const probabilities = logitChoice(utilities, lambda);
    let logLikelihood = 0;
    for (let i = 0; i < probabilities.length; i++) {
      logLikelihood += counts[i] * Math.log(Math.max(probabilities[i], 1e-12));
    }
    if (logLikelihood > best.logLikelihood) {
      best = { lambda, logLikelihood, probabilities, gridPoints: lambdas.length };
    }
  }
  return best;
}
```

The shared fixture `utilities = [0, 1, 0.5, -0.5]`, `counts = [10, 40, 30, 5]` yields **λ̂ = 1.25** in both engines.

### 4.5 Kalman predict/update (`src/sim/reconKalman.ts`)

```ts
/** x' = Fx, P' = FPFᵀ + Q. */
export function predict(state: KalmanState, transition: Matrix, processNoise: Matrix): KalmanState {
  const mean = matVec(transition, state.mean);
  const covariance = addMat(
    matMul(transition, matMul(state.covariance, transpose(transition))),
    processNoise,
  );
  return { mean, covariance: symmetrise(covariance) };
}

/** Standard Kalman update in Joseph form for numerical stability. */
export function update(state: KalmanState, measurement: number[], H: Matrix, R: Matrix): MeasurementUpdate {
  if (measurement.length !== H.length) throw new Error('measurement and observation matrix disagree');
  const n = state.mean.length;
  const innovation = measurement.map((value, i) => value - matVec(H, state.mean)[i]);
  const HT = transpose(H);
  const S = addMat(matMul(H, matMul(state.covariance, HT)), R);
  const SInv = invert(S);
  const K = matMul(matMul(state.covariance, HT), SInv);
  const mean = state.mean.map(
    (value, i) => value + K[i].reduce((sum, kij, j) => sum + kij * innovation[j], 0),
  );
  const IKH = subMat(identity(n), matMul(K, H));
  const covariance = addMat(
    matMul(IKH, matMul(state.covariance, transpose(IKH))),
    matMul(K, matMul(R, transpose(K))),
  );
  const mahalanobis = innovation.reduce(
    (sum, value, i) => sum + value * SInv[i].reduce((inner, sij, j) => inner + sij * innovation[j], 0),
    0,
  );
  return {
    state: { mean, covariance: symmetrise(covariance) },
    innovation,
    innovationCovariance: S,
    gain: K,
    mahalanobis,
  };
}
```

### 4.6 Confidence ellipse and decoy handling (`src/sim/reconKalman.ts`)

```ts
/** 2-degree-of-freedom chi-square quantile: k = -2 ln(1 - p). */
export function chiSquare2(confidence: number): number {
  const p = Math.min(1 - 1e-9, Math.max(1e-9, confidence));
  return -2 * Math.log(1 - p);
}

export function confidenceEllipse(state: KalmanState, confidence = 0.95): ConfidenceEllipse {
  if (state.mean.length < 2) throw new Error('an ellipse needs a 2D position');
  const a = state.covariance[0][0];
  const b = (state.covariance[0][1] + state.covariance[1][0]) / 2;
  const c = state.covariance[1][1];
  const trace = a + c;
  const root = Math.sqrt(Math.max(0, ((a - c) / 2) ** 2 + b * b));
  const lambdaMajor = Math.max(0, trace / 2 + root);
  const lambdaMinor = Math.max(0, trace / 2 - root);
  const chi = chiSquare2(confidence);
  const angle = (0.5 * Math.atan2(2 * b, a - c) * 180) / Math.PI;
  return {
    center: [state.mean[0], state.mean[1]],
    semiMajor: Math.sqrt(chi * lambdaMajor),
    semiMinor: Math.sqrt(chi * lambdaMinor),
    angle,
    area: Math.PI * chi * Math.sqrt(Math.max(0, lambdaMajor * lambdaMinor)),
    confidence,
    chiSquare: chi,
  };
}

export function decoyPosterior(mahalanobis: number, decoyPrior = 0.2): number {
  const prior = Math.min(1 - 1e-9, Math.max(1e-9, decoyPrior));
  const trueLikelihood = Math.exp(-0.5 * Math.max(0, mahalanobis));
  return prior / (prior + (1 - prior) * trueLikelihood);
}

export function gateMeasurement(mahalanobis: number, confidence = 0.99): boolean {
  return mahalanobis > chiSquare2(confidence);
}
```

### 4.7 Fusing a contact (`src/sim/reconKalman.ts`)

```ts
export function fuseContact(session: ReconSession, contact: ReconContact, options: ReconOptions = {}): ReconSession {
  if (!Number.isFinite(contact.variance) || contact.variance <= 0) {
    throw new Error('contact variance must be positive');
  }
  const dt = Math.max(1e-6, options.dt ?? 1);
  const transition: Matrix = [
    [1, 0, dt, 0],
    [0, 1, 0, dt],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ];
  const Q = diag([options.processNoise ?? 0.04, options.processNoise ?? 0.04, options.velocityNoise ?? 0.01, options.velocityNoise ?? 0.01]);
  const R = diag([contact.variance, contact.variance]);
  const predicted = predict(session.state, transition, Q);
  const measurement = update(predicted, contact.z, OBSERVATION, R);
  const decoyProbability = decoyPosterior(measurement.mahalanobis, options.decoyPrior ?? 0.2);
  const gated = gateMeasurement(measurement.mahalanobis, options.gateConfidence ?? 0.99);
  const accepted = !gated;
  const state = accepted ? measurement.state : predicted;
  // ... push ReconStep, increment epoch/accepted/gated, cap history at 60 ...
}
```

### 4.8 Sources of contacts (`src/sim/reconKalman.ts`)

```ts
export function observeTruth(action: ReconActionId, truth: [number, number], seed: string | bigint | number): ReconContact {
  const definition = RECON_ACTIONS[actionIndex(action)];
  const rng = new Pcg64(seed, 0x0b5e + actionIndex(action));
  const sigma = Math.sqrt(definition.variance);
  return {
    id: `recon:${action}:${String(seed).slice(0, 24)}`,
    source: 'recon',
    z: [truth[0] + rng.normal() * sigma, truth[1] + rng.normal() * sigma],
    variance: definition.variance,
    label: definition.label,
  };
}

export function archivalContact(source: ArchivalSource, scenario: Scenario): ReconContact {
  const hash = sha256Hex(`${source.id}:${source.year}:${source.kind}`);
  const rng = new Pcg64(hash, 0x4a11);
  const spread = Math.max(1.5, Math.min(12, Math.hypot(scenario.range[1] - scenario.range[0], 40) / 18));
  const variance = source.kind === 'primary' ? 6 : source.kind === 'ledger' ? 10 : 16;
  return {
    id: `archive:${source.id}`,
    source: 'archive',
    z: [scenario.center[0] + (rng.next() - 0.5) * spread, scenario.center[1] + (rng.next() - 0.5) * spread],
    variance,
    label: source.title,
    year: source.year,
  };
}
```

The archival position is an explicitly simulated editorial bearing derived from the source id, not a georeference.

## 5. Failure Modes, MapLibre Test Rules & Vitest/pytest Invariants

### 5.1 Failure modes

| Failure | Symptom | Guard |
| --- | --- | --- |
| Non-rectangular payoff matrices | `NaN` utilities | `validateGame` throws |
| λ negative or non-finite | Invalid softmax | `logitChoice` throws; QRE clamps to `[0, 200]` |
| QRE does not converge | Stale mixed strategy | `iterations`, `residual` returned; 400-iteration cap |
| MCTS never expands a move | Starved recommendation | Unvisited children score `∞` |
| Fog noise mistaken for signal | Unstable advice | Noise is seeded and applied only to evaluation, never to `advanceDecade` |
| Singular innovation covariance | Division by zero | `invert` throws on a singular matrix |
| Asymmetric covariance drift | Negative variance | Joseph form + `symmetrise` |
| Decoy contact pulls the estimate | Wrong ellipse | Mahalanobis gate keeps the prediction; posterior is reported |
| Bad contact variance | Inverted weighting | `fuseContact` throws |
| History unbounded | Memory growth | `slice(-60)` |

### 5.2 MapLibre test rules

- `reconKalman.ts` and `gameTheoryAi.ts` never import `maplibre-gl`; the ellipse reaches the map only as GeoJSON built by `src/map/overlayData.ts` (`reconEllipseFeature`).
- Unit tests assert on the ellipse geometry (`center`, semi-axes, closed ring), not on MapLibre layers.
- The map overlays are exercised in the visual audit against a built preview (the worker must exist in `dist/`).
- Slider inputs (λ, victory threshold) are asserted as strings when they are native range inputs; Radix sliders are driven with their `onValueChange` through keyboard/pointer events.

### 5.3 Vitest/pytest invariants

**Game theory (`gameTheoryAi.test.ts`)**

- softmax normalises and sharpens with λ, λ = 0 is uniform, negative λ throws;
- matching pennies converges to `(0.5, 0.5)` for λ ∈ {0.5, 5, 40};
- hawk-dove approaches a pure response at high λ and is uniform at λ = 0;
- malformed games are rejected;
- UCB1 is `∞` for unvisited children and matches the closed form otherwise;
- MCTS is deterministic per seed, spends every simulation, and stops at the horizon;
- fog seeds change the QRE prior;
- posture classification maps lever families to hawk/dove/gambit/balanced;
- calibration recovers **λ̂ = 1.25** on the shared fixture, prefers sharper λ for decisive counts and validates observations.

**Recon (`reconKalman.test.ts`)**

- matrix multiply/inverse round-trip and singular matrices throw;
- prediction moves the mean and grows covariance, update shrinks it;
- χ² quantiles are 5.9914645 (95%) and 9.2103403 (99%);
- ellipse axes/angle/area match the covariance;
- polygon rings are closed;
- decoy posterior rises with `d²` and the gate trips past χ²;
- repeated contacts shrink the ellipse area;
- distant contacts are gated without moving the mean;
- `accepted + gated = epoch`;
- `observeTruth` is seed-deterministic, and archival variance follows source kind.

**Python (`tests/python/test_diplomacy_solver.py`)**

- the shared fixture returns λ̂ = 1.25 and probabilities summing to one;
- decisive counts prefer a sharper λ;
- invalid observations raise `ValueError`.

**Command.**

```bash
npx vitest run src/sim/gameTheoryAi.test.ts src/sim/reconKalman.test.ts --reporter=dot --silent
python -m pytest tests/python/test_diplomacy_solver.py -q
```
