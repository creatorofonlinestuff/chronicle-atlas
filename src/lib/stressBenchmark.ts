/**
 * Deterministic 500-event stress fixture and frame-pacing statistics.
 * The fixture is synthetic and clearly labelled; it exists to benchmark the
 * map/timeline, not to add historical claims.
 */
import { CASE_STUDIES } from '../data/caseStudiesData';
import type { CaseStudyTheme } from '../data/caseStudies';
import { isValidCoordinate } from '../data/caseStudies';

export interface StressEvent {
  id: string;
  label: string;
  year: number;
  lon: number;
  lat: number;
  theme: CaseStudyTheme;
}

export interface FrameStats {
  samples: number;
  medianMs: number;
  p95Ms: number;
  worstMs: number;
  fps: number;
  longFrames: number;
}

export const STRESS_MIN_YEAR = -2600;
export const STRESS_MAX_YEAR = 1991;
export const STRESS_MAX_EVENTS = 2000;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Cluster synthetic events around the thirty flagship sites so the stress
 * layer exercises the same dense regions as the real atlas.
 */
export function generateStressEvents(count = STRESS_MAX_EVENTS): StressEvent[] {
  const total = Math.max(0, Math.min(STRESS_MAX_EVENTS, Math.round(count)));
  const random = mulberry32(0x51a7e55);
  const events: StressEvent[] = [];
  for (let index = 0; index < total; index += 1) {
    const seed = CASE_STUDIES[index % CASE_STUDIES.length];
    const year = clamp(Math.round(seed.span.anchor + (random() - 0.5) * 120), STRESS_MIN_YEAR, STRESS_MAX_YEAR);
    const lon = clamp(seed.coord.lon + (random() - 0.5) * 8, -179.9, 179.9);
    const lat = clamp(seed.coord.lat + (random() - 0.5) * 6, -85, 85);
    events.push({
      id: `stress-${index + 1}`,
      label: `Synthetic stress event ${index + 1}`,
      year,
      lon: Math.round(lon * 1000) / 1000,
      lat: Math.round(lat * 1000) / 1000,
      theme: seed.themes[index % seed.themes.length],
    });
  }
  return events;
}

export function summariseFrameTimes(times: number[]): FrameStats {
  const clean = times.filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
  if (!clean.length) {
    return { samples: 0, medianMs: 0, p95Ms: 0, worstMs: 0, fps: 0, longFrames: 0 };
  }
  const at = (fraction: number) => clean[Math.min(clean.length - 1, Math.max(0, Math.round((clean.length - 1) * fraction)))];
  const median = at(0.5);
  const p95 = at(0.95);
  return {
    samples: clean.length,
    medianMs: Math.round(median * 100) / 100,
    p95Ms: Math.round(p95 * 100) / 100,
    worstMs: Math.round(clean[clean.length - 1] * 100) / 100,
    fps: median > 0 ? Math.round((1000 / median) * 10) / 10 : 0,
    longFrames: clean.filter((value) => value > 18).length,
  };
}

/** Validate a batch of stress pins before they reach MapLibre. */
export function validStressEvents(events: StressEvent[]): StressEvent[] {
  return events.filter(
    (event) =>
      typeof event.id === 'string' &&
      Number.isFinite(event.year) &&
      event.year >= STRESS_MIN_YEAR &&
      event.year <= STRESS_MAX_YEAR &&
      isValidCoordinate(event.lon, event.lat),
  );
}
