/**
 * A small, curated gazetteer of place-name changes. Records are deliberately
 * few and each period is sourced in the note: this is not a claim to cover all
 * toponymy, and the UI always shows the modern name alongside the period name.
 */
import { haversineKm } from './geo';

export interface PlaceNamePeriod {
  start: number;
  end: number;
  name: string;
  note?: string;
}

export interface PlaceNameRecord {
  id: string;
  lon: number;
  lat: number;
  modern: string;
  periods: PlaceNamePeriod[];
}

export const PLACE_NAME_RECORDS: PlaceNameRecord[] = [
  {
    id: 'istanbul',
    lon: 28.9784,
    lat: 41.0082,
    modern: 'Istanbul, Türkiye',
    periods: [
      { start: -667, end: 329, name: 'Byzantion', note: 'Greek colony on the Bosphorus.' },
      { start: 330, end: 1929, name: 'Constantinople', note: 'Refounded by Constantine; official name of the Eastern Roman and Ottoman capital.' },
      { start: 1930, end: 2100, name: 'Istanbul', note: 'The Turkish post office adopted Istanbul officially in 1930.' },
    ],
  },
  {
    id: 'patna',
    lon: 85.1376,
    lat: 25.5941,
    modern: 'Patna, Bihar, India',
    periods: [
      { start: -490, end: 599, name: 'Pāṭaliputra', note: 'Capital of Magadha and the Mauryas.' },
      { start: 600, end: 2100, name: 'Patna', note: 'Later names include Kusumapura and Azimabad; this record is intentionally simplified.' },
    ],
  },
  {
    id: 'delhi',
    lon: 77.209,
    lat: 28.6139,
    modern: 'Delhi, India',
    periods: [
      { start: -400, end: 299, name: 'Indraprastha', note: 'Traditional epic identification, not archaeologically proved.' },
      { start: 800, end: 1191, name: 'Dhillika', note: 'Attested medieval name associated with the Tomara and Chauhan settlements.' },
      { start: 1192, end: 2100, name: 'Delhi', note: 'Seat of the Delhi Sultanate, Mughal Empire, British Raj and the Republic of India.' },
    ],
  },
  {
    id: 'kolkata',
    lon: 88.3639,
    lat: 22.5726,
    modern: 'Kolkata, West Bengal, India',
    periods: [
      { start: 1690, end: 1771, name: 'Kalikata', note: 'Village name recorded in the early East India Company period.' },
      { start: 1772, end: 2000, name: 'Calcutta', note: 'Anglicised form; capital of British India until 1911.' },
      { start: 2001, end: 2100, name: 'Kolkata', note: 'Official local-language spelling adopted in 2001.' },
    ],
  },
  {
    id: 'mumbai',
    lon: 72.8777,
    lat: 19.076,
    modern: 'Mumbai, Maharashtra, India',
    periods: [
      { start: 1661, end: 1994, name: 'Bombay', note: 'English colonial name; the Portuguese called it Bom Baía.' },
      { start: 1995, end: 2100, name: 'Mumbai', note: 'Renamed officially in 1995 after the Marathi name Mumbaī.' },
    ],
  },
  {
    id: 'chennai',
    lon: 80.2707,
    lat: 13.0827,
    modern: 'Chennai, Tamil Nadu, India',
    periods: [
      { start: 1639, end: 1995, name: 'Madras', note: 'British colonial name for the fort and presidency.' },
      { start: 1996, end: 2100, name: 'Chennai', note: 'Renamed officially in 1996.' },
    ],
  },
  {
    id: 'yangon',
    lon: 96.1951,
    lat: 16.8661,
    modern: 'Yangon, Myanmar',
    periods: [
      { start: 1755, end: 1988, name: 'Rangoon', note: 'British-era transliteration; the city was founded as Yangon in 1755.' },
      { start: 1989, end: 2100, name: 'Yangon', note: 'Official name restored in 1989.' },
    ],
  },
  {
    id: 'varanasi',
    lon: 82.9739,
    lat: 25.3176,
    modern: 'Varanasi, Uttar Pradesh, India',
    periods: [
      { start: -800, end: 1199, name: 'Kashi', note: 'Ancient name of the kingdom and city.' },
      { start: 1200, end: 1949, name: 'Banaras', note: 'Indo-Persian and colonial-era form.' },
      { start: 1950, end: 2100, name: 'Varanasi', note: 'The modern official form.' },
    ],
  },
];

export interface GazetteerMarker {
  id: string;
  name: string;
  modern: string;
  since: number;
  until: number;
  lon: number;
  lat: number;
  note?: string;
}

/** Expand the curated toponym periods into dated point markers. */
export function gazetteerMarkers(): GazetteerMarker[] {
  return PLACE_NAME_RECORDS.flatMap((record) =>
    record.periods.map((period) => ({
      id: `${record.id}:${period.start}:${period.end}`,
      name: period.name,
      modern: record.modern,
      since: period.start,
      until: period.end,
      lon: record.lon,
      lat: record.lat,
      note: period.note,
    })),
  );
}

export function nameAtYear(record: PlaceNameRecord, year: number): PlaceNamePeriod | null {
  return record.periods.find((period) => year >= period.start && year <= period.end) ?? null;
}

export function placeRecordNear(
  lon: number,
  lat: number,
  maxKm = 75,
): { record: PlaceNameRecord; distanceKm: number } | null {
  let best: { record: PlaceNameRecord; distanceKm: number } | null = null;
  for (const record of PLACE_NAME_RECORDS) {
    const distanceKm = haversineKm({ lon, lat }, record);
    if (distanceKm <= maxKm && (!best || distanceKm < best.distanceKm)) best = { record, distanceKm };
  }
  return best;
}

export interface HistoricalPlaceName {
  recordId: string;
  modern: string;
  name: string;
  note?: string;
  distanceKm: number;
  exact: boolean;
}

/** Resolve the period name for a coordinate at a year, if a record is near. */
export function historicalNameFor(lon: number, lat: number, year: number): HistoricalPlaceName | null {
  const near = placeRecordNear(lon, lat);
  if (!near) return null;
  const period = nameAtYear(near.record, year);
  if (!period) return null;
  return {
    recordId: near.record.id,
    modern: near.record.modern,
    name: period.name,
    note: period.note,
    distanceKm: near.distanceKm,
    exact: true,
  };
}
