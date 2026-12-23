import { describe, expect, it } from 'vitest';
import { LOCALES, localeFromParam, missingKeys, translate } from './index';

describe('i18n dictionaries', () => {
  it('has zero missing keys in every supported locale', () => {
    for (const locale of LOCALES) {
      expect(missingKeys(locale), locale).toEqual([]);
    }
  });

  it('translates known keys and falls back to English', () => {
    expect(translate('en', 'provenance.live')).toBe('Live Synthesis');
    expect(translate('hi', 'provenance.live')).not.toBe('Live Synthesis');
    expect(translate('hi', 'provenance.live').trim().length).toBeGreaterThan(0);
  });

  it('sanitises locale parameters', () => {
    expect(localeFromParam('hi')).toBe('hi');
    expect(localeFromParam('en')).toBe('en');
    expect(localeFromParam('fr')).toBe('en');
    expect(localeFromParam(null)).toBe('en');
    expect(localeFromParam('../../etc')).toBe('en');
  });
});
