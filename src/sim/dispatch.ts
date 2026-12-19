import type { DecisionChoice, EventPin, Metrics, Scenario } from '../data/types';
import { fnv1a, mulberry32 } from './hash';
import { optionLabel, pathKey, sortChoices } from './timeline';

export interface DispatchCommodity {
  name: string;
  price: string;
  trend: '▲' | '▼' | '◆';
}

export interface DispatchArticle {
  masthead: string;
  strap: string;
  dateline: string;
  edition: string;
  headline: string;
  subhead: string;
  paragraphs: string[];
  telegraph: string[];
  commodities: DispatchCommodity[];
  weather: string;
  advert: { title: string; body: string };
  cable: string;
  source: 'archive' | 'oracle';
  seed: string;
}

function pick<T>(arr: T[], rnd: () => number): T {
  return arr[Math.floor(rnd() * arr.length) % arr.length];
}

function identity(scenario: Scenario): { masthead: string; strap: string; dateline: string[] } {
  if (scenario.id === 'sandbox') {
    return { masthead: 'THE ATLAS CHRONICLE', strap: 'A LEDGER OF IMAGINED GEOGRAPHIES', dateline: ['THE ATLAS', 'PORT OF MUMBAI', 'THE NORTHERN COURT'] };
  }
  if (scenario.startYear < 1900) {
    return { masthead: 'THE HINDUSTAN CHRONICLE', strap: 'COMMERCE · CARAVANS · COURTS', dateline: ['CALCUTTA', 'DELHI', 'SURAT', 'PATNA'] };
  }
  if (scenario.startYear < 1991) {
    return { masthead: 'THE DOMINION GAZETTE', strap: 'BOUNDARIES · CANALS · CARRIAGES', dateline: ['NEW DELHI', 'LAHORE', 'KARACHI', 'DHAKA'] };
  }
  return { masthead: 'THE SUB-CONTINENTAL LEDGER', strap: 'CORRIDORS · MARKETS · MONSOONS', dateline: ['NEW DELHI', 'MUMBAI', 'BENGALURU'] };
}

function eraKey(scenario: Scenario): 'early' | 'middle' | 'modern' {
  if (scenario.id === 'sandbox') return 'modern';
  if (scenario.startYear < 1900) return 'early';
  if (scenario.startYear < 1991) return 'middle';
  return 'modern';
}

const LEXICON = {
  early: {
    openings: [
      'By the last post from the western road, this office learns',
      'Intelligence reaches the Chronicle from the river ghats',
      'A traveller newly arrived at the custom house reports',
    ],
    people: ['a Surat indigo factor', 'the keeper of a Kanpur sarai', 'a Maratha toll collector', 'a weaver of Varanasi', 'a boatman of the Ganga'],
    bodies: ['the Custom House', 'the imperial durbar', 'the guild of weavers', 'the sarais of the Grand Trunk'],
    colour: [
      'The roads are heavy with bullock carts and the price of fodder has not been kind.',
      'Along the trunk, the sarais fill before dusk and the well-keepers have raised their charges.',
      'Merchants speak of silver arriving at the coast and disappearing into the interior before the monsoon.',
    ],
    adverts: [
      { title: 'TO BE SOLD BY AUCTION', body: 'At the Custom House, a consignment of indigo, cotton cloth, and one hundred maunds of saltpetre. Terms cash. Enquiries at the office of the Chronicle.' },
      { title: 'THOMAS & CO. — IMPORTERS', body: 'Genuine Birmingham hardware, saddlery, mirrors and looking-glasses. A fresh assortment just landed from the western roadstead.' },
      { title: 'FOR THE RELIEF OF TRAVELLERS', body: 'The trustees of the Grand Trunk give notice that wells have been repaired between Agra and the river. A charitable subscription is received at this office.' },
    ],
  },
  middle: {
    openings: [
      'Word from the ministry this evening confirms',
      'A telegram from the frontier reaches the Gazette',
      'The correspondent at the headworks writes',
    ],
    people: ['a canal engineer at the headworks', 'a railway divisional superintendent', 'a refugee camp officer', 'a jute broker of Calcutta', 'a revenue officer in Sindh'],
    bodies: ['the Boundary Commission', 'the Canal Board', 'the railway ministry', 'the Dominion cabinet'],
    colour: [
      'Trains are running late on the metre-gauge sections, and the grain depots are watched closely.',
      'At the stations the platforms are crowded with families and freight, and the telegraph office never closes.',
      'Officials speak carefully of allocation, and less carefully off the record.',
    ],
    adverts: [
      { title: 'KARACHI STEAM NAVIGATION', body: 'Weekly sailings to Bombay and Chittagong. First-class cabins, refrigerated cargo, and insured berths for jute and cotton. Apply to the agents.' },
      { title: 'THE PUNJAB CANAL COMPANY', body: 'Irrigation shares now open. Reliable returns from the canal colonies, subject to the usual monsoon. Prospectus at this office.' },
      { title: 'MESSRS. SEN & SONS, RAIL CONTRACTORS', body: 'Permanent way, bridges and rolling stock. Estimates furnished for metre, broad and standard gauges. Telegraph "SENRAIL".' },
    ],
  },
  modern: {
    openings: [
      'The corridor file was cleared this week, and',
      'Word from the ministry this evening confirms',
      'The port authority has released its quarterly figures',
    ],
    people: ['a freight-terminal manager', 'a canal engineer at the headworks', 'an economist in the finance ministry', 'a semiconductor supply-chain analyst', 'a railway board planner'],
    bodies: ['the Cabinet Committee on Infrastructure', 'the Port Trust', 'the Basin Commission', 'the Monetary Policy Committee'],
    colour: [
      'Container dwell times are improving at the western ports while the eastern rail loop stays congested.',
      'The bond market digested the announcement without drama; the states were less calm.',
      'Engineers caution that the monsoon remains the largest variable nobody has priced.',
    ],
    adverts: [
      { title: 'THE CORRIDOR FUND', body: 'Infrastructure bonds anchored to tolled expressways and dedicated freight. Past performance is not a forecast of monsoons. Read the prospectus.' },
      { title: 'HIMALAYAN ALL-WEATHER LOGISTICS', body: 'Tunneled freight, cold-chain storage, and guaranteed winter access to the valley. Request a study from our Srinagar office.' },
      { title: 'BASIN ANALYTICS', body: 'Satellite hydrology, canal accounting, and treaty dashboards for the modern riparian state. Demo at the water conference.' },
    ],
  },
};

function eventNear(scenario: Scenario, year: number): EventPin | undefined {
  return [...scenario.events].sort((a, b) => Math.abs(a.year - year) - Math.abs(b.year - year))[0];
}

function latestChoice(scenario: Scenario, year: number, choices: DecisionChoice[]): DecisionChoice | undefined {
  const sorted = sortChoices(scenario, choices).filter((c) => {
    const d = scenario.decisions.find((x) => x.id === c.decisionId);
    return d ? d.year <= year : true;
  });
  return sorted[sorted.length - 1];
}

function money(value: number): string {
  if (value >= 100) return `₹ ${Math.round(value)}`;
  if (value >= 1) return `₹ ${value.toFixed(1)}`;
  return `₹ ${value.toFixed(2)}`;
}

export function generateDispatch(
  scenario: Scenario,
  year: number,
  choices: DecisionChoice[],
  metrics?: Metrics,
): DispatchArticle {
  const seed = fnv1a(`${scenario.id}:${pathKey(choices)}:${year}`);
  const rnd = mulberry32(seed);
  const era = eraKey(scenario);
  const lex = LEXICON[era];
  const id = identity(scenario);
  const choice = latestChoice(scenario, year, choices);
  const decision = choice ? scenario.decisions.find((d) => d.id === choice.decisionId) : undefined;
  const option = decision && choice ? decision.options.find((o) => o.id === choice.optionId) : undefined;
  const event = eventNear(scenario, year);
  const dateline = pick(id.dateline, rnd);

  const headlineTemplates: Record<typeof era, string[]> = {
    early: ['THE ROAD DECIDES: {L}', 'FROM THE GRAND TRUNK: {L}', 'SARAI AND CUSTOM HOUSE: {L}'],
    middle: ['THE LINE IS DRAWN: {L}', 'DOMINION DESPATCH: {L}', '{L}'],
    modern: ['CORRIDOR FILE: {L}', 'THE LEDGER: {L}', '{L} CLEARS THE CABINET'],
  };
  const label = option ? optionLabel(scenario, choice!.decisionId, choice!.optionId).toUpperCase() : event?.title.toUpperCase() ?? 'THE ATLAS TURNS';
  const headline = choice
    ? pick(headlineTemplates[era], rnd).replace('{L}', label)
    : (event?.title.toUpperCase() ?? 'THE ATLAS TURNS');
  const subhead = decision?.prompt ?? event?.summary ?? scenario.subtitle;

  const prosperity = metrics?.avgProsperity ?? 50 + rnd() * 20;
  const trade = metrics?.tradeVolume ?? 100 + rnd() * 300;
  const water = metrics?.waterStress ?? 0.4;

  const weather =
    water > 0.62
      ? 'Monsoon deficient. Rivers low, canals rationed, and the grain markets nervous.'
      : water < 0.24
        ? 'Monsoon heavy. Embankments watched, ferries suspended, and the delta under grey water.'
        : 'Monsoon fair to middling. The rivers are within their banks and the fields are patient.';

  const paragraphs: string[] = [];
  paragraphs.push(
    `${dateline.toUpperCase()}, ${year}. ${pick(lex.openings, rnd)} that the affairs of the Atlas have taken a decided turn. ` +
      `The recorded ledger gives the average hub a prosperity of ${prosperity.toFixed(1)} and the corridors a trade index of ${Math.round(trade)}.`,
  );
  if (option && decision) {
    paragraphs.push(
      `The matter of ${decision.title.toLowerCase()} has been resolved in favour of ${option.label.toLowerCase()}. ` +
        `${option.detail} ${pick(lex.colour, rnd)}`,
    );
  } else if (event) {
    paragraphs.push(`${event.summary} The Chronicle's correspondents are watching the consequence with the usual mixture of caution and rumour.`);
  }
  const person = pick(lex.people, rnd);
  const body = pick(lex.bodies, rnd);
  paragraphs.push(
    `"We are not surprised, only hurried," said ${person}, who asked that the remark be attributed to ${body} rather than to themselves. ` +
      `${weather} Officials at ${body} declined to speculate beyond the next fiscal year.`,
  );
  paragraphs.push(
    `The Atlas branch of this history now stands at ${year}. Readers who wish to compare it with the recorded timeline are directed to the ghost overlay, where the old ink still shows through.`,
  );

  const telegraph = [...scenario.events]
    .sort((a, b) => Math.abs(a.year - year) - Math.abs(b.year - year))
    .slice(0, 3)
    .map((e) => `${e.year} · ${e.title.toUpperCase()}`);

  const commodities: DispatchCommodity[] = Object.entries(scenario.commodityBase)
    .slice(0, 5)
    .map(([name, base]) => {
      const eraFactor = 1 + (year - scenario.startYear) * 0.003;
      const jitter = 0.9 + rnd() * 0.25;
      return {
        name,
        price: money(base * eraFactor * jitter),
        trend: pick(['▲', '▼', '◆'] as const, rnd),
      };
    });

  const factionA = scenario.factions[Math.floor(rnd() * scenario.factions.length)];
  const factionB = scenario.factions[Math.floor(rnd() * scenario.factions.length)];
  const subject = decision?.title.toUpperCase() ?? event?.title.toUpperCase() ?? 'THE STATE OF THE ATLAS';
  const cable = [
    'CYPHER TELEGRAM · SECRET · PRIORITY',
    `FROM: ${factionA?.name ?? 'The Court'}`,
    `TO: ${factionB?.name ?? 'The Residency'}`,
    `DATE: ${year}`,
    `SUBJECT: ${subject}`,
    '',
    `1. The decision of ${year} has been communicated to all stations.`,
    `2. Corridor traffic and water allocations are to be reviewed within the fortnight.`,
    `3. We assess the monsoon risk as ${water > 0.6 ? 'SEVERE' : water < 0.25 ? 'FLOOD' : 'MODERATE'}; reserve stores accordingly.`,
    `4. Discreet enquiries are being made as to the intentions of the neighbouring powers.`,
    `5. Burn after reading. The Atlas is not to be cited as a source.`,
  ].join('\n');

  const advert = pick(lex.adverts, rnd);

  return {
    masthead: id.masthead,
    strap: id.strap,
    dateline,
    edition: `No. ${(seed % 900) + 100} · ${year} · PRICE ${era === 'modern' ? '₹ 12' : era === 'middle' ? 'ANNA 2' : 'ONE DAM'}`,
    headline,
    subhead,
    paragraphs,
    telegraph,
    commodities,
    weather,
    advert,
    cable,
    source: 'archive',
    seed: pathKey(choices),
  };
}

export function oraclePrompt(article: DispatchArticle, scenario: Scenario, year: number): string {
  return [
    `You are the archival editor of ${article.masthead}, a period newspaper in ${scenario.title} (${scenario.era}).`,
    `Rewrite the front page for the year ${year} in period-authentic voice: a headline, a subhead, three short paragraphs,`,
    `a telegraph brief, and a secret diplomatic cable. Do not mention that this is a simulation or an AI.`,
    `Headline: ${article.headline}`,
    `Subhead: ${article.subhead}`,
    `Context paragraphs: ${article.paragraphs.join(' ')}`,
    `Cable: ${article.cable}`,
    `Reply as JSON: {"headline":string,"subhead":string,"paragraphs":string[],"telegraph":string[],"cable":string}`,
  ].join('\n');
}
