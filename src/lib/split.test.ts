import { describe, expect, it } from 'vitest';
import type { Metrics } from '../data/types';
import { clampCurtain, curtainClip, deltaTone, formatSplitDelta, splitDeltas } from './split';

const metrics = (overrides: Partial<Metrics> = {}): Metrics => ({
  year: 1700,
  gdpIndex: 100,
  tradeVolume: 50,
  avgProsperity: 40,
  famineRisk: 0.2,
  waterStress: 0.3,
  coalitionCount: 3,
  maxUtilization: 0.6,
  ...overrides,
});

describe('split comparator helpers', () => {
  it('clamps the curtain into the safe band', () => {
    expect(clampCurtain(-10)).toBe(2);
    expect(clampCurtain(140)).toBe(98);
    expect(clampCurtain(51.5)).toBe(51.5);
    expect(clampCurtain(Number.NaN)).toBe(50);
  });

  it('builds an inset clip string', () => {
    expect(curtainClip(40)).toBe('inset(0 0 0 40.00%)');
    expect(curtainClip(200)).toBe('inset(0 0 0 98.00%)');
  });

  it('reports timeline B minus timeline A', () => {
    const deltas = splitDeltas(metrics(), metrics({ gdpIndex: 120, tradeVolume: 45, famineRisk: 0.1 }));
    const gdp = deltas.find((entry) => entry.key === 'gdp');
    const trade = deltas.find((entry) => entry.key === 'trade');
    const famine = deltas.find((entry) => entry.key === 'famine');
    expect(gdp?.delta).toBe(20);
    expect(trade?.delta).toBe(-5);
    expect(famine?.delta).toBeCloseTo(-0.1);
    expect(gdp && formatSplitDelta(gdp)).toBe('+20');
    expect(trade && formatSplitDelta(trade)).toBe('-5.0');
    expect(gdp && deltaTone(gdp)).toBe('pos');
    expect(trade && deltaTone(trade)).toBe('neg');
    expect(famine && deltaTone(famine)).toBe('pos');
  });

  it('treats famine risk as good when lower', () => {
    const worsened = splitDeltas(metrics(), metrics({ famineRisk: 0.5 })).find((e) => e.key === 'famine');
    expect(worsened && deltaTone(worsened)).toBe('neg');
    const flat = splitDeltas(metrics(), metrics()).find((e) => e.key === 'gdp');
    expect(flat && deltaTone(flat)).toBe('');
  });
});
