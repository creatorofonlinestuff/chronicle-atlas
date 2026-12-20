import { SCENARIO_BY_ID } from '../data/scenarios';
import type {
  Corridor,
  CorridorMode,
  Decision,
  DecisionChoice,
  DecisionEffects,
  EventKind,
  EventPin,
  Faction,
  Gauge,
  Hub,
  HubKind,
  RiverBasin,
  Scenario,
} from '../data/types';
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
  customScenarios: Scenario[];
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

const EVENT_KINDS: EventKind[] = ['battle', 'treaty', 'infra', 'famine', 'port', 'rebellion', 'partition', 'flood'];

function parseDecisions(value: unknown): Decision[] {
  if (!Array.isArray(value)) return [];
  const out: Decision[] = [];
  for (const item of value.slice(0, 24)) {
    if (!isObj(item) || !isStr(item.id) || !isNum(item.year) || !isStr(item.title)) continue;
    if (!isStr(item.prompt) || !isStr(item.context)) continue;
    const options = (Array.isArray(item.options) ? item.options : []).slice(0, 8).flatMap((option) => {
      if (!isObj(option) || !isStr(option.id) || !isStr(option.label) || !isStr(option.detail)) return [];
      const effects: DecisionEffects = {};
      if (isObj(option.effects)) {
        for (const key of ['tariff', 'rail', 'water', 'security', 'trade', 'urban', 'rainfall'] as const) {
          const v = option.effects[key];
          if (isNum(v)) effects[key] = v;
        }
        if (isStr(option.effects.bloc)) effects.bloc = option.effects.bloc.slice(0, 40);
        if (isObj(option.effects.hubWealth)) {
          effects.hubWealth = Object.fromEntries(
            Object.entries(option.effects.hubWealth).filter(([, v]) => isNum(v)).slice(0, 40),
          ) as Record<string, number>;
        }
        if (isObj(option.effects.corridorCapacity)) {
          effects.corridorCapacity = Object.fromEntries(
            Object.entries(option.effects.corridorCapacity).filter(([, v]) => isNum(v)).slice(0, 40),
          ) as Record<string, number>;
        }
      }
      return [
        {
          id: option.id,
          label: option.label.slice(0, 140),
          detail: option.detail.slice(0, 500),
          historical: option.historical === true,
          effects,
        },
      ];
    });
    if (options.length === 0) continue;
    out.push({
      id: item.id,
      year: Math.round(item.year),
      title: item.title.slice(0, 140),
      prompt: item.prompt.slice(0, 240),
      context: item.context.slice(0, 700),
      options,
    });
  }
  return out;
}

function parseEvents(value: unknown, hubs: Hub[]): EventPin[] {
  if (!Array.isArray(value)) return [];
  const known = new Set(hubs.map((h) => h.id));
  const out: EventPin[] = [];
  for (const item of value.slice(0, 40)) {
    if (!isObj(item) || !isStr(item.id) || !isNum(item.year) || !isStr(item.title) || !isStr(item.summary)) continue;
    out.push({
      id: item.id.slice(0, 80),
      year: Math.round(item.year),
      title: item.title.slice(0, 140),
      kind: EVENT_KINDS.includes(item.kind as EventKind) ? (item.kind as EventKind) : 'infra',
      summary: item.summary.slice(0, 400),
      hubId: isStr(item.hubId) && known.has(item.hubId) ? item.hubId : undefined,
      detail: isStr(item.detail) ? item.detail.slice(0, 600) : undefined,
    });
  }
  return out;
}

function parseBasins(value: unknown, hubs: Hub[]): RiverBasin[] {
  if (!Array.isArray(value)) return [];
  const known = new Set(hubs.map((h) => h.id));
  const out: RiverBasin[] = [];
  for (const item of value.slice(0, 8)) {
    if (!isObj(item) || !isStr(item.id) || !isStr(item.name)) continue;
    if (!isNum(item.supply) || !isNum(item.rainfall)) continue;
    const provinces = Array.isArray(item.provinces)
      ? item.provinces.filter((p): p is string => isStr(p) && known.has(p)).slice(0, 40)
      : [];
    const path = Array.isArray(item.path)
      ? item.path
          .filter((p): p is [number, number] => Array.isArray(p) && isNum(p[0]) && isNum(p[1]))
          .slice(0, 80)
      : [];
    if (provinces.length === 0 || path.length < 2) continue;
    out.push({
      id: item.id.slice(0, 60),
      name: item.name.slice(0, 60),
      supply: clamp(item.supply, 0, 1e5),
      rainfall: clamp(item.rainfall, 0.1, 3),
      provinces,
      color: isStr(item.color) ? item.color.slice(0, 20) : '#3F6C7A',
      path,
    });
  }
  return out;
}

function parseFactions(value: unknown): Faction[] {
  if (!Array.isArray(value)) return [];
  const out: Faction[] = [];
  for (const item of value.slice(0, 16)) {
    if (!isObj(item) || !isStr(item.id) || !isStr(item.name)) continue;
    out.push({
      id: item.id.slice(0, 60),
      name: item.name.slice(0, 80),
      color: isStr(item.color) ? item.color.slice(0, 20) : '#6B1D2F',
      neighbors: Array.isArray(item.neighbors)
        ? item.neighbors.filter((n): n is string => isStr(n)).slice(0, 12)
        : [],
    });
  }
  return out;
}

export function parseCustomScenario(value: unknown): Scenario | null {
  if (!isObj(value)) return null;
  if (!isStr(value.id) || !value.id.startsWith('custom-') || !isStr(value.title)) return null;
  if (!Array.isArray(value.range) || value.range.length !== 2) return null;
  if (!isNum(value.range[0]) || !isNum(value.range[1])) return null;
  const start = Math.round(value.range[0]);
  const end = Math.round(value.range[1]);
  if (end <= start) return null;
  const hubs = parseHubs(value.hubs);
  if (hubs.length < 2) return null;
  const decisions = parseDecisions(value.decisions);
  if (decisions.length === 0) return null;
  const corridors = parseCorridors(value.corridors, hubs, hubs);
  const center: [number, number] =
    Array.isArray(value.center) && isNum(value.center[0]) && isNum(value.center[1])
      ? [value.center[0], value.center[1]]
      : [
          hubs.reduce((s, h) => s + h.lon, 0) / hubs.length,
          hubs.reduce((s, h) => s + h.lat, 0) / hubs.length,
        ];
  const commodityBase: Record<string, number> = isObj(value.commodityBase)
    ? (Object.fromEntries(
        Object.entries(value.commodityBase)
          .filter(([, v]) => isNum(v))
          .slice(0, 16)
          .map(([k, v]) => [k.slice(0, 40), v as number]),
      ) as Record<string, number>)
    : { grain: 20 };
  return {
    id: value.id.slice(0, 100),
    title: value.title.slice(0, 80),
    subtitle: isStr(value.subtitle) ? value.subtitle.slice(0, 160) : 'A user-authored counterfactual world',
    era: isStr(value.era) ? value.era.slice(0, 40) : `${start} – ${end}`,
    range: [start, end],
    startYear: isNum(value.startYear) ? clamp(Math.round(value.startYear), start, end) : start,
    summary: isStr(value.summary) ? value.summary.slice(0, 800) : 'A user-authored timeline.',
    center,
    zoom: isNum(value.zoom) ? clamp(value.zoom, 1, 18) : 4,
    hubs,
    corridors,
    decisions,
    events: parseEvents(value.events, hubs),
    basins: parseBasins(value.basins, hubs),
    factions: parseFactions(value.factions),
    commodityBase,
    sandbox: false,
  };
}

export function parseSession(value: unknown): SessionSnapshot | null {
  if (!isObj(value)) return null;
  const customScenarios: Scenario[] = [];
  if (Array.isArray(value.customScenarios)) {
    for (const item of value.customScenarios.slice(0, 24)) {
      const parsed = parseCustomScenario(item);
      if (parsed && !customScenarios.some((s) => s.id === parsed.id)) customScenarios.push(parsed);
    }
  }
  const registry: Record<string, Scenario> = { ...SCENARIO_BY_ID };
  for (const scenario of customScenarios) registry[scenario.id] = scenario;
  if (!isStr(value.scenarioId) || !registry[value.scenarioId]) return null;
  const scenario = registry[value.scenarioId];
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
    customScenarios,
  };
}

export const sessionStore = new ResilientStore<SessionSnapshot>(SESSION_KEY, parseSession, 2);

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
    customScenarios: [],
  };
}
