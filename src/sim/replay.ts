import type { DecisionChoice, Gauge, Hub, Scenario, SimState } from '../data/types';
import { haversineKm } from '../lib/geo';
import { MONSOON_FACTOR, simulate, type Monsoon, type SimOptions } from './econ';
import { dijkstraTimes, fiedlerValue, seasonalGraph } from './modelsSpatial';
import { turchinInputs, turchinPsi, type ModelContext } from './models';
import { jsDivergence, sirvMetapopulation } from './modelsCliodynamics';
import { bboxForHubs } from './voronoi';

export type BBox = [number, number, number, number];

export function corridorWeights(scenario: Scenario): number[][] {
  const index = new Map(scenario.hubs.map((h, i) => [h.id, i]));
  const weights = scenario.hubs.map(() => new Array<number>(scenario.hubs.length).fill(0));
  for (const corridor of scenario.corridors) {
    const i = index.get(corridor.from);
    const j = index.get(corridor.to);
    if (i === undefined || j === undefined || i === j) continue;
    const w =
      corridor.capacity /
      (1 + haversineKm(scenario.hubs[i], scenario.hubs[j]) / 600);
    weights[i][j] += w;
    weights[j][i] += w;
  }
  return weights;
}

export function fiedlerNow(scenario: Scenario): number {
  return fiedlerValue(corridorWeights(scenario)).lambda2;
}

export function psiNow(scenario: Scenario, sim: SimState, year: number): number {
  return turchinPsi(turchinInputs(scenario, sim, year)).normalized * 100;
}

export interface ReplayDiagnostics {
  years: number[];
  fiedler: number[];
  psi: number[];
}

export function replayDiagnostics(
  scenario: Scenario,
  path: DecisionChoice[],
  opts: SimOptions = {},
  step = 10,
): ReplayDiagnostics {
  const years: number[] = [];
  const fiedler: number[] = [];
  const psi: number[] = [];
  const [start, end] = scenario.range;
  const stride = Math.max(1, Math.round(step));
  for (let year = start; year <= end; year += stride) {
    const sim = simulate(scenario, year, path, opts);
    years.push(year);
    fiedler.push(round(fiedlerNow(scenario), 4));
    psi.push(round(psiNow(scenario, sim, year), 3));
  }
  if (years[years.length - 1] !== end) {
    const sim = simulate(scenario, end, path, opts);
    years.push(end);
    fiedler.push(round(fiedlerNow(scenario), 4));
    psi.push(round(psiNow(scenario, sim, end), 3));
  }
  return { years, fiedler, psi };
}

function round(n: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

export function interpolateSeries(years: number[], values: number[], year: number): number {
  if (years.length === 0 || values.length === 0) return 0;
  if (year <= years[0]) return values[0];
  if (year >= years[years.length - 1]) return values[values.length - 1];
  for (let i = 1; i < years.length; i++) {
    if (year <= years[i]) {
      const span = years[i] - years[i - 1] || 1;
      const t = (year - years[i - 1]) / span;
      return values[i - 1] + (values[i] - values[i - 1]) * t;
    }
  }
  return values[values.length - 1];
}

export interface IsochroneBand {
  threshold: number;
  band: number;
  rings: [number, number][][];
  cells: number;
}

export function isochroneBands(
  hubs: Hub[],
  times: Record<string, number>,
  bbox: BBox,
  resolution = 48,
  thresholds: number[] = [25, 50, 100, 200, 400],
  walkSpeed = 25,
): IsochroneBand[] {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const cols = Math.max(8, resolution);
  const rows = Math.max(8, Math.round((resolution * (maxLat - minLat)) / Math.max(1e-9, maxLon - minLon)));
  const cellLon = (maxLon - minLon) / cols;
  const cellLat = (maxLat - minLat) / rows;
  const bandOf: number[][] = [];
  for (let row = 0; row < rows; row++) {
    bandOf[row] = [];
    for (let col = 0; col < cols; col++) {
      const lon = minLon + (col + 0.5) * cellLon;
      const lat = minLat + (row + 0.5) * cellLat;
      let best = Infinity;
      for (const hub of hubs) {
        const t = times[hub.id];
        if (!Number.isFinite(t)) continue;
        best = Math.min(best, t + haversineKm({ lon, lat }, hub) / Math.max(1, walkSpeed));
      }
      let band = thresholds.length;
      for (let i = 0; i < thresholds.length; i++) {
        if (best <= thresholds[i]) {
          band = i;
          break;
        }
      }
      bandOf[row][col] = band;
    }
  }
  const bands: IsochroneBand[] = thresholds.map((threshold, band) => ({
    threshold,
    band,
    rings: [],
    cells: 0,
  }));
  for (let row = 0; row < rows; row++) {
    let col = 0;
    while (col < cols) {
      const band = bandOf[row][col];
      let end = col + 1;
      while (end < cols && bandOf[row][end] === band) end++;
      if (band < thresholds.length) {
        const lon0 = minLon + col * cellLon;
        const lon1 = minLon + end * cellLon;
        const lat0 = minLat + row * cellLat;
        const lat1 = minLat + (row + 1) * cellLat;
        bands[band].rings.push([
          [lon0, lat0],
          [lon1, lat0],
          [lon1, lat1],
          [lon0, lat1],
          [lon0, lat0],
        ]);
        bands[band].cells += end - col;
      }
      col = end;
    }
  }
  return bands;
}

export function isochronesNow(ctx: ModelContext, resolution = 40): IsochroneBand[] {
  const graph = seasonalGraph(ctx);
  const source = ctx.scenario.hubs.reduce(
    (best, hub) =>
      (ctx.sim.hubs[hub.id]?.throughput ?? 0) > (ctx.sim.hubs[best.id]?.throughput ?? 0) ? hub : best,
    ctx.scenario.hubs[0],
  );
  if (!source) return [];
  const times = dijkstraTimes(graph, source.id);
  return isochroneBands(ctx.scenario.hubs, times, bboxForHubs(ctx.scenario.hubs), resolution);
}

export interface EpidemicIntensity {
  hubId: string;
  intensity: number;
}

export function epidemicFront(scenario: Scenario, sim: SimState): EpidemicIntensity[] {
  const hubs = scenario.hubs;
  if (hubs.length === 0) return [];
  const seed = hubs.reduce(
    (best, h) => ((sim.hubs[h.id]?.throughput ?? 0) > (sim.hubs[best.id]?.throughput ?? 0) ? h : best),
    hubs[0],
  );
  const patches = hubs.map((h) => {
    const population = Math.max(1000, (sim.hubs[h.id]?.population ?? h.basePop) * 1000);
    return {
      s: population - (h.id === seed.id ? 25 : 0),
      i: h.id === seed.id ? 25 : 0,
      r: 0,
      v: 0,
    };
  });
  const mobility = hubs.map((a, i) => {
    const raw = hubs.map((b, j) => {
      if (i === j) return 0;
      const capacity = scenario.corridors
        .filter(
          (c) =>
            (c.from === a.id && c.to === b.id) || (c.from === b.id && c.to === a.id),
        )
        .reduce((s, c) => s + c.capacity, 0);
      return capacity / Math.max(1, haversineKm(a, b));
    });
    const total = raw.reduce((s, x) => s + x, 0);
    return total > 0 ? raw.map((x) => x / total) : raw.map(() => 0);
  });
  const res = sirvMetapopulation({
    patches,
    mobility,
    beta: 0.6,
    gamma: 0.12,
    nu: 0.005,
    tau: 0.004,
    days: 90,
    dt: 1,
  });
  const peaks = hubs.map((_, index) => Math.max(0, ...res.series.map((row) => row[index] ?? 0)));
  const max = Math.max(1e-9, ...peaks);
  return hubs.map((h, index) => ({ hubId: h.id, intensity: peaks[index] / max }));
}

export function realityDivergenceJs(sim: SimState, ghost: SimState): number {
  const ids = Object.keys(sim.hubs);
  return jsDivergence(
    ids.map((id) => sim.hubs[id]?.gdp ?? 0),
    ids.map((id) => ghost.hubs[id]?.gdp ?? 0),
  );
}

export function monsoonFactor(monsoon: Monsoon): number {
  return MONSOON_FACTOR[monsoon];
}

export function gaugeLabel(gauge: Gauge | 'auto'): string {
  return gauge === 'auto' ? 'as surveyed' : gauge;
}
