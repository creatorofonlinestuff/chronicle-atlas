import { SCENARIO_BY_ID } from '../data/scenarios';
import type { Corridor, CorridorMode, DecisionChoice, Gauge, Hub, HubKind, Scenario } from '../data/types';
import type { Monsoon } from '../sim/econ';
import { pathKey } from '../sim/timeline';
import { ResilientStore } from './resilientStorage';

export interface CameraState {
  lon: number;
  lat: number;
  zoom: number;
}

export interface SessionSnapshot {
  scenarioId: string;
  year: number;
  path: DecisionChoice[];
  visited: DecisionChoice[][];
  monsoon: Monsoon;
  dams: string[];
  gauge: Gauge | 'auto';
  ghost: boolean;
  sandboxHubs: Hub[];
  sandboxCorridors: Corridor[];
  camera: CameraState | null;
}

const SESSION_KEY = 'chronicle-atlas:session';
const MODES: CorridorMode[] = ['road', 'rail', 'river', 'canal', 'sea'];
const KINDS: HubKind[] = ['capital', 'city', 'port', 'fort', 'shrine'];
const MONSOONS: Monsoon[] = ['normal', 'failure', 'flood'];
const GAUGES: (Gauge | 'auto')[] = ['auto', 'broad', 'metre', 'standard'];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string';

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function parsePath(value: unknown, scenario: Scenario): DecisionChoice[] {
  if (!Array.isArray(value)) return [];
  const out: DecisionChoice[] = [];
  for (const item of value.slice(0, 40)) {
    if (!isObj(item) || !isStr(item.decisionId) || !isStr(item.optionId)) continue;
    const decision = scenario.decisions.find((d) => d.id === item.decisionId);
    if (!decision?.options.some((o) => o.id === item.optionId)) continue;
    out.push({ decisionId: item.decisionId, optionId: item.optionId });
  }
  return out;
}

function parseHubs(value: unknown): Hub[] {
  if (!Array.isArray(value)) return [];
  const out: Hub[] = [];
  const seen = new Set<string>();
  for (const item of value.slice(0, 80)) {
    if (!isObj(item) || !isStr(item.id) || !isStr(item.name)) continue;
    if (!isNum(item.lon) || !isNum(item.lat) || !isNum(item.basePop) || !isNum(item.baseWealth)) continue;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push({
      id: item.id.slice(0, 80),
      name: item.name.slice(0, 80),
      lon: clamp(item.lon, -180, 180),
      lat: clamp(item.lat, -85, 85),
      basePop: clamp(item.basePop, 1, 1e8),
      baseWealth: clamp(item.baseWealth, 1, 100),
      kind: KINDS.includes(item.kind as HubKind) ? (item.kind as HubKind) : 'city',
      region: isStr(item.region) ? item.region.slice(0, 80) : 'Sandbox',
      blurb: isStr(item.blurb) ? item.blurb.slice(0, 400) : undefined,
    });
  }
  return out;
}

function parseCorridors(value: unknown, hubs: Hub[], sandboxHubs: Hub[]): Corridor[] {
  if (!Array.isArray(value)) return [];
  const known = new Set([...hubs.map((h) => h.id), ...sandboxHubs.map((h) => h.id)]);
  const out: Corridor[] = [];
  const seen = new Set<string>();
  for (const item of value.slice(0, 200)) {
    if (!isObj(item) || !isStr(item.id) || !isStr(item.from) || !isStr(item.to)) continue;
    if (!known.has(item.from) || !known.has(item.to) || item.from === item.to) continue;
    if (!isNum(item.lengthKm) || !isNum(item.capacity) || !isNum(item.tariff)) continue;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push({
      id: item.id.slice(0, 80),
      from: item.from,
      to: item.to,
      mode: MODES.includes(item.mode as CorridorMode) ? (item.mode as CorridorMode) : 'road',
      lengthKm: clamp(item.lengthKm, 1, 1e6),
      capacity: clamp(item.capacity, 1, 1e6),
      tariff: clamp(item.tariff, 0, 10),
      gauge: ['broad', 'metre', 'standard'].includes(item.gauge as string) ? (item.gauge as Gauge) : undefined,
      historical: false,
    });
  }
  return out;
}

export function parseSession(value: unknown): SessionSnapshot | null {
  if (!isObj(value)) return null;
  if (!isStr(value.scenarioId) || !SCENARIO_BY_ID[value.scenarioId]) return null;
  const scenario = SCENARIO_BY_ID[value.scenarioId];
  const year = isNum(value.year) ? clamp(Math.round(value.year), scenario.range[0], scenario.range[1]) : scenario.startYear;
  const path = parsePath(value.path, scenario);
  const sandboxHubs = parseHubs(value.sandboxHubs);
  const sandboxCorridors = parseCorridors(value.sandboxCorridors, scenario.hubs, sandboxHubs);
  const visited: DecisionChoice[][] = [];
  if (Array.isArray(value.visited)) {
    for (const item of value.visited.slice(0, 60)) {
      const candidate = parsePath(item, scenario);
      if (!visited.some((p) => pathKey(p) === pathKey(candidate))) visited.push(candidate);
    }
  }
  if (!visited.some((p) => pathKey(p) === pathKey(path))) visited.push(path);
  if (!visited.some((p) => p.length === 0)) visited.push([]);
  const dams = Array.isArray(value.dams)
    ? value.dams.filter((d): d is string => isStr(d) && scenario.basins.some((b) => b.id === d))
    : [];
  const camera =
    isObj(value.camera) && isNum(value.camera.lon) && isNum(value.camera.lat) && isNum(value.camera.zoom)
      ? {
          lon: clamp(value.camera.lon, -180, 180),
          lat: clamp(value.camera.lat, -85, 85),
          zoom: clamp(value.camera.zoom, 1, 18),
        }
      : null;
  return {
    scenarioId: value.scenarioId,
    year,
    path,
    visited,
    monsoon: MONSOONS.includes(value.monsoon as Monsoon) ? (value.monsoon as Monsoon) : 'normal',
    dams,
    gauge: GAUGES.includes(value.gauge as Gauge | 'auto') ? (value.gauge as Gauge | 'auto') : 'auto',
    ghost: typeof value.ghost === 'boolean' ? value.ghost : true,
    sandboxHubs,
    sandboxCorridors,
    camera,
  };
}

export const sessionStore = new ResilientStore<SessionSnapshot>(SESSION_KEY, parseSession, 1);

export function defaultSession(scenario: Scenario): SessionSnapshot {
  return {
    scenarioId: scenario.id,
    year: scenario.startYear,
    path: [],
    visited: [[]],
    monsoon: 'normal',
    dams: [],
    gauge: 'auto',
    ghost: true,
    sandboxHubs: [],
    sandboxCorridors: [],
    camera: null,
  };
}
