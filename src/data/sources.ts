export type SourceKind = 'primary' | 'ledger' | 'debate';

export interface SourcePosition {
  school: string;
  claim: string;
}

export interface ArchivalSource {
  id: string;
  scenarioId: string;
  kind: SourceKind;
  year: number;
  title: string;
  citation: string;
  excerpt: string;
  context: string;
  positions?: SourcePosition[];
}

export const SOURCE_KIND_LABEL: Record<SourceKind, string> = {
  primary: 'Primary source',
  ledger: 'Ledger artifact',
  debate: 'Historiographical debate',
};

export const SOURCE_KINDS: SourceKind[] = ['primary', 'ledger', 'debate'];

export const ARCHIVAL_SOURCES: ArchivalSource[] = [
  {
    id: 'gt-src-ain',
    scenarioId: 'grand-trunk',
    kind: 'primary',
    year: 1595,
    title: 'The road, measured in kos',
    citation: 'Abul Fazl, Ain-i-Akbari (c. 1595), Mughal administrative gazetteer',
    excerpt:
      'The Sadak-e-Azam runs from the Bengal delta toward Lahore and Kabul. Sarais with wells and orchards stand at regular stages, maintained by imperial grant; caravans pay a light road duty, while the great river ferries collect more.',
    context:
      'The road was a fiscal as much as a military institution: maintenance and toll rights were spread across forts, sarais and crossings.',
  },
  {
    id: 'gt-src-surat',
    scenarioId: 'grand-trunk',
    kind: 'ledger',
    year: 1620,
    title: 'Silver for indigo at Surat',
    citation: 'East India Company factory correspondence and Surat customs records, 1613-1630',
    excerpt:
      'Bullion lands on the western coast before the monsoon; indigo, cotton cloth and saltpetre are booked outward. The interior feeds the port through Burhanpur and Agra, and each crossing takes its fee.',
    context:
      'Early modern trade ran a bullion circuit: silver entered India and goods left, shaping both the trunk road and the port.',
  },
  {
    id: 'gt-src-bernier',
    scenarioId: 'grand-trunk',
    kind: 'primary',
    year: 1668,
    title: 'An insecure road after the imperial wars',
    citation: 'Francois Bernier, Travels in the Mogul Empire (1668)',
    excerpt:
      'The caravan moves as a small army or waits for one. The roads between the great cities are less safe than the sarais, and merchants travel with escorts when they can afford them.',
    context:
      'European travellers describe a road whose security depended on the political health of the empire.',
  },
  {
    id: 'gt-src-debate',
    scenarioId: 'grand-trunk',
    kind: 'debate',
    year: 1983,
    title: 'Was Mughal India a high-level equilibrium?',
    citation: 'Irfan Habib, An Atlas of the Mughal Empire (1982); C. A. Bayly, Rulers, Townsmen and Bazaars (1983)',
    excerpt:
      'One reading sees a mature agrarian economy where population pressed on fixed revenue, so merchants invested in status rather than production. The other sees vigorous commercial towns, credit networks and regional markets that the eighteenth century did not simply destroy.',
    context: 'The debate shapes how much causal weight to give the 1707 political break.',
    positions: [
      {
        school: 'Agrarian constraint',
        claim: 'Revenue demand and population growth absorbed most surplus, limiting productive investment.',
      },
      {
        school: 'Commercialisation',
        claim: 'Town finance, artisan production and long-distance trade generated growth and new regional elites.',
      },
    ],
  },
  {
    id: 'gt-src-settlement',
    scenarioId: 'grand-trunk',
    kind: 'primary',
    year: 1793,
    title: 'Fixing the revenue in perpetuity',
    citation: 'Bengal Permanent Settlement, Cornwallis administration (1793)',
    excerpt:
      'Land revenue is fixed with the zamindars in perpetuity, on the theory that secure property will induce improvement. The cultivator rent, by contrast, remains adjustable.',
    context: 'The settlement tied the fiscal order of the delta to a new landholding class.',
  },
  {
    id: 'p2-src-radcliffe',
    scenarioId: 'partition-1947',
    kind: 'primary',
    year: 1947,
    title: 'The boundary award, published late',
    citation: 'Report of the Boundary Commission (Radcliffe Award), 1947',
    excerpt:
      'The line is drawn through districts, canal systems and railway lines with five weeks of maps and argument. Lahore goes to Pakistan and Amritsar stays in India; the award is published only after both dominions have celebrated independence.',
    context: 'The commission had outdated maps and no agreed principle beyond contiguous Muslim-majority and non-Muslim-majority areas.',
  },
  {
    id: 'p2-src-refugee',
    scenarioId: 'partition-1947',
    kind: 'ledger',
    year: 1948,
    title: 'Movement across the line',
    citation: 'Punjab Boundary Force reports; Indian and Pakistani census and refugee records, 1947-48',
    excerpt:
      'The recorded movement runs to many millions within months, with trains and columns crossing in both directions. The boundary force, a few tens of thousands for a province in upheaval, cannot police the line.',
    context: 'Contemporary counts were incomplete; the records are read for scale and direction rather than exact totals.',
  },
  {
    id: 'p2-src-iwt',
    scenarioId: 'partition-1947',
    kind: 'primary',
    year: 1960,
    title: 'A treaty between rivals',
    citation: 'Indus Waters Treaty, Karachi (1960), Article III allocation',
    excerpt:
      'The eastern rivers are allocated to India and the western to Pakistan, with a transition period and development funds. A Permanent Indus Commission is charged with cooperation and dispute settlement.',
    context: 'The World Bank witnessed a rare durable agreement between the two rivals.',
  },
  {
    id: 'p2-src-debate',
    scenarioId: 'partition-1947',
    kind: 'debate',
    year: 1994,
    title: 'Who made Partition?',
    citation: 'Ayesha Jalal, The Sole Spokesman (1985); Joya Chatterji, Bengal Divided (1994)',
    excerpt:
      'Was partition the outcome of elite bargaining between League, Congress and the British, or of provincial social conflict and mass mobilisation that the leaders could not control?',
    context: 'The answer changes whether 1947 looks like a negotiated settlement or a social rupture.',
    positions: [
      {
        school: 'High politics',
        claim: 'League bargaining and Congress refusal of parity made a divided subcontinent the available solution.',
      },
      {
        school: 'Provincial society',
        claim: 'Bengal and Punjab mobilisation, communal organisation and refugee experience drove the outcome from below.',
      },
    ],
  },
  {
    id: 'c3-src-1991',
    scenarioId: 'corridors-2035',
    kind: 'primary',
    year: 1991,
    title: 'The rupee is devalued',
    citation: 'Government of India budget announcement and RBI exchange-rate records, July 1991',
    excerpt:
      'In two steps the rupee is devalued against major currencies, and import licensing is dismantled over the following months. Gold is airlifted as collateral against the reserve crisis.',
    context: 'The reform is the origin point for the liberalisation branch of this timeline.',
  },
  {
    id: 'c3-src-gq',
    scenarioId: 'corridors-2035',
    kind: 'ledger',
    year: 2012,
    title: 'The Golden Quadrilateral ledger',
    citation: 'National Highways Authority of India project reports, 2001-2012',
    excerpt:
      'The quadrilateral and its north-south corridors are four-laned in phases, tendered to private contractors. The network becomes the backbone of highway freight and the template for later corridor policy.',
    context: 'Project reports record length, cost and completion dates rather than economic effects, which are modelled separately.',
  },
  {
    id: 'c3-src-debate',
    scenarioId: 'corridors-2035',
    kind: 'debate',
    year: 2005,
    title: 'Infrastructure first or services first?',
    citation: 'Dani Rodrik and Arvind Subramanian (2005); Government of India logistics policy papers',
    excerpt:
      'Indian growth is attributed alternately to services-led productivity and to the slow build-out of hard infrastructure. The counterfactual matters: would faster roads have produced more manufacturing?',
    context: 'The corridor decisions in this scenario are tests of that question.',
    positions: [
      {
        school: 'Services-led',
        claim: 'Growth came from services and skill-intensive sectors that escaped infrastructure bottlenecks.',
      },
      {
        school: 'Infrastructure constraint',
        claim: 'Ports, power and roads cap manufacturing; corridor investment is the binding complement.',
      },
    ],
  },
  {
    id: 'sb-src-method',
    scenarioId: 'sandbox',
    kind: 'primary',
    year: 2025,
    title: 'A ledger without a past',
    citation: 'Chronicle · Atlas sandbox model documentation',
    excerpt:
      'Every hub, corridor and figure in this timeline is invented or user-drawn. The simulator holds no historical claim; only the mechanics of the models are real.',
    context: 'Simulation figures are fictional and should never be read as historical statistics.',
  },
];

export function sourcesForScenario(scenarioId: string): ArchivalSource[] {
  return ARCHIVAL_SOURCES.filter((source) => source.scenarioId === scenarioId);
}
