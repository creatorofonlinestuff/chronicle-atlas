import { describe, expect, it } from 'vitest';
import { LOCALES, directionFor, localeFromParam, missingKeys, translate } from './index';

describe('i18n dictionaries', () => {
  it('has zero missing keys in every supported locale', () => {
    for (const locale of LOCALES) {
      expect(missingKeys(locale), locale).toEqual([]);
    }
  });

  it('declares RTL only for Arabic', () => {
    expect(LOCALES.map((locale) => directionFor(locale))).toEqual(['ltr', 'ltr', 'ltr', 'ltr', 'rtl']);
  });

  it('translates known keys and falls back to English', () => {
    expect(translate('en', 'provenance.live')).toBe('Live Synthesis');
    for (const locale of ['hi', 'es', 'fr', 'ar'] as const) {
      expect(translate(locale, 'provenance.live'), locale).not.toBe('Live Synthesis');
      expect(translate(locale, 'provenance.live').trim().length, locale).toBeGreaterThan(0);
    }
  });

  it('sanitises locale parameters', () => {
    expect(localeFromParam('hi')).toBe('hi');
    expect(localeFromParam('ar')).toBe('ar');
    expect(localeFromParam('en')).toBe('en');
    expect(localeFromParam('de')).toBe('en');
    expect(localeFromParam(null)).toBe('en');
    expect(localeFromParam('../../etc')).toBe('en');
  });
});
