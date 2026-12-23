/**
 * Minimal typed i18n for the Phase 5 surfaces (polity inspector,
 * counterfactual controls, provenance badges and the oracle locale hint).
 *
 * English is the reference dictionary: every locale must define every key
 * (enforced by i18n.test.ts). Legacy labels are still English-only, so the
 * supported locale list is deliberately small rather than claiming a fully
 * translated interface.
 */

export const LOCALES = ['en', 'hi', 'es', 'fr', 'ar'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';
export const RTL_LOCALES: ReadonlySet<Locale> = new Set<Locale>(['ar']);

export function directionFor(locale: Locale): 'ltr' | 'rtl' {
  return RTL_LOCALES.has(locale) ? 'rtl' : 'ltr';
}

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
  'counterfactual.restoreEdge': 'Restore',
  'counterfactual.severed': 'Severed',
  'counterfactual.orphaned': 'Orphaned cascade',
  'counterfactual.lostSupport': 'Outcomes losing causal support',
  'counterfactual.betweennessShift': 'Betweenness shift',
  'counterfactual.criticality': 'Bridge criticality',
  'counterfactual.trace': 'Trace on map',
  'shockwave.title': 'Shockwave ripple',
  'shockwave.seed': 'Seed event',
  'shockwave.trace': 'Trace ripple',
  'shockwave.amplitude': 'Amplitude',
  'shockwave.secondSeed': 'Second event',
  'shockwave.combined': 'Combined amplitude',
  'shockwave.chokepoints': 'Trade choke points',
  'shockwave.bottleneck': 'Bottleneck capacity',
  'polity.succession': 'Succession',
  'polity.predecessor': 'predecessor',
  'polity.current': 'current',
  'polity.successor': 'successor',
  'polity.borderChanges': 'Border changes since the previous era',
  'polity.emerged': 'new',
  'polity.dissolved': 'gone',
  'polity.frontier': 'contested frontier',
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
  'counterfactual.restoreEdge': 'पुनर्स्थापित करें',
  'counterfactual.severed': 'कटा हुआ',
  'counterfactual.orphaned': 'अनाथ शृंखला',
  'counterfactual.lostSupport': 'कारण-समर्थन खोने वाले परिणाम',
  'counterfactual.betweennessShift': 'मध्यस्थता परिवर्तन',
  'counterfactual.criticality': 'सेतु गंभीरता',
  'counterfactual.trace': 'मानचित्र पर अनुसरण करें',
  'shockwave.title': 'आघात-तरंग प्रसार',
  'shockwave.seed': 'बीज घटना',
  'shockwave.trace': 'तरंग का अनुसरण करें',
  'shockwave.amplitude': 'आयाम',
  'shockwave.secondSeed': 'दूसरी घटना',
  'shockwave.combined': 'संयुक्त आयाम',
  'shockwave.chokepoints': 'व्यापार की संकीर्णताएँ',
  'shockwave.bottleneck': 'सीमित क्षमता',
  'polity.succession': 'उत्तराधिकार',
  'polity.predecessor': 'पूर्ववर्ती',
  'polity.current': 'वर्तमान',
  'polity.successor': 'उत्तरवर्ती',
  'polity.borderChanges': 'पिछले युग से सीमा परिवर्तन',
  'polity.emerged': 'नए',
  'polity.dissolved': 'समाप्त',
  'polity.frontier': 'विवादित सीमांत',
  'oracle.locale': 'उत्तर दें',
};

const ES: Record<MessageKey, string> = {
  'provenance.live': 'Síntesis en vivo',
  'provenance.archiveFallback': 'Respaldo documental fundamentado',
  'provenance.deterministic': 'Archivo determinista',
  'polity.inspector': 'Inspector de soberanías',
  'polity.close': 'Cerrar inspector de soberanías',
  'polity.overlapping': 'Reclamaciones superpuestas',
  'polity.precision': 'Precisión fronteriza',
  'polity.noMatch': 'Ninguna soberanía coincidente',
  'polity.contemporaneous': 'Contemporáneo',
  'polity.coordinate': 'Coordenada seleccionada',
  'polity.relation.self': 'soberanía',
  'polity.relation.suzerain': 'suzerano',
  'polity.relation.partOf': 'parte de',
  'counterfactual.title': 'Perturbaciones contrafactuales',
  'counterfactual.sever': 'Cortar',
  'counterfactual.restore': 'Restaurar todo',
  'counterfactual.restoreEdge': 'Restaurar',
  'counterfactual.severed': 'Cortado',
  'counterfactual.orphaned': 'Cascada huérfana',
  'counterfactual.lostSupport': 'Resultados que pierden respaldo causal',
  'counterfactual.betweennessShift': 'Cambio de intermediación',
  'counterfactual.criticality': 'Criticidad de puente',
  'counterfactual.trace': 'Trazar en el mapa',
  'shockwave.title': 'Onda de choque',
  'shockwave.seed': 'Evento semilla',
  'shockwave.trace': 'Trazar la onda',
  'shockwave.amplitude': 'Amplitud',
  'shockwave.secondSeed': 'Segundo evento',
  'shockwave.combined': 'Amplitud combinada',
  'shockwave.chokepoints': 'Cuellos de botella comerciales',
  'shockwave.bottleneck': 'Capacidad limitante',
  'polity.succession': 'Sucesión',
  'polity.predecessor': 'predecesor',
  'polity.current': 'actual',
  'polity.successor': 'sucesor',
  'polity.borderChanges': 'Cambios fronterizos desde la era anterior',
  'polity.emerged': 'nuevos',
  'polity.dissolved': 'desaparecidos',
  'polity.frontier': 'frontera disputada',
  'oracle.locale': 'Responder en',
};

const FR: Record<MessageKey, string> = {
  'provenance.live': 'Synthèse en direct',
  'provenance.archiveFallback': 'Repli sur les archives ancrées',
  'provenance.deterministic': 'Archive déterministe',
  'polity.inspector': "Inspecteur des entités politiques",
  'polity.close': "Fermer l'inspecteur",
  'polity.overlapping': 'Revendications superposées',
  'polity.precision': 'Précision frontalière',
  'polity.noMatch': 'Aucune entité correspondante',
  'polity.contemporaneous': 'Contemporain',
  'polity.coordinate': 'Coordonnée sélectionnée',
  'polity.relation.self': 'entité',
  'polity.relation.suzerain': 'suzerain',
  'polity.relation.partOf': 'partie de',
  'counterfactual.title': 'Perturbations contrefactuelles',
  'counterfactual.sever': 'Couper',
  'counterfactual.restore': 'Tout restaurer',
  'counterfactual.restoreEdge': 'Restaurer',
  'counterfactual.severed': 'Coupé',
  'counterfactual.orphaned': 'Cascade orpheline',
  'counterfactual.lostSupport': 'Conséquences perdant leur appui causal',
  'counterfactual.betweennessShift': "Variation d'intermédiarité",
  'counterfactual.criticality': 'Criticité de pont',
  'counterfactual.trace': 'Tracer sur la carte',
  'shockwave.title': 'Onde de choc',
  'shockwave.seed': 'Événement source',
  'shockwave.trace': "Tracer l'onde",
  'shockwave.amplitude': 'Amplitude',
  'shockwave.secondSeed': 'Deuxième événement',
  'shockwave.combined': 'Amplitude combinée',
  'shockwave.chokepoints': 'Goulots d’étranglement commerciaux',
  'shockwave.bottleneck': 'Capacité limitante',
  'polity.succession': 'Succession',
  'polity.predecessor': 'prédécesseur',
  'polity.current': 'actuel',
  'polity.successor': 'successeur',
  'polity.borderChanges': 'Changements de frontières depuis l’ère précédente',
  'polity.emerged': 'nouveaux',
  'polity.dissolved': 'disparus',
  'polity.frontier': 'frontière disputée',
  'oracle.locale': 'Répondre en',
};

const AR: Record<MessageKey, string> = {
  'provenance.live': 'تركيب مباشر',
  'provenance.archiveFallback': 'رجوع إلى الأرشيف الموثق',
  'provenance.deterministic': 'أرشيف حتمي',
  'polity.inspector': 'مفتش الكيانات السياسية',
  'polity.close': 'إغلاق المفتش',
  'polity.overlapping': 'مطالبات متداخلة',
  'polity.precision': 'دقة الحدود',
  'polity.noMatch': 'لا يوجد كيان مطابق',
  'polity.contemporaneous': 'معاصر',
  'polity.coordinate': 'الإحداثيات المحددة',
  'polity.relation.self': 'كيان',
  'polity.relation.suzerain': 'دولة حماية',
  'polity.relation.partOf': 'جزء من',
  'counterfactual.title': 'اضطرابات مضادة للواقع',
  'counterfactual.sever': 'قطع',
  'counterfactual.restore': 'استعادة الكل',
  'counterfactual.restoreEdge': 'استعادة',
  'counterfactual.severed': 'مقطوع',
  'counterfactual.orphaned': 'تسلسل يتيم',
  'counterfactual.lostSupport': 'نتائج تفقد الدعم السببي',
  'counterfactual.betweennessShift': 'تحول الوساطة',
  'counterfactual.criticality': 'أهمية الجسر',
  'counterfactual.trace': 'تتبع على الخريطة',
  'shockwave.title': 'انتشار موجة الصدمة',
  'shockwave.seed': 'حدث البداية',
  'shockwave.trace': 'تتبع الموجة',
  'shockwave.amplitude': 'السعة',
  'shockwave.secondSeed': 'الحدث الثاني',
  'shockwave.combined': 'السعة المدمجة',
  'shockwave.chokepoints': 'نقاط اختناق التجارة',
  'shockwave.bottleneck': 'السعة المحدِثة',
  'polity.succession': 'التعاقب',
  'polity.predecessor': 'السابق',
  'polity.current': 'الحالي',
  'polity.successor': 'اللاحق',
  'polity.borderChanges': 'تغيرات الحدود منذ الحقبة السابقة',
  'polity.emerged': 'جديدة',
  'polity.dissolved': 'زالت',
  'polity.frontier': 'حدود متنازع عليها',
  'oracle.locale': 'أجب بـ',
};

const DICTIONARIES: Record<Locale, Record<MessageKey, string>> = { en: EN, hi: HI, es: ES, fr: FR, ar: AR };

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
