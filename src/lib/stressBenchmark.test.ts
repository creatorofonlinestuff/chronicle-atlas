import { describe, expect, it } from 'vitest';
import {
  STRESS_MAX_EVENTS,
  generateStressEvents,
  summariseFrameTimes,
  validStressEvents,
} from './stressBenchmark';

describe('synthetic stress fixture', () => {
  it(`generates ${STRESS_MAX_EVENTS.toLocaleString('en-IN')} deterministic, valid, clustered events`, () => {
    const events = generateStressEvents(STRESS_MAX_EVENTS);
    expect(events).toHaveLength(STRESS_MAX_EVENTS);
    expect(new Set(events.map((event) => event.id)).size).toBe(STRESS_MAX_EVENTS);
    expect(events.every((event) => event.year >= -2600 && event.year <= 1991)).toBe(true);
    expect(validStressEvents(events)).toHaveLength(STRESS_MAX_EVENTS);
    expect(generateStressEvents(STRESS_MAX_EVENTS)).toEqual(events);
    expect(generateStressEvents(-5)).toEqual([]);
    expect(generateStressEvents(10_000)).toHaveLength(STRESS_MAX_EVENTS);
  });

  it('drops invalid coordinates and out-of-range years', () => {
    const [first] = generateStressEvents(1);
    expect(validStressEvents([{ ...first, lon: 999 }])).toEqual([]);
    expect(validStressEvents([{ ...first, year: 5000 }])).toEqual([]);
    expect(validStressEvents([first])).toHaveLength(1);
  });
});

describe('frame pacing statistics', () => {
  it('computes median, p95, worst, FPS and long-frame counts', () => {
    const stats = summariseFrameTimes([16, 17, 18, 20, 100]);
    expect(stats.samples).toBe(5);
    expect(stats.medianMs).toBe(18);
    expect(stats.p95Ms).toBe(100);
    expect(stats.worstMs).toBe(100);
    expect(stats.fps).toBeCloseTo(55.6, 1);
    expect(stats.longFrames).toBe(2);
  });

  it('is stable for a perfect 60 Hz run and empty input', () => {
    const perfect = summariseFrameTimes(Array.from({ length: 120 }, () => 16.667));
    expect(perfect.fps).toBeCloseTo(60, 1);
    expect(perfect.longFrames).toBe(0);
    expect(summariseFrameTimes([])).toEqual({
      samples: 0,
      medianMs: 0,
      p95Ms: 0,
      worstMs: 0,
      fps: 0,
      longFrames: 0,
    });
  });

  it('ignores zero, negative and NaN samples', () => {
    expect(summariseFrameTimes([0, -5, Number.NaN, 16, 16]).samples).toBe(2);
  });
});
