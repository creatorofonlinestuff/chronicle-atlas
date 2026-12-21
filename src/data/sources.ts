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
  {
    id: 'em-src-ain',
    scenarioId: 'era-mughal-1560',
    kind: 'primary',
    year: 1595,
    title: 'The mansabdars of the Rajputana road',
    citation: 'Abul Fazl, Ain-i-Akbari (c. 1595) and Akbarnama',
    excerpt:
      'The imperial registers list Rajput commanders alongside Central Asian nobles, each with a rank, a horse contingent and a jagir. Forts at Amber, Ajmer and Gwalior appear as posts on a single revenue and courier circuit rather than as separate frontiers.',
    context: 'Administrative integration followed military success; the registers record service, not sovereignty.',
  },
  {
    id: 'em-src-chittor',
    scenarioId: 'era-mughal-1560',
    kind: 'ledger',
    year: 1568,
    title: 'Stores for a hill siege',
    citation: 'Akbarnama campaign accounts; Jadunath Sarkar, A History of Jaipur (1984)',
    excerpt:
      'The siege ledgers count powder, shot, grain and sappers by the week. Mines and batteries consume more of the train than the marching army, and the valley below the fort is stripped to feed it.',
    context: 'Gunpowder sieges were logistics problems as much as engineering ones.',
  },
  {
    id: 'em-src-debate',
    scenarioId: 'era-mughal-1560',
    kind: 'debate',
    year: 1990,
    title: 'Alliance or subjugation?',
    citation: 'Dirk Kolff, Naukar, Rajput and Sepoy (1990); Norman Ziegler on Rajput courts',
    excerpt:
      'One reading stresses negotiated service: Rajput houses kept their rituals and domains while supplying troops. Another stresses coercion and the slow loss of independent war-making. The evidence of marriage alliances is read differently by each.',
    context: 'This affects how the Amber alliance should be priced against a siege option.',
    positions: [
      {
        school: 'Negotiated service',
        claim: 'Rajput houses bargained their way into imperial service and kept domestic authority.',
      },
      {
        school: 'Coercive incorporation',
        claim: 'Military pressure and revenue demands reduced independent Rajput power despite ceremonial concessions.',
      },
    ],
  },
  {
    id: 'dc-src-daptar',
    scenarioId: 'era-deccan-1760',
    kind: 'ledger',
    year: 1761,
    title: 'The ledger of the northern march',
    citation: 'Peshwa Daftar correspondence, Pune Archives, 1760-61; Seema Alavi, The Eighteenth Century in India (2008)',
    excerpt:
      'The accounts book horse, grain, fodder and advances to sardars as the grand army moves north. Remittances from Deccan mahals are pledged against future revenue, while the Pune pay office records a growing shortfall between the march and the monsoon harvest.',
    context: 'The military disaster is visible in the accounts before it is visible on the battlefield.',
  },
  {
    id: 'dc-src-bakhar',
    scenarioId: 'era-deccan-1760',
    kind: 'primary',
    year: 1767,
    title: 'Rights on the Godavari ghats',
    citation: 'Bhausahebanchi Bakhar; Stewart Gordon, The Marathas (1993)',
    excerpt:
      'The bakhar describes revenue rights, ghat transit dues and village-level claims as the substance of Deccan politics. A confederacy is a set of households with shares rather than a single treasury, and each household weighs a campaign against its own books.',
    context: 'This explains why coalition members defect when their share of the cost is not matched by the treaty.',
  },
  {
    id: 'dc-src-debate',
    scenarioId: 'era-deccan-1760',
    kind: 'debate',
    year: 2000,
    title: 'Fiscal machine or balanced confederacy?',
    citation: 'Stewart Gordon, The Marathas (1993); André Wink, Land and Sovereignty in India (1986)',
    excerpt:
      'Does the Maratha state look like a revenue-collecting machine, or like a layered set of courts united by ritual and shares? The answer decides whether Panipat was a treasury collapse or a leadership failure.',
    context: 'The interpretation shapes how much weight to give supply and pay in the northern expedition.',
    positions: [
      {
        school: 'Fiscal machine',
        claim: 'Revenue contracts and pay offices made the confederacy a functioning state whose books explain its choices.',
      },
      {
        school: 'Shared sovereignty',
        claim: 'Overlapping claims and household shares, not a single budget, defined Maratha politics.',
      },
    ],
  },
  {
    id: 'rl-src-timetable',
    scenarioId: 'era-rail-1914',
    kind: 'primary',
    year: 1914,
    title: 'The timetable before the guns',
    citation: 'French Plan XVII mobilization schedules; Hew Strachan, The First World War (2001)',
    excerpt:
      'Mobilization tables assign each corps a sequence of trains, each with a loading station, a route and an unloading station. The plan is a railway document first: altering the frontier it aims at means altering hundreds of train paths.',
    context: 'The rigidity of the timetable shaped the political crisis as much as the military plan.',
  },
  {
    id: 'rl-src-verdun',
    scenarioId: 'era-rail-1914',
    kind: 'ledger',
    year: 1916,
    title: 'Shell and coal at Verdun',
    citation: 'Service historique de la Défense railway records; David Stevenson, Cataclysm (2004)',
    excerpt:
      'The rail logs show coal, shell and ration trains competing for the same narrow corridor. Road convoys make up the deficit, but every truck is a horse and a driver removed from another sector.',
    context: 'A fortress battle became a supply-corridor contest.',
  },
  {
    id: 'rl-src-debate',
    scenarioId: 'era-rail-1914',
    kind: 'debate',
    year: 2004,
    title: 'Railways as cause or conduit?',
    citation: 'A. J. P. Taylor, War by Timetable (1969); Hew Strachan, The First World War (2001)',
    excerpt:
      'Taylor’s essay argues that mobilization schedules made the crisis irreversible. Strachan and others reply that railways enabled the scale of war but did not dictate the political choices. The debate changes how speed should be priced against depot depth.',
    context: 'A fast mobilization buys ground but spends the shell reserve that a defensive concentration would keep.',
    positions: [
      {
        school: 'Timetable determinism',
        claim: 'Once mobilization began, the schedule compelled escalation and narrowed diplomatic options.',
      },
      {
        school: 'Political primacy',
        claim: 'Railways were a conduit for decisions made by governments; the timetable did not make the war.',
      },
    ],
  },
];

export function sourcesForScenario(scenarioId: string): ArchivalSource[] {
  return ARCHIVAL_SOURCES.filter((source) => source.scenarioId === scenarioId);
}
