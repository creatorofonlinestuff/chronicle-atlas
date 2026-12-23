import { describe, expect, it } from 'vitest';
import { encodeDeepLink, mergeDeepLink, parseDeepLink, type DeepLinkBounds } from './deepLink';

const bounds: DeepLinkBounds = {
  caseIds: new Set(['plassey', 'meiji', 'muziris-trade', 'zhang-qian']),
  minYear: -2600,
  maxYear: 1991,
};

describe('shareable deep links', () => {
  it('parses a valid link', () => {
    expect(parseDeepLink('?a=plassey&b=meiji&year=1757&edges=TRIGGERED,TRADE_LINKED&lang=hi&lon=88.36&lat=22.57&zoom=6.5', bounds)).toEqual({
      year: 1757,
      a: 'plassey',
      b: 'meiji',
      edges: ['TRIGGERED', 'TRADE_LINKED'],
      lang: 'hi',
      camera: { lon: 88.36, lat: 22.57, zoom: 6.5 },
    });
  });

  it('drops unsupported locales and canonicalises the default', () => {
    expect(parseDeepLink('?lang=de', bounds)).toEqual({});
    expect(parseDeepLink('?lang=fr', bounds)).toEqual({ lang: 'fr' });
    expect(encodeDeepLink({ lang: 'en' })).toBe('');
    expect(encodeDeepLink({ lang: 'hi' })).toBe('lang=hi');
  });

  it('round-trips severed edges and both shockwave seeds', () => {
    const state = parseDeepLink(
      '?a=plassey&severed=TRIGGERED:plassey->meiji,TRIGGERED:plassey->meiji,bogus,TRADE_LINKED:a->b&shock=meiji&shock2=plassey',
      bounds,
    );
    expect(state.severed).toEqual(['TRIGGERED:plassey->meiji', 'TRADE_LINKED:a->b']);
    expect(state.shock).toBe('meiji');
    expect(state.shock2).toBe('plassey');
    expect(parseDeepLink(encodeDeepLink(state), bounds)).toEqual(state);
    expect(parseDeepLink('?shock=not-a-case', bounds)).toEqual({});
    expect(parseDeepLink('?severed=not-a-key', bounds)).toEqual({});
    // A second seed without a primary, or equal to it, is dropped.
    expect(parseDeepLink('?shock2=meiji', bounds)).toEqual({});
    expect(parseDeepLink('?shock=meiji&shock2=meiji', bounds)).toEqual({ shock: 'meiji' });
  });

  it('drops unknown case ids and a partner without a selection', () => {
    expect(parseDeepLink('?a=not-a-case&b=meiji', bounds)).toEqual({});
    expect(parseDeepLink('?b=meiji', bounds)).toEqual({});
    expect(parseDeepLink('?a=plassey&b=plassey', bounds)).toEqual({ a: 'plassey' });
  });

  it('clamps numeric parameters into their valid ranges', () => {
    expect(parseDeepLink('?year=-99999&lon=-999&lat=999&zoom=99', bounds)).toEqual({
      year: -2600,
      camera: { lon: -180, lat: 90, zoom: 18 },
    });
    expect(parseDeepLink('?year=99999', bounds)).toEqual({ year: 1991 });
  });

  it('sanitises malformed parameters instead of trusting them', () => {
    expect(
      parseDeepLink('?year=abc&a=&b=zhang-qian&edges=triggered,BOGUS,triggered&lon=NaN&lat=12&zoom=-4', bounds),
    ).toEqual({ edges: ['TRIGGERED'], camera: undefined });
    expect(parseDeepLink('?edges=BOGUS&lon=10&lat=10&zoom=x', bounds)).toEqual({
      camera: { lon: 10, lat: 10, zoom: 2 },
    });
  });

  it('round-trips through encode and parse', () => {
    const state = parseDeepLink('?a=plassey&b=meiji&year=1757&edges=TRIGGERED&lon=88.364&lat=22.573&zoom=6.25', bounds);
    const encoded = encodeDeepLink(state);
    expect(parseDeepLink(encoded, bounds)).toEqual(state);
    expect(encodeDeepLink(parseDeepLink(encoded, bounds))).toBe(encoded);
  });

  it('omits the default edge set and preserves unknown parameters', () => {
    const merged = mergeDeepLink('?stress=2000&utm=keep', {
      year: 1757,
      a: 'plassey',
      camera: { lon: 88.3639, lat: 22.5726, zoom: 6.25 },
    });
    const params = new URLSearchParams(merged);
    expect(params.get('stress')).toBe('2000');
    expect(params.get('utm')).toBe('keep');
    expect(params.get('edges')).toBeNull();
    expect(params.get('year')).toBe('1757');
    expect(params.get('a')).toBe('plassey');
    expect(params.get('lon')).toBe('88.364');
    const rewritten = mergeDeepLink(merged, {});
    const cleared = new URLSearchParams(rewritten);
    expect(cleared.get('stress')).toBe('2000');
    expect(cleared.get('a')).toBeNull();
    expect(cleared.get('year')).toBeNull();
    expect(cleared.get('lon')).toBeNull();
  });
});
