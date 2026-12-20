import { normalize } from './models';
import { rk4Step } from './modelsSpatial';
import { mulberry32 } from './hash';

// ---------- 11 · Turchin SDT political stress ODE ----------

export interface SdtResult {
  trajectory: number[];
  peak: number;
  peakYear: number;
  hazard: number;
}

export function sdtPsiOde(p: {
  population: number;
  elites: number;
  wage: number;
  capacity: number;
  offices: number;
  fiscal: number;
  years: number;
  eliteGrowth?: number;
  tech?: number;
}): SdtResult {
  const eliteGrowth = p.eliteGrowth ?? 0.03;
  const tech = p.tech ?? 0.02;
  const psi = (state: number[]) => {
    const [n, e, w] = state;
    const raw = (n / Math.max(0.1, w)) * (e / Math.max(1, p.offices)) * Math.max(0.01, p.fiscal);
    return raw / (1 + raw);
  };
  const system = (s: number[]) => {
    const [n, e] = s;
    return [
      0.02 * n * (1 - n / Math.max(1, p.capacity)),
      eliteGrowth * e * (1 - e / (0.3 * n + 1)),
      tech - 0.05 * (n / Math.max(1, p.capacity)) - 0.01 * (e / Math.max(1, n)),
    ];
  };
  let state = [Math.max(1, p.population), Math.max(0, p.elites), Math.max(0.1, p.wage)];
  const trajectory: number[] = [];
  let peak = 0;
  let peakYear = 0;
  for (let year = 0; year <= Math.max(0, p.years); year++) {
    const value = psi(state);
    trajectory.push(value);
    if (value > peak) {
      peak = value;
      peakYear = year;
    }
    if (year < p.years) state = rk4Step(system, state, 1);
  }
  return { trajectory, peak, peakYear, hazard: peak };
}

// ---------- 12 · Stommel two-box hysteresis ----------

export function stommelHysteresis(p: {
  coupling?: number;
  range?: number;
  resolution?: number;
} = {}): {
  tippingUp: number;
  tippingDown: number;
  width: number;
  analyticWidth: number;
} {
  const a = Math.max(0.05, p.coupling ?? 1.2);
  const range = p.range ?? 2;
  const resolution = p.resolution ?? 80;
  const relax = (forcing: number, start: number): number => {
    let x = start;
    for (let i = 0; i < 400; i++) {
      const dx = forcing + a * x - x * x * x;
      x += dx * 0.05;
    }
    return x;
  };
  let x = relax(-range, -Math.sqrt(a));
  let tippingUp = range;
  let jumpedUp = false;
  for (let k = 0; k <= resolution; k++) {
    const forcing = -range + (2 * range * k) / resolution;
    const next = relax(forcing, x);
    if (!jumpedUp && Math.abs(next - x) > 0.35) {
      tippingUp = forcing;
      jumpedUp = true;
    }
    x = next;
  }
  x = relax(range, Math.sqrt(a));
  let tippingDown = -range;
  let jumpedDown = false;
  for (let k = resolution; k >= 0; k--) {
    const forcing = -range + (2 * range * k) / resolution;
    const next = relax(forcing, x);
    if (!jumpedDown && Math.abs(next - x) > 0.35) {
      tippingDown = forcing;
      jumpedDown = true;
    }
    x = next;
  }
  return {
    tippingUp,
    tippingDown,
    width: tippingUp - tippingDown,
    analyticWidth: 4 * Math.pow(a / 3, 1.5),
  };
}

// ---------- 13 · Malthus-Boserup coupled ODE ----------

export function malthusBoserupOde(p: {
  population: number;
  productivity: number;
  growth: number;
  innovation: number;
  mortality: number;
  carryingBase: number;
  tech: number;
  years: number;
}): { population: number[]; productivity: number[]; peak: number; famine: boolean } {
  const system = ([n, prod]: number[]) => {
    const carrying = Math.max(1, p.carryingBase + p.tech * prod);
    const overshoot = n > carrying ? 0.02 * n * (1 - carrying / n) : 0;
    return [
      p.growth * n * (1 - n / carrying) - overshoot,
      p.innovation * n - p.mortality * prod,
    ];
  };
  let state = [Math.max(1, p.population), Math.max(0.1, p.productivity)];
  const population: number[] = [];
  const productivity: number[] = [];
  let famine = false;
  for (let year = 0; year <= Math.max(0, p.years); year++) {
    population.push(state[0]);
    productivity.push(state[1]);
    const carrying = Math.max(1, p.carryingBase + p.tech * state[1]);
    if (state[0] > carrying * 1.05) famine = true;
    if (year < p.years) state = rk4Step(system, state, 1);
  }
  return { population, productivity, peak: Math.max(...population), famine };
}

// ---------- 14 · SIR-V metapopulation ----------

export interface Metapatch {
  s: number;
  i: number;
  r: number;
  v: number;
}

export function sirvMetapopulation(p: {
  patches: Metapatch[];
  mobility: number[][];
  beta: number;
  gamma: number;
  nu: number;
  tau: number;
  days: number;
  dt?: number;
}): { peak: number; attack: number; conserved: boolean; series: number[][]; vaccinated: number[] } {
  const dt = p.dt ?? 0.25;
  let patches = p.patches.map((x) => ({ ...x }));
  const initialS = patches.reduce((s, x) => s + x.s, 0) || 1;
  const initialTotal = patches.reduce((s, x) => s + x.s + x.i + x.r + x.v, 0);
  const series: number[][] = [];
  let peak = 0;
  for (let t = 0; t < p.days; t += dt) {
    const incoming = patches.map((_, i) =>
      patches.reduce((s, src, j) => s + (p.mobility[j]?.[i] ?? 0) * src.i, 0),
    );
    const outgoing = patches.map((_, i) => (p.mobility[i] ?? []).reduce((s, x) => s + x, 0));
    patches = patches.map((pt, i) => {
      const n = Math.max(1, pt.s + pt.i + pt.r + pt.v);
      const infection = (p.beta * pt.s * pt.i) / n;
      const recovery = p.gamma * pt.i;
      const vaccination = p.nu * pt.s;
      const waning = p.tau * pt.r;
      const migration = incoming[i] - pt.i * outgoing[i];
      return {
        s: Math.max(0, pt.s - (infection + vaccination) * dt),
        i: Math.max(0, pt.i + (infection - recovery + migration) * dt),
        r: Math.max(0, pt.r + (recovery - waning) * dt),
        v: Math.max(0, pt.v + (vaccination + waning) * dt),
      };
    });
    const infectious = patches.reduce((s, x) => s + x.i, 0);
    peak = Math.max(peak, infectious);
    series.push(patches.map((x) => x.i));
  }
  const finalTotal = patches.reduce((s, x) => s + x.s + x.i + x.r + x.v, 0);
  const finalS = patches.reduce((s, x) => s + x.s, 0);
  return {
    peak,
    attack: Math.min(1, Math.max(0, (initialS - finalS) / initialS)),
    conserved: Math.abs(finalTotal - initialTotal) <= 1e-6 * Math.max(1, initialTotal),
    series,
    vaccinated: patches.map((x) => x.v),
  };
}

// ---------- 15 · Hawkes self-exciting process ----------

export function hawkesExpected(
  base: number,
  alpha: number,
  beta: number,
  horizon: number,
): { branching: number; expected: number; stable: boolean } {
  const branching = beta > 0 ? alpha / beta : 0;
  const stable = branching < 1;
  return {
    branching,
    expected: stable ? (base * horizon) / (1 - branching) : Infinity,
    stable,
  };
}

function poissonDraw(rnd: () => number, mean: number): number {
  if (mean <= 0) return 0;
  if (mean > 30) {
    const gaussian = Math.sqrt(-2 * Math.log(Math.max(1e-12, rnd()))) * Math.cos(2 * Math.PI * rnd());
    return Math.max(0, Math.round(mean + Math.sqrt(mean) * gaussian));
  }
  const limit = Math.exp(-mean);
  let k = 0;
  let product = 1;
  do {
    k++;
    product *= rnd();
  } while (product > limit);
  return k - 1;
}

export function hawkesSimulate(
  base: number,
  alpha: number,
  beta: number,
  horizon: number,
  seed: number,
  maxEvents = 3000,
): number[] {
  const rnd = mulberry32(seed);
  const branching = beta > 0 ? Math.min(0.97, Math.max(0, alpha / beta)) : 0;
  const events: number[] = [];
  const background = poissonDraw(rnd, Math.max(0, base) * Math.max(0, horizon));
  for (let i = 0; i < background; i++) events.push(rnd() * horizon);
  const queue = [...events];
  while (queue.length > 0 && events.length < maxEvents) {
    const parent = queue.shift()!;
    const offspring = poissonDraw(rnd, branching);
    for (let k = 0; k < offspring; k++) {
      const delay = -Math.log(Math.max(1e-9, 1 - rnd())) / Math.max(1e-9, beta);
      const child = parent + delay;
      if (child < horizon) {
        events.push(child);
        queue.push(child);
      }
    }
  }
  return events.sort((a, b) => a - b);
}

export function estimateBranching(eventCount: number, base: number, horizon: number): number {
  if (eventCount <= 0 || horizon <= 0) return 0;
  const meanRate = eventCount / horizon;
  if (meanRate <= base) return 0;
  return Math.min(0.99, Math.max(0, 1 - base / meanRate));
}

// ---------- 16 · Hidden Markov regime switching ----------

export interface HmmResult {
  path: number[];
  means: number[];
  variances: number[];
  transition: number[][];
  logLikelihood: number;
  history: number[];
}

function gaussianEmission(mean: number, variance: number, x: number): number {
  const v = Math.max(1e-9, variance);
  return Math.exp(-((x - mean) ** 2) / (2 * v)) / Math.sqrt(2 * Math.PI * v);
}

export function hmmFit(observations: number[], stateCount = 4, iterations = 12): HmmResult {
  const n = observations.length;
  const k = Math.max(2, Math.min(stateCount, n));
  if (n === 0) {
    return { path: [], means: [], variances: [], transition: [], logLikelihood: -Infinity, history: [] };
  }
  const sorted = [...observations].sort((a, b) => a - b);
  const mean = observations.reduce((s, x) => s + x, 0) / n;
  const globalVariance = Math.max(1e-6, observations.reduce((s, x) => s + (x - mean) ** 2, 0) / n);
  const means = Array.from({ length: k }, (_, i) => sorted[Math.min(n - 1, Math.floor(((i + 0.5) * n) / k))]);
  const variances = new Array<number>(k).fill(globalVariance);
  let pi = new Array<number>(k).fill(1 / k);
  let transition = Array.from({ length: k }, (_, i) =>
    Array.from({ length: k }, (_, j) => (i === j ? 0.7 : 0.3 / (k - 1))),
  );
  const history: number[] = [];
  for (let iteration = 0; iteration < iterations; iteration++) {
    const alpha: number[][] = [];
    const scales: number[] = [];
    for (let t = 0; t < n; t++) {
      const row = new Array<number>(k).fill(0);
      for (let i = 0; i < k; i++) {
        const prior =
          t === 0
            ? pi[i]
            : alpha[t - 1].reduce((s, value, j) => s + value * transition[j][i], 0);
        row[i] = prior * gaussianEmission(means[i], variances[i], observations[t]);
      }
      const scale = row.reduce((s, x) => s + x, 0) || 1e-300;
      scales.push(scale);
      alpha.push(row.map((x) => x / scale));
    }
    const logLikelihood = scales.reduce((s, x) => s + Math.log(x), 0);
    history.push(logLikelihood);
    const beta: number[][] = Array.from({ length: n }, () => new Array<number>(k).fill(1));
    for (let t = n - 2; t >= 0; t--) {
      for (let i = 0; i < k; i++) {
        let sum = 0;
        for (let j = 0; j < k; j++) {
          sum +=
            transition[i][j] *
            gaussianEmission(means[j], variances[j], observations[t + 1]) *
            beta[t + 1][j];
        }
        beta[t][i] = sum / scales[t + 1];
      }
    }
    const gamma = alpha.map((row, t) => {
      const raw = row.map((x, i) => x * beta[t][i]);
      const total = raw.reduce((s, x) => s + x, 0) || 1;
      return raw.map((x) => x / total);
    });
    const xiSum = Array.from({ length: k }, () => new Array<number>(k).fill(0));
    for (let t = 0; t < n - 1; t++) {
      let denominator = 0;
      const xi = Array.from({ length: k }, () => new Array<number>(k).fill(0));
      for (let i = 0; i < k; i++) {
        for (let j = 0; j < k; j++) {
          const value =
            alpha[t][i] *
            transition[i][j] *
            gaussianEmission(means[j], variances[j], observations[t + 1]) *
            beta[t + 1][j];
          xi[i][j] = value;
          denominator += value;
        }
      }
      for (let i = 0; i < k; i++) {
        for (let j = 0; j < k; j++) xiSum[i][j] += xi[i][j] / (denominator || 1);
      }
    }
    pi = gamma[0];
    transition = xiSum.map((row) => {
      const total = row.reduce((s, x) => s + x, 0) || 1;
      return row.map((x) => x / total);
    });
    for (let i = 0; i < k; i++) {
      const weight = gamma.reduce((s, row) => s + row[i], 0) || 1;
      means[i] = gamma.reduce((s, row, t) => s + row[i] * observations[t], 0) / weight;
      variances[i] = Math.max(
        1e-6,
        gamma.reduce((s, row, t) => s + row[i] * (observations[t] - means[i]) ** 2, 0) / weight,
      );
    }
  }
  const delta: number[][] = [];
  const psi: number[][] = [];
  for (let t = 0; t < n; t++) {
    const d = new Array<number>(k).fill(-Infinity);
    const back = new Array<number>(k).fill(0);
    for (let i = 0; i < k; i++) {
      const emission = Math.log(Math.max(1e-300, gaussianEmission(means[i], variances[i], observations[t])));
      if (t === 0) {
        d[i] = Math.log(Math.max(1e-300, pi[i])) + emission;
      } else {
        let best = -Infinity;
        let bestState = 0;
        for (let j = 0; j < k; j++) {
          const value = delta[t - 1][j] + Math.log(Math.max(1e-300, transition[j][i]));
          if (value > best) {
            best = value;
            bestState = j;
          }
        }
        d[i] = best + emission;
        back[i] = bestState;
      }
    }
    delta.push(d);
    psi.push(back);
  }
  let last = 0;
  for (let i = 1; i < k; i++) if (delta[n - 1][i] > delta[n - 1][last]) last = i;
  const path = new Array<number>(n).fill(0);
  path[n - 1] = last;
  for (let t = n - 2; t >= 0; t--) path[t] = psi[t + 1][path[t + 1]];
  return {
    path,
    means,
    variances,
    transition,
    logLikelihood: history[history.length - 1] ?? -Infinity,
    history,
  };
}

// ---------- 17 · Jensen-Shannon divergence & NCD ----------

export function entropy(p: number[]): number {
  return normalize(p).reduce((s, x) => (x > 0 ? s - x * Math.log(x) : s), 0);
}

export function jsDivergence(p: number[], q: number[]): number {
  const pn = normalize(p);
  const qn = normalize(q);
  const n = Math.max(pn.length, qn.length);
  const pp = Array.from({ length: n }, (_, i) => pn[i] ?? 0);
  const qq = Array.from({ length: n }, (_, i) => qn[i] ?? 0);
  const m = pp.map((x, i) => (x + qq[i]) / 2);
  return Math.max(0, entropy(m) - (entropy(pp) + entropy(qq)) / 2);
}

export function lz78Complexity(text: string): number {
  const dictionary = new Set<string>();
  let current = '';
  let count = 0;
  for (const ch of text) {
    const next = current + ch;
    if (dictionary.has(next)) {
      current = next;
    } else {
      dictionary.add(next);
      count++;
      current = '';
    }
  }
  if (current) count++;
  return count;
}

export function normalizedCompressionDistance(a: string, b: string): number {
  const ca = lz78Complexity(a);
  const cb = lz78Complexity(b);
  const cab = lz78Complexity(a + b);
  const min = Math.min(ca, cb);
  const max = Math.max(ca, cb);
  if (max === 0) return 0;
  return Math.max(0, Math.min(1.2, (cab - min) / max));
}

// ---------- 18 · Leontief input-output ----------

export function leontiefInverse(A: number[][]): number[][] {
  const n = A.length;
  const aug = Array.from({ length: n }, (_, i) => [
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0) - (A[i]?.[j] ?? 0)),
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(aug[row][col]) > Math.abs(aug[pivot][col])) pivot = row;
    }
    if (Math.abs(aug[pivot][col]) < 1e-12) continue;
    [aug[col], aug[pivot]] = [aug[pivot], aug[col]];
    const divisor = aug[col][col];
    for (let j = 0; j < 2 * n; j++) aug[col][j] /= divisor;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = aug[row][col];
      if (Math.abs(factor) < 1e-15) continue;
      for (let j = 0; j < 2 * n; j++) aug[row][j] -= factor * aug[col][j];
    }
  }
  return aug.map((row) => row.slice(n));
}

export function leontiefShock(
  A: number[][],
  finalDemand: number[],
): { output: number[]; total: number; multipliers: number[] } {
  const inverse = leontiefInverse(A);
  const output = inverse.map((row) => row.reduce((s, v, j) => s + v * (finalDemand[j] ?? 0), 0));
  const multipliers = inverse.map((row) => row.reduce((s, v) => s + v, 0));
  return { output, total: output.reduce((s, x) => s + x, 0), multipliers };
}

// ---------- 19 · Lotka-Volterra predator-prey ----------

export function lotkaVolterra(p: {
  prey: number;
  predator: number;
  alpha: number;
  beta: number;
  delta: number;
  gamma: number;
  dt: number;
  steps: number;
}): {
  prey: number[];
  predator: number[];
  equilibrium: [number, number];
  amplitude: number;
  invariantVariation: number;
} {
  const system = ([x, y]: number[]) => [
    p.alpha * x - p.beta * x * y,
    p.delta * x * y - p.gamma * y,
  ];
  const invariant = ([x, y]: number[]) =>
    p.delta * x - p.gamma * Math.log(Math.max(1e-9, x)) + p.beta * y - p.alpha * Math.log(Math.max(1e-9, y));
  let state = [Math.max(1e-6, p.prey), Math.max(1e-6, p.predator)];
  const prey: number[] = [state[0]];
  const predator: number[] = [state[1]];
  const values: number[] = [invariant(state)];
  for (let i = 0; i < p.steps; i++) {
    state = rk4Step(system, state, p.dt);
    state = state.map((x) => Math.max(1e-9, x));
    prey.push(state[0]);
    predator.push(state[1]);
    values.push(invariant(state));
  }
  const mean = values.reduce((s, x) => s + x, 0) / values.length;
  const variation = Math.max(...values.map((x) => Math.abs(x - mean)));
  const equilibrium: [number, number] = [p.gamma / Math.max(1e-9, p.delta), p.alpha / Math.max(1e-9, p.beta)];
  return {
    prey,
    predator,
    equilibrium,
    amplitude: (Math.max(...prey) - Math.min(...prey)) / 2,
    invariantVariation: variation,
  };
}

// ---------- 20 · PageRank / random walk with restart ----------

export function pageRank(
  weights: number[][],
  damping = 0.85,
  restart?: number[],
  iterations = 200,
  tolerance = 1e-12,
): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const base = restart ? normalize(restart) : new Array<number>(n).fill(1 / n);
  const outgoing = weights.map((row) => row.reduce((s, w) => s + Math.max(0, w), 0));
  let rank = [...base];
  for (let iteration = 0; iteration < iterations; iteration++) {
    const next = rank.map((_, i) => {
      let inflow = 0;
      for (let j = 0; j < n; j++) {
        const rj = rank[j];
        if (outgoing[j] > 0) inflow += (rj * Math.max(0, weights[j][i])) / outgoing[j];
        else inflow += rj * base[i];
      }
      return (1 - damping) * base[i] + damping * inflow;
    });
    const delta = next.reduce((s, x, i) => s + Math.abs(x - rank[i]), 0);
    rank = next;
    if (delta < tolerance) break;
  }
  return normalize(rank);
}
