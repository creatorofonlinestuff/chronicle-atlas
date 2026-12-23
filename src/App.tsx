import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Columns2, Download, Eye, Layers, Radar, ScrollText, Truck, Waypoints, Zap, Ghost as GhostIcon } from 'lucide-react';
import type { CompareStat } from './components/BranchTreePanel';
import type { ArchiveTab } from './components/ArchiveSheet';
import { ArchivalRail, type RailId } from './components/ArchivalRail';
import type { BoundaryStatus } from './components/CaseStudiesSheet';
import type { MapHandle, MapOverlays, SandboxMode } from './components/MapWorkspace';
import { SandboxToolbar } from './components/SandboxToolbar';
import type { EngineStatus } from './components/WarRoom';
import { Popover, PopoverContent, PopoverTrigger } from './components/ui/popover';
import {
  type CaseStudy,
  type CaseStudyTheme,
} from './data/caseStudies';
import { CASE_STUDY_INDEX, CASE_STUDY_INDEX_BY_ID } from './data/caseStudyIndex';
import { SCENARIOS, SCENARIO_BY_ID } from './data/scenarios';
import type {
  Corridor,
  CorridorMode,
  Decision,
  DecisionChoice,
  DiploAction,
  EventPin,
  Gauge,
  Hub,
  Scenario,
} from './data/types';
import { callJson } from './lib/api';
import { playChime } from './lib/audio';
import { fetchHistoricalBoundaries, type BoundaryResult } from './lib/historicalBoundaries';
import { loadEraBoundaries, politiesAtPoint } from './lib/eraBoundaries';
import { loadHistoricalPlaces, type HistoricalPlace } from './lib/historicalPlaces';
import { enrichCaseStudy, type KnowledgeDossier } from './lib/historicalKnowledge';
import type { WasmTimelineModule } from './lib/wasmTimeline';
import { generateStressEvents, validStressEvents } from './lib/stressBenchmark';
import { choicesFromShare, encodeState, parseHash, shareUrl } from './lib/encode';
import { greatCircleArc, haversineKm } from './lib/geo';
import { mergeDeepLink, parseDeepLink } from './lib/deepLink';
import { CAUSAL_EDGE_TYPES, type CausalEdge, type CausalEdgeType } from './lib/causalGraph';
import { directionFor, localeFromParam, LOCALES, type Locale } from './i18n';
import { createNote, noteStore, type ChronicleNote } from './lib/notes';
import { defaultSession, sessionStore, type CameraState, type SessionSnapshot } from './lib/session';
import { applyShocks, createShock, type Shock, type ShockType } from './lib/shocks';
import type { ArchivalSource } from './data/sources';
import {
  createStrategyCampaign,
  mirrorStrategy,
  persistStrategy,
  restoreStrategy,
} from './lib/sync/strategyCampaign';
import type { DispatchArticle } from './sim/dispatch';
import { solveScenarioDiplomacy, type DiplomacyResult } from './sim/diplomacy';
import {
  MONSOON_LABEL,
  enginePayload,
  simulate,
  sparkline,
  type Monsoon,
  type SparkPoint,
} from './sim/econ';
import { buildHydroNetwork, solveHydro, type HydroResult } from './sim/hydro';
import {
  archivalContact,
  createReconSession,
  fuseContact,
  observeTruth,
  reconReadout,
  reconTruth,
  type ReconActionId,
  type ReconSession,
} from './sim/reconKalman';
import {
  createParticleFilter,
  entropyGrid,
  particleFilterStep,
  particleReadout,
  type ParticleFilterState,
} from './sim/particleFilter';
import { bboxForHubs } from './sim/voronoi';
import { scenarioPackFromScenario, type ScenarioPack } from './sim/scenarioCodec';
import {
  advanceDecade,
  applyStrategyPolicies,
  initialStrategy,
  type PolicyLever,
  type StrategyState,
} from './sim/strategy';
import {
  applyChoice,
  branchTree,
  divergenceFromHistory,
  historicalChoices,
  optionLabel,
  pathKey,
  type BranchNode,
} from './sim/timeline';

type Boot = SessionSnapshot;

// The map stack (MapLibre) is the largest dependency and is only needed once
// the workspace paints; splitting it keeps the initial shell small.
const MapWorkspace = lazy(() =>
  import('./components/MapWorkspace').then((module) => ({ default: module.MapWorkspace })),
);
const SplitComparator = lazy(() =>
  import('./components/SplitComparator').then((module) => ({ default: module.SplitComparator })),
);
const ArchiveSheet = lazy(() =>
  import('./components/ArchiveSheet').then((module) => ({ default: module.ArchiveSheet })),
);
const BranchTreePanel = lazy(() =>
  import('./components/BranchTreePanel').then((module) => ({ default: module.BranchTreePanel })),
);
const CaseStudiesSheet = lazy(() =>
  import('./components/CaseStudiesSheet').then((module) => ({ default: module.CaseStudiesSheet })),
);
const DecisionPanel = lazy(() =>
  import('./components/DecisionPanel').then((module) => ({ default: module.DecisionPanel })),
);
const DispatchModal = lazy(() =>
  import('./components/DispatchModal').then((module) => ({ default: module.DispatchModal })),
);
const DossierDrawer = lazy(() =>
  import('./components/DossierDrawer').then((module) => ({ default: module.DossierDrawer })),
);
const EraSheet = lazy(() => import('./components/EraSheet').then((module) => ({ default: module.EraSheet })));
const ExportDrawer = lazy(() =>
  import('./components/ExportDrawer').then((module) => ({ default: module.ExportDrawer })),
);
const EventDossier = lazy(() =>
  import('./components/EventDossier').then((module) => ({ default: module.EventDossier })),
);
const GrandStrategy = lazy(() =>
  import('./components/GrandStrategy').then((module) => ({ default: module.GrandStrategy })),
);
const ModelsSheet = lazy(() =>
  import('./components/ModelsSheet').then((module) => ({ default: module.ModelsSheet })),
);
const ShockPanel = lazy(() =>
  import('./components/ShockPanel').then((module) => ({ default: module.ShockPanel })),
);
const ShockSheet = lazy(() =>
  import('./components/ShockSheet').then((module) => ({ default: module.ShockSheet })),
);
const ScenarioBuilder = lazy(() =>
  import('./components/ScenarioBuilder').then((module) => ({ default: module.ScenarioBuilder })),
);
const ScenarioDrawer = lazy(() =>
  import('./components/ScenarioDrawer').then((module) => ({ default: module.ScenarioDrawer })),
);
const WarRoomSheet = lazy(() =>
  import('./components/WarRoomSheet').then((module) => ({ default: module.WarRoomSheet })),
);

function MapFallback() {
  return <div className="map-canvas-wrap" aria-hidden="true" />;
}

/** Nearest case to a year using only the lightweight index. */
function nearestIndexStudy(year: number) {
  return CASE_STUDY_INDEX.reduce(
    (best, entry) => (Math.abs(entry.anchor - year) < Math.abs(best.anchor - year) ? entry : best),
    CASE_STUDY_INDEX[0],
  );
}

function readBoot(): Boot {
  const fallback = SCENARIO_BY_ID['grand-trunk'] ?? SCENARIOS[0];
  const stored = sessionStore.load();
  const base = stored ?? defaultSession(fallback);
  const hash = typeof window !== 'undefined' ? window.location.hash : '';
  const share = parseHash(hash);
  const registry: Record<string, Scenario> = { ...SCENARIO_BY_ID };
  for (const scenario of base.customScenarios) registry[scenario.id] = scenario;
  if (share && registry[share.s]) {
    const scenario = registry[share.s];
    const path = choicesFromShare(share).filter((c) => {
      const decision = scenario.decisions.find((d) => d.id === c.decisionId);
      return decision?.options.some((o) => o.id === c.optionId);
    });
    const year = Math.min(scenario.range[1], Math.max(scenario.range[0], Math.round(share.y)));
    return {
      ...base,
      scenarioId: scenario.id,
      year,
      path,
      visited: [[], path],
    };
  }
  return base;
}

function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const fmtInt = (n: number) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(n);

interface EconEcho {
  tradeVolume?: number;
  maxUtilization?: number;
}

interface OracleResponse {
  article?: Partial<DispatchArticle>;
}

export default function App() {
  const [boot] = useState(readBoot);
  const [deepLink] = useState(() =>
    parseDeepLink(typeof window !== 'undefined' ? window.location.search : '', {
      caseIds: new Set(Object.keys(CASE_STUDY_INDEX_BY_ID)),
      minYear: -2600,
      maxYear: 1991,
    }),
  );
  const [scenarioId, setScenarioId] = useState(boot.scenarioId);
  const [locale, setLocale] = useState<Locale>(deepLink.lang ?? 'en');
  const [year, setYearState] = useState(boot.year);
  const [path, setPath] = useState<DecisionChoice[]>(boot.path);
  const [visited, setVisited] = useState<DecisionChoice[][]>(boot.visited);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [openDecision, setOpenDecision] = useState<Decision | null>(null);
  const [panel, setPanel] = useState<
    'scenarios' | 'branches' | 'warroom' | 'models' | 'archive' | 'strategy' | 'era' | 'shocks' | 'builder' | 'cases' | 'export' | null
  >(deepLink.a ? 'cases' : null);
  const [caseYear, setCaseYear] = useState(deepLink.year ?? 1453);
  const [caseTheme, setCaseTheme] = useState<CaseStudyTheme | 'all'>('all');
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(deepLink.a ?? null);
  const [casePair, setCasePair] = useState<[string, string] | null>(
    deepLink.a && deepLink.b ? [deepLink.a, deepLink.b] : null,
  );
  const [edgeTypes, setEdgeTypes] = useState<CausalEdgeType[]>(deepLink.edges ?? [...CAUSAL_EDGE_TYPES]);
  const [severedEdges, setSeveredEdges] = useState<string[]>(deepLink.severed ?? []);
  const [shockSeed, setShockSeed] = useState<string | null>(deepLink.shock ?? null);
  const [shockSeed2, setShockSeed2] = useState<string | null>(deepLink.shock2 ?? null);
  const [causalTrace, setCausalTrace] = useState<
    { id: string; type: string; coordinates: [number, number][] }[]
  >([]);
  const [historicalBorders, setHistoricalBorders] = useState(false);
  const [boundaryResult, setBoundaryResult] = useState<BoundaryResult | null>(null);
  const [boundaryLoading, setBoundaryLoading] = useState(false);
  const [historicalPlaces, setHistoricalPlaces] = useState<HistoricalPlace[]>([]);
  const [caseDossier, setCaseDossier] = useState<KnowledgeDossier | null>(null);
  const [caseDossierLoading, setCaseDossierLoading] = useState(false);
  const [wasmTimeline, setWasmTimeline] = useState<WasmTimelineModule | null>(null);
  const [archiveTab, setArchiveTab] = useState<ArchiveTab>('sources');
  const [customScenarios, setCustomScenarios] = useState<Scenario[]>(boot.customScenarios);
  const [notes, setNotes] = useState<ChronicleNote[]>(() => noteStore.load() ?? []);
  const [oracleGrounding, setOracleGrounding] = useState<string[]>([]);
  const [dossier, setDossier] = useState<Hub | null>(null);
  const [eventDossier, setEventDossier] = useState<EventPin | null>(null);
  const [dispatch, setDispatch] = useState<DispatchArticle | null>(null);
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [oracleBusy, setOracleBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [ghost, setGhost] = useState(boot.ghost);
  const [monsoon, setMonsoon] = useState<Monsoon>(boot.monsoon);
  const [dams, setDams] = useState<string[]>(boot.dams);
  const [gauge, setGauge] = useState<Gauge | 'auto'>(boot.gauge);
  const [camera, setCamera] = useState<CameraState | null>(deepLink.camera ?? boot.camera);
  const [diploFixed, setDiploFixed] = useState<Record<string, DiploAction>>({});
  const [compareKeys, setCompareKeys] = useState<string[]>([]);
  const [flyTarget, setFlyTarget] = useState<{ lon: number; lat: number; zoom?: number; key: number } | null>(null);
  const [sandboxMode, setSandboxMode] = useState<SandboxMode>('idle');
  const [corridorMode, setCorridorMode] = useState<CorridorMode>('rail');
  const [sandboxHubs, setSandboxHubs] = useState<Hub[]>(boot.sandboxHubs);
  const [sandboxCorridors, setSandboxCorridors] = useState<Corridor[]>(boot.sandboxCorridors);
  const [pendingHub, setPendingHub] = useState<Hub | null>(null);
  const [shocks, setShocks] = useState<Shock[]>([]);
  const [strategy, setStrategy] = useState<StrategyState>(() => {
    const seed =
      SCENARIO_BY_ID[boot.scenarioId] ?? boot.customScenarios.find((s) => s.id === boot.scenarioId) ?? SCENARIOS[0];
    return restoreStrategy(seed.id) ?? initialStrategy(seed);
  });
  const [recon, setRecon] = useState<ReconSession>(() => {
    const seed =
      SCENARIO_BY_ID[boot.scenarioId] ?? boot.customScenarios.find((s) => s.id === boot.scenarioId) ?? SCENARIOS[0];
    return createReconSession(seed.center);
  });
  const [fog, setFog] = useState<ParticleFilterState>(() => {
    const seed =
      SCENARIO_BY_ID[boot.scenarioId] ?? boot.customScenarios.find((s) => s.id === boot.scenarioId) ?? SCENARIOS[0];
    return createParticleFilter(seed.center, { seed: seed.id, gridSize: 14 });
  });
  const [campaignPack, setCampaignPack] = useState<ScenarioPack>(() => {
    const seed =
      SCENARIO_BY_ID[boot.scenarioId] ?? boot.customScenarios.find((s) => s.id === boot.scenarioId) ?? SCENARIOS[0];
    return scenarioPackFromScenario(seed, 1);
  });
  const strategyCampaign = useMemo(() => createStrategyCampaign(scenarioId), [scenarioId]);
  const [splitOpen, setSplitOpen] = useState(false);
  const [shockMode, setShockMode] = useState(false);
  const [shockTarget, setShockTarget] = useState<{ kind: 'hub' | 'corridor'; id: string } | null>(null);
  const [shockType, setShockType] = useState<ShockType | null>(null);
  const [overlays, setOverlays] = useState<MapOverlays>({
    particles: true,
    epidemic: false,
    isochrones: false,
    supply: true,
    recon: true,
    fog: true,
  });
  useEffect(() => {
    // Persist the Long Game across reloads: synchronous localStorage first,
    // then a best-effort durable mirror (IndexedDB in browsers).
    void persistStrategy(strategyCampaign, strategy).catch(() => {});
    void mirrorStrategy(scenarioId, strategy).catch(() => {});
  }, [strategyCampaign, scenarioId, strategy]);
  const mapHandle = useRef<MapHandle | null>(null);
  const [sound, setSound] = useState(false);
  const [engines, setEngines] = useState<EngineStatus>({ econ: 'local', hydro: 'local', diplomacy: 'local', timeline: 'local' });
  const [remoteHydro, setRemoteHydro] = useState<HydroResult | null>(null);
  const [remoteDiplomacy, setRemoteDiplomacy] = useState<DiplomacyResult | null>(null);
  const dismissed = useRef<Set<string>>(new Set());

  const allScenarios = useMemo(() => [...SCENARIOS, ...customScenarios], [customScenarios]);
  const scenarioById = useMemo<Record<string, Scenario>>(
    () => Object.fromEntries(allScenarios.map((s) => [s.id, s])),
    [allScenarios],
  );
  const baseScenario = scenarioById[scenarioId] ?? SCENARIOS[0];
  const scenario = useMemo<Scenario>(() => {
    if (!baseScenario.sandbox) return baseScenario;
    return {
      ...baseScenario,
      hubs: [...baseScenario.hubs, ...sandboxHubs],
      corridors: [...baseScenario.corridors, ...sandboxCorridors],
    };
  }, [baseScenario, sandboxHubs, sandboxCorridors]);

  const policyScenario = useMemo(
    () => applyStrategyPolicies(scenario, strategy.policies),
    [scenario, strategy.policies],
  );
  const simScenario = useMemo(() => applyShocks(policyScenario, shocks), [policyScenario, shocks]);

  const enemyTruth = useMemo(() => reconTruth(scenario), [scenario]);  const reconEllipse = useMemo(() => reconReadout(recon).ellipse, [recon]);
  const fogBounds = useMemo(() => {
    const [minLon, minLat, maxLon, maxLat] = bboxForHubs(scenario.hubs, 2);
    return { minLon, minLat, maxLon, maxLat };
  }, [scenario.hubs]);

  useEffect(() => {
    setFog(createParticleFilter(scenario.center, { seed: scenario.id, bounds: fogBounds, gridSize: 14 }));
  }, [scenario.id, scenario.center, fogBounds]);

  const fogCells = useMemo(
    () => entropyGrid(fog.particles, fog.bounds, fog.gridSize, fog.gridSize).cells,
    [fog],
  );
  const fogReadout = useMemo(() => particleReadout(fog), [fog]);

  const stressCount = useMemo(() => {
    if (typeof window === 'undefined') return 0;
    const raw = new URLSearchParams(window.location.search).get('stress');
    const value = Number(raw);
    return Number.isFinite(value) ? Math.min(10000, Math.max(0, Math.round(value))) : 0;
  }, []);
  const stressEvents = useMemo(
    () => (stressCount ? validStressEvents(generateStressEvents(stressCount)) : []),
    [stressCount],
  );
  const casePins = useMemo(
    () => [
      ...(caseTheme === 'all'
        ? CASE_STUDY_INDEX
        : CASE_STUDY_INDEX.filter((entry) => entry.themes.includes(caseTheme))
      ).map((entry) => ({
        id: entry.id,
        title: entry.title,
        year: entry.anchor,
        lon: entry.lon,
        lat: entry.lat,
        theme: entry.themes[0],
      })),
      ...stressEvents.map((event) => ({
        id: event.id,
        title: event.label,
        year: event.year,
        lon: event.lon,
        lat: event.lat,
        theme: event.theme,
      })),
    ],
    [caseTheme, stressEvents],
  );
  const boundaryYear = selectedCaseId
    ? CASE_STUDY_INDEX_BY_ID[selectedCaseId]?.anchor ?? caseYear
    : Math.round(caseYear / 25) * 25;
  const selectedCase = selectedCaseId ? CASE_STUDY_INDEX_BY_ID[selectedCaseId] ?? null : null;
  // The Meanwhile arcs need the full dossier; load it on demand instead of
  // keeping the 38 KB case corpus in the initial shell.
  const [historicalArcs, setHistoricalArcs] = useState<
    { id: string; kind: string; coordinates: [number, number][] }[]
  >([]);
  useEffect(() => {
    if (!selectedCaseId) {
      setHistoricalArcs([]);
      return;
    }
    let alive = true;
    void import('./data/caseStudiesData').then(({ CASE_STUDY_BY_ID }) => {
      if (!alive) return;
      const study = CASE_STUDY_BY_ID[selectedCaseId];
      if (!study) return;
      const byId = CASE_STUDY_BY_ID;
      const seen = new Set<string>();
      setHistoricalArcs(
        study.meanwhile.flatMap((note) => {
          const target = note.caseStudyId ? byId[note.caseStudyId] : null;
          if (!target) return [];
          const key = [study.id, target.id].sort().join('|');
          if (seen.has(key)) return [];
          seen.add(key);
          const kind =
            study.themes.includes('trade') && target.themes.includes('trade')
              ? 'trade'
              : study.polity.id === target.polity.id
                ? 'succession'
                : 'parallel';
          return [{ id: key, kind, coordinates: greatCircleArc(study.coord, target.coord) }];
        }),
      );
    });
    return () => {
      alive = false;
    };
  }, [selectedCaseId]);
  const politiesAtSelected = boundaryResult && selectedCase
    ? politiesAtPoint(boundaryResult.collection, selectedCase.lon, selectedCase.lat)
    : [];
  const boundaryStatus: BoundaryStatus = {
    enabled: historicalBorders,
    loading: boundaryLoading,
    note: boundaryResult
      ? `${boundaryResult.note}${
          politiesAtSelected.length ? ` At this site: ${politiesAtSelected.join(', ')}.` : ''
        }${historicalPlaces.length ? ` ${historicalPlaces.length} dated place names active in view.` : ''}`
      : 'Scrub or select a case; bundled era polities load first, then dated OpenHistoricalMap outlines.',
  };

  useEffect(() => {
    if (!historicalBorders) {
      setBoundaryResult(null);
      setBoundaryLoading(false);
      setHistoricalPlaces([]);
      return;
    }
    const study = selectedCaseId
      ? CASE_STUDY_INDEX_BY_ID[selectedCaseId]
      : nearestIndexStudy(boundaryYear);
    if (!study) return;
    let alive = true;
    setBoundaryLoading(true);
    const timer = window.setTimeout(() => {
      const bbox: [number, number, number, number] = [
        Math.max(-180, study.lon - 6),
        Math.max(-85, study.lat - 5),
        Math.min(180, study.lon + 6),
        Math.min(85, study.lat + 5),
      ];
      void (async () => {
        // Layer order: bundled era snapshot -> live OpenHistoricalMap -> CShapes
        // snapshot (only if someone drops one into public/data). The bundled
        // layer means every case study year resolves to something.
        const [bundled, placeResult] = await Promise.all([
          loadEraBoundaries({ year: boundaryYear, bbox }),
          loadHistoricalPlaces({ year: boundaryYear, bbox }),
        ]);
        if (!alive) return;
        setHistoricalPlaces(placeResult.places);
        if (bundled && bundled.collection.features.length) {
          setBoundaryResult(bundled);
          setBoundaryLoading(false);
          return;
        }
        const result = await fetchHistoricalBoundaries({ bbox, year: boundaryYear });
        if (!alive) return;
        setBoundaryResult(result);
        setBoundaryLoading(false);
      })();
    }, 300);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [historicalBorders, boundaryYear, selectedCaseId]);

  useEffect(() => {
    setCaseDossier(null);
  }, [selectedCaseId]);

  const fetchCaseDossier = useCallback(async () => {
    if (!selectedCaseId) return;
    const { CASE_STUDY_BY_ID } = await import('./data/caseStudiesData');
    const study = CASE_STUDY_BY_ID[selectedCaseId];
    if (!study) return;
    setCaseDossierLoading(true);
    const dossier = await enrichCaseStudy(study, { force: true });
    setCaseDossier(dossier);
    setCaseDossierLoading(false);
  }, [selectedCaseId]);

  const openCaseStudy = useCallback((id: string) => {
    const summary = CASE_STUDY_INDEX_BY_ID[id];
    if (!summary) {
      if (id.startsWith('stress-')) setToast('Synthetic benchmark event \u2014 not a historical case study.');
      return;
    }
    setSelectedCaseId(id);
    setCaseYear(summary.anchor);
    setPanel('cases');
  }, []);

  const flyToCase = useCallback((study: CaseStudy) => {
    setSelectedCaseId(study.id);
    setCaseYear(study.span.anchor);
    setFlyTarget({ lon: study.coord.lon, lat: study.coord.lat, zoom: 4.8, key: Date.now() });
  }, []);

  const traceCausalChain = useCallback((edges: CausalEdge[], mode: 'causal' | 'broken' = 'causal') => {
    setCausalTrace(
      edges.flatMap((edge) => {
        const from = CASE_STUDY_INDEX_BY_ID[edge.from];
        const to = CASE_STUDY_INDEX_BY_ID[edge.to];
        if (!from || !to) return [];
        return [
          {
            id: `${edge.type}:${edge.from}->${edge.to}`,
            type: mode === 'broken' ? 'SEVERED' : edge.type,
            coordinates: greatCircleArc({ lon: from.lon, lat: from.lat }, { lon: to.lon, lat: to.lat }),
          },
        ];
      }),
    );
  }, []);

  const runRecon = useCallback(
    (action: ReconActionId) => {
      const contact = observeTruth(action, enemyTruth, `${scenario.id}:${recon.epoch}:${action}`);
      setRecon((current) => fuseContact(current, contact));
      setFog((current) =>
        particleFilterStep(current, {
          lon: contact.z[0],
          lat: contact.z[1],
          variance: contact.variance,
        }),
      );
    },
    [enemyTruth, scenario.id, recon.epoch],
  );

  const fuseIntel = useCallback(
    (source: ArchivalSource) => {
      const contact = archivalContact(source, scenario);
      setRecon((current) => fuseContact(current, contact));
      setFog((current) =>
        particleFilterStep(current, {
          lon: contact.z[0],
          lat: contact.z[1],
          variance: contact.variance,
        }),
      );
      setToast(`Archival bearing fused: ${source.title}`);
    },
    [scenario],
  );

  const setYear = useCallback(
    (next: number) => {
      setYearState(Math.min(scenario.range[1], Math.max(scenario.range[0], Math.round(next))));
    },
    [scenario.range],
  );

  const sim = useMemo(
    () => simulate(simScenario, year, path, { monsoon, dams, gauge }),
    [simScenario, year, path, monsoon, dams, gauge],
  );
  const historicalPath = useMemo(() => historicalChoices(scenario, year), [scenario, year]);
  const ghostSim = useMemo(
    () => (ghost ? simulate(scenario, year, historicalPath, { monsoon, dams, gauge }) : null),
    [ghost, scenario, year, historicalPath, monsoon, dams, gauge],
  );

  const hydroNetwork = useMemo(
    () => buildHydroNetwork(simScenario, { monsoon, dams, gauge }),
    [simScenario, monsoon, dams, gauge],
  );
  const localHydro = useMemo(() => solveHydro(hydroNetwork), [hydroNetwork]);
  const hydro = remoteHydro ?? localHydro;

  const localDiplomacy = useMemo(
    () => solveScenarioDiplomacy(simScenario, diploFixed),
    [simScenario, diploFixed],
  );
  const diplomacy = remoteDiplomacy ?? localDiplomacy;

  const branchRoot = useMemo(() => branchTree(scenario, visited), [scenario, visited]);
  const activeKey = pathKey(path);
  const divergence = useMemo(() => divergenceFromHistory(scenario, path, year), [scenario, path, year]);

  const comparison = useMemo<CompareStat[]>(() => {
    if (compareKeys.length !== 2) return [];
    return compareKeys.map((key) => {
      const branchPath = visited.find((p) => pathKey(p) === key) ?? [];
      const s = simulate(simScenario, year, branchPath, { monsoon, dams, gauge });
      const div = divergenceFromHistory(scenario, branchPath, year);
      const last = branchPath[branchPath.length - 1];
      const label = last
        ? `${branchPath.length} fork${branchPath.length > 1 ? 's' : ''} · ${optionLabel(scenario, last.decisionId, last.optionId)}`
        : 'Recorded history';
      return {
        key,
        label,
        divergence: div.score,
        gdpIndex: s.metrics.gdpIndex,
        tradeVolume: s.metrics.tradeVolume,
        prosperity: s.metrics.avgProsperity,
      };
    });
  }, [compareKeys, visited, scenario, simScenario, year, monsoon, dams, gauge]);

  const sparkAlt = useMemo<SparkPoint[]>(
    () => (panel === 'warroom' ? sparkline(simScenario, path, { monsoon, dams, gauge }, 5) : []),
    [panel, simScenario, path, monsoon, dams, gauge],
  );
  const sparkHist = useMemo<SparkPoint[]>(
    () =>
      panel === 'warroom'
        ? sparkline(scenario, historicalChoices(scenario, scenario.range[1]), { monsoon, dams, gauge }, 5)
        : [],
    [panel, scenario, monsoon, dams, gauge],
  );

  useEffect(() => {
    setVisited((v) => (v.some((p) => pathKey(p) === activeKey) ? v : [...v, path]));
  }, [path, activeKey]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = locale;
    document.documentElement.dir = directionFor(locale);
  }, [locale]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setYearState((y) => Math.min(scenario.range[1], y + speed));
    }, 420);
    return () => window.clearInterval(timer);
  }, [playing, speed, scenario.range]);

  useEffect(() => {
    if (playing && year >= scenario.range[1]) setPlaying(false);
  }, [playing, year, scenario.range]);

  const previousYear = useRef(year);
  useEffect(() => {
    const prev = previousYear.current;
    previousYear.current = year;
    if (!playing) return;
    const crossed = scenario.decisions.find(
      (d) =>
        d.year > prev &&
        d.year <= year &&
        !path.some((c) => c.decisionId === d.id) &&
        !dismissed.current.has(d.id),
    );
    if (crossed) {
      setPlaying(false);
      setYearState(crossed.year);
      setOpenDecision(crossed);
    }
  }, [year, playing, scenario, path]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const search = mergeDeepLink(window.location.search, {
      // The case year is only meaningful in a deep link when a case is active.
      year: selectedCaseId ? caseYear : undefined,
      a: selectedCaseId ?? casePair?.[0],
      b: casePair?.[1],
      edges: edgeTypes,
      severed: severedEdges,
      shock: shockSeed ?? undefined,
      shock2: shockSeed2 ?? undefined,
      lang: locale,
      camera: camera ?? undefined,
    });
    const hash = `#s=${encodeState(scenarioId, year, path)}`;
    window.history.replaceState(null, '', `${search ? `?${search}` : ''}${hash}`);
  }, [scenarioId, year, path, caseYear, selectedCaseId, casePair, edgeTypes, severedEdges, shockSeed, shockSeed2, locale, camera]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      sessionStore.save({
        scenarioId,
        year,
        path,
        visited,
        monsoon,
        dams,
        gauge,
        ghost,
        sandboxHubs,
        sandboxCorridors,
        camera,
        customScenarios,
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    scenarioId,
    year,
    path,
    visited,
    monsoon,
    dams,
    gauge,
    ghost,
    sandboxHubs,
    sandboxCorridors,
    camera,
    customScenarios,
  ]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === 'ArrowRight') {
        setYear(year + 10);
      } else if (e.key === 'ArrowLeft') {
        setYear(year - 10);
      } else if (e.key.toLowerCase() === 'b') {
        setPanel((p) => (p === 'branches' ? null : 'branches'));
      } else if (e.key.toLowerCase() === 'c') {
        setPanel((p) => (p === 'cases' ? null : 'cases'));
      } else if (e.key.toLowerCase() === 'g') {
        setGhost((g) => !g);
      } else if (e.key === 'Escape') {
        setOpenDecision(null);
        setPanel(null);
        setDossier(null);
        setEventDossier(null);
        setDispatchOpen(false);
        setShockTarget(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [year, setYear]);

  useEffect(() => {
    // The Wasm artifact is optional and not committed. Opt in only after
    // `rust-timeline/pkg/` has been copied to `public/wasm/`, otherwise the
    // browser logs a 404 for a file that is intentionally absent.
    if (import.meta.env.VITE_WASM_TIMELINE !== '1') return;
    let alive = true;
    (async () => {
      try {
        const mod = (await import(
          /* @vite-ignore */ `${import.meta.env.BASE_URL}wasm/chronicle_atlas.js`
        )) as WasmTimelineModule;
        if (typeof mod.default === 'function') await mod.default();
        if (alive && typeof mod.timeline_hash_wasm === 'function') {
          setWasmTimeline(mod as WasmTimelineModule);
          setEngines((e) => ({ ...e, timeline: 'wasm' }));
        }
      } catch {
        // Rust/Wasm bundle not built in this checkout; TS fallback is authoritative.
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (panel !== 'warroom') return;
    let alive = true;
    const payload = enginePayload(simScenario, year, path, { monsoon, dams, gauge });
    callJson<EconEcho>('/api/go/sim-engine', payload).then((res) => {
      if (!alive) return;
      const agrees =
        res &&
        typeof res.tradeVolume === 'number' &&
        Math.abs(res.tradeVolume - sim.metrics.tradeVolume) <= Math.max(2, sim.metrics.tradeVolume * 0.03);
      setEngines((e) => ({ ...e, econ: agrees ? 'go' : 'local' }));
    });
    return () => {
      alive = false;
    };
  }, [panel, scenario, year, path, monsoon, dams, gauge, sim.metrics.tradeVolume]);

  useEffect(() => {
    if (panel !== 'warroom') {
      setRemoteHydro(null);
      return;
    }
    let alive = true;
    setRemoteHydro(null);
    callJson<HydroResult>('/api/go/hydro-rail-flow', { network: hydroNetwork }).then((res) => {
      if (!alive) return;
      if (res && typeof res.maxFlow === 'number' && res.unmet) {
        setRemoteHydro(res);
        setEngines((e) => ({ ...e, hydro: 'go' }));
      } else {
        setEngines((e) => ({ ...e, hydro: 'local' }));
      }
    });
    return () => {
      alive = false;
    };
  }, [panel, hydroNetwork]);

  useEffect(() => {
    if (panel !== 'warroom') {
      setRemoteDiplomacy(null);
      return;
    }
    let alive = true;
    setRemoteDiplomacy(null);
    callJson<DiplomacyResult>('/api/py/diplomacy_solver', {
      factions: scenario.factions,
      fixed: diploFixed,
    }).then((res) => {
      if (!alive) return;
      if (res && res.actions && res.utilities) {
        setRemoteDiplomacy(res);
        setEngines((e) => ({ ...e, diplomacy: 'py' }));
      } else {
        setEngines((e) => ({ ...e, diplomacy: 'local' }));
      }
    });
    return () => {
      alive = false;
    };
  }, [panel, scenario.factions, diploFixed]);

  const enterScenario = (next: Scenario) => {
    setScenarioId(next.id);
    setYearState(next.startYear);
    setPath([]);
    setVisited([[]]);
    setPlaying(false);
    setOpenDecision(null);
    setPanel(null);
    setDossier(null);
    setEventDossier(null);
    setCompareKeys([]);
    setDiploFixed({});
    setDams([]);
    setMonsoon('normal');
    setGauge('auto');
    setSandboxMode('idle');
    setPendingHub(null);
    setDispatch(null);
    setShocks([]);
    setShockTarget(null);
    setShockType(null);
    setShockMode(false);
    setStrategy(restoreStrategy(next.id) ?? initialStrategy(next));
    setRecon(createReconSession(next.center));
    setCampaignPack(scenarioPackFromScenario(next, 1));
    setSplitOpen(false);
    dismissed.current.clear();
  };

  const selectScenario = (id: string) => {
    const next = scenarioById[id];
    if (next) enterScenario(next);
  };

  const saveCustomScenario = (next: Scenario) => {
    setCustomScenarios((list) => [...list.filter((s) => s.id !== next.id), next]);
    enterScenario(next);
  };

  const deleteCustomScenario = (id: string) => {
    setCustomScenarios((list) => list.filter((s) => s.id !== id));
    if (scenarioId === id) {
      const fallback = SCENARIOS[0];
      setScenarioId(fallback.id);
      setYearState(fallback.startYear);
      setPath([]);
      setVisited([[]]);
      setStrategy(restoreStrategy(fallback.id) ?? initialStrategy(fallback));
      setRecon(createReconSession(fallback.center));
      setCampaignPack(scenarioPackFromScenario(fallback, 1));
    }
  };

  const addNote = (note: ChronicleNote) => {
    const next = [note, ...notes].slice(0, 500);
    setNotes(next);
    noteStore.save(next);
  };

  const deleteNote = (id: string) => {
    const next = notes.filter((n) => n.id !== id);
    setNotes(next);
    noteStore.save(next);
  };

  const openDecisionFor = (decision: Decision) => {
    dismissed.current.delete(decision.id);
    setYear(decision.year);
    setOpenDecision(decision);
    setPanel(null);
  };

  const chooseOption = async (optionId: string) => {
    if (!openDecision) return;
    const option = openDecision.options.find((o) => o.id === optionId);
    if (!option) return;
    const next = applyChoice(scenario, path, openDecision, optionId);
    const nextYear = Math.max(year, openDecision.year);
    setPath(next);
    setYearState(nextYear);
    setOpenDecision(null);
    setPlaying(false);
    if (!option.historical) {
      const nextSim = simulate(simScenario, nextYear, next, { monsoon, dams, gauge });
      const { generateDispatch } = await import('./sim/dispatch');
      setDispatch(generateDispatch(scenario, nextYear, next, nextSim.metrics));
      setOracleGrounding([]);
      setDispatchOpen(true);
    }
    if (sound) playChime('fork');
  };

  const openDispatch = async () => {
    const { generateDispatch } = await import('./sim/dispatch');
    setDispatch(generateDispatch(scenario, year, path, sim.metrics));
    setOracleGrounding([]);
    setDispatchOpen(true);
  };

  const openArchive = (tab: ArchiveTab) => {
    setArchiveTab(tab);
    setPanel('archive');
  };

  const consultOracle = async () => {
    if (!dispatch) return;
    setOracleBusy(true);
    const recordedSim =
      ghostSim ?? simulate(scenario, year, historicalChoices(scenario, year), { monsoon, dams, gauge });
    // The 34-model registry is only needed when the oracle is actually asked.
    const { evaluateAllModels, MODEL_BY_ID_ALL, fmtModel } = await import('./sim/modelIndex');
    const altModels = evaluateAllModels({
      scenario,
      year,
      sim,
      ghost: recordedSim,
      path,
      monsoon,
      dams,
      gauge,
    });
    const recordedModels = evaluateAllModels({
      scenario,
      year,
      sim: recordedSim,
      ghost: sim,
      path: historicalChoices(scenario, year),
      monsoon,
      dams,
      gauge,
    });
    const recordedById = new Map(recordedModels.map((m) => [m.id, m]));
    const brief = altModels
      .map((m) => {
        const recorded = recordedById.get(m.id);
        if (!recorded) return null;
        const delta = Math.abs(m.value - recorded.value) / (Math.abs(recorded.value) + 1e-9);
        return {
          delta,
          text: `${MODEL_BY_ID_ALL[m.id]?.short ?? m.id}: ${fmtModel(m.value)} vs recorded ${fmtModel(recorded.value)} (Δ ${(delta * 100).toFixed(0)}%)`,
        };
      })
      .filter((x): x is { delta: number; text: string } => Boolean(x))
      .sort((x, y) => y.delta - x.delta)
      .slice(0, 4)
      .map((x) => x.text);
    const res = await callJson<OracleResponse>(
      '/api/dispatch',
      {
        scenarioId,
        year,
        masthead: dispatch.masthead,
        headline: dispatch.headline,
        subhead: dispatch.subhead,
        paragraphs: dispatch.paragraphs,
        telegraph: dispatch.telegraph,
        cable: dispatch.cable,
        modelBrief: brief,
      },
      30000,
    );
    setOracleBusy(false);
    if (res?.article) {
      setDispatch((d) => (d ? { ...d, ...res.article, source: 'oracle' } : d));
      setOracleGrounding(brief);
    } else {
      setToast('The oracle is silent. The archive edition stands.');
    }
  };

  const onShare = async () => {
    const url = shareUrl(scenarioId, year, path);
    try {
      await navigator.clipboard.writeText(url);
      setToast('Share link copied to clipboard.');
    } catch {
      setToast(url);
    }
  };

  const snapshot = () => ({
    app: 'Chronicle · Atlas',
    scenario: scenario.title,
    scenarioId,
    year,
    branch: activeKey,
    hash: sim.hash,
    decisions: path.map((c) => ({
      decisionId: c.decisionId,
      decision: scenario.decisions.find((d) => d.id === c.decisionId)?.title,
      optionId: c.optionId,
      option: optionLabel(scenario, c.decisionId, c.optionId),
    })),
    metrics: sim.metrics,
    hydrology: { monsoon, dams, gauge, maxFlow: hydro.maxFlow, conserved: hydro.conserved },
    diplomacy: { equilibrium: diplomacy.equilibrium, blocs: diplomacy.blocs, actions: diplomacy.actions },
    engines,
  });

  const exportJson = () => {
    downloadFile(
      `chronicle-atlas-${scenarioId}-${year}.json`,
      JSON.stringify(snapshot(), null, 2),
      'application/json',
    );
    setToast('Chronicle JSON exported.');
  };

  const exportMarkdown = async () => {
    const { generateDispatch } = await import('./sim/dispatch');
    const article = generateDispatch(scenario, year, path, sim.metrics);
    const recorded = ghostSim?.metrics ?? sim.metrics;
    const md = [
      `# Chronicle · Atlas - Chronicle Report`,
      '',
      `**Scenario:** ${scenario.title} (${scenario.era})`,
      `**Year:** ${year}`,
      `**Branch:** \`${activeKey}\` · timeline hash \`${sim.hash}\``,
      `**Engines:** trade ${engines.econ === 'go' ? 'Go' : 'TS'}, hydrology ${engines.hydro === 'go' ? 'Go' : 'TS'}, diplomacy ${engines.diplomacy === 'py' ? 'Python' : 'TS'}, timeline ${engines.timeline === 'wasm' ? 'Rust/Wasm' : 'TS'}`,
      '',
      '## Decisions Taken',
      ...(path.length
        ? path.map(
            (c) =>
              `- **${scenario.decisions.find((d) => d.id === c.decisionId)?.year ?? ''} · ${scenario.decisions.find((d) => d.id === c.decisionId)?.title ?? c.decisionId}** → ${optionLabel(scenario, c.decisionId, c.optionId)}`,
          )
        : ['- None. You are still on the recorded timeline.']),
      '',
      '## Ledger',
      '',
      '| Metric | Alternate | Recorded |',
      '| --- | ---: | ---: |',
      `| GDP index | ${fmtInt(sim.metrics.gdpIndex)} | ${fmtInt(recorded.gdpIndex)} |`,
      `| Trade volume | ${sim.metrics.tradeVolume.toFixed(1)} | ${recorded.tradeVolume.toFixed(1)} |`,
      `| Average prosperity | ${sim.metrics.avgProsperity.toFixed(1)} | ${recorded.avgProsperity.toFixed(1)} |`,
      `| Famine risk | ${(sim.metrics.famineRisk * 100).toFixed(0)}% | ${(recorded.famineRisk * 100).toFixed(0)}% |`,
      `| Water stress | ${(sim.metrics.waterStress * 100).toFixed(0)}% | ${(recorded.waterStress * 100).toFixed(0)}% |`,
      `| Peak corridor load | ${(sim.metrics.maxUtilization * 100).toFixed(0)}% | ${(recorded.maxUtilization * 100).toFixed(0)}% |`,
      '',
      '## Conditions',
      `- Monsoon: ${MONSOON_LABEL[monsoon]}`,
      `- Barrages: ${dams.length ? dams.join(', ') : 'none'}`,
      `- Rail gauge: ${gauge}`,
      `- Divergence from recorded history: ${(divergence.score * 100).toFixed(0)}%`,
      '',
      '## Front Page',
      `### ${article.headline}`,
      `_${article.subhead}_`,
      '',
      ...article.paragraphs.map((p) => `${p}\n`),
      '## Diplomatic Cable',
      '```text',
      article.cable,
      '```',
      '',
      `_Generated by Chronicle · Atlas at ${new Date().toISOString()}._`,
    ].join('\n');
    downloadFile(`chronicle-report-${scenarioId}-${year}.md`, md, 'text/markdown');
    setToast('Chronicle report exported.');
  };

  const onHubClick = (hub: Hub) => {
    if (scenario.sandbox && sandboxMode === 'draw-corridor') {
      if (!pendingHub) {
        setPendingHub(hub);
        return;
      }
      if (pendingHub.id === hub.id) {
        setPendingHub(null);
        return;
      }
      const corridor: Corridor = {
        id: `sb-c-${sandboxCorridors.length + 1}`,
        from: pendingHub.id,
        to: hub.id,
        mode: corridorMode,
        lengthKm: Math.max(40, Math.round(haversineKm(pendingHub, hub))),
        capacity: 60,
        tariff: 0.04,
        historical: false,
      };
      setSandboxCorridors((cs) => [...cs, corridor]);
      setPendingHub(null);
      return;
    }
    setDossier(hub);
    setEventDossier(null);
    setFlyTarget({ lon: hub.lon, lat: hub.lat, zoom: 6.5, key: Date.now() });
  };

  const onMapClick = useCallback(
    (lon: number, lat: number) => {
      if (!scenario.sandbox || sandboxMode !== 'add-hub') return;
      const n = sandboxHubs.length + 1;
      const hub: Hub = {
        id: `sb-hub-${n}`,
        name: `New Hub ${n}`,
        lon,
        lat,
        basePop: 400,
        baseWealth: 50,
        kind: 'city',
        region: 'Sandbox',
        blurb: 'A hub founded by the reader on the open map, with no recorded history to constrain it.',
      };
      setSandboxHubs((hs) => [...hs, hub]);
    },
    [scenario.sandbox, sandboxMode, sandboxHubs.length],
  );

  const onEvent = (event: EventPin) => {
    setYear(event.year);
    setEventDossier(event);
    setDossier(null);
    setShockTarget(null);
    const hub = event.hubId ? scenario.hubs.find((h) => h.id === event.hubId) : undefined;
    if (hub) setFlyTarget({ lon: hub.lon, lat: hub.lat, zoom: 6.2, key: Date.now() });
  };

  const openShockHub = (hub: Hub) => {
    setShockTarget({ kind: 'hub', id: hub.id });
    setShockType(null);
    setDossier(null);
    setEventDossier(null);
    setPanel(null);
  };

  const openShockCorridor = (corridor: Corridor) => {
    setShockTarget({ kind: 'corridor', id: corridor.id });
    setShockType(null);
    setDossier(null);
    setEventDossier(null);
    setPanel(null);
  };

  const injectShock = () => {
    if (!shockTarget || !shockType) return;
    const shock = createShock(shockType, shockTarget.kind, shockTarget.id);
    setShocks((current) => (current.some((s) => s.id === shock.id) ? current : [...current, shock]));
    setShockType(null);
    if (sound) playChime('fork');
  };

  const exportBroadsheet = async () => {
    const [{ generateDispatch }, { realityDivergenceJs }, { buildBroadsheet }] = await Promise.all([
      import('./sim/dispatch'),
      import('./sim/replay'),
      import('./lib/broadsheet'),
    ]);
    const article = dispatch ?? generateDispatch(scenario, year, path, sim.metrics);
    const mapImage = mapHandle.current?.capture() ?? null;
    const divergence = realityDivergenceJs(sim, ghostSim ?? sim);
    const { svg, filename } = buildBroadsheet({
      scenarioTitle: scenario.title,
      year,
      branch: activeKey,
      divergence,
      dispatch: {
        headline: article.headline,
        subhead: article.subhead,
        paragraphs: article.paragraphs,
        cable: article.cable,
      },
      metrics: [
        { label: 'GDP index', value: fmtInt(sim.metrics.gdpIndex) },
        { label: 'Trade volume', value: sim.metrics.tradeVolume.toFixed(1) },
        { label: 'Average prosperity', value: sim.metrics.avgProsperity.toFixed(1) },
        { label: 'Famine risk', value: `${(sim.metrics.famineRisk * 100).toFixed(0)}%` },
        { label: 'Water stress', value: `${(sim.metrics.waterStress * 100).toFixed(0)}%` },
        { label: 'Peak corridor load', value: `${(sim.metrics.maxUtilization * 100).toFixed(0)}%` },
      ],
      grounding: oracleGrounding,
      mapImage,
    });
    downloadFile(filename, svg, 'image/svg+xml');
    setToast(mapImage ? 'Archival broadsheet exported with the map view.' : 'Archival broadsheet exported (map capture unavailable).');
  };

  const toggleDam = (id: string) => {
    setDams((d) => (d.includes(id) ? d.filter((x) => x !== id) : [...d, id]));
  };

  const setDiplo = (id: string, action: DiploAction | null) => {
    setDiploFixed((f) => {
      const next = { ...f };
      if (action) next[id] = action;
      else delete next[id];
      return next;
    });
  };

  const toggleCompare = (node: BranchNode) => {
    if (node.path.length === 0) return;
    setCompareKeys((keys) =>
      keys.includes(node.key) ? keys.filter((k) => k !== node.key) : keys.length >= 2 ? keys : [...keys, node.key],
    );
  };

  const activateBranch = (branchPath: DecisionChoice[]) => {
    setPath(branchPath);
    const lastYear = Math.max(
      scenario.startYear,
      ...branchPath.map((c) => scenario.decisions.find((d) => d.id === c.decisionId)?.year ?? scenario.startYear),
    );
    setYearState((y) => Math.max(y, lastYear));
    setOpenDecision(null);
  };

  const currentOptionId = openDecision
    ? path.find((c) => c.decisionId === openDecision.id)?.optionId
    : undefined;

  const pendingHubName = pendingHub?.name;

  return (
    <div className="app">
      <header className="masthead">
        <div className="brand">
          <span className="brand-mark" aria-hidden>◈</span>
          <div>
            <h1>Chronicle · Atlas</h1>
            <p>A studio of counterfactual geography</p>
          </div>
        </div>
        <button type="button" className="scenario-switch" onClick={() => setPanel('scenarios')}>
          <span className="kicker">{scenario.era}</span>
          <span className="scenario-name">{scenario.title}</span>
          <span className="caret" aria-hidden>▾</span>
        </button>
        <div className="masthead-meta">
          <select
            className="chip tiny locale-select"
            value={locale}
            onChange={(event) => setLocale(localeFromParam(event.target.value))}
            aria-label="Language"
            title="Interface language"
          >
            {LOCALES.map((id) => (
              <option key={id} value={id}>
                {id.toUpperCase()}
              </option>
            ))}
          </select>
          <span className="masthead-branch num">{path.length ? `${path.length} fork${path.length > 1 ? 's' : ''}` : 'recorded history'}</span>
          <span className="masthead-year num">{year}</span>
        </div>
      </header>

      <main className="workspace">
        <Suspense fallback={<MapFallback />}>
        {splitOpen ? (
          <SplitComparator
            scenario={scenario}
            year={year}
            pathA={historicalPath}
            pathB={path}
            labelA="Recorded history"
            labelB={path.length ? `${path.length} fork${path.length > 1 ? 's' : ''}` : 'Recorded path'}
            monsoon={monsoon}
            dams={dams}
            gauge={gauge}
            initialCamera={boot.camera}
            onHubClick={onHubClick}
            onDecisionClick={openDecisionFor}
            onClose={() => setSplitOpen(false)}
          />
        ) : (
          <MapWorkspace
          scenario={scenario}
          sim={sim}
          ghostSim={ghostSim}
          ghost={ghost}
          year={year}
          pathChoices={path}
          playing={playing}
          speed={speed}
          overlays={overlays}
          monsoon={monsoon}
          dams={dams}
          gauge={gauge}
          modelScenario={simScenario}
          locale={locale}
          reconEllipse={reconEllipse}
          fogCells={fogCells}
          depots={campaignPack.depots}
          shockMode={shockMode}
          sandboxMode={scenario.sandbox ? sandboxMode : 'idle'}
          flyTarget={flyTarget}
          initialCamera={deepLink.camera ?? boot.camera}
          onCameraChange={setCamera}
          onHubClick={onHubClick}
          onDecisionClick={openDecisionFor}
          onMapClick={onMapClick}
          onCorridorClick={openShockCorridor}
          onShockHub={openShockHub}
          caseStudies={casePins}
          onCaseStudyClick={openCaseStudy}
          historicalBoundaries={boundaryResult?.collection ?? null}
          historicalPlaces={historicalPlaces}
          historicalArcs={historicalArcs}
          causalTrace={causalTrace}
          hideModernBoundaries={historicalBorders}
          paused={panel !== null}
          onMapReady={(handle) => {
            mapHandle.current = handle;
          }}
          />
        )}
        </Suspense>

        <section className="atlas-readout" aria-label="Current atlas readout">
          <div className="readout-branch">
            <span className="kicker">Branch</span>
            <strong>{path.length ? `${path.length} fork${path.length > 1 ? 's' : ''} · ${activeKey}` : 'Recorded history'}</strong>
            <span className="divergence-inline">{(divergence.score * 100).toFixed(0)}% divergent</span>
          </div>
          <div className="readout-metrics">
            <span>GDP <b>{fmtInt(sim.metrics.gdpIndex)}</b></span>
            <span>Trade <b>{sim.metrics.tradeVolume.toFixed(1)}</b></span>
            <span>Prosperity <b>{sim.metrics.avgProsperity.toFixed(1)}</b></span>
            <span className={`monsoon-chip monsoon-${monsoon}`}>{MONSOON_LABEL[monsoon]}</span>
          </div>
          <div className="readout-legend">
            <Popover>
              <PopoverTrigger asChild>
                <button type="button" className="chip tiny">
                  <Layers size={9} strokeWidth={1.8} aria-hidden /> Layers
                </button>
              </PopoverTrigger>
              <PopoverContent className="layers-popover" align="start">
                <p className="kicker">Map layers</p>
                <div className="layers-grid">
                  <button type="button" className={`chip tiny ${ghost ? 'active' : ''}`} onClick={() => setGhost((g) => !g)}>
                    <GhostIcon size={9} strokeWidth={1.8} aria-hidden /> Ghost {ghost ? 'on' : 'off'}
                  </button>
                  <button
                    type="button"
                    className={`chip tiny ${overlays.particles ? 'active' : ''}`}
                    aria-pressed={overlays.particles}
                    onClick={() => setOverlays((o) => ({ ...o, particles: !o.particles }))}
                  >
                    <Waypoints size={9} strokeWidth={1.8} aria-hidden /> Flow
                  </button>
                  <button
                    type="button"
                    className={`chip tiny ${overlays.epidemic ? 'active' : ''}`}
                    aria-pressed={overlays.epidemic}
                    onClick={() => setOverlays((o) => ({ ...o, epidemic: !o.epidemic }))}
                  >
                    <Zap size={9} strokeWidth={1.8} aria-hidden /> Epi
                  </button>
                  <button
                    type="button"
                    className={`chip tiny ${overlays.isochrones ? 'active' : ''}`}
                    aria-pressed={overlays.isochrones}
                    onClick={() => setOverlays((o) => ({ ...o, isochrones: !o.isochrones }))}
                  >
                    <Radar size={9} strokeWidth={1.8} aria-hidden /> Iso
                  </button>
                  <button
                    type="button"
                    className={`chip tiny ${overlays.supply !== false ? 'active' : ''}`}
                    aria-pressed={overlays.supply !== false}
                    onClick={() => setOverlays((o) => ({ ...o, supply: o.supply === false }))}
                  >
                    <Truck size={9} strokeWidth={1.8} aria-hidden /> Supply
                  </button>
                  <button
                    type="button"
                    className={`chip tiny ${overlays.recon !== false ? 'active' : ''}`}
                    aria-pressed={overlays.recon !== false}
                    onClick={() => setOverlays((o) => ({ ...o, recon: o.recon === false }))}
                  >
                    <Radar size={9} strokeWidth={1.8} aria-hidden /> Recon
                  </button>
                  <button
                    type="button"
                    className={`chip tiny ${overlays.fog !== false ? 'active' : ''}`}
                    aria-pressed={overlays.fog !== false}
                    onClick={() => setOverlays((o) => ({ ...o, fog: o.fog === false }))}
                  >
                    <Eye size={9} strokeWidth={1.8} aria-hidden /> Fog
                  </button>
                  <button
                    type="button"
                    className={`chip tiny ${shockMode ? 'active' : ''}`}
                    aria-pressed={shockMode}
                    onClick={() => setShockMode((s) => !s)}
                  >
                    <Zap size={9} strokeWidth={1.8} aria-hidden /> Shock {shockMode ? 'on' : 'off'}
                  </button>
                </div>
                <div className="layers-legend">
                  <span><i className="line-swatch alt" /> your routes</span>
                  <span><i className="line-swatch ghost" /> recorded ghost</span>
                  <span><i className="line-swatch river" /> river basins</span>
                </div>
                <div className="layers-actions">
                  <button
                    type="button"
                    className={`chip tiny ${splitOpen ? 'active' : ''}`}
                    aria-pressed={splitOpen}
                    onClick={() => setSplitOpen((s) => !s)}
                  >
                    <Columns2 size={9} strokeWidth={1.8} aria-hidden /> Split A/B
                  </button>
                  <button type="button" className="chip tiny" onClick={exportBroadsheet}>
                    <ScrollText size={9} strokeWidth={1.8} aria-hidden /> Broadsheet
                  </button>
                  <button type="button" className="chip tiny" onClick={() => setPanel('export')}>
                    <Download size={9} strokeWidth={1.8} aria-hidden /> Export
                  </button>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </section>

        {scenario.sandbox && (
          <SandboxToolbar
            mode={sandboxMode}
            corridorMode={corridorMode}
            pendingHubName={pendingHubName}
            hubCount={scenario.hubs.length}
            corridorCount={scenario.corridors.length}
            onMode={(m) => {
              setSandboxMode(m);
              setPendingHub(null);
            }}
            onCorridorMode={setCorridorMode}
            onCancel={() => {
              setSandboxMode('idle');
              setPendingHub(null);
            }}
          />
        )}

        <ArchivalRail
          active={
            panel === 'era'
              ? 'era'
              : panel === 'cases'
                ? 'cases'
                : panel === 'models'
                  ? 'models'
                  : panel === 'shocks'
                    ? 'shocks'
                    : panel === 'warroom'
                      ? 'war'
                      : panel === 'archive'
                        ? 'sources'
                        : null
          }
          onOpen={(id: RailId) => {
            if (id === 'era') setPanel('era');
            else if (id === 'cases') setPanel('cases');
            else if (id === 'models') setPanel('models');
            else if (id === 'shocks') setPanel('shocks');
            else if (id === 'war') setPanel('warroom');
            else openArchive('sources');
          }}
          onLibrary={() => setPanel('scenarios')}
          onShare={onShare}
          sound={sound}
          onSound={() => {
            const next = !sound;
            setSound(next);
            if (next) playChime('open');
          }}
          shockCount={shocks.length}
          caseCount={CASE_STUDY_INDEX.length}
        />

        <p className="attribution">
          © OpenMapTiles · © OpenStreetMap contributors · Tiles: OpenFreeMap · Simulation figures are fictional.
        </p>

        <Suspense fallback={null}>
        {panel === 'scenarios' && (
          <ScenarioDrawer
            scenarios={allScenarios}
            activeId={scenarioId}
            onSelect={selectScenario}
            onClose={() => setPanel(null)}
          />
        )}

        {panel === 'branches' && (
          <BranchTreePanel
            scenario={scenario}
            root={branchRoot}
            activeKey={activeKey}
            compareKeys={compareKeys}
            comparison={comparison}
            onActivate={activateBranch}
            onToggleCompare={toggleCompare}
            onRecorded={() => activateBranch([])}
            onClose={() => setPanel(null)}
          />
        )}

        {panel === 'warroom' && (
          <WarRoomSheet
            open
            scenario={scenario}
            sim={sim}
            ghostSim={ghostSim}
            ghost={ghost}
            year={year}
            path={path}
            diplomacy={diplomacy}
            diploFixed={diploFixed}
            hydro={hydro}
            monsoon={monsoon}
            dams={dams}
            gauge={gauge}
            sparkAlt={sparkAlt}
            sparkHist={sparkHist}
            divergence={divergence}
            engines={engines}
            onGhost={() => setGhost((g) => !g)}
            onMonsoon={setMonsoon}
            onToggleDam={toggleDam}
            onGauge={setGauge}
            onFixed={setDiplo}
            onResetDiplo={() => setDiploFixed({})}
            onExportJson={exportJson}
            onExportMarkdown={exportMarkdown}
            onDispatch={() => {
              setPanel(null);
              openDispatch();
            }}
            onClose={() => setPanel(null)}
          />
        )}

        {panel === 'era' && (
          <EraSheet
            open
            scenario={scenario}
            year={year}
            playing={playing}
            speed={speed}
            choices={path}
            monsoon={monsoon}
            dams={dams}
            gauge={gauge}
            onEnterCampaign={(id) => selectScenario(id)}
            onYear={setYear}
            onTogglePlay={() => setPlaying((p) => !p)}
            onSpeed={setSpeed}
            onEvent={onEvent}
            onDecision={(id) => {
              const decision = scenario.decisions.find((d) => d.id === id);
              if (decision) openDecisionFor(decision);
            }}
            onBranches={() => setPanel('branches')}
            onStrategy={() => setPanel('strategy')}
            onDispatch={() => {
              setPanel(null);
              openDispatch();
            }}
            onClose={() => setPanel(null)}
          />
        )}

        {panel === 'cases' && (
          <CaseStudiesSheet
            open
            year={caseYear}
            theme={caseTheme}
            selectedId={selectedCaseId}
            boundaryStatus={boundaryStatus}
            dossier={caseDossier}
            dossierLoading={caseDossierLoading}
            online={import.meta.env.VITE_ORACLE_ENABLED === '1'}
            wasmTimeline={wasmTimeline}
            stressEvents={stressEvents}
            comparePair={casePair}
            edgeTypes={edgeTypes}
            locale={locale}
            severed={severedEdges}
            onSevered={setSeveredEdges}
            shockSeed={shockSeed}
            onShockSeed={setShockSeed}
            secondShockSeed={shockSeed2}
            onSecondShockSeed={setShockSeed2}
            onEdgeTypes={setEdgeTypes}
            onComparePair={setCasePair}
            onTrace={traceCausalChain}
            onYear={setCaseYear}
            onTheme={setCaseTheme}
            onSelect={(id) => {
              setSelectedCaseId(id);
              const summary = id ? CASE_STUDY_INDEX_BY_ID[id] : null;
              if (summary) setCaseYear(summary.anchor);
            }}
            onFetchDossier={() => {
              void fetchCaseDossier();
            }}
            onFly={flyToCase}
            onToggleBoundaries={() => setHistoricalBorders((value) => !value)}
            onClose={() => setPanel(null)}
          />
        )}

        {panel === 'shocks' && (
          <ShockSheet
            open
            scenario={policyScenario}
            year={year}
            path={path}
            monsoon={monsoon}
            dams={dams}
            gauge={gauge}
            active={shocks}
            onInject={(shock) =>
              setShocks((current) => (current.some((s) => s.id === shock.id) ? current : [...current, shock]))
            }
            onRemove={(id) => setShocks((current) => current.filter((s) => s.id !== id))}
            onClear={() => setShocks([])}
            onPickOnMap={() => {
              setPanel(null);
              setShockMode(true);
              setToast('Click a city or corridor on the map to inject a shock.');
            }}
            onClose={() => setPanel(null)}
          />
        )}

        {panel === 'strategy' && (
          <GrandStrategy
            scenario={scenario}
            state={strategy}
            recon={recon}
            fog={fogReadout}
            onRecon={runRecon}
            onOpenBuilder={() => setPanel('builder')}
            onAdvance={(policy: PolicyLever | null) =>
              setStrategy((current) => advanceDecade(current, policy, scenario))
            }
            onReset={() => setStrategy(initialStrategy(scenario))}
            onClose={() => setPanel(null)}
          />
        )}

        {panel === 'builder' && (
          <ScenarioBuilder
            scenario={scenario}
            pack={campaignPack}
            onPack={setCampaignPack}
            onClose={() => setPanel(null)}
          />
        )}

        {shockTarget && (
          <ShockPanel
            scenario={scenario}
            target={shockTarget}
            year={year}
            active={shocks}
            selectedType={shockType}
            simScenario={simScenario}
            sim={sim}
            ghostSim={ghostSim}
            path={path}
            monsoon={monsoon}
            dams={dams}
            gauge={gauge}
            onSelectType={setShockType}
            onInject={injectShock}
            onRemove={(id) => setShocks((current) => current.filter((s) => s.id !== id))}
            onClear={() => {
              setShocks([]);
              setShockType(null);
            }}
            onClose={() => setShockTarget(null)}
          />
        )}

        {panel === 'models' && (
          <ModelsSheet
            open
            onClose={() => setPanel(null)}
            year={year}
            scenario={simScenario}
            sim={sim}
            ghostSim={ghostSim}
            path={path}
            monsoon={monsoon}
            dams={dams}
            gauge={gauge}
          />
        )}

        {panel === 'archive' && (
          <ArchiveSheet
            open
            tab={archiveTab}
            onTab={setArchiveTab}
            onClose={() => setPanel(null)}
            scenario={scenario}
            year={year}
            branchKey={activeKey}
            notes={notes}
            metrics={sim.metrics}
            recorded={ghostSim?.metrics}
            diplomacy={diplomacy}
            onFuseIntel={fuseIntel}
            saved={customScenarios}
            onSaveScenario={saveCustomScenario}
            onDeleteScenario={deleteCustomScenario}
            onAddNote={(draft) =>
              addNote(createNote({ text: draft.text, hubId: draft.hubId, year, scenarioId, branchKey: activeKey }))
            }
            onDeleteNote={deleteNote}
          />
        )}

        {panel === 'export' && (
          <ExportDrawer
            open
            onClose={() => setPanel(null)}
            year={caseYear}
            scenarioTitle={scenario.title}
            branch={activeKey}
            locale={locale}
            polities={politiesAtSelected}
            severed={severedEdges}
            captureMap={() => mapHandle.current?.capture() ?? null}
          />
        )}

        {dossier && (
          <DossierDrawer
            hub={dossier}
            scenario={scenario}
            sim={sim}
            year={year}
            onClose={() => setDossier(null)}
            onFly={(hub) => setFlyTarget({ lon: hub.lon, lat: hub.lat, zoom: 6.8, key: Date.now() })}
          />
        )}

        {eventDossier && (
          <EventDossier
            event={eventDossier}
            scenario={scenario}
            onClose={() => setEventDossier(null)}
            onFly={(lon, lat) => setFlyTarget({ lon, lat, zoom: 6.4, key: Date.now() })}
          />
        )}

        {openDecision && (
          <DecisionPanel
            decision={openDecision}
            currentOptionId={currentOptionId}
            onChoose={chooseOption}
            onClose={() => {
              dismissed.current.add(openDecision.id);
              setOpenDecision(null);
            }}
          />
        )}

        {dispatchOpen && dispatch && (
          <DispatchModal
            article={dispatch}
            oracleBusy={oracleBusy}
            grounding={oracleGrounding}
            onOracle={consultOracle}
            onClose={() => setDispatchOpen(false)}
          />
        )}
        </Suspense>

        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}
      </main>
    </div>
  );
}
