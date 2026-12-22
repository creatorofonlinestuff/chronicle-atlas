#!/usr/bin/env node
/**
 * Compact the upstream historical settlement layer.
 *
 * Source: historical-basemaps geojson/places.geojson (GPL-3.0).
 * Only places with at least one date bound are kept: an undated place cannot be
 * filtered by year without inventing a date. A missing bound is open-ended.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const INPUT = path.join(ROOT, '.cache', 'eras', 'places.geojson');
const OUTPUT = path.join(ROOT, 'public', 'data', 'eras', 'places.geojson');

const raw = JSON.parse(await readFile(INPUT, 'utf8'));
if (raw.type !== 'FeatureCollection' || !Array.isArray(raw.features)) {
  throw new Error('places.geojson is not a FeatureCollection');
}

const valid = (lon, lat) =>
  Number.isFinite(lon) && Number.isFinite(lat) && lon >= -180 && lon <= 180 && lat >= -90 && lat <= 90;

const seen = new Set();
const features = [];
for (const feature of raw.features) {
  const properties = feature?.properties ?? {};
  const numeric = (value) =>
    value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
  const since = numeric(properties.inhabitedSince);
  const until = numeric(properties.inhabitedUntil);
  if (since === null && until === null) continue;
  if (since !== null && until !== null && since > until) continue;
  const coordinates = feature?.geometry?.coordinates;
  if (!Array.isArray(coordinates) || !valid(coordinates[0], coordinates[1])) continue;
  const name = String(properties.name ?? properties['name.en'] ?? '').trim().slice(0, 120);
  if (!name) continue;
  const key = `${name}|${since}|${until}|${coordinates[0].toFixed(3)}|${coordinates[1].toFixed(3)}`;
  if (seen.has(key)) continue;
  seen.add(key);
  features.push({
    type: 'Feature',
    properties: {
      name,
      since,
      until,
      modern: null,
      source: 'historical-basemaps',
      wikipedia: typeof properties.wikipedia === 'string' ? properties.wikipedia.slice(0, 200) : null,
      wikidata: typeof properties.wikidata === 'string' ? properties.wikidata.slice(0, 40) : null,
    },
    geometry: { type: 'Point', coordinates: [coordinates[0], coordinates[1]] },
  });
}

features.sort((a, b) => (a.properties.since ?? -1e9) - (b.properties.since ?? -1e9) || a.properties.name.localeCompare(b.properties.name));
const output = { type: 'FeatureCollection', features };
const text = JSON.stringify(output);
await writeFile(OUTPUT, text, 'utf8');
process.stdout.write(`wrote ${features.length} dated places (${(Buffer.byteLength(text) / 1024).toFixed(1)} KB)\n`);
