/**
 * Historical settlement layer.
 *
 * The bundled file is the dated subset of historical-basemaps/places.geojson
 * (70 places, 16 KB), merged at read time with the curated toponym gazetteer
 * (Byzantion -> Constantinople -> Istanbul, Pataliputra -> Patna, ...).
 * A place is shown only when the active year falls inside its bounds; a null
 * bound is open-ended, and places with no dates are never shown because their
 * date would have to be invented.
 */
import { bboxIntersects } from './historicalBoundaries';
import { readCache, writeCache, type FetchLike } from './historicalKnowledge';
import { gazetteerMarkers } from './placeNames';

export const PLACES_DATA_PATH = 'data/eras/places.geojson';

export interface HistoricalPlace {
  id: string;
  name: string;
  modern: string | null;
  since: number | null;
  until: number | null;
  lon: number;
  lat: number;
  source: 'historical-basemaps' | 'chronicle-gazetteer';
  note?: string;
  /** Other names attested at the same coordinate for the active year. */
  formerNames?: string[];
}

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

function finiteOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function validCoordinate(lon: unknown, lat: unknown): lon is number {
  return (
    typeof lon === 'number' &&
    typeof lat === 'number' &&
    Number.isFinite(lon) &&
    Number.isFinite(lat) &&
    lon >= -180 &&
    lon <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

export function parsePlacesGeoJSON(raw: unknown): HistoricalPlace[] {
  const data = object(raw);
  if (!data || data.type !== 'FeatureCollection' || !Array.isArray(data.features)) return [];
  const out: HistoricalPlace[] = [];
  const seen = new Set<string>();
  for (const entry of data.features.slice(0, 5000)) {
    const feature = object(entry);
    if (!feature || feature.type !== 'Feature') continue;
    const properties = object(feature.properties) ?? {};
    const geometry = object(feature.geometry);
    if (geometry?.type !== 'Point' || !Array.isArray(geometry.coordinates)) continue;
    const [lon, lat] = geometry.coordinates;
    if (!validCoordinate(lon, lat)) continue;
    const name = typeof properties.name === 'string' ? properties.name.trim().slice(0, 120) : '';
    if (!name) continue;
    const since = finiteOrNull(properties.since);
    const until = finiteOrNull(properties.until);
    if (since === null && until === null) continue;
    if (since !== null && until !== null && since > until) continue;
    const id = `place:${name}:${since ?? ''}:${until ?? ''}:${lon.toFixed(2)}:${lat.toFixed(2)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name,
      modern: typeof properties.modern === 'string' ? properties.modern.slice(0, 160) : null,
      since,
      until,
      lon,
      lat,
      source: 'historical-basemaps',
      note: typeof properties.note === 'string' ? properties.note.slice(0, 240) : undefined,
    });
  }
  return out;
}

export function mergeGazetteer(places: HistoricalPlace[]): HistoricalPlace[] {
  const out = [...places];
  const seen = new Set(places.map((place) => `${place.name}|${place.lon.toFixed(2)}|${place.lat.toFixed(2)}`));
  for (const marker of gazetteerMarkers()) {
    const key = `${marker.name}|${marker.lon.toFixed(2)}|${marker.lat.toFixed(2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: marker.id,
      name: marker.name,
      modern: marker.modern,
      since: marker.since,
      until: marker.until,
      lon: marker.lon,
      lat: marker.lat,
      source: 'chronicle-gazetteer',
      note: marker.note,
    });
  }
  return out;
}

export function placesAtYear(
  places: HistoricalPlace[],
  year: number,
  bbox?: [number, number, number, number],
): HistoricalPlace[] {
  if (!Number.isFinite(year)) return [];
  const active = places
    .filter((place) => (place.since === null || year >= place.since) && (place.until === null || year <= place.until))
    .filter((place) => !bbox || bboxIntersects([place.lon, place.lat, place.lon, place.lat], bbox));
  // Several historical names can coexist at one site (Constantinople and
  // Istanbul, Varanasi and Banaras). Merge them into one marker, preferring the
  // most recently attested name and keeping the others as formerNames.
  const groups = new Map<string, HistoricalPlace[]>();
  for (const place of active) {
    // Half-degree buckets (~55 km) merge colocated toponyms from different
    // gazetteers without collapsing genuinely separate cities.
    const key = `${Math.round(place.lon * 2)}|${Math.round(place.lat * 2)}`;
    groups.set(key, [...(groups.get(key) ?? []), place]);
  }
  return [...groups.values()]
    .map((group) => {
      const sorted = [...group].sort(
        (a, b) =>
          (b.since ?? -1e9) - (a.since ?? -1e9) ||
          Number(b.source === 'chronicle-gazetteer') - Number(a.source === 'chronicle-gazetteer'),
      );
      const primary = sorted[0];
      const formerNames = [...new Set(sorted.slice(1).map((place) => place.name))].filter(
        (name) => name !== primary.name,
      );
      return { ...primary, formerNames: formerNames.length ? formerNames : undefined };
    })
    .sort((a, b) => (a.since ?? -1e9) - (b.since ?? -1e9) || a.name.localeCompare(b.name))
    .slice(0, 240);
}

export interface HistoricalPlacesResult {
  places: HistoricalPlace[];
  source: 'live' | 'cache' | 'empty';
  note: string;
}

export interface LoadPlacesOptions {
  year: number;
  bbox?: [number, number, number, number];
  fetchImpl?: FetchLike;
  baseUrl?: string;
  now?: number;
}

export async function loadHistoricalPlaces(options: LoadPlacesOptions): Promise<HistoricalPlacesResult> {
  const now = options.now ?? Date.now();
  let places = readCache<HistoricalPlace[]>('era:places', now);
  let source: HistoricalPlacesResult['source'] = places ? 'cache' : 'empty';
  if (!places) {
    const fetchImpl = options.fetchImpl ?? fetch;
    try {
      const response = await fetchImpl(`${options.baseUrl ?? '/'}${PLACES_DATA_PATH}`, {
        headers: { accept: 'application/geo+json, application/json' },
      });
      if (response.ok) {
        places = parsePlacesGeoJSON(await response.json());
        if (places.length) {
          writeCache('era:places', places, now);
          source = 'live';
        }
      }
    } catch {
      places = null;
    }
  }
  const merged = mergeGazetteer(places ?? []);
  const visible = placesAtYear(merged, options.year, options.bbox);
  return {
    places: visible,
    source,
    note: visible.length
      ? `${visible.length} dated settlement name${visible.length === 1 ? '' : 's'} active in this view.`
      : 'No dated settlement names cover this year and viewport.',
  };
}
