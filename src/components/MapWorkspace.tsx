import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Map as MLMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Corridor, Decision, DecisionChoice, Gauge, Hub, Scenario, SimState } from '../data/types';
import { pointAlongLine } from '../lib/geo';
import { ARCHIVAL_STYLE } from '../map/style';
import type { EntropyCell } from '../sim/particleFilter';
import type { IsochroneBand } from '../sim/replay';
import { epidemicFront, isochronesNow } from '../sim/replay';
import type { Monsoon } from '../sim/econ';
import { type ConfidenceEllipse } from '../sim/reconKalman';
import type { SupplyFlow } from '../sim/supplyTransport';
import { supplyReport } from '../sim/supplyTransport';
import { eraCampaignForScenario, eraSupplyOptions } from '../sim/eraCampaigns';
import { translate, type Locale } from '../i18n';
import type { BoundaryCollection } from '../lib/historicalBoundaries';
import type { HistoricalPlace } from '../lib/historicalPlaces';
import {
  BORDER_PRECISION_LABEL,
  comparePolityEras,
  inspectPolity,
  loadPolityManifest,
  type PolityEraDiff,
  type PolityInspection,
} from '../map/polityLayer';
import { loadEraBoundaries } from '../lib/eraBoundaries';
import { bboxForHubs, voronoiGeoJSON, weightedVoronoi } from '../sim/voronoi';
import {
  entropyHeatmapFeatures,
  epidemicFrontFeatures,
  eraSourceKey,
  isochroneFeatures,
  reconEllipseFeature,
  supplyFlowFeatures,
} from '../map/overlayData';

export type SandboxMode = 'idle' | 'add-hub' | 'draw-corridor';

export interface MapHandle {
  capture: () => string | null;
  camera: () => { lon: number; lat: number; zoom: number } | null;
  jumpTo: (camera: { lon: number; lat: number; zoom: number }) => void;
}

export interface MapOverlays {
  particles: boolean;
  epidemic: boolean;
  isochrones: boolean;
  supply?: boolean;
  recon?: boolean;
  fog?: boolean;
}

export interface CaseStudyPin {
  id: string;
  title: string;
  year: number;
  lon: number;
  lat: number;
  theme: string;
}

interface MapWorkspaceProps {
  scenario: Scenario;
  sim: SimState;
  ghostSim: SimState | null;
  ghost: boolean;
  year: number;
  pathChoices: DecisionChoice[];
  playing?: boolean;
  speed?: number;
  overlays?: MapOverlays;
  monsoon?: Monsoon;
  dams?: string[];
  gauge?: Gauge | 'auto';
  /** Shock-adjusted scenario for model overlays; defaults to `scenario`. */
  modelScenario?: Scenario;
  /** UI locale for the Phase 5 inspector labels. */
  locale?: Locale;
  /** Kalman reconnaissance confidence ellipse in lon/lat. */
  reconEllipse?: ConfidenceEllipse | null;
  /** Shannon entropy cells from the SIR particle filter. */
  fogCells?: EntropyCell[];
  /** Supply depots from the campaign sandbox, drawn as map markers. */
  depots?: { hubId: string; rations: number }[];
  shockMode?: boolean;
  sandboxMode?: SandboxMode;
  /** Thirty global case studies, rendered as a clustered GeoJSON source. */
  caseStudies?: CaseStudyPin[];
  /** Dated OpenHistoricalMap outlines; an empty collection draws nothing. */
  historicalBoundaries?: BoundaryCollection | null;
  /** Settlement names active at the boundary year. */
  historicalPlaces?: HistoricalPlace[];
  /** Great-circle influence arcs for the selected case's Meanwhile links. */
  historicalArcs?: { id: string; kind: string; coordinates: [number, number][] }[];
  /** Multi-hop causal chain arcs traced from the comparison matrix. */
  causalTrace?: { id: string; type: string; coordinates: [number, number][] }[];
  /** Hide the base style's modern political boundaries while the historical overlay is active. */
  hideModernBoundaries?: boolean;
  /**
   * Freeze the WebGL canvas to a static snapshot while a full sheet is open.
   * The live map remains mounted underneath, but compositing a 1440x900 WebGL
   * surface behind a sheet is the dominant cost in software rendering.
   */
  paused?: boolean;
  flyTarget?: { lon: number; lat: number; zoom?: number; key: number } | null;
  initialCamera?: { lon: number; lat: number; zoom: number } | null;
  onHubClick: (hub: Hub) => void;
  onDecisionClick: (decision: Decision) => void;
  onMapClick?: (lon: number, lat: number) => void;
  onCameraChange?: (camera: { lon: number; lat: number; zoom: number }) => void;
  onCorridorClick?: (corridor: Corridor) => void;
  onShockHub?: (hub: Hub) => void;
  onCaseStudyClick?: (id: string) => void;
  onMapReady?: (handle: MapHandle) => void;
}

interface MapRefs {
  map: MLMap | null;
  markers: Marker[];
  placeMarkers: Marker[];
  loaded: boolean;
}

const EMPTY_FC = { type: 'FeatureCollection' as const, features: [] };

function decisionLocation(scenario: Scenario, decision: Decision, index: number): [number, number] {
  const near = scenario.events.find((e) => e.hubId && Math.abs(e.year - decision.year) <= 8);
  const hub = near?.hubId
    ? scenario.hubs.find((h) => h.id === near.hubId)
    : scenario.hubs[index % Math.max(1, scenario.hubs.length)];
  if (!hub) return scenario.center;
  return [hub.lon + 0.3, hub.lat + 0.3];
}

export function MapWorkspace(props: MapWorkspaceProps) {
  const { scenario, sim, ghostSim, ghost, year, pathChoices } = props;
  const locale = props.locale ?? 'en';
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const overlays: MapOverlays = props.overlays ?? { particles: true, epidemic: false, isochrones: false };
  const containerRef = useRef<HTMLDivElement | null>(null);
  const refs = useRef<MapRefs>({ map: null, markers: [], placeMarkers: [], loaded: false });
  // Era-gated boundary source updates: one entry per era transition, coalesced
  // into a single animation frame with an epoch cancellation token.
  const boundaryGate = useRef<{ key: string; frame: number; epoch: number }>({
    key: 'init',
    frame: 0,
    epoch: 0,
  });
  const [mapReady, setMapReady] = useState(false);
  const [frozenMap, setFrozenMap] = useState<string | null>(null);
  const [polityCard, setPolityCard] = useState<
    (PolityInspection & { lon: number; lat: number; eraDiff?: PolityEraDiff | null }) | null
  >(null);
  const callbacks = useRef({
    onHubClick: props.onHubClick,
    onDecisionClick: props.onDecisionClick,
    onMapClick: props.onMapClick,
    onCameraChange: props.onCameraChange,
    onCorridorClick: props.onCorridorClick,
    onShockHub: props.onShockHub,
    onCaseStudyClick: props.onCaseStudyClick,
    onMapReady: props.onMapReady,
    sandboxMode: props.sandboxMode,
    shockMode: props.shockMode,
    scenario,
    historicalBoundaries: props.historicalBoundaries ?? null,
    historicalPlaces: props.historicalPlaces ?? [],
  });
  callbacks.current.onHubClick = props.onHubClick;
  callbacks.current.onDecisionClick = props.onDecisionClick;
  callbacks.current.onMapClick = props.onMapClick;
  callbacks.current.onCameraChange = props.onCameraChange;
  callbacks.current.onCorridorClick = props.onCorridorClick;
  callbacks.current.onShockHub = props.onShockHub;
  callbacks.current.onCaseStudyClick = props.onCaseStudyClick;
  callbacks.current.onMapReady = props.onMapReady;
  callbacks.current.sandboxMode = props.sandboxMode;
  callbacks.current.shockMode = props.shockMode;
  callbacks.current.scenario = scenario;
  callbacks.current.historicalBoundaries = props.historicalBoundaries ?? null;
  callbacks.current.historicalPlaces = props.historicalPlaces ?? [];
  const initialCamera = useRef(props.initialCamera);
  const lastScenario = useRef(scenario.id);
  // Supply routing is a map-overlay concern; computing it here keeps the
  // transport engine and era options out of the initial shell.
  const supplyFlows: SupplyFlow[] = useMemo(() => {
    const era = eraCampaignForScenario(scenario.id);
    return supplyReport(scenario, era ? eraSupplyOptions(era) : {}).flows;
  }, [scenario]);
  // Epidemic and isochrone overlays are model-driven; compute them here so the
  // replay/model chain stays out of the initial shell.
  const modelScenario = props.modelScenario ?? scenario;
  const monsoon = props.monsoon ?? 'normal';
  const dams = props.dams ?? [];
  const gauge = props.gauge ?? 'auto';
  const epidemic = useMemo(
    () => (overlays.epidemic ? epidemicFront(modelScenario, sim) : []),
    [overlays.epidemic, modelScenario, sim],
  );
  const isochrones: IsochroneBand[] | null = useMemo(
    () =>
      overlays.isochrones
        ? isochronesNow(
            {
              scenario: modelScenario,
              year,
              sim,
              ghost: ghostSim ?? sim,
              path: pathChoices,
              monsoon,
              dams,
              gauge,
            },
            80,
          )
        : null,
    [overlays.isochrones, modelScenario, year, sim, ghostSim, pathChoices, monsoon, dams, gauge],
  );

  useEffect(() => {
    if (!containerRef.current) return;
    const camera = initialCamera.current;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: ARCHIVAL_STYLE,
      center: camera ? [camera.lon, camera.lat] : scenario.center,
      zoom: camera ? camera.zoom : scenario.zoom,
      attributionControl: false,
      dragRotate: false,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });
    refs.current.map = map;
    const applyZoom = () => {
      containerRef.current?.classList.toggle('zoom-far', map.getZoom() < 5.4);
    };
    map.on('zoom', applyZoom);
    applyZoom();
    map.on('load', () => {
      refs.current.loaded = true;
      setSources(map);
      const polityPopup = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        className: 'polity-popup',
        maxWidth: '300px',
      });
      map.on('mousemove', 'historical-boundaries-fill', (event) => {
        const feature = event.features?.[0];
        if (!feature) return;
        const polity = feature.properties?.polity;
        const suzerain = feature.properties?.suzerain;
        const rawSphere = feature.properties?.partOf;
        const sphere = rawSphere && rawSphere !== polity && rawSphere !== suzerain ? rawSphere : null;
        const label = feature.properties?.name;
        if (!label && !polity) return;
        polityPopup
          .setLngLat(event.lngLat)
          .setHTML(
            [
              `<b>${escapeHtml(label ?? polity)}</b>`,
              suzerain ? `<span>Suzerain · ${escapeHtml(suzerain)}</span>` : '',
              sphere ? `<span>Cultural sphere · ${escapeHtml(sphere)}</span>` : '',
            ].join(''),
          )
          .addTo(map);
      });
      map.on('mouseleave', 'historical-boundaries-fill', () => polityPopup.remove());
      // Overlay effects bail out until the style is ready; this state change
      // re-runs them once the sources and layers exist.
      setMapReady(true);
    });
    map.on('click', (e: maplibregl.MapMouseEvent) => {
      if (callbacks.current.sandboxMode && callbacks.current.sandboxMode !== 'idle') {
        callbacks.current.onMapClick?.(e.lngLat.lng, e.lngLat.lat);
        return;
      }
      const collection = callbacks.current.historicalBoundaries;
      if (!collection || !collection.features.length) return;
      const { lng, lat } = e.lngLat;
      void loadPolityManifest().then((manifest) => {
        if (!manifest) return;
        setPolityCard({
          ...inspectPolity({ collection, manifest, places: callbacks.current.historicalPlaces, lon: lng, lat }),
          lon: lng,
          lat,
          eraDiff: null,
        });
        const eraYear = collection.features
          .map((feature) => feature.properties.eraYear)
          .find((value): value is number => typeof value === 'number' && Number.isFinite(value));
        if (eraYear === undefined) return;
        // Compare against the previous compiled era on demand; the parsed
        // snapshot is LRU-cached, so scrubbing back costs no second fetch.
        void loadEraBoundaries({ year: eraYear - 100 }).then((previous) => {
          if (!previous || previous.era.year === eraYear) return;
          const eraDiff = comparePolityEras(previous.collection, collection);
          setPolityCard((current) =>
            current && current.lon === lng && current.lat === lat ? { ...current, eraDiff } : current,
          );
        });
      });
    });
    map.on('click', 'corridors-hit', (e: maplibregl.MapMouseEvent & { features?: maplibregl.MapGeoJSONFeature[] }) => {
      if (!callbacks.current.shockMode) return;
      const corridorId = e.features?.[0]?.properties?.corridorId;
      const corridor = callbacks.current.scenario.corridors.find((c) => c.id === corridorId);
      if (corridor) callbacks.current.onCorridorClick?.(corridor);
    });
    map.on('mouseenter', 'corridors-hit', () => {
      if (callbacks.current.shockMode) map.getCanvas().style.cursor = 'crosshair';
    });
    map.on('mouseleave', 'corridors-hit', () => {
      map.getCanvas().style.cursor = '';
    });
    map.on('click', 'case-clusters', (e: maplibregl.MapMouseEvent & { features?: maplibregl.MapGeoJSONFeature[] }) => {
      const feature = e.features?.[0];
      if (!feature) return;
      const clusterId = feature.properties?.cluster_id;
      if (clusterId === undefined) return;
      const source = map.getSource('case-studies') as maplibregl.GeoJSONSource | undefined;
      const coordinates = feature.geometry.type === 'Point' ? feature.geometry.coordinates : undefined;
      if (!source || !coordinates) return;
      void source.getClusterExpansionZoom(clusterId).then((zoom) => {
        map.easeTo({ center: [coordinates[0], coordinates[1]], zoom, duration: 700 });
      });
    });
    map.on('click', 'case-points', (e: maplibregl.MapMouseEvent & { features?: maplibregl.MapGeoJSONFeature[] }) => {
      const id = e.features?.[0]?.properties?.id;
      if (typeof id === 'string') callbacks.current.onCaseStudyClick?.(id);
    });
    for (const layer of ['case-clusters', 'case-points']) {
      map.on('mouseenter', layer, () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', layer, () => {
        map.getCanvas().style.cursor = '';
      });
    }
    map.on('moveend', () => {
      const center = map.getCenter();
      callbacks.current.onCameraChange?.({ lon: center.lng, lat: center.lat, zoom: map.getZoom() });
    });
    callbacks.current.onMapReady?.({
      capture: () => {
        try {
          return map.getCanvas().toDataURL('image/png');
        } catch {
          return null;
        }
      },
      camera: () => {
        const center = map.getCenter();
        return { lon: center.lng, lat: center.lat, zoom: map.getZoom() };
      },
      jumpTo: (camera) => {
        map.jumpTo({ center: [camera.lon, camera.lat], zoom: camera.zoom });
      },
    });
    const resize = () => map.resize();
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      refs.current.markers.forEach((m) => m.remove());
      refs.current.markers = [];
      refs.current.placeMarkers.forEach((m) => m.remove());
      refs.current.placeMarkers = [];
      refs.current.loaded = false;
      refs.current.map = null;
      map.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = refs.current.map;
    if (!map || lastScenario.current === scenario.id) return;
    lastScenario.current = scenario.id;
    map.flyTo({ center: scenario.center, zoom: scenario.zoom, duration: 1400, essential: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenario.id]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map || !props.flyTarget) return;
    map.flyTo({
      center: [props.flyTarget.lon, props.flyTarget.lat],
      zoom: props.flyTarget.zoom ?? 6,
      duration: 1500,
      essential: true,
    });
  }, [props.flyTarget]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map) return;
    const canvas = map.getCanvas();
    if (canvas) {
      canvas.style.cursor =
        (props.sandboxMode && props.sandboxMode !== 'idle') || props.shockMode ? 'crosshair' : '';
    }
  }, [props.sandboxMode, props.shockMode]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map || !refs.current.loaded) return;
    const hubFeatures = scenario.hubs.map((h) => {
      const state = sim.hubs[h.id];
      return {
        type: 'Feature' as const,
        properties: {
          id: h.id,
          name: h.name,
          kind: h.kind ?? 'city',
          prosperity: state?.prosperity ?? h.baseWealth,
          population: state?.population ?? h.basePop,
        },
        geometry: { type: 'Point' as const, coordinates: [h.lon, h.lat] },
      };
    });
    setSourceData(map, 'hubs', { type: 'FeatureCollection', features: hubFeatures });

    const routeFeatures = sim.routes.map((r) => ({
      type: 'Feature' as const,
      properties: { id: r.id, mode: r.mode, volume: r.volume, commodity: r.commodity },
      geometry: { type: 'LineString' as const, coordinates: r.coordinates },
    }));
    setSourceData(map, 'alt-routes', { type: 'FeatureCollection', features: routeFeatures });
    setSourceData(map, 'flow-lines', { type: 'FeatureCollection', features: routeFeatures });

    const ghostFeatures = (ghostSim?.routes ?? []).map((r) => ({
      type: 'Feature' as const,
      properties: { id: r.id, volume: r.volume },
      geometry: { type: 'LineString' as const, coordinates: r.coordinates },
    }));
    setSourceData(map, 'ghost-routes', { type: 'FeatureCollection', features: ghostFeatures });

    const basinFeatures = scenario.basins.map((b) => ({
      type: 'Feature' as const,
      properties: { id: b.id, name: b.name, color: b.color, supply: b.supply },
      geometry: { type: 'LineString' as const, coordinates: b.path },
    }));
    setSourceData(map, 'basins', { type: 'FeatureCollection', features: basinFeatures });

    const hubById = new Map(scenario.hubs.map((h) => [h.id, h]));
    const corridorFeatures = scenario.corridors.flatMap((c) => {
      const a = hubById.get(c.from);
      const b = hubById.get(c.to);
      if (!a || !b) return [];
      return [
        {
          type: 'Feature' as const,
          properties: { corridorId: c.id, mode: c.mode },
          geometry: { type: 'LineString' as const, coordinates: [[a.lon, a.lat], [b.lon, b.lat]] },
        },
      ];
    });
    setSourceData(map, 'corridors-hit', { type: 'FeatureCollection', features: corridorFeatures });

    if (map.getLayer('ghost-routes-line')) {
      map.setPaintProperty('ghost-routes-line', 'line-opacity', ghost ? 0.55 : 0);
    }
  }, [scenario, sim, ghostSim, ghost]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map || !refs.current.loaded) return;
    const sites = scenario.hubs.map((h) => ({
      id: h.id,
      lon: h.lon,
      lat: h.lat,
      weight: 0.5 + (sim.hubs[h.id]?.prosperity ?? h.baseWealth) / 50,
    }));
    const cells = weightedVoronoi(sites, bboxForHubs(scenario.hubs), 72);
    setSourceData(map, 'influence', voronoiGeoJSON(cells));
  }, [scenario, sim]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map || !refs.current.loaded) return;
    const features = overlays.epidemic ? epidemicFrontFeatures(scenario.hubs, epidemic) : { type: 'FeatureCollection' as const, features: [] };
    setSourceData(map, 'epidemic-front', features);
  }, [scenario, epidemic, overlays.epidemic, mapReady]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map || !refs.current.loaded) return;
    const features = overlays.isochrones
      ? isochroneFeatures(isochrones ?? [])
      : { type: 'FeatureCollection' as const, features: [] };
    setSourceData(map, 'isochrones', features);
  }, [isochrones, overlays.isochrones, mapReady]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map || !refs.current.loaded) return;
    const features =
      overlays.supply === false
        ? { type: 'FeatureCollection' as const, features: [] }
        : supplyFlowFeatures(scenario.hubs, supplyFlows);
    setSourceData(map, 'supply-flows', features);
  }, [scenario, supplyFlows, overlays.supply, mapReady]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map || !refs.current.loaded) return;
    const feature = overlays.recon === false ? null : reconEllipseFeature(props.reconEllipse);
    setSourceData(map, 'recon-ellipse', {
      type: 'FeatureCollection',
      features: feature ? [feature] : [],
    });
  }, [props.reconEllipse, overlays.recon, mapReady]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map || !refs.current.loaded) return;
    const features =
      overlays.fog === false
        ? { type: 'FeatureCollection' as const, features: [] }
        : entropyHeatmapFeatures(props.fogCells ?? []);
    setSourceData(map, 'fog-heatmap', features);
  }, [props.fogCells, overlays.fog, mapReady]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map || !refs.current.loaded) return;
    const canvas = map.getCanvas();
    if (props.paused) {
      try {
        // A half-resolution JPEG is enough for a contextual backdrop and is
        // much cheaper to composite than the full-resolution WebGL surface.
        const snapshot = document.createElement('canvas');
        snapshot.width = Math.min(960, canvas.width);
        snapshot.height = Math.max(1, Math.round((snapshot.width / Math.max(1, canvas.width)) * canvas.height));
        snapshot.getContext('2d')?.drawImage(canvas, 0, 0, snapshot.width, snapshot.height);
        setFrozenMap(snapshot.toDataURL('image/jpeg', 0.72));
      } catch {
        setFrozenMap(null);
      }
      canvas.style.visibility = 'hidden';
    } else {
      canvas.style.visibility = '';
      setFrozenMap(null);
      map.triggerRepaint();
    }
  }, [props.paused, mapReady]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map || !refs.current.loaded) return;
    const features = (props.caseStudies ?? []).map((pin) => ({
      type: 'Feature' as const,
      properties: { id: pin.id, title: pin.title, year: pin.year, theme: pin.theme },
      geometry: { type: 'Point' as const, coordinates: [pin.lon, pin.lat] },
    }));
    setSourceData(map, 'case-studies', { type: 'FeatureCollection', features });
  }, [props.caseStudies, mapReady]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map || !refs.current.loaded) return;
    const data = props.historicalBoundaries ?? null;
    const key = eraSourceKey(data);
    const gate = boundaryGate.current;
    // Same era: never re-send the polygons to MapLibre's worker.
    if (gate.key === key) return;
    gate.key = key;
    gate.epoch += 1;
    const epoch = gate.epoch;
    if (gate.frame) cancelAnimationFrame(gate.frame);
    // Coalesce rapid era transitions into one source update per frame.
    gate.frame = requestAnimationFrame(() => {
      if (boundaryGate.current.epoch !== epoch) return;
      setSourceData(map, 'historical-boundaries', data ?? EMPTY_FC);
      gate.frame = 0;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.historicalBoundaries, mapReady]);

  useEffect(() => {
    if (!props.historicalBoundaries) setPolityCard(null);
  }, [props.historicalBoundaries]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map || !refs.current.loaded) return;
    if (map.getLayer('boundaries')) {
      map.setPaintProperty('boundaries', 'line-opacity', props.hideModernBoundaries ? 0 : 0.7);
    }
  }, [props.hideModernBoundaries, mapReady]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map || !refs.current.loaded) return;
    const features = (props.historicalArcs ?? []).map((arc) => ({
      type: 'Feature' as const,
      properties: { id: arc.id, kind: arc.kind },
      geometry: { type: 'LineString' as const, coordinates: arc.coordinates },
    }));
    setSourceData(map, 'case-arcs', { type: 'FeatureCollection', features });
  }, [props.historicalArcs, mapReady]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map || !refs.current.loaded) return;
    const features = (props.causalTrace ?? []).map((arc) => ({
      type: 'Feature' as const,
      properties: { id: arc.id, type: arc.type },
      geometry: { type: 'LineString' as const, coordinates: arc.coordinates },
    }));
    setSourceData(map, 'causal-trace', { type: 'FeatureCollection', features });
  }, [props.causalTrace, mapReady]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map || !refs.current.loaded) return;
    const arcs = props.causalTrace ?? [];
    if (!arcs.length) {
      setSourceData(map, 'causal-trace-ticks', EMPTY_FC);
      return;
    }
    let raf = 0;
    let phase = 0;
    let last = performance.now();
    let lastPush = 0;
    const tick = (now: number) => {
      const dt = Math.min(250, now - last) / 1000;
      last = now;
      phase = (phase + dt * 0.22) % 1;
      if (now - lastPush > 90) {
        lastPush = now;
        const features = arcs.flatMap((arc, index) => {
          const point = pointAlongLine(arc.coordinates, (phase + index * 0.13) % 1);
          return point
            ? [
                {
                  type: 'Feature' as const,
                  properties: { type: arc.type },
                  geometry: { type: 'Point' as const, coordinates: point },
                },
              ]
            : [];
        });
        setSourceData(map, 'causal-trace-ticks', { type: 'FeatureCollection', features });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      setSourceData(map, 'causal-trace-ticks', EMPTY_FC);
    };
  }, [props.causalTrace, mapReady]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map) return;
    refs.current.placeMarkers.forEach((marker) => marker.remove());
    refs.current.placeMarkers = [];
    for (const place of (props.historicalPlaces ?? []).slice(0, 80)) {
      const element = document.createElement('span');
      element.className = `historic-place-marker ${place.source === 'chronicle-gazetteer' ? 'gazetteer' : ''}`;
      element.title = `${place.name}${place.formerNames?.length ? ` (formerly ${place.formerNames.join(', ')})` : ''}${
        place.modern ? ` · ${place.modern}` : ''
      }${place.note ? `\n${place.note}` : ''}`;
      const dot = document.createElement('i');
      const label = document.createElement('b');
      label.textContent = place.name;
      element.append(dot, label);
      refs.current.placeMarkers.push(
        new maplibregl.Marker({ element, anchor: 'left' }).setLngLat([place.lon, place.lat]).addTo(map),
      );
    }
  }, [props.historicalPlaces, mapReady]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map || !refs.current.loaded) return;
    const wants = Boolean(props.playing) && overlays.particles;
    if (!wants) {
      setSourceData(map, 'flow-particles', EMPTY_FC);
      return;
    }
    let raf = 0;
    let phase = 0;
    let last = performance.now();
    let lastPush = 0;
    const speed = Math.max(0.5, props.speed ?? 1);
    const routes = sim.routes;
    const tick = (now: number) => {
      const dt = Math.min(250, now - last) / 1000;
      last = now;
      phase = (phase + dt * 0.07 * speed) % 1;
      if (now - lastPush > 90) {
        lastPush = now;
        const features = routes.flatMap((route, routeIndex) => {
          const points = [0, 1].flatMap((offset) => {
            const fraction = (phase + offset * 0.5 + routeIndex * 0.117) % 1;
            const point = pointAlongLine(route.coordinates, fraction);
            return point
              ? [
                  {
                    type: 'Feature' as const,
                    properties: { mode: route.mode, volume: route.volume },
                    geometry: { type: 'Point' as const, coordinates: point },
                  },
                ]
              : [];
          });
          return points;
        });
        setSourceData(map, 'flow-particles', { type: 'FeatureCollection', features });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      setSourceData(map, 'flow-particles', EMPTY_FC);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.playing, props.speed, overlays.particles, sim.routes]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map) return;
    refs.current.markers.forEach((m) => m.remove());
    refs.current.markers = [];
    for (const hub of scenario.hubs) {
      const el = document.createElement('button');
      el.type = 'button';
      const minor = hub.kind !== 'capital' && hub.kind !== 'port' && hub.baseWealth < 64;
      el.className = `hub-marker hub-${hub.kind ?? 'city'}${minor ? ' minor' : ''}`;
      el.title = props.shockMode ? `${hub.name} · inject a shock` : `${hub.name} · click for dossier`;
      const dot = document.createElement('span');
      dot.className = 'hub-dot';
      const label = document.createElement('span');
      label.className = 'hub-name';
      label.textContent = hub.name;
      el.append(dot, label);
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (callbacks.current.shockMode) callbacks.current.onShockHub?.(hub);
        else callbacks.current.onHubClick(hub);
      });
      const marker = new maplibregl.Marker({ element: el, anchor: 'left' })
        .setLngLat([hub.lon, hub.lat])
        .addTo(map);
      refs.current.markers.push(marker);
    }
    scenario.decisions.forEach((decision, index) => {
      const [lon, lat] = decisionLocation(scenario, decision, index);
      const chosen = pathChoices.some((c) => c.decisionId === decision.id);
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `decision-pin ${chosen ? 'chosen' : ''} ${decision.year > year ? 'future' : 'past'}`;
      el.title = `${decision.year} · ${decision.title}`;
      el.textContent = chosen ? '◆' : String(decision.year).slice(-2);
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        callbacks.current.onDecisionClick(decision);
      });
      const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([lon, lat])
        .addTo(map);
      refs.current.markers.push(marker);
    });
    for (const depot of props.depots ?? []) {
      const hub = scenario.hubs.find((item) => item.id === depot.hubId);
      if (!hub) continue;
      const el = document.createElement('span');
      el.className = 'depot-marker';
      el.title = `${hub.name} depot · ${depot.rations} rations`;
      el.textContent = '◆';
      const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([hub.lon, hub.lat])
        .addTo(map);
      refs.current.markers.push(marker);
    }
  }, [scenario, year, pathChoices, props.shockMode, props.depots]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map || props.paused) return;
    const patterns: number[][] = [
      [2, 2],
      [1.5, 2.5],
      [1, 3],
      [1.5, 2.5],
    ];
    let i = 0;
    const timer = window.setInterval(() => {
      if (map.getLayer('flow-lines')) {
        map.setPaintProperty('flow-lines', 'line-dasharray', patterns[i % patterns.length]);
      }
      i++;
    }, 220);
    return () => window.clearInterval(timer);
  }, [props.paused]);

  return (
    <div className="map-canvas-wrap">
      <div className="map-canvas" ref={containerRef} aria-label="Interactive cartographic workspace" />
      {polityCard && (
        <aside className="polity-card" aria-label={t('polity.inspector')}>
          <header className="polity-card-head">
            <div>
              <p className="kicker">
                {polityCard.year ?? t('polity.contemporaneous')} ·{' '}
                {polityCard.place?.name ?? t('polity.coordinate')}
              </p>
              <h3>{polityCard.polities[0] ?? t('polity.noMatch')}</h3>
            </div>
            <button
              type="button"
              className="icon-button"
              aria-label={t('polity.close')}
              onClick={() => setPolityCard(null)}
            >
              ✕
            </button>
          </header>
          {polityCard.polities.length > 1 && (
            <p className="muted small">
              {t('polity.overlapping')}: {polityCard.polities.join(' · ')}
            </p>
          )}
          {polityCard.lineage.length > 0 && (
            <ul className="polity-lineage">
              {polityCard.lineage.map((step) => (
                <li key={`${step.relation}:${step.name}`}>
                  <span className={`polity-relation ${step.relation}`}>
                    {step.relation === 'self'
                      ? t('polity.relation.self')
                      : step.relation === 'suzerain'
                        ? t('polity.relation.suzerain')
                        : t('polity.relation.partOf')}
                  </span>
                  <strong>{step.name}</strong>
                  <span className="num">
                    {step.firstYear}–{step.lastYear}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {polityCard.succession.length > 0 && (
            <div className="polity-succession-block">
              <p className="polity-section-label">{t('polity.succession')}</p>
              <ol className="polity-succession">
                {polityCard.succession.map((step) => (
                  <li key={`${step.relation}:${step.name}`} className={step.relation === 'current' ? 'current' : ''}>
                    <span className="polity-relation">
                      {step.relation === 'predecessor'
                        ? t('polity.predecessor')
                        : step.relation === 'successor'
                          ? t('polity.successor')
                          : t('polity.current')}
                    </span>
                    <strong>{step.name}</strong>
                    <span className="num">
                      {step.firstYear}–{step.lastYear}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {polityCard.eraDiff &&
            (polityCard.eraDiff.emerged.length > 0 ||
              polityCard.eraDiff.dissolved.length > 0 ||
              polityCard.eraDiff.frontier.length > 0) && (
              <div className="polity-era-diff">
                <p className="polity-section-label">
                  {t('polity.borderChanges')} · {polityCard.eraDiff.yearA} → {polityCard.eraDiff.yearB}
                </p>
                <p className="muted small">
                  {t('polity.emerged')}: {polityCard.eraDiff.emerged.slice(0, 4).join(' · ') || '—'}
                  {' · '}
                  {t('polity.dissolved')}: {polityCard.eraDiff.dissolved.slice(0, 4).join(' · ') || '—'}
                </p>
                {polityCard.eraDiff.frontier.length > 0 && (
                  <p className="muted small">
                    {t('polity.frontier')}:{' '}
                    {polityCard.eraDiff.frontier
                      .slice(0, 3)
                      .map((change) => `${change.before} → ${change.after}`)
                      .join(' · ')}
                  </p>
                )}
              </div>
            )}
          <footer className="polity-card-foot">
            {polityCard.precision && (
              <span>
                {t('polity.precision')} · {BORDER_PRECISION_LABEL[polityCard.precision]}
              </span>
            )}
            {polityCard.place?.modern && <span>{polityCard.place.modern}</span>}
            <span className="num">
              {polityCard.lon.toFixed(2)}°, {polityCard.lat.toFixed(2)}°
            </span>
          </footer>
        </aside>
      )}
      {frozenMap && (
        <img className="map-freeze" src={frozenMap} alt="" aria-hidden="true" draggable={false} />
      )}
    </div>
  );
}

function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function setSourceData(map: MLMap, id: string, data: unknown): void {
  try {
    const src = map.getSource(id) as { setData?: (d: unknown) => void } | undefined;
    src?.setData?.(data);
  } catch {
    // A source can disappear during teardown; the map is decorative at that point.
  }
}

function setSources(map: MLMap): void {
  const addSource = (id: string, data: unknown) => {
    if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: data as never });
  };
  addSource('influence', EMPTY_FC);
  addSource('isochrones', EMPTY_FC);
  addSource('basins', EMPTY_FC);
  addSource('ghost-routes', EMPTY_FC);
  addSource('alt-routes', EMPTY_FC);
  addSource('flow-lines', EMPTY_FC);
  addSource('corridors-hit', EMPTY_FC);
  addSource('flow-particles', EMPTY_FC);
  addSource('hubs', EMPTY_FC);
  addSource('epidemic-front', EMPTY_FC);
  addSource('supply-flows', EMPTY_FC);
  addSource('recon-ellipse', EMPTY_FC);
  addSource('fog-heatmap', EMPTY_FC);
  addSource('historical-boundaries', EMPTY_FC);
  addSource('case-arcs', EMPTY_FC);
  addSource('causal-trace', EMPTY_FC);
  addSource('causal-trace-ticks', EMPTY_FC);
  if (!map.getSource('case-studies')) {
    map.addSource('case-studies', {
      type: 'geojson',
      data: EMPTY_FC as never,
      cluster: true,
      clusterMaxZoom: 5,
      clusterRadius: 48,
    });
  }

  const addLayer = (layer: Parameters<MLMap['addLayer']>[0]) => {
    if (!map.getLayer(layer.id)) map.addLayer(layer);
  };

  addLayer({
    id: 'influence-fill',
    type: 'fill',
    source: 'influence',
    paint: { 'fill-color': '#B45309', 'fill-opacity': 0.06 },
  });
  addLayer({
    id: 'fog-heatmap-fill',
    type: 'fill',
    source: 'fog-heatmap',
    paint: {
      'fill-color': [
        'interpolate',
        ['linear'],
        ['get', 'probability'],
        0,
        '#E8DCC8',
        0.05,
        '#B45309',
        0.25,
        '#6B1D2F',
        0.6,
        '#3B0A18',
      ],
      'fill-opacity': [
        'interpolate',
        ['linear'],
        ['get', 'entropy'],
        0,
        0.05,
        0.15,
        0.22,
        0.4,
        0.4,
      ],
      'fill-outline-color': 'rgba(107, 29, 47, 0.16)',
    },
  });
  addLayer({
    id: 'isochrones-fill',
    type: 'fill',
    source: 'isochrones',
    paint: {
      'fill-color': [
        'match',
        ['get', 'band'],
        0, '#2F5D6B',
        1, '#4C7070',
        2, '#B45309',
        3, '#9A3412',
        '#6B1D2F',
      ],
      'fill-opacity': 0.14,
    },
  });
  addLayer({
    id: 'basins-line',
    type: 'line',
    source: 'basins',
    paint: {
      'line-color': ['coalesce', ['get', 'color'], '#3F6C7A'],
      'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1, 7, 2.6],
      'line-opacity': 0.75,
    },
  });
  addLayer({
    id: 'ghost-routes-line',
    type: 'line',
    source: 'ghost-routes',
    paint: {
      'line-color': '#7C5E3B',
      'line-width': 1.1,
      'line-dasharray': [1, 2.2],
      'line-opacity': 0.55,
    },
  });
  addLayer({
    id: 'alt-routes-line',
    type: 'line',
    source: 'alt-routes',
    paint: {
      'line-color': [
        'match',
        ['get', 'mode'],
        'rail', '#6B1D2F',
        'river', '#2F5D6B',
        'sea', '#356F66',
        'canal', '#4A5D23',
        '#B45309',
      ],
      'line-width': ['interpolate', ['linear'], ['get', 'volume'], 0, 0.5, 12, 3],
      'line-opacity': 0.65,
    },
  });
  addLayer({
    id: 'flow-lines',
    type: 'line',
    source: 'flow-lines',
    paint: {
      'line-color': '#B45309',
      'line-width': 1.2,
      'line-dasharray': [2, 2],
      'line-opacity': 0.9,
    },
  });
  addLayer({
    id: 'corridors-hit',
    type: 'line',
    source: 'corridors-hit',
    paint: {
      'line-color': '#6B1D2F',
      'line-width': 12,
      'line-opacity': 0.01,
    },
  });
  addLayer({
    id: 'flow-particles',
    type: 'circle',
    source: 'flow-particles',
    paint: {
      'circle-color': [
        'match',
        ['get', 'mode'],
        'rail', '#6B1D2F',
        'river', '#2F5D6B',
        'sea', '#356F66',
        '#B45309',
      ],
      'circle-radius': 2.4,
      'circle-opacity': 0.9,
      'circle-blur': 0.35,
    },
  });
  addLayer({
    id: 'hub-glow',
    type: 'circle',
    source: 'hubs',
    paint: {
      'circle-color': '#6B1D2F',
      'circle-opacity': 0.16,
      'circle-blur': 1,
      'circle-radius': ['interpolate', ['linear'], ['get', 'prosperity'], 0, 6, 50, 14, 100, 30],
    },
  });
  addLayer({
    id: 'hub-ring',
    type: 'circle',
    source: 'hubs',
    paint: {
      'circle-color': 'rgba(0,0,0,0)',
      'circle-stroke-color': '#6B1D2F',
      'circle-stroke-width': 1.1,
      'circle-radius': ['interpolate', ['linear'], ['get', 'prosperity'], 0, 3, 50, 7, 100, 13],
      'circle-stroke-opacity': 0.8,
    },
  });
  addLayer({
    id: 'epidemic-front',
    type: 'circle',
    source: 'epidemic-front',
    paint: {
      'circle-color': '#9A3412',
      'circle-opacity': ['interpolate', ['linear'], ['get', 'intensity'], 0, 0, 1, 0.45],
      'circle-radius': ['interpolate', ['linear'], ['get', 'intensity'], 0, 4, 1, 34],
      'circle-stroke-color': '#6B1D2F',
      'circle-stroke-width': 1,
      'circle-stroke-opacity': 0.5,
      'circle-blur': 0.5,
    },
  });
  addLayer({
    id: 'supply-flows',
    type: 'line',
    source: 'supply-flows',
    paint: {
      'line-color': '#E5A93C',
      'line-width': ['interpolate', ['linear'], ['get', 'volume'], 0, 0.6, 50, 2.4, 200, 5],
      'line-dasharray': [4, 2],
      'line-opacity': 0.72,
    },
  });
  addLayer({
    id: 'recon-ellipse-fill',
    type: 'fill',
    source: 'recon-ellipse',
    paint: { 'fill-color': '#3F6C7A', 'fill-opacity': 0.13 },
  });
  addLayer({
    id: 'recon-ellipse-line',
    type: 'line',
    source: 'recon-ellipse',
    paint: { 'line-color': '#3F6C7A', 'line-width': 1.2, 'line-dasharray': [2, 2], 'line-opacity': 0.85 },
  });
  addLayer({
    id: 'historical-boundaries-fill',
    type: 'fill',
    source: 'historical-boundaries',
    paint: {
      'fill-color': [
        'match',
        ['get', 'tint'],
        0, '#6B1D2F',
        1, '#B45309',
        2, '#2F5D6B',
        3, '#4A5D23',
        4, '#9A3412',
        '#7C5E3B',
      ],
      'fill-opacity': ['case', ['has', 'tint'], 0.11, 0],
    },
  });
  addLayer({
    id: 'historical-boundaries-glow',
    type: 'line',
    source: 'historical-boundaries',
    filter: ['==', ['get', 'borderPrecision'], 1],
    paint: {
      'line-color': '#9A3412',
      'line-width': ['interpolate', ['linear'], ['zoom'], 3, 5, 7, 11],
      'line-blur': 6,
      'line-opacity': 0.1,
    },
  });
  addLayer({
    id: 'historical-boundaries-frontier',
    type: 'line',
    source: 'historical-boundaries',
    filter: ['==', ['get', 'borderPrecision'], 1],
    paint: {
      'line-color': '#9A3412',
      'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.8, 7, 1.6],
      'line-dasharray': [0.5, 2.5],
      'line-opacity': 0.55,
    },
  });
  addLayer({
    id: 'historical-boundaries-moderate',
    type: 'line',
    source: 'historical-boundaries',
    filter: ['==', ['get', 'borderPrecision'], 2],
    paint: {
      'line-color': '#2F5D6B',
      'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1, 7, 1.9],
      'line-dasharray': [3, 2],
      'line-opacity': 0.68,
    },
  });
  addLayer({
    id: 'historical-boundaries-treaty',
    type: 'line',
    source: 'historical-boundaries',
    filter: ['==', ['get', 'borderPrecision'], 3],
    paint: {
      'line-color': '#6B1D2F',
      'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1.1, 7, 2.1],
      'line-opacity': 0.82,
    },
  });
  addLayer({
    id: 'historical-boundaries-vassal',
    type: 'line',
    source: 'historical-boundaries',
    filter: ['all', ['has', 'partOf'], ['!=', ['get', 'partOf'], ['get', 'polity']]],
    paint: {
      'line-color': '#7C5E3B',
      'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.6, 7, 1.4],
      'line-dasharray': [1, 2],
      'line-opacity': 0.7,
    },
  });
  addLayer({
    id: 'case-arcs-line',
    type: 'line',
    source: 'case-arcs',
    paint: {
      'line-color': ['match', ['get', 'kind'], 'parallel', '#2F5D6B', 'trade', '#B45309', 'succession', '#6B1D2F', '#7C5E3B'],
      'line-width': 1.2,
      'line-dasharray': [2, 2],
      'line-opacity': 0.7,
    },
  });
  addLayer({
    id: 'causal-trace-line',
    type: 'line',
    source: 'causal-trace',
    filter: ['!=', ['get', 'type'], 'SEVERED'],
    paint: {
      'line-color': [
        'match',
        ['get', 'type'],
        'TRIGGERED', '#9A3412',
        'TRADE_LINKED', '#B45309',
        'SUZERAINTY_SHIFT', '#6B1D2F',
        'PARALLEL_DEVELOPMENT', '#2F5D6B',
        '#7C5E3B',
      ],
      'line-width': 2,
      'line-opacity': 0.9,
    },
  });
  addLayer({
    id: 'causal-trace-severed',
    type: 'line',
    source: 'causal-trace',
    filter: ['==', ['get', 'type'], 'SEVERED'],
    paint: {
      'line-color': '#B45309',
      'line-width': 2,
      'line-dasharray': [2, 2],
      'line-opacity': 0.95,
    },
  });
  addLayer({
    id: 'causal-trace-ticks',
    type: 'circle',
    source: 'causal-trace-ticks',
    paint: {
      'circle-color': ['match', ['get', 'type'], 'SEVERED', '#B45309', '#E5A93C'],
      'circle-radius': 3,
      'circle-opacity': 0.95,
      'circle-stroke-color': '#3B0A18',
      'circle-stroke-width': 0.6,
    },
  });
  addLayer({
    id: 'case-clusters',
    type: 'circle',
    source: 'case-studies',
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': '#6B1D2F',
      'circle-opacity': 0.88,
      'circle-radius': ['step', ['get', 'point_count'], 14, 3, 18, 8, 23],
      'circle-stroke-color': '#FAF3E8',
      'circle-stroke-width': 1.5,
    },
  });
  addLayer({
    id: 'case-points',
    type: 'circle',
    source: 'case-studies',
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': [
        'match',
        ['get', 'theme'],
        'empires', '#6B1D2F',
        'trade', '#B45309',
        'science', '#2F5D6B',
        'revolutions', '#9A3412',
        'urbanism', '#4A5D23',
        '#6B1D2F',
      ],
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 4, 6, 7],
      'circle-stroke-color': '#FAF3E8',
      'circle-stroke-width': 1.2,
      'circle-opacity': 0.92,
    },
  });
}
