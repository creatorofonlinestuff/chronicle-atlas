/**
 * Pure GeoJSON builders for the MapLibre theater overlays.
 *
 * Keeping the data construction out of `MapWorkspace` means it can be tested
 * in jsdom without importing `maplibre-gl` (see AGENTS.md): the component only
 * pushes these features into map sources.
 */

import type { Hub } from '../data/types';
import type { BoundaryCollection } from '../lib/historicalBoundaries';
import type { IsochroneBand } from '../sim/replay';
import type { EntropyCell } from '../sim/particleFilter';
import { ellipsePolygon, type ConfidenceEllipse } from '../sim/reconKalman';
import type { SupplyFlow } from '../sim/supplyTransport';

export interface PointGeometry {
  type: 'Point';
  coordinates: [number, number];
}

export interface LineStringGeometry {
  type: 'LineString';
  coordinates: [number, number][];
}

export interface PolygonGeometry {
  type: 'Polygon';
  coordinates: [number, number][][];
}

export interface MultiPolygonGeometry {
  type: 'MultiPolygon';
  coordinates: [number, number][][][];
}

export type OverlayGeometry = PointGeometry | LineStringGeometry | PolygonGeometry | MultiPolygonGeometry;

export interface OverlayFeature<G extends OverlayGeometry = OverlayGeometry> {
  type: 'Feature';
  properties: Record<string, number | string>;
  geometry: G;
}

export interface OverlayCollection {
  type: 'FeatureCollection';
  features: OverlayFeature[];
}

const collection = (features: OverlayFeature[]): OverlayCollection => ({ type: 'FeatureCollection', features });

/**
 * Identity of an era boundary payload for source-update gating. Rapid scrub
 * steps inside one era share this key, so MapLibre's GeoJSON source is only
 * rewritten when the bundled era snapshot actually changes.
 */
export function eraSourceKey(collection: BoundaryCollection | null | undefined): string {
  if (!collection || !collection.features.length) return 'empty';
  const first = collection.features[0];
  const year = first?.properties?.eraYear;
  if (typeof year === 'number' && Number.isFinite(year)) return `era:${year}`;
  return `era:unknown:${collection.features.length}`;
}

/** Corridor supply lines, one per routed flow with a known hub pair. */
export function supplyFlowFeatures(hubs: Hub[], flows: SupplyFlow[]): OverlayCollection {
  const hubById = new Map(hubs.map((hub) => [hub.id, hub]));
  const features: OverlayFeature<LineStringGeometry>[] = [];
  for (const flow of flows) {
    const from = hubById.get(flow.from);
    const to = hubById.get(flow.to);
    if (!from || !to) continue;
    features.push({
      type: 'Feature',
      properties: { volume: flow.volume, corridorId: flow.corridorId },
      geometry: {
        type: 'LineString',
        coordinates: [
          [from.lon, from.lat],
          [to.lon, to.lat],
        ],
      },
    });
  }
  return collection(features);
}

/** Closed confidence-ellipse polygon, or null when no estimate exists. */
export function reconEllipseFeature(ellipse: ConfidenceEllipse | null | undefined): OverlayFeature<PolygonGeometry> | null {
  if (!ellipse) return null;
  return {
    type: 'Feature',
    properties: { area: ellipse.area, confidence: ellipse.confidence, semiMajor: ellipse.semiMajor },
    geometry: { type: 'Polygon', coordinates: [ellipsePolygon(ellipse)] },
  };
}

/** Epidemic intensity points at their hubs. */
export function epidemicFrontFeatures(hubs: Hub[], entries: { hubId: string; intensity: number }[]): OverlayCollection {
  const hubById = new Map(hubs.map((hub) => [hub.id, hub]));
  const features: OverlayFeature<PointGeometry>[] = [];
  for (const entry of entries) {
    const hub = hubById.get(entry.hubId);
    if (!hub) continue;
    features.push({
      type: 'Feature',
      properties: { hubId: entry.hubId, intensity: entry.intensity },
      geometry: { type: 'Point', coordinates: [hub.lon, hub.lat] },
    });
  }
  return collection(features);
}

/** Isochrone bands as multi-polygons, skipping empty bands. */
export function isochroneFeatures(bands: IsochroneBand[]): OverlayCollection {
  const features: OverlayFeature<MultiPolygonGeometry>[] = [];
  for (const band of bands) {
    if (band.rings.length === 0) continue;
    features.push({
      type: 'Feature',
      properties: { band: band.band, threshold: band.threshold },
      geometry: { type: 'MultiPolygon', coordinates: band.rings.map((ring) => [ring]) },
    });
  }
  return collection(features);
}

/**
 * Shannon fog-of-war heatmap: one closed square per occupied entropy cell.
 * Empty cells are skipped so the MapLibre source stays small.
 */
export function entropyHeatmapFeatures(cells: EntropyCell[]): OverlayCollection {
  const features: OverlayFeature<PolygonGeometry>[] = [];
  for (const cell of cells) {
    if (cell.probability <= 1e-12) continue;
    const { minLon, minLat, maxLon, maxLat } = cell.bounds;
    features.push({
      type: 'Feature',
      properties: {
        index: cell.index,
        probability: cell.probability,
        entropy: cell.entropy,
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [minLon, minLat],
            [maxLon, minLat],
            [maxLon, maxLat],
            [minLon, maxLat],
            [minLon, minLat],
          ],
        ],
      },
    });
  }
  return collection(features);
}
