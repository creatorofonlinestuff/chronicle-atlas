import type { Metrics } from '../data/types';

export interface SplitDelta {
  key: string;
  label: string;
  a: number;
  b: number;
  delta: number;
  format: (value: number) => string;
  goodWhenLower?: boolean;
}

const fmtInt = (value: number) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value);
const fmt1 = (value: number) => value.toFixed(1);
const fmtPct = (value: number) => `${(value * 100).toFixed(0)}%`;

export function clampCurtain(value: number, min = 2, max = 98): number {
  if (!Number.isFinite(value)) return 50;
  return Math.min(max, Math.max(min, value));
}

export function curtainClip(position: number): string {
  return `inset(0 0 0 ${clampCurtain(position).toFixed(2)}%)`;
}

export function splitDeltas(a: Metrics, b: Metrics): SplitDelta[] {
  return [
    { key: 'gdp', label: 'GDP index', a: a.gdpIndex, b: b.gdpIndex, delta: b.gdpIndex - a.gdpIndex, format: fmtInt },
    { key: 'trade', label: 'Trade volume', a: a.tradeVolume, b: b.tradeVolume, delta: b.tradeVolume - a.tradeVolume, format: fmt1 },
    { key: 'prosperity', label: 'Prosperity', a: a.avgProsperity, b: b.avgProsperity, delta: b.avgProsperity - a.avgProsperity, format: fmt1 },
    { key: 'famine', label: 'Famine risk', a: a.famineRisk, b: b.famineRisk, delta: b.famineRisk - a.famineRisk, format: fmtPct, goodWhenLower: true },
  ];
}

export function formatSplitDelta(delta: SplitDelta): string {
  const sign = delta.delta > 0 ? '+' : delta.delta < 0 ? '-' : '';
  return `${sign}${delta.format(Math.abs(delta.delta))}`;
}

export function deltaTone(delta: SplitDelta): 'pos' | 'neg' | '' {
  if (Math.abs(delta.delta) < 1e-9) return '';
  const good = delta.goodWhenLower ? delta.delta < 0 : delta.delta > 0;
  return good ? 'pos' : 'neg';
}
