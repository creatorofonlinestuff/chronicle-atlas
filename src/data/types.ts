export type CorridorMode = 'road' | 'rail' | 'river' | 'canal' | 'sea';
export type Gauge = 'broad' | 'metre' | 'standard';
export type HubKind = 'capital' | 'city' | 'port' | 'fort' | 'shrine';
export type EventKind =
  | 'battle'
  | 'treaty'
  | 'infra'
  | 'famine'
  | 'port'
  | 'rebellion'
  | 'partition'
  | 'flood';

export interface Hub {
  id: string;
  name: string;
  lon: number;
  lat: number;
  region?: string;
  basePop: number;
  baseWealth: number;
  kind?: HubKind;
  blurb?: string;
}

export interface Corridor {
  id: string;
  from: string;
  to: string;
  mode: CorridorMode;
  lengthKm: number;
  capacity: number;
  tariff: number;
  gauge?: Gauge;
  historical?: boolean;
  builtYear?: number;
}

export interface EventPin {
  id: string;
  year: number;
  title: string;
  kind: EventKind;
  hubId?: string;
  summary: string;
  detail?: string;
}

export interface DecisionEffects {
  tariff?: number;
  rail?: number;
  water?: number;
  security?: number;
  trade?: number;
  urban?: number;
  rainfall?: number;
  hubWealth?: Record<string, number>;
  corridorCapacity?: Record<string, number>;
  bloc?: string;
}

export interface DecisionOption {
  id: string;
  label: string;
  detail: string;
  historical?: boolean;
  effects: DecisionEffects;
}

export interface Decision {
  id: string;
  year: number;
  title: string;
  prompt: string;
  context: string;
  options: DecisionOption[];
}

export interface RiverBasin {
  id: string;
  name: string;
  supply: number;
  rainfall: number;
  provinces: string[];
  color: string;
  path: [number, number][];
}

export interface Faction {
  id: string;
  name: string;
  color: string;
  neighbors: string[];
  base?: number;
}

export type DiploAction = 'tariff' | 'treaty' | 'corridor' | 'neutral';

export interface Scenario {
  id: string;
  title: string;
  subtitle: string;
  era: string;
  range: [number, number];
  startYear: number;
  summary: string;
  center: [number, number];
  zoom: number;
  hubs: Hub[];
  corridors: Corridor[];
  decisions: Decision[];
  events: EventPin[];
  basins: RiverBasin[];
  factions: Faction[];
  commodityBase: Record<string, number>;
  sandbox?: boolean;
}

export interface DecisionChoice {
  decisionId: string;
  optionId: string;
}

export interface HubState {
  hubId: string;
  population: number;
  prosperity: number;
  gdp: number;
  throughput: number;
  bloc?: string;
}

export interface CorridorState {
  corridorId: string;
  flow: number;
  capacity: number;
  utilization: number;
}

export interface RouteFlow {
  id: string;
  commodity: string;
  volume: number;
  path: string[];
  mode: CorridorMode;
  coordinates: [number, number][];
}

export interface Metrics {
  year: number;
  gdpIndex: number;
  tradeVolume: number;
  avgProsperity: number;
  famineRisk: number;
  waterStress: number;
  coalitionCount: number;
  maxUtilization: number;
}

export interface SimState {
  year: number;
  hubs: Record<string, HubState>;
  corridors: CorridorState[];
  routes: RouteFlow[];
  metrics: Metrics;
  modifiers: DecisionEffects;
  appliedOptions: string[];
  hash: string;
}
