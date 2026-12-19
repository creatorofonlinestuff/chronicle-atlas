import type { DecisionChoice } from '../data/types';

export interface ShareState {
  s: string;
  y: number;
  p: [string, string][];
}

function bytesToB64(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64ToBytes(str: string): Uint8Array {
  const norm = str.replace(/-/g, '+').replace(/_/g, '/');
  const padded = norm + '='.repeat((4 - (norm.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function encodeState(scenarioId: string, year: number, choices: DecisionChoice[]): string {
  const state: ShareState = {
    s: scenarioId,
    y: year,
    p: choices.map((c) => [c.decisionId, c.optionId]),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(state));
  return bytesToB64(bytes);
}

export function decodeState(encoded: string): ShareState | null {
  try {
    const json = new TextDecoder().decode(b64ToBytes(encoded));
    const parsed = JSON.parse(json) as ShareState;
    if (!parsed || typeof parsed.s !== 'string' || typeof parsed.y !== 'number' || !Array.isArray(parsed.p)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function shareUrl(scenarioId: string, year: number, choices: DecisionChoice[]): string {
  const base = typeof location !== 'undefined' ? `${location.origin}${location.pathname}` : '';
  return `${base}#s=${encodeState(scenarioId, year, choices)}`;
}

export function parseHash(hash: string): ShareState | null {
  const clean = hash.replace(/^#/, '');
  const params = new URLSearchParams(clean);
  const s = params.get('s');
  return s ? decodeState(s) : null;
}

export function choicesFromShare(state: ShareState): DecisionChoice[] {
  return state.p.map(([decisionId, optionId]) => ({ decisionId, optionId }));
}
