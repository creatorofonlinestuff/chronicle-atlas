/**
 * Multi-era historical campaign presets.
 *
 * Each preset binds an era scenario to a terrain-friction tensor (a cost
 * multiplier per corridor mode), a supply-capacity multiplier for the Sinkhorn
 * allocator and the archival corpus shown in SourceDrawer.
 */

import type { CorridorMode } from '../data/types';
import { ERA_SCENARIOS, ERA_SCENARIO_BY_ID } from '../data/eraScenarios';
import {
  FrictionTensor,
  corridorFrictionFactors,
  tensorLabel,
  type Tensor2,
} from '../lib/graph/frictionTensor';

export interface EraCampaign {
  id: string;
  scenarioId: string;
  title: string;
  era: string;
  blurb: string;
  terrainFriction: Record<CorridorMode, number>;
  supplyCapacity: number;
  corpusLabel: string;
  /** Symmetric positive-definite anisotropy tensor for this era. */
  frictionTensor: Tensor2;
}

export const ERA_CAMPAIGNS: EraCampaign[] = [
  {
    id: 'mughal-1560',
    scenarioId: 'era-mughal-1560',
    title: 'Mughal-Rajput Consolidation',
    era: '1560s',
    blurb: 'Gunpowder forts, marriage alliances and the road through Rajputana.',
    terrainFriction: { road: 1, rail: 1.25, river: 0.85, canal: 1.1, sea: 1.4 },
    supplyCapacity: 0.85,
    corpusLabel: 'Mughal chronicles & Rajput treaties',
    frictionTensor: { xx: 1.15, xy: 0.2, yy: 0.9 },
  },
  {
    id: 'deccan-1760',
    scenarioId: 'era-deccan-1760',
    title: 'Deccan-Maratha Logistics',
    era: '1760s',
    blurb: 'Monsoon roads, horse markets and the cost of a northern expedition.',
    terrainFriction: { road: 1.25, rail: 1.3, river: 0.75, canal: 1.1, sea: 1.15 },
    supplyCapacity: 0.72,
    corpusLabel: 'Peshwa daptar & Deccan bakhar',
    frictionTensor: { xx: 1.3, xy: -0.25, yy: 1 },
  },
  {
    id: 'rail-1914',
    scenarioId: 'era-rail-1914',
    title: 'Continental Rail Mobilization',
    era: '1914',
    blurb: 'Timetables, frontier forts and the coal that feeds both.',
    terrainFriction: { road: 0.95, rail: 0.6, river: 1.1, canal: 1.05, sea: 1.3 },
    supplyCapacity: 1.35,
    corpusLabel: 'General staff plans & railway logs',
    frictionTensor: { xx: 0.7, xy: 0.05, yy: 0.85 },
  },
];

export const ERA_CAMPAIGN_BY_ID: Record<string, EraCampaign> = Object.fromEntries(
  ERA_CAMPAIGNS.map((campaign) => [campaign.id, campaign]),
);

export function eraCampaignForScenario(scenarioId: string): EraCampaign | null {
  return ERA_CAMPAIGNS.find((campaign) => campaign.scenarioId === scenarioId) ?? null;
}

/** Cost multiplier for one corridor mode in this era. */
export function eraFriction(campaign: EraCampaign, mode: CorridorMode): number {
  return Math.max(0.05, campaign.terrainFriction[mode] ?? 1);
}

/** Options understood by `supplyReport` for this era. */
export function eraSupplyOptions(campaign: EraCampaign): {
  modeFriction: Record<CorridorMode, number>;
  capacityScale: number;
  corridorFriction: Record<string, number>;
} {
  const scenario = ERA_SCENARIO_BY_ID[campaign.scenarioId];
  const corridorFriction = scenario
    ? corridorFrictionFactors(
        scenario.hubs,
        scenario.corridors,
        FrictionTensor.constant(campaign.frictionTensor),
      )
    : {};
  return {
    modeFriction: campaign.terrainFriction,
    capacityScale: campaign.supplyCapacity,
    corridorFriction,
  };
}

/** Compact tensor label for the switcher UI. */
export function eraTensorLabel(campaign: EraCampaign): string {
  return tensorLabel(campaign.frictionTensor);
}

/** Compact tensor label for the switcher UI. */
export function eraFrictionLabel(campaign: EraCampaign): string {
  return (['road', 'rail', 'river', 'canal', 'sea'] as CorridorMode[])
    .map((mode) => `${mode.slice(0, 2)} ${campaign.terrainFriction[mode].toFixed(2)}`)
    .join(' · ');
}

/** The era scenario records, in switcher order. */
export function eraScenarioRecords() {
  return ERA_CAMPAIGNS.flatMap((campaign) => {
    const scenario = ERA_SCENARIO_BY_ID[campaign.scenarioId];
    return scenario ? [{ campaign, scenario }] : [];
  });
}

export const ERA_SCENARIO_COUNT = ERA_SCENARIOS.length;
