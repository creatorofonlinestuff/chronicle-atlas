import { describe, expect, it } from 'vitest';
import { ERA_SCENARIO_BY_ID } from '../data/eraScenarios';
import {
  ERA_CAMPAIGNS,
  ERA_CAMPAIGN_BY_ID,
  ERA_SCENARIO_COUNT,
  eraCampaignForScenario,
  eraFriction,
  eraFrictionLabel,
  eraScenarioRecords,
  eraSupplyOptions,
} from './eraCampaigns';

describe('era campaigns', () => {
  it('registers three campaigns bound to era scenarios', () => {
    expect(ERA_CAMPAIGNS).toHaveLength(3);
    expect(ERA_SCENARIO_COUNT).toBe(3);
    for (const campaign of ERA_CAMPAIGNS) {
      expect(ERA_CAMPAIGN_BY_ID[campaign.id]).toBe(campaign);
      expect(ERA_SCENARIO_BY_ID[campaign.scenarioId]).toBeDefined();
      expect(eraCampaignForScenario(campaign.scenarioId)).toBe(campaign);
      expect(campaign.corpusLabel.length).toBeGreaterThan(0);
    }
    expect(eraCampaignForScenario('grand-trunk')).toBeNull();
    expect(eraCampaignForScenario('missing')).toBeNull();
  });

  it('has distinct friction tensors and supply capacities', () => {
    expect(new Set(ERA_CAMPAIGNS.map((campaign) => JSON.stringify(campaign.terrainFriction))).size).toBe(3);
    expect(new Set(ERA_CAMPAIGNS.map((campaign) => campaign.supplyCapacity)).size).toBe(3);
    for (const campaign of ERA_CAMPAIGNS) {
      for (const mode of ['road', 'rail', 'river', 'canal', 'sea'] as const) {
        expect(campaign.terrainFriction[mode]).toBeGreaterThan(0);
      }
      expect(campaign.supplyCapacity).toBeGreaterThan(0);
    }
    // Rail mobilization is the most rail-efficient era; the Deccan the least supplied.
    expect(eraFriction(ERA_CAMPAIGN_BY_ID['rail-1914'], 'rail')).toBeLessThan(
      eraFriction(ERA_CAMPAIGN_BY_ID['mughal-1560'], 'rail'),
    );
    expect(ERA_CAMPAIGN_BY_ID['deccan-1760'].supplyCapacity).toBeLessThan(
      ERA_CAMPAIGN_BY_ID['rail-1914'].supplyCapacity,
    );
  });

  it('exposes supply options and readable labels', () => {
    const campaign = ERA_CAMPAIGN_BY_ID['deccan-1760'];
    const options = eraSupplyOptions(campaign);
    expect(options.capacityScale).toBe(campaign.supplyCapacity);
    expect(options.modeFriction).toBe(campaign.terrainFriction);
    expect(eraFrictionLabel(campaign)).toContain('ro 1.25');
    expect(eraFrictionLabel(campaign)).toContain('ri 0.75');
    expect(eraScenarioRecords()).toHaveLength(3);
  });
});
