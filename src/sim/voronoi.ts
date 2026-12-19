import type { Hub } from '../data/types';

export interface VoronoiSite {
  id: string;
  lon: number;
  lat: number;
  weight: number;
}

export interface VoronoiCell {
  id: string;
  weight: number;
  areaKm2: number;
  rings: [number, number][][];
}

export type BBox = [number, number, number, number];

export function bboxForHubs(hubs: Hub[], pad = 1.5): BBox {
  if (hubs.length === 0) return [68, 8, 97, 36];
  const lons = hubs.map((h) => h.lon);
  const lats = hubs.map((h) => h.lat);
  return [Math.min(...lons) - pad, Math.min(...lats) - pad, Math.max(...lons) + pad, Math.max(...lats) + pad];
}

function kmBetween(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const dx = (lon1 - lon2) * 111.32 * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  const dy = (lat1 - lat2) * 110.57;
  return Math.sqrt(dx * dx + dy * dy);
}

export function weightedVoronoi(
  sites: VoronoiSite[],
  bbox: BBox,
  resolution = 90,
): VoronoiCell[] {
  if (sites.length === 0) return [];
  const sorted = [...sites].sort((a, b) => a.id.localeCompare(b.id));
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const spanLon = maxLon - minLon;
  const spanLat = maxLat - minLat;
  const cellLon = spanLon / resolution;
  const cellLat = spanLat / Math.max(24, Math.round((resolution * spanLat) / spanLon));
  const cols = Math.ceil(spanLon / cellLon);
  const rows = Math.ceil(spanLat / cellLat);

  const owner: number[][] = [];
  for (let r = 0; r < rows; r++) {
    owner[r] = [];
    for (let c = 0; c < cols; c++) {
      const lon = minLon + (c + 0.5) * cellLon;
      const lat = minLat + (r + 0.5) * cellLat;
      let best = 0;
      let bestD = Infinity;
      for (let i = 0; i < sorted.length; i++) {
        const s = sorted[i];
        const d = kmBetween(lon, lat, s.lon, s.lat) / Math.max(0.1, s.weight);
        if (d < bestD - 1e-9) {
          bestD = d;
          best = i;
        }
      }
      owner[r][c] = best;
    }
  }

  const cellArea = kmBetween(minLon, minLat, minLon + cellLon, minLat) *
    kmBetween(minLon, minLat, minLon, minLat + cellLat);

  const cells: VoronoiCell[] = sorted.map((s) => ({
    id: s.id,
    weight: s.weight,
    areaKm2: 0,
    rings: [],
  }));

  for (let r = 0; r < rows; r++) {
    let c = 0;
    while (c < cols) {
      const who = owner[r][c];
      let end = c + 1;
      while (end < cols && owner[r][end] === who) end++;
      const lon0 = minLon + c * cellLon;
      const lon1 = minLon + end * cellLon;
      const lat0 = minLat + r * cellLat;
      const lat1 = minLat + (r + 1) * cellLat;
      cells[who].rings.push([
        [round(lon0), round(lat0)],
        [round(lon1), round(lat0)],
        [round(lon1), round(lat1)],
        [round(lon0), round(lat1)],
        [round(lon0), round(lat0)],
      ]);
      cells[who].areaKm2 += cellArea * (end - c);
      c = end;
    }
  }

  return cells.filter((c) => c.rings.length > 0);
}

function round(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export interface VoronoiFeature {
  type: 'Feature';
  properties: { id: string; weight: number; areaKm2: number };
  geometry: { type: 'MultiPolygon'; coordinates: [number, number][][][] };
}

export interface VoronoiCollection {
  type: 'FeatureCollection';
  features: VoronoiFeature[];
}

export function voronoiGeoJSON(cells: VoronoiCell[]): VoronoiCollection {
  return {
    type: 'FeatureCollection',
    features: cells.map((c) => ({
      type: 'Feature',
      properties: { id: c.id, weight: c.weight, areaKm2: Math.round(c.areaKm2) },
      geometry: {
        type: 'MultiPolygon',
        coordinates: c.rings.map((ring) => [ring]),
      },
    })),
  };
}
