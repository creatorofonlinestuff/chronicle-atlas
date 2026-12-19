import { describe, expect, it } from 'vitest';
import type { DecisionChoice } from '../data/types';
import { choicesFromShare, decodeState, encodeState, parseHash, shareUrl } from './encode';

const choices: DecisionChoice[] = [
  { decisionId: 'gt-d1560', optionId: 'gt-d1560-qila' },
  { decisionId: 'gt-d1600', optionId: 'gt-d1600-rivers' },
];

describe('share-link state codec', () => {
  it('round-trips a branch state', () => {
    const encoded = encodeState('grand-trunk', 1740, choices);
    const decoded = decodeState(encoded);
    expect(decoded?.s).toBe('grand-trunk');
    expect(decoded?.y).toBe(1740);
    expect(choicesFromShare(decoded!)).toEqual(choices);
  });

  it('is URL-safe', () => {
    const encoded = encodeState('partition-1947', 1965, choices);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('parses a hash fragment', () => {
    const encoded = encodeState('sandbox', 2050, []);
    const parsed = parseHash(`#s=${encoded}`);
    expect(parsed?.s).toBe('sandbox');
    expect(parsed?.p).toEqual([]);
  });

  it('rejects malformed input', () => {
    expect(decodeState('not-base64-$$$')).toBeNull();
    expect(parseHash('')).toBeNull();
  });

  it('builds a share URL containing the encoded state', () => {
    const url = shareUrl('grand-trunk', 1800, choices);
    expect(url).toContain('#s=');
    expect(url).toContain(encodeState('grand-trunk', 1800, choices));
  });
});
