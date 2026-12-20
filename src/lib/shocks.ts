import type { Scenario } from '../data/types';

export type ShockType = 'monsoon-failure' | 'port-blockade' | 'silver-influx' | 'garrison-buildup';
export type ShockTargetKind = 'hub' | 'corridor';

export interface Shock {
  id: string;
  type: ShockType;
  targetKind: ShockTargetKind;
  targetId: string;
}

export const SHOCK_META: Record<ShockType, { label: string; description: string; glyph: string }> = {
  'monsoon-failure': {
    label: 'Monsoon Failure',
    description: 'River and canal capacity fall; the target hub loses grain access.',
    glyph: '☂',
  },
  'port-blockade': {
    label: 'Port Blockade',
    description: 'Sea and road links choke; coastal hubs lose their ocean outlet.',
    glyph: '⚓',
  },
  'silver-influx': {
    label: 'Silver Influx',
    description: 'Bullion raises the target’s wealth and widens its corridor capacity.',
    glyph: '◉',
  },
  'garrison-buildup': {
    label: 'Garrison Buildup',
    description: 'Troops secure the target and raise adjacent freight capacity.',
    glyph: '⚔',
  },
};

export const SHOCK_TYPES: ShockType[] = [
  'monsoon-failure',
  'port-blockade',
  'silver-influx',
  'garrison-buildup',
];

export function createShock(type: ShockType, targetKind: ShockTargetKind, targetId: string): Shock {
  return { id: `shock-${type}-${targetKind}-${targetId}`, type, targetKind, targetId };
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export function applyShocks(scenario: Scenario, shocks: Shock[]): Scenario {
  if (shocks.length === 0) return scenario;
  const hubDelta: Record<string, number> = {};
  const capacityFactor: Record<string, number> = {};
  const capacityDelta: Record<string, number> = {};
  const incident = (hubId: string) => scenario.corridors.filter((c) => c.from === hubId || c.to === hubId);
  for (const shock of shocks) {
    const corridors =
      shock.targetKind === 'hub'
        ? incident(shock.targetId)
        : scenario.corridors.filter((c) => c.id === shock.targetId);
    switch (shock.type) {
      case 'monsoon-failure':
        if (shock.targetKind === 'hub') hubDelta[shock.targetId] = (hubDelta[shock.targetId] ?? 0) - 5;
        for (const c of corridors) {
          const factor = c.mode === 'river' || c.mode === 'canal' ? 0.55 : 0.75;
          capacityFactor[c.id] = (capacityFactor[c.id] ?? 1) * factor;
        }
        break;
      case 'port-blockade':
        if (shock.targetKind === 'hub') hubDelta[shock.targetId] = (hubDelta[shock.targetId] ?? 0) - 7;
        for (const c of corridors) {
          const factor = c.mode === 'sea' || c.mode === 'road' ? 0.4 : 0.65;
          capacityFactor[c.id] = (capacityFactor[c.id] ?? 1) * factor;
        }
        break;
      case 'silver-influx':
        if (shock.targetKind === 'hub') hubDelta[shock.targetId] = (hubDelta[shock.targetId] ?? 0) + 9;
        for (const c of corridors) capacityDelta[c.id] = (capacityDelta[c.id] ?? 0) + 12;
        break;
      case 'garrison-buildup':
        if (shock.targetKind === 'hub') hubDelta[shock.targetId] = (hubDelta[shock.targetId] ?? 0) + 4;
        for (const c of corridors) capacityDelta[c.id] = (capacityDelta[c.id] ?? 0) + 8;
        break;
    }
  }
  return {
    ...scenario,
    hubs: scenario.hubs.map((h) =>
      hubDelta[h.id]
        ? { ...h, baseWealth: clamp(h.baseWealth + hubDelta[h.id], 1, 100) }
        : h,
    ),
    corridors: scenario.corridors.map((c) => {
      const factor = capacityFactor[c.id] ?? 1;
      const delta = capacityDelta[c.id] ?? 0;
      return factor !== 1 || delta !== 0
        ? { ...c, capacity: Math.max(1, c.capacity * factor + delta) }
        : c;
    }),
  };
}

export function shockTargetName(scenario: Scenario, shock: Shock): string {
  if (shock.targetKind === 'hub') {
    return scenario.hubs.find((h) => h.id === shock.targetId)?.name ?? shock.targetId;
  }
  const corridor = scenario.corridors.find((c) => c.id === shock.targetId);
  if (!corridor) return shock.targetId;
  const from = scenario.hubs.find((h) => h.id === corridor.from)?.name ?? corridor.from;
  const to = scenario.hubs.find((h) => h.id === corridor.to)?.name ?? corridor.to;
  return `${from} ↔ ${to}`;
}
