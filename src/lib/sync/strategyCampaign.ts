/**
 * Persistence glue for the grand-strategy state. Stored strategy snapshots are
 * validated field by field before they are trusted (see AGENTS.md), and the
 * durable backend (IndexedDB in browsers) is mirrored in the background while
 * the synchronous localStorage copy provides boot-time restore.
 */

import { MAX_POLICY_LEVEL, POLICY_LEVERS, type PolicyLever, type StrategyState, type StrategyTurn } from '../../sim/strategy';
import {
  CampaignStore,
  fallbackBackend,
  openCampaignBackend,
  readField,
  setField,
} from './campaignStore';

export const STRATEGY_CAMPAIGN_FIELD = 'strategy';

export function strategyCampaignKey(scenarioId: string): string {
  return `strategy:${scenarioId}`;
}

export function createStrategyCampaign(scenarioId: string, actor = 'studio'): CampaignStore {
  return new CampaignStore(fallbackBackend(), strategyCampaignKey(scenarioId), actor);
}

const isObj = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isNum = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isStr = (value: unknown): value is string => typeof value === 'string';

const LEVER_IDS = new Set<string>(POLICY_LEVERS.map((lever) => lever.id));

function parseTurn(value: unknown, index: number): StrategyTurn | null {
  if (!isObj(value)) return null;
  if (!isNum(value.index) || value.index !== index) return null;
  if (!isNum(value.year) || !isNum(value.trade) || !isNum(value.predation)) return null;
  if (!isNum(value.psi) || value.psi < 0 || value.psi > 1) return null;
  if (!isNum(value.prosperity)) return null;
  if (!isNum(value.flowEntropy) || value.flowEntropy < 0 || value.flowEntropy > 1) return null;
  if (!isNum(value.concentration) || value.concentration < 0 || value.concentration > 1) return null;
  if (value.policy !== null && (!isStr(value.policy) || !LEVER_IDS.has(value.policy))) return null;
  return {
    index,
    year: Math.round(value.year),
    policy: value.policy as PolicyLever | null,
    trade: value.trade,
    predation: value.predation,
    psi: value.psi,
    prosperity: Math.round(value.prosperity),
    flowEntropy: value.flowEntropy,
    concentration: value.concentration,
  };
}

/** Strictly validate a persisted strategy snapshot; returns a fresh object. */
export function parseStoredStrategy(value: unknown, scenarioId: string): StrategyState | null {
  if (!isObj(value) || value.scenarioId !== scenarioId) return null;
  if (!isNum(value.turn) || !Number.isInteger(value.turn) || value.turn < 0) return null;
  if (!isNum(value.year)) return null;
  if (!isNum(value.psi) || value.psi < 0 || value.psi > 1) return null;
  if (typeof value.done !== 'boolean') return null;
  if (!isObj(value.ecology) || !isNum(value.ecology.trade) || value.ecology.trade <= 0) return null;
  if (!isNum(value.ecology.predation) || value.ecology.predation < 0) return null;
  if (!isObj(value.policies)) return null;
  const policies = {} as Record<PolicyLever, number>;
  for (const lever of POLICY_LEVERS) {
    const level = value.policies[lever.id];
    if (!isNum(level) || !Number.isInteger(level) || level < 0 || level > MAX_POLICY_LEVEL) return null;
    policies[lever.id] = level;
  }
  if (!Array.isArray(value.flow) || value.flow.length > 400) return null;
  const flow: { hubId: string; share: number }[] = [];
  for (const entry of value.flow) {
    if (!isObj(entry) || !isStr(entry.hubId) || !isNum(entry.share) || entry.share < 0) return null;
    flow.push({ hubId: entry.hubId.slice(0, 80), share: entry.share });
  }
  if (!Array.isArray(value.history) || value.history.length > 600) return null;
  const history: StrategyTurn[] = [];
  for (let index = 0; index < value.history.length; index++) {
    const turn = parseTurn(value.history[index], index);
    if (!turn) return null;
    history.push(turn);
  }
  return {
    scenarioId,
    turn: value.turn,
    year: Math.round(value.year),
    policies,
    ecology: { trade: value.ecology.trade, predation: value.ecology.predation },
    psi: value.psi,
    flow,
    history,
    done: value.done,
  };
}

/** Boot-time restore from the synchronous backend. */
export function restoreStrategy(scenarioId: string): StrategyState | null {
  const store = createStrategyCampaign(scenarioId);
  const doc = store.restoreSync();
  if (!doc) return null;
  return parseStoredStrategy(readField(doc, STRATEGY_CAMPAIGN_FIELD), scenarioId);
}

export async function persistStrategy(store: CampaignStore, state: StrategyState): Promise<void> {
  // Merge the stored replica first so the new register's timestamp exceeds
  // every persisted one; otherwise an old snapshot would win the LWW join.
  store.restoreSync();
  await store.mutate((doc) => setField(doc, STRATEGY_CAMPAIGN_FIELD, state));
}

let durableBackend: Promise<Awaited<ReturnType<typeof openCampaignBackend>>> | null = null;

function durableTransport() {
  durableBackend ??= openCampaignBackend();
  return durableBackend;
}

/**
 * Mirror the snapshot into the durable backend when it is not the synchronous
 * one (IndexedDB in browsers). Best effort: failures never block the studio.
 */
export async function mirrorStrategy(scenarioId: string, state: StrategyState): Promise<void> {
  const backend = await durableTransport();
  if (backend.kind === 'localstorage') return;
  const store = new CampaignStore(backend, strategyCampaignKey(scenarioId), 'studio');
  await store.load();
  await persistStrategy(store, state);
}
