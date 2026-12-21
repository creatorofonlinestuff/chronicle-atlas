/**
 * Discretised 2D Lanchester attrition with supply diffusion.
 *
 * Two attrition laws are supported on a cell grid:
 *  - square: aimed fire, dA/dt = -beta * D, dD/dt = -alpha * A
 *  - linear: area fire, dA/dt = -beta * A * D / scale, dD/dt = -alpha * A * D / scale
 *
 * Supply obeys an explicit diffusion equation with a source term and a draw
 * proportional to the engaged forces. The solver is FTCS (forward-time,
 * centred-space) and therefore only conditionally stable; `cflLimit` computes
 * the admissible step and `solveLanchester` clamps to 90% of it.
 *
 * Invariants enforced every step:
 *  - forces and supply are non-negative;
 *  - every unit removed from a force is booked as a loss (mass balance);
 *  - supply added by sources minus supply consumed equals the change in the
 *    stored supply field up to the (no-flux) diffusive residual.
 */

export type AttritionLaw = 'square' | 'linear';

export interface LanchesterGrid {
  rows: number;
  cols: number;
  /** Physical size of one cell in kilometres. */
  cellKm: number;
  attacker: Float64Array;
  defender: Float64Array;
  supply: Float64Array;
}

export interface LanchesterParams {
  law?: AttritionLaw;
  /** alpha: defender losses inflicted per attacker unit. */
  attackerEfficiency?: number;
  /** beta: attacker losses inflicted per defender unit. */
  defenderEfficiency?: number;
  /** Supply diffusion coefficient (km² per tick). */
  supplyDiffusion?: number;
  /** Per-cell supply replenishment per tick. */
  supplySource?: Float64Array;
  /** Supply drawn per attacker unit per tick. */
  attackerSupplyDraw?: number;
  /** Supply drawn per defender unit per tick. */
  defenderSupplyDraw?: number;
  /** Half-saturation of the supply -> combat effectiveness curve. */
  supplyHalfSaturation?: number;
  /**
   * Share of enemy strength seen across the four neighbouring cells rather
   * than in the same cell (0 = purely local attrition, 1 = full front kernel).
   */
  frontCoupling?: number;
  /** Requested time step; clamped to the CFL bound. */
  dt?: number;
  steps?: number;
  /** Keep the full field of every frame (memory heavy); totals are always kept. */
  recordFields?: boolean;
}

export interface LanchesterFrame {
  tick: number;
  attacker: number;
  defender: number;
  supply: number;
  attackerLosses: number;
  defenderLosses: number;
}

export interface LanchesterInvariants {
  initialAttacker: number;
  initialDefender: number;
  finalAttacker: number;
  finalDefender: number;
  attackerLosses: number;
  defenderLosses: number;
  attackerMassError: number;
  defenderMassError: number;
  massError: number;
  minForce: number;
  minSupply: number;
  supplyAdded: number;
  supplyConsumed: number;
  supplyError: number;
}

export interface LanchesterResult {
  frames: LanchesterFrame[];
  fieldFrames: LanchesterGrid[] | null;
  finalGrid: LanchesterGrid;
  steps: number;
  dtUsed: number;
  requestedDt: number;
  clamped: boolean;
  cfl: CflReport;
  invariants: LanchesterInvariants;
}

export interface CflReport {
  /** Largest stable step for the requested configuration. */
  limit: number;
  diffusionLimit: number;
  attritionLimit: number;
  binding: 'diffusion' | 'attrition' | 'none';
}

const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));

function requireGrid(grid: LanchesterGrid): void {
  const n = grid.rows * grid.cols;
  if (!Number.isInteger(grid.rows) || !Number.isInteger(grid.cols) || grid.rows < 2 || grid.cols < 2) {
    throw new Error('Lanchester grid needs at least 2 rows and 2 columns');
  }
  if (!(grid.cellKm > 0) || !Number.isFinite(grid.cellKm)) throw new Error('cellKm must be positive');
  for (const field of [grid.attacker, grid.defender, grid.supply]) {
    if (field.length !== n) throw new Error('grid fields must have rows * cols entries');
  }
}

function maxField(field: Float64Array): number {
  let max = 0;
  for (let i = 0; i < field.length; i++) if (field[i] > max) max = field[i];
  return max;
}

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

function cloneGrid(grid: LanchesterGrid): LanchesterGrid {
  return {
    rows: grid.rows,
    cols: grid.cols,
    cellKm: grid.cellKm,
    attacker: new Float64Array(grid.attacker),
    defender: new Float64Array(grid.defender),
    supply: new Float64Array(grid.supply),
  };
}

function total(field: Float64Array): number {
  let sum = 0;
  for (let i = 0; i < field.length; i++) sum += field[i];
  return sum;
}

/**
 * Advance one explicit step. Returns the next grid plus the exact losses and
 * supply flows booked during the step so the caller can audit conservation.
 */
export function lanchesterStep(
  grid: LanchesterGrid,
  params: LanchesterParams,
  dt: number,
): {
  grid: LanchesterGrid;
  attackerLosses: number;
  defenderLosses: number;
  supplyAdded: number;
  supplyConsumed: number;
} {
  requireGrid(grid);
  if (!(dt > 0) || !Number.isFinite(dt)) throw new Error('dt must be a positive finite number');
  const { rows, cols, cellKm } = grid;
  const n = rows * cols;
  const law = params.law ?? 'square';
  const alpha = Math.max(0, params.attackerEfficiency ?? 0.024);
  const beta = Math.max(0, params.defenderEfficiency ?? 0.02);
  const diffusion = Math.max(0, params.supplyDiffusion ?? 8);
  const drawA = Math.max(0, params.attackerSupplyDraw ?? 0.0025);
  const drawD = Math.max(0, params.defenderSupplyDraw ?? 0.0025);
  const half = Math.max(1e-6, params.supplyHalfSaturation ?? 4);
  const front = clamp(params.frontCoupling ?? 0.45, 0, 1);
  const source = params.supplySource;
  if (source && source.length !== n) throw new Error('supplySource must match the grid');

  const next: LanchesterGrid = {
    rows,
    cols,
    cellKm,
    attacker: new Float64Array(n),
    defender: new Float64Array(n),
    supply: new Float64Array(n),
  };
  const a = grid.attacker;
  const d = grid.defender;
  const s = grid.supply;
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
  return { grid: next, attackerLosses, defenderLosses, supplyAdded, supplyConsumed };
}

/** Integrate the PDE for `steps` ticks, clamping the step to the CFL bound. */
export function solveLanchester(grid: LanchesterGrid, params: LanchesterParams = {}): LanchesterResult {
  requireGrid(grid);
  const steps = Math.max(1, Math.floor(params.steps ?? 48));
  const requestedDt = params.dt ?? 1;
  const cfl = cflLimit(grid, params);
  const dtUsed = Number.isFinite(cfl.limit) ? Math.min(requestedDt, cfl.limit * 0.9) : requestedDt;
  const clamped = dtUsed < requestedDt - 1e-12;

  let current = cloneGrid(grid);
  const initialAttacker = total(current.attacker);
  const initialDefender = total(current.defender);
  const initialSupply = total(current.supply);
  let attackerLosses = 0;
  let defenderLosses = 0;
  let supplyAdded = 0;
  let supplyConsumed = 0;
  let minForce = Number.POSITIVE_INFINITY;
  let minSupply = Number.POSITIVE_INFINITY;
  const frames: LanchesterFrame[] = [
    {
      tick: 0,
      attacker: initialAttacker,
      defender: initialDefender,
      supply: initialSupply,
      attackerLosses: 0,
      defenderLosses: 0,
    },
  ];
  const fieldFrames: LanchesterGrid[] | null = params.recordFields ? [cloneGrid(current)] : null;

  for (let tick = 1; tick <= steps; tick++) {
    const stepped = lanchesterStep(current, params, dtUsed);
    current = stepped.grid;
    attackerLosses += stepped.attackerLosses;
    defenderLosses += stepped.defenderLosses;
    supplyAdded += stepped.supplyAdded;
    supplyConsumed += stepped.supplyConsumed;
    for (let i = 0; i < current.attacker.length; i++) {
      minForce = Math.min(minForce, current.attacker[i], current.defender[i]);
      minSupply = Math.min(minSupply, current.supply[i]);
    }
    frames.push({
      tick,
      attacker: total(current.attacker),
      defender: total(current.defender),
      supply: total(current.supply),
      attackerLosses,
      defenderLosses,
    });
    if (fieldFrames) fieldFrames.push(cloneGrid(current));
  }

  const finalAttacker = total(current.attacker);
  const finalDefender = total(current.defender);
  const finalSupply = total(current.supply);
  const initial = initialAttacker + initialDefender;
  const final = finalAttacker + finalDefender;
  const losses = attackerLosses + defenderLosses;
  const massError = initial - final - losses;
  const supplyError = initialSupply + supplyAdded - supplyConsumed - finalSupply;

  return {
    frames,
    fieldFrames,
    finalGrid: current,
    steps,
    dtUsed,
    requestedDt,
    clamped,
    cfl,
    invariants: {
      initialAttacker,
      initialDefender,
      finalAttacker,
      finalDefender,
      attackerLosses,
      defenderLosses,
      attackerMassError: initialAttacker - finalAttacker - attackerLosses,
      defenderMassError: initialDefender - finalDefender - defenderLosses,
      massError,
      minForce: Number.isFinite(minForce) ? minForce : Math.min(initialAttacker, initialDefender),
      minSupply: Number.isFinite(minSupply) ? minSupply : initialSupply,
      supplyAdded,
      supplyConsumed,
      supplyError,
    },
  };
}

function normaliseAxis(values: number[]): { min: number; max: number } {
  const min = Math.min(...values);
  const max = Math.max(...values);
  return { min, max: max - min < 1e-9 ? min + 1 : max };
}

/**
 * Build a battlefield grid from scenario hubs: western hubs hold the
 * attacker, eastern hubs the defender. Forces scale with population and
 * wealth; supply seeds the occupied cells and their immediate neighbours.
 */
export function battlefieldFromHubs(
  hubs: { lon: number; lat: number; basePop: number; baseWealth: number }[],
  rows = 10,
  cols = 10,
  cellKm = 140,
): LanchesterGrid {
  if (hubs.length === 0) throw new Error('battlefieldFromHubs needs at least one hub');
  const lons = hubs.map((h) => h.lon);
  const lats = hubs.map((h) => h.lat);
  const lon = normaliseAxis(lons);
  const lat = normaliseAxis(lats);
  const n = rows * cols;
  const attacker = new Float64Array(n);
  const defender = new Float64Array(n);
  const supply = new Float64Array(n).fill(0.35);
  const mid = (lon.min + lon.max) / 2;
  const popSum = hubs.reduce((sum, h) => sum + Math.max(1, h.basePop), 0);
  hubs.forEach((hub, index) => {
    const c = clamp(Math.floor(((hub.lon - lon.min) / (lon.max - lon.min)) * (cols - 1)), 0, cols - 1);
    const r = clamp(Math.floor(((hub.lat - lat.min) / (lat.max - lat.min)) * (rows - 1)), 0, rows - 1);
    const i = r * cols + c;
    const force = 6 + 24 * (Math.max(1, hub.basePop) / popSum) + Math.max(0, hub.baseWealth) * 0.08;
    // Western hubs attack, eastern hubs defend; a single-hub world alternates.
    const attacks = lon.max - lon.min < 1e-9 ? index % 2 === 0 : hub.lon <= mid;
    if (attacks) attacker[i] += force;
    else defender[i] += force;
    supply[i] += 1.6 + Math.max(0, hub.baseWealth) * 0.02;
    const neighbours = [
      [r, Math.max(0, c - 1)],
      [r, Math.min(cols - 1, c + 1)],
      [Math.max(0, r - 1), c],
      [Math.min(rows - 1, r + 1), c],
    ];
    for (const [nr, nc] of neighbours) supply[nr * cols + nc] += 0.25;
  });
  // Guarantee both sides exist even for degenerate hub layouts.
  if (total(attacker) === 0) attacker[0] = 10;
  if (total(defender) === 0) defender[n - 1] = 10;
  return { rows, cols, cellKm, attacker, defender, supply };
}

export const LANCHESTER_EQUATIONS = {
  square: 'dA/dt = -βD̃, dD/dt = -αÃ',
  linear: 'dA/dt = -βAD̃/s, dD/dt = -αDÃ/s',
  supply: '∂S/∂t = κ∇²S + q - ρA A - ρD D',
  cfl: 'Δt ≤ min(Δx² / 4κ, 1 / max(α, β))',
  front: 'D̃ = (1-φ)D + φ·mean(neighbour D)',
} as const;
