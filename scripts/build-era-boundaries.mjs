#!/usr/bin/env node
/**
 * Build the bundled era polity snapshots.
 *
 * Source: historical-basemaps by André Ourednik (GPL-3.0).
 * The raw GeoJSON is downloaded once into .cache/eras, then simplified and
 * normalised. The generated files keep the source's NAME / SUBJECTO /
 * PARTOF / BORDERPRECISION fields and add a deterministic `tint` index.
 */
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const CACHE = path.join(ROOT, '.cache', 'eras');
const OUT = path.join(ROOT, 'public', 'data', 'eras');
const BASE =
  'https://raw.githubusercontent.com/aourednik/historical-basemaps/master/geojson/';
// Pinned upstream commit for reproducibility (master at build time).
const SOURCE_COMMIT = '2bc211ee968eef5706857a171e68c199ae47c80f';

// Years chosen to cover 2600 BCE - 1991 CE without shipping the whole dataset.
const YEARS = [
  -3000, -2000, -1500, -1000, -700, -500, -323, -200, -1,
  100, 400, 500, 600, 800, 1000, 1100, 1200, 1279, 1300, 1400,
  1492, 1500, 1530, 1600, 1650, 1700, 1715, 1783, 1800, 1815,
  1878, 1880, 1900, 1914, 1920, 1938, 1945, 1960, 1994,
];

const TOLERANCE = 0.14; // degrees, ~15 km at the equator; world-scale safe
const MIN_RING_AREA = 0.012; // square degrees, drops tiny islands/slivers
const MAX_FEATURES = 900;

function fileName(year) {
  if (year < 0) return `world_bc${Math.abs(year)}.geojson`;
  if (year === -1) return 'world_bc1.geojson';
  return `world_${year}.geojson`;
}

function localName(year) {
  return year < 0 ? `era_bc${Math.abs(year)}.geojson` : `era_${year}.geojson`;
}

function eraLabel(year) {
  return year < 0 ? `${Math.abs(year)} BCE` : `${year} CE`;
}

async function download(year) {
  const target = path.join(CACHE, fileName(year));
  if (existsSync(target) && (await stat(target)).size > 1000) return target;
  const url = `${BASE}${fileName(year)}`;
  process.stdout.write(`download ${url}\n`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  const text = await response.text();
  await writeFile(target, text, 'utf8');
  return target;
}

function ringArea(ring) {
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    area += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return Math.abs(area / 2);
}

function perpendicularDistance(point, start, end) {
  const [x, y] = point;
  const [x1, y1] = start;
  const [x2, y2] = end;
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) return Math.hypot(x - x1, y - y1);
  const t = ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy);
  const clamped = Math.max(0, Math.min(1, t));
  return Math.hypot(x - (x1 + clamped * dx), y - (y1 + clamped * dy));
}

function douglasPeucker(points, tolerance) {
  if (points.length <= 2) return points;
  let maxDistance = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const distance = perpendicularDistance(points[i], points[0], points[points.length - 1]);
    if (distance > maxDistance) {
      maxDistance = distance;
      index = i;
    }
  }
  if (maxDistance <= tolerance) return [points[0], points[points.length - 1]];
  const left = douglasPeucker(points.slice(0, index + 1), tolerance);
  const right = douglasPeucker(points.slice(index), tolerance);
  return [...left.slice(0, -1), ...right];
}

function roundPoint(point) {
  const lon = Math.round(point[0] * 1000) / 1000;
  const lat = Math.round(point[1] * 1000) / 1000;
  return [lon, lat];
}

function validPoint(point) {
  return (
    Array.isArray(point) &&
    point.length >= 2 &&
    Number.isFinite(point[0]) &&
    Number.isFinite(point[1]) &&
    point[0] >= -180 &&
    point[0] <= 180 &&
    point[1] >= -90 &&
    point[1] <= 90
  );
}

function simplifyRing(ring) {
  const clean = [];
  for (const point of ring) {
    if (!validPoint(point)) continue;
    const rounded = roundPoint(point);
    const last = clean[clean.length - 1];
    if (!last || last[0] !== rounded[0] || last[1] !== rounded[1]) clean.push(rounded);
  }
  if (clean.length > 2 && clean[0][0] === clean[clean.length - 1][0] && clean[0][1] === clean[clean.length - 1][1]) {
    clean.pop();
  }
  if (clean.length < 3 || ringArea(clean) < MIN_RING_AREA) return null;
  let simplified = douglasPeucker(clean, TOLERANCE);
  if (simplified.length < 3) simplified = clean;
  if (simplified.length > 4000) simplified = simplified.slice(0, 4000);
  const closed = [...simplified, simplified[0]];
  return closed.length >= 4 ? closed : null;
}

function simplifyPolygon(rings) {
  if (!Array.isArray(rings) || !rings.length) return null;
  const outer = simplifyRing(rings[0]);
  if (!outer) return null;
  const holes = rings.slice(1).map(simplifyRing).filter(Boolean);
  return [outer, ...holes];
}

function simplifyGeometry(geometry) {
  if (!geometry || typeof geometry !== 'object') return null;
  if (geometry.type === 'Polygon') {
    const polygon = simplifyPolygon(geometry.coordinates);
    return polygon ? { type: 'Polygon', coordinates: polygon } : null;
  }
  if (geometry.type === 'MultiPolygon') {
    const polygons = geometry.coordinates.map(simplifyPolygon).filter(Boolean);
    return polygons.length ? { type: 'MultiPolygon', coordinates: polygons } : null;
  }
  return null;
}

function tintFor(label) {
  let hash = 0;
  for (const char of String(label ?? '')) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % 6;
}

async function processYear(year) {
  const file = await download(year);
  const raw = JSON.parse(await readFile(file, 'utf8'));
  if (raw.type !== 'FeatureCollection' || !Array.isArray(raw.features)) {
    throw new Error(`${fileName(year)} is not a FeatureCollection`);
  }
  const features = [];
  for (const feature of raw.features) {
    if (features.length >= MAX_FEATURES) break;
    if (!feature || feature.type !== 'Feature') continue;
    const geometry = simplifyGeometry(feature.geometry);
    if (!geometry) continue;
    const properties = feature.properties ?? {};
    const label = String(properties.NAME ?? properties.SUBJECTO ?? 'Unnamed polity').trim().slice(0, 160);
    const subject = String(properties.SUBJECTO ?? label).trim().slice(0, 160);
    features.push({
      type: 'Feature',
      properties: {
        label,
        // NAME is the polity/region, SUBJECTO the power exercising authority.
        polity: subject,
        suzerain: subject,
        partOf: properties.PARTOF ? String(properties.PARTOF).slice(0, 160) : undefined,
        borderPrecision: Number(properties.BORDERPRECISION) || 1,
        tint: tintFor(subject),
        eraYear: year,
        dataset: 'historical-basemaps',
      },
      geometry,
    });
  }
  const collection = { type: 'FeatureCollection', features };
  const target = path.join(OUT, localName(year));
  const text = JSON.stringify(collection);
  await writeFile(target, text, 'utf8');
  return {
    id: year < 0 ? `bc${Math.abs(year)}` : String(year),
    year,
    label: eraLabel(year),
    file: `data/eras/${localName(year)}`,
    featureCount: features.length,
    bytes: Buffer.byteLength(text),
    politySample: [...new Set(features.map((f) => f.properties.polity))].slice(0, 8),
  };
}

async function main() {
  await mkdir(CACHE, { recursive: true });
  await mkdir(OUT, { recursive: true });
  const eras = [];
  for (const year of YEARS) {
    process.stdout.write(`process ${eraLabel(year)}\n`);
    eras.push(await processYear(year));
  }
  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    source: 'historical-basemaps',
    sourceUrl: 'https://github.com/aourednik/historical-basemaps',
    sourceCommit: SOURCE_COMMIT,
    sourceCommitUrl: `https://github.com/aourednik/historical-basemaps/tree/${SOURCE_COMMIT}`,
    license: 'GPL-3.0',
    licenseUrl: 'https://www.gnu.org/licenses/gpl-3.0.html',
    note:
      'Approximate world polity polygons compiled by the historical-basemaps project. They are world-scale and must not be treated as survey boundaries. Chronicle Atlas attributes the source and licenses these derived files under GPL-3.0.',
    toleranceDegrees: TOLERANCE,
    minRingAreaDegrees: MIN_RING_AREA,
    eras,
  };
  await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  process.stdout.write(
    `wrote ${eras.length} eras, ${(eras.reduce((sum, era) => sum + era.bytes, 0) / 1024 / 1024).toFixed(2)} MB total\n`,
  );
}

main().catch((error) => {
  process.stderr.write(`${error.stack ?? error}\n`);
  process.exitCode = 1;
});
