/**
 * Minimal typed i18n for the Phase 5 surfaces (polity inspector,
 * counterfactual controls, provenance badges and the oracle locale hint).
 *
 * English is the reference dictionary: every locale must define every key
 * (enforced by i18n.test.ts). Legacy labels are still English-only, so the
 * supported locale list is deliberately small rather than claiming a fully
 * translated interface.
 */

export const LOCALES = ['en', 'hi'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

const EN = {
  'provenance.live': 'Live Synthesis',
  'provenance.archiveFallback': 'Grounded Archive Fallback',
  'provenance.deterministic': 'Deterministic Archive',
  'polity.inspector': 'Polity inspector',
  'polity.close': 'Close polity inspector',
  'polity.overlapping': 'Overlapping claims',
  'polity.precision': 'Border precision',
  'polity.noMatch': 'No matching polity',
  'polity.contemporaneous': 'Contemporaneous',
  'polity.coordinate': 'Selected coordinate',
  'polity.relation.self': 'polity',
  'polity.relation.suzerain': 'suzerain',
  'polity.relation.partOf': 'part of',
  'counterfactual.title': 'Counterfactual perturbations',
  'counterfactual.sever': 'Sever',
  'counterfactual.restore': 'Restore all',
  'counterfactual.severed': 'Severed',
  'counterfactual.orphaned': 'Orphaned cascade',
  'counterfactual.lostSupport': 'Outcomes losing causal support',
  'counterfactual.betweennessShift': 'Betweenness shift',
  'counterfactual.criticality': 'Bridge criticality',
  'counterfactual.trace': 'Trace on map',
  'oracle.locale': 'Answer in',
} as const;

export type MessageKey = keyof typeof EN;

const HI: Record<MessageKey, string> = {
  'provenance.live': 'सक्रिय संश्लेषण',
  'provenance.archiveFallback': 'अभिलेख-आधारित विकल्प',
  'provenance.deterministic': 'निर्धारक अभिलेख',
  'polity.inspector': 'राज्य निरीक्षक',
  'polity.close': 'राज्य निरीक्षक बंद करें',
  'polity.overlapping': 'अतिव्यापी दावे',
  'polity.precision': 'सीमा परिशुद्धता',
  'polity.noMatch': 'कोई मेल खाता राज्य नहीं',
  'polity.contemporaneous': 'समकालीन',
  'polity.coordinate': 'चयनित निर्देशांक',
  'polity.relation.self': 'राज्य',
  'polity.relation.suzerain': 'अधिसत्ता',
  'polity.relation.partOf': 'का भाग',
  'counterfactual.title': 'प्रति-तथ्यात्मक परिवर्तन',
  'counterfactual.sever': 'काटें',
  'counterfactual.restore': 'सब पुनर्स्थापित करें',
  'counterfactual.severed': 'कटा हुआ',
  'counterfactual.orphaned': 'अनाथ शृंखला',
  'counterfactual.lostSupport': 'कारण-समर्थन खोने वाले परिणाम',
  'counterfactual.betweennessShift': 'मध्यस्थता परिवर्तन',
  'counterfactual.criticality': 'सेतु गंभीरता',
  'counterfactual.trace': 'मानचित्र पर अनुसरण करें',
  'oracle.locale': 'उत्तर दें',
};

const DICTIONARIES: Record<Locale, Record<MessageKey, string>> = { en: EN, hi: HI };

export function translate(locale: Locale, key: MessageKey): string {
  return DICTIONARIES[locale]?.[key] ?? EN[key];
}

/** Sanitise a URL or header value into a supported locale. */
export function localeFromParam(value: string | null | undefined): Locale {
  return (LOCALES as readonly string[]).includes(value ?? '') ? (value as Locale) : DEFAULT_LOCALE;
}

/** Keys that are missing or blank in a locale, used by the completeness test. */
export function missingKeys(locale: Locale): MessageKey[] {
  const dictionary = DICTIONARIES[locale] ?? {};
  return (Object.keys(EN) as MessageKey[]).filter((key) => !dictionary[key]?.trim());
}
