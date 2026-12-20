import type {
  Corridor,
  CorridorMode,
  Decision,
  EventPin,
  Faction,
  Hub,
  RiverBasin,
  Scenario,
} from '../data/types';
import { haversineKm } from './geo';
import { fnv1a } from '../sim/hash';

export interface GazetteerHub extends Hub {
  region: string;
}

export const WORLD_GAZETTEER: GazetteerHub[] = [
  { id: 'gz-delhi', name: 'Delhi', lon: 77.209, lat: 28.613, basePop: 20000, baseWealth: 80, kind: 'capital', region: 'South Asia' },
  { id: 'gz-agra', name: 'Agra', lon: 78.008, lat: 27.176, basePop: 3000, baseWealth: 66, kind: 'city', region: 'South Asia' },
  { id: 'gz-mumbai', name: 'Mumbai', lon: 72.877, lat: 19.076, basePop: 20000, baseWealth: 82, kind: 'port', region: 'South Asia' },
  { id: 'gz-kolkata', name: 'Kolkata', lon: 88.363, lat: 22.572, basePop: 14000, baseWealth: 72, kind: 'port', region: 'South Asia' },
  { id: 'gz-chennai', name: 'Chennai', lon: 80.271, lat: 13.082, basePop: 10000, baseWealth: 74, kind: 'port', region: 'South Asia' },
  { id: 'gz-lahore', name: 'Lahore', lon: 74.358, lat: 31.52, basePop: 11000, baseWealth: 70, kind: 'capital', region: 'South Asia' },
  { id: 'gz-karachi', name: 'Karachi', lon: 67.01, lat: 24.861, basePop: 15000, baseWealth: 72, kind: 'port', region: 'South Asia' },
  { id: 'gz-dhaka', name: 'Dhaka', lon: 90.412, lat: 23.81, basePop: 14000, baseWealth: 66, kind: 'capital', region: 'South Asia' },
  { id: 'gz-colombo', name: 'Colombo', lon: 79.861, lat: 6.927, basePop: 2000, baseWealth: 62, kind: 'port', region: 'South Asia' },
  { id: 'gz-kathmandu', name: 'Kathmandu', lon: 85.324, lat: 27.717, basePop: 1400, baseWealth: 55, kind: 'shrine', region: 'South Asia' },
  { id: 'gz-kabul', name: 'Kabul', lon: 69.207, lat: 34.555, basePop: 4200, baseWealth: 52, kind: 'fort', region: 'South Asia' },
  { id: 'gz-varanasi', name: 'Varanasi', lon: 82.973, lat: 25.318, basePop: 1600, baseWealth: 64, kind: 'shrine', region: 'South Asia' },
  { id: 'gz-samarkand', name: 'Samarkand', lon: 66.959, lat: 39.654, basePop: 500, baseWealth: 68, kind: 'city', region: 'Central Asia' },
  { id: 'gz-bukhara', name: 'Bukhara', lon: 64.421, lat: 39.768, basePop: 320, baseWealth: 64, kind: 'city', region: 'Central Asia' },
  { id: 'gz-tashkent', name: 'Tashkent', lon: 69.24, lat: 41.299, basePop: 3000, baseWealth: 58, kind: 'city', region: 'Central Asia' },
  { id: 'gz-merv', name: 'Merv', lon: 62.19, lat: 37.66, basePop: 240, baseWealth: 60, kind: 'city', region: 'Central Asia' },
  { id: 'gz-kashgar', name: 'Kashgar', lon: 75.99, lat: 39.47, basePop: 480, baseWealth: 56, kind: 'city', region: 'Central Asia' },
  { id: 'gz-dunhuang', name: 'Dunhuang', lon: 94.66, lat: 40.14, basePop: 180, baseWealth: 50, kind: 'fort', region: 'Central Asia' },
  { id: 'gz-xian', name: 'Chang’an', lon: 108.94, lat: 34.34, basePop: 1200, baseWealth: 76, kind: 'capital', region: 'East Asia' },
  { id: 'gz-canton', name: 'Canton', lon: 113.26, lat: 23.13, basePop: 2600, baseWealth: 74, kind: 'port', region: 'East Asia' },
  { id: 'gz-nagasaki', name: 'Nagasaki', lon: 129.87, lat: 32.75, basePop: 400, baseWealth: 58, kind: 'port', region: 'East Asia' },
  { id: 'gz-malacca', name: 'Malacca', lon: 102.25, lat: 2.19, basePop: 500, baseWealth: 70, kind: 'port', region: 'East Asia' },
  { id: 'gz-batavia', name: 'Batavia', lon: 106.85, lat: -6.21, basePop: 600, baseWealth: 66, kind: 'port', region: 'East Asia' },
  { id: 'gz-manila', name: 'Manila', lon: 120.98, lat: 14.6, basePop: 700, baseWealth: 62, kind: 'port', region: 'East Asia' },
  { id: 'gz-constantinople', name: 'Constantinople', lon: 28.97, lat: 41.01, basePop: 2400, baseWealth: 78, kind: 'capital', region: 'Middle East' },
  { id: 'gz-aleppo', name: 'Aleppo', lon: 37.16, lat: 36.2, basePop: 900, baseWealth: 68, kind: 'city', region: 'Middle East' },
  { id: 'gz-basra', name: 'Basra', lon: 47.78, lat: 30.51, basePop: 700, baseWealth: 60, kind: 'port', region: 'Middle East' },
  { id: 'gz-hormuz', name: 'Hormuz', lon: 56.45, lat: 27.06, basePop: 300, baseWealth: 72, kind: 'port', region: 'Middle East' },
  { id: 'gz-muscat', name: 'Muscat', lon: 58.41, lat: 23.61, basePop: 260, baseWealth: 58, kind: 'port', region: 'Middle East' },
  { id: 'gz-jeddah', name: 'Jeddah', lon: 39.2, lat: 21.49, basePop: 500, baseWealth: 60, kind: 'port', region: 'Middle East' },
  { id: 'gz-cairo', name: 'Cairo', lon: 31.24, lat: 30.04, basePop: 2600, baseWealth: 72, kind: 'capital', region: 'Middle East' },
  { id: 'gz-baghdad', name: 'Baghdad', lon: 44.36, lat: 33.31, basePop: 1800, baseWealth: 70, kind: 'capital', region: 'Middle East' },
  { id: 'gz-venice', name: 'Venice', lon: 12.32, lat: 45.44, basePop: 900, baseWealth: 80, kind: 'port', region: 'Europe' },
  { id: 'gz-genoa', name: 'Genoa', lon: 8.93, lat: 44.41, basePop: 800, baseWealth: 74, kind: 'port', region: 'Europe' },
  { id: 'gz-lisbon', name: 'Lisbon', lon: -9.14, lat: 38.72, basePop: 1200, baseWealth: 76, kind: 'port', region: 'Europe' },
  { id: 'gz-amsterdam', name: 'Amsterdam', lon: 4.9, lat: 52.37, basePop: 1400, baseWealth: 82, kind: 'port', region: 'Europe' },
  { id: 'gz-london', name: 'London', lon: -0.13, lat: 51.51, basePop: 3000, baseWealth: 84, kind: 'capital', region: 'Europe' },
  { id: 'gz-marseille', name: 'Marseille', lon: 5.37, lat: 43.3, basePop: 700, baseWealth: 64, kind: 'port', region: 'Europe' },
  { id: 'gz-alexandria', name: 'Alexandria', lon: 29.92, lat: 31.2, basePop: 1300, baseWealth: 68, kind: 'port', region: 'Africa' },
  { id: 'gz-mombasa', name: 'Mombasa', lon: 39.67, lat: -4.04, basePop: 300, baseWealth: 56, kind: 'port', region: 'Africa' },
  { id: 'gz-zanzibar', name: 'Zanzibar', lon: 39.2, lat: -6.16, basePop: 240, baseWealth: 60, kind: 'port', region: 'Africa' },
  { id: 'gz-timbuktu', name: 'Timbuktu', lon: -3.0, lat: 16.77, basePop: 200, baseWealth: 58, kind: 'city', region: 'Africa' },
  { id: 'gz-capetown', name: 'Cape Town', lon: 18.42, lat: -33.92, basePop: 600, baseWealth: 58, kind: 'port', region: 'Africa' },
  { id: 'gz-veracruz', name: 'Veracruz', lon: -96.13, lat: 19.17, basePop: 400, baseWealth: 58, kind: 'port', region: 'Americas' },
  { id: 'gz-havana', name: 'Havana', lon: -82.37, lat: 23.11, basePop: 600, baseWealth: 62, kind: 'port', region: 'Americas' },
  { id: 'gz-cartagena', name: 'Cartagena', lon: -75.51, lat: 10.39, basePop: 380, baseWealth: 64, kind: 'port', region: 'Americas' },
  { id: 'gz-potosi', name: 'Potosí', lon: -65.75, lat: -19.58, basePop: 500, baseWealth: 74, kind: 'city', region: 'Americas' },
  { id: 'gz-lima', name: 'Lima', lon: -77.04, lat: -12.05, basePop: 700, baseWealth: 64, kind: 'capital', region: 'Americas' },
];

export function slug(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'atlas';
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export interface TopicInput {
  title: string;
  startYear: number;
  endYear: number;
  hubIds?: string[];
  customHubs?: Hub[];
}

function synthesizeCorridors(hubs: Hub[], startYear: number): Corridor[] {
  const out: Corridor[] = [];
  const seen = new Set<string>();
  const add = (a: Hub, b: Hub, mode?: CorridorMode) => {
    if (a.id === b.id) return;
    const key = [a.id, b.id].sort().join('|');
    if (seen.has(key)) return;
    seen.add(key);
    const lengthKm = Math.max(40, Math.round(haversineKm(a, b)));
    const chosen: CorridorMode =
      mode ?? (startYear >= 1900 && lengthKm > 350 ? 'rail' : lengthKm < 450 ? 'river' : 'road');
    out.push({
      id: `custom-c-${out.length + 1}`,
      from: a.id,
      to: b.id,
      mode: chosen,
      lengthKm,
      capacity: Math.round(Math.min(150, 40 + 12000 / Math.max(100, lengthKm))),
      tariff: 0.05,
      gauge: chosen === 'rail' ? 'standard' : undefined,
      historical: true,
    });
  };
  for (const hub of hubs) {
    const nearest = hubs
      .filter((other) => other.id !== hub.id)
      .sort((x, y) => haversineKm(hub, x) - haversineKm(hub, y))
      .slice(0, 2);
    for (const other of nearest) add(hub, other);
  }
  let farthest: [Hub, Hub] | null = null;
  let best = 0;
  for (let i = 0; i < hubs.length; i++) {
    for (let j = i + 1; j < hubs.length; j++) {
      const d = haversineKm(hubs[i], hubs[j]);
      if (d > best) {
        best = d;
        farthest = [hubs[i], hubs[j]];
      }
    }
  }
  if (farthest && best > 1500) add(farthest[0], farthest[1], 'sea');
  return out;
}

function synthesizeBasins(hubs: Hub[]): RiverBasin[] {
  const southAsian = hubs.filter((h) => h.region?.includes('South Asia'));
  const pool = southAsian.length >= 2 ? southAsian : hubs;
  const mid = Math.ceil(pool.length / 2);
  const groups = [pool.slice(0, mid), pool.slice(mid)];
  return groups
    .filter((group) => group.length > 0)
    .map((group, i) => {
      const path = group.map((h) => [h.lon, h.lat] as [number, number]);
      if (path.length === 1) path.push([path[0][0] + 0.2, path[0][1] + 0.2]);
      return {
        id: `custom-basin-${i + 1}`,
        name: i === 0 ? 'Great River' : 'Southern River',
        supply: 70 - i * 25,
        rainfall: 1 - i * 0.12,
        provinces: group.map((h) => h.id),
        color: i === 0 ? '#3F6C7A' : '#4C7070',
        path,
      };
    });
}

function genericDecisions(startYear: number, endYear: number): Decision[] {
  const at = (fraction: number) => startYear + Math.round((endYear - startYear) * fraction);
  return [
    {
      id: 'custom-d1',
      year: at(0.25),
      title: 'The First Investment',
      prompt: 'Where does the first surplus go?',
      context: 'Your new world has begun to trade. The ledger shows a surplus and three claimants for it.',
      options: [
        {
          id: 'custom-d1-deepen',
          label: 'Deepen the trunk corridors',
          detail: 'Spend on the strongest links; trade compounds where it already flows.',
          historical: true,
          effects: { trade: 6, rail: 4, urban: 2 },
        },
        {
          id: 'custom-d1-water',
          label: 'Irrigate the basin',
          detail: 'Canals and storage buffer the monsoon, favouring agriculture over freight.',
          effects: { water: 8, rainfall: 0.05, trade: 1 },
        },
        {
          id: 'custom-d1-fortify',
          label: 'Fortify the frontier',
          detail: 'Garrisons and customs houses secure the border at a price.',
          effects: { security: 8, tariff: 0.02, trade: -2 },
        },
      ],
    },
    {
      id: 'custom-d2',
      year: at(0.5),
      title: 'The Mid-Century Question',
      prompt: 'A new technology arrives. Do you adopt it widely or concentrate it?',
      context: 'Guilds petition for wide access while the court prefers a controlled monopoly.',
      options: [
        {
          id: 'custom-d2-wide',
          label: 'Diffuse it widely',
          detail: 'Open adoption raises productivity everywhere and erodes the court’s rent.',
          historical: true,
          effects: { trade: 8, urban: 4, security: -2 },
        },
        {
          id: 'custom-d2-monopoly',
          label: 'Grant a chartered monopoly',
          detail: 'Concentrate the technology in one privileged company.',
          effects: { tariff: 0.03, trade: 2, security: 3, urban: 1 },
        },
        {
          id: 'custom-d2-guilds',
          label: 'Let the guilds share it',
          detail: 'A negotiated compact between court and guilds.',
          effects: { trade: 5, urban: 2, security: 1 },
        },
      ],
    },
    {
      id: 'custom-d3',
      year: at(0.75),
      title: 'The Late Horizon',
      prompt: 'The century turns. What is the legacy?',
      context: 'A final allocation decides whether the network, the basin, or the treasury defines the next era.',
      options: [
        {
          id: 'custom-d3-network',
          label: 'Complete the network',
          detail: 'One more generation of corridors and terminals.',
          historical: true,
          effects: { trade: 10, rail: 5, urban: 3 },
        },
        {
          id: 'custom-d3-basin',
          label: 'Heal the basin',
          detail: 'Restore rivers and share water with neighbours.',
          effects: { water: 10, rainfall: 0.08, trade: 3 },
        },
        {
          id: 'custom-d3-treasury',
          label: 'Consolidate the treasury',
          detail: 'Pay down obligations and lower the tariff burden.',
          effects: { tariff: -0.04, trade: 4, security: 2 },
        },
      ],
    },
  ];
}

function genericEvents(startYear: number, endYear: number, hubs: Hub[]): EventPin[] {
  const at = (fraction: number) => startYear + Math.round((endYear - startYear) * fraction);
  return [
    { id: 'custom-e1', year: at(0.2), title: 'First caravan census', kind: 'infra', hubId: hubs[0]?.id, summary: 'The Atlas takes its first tally of your world.' },
    { id: 'custom-e2', year: at(0.55), title: 'A treaty at the crossing', kind: 'treaty', hubId: hubs[1]?.id, summary: 'Neighbouring powers agree on a corridor and a water share.' },
    { id: 'custom-e3', year: at(0.85), title: 'The great monsoon test', kind: 'flood', hubId: hubs[Math.min(2, hubs.length - 1)]?.id, summary: 'A severe season tests every bridge and embankment you built.' },
  ];
}

function genericFactions(): Faction[] {
  return [
    { id: 'custom-f1', name: 'The Court', color: '#6B1D2F', neighbors: ['custom-f2', 'custom-f4'] },
    { id: 'custom-f2', name: 'Merchant League', color: '#B45309', neighbors: ['custom-f1', 'custom-f3'] },
    { id: 'custom-f3', name: 'Agrarian Assembly', color: '#4A5D23', neighbors: ['custom-f2', 'custom-f4'] },
    { id: 'custom-f4', name: 'Frontier Command', color: '#1F4E5F', neighbors: ['custom-f3', 'custom-f1'] },
  ];
}

export function synthesizeScenario(input: TopicInput): Scenario {
  const startYear = clamp(Math.round(input.startYear || 1500), 500, 2200);
  const endYear = clamp(Math.round(input.endYear || startYear + 200), startYear + 60, 2300);
  const selected = (input.hubIds ?? [])
    .map((id) => WORLD_GAZETTEER.find((g) => g.id === id))
    .filter((g): g is GazetteerHub => Boolean(g));
  const custom = (input.customHubs ?? [])
    .filter((h) => Number.isFinite(h.lon) && Number.isFinite(h.lat) && h.name)
    .map((h, i) => ({
      ...h,
      id: h.id.startsWith('custom-hub-') || h.id.startsWith('upload-hub-') ? h.id : `custom-hub-${i + 1}`,
      lon: clamp(h.lon, -180, 180),
      lat: clamp(h.lat, -85, 85),
      basePop: Math.max(1, h.basePop || 400),
      baseWealth: clamp(h.baseWealth || 50, 1, 100),
      kind: h.kind ?? 'city',
    }));
  const deduped = new Map<string, Hub>();
  for (const hub of [...selected, ...custom]) {
    if (!deduped.has(hub.id)) deduped.set(hub.id, hub);
  }
  let hubs = [...deduped.values()];
  if (hubs.length < 2) hubs = [WORLD_GAZETTEER[0], WORLD_GAZETTEER[1]];
  const title = input.title.trim().slice(0, 80) || 'An Untitled Atlas';
  const id = `custom-${slug(title)}-${fnv1a(`${title}:${startYear}:${endYear}`).toString(16).slice(0, 6)}`;
  const corridors = synthesizeCorridors(hubs, startYear);
  const basins = synthesizeBasins(hubs);
  const decisions = genericDecisions(startYear, endYear);
  const events = genericEvents(startYear, endYear, hubs);
  const center: [number, number] = [
    hubs.reduce((s, h) => s + h.lon, 0) / hubs.length,
    hubs.reduce((s, h) => s + h.lat, 0) / hubs.length,
  ];
  const span = Math.max(
    Math.max(...hubs.map((h) => h.lon)) - Math.min(...hubs.map((h) => h.lon)),
    Math.max(...hubs.map((h) => h.lat)) - Math.min(...hubs.map((h) => h.lat)),
    2,
  );
  const zoom = clamp(6 - Math.log2(span / 4), 2.2, 6.5);
  const modern = startYear >= 1900;
  return {
    id,
    title,
    subtitle: 'A user-authored counterfactual world',
    era: `${startYear} – ${endYear}`,
    range: [startYear, endYear],
    startYear,
    summary: `A user-synthesised timeline across ${hubs.map((h) => h.name).join(', ')} from ${startYear} to ${endYear}. Corridors, basins, factions and forks were generated from your topic brief and can be forked like any recorded scenario.`,
    center,
    zoom,
    hubs,
    corridors,
    decisions,
    events,
    basins,
    factions: genericFactions(),
    commodityBase: modern
      ? { grain: 30, steel: 55, energy: 80, semiconductors: 180, services: 120 }
      : { grain: 14, textiles: 40, spice: 30, silver: 100, horses: 55 },
    sandbox: false,
  };
}
