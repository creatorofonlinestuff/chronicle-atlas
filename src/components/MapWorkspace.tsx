import { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Map as MLMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Decision, DecisionChoice, Hub, Scenario, SimState } from '../data/types';
import { ARCHIVAL_STYLE } from '../map/style';
import { bboxForHubs, voronoiGeoJSON, weightedVoronoi } from '../sim/voronoi';

export type SandboxMode = 'idle' | 'add-hub' | 'draw-corridor';

interface MapWorkspaceProps {
  scenario: Scenario;
  sim: SimState;
  ghostSim: SimState | null;
  ghost: boolean;
  year: number;
  pathChoices: DecisionChoice[];
  sandboxMode?: SandboxMode;
  flyTarget?: { lon: number; lat: number; zoom?: number; key: number } | null;
  initialCamera?: { lon: number; lat: number; zoom: number } | null;
  onHubClick: (hub: Hub) => void;
  onDecisionClick: (decision: Decision) => void;
  onMapClick?: (lon: number, lat: number) => void;
  onCameraChange?: (camera: { lon: number; lat: number; zoom: number }) => void;
}

interface MapRefs {
  map: MLMap | null;
  markers: Marker[];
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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const refs = useRef<MapRefs>({ map: null, markers: [], loaded: false });
  const callbacks = useRef({ onHubClick: props.onHubClick, onDecisionClick: props.onDecisionClick, onMapClick: props.onMapClick, onCameraChange: props.onCameraChange, sandboxMode: props.sandboxMode });
  callbacks.current.onHubClick = props.onHubClick;
  callbacks.current.onDecisionClick = props.onDecisionClick;
  callbacks.current.onMapClick = props.onMapClick;
  callbacks.current.onCameraChange = props.onCameraChange;
  callbacks.current.sandboxMode = props.sandboxMode;
  const initialCamera = useRef(props.initialCamera);
  const lastScenario = useRef(scenario.id);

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
    });
    map.on('click', (e: maplibregl.MapMouseEvent) => {
      if (callbacks.current.sandboxMode && callbacks.current.sandboxMode !== 'idle') {
        callbacks.current.onMapClick?.(e.lngLat.lng, e.lngLat.lat);
      }
    });
    map.on('moveend', () => {
      const center = map.getCenter();
      callbacks.current.onCameraChange?.({ lon: center.lng, lat: center.lat, zoom: map.getZoom() });
    });
    const resize = () => map.resize();
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      refs.current.markers.forEach((m) => m.remove());
      refs.current.markers = [];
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
    if (canvas) canvas.style.cursor = props.sandboxMode && props.sandboxMode !== 'idle' ? 'crosshair' : '';
  }, [props.sandboxMode]);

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
    if (!map) return;
    refs.current.markers.forEach((m) => m.remove());
    refs.current.markers = [];
    for (const hub of scenario.hubs) {
      const el = document.createElement('button');
      el.type = 'button';
      const minor = hub.kind !== 'capital' && hub.kind !== 'port' && hub.baseWealth < 64;
      el.className = `hub-marker hub-${hub.kind ?? 'city'}${minor ? ' minor' : ''}`;
      el.title = `${hub.name} · click for dossier`;
      const dot = document.createElement('span');
      dot.className = 'hub-dot';
      const label = document.createElement('span');
      label.className = 'hub-name';
      label.textContent = hub.name;
      el.append(dot, label);
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        callbacks.current.onHubClick(hub);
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
  }, [scenario, year, pathChoices]);

  useEffect(() => {
    const map = refs.current.map;
    if (!map) return;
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
  }, []);

  return <div className="map-canvas" ref={containerRef} aria-label="Interactive cartographic workspace" />;
}

function setSourceData(map: MLMap, id: string, data: unknown): void {
  const src = map.getSource(id) as { setData?: (d: unknown) => void } | undefined;
  src?.setData?.(data);
}

function setSources(map: MLMap): void {
  const addSource = (id: string, data: unknown) => {
    if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: data as never });
  };
  addSource('influence', EMPTY_FC);
  addSource('basins', EMPTY_FC);
  addSource('ghost-routes', EMPTY_FC);
  addSource('alt-routes', EMPTY_FC);
  addSource('flow-lines', EMPTY_FC);
  addSource('hubs', EMPTY_FC);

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
}
