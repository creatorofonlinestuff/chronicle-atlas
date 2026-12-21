import type { Corridor, Hub, Scenario } from './types';

const hub = (
  id: string,
  name: string,
  lon: number,
  lat: number,
  basePop: number,
  baseWealth: number,
  kind: Hub['kind'],
  region: string,
  blurb: string,
): Hub => ({ id, name, lon, lat, basePop, baseWealth, kind, region, blurb });

const cor = (
  id: string,
  from: string,
  to: string,
  mode: Corridor['mode'],
  lengthKm: number,
  capacity: number,
  tariff: number,
): Corridor => ({ id, from, to, mode, lengthKm, capacity, tariff, historical: true });

const MUGHAL: Scenario = {
  id: 'era-mughal-1560',
  title: 'Mughal-Rajput Consolidation',
  subtitle: 'Fortresses, marriage alliances and the road through Rajputana',
  era: '1556 – 1580',
  range: [1556, 1580],
  startYear: 1560,
  center: [76.9, 26.2],
  zoom: 5.35,
  summary:
    'Akbar inherits a fragile empire ringed by Rajput kingdoms. Amber can be won by treaty, Chittor only by siege, and every garrison eats the same grain. Choose between the marriage alliance, the gunpowder train and the long blockade.',
  hubs: [
    hub('delhi', 'Delhi', 77.209, 28.613, 400, 72, 'capital', 'Doab', 'Imperial seat recovering from Panipat; the custom house where Rajputana silver enters the Doab.'),
    hub('agra', 'Agra', 78.008, 27.176, 300, 68, 'capital', 'Doab', 'Red sandstone court and the depot from which the Chittor expedition is fed.'),
    hub('amber', 'Amber', 75.851, 26.985, 140, 55, 'city', 'Rajputana', 'Kachwaha capital; its raja can be an ally, a hostage or a siege.'),
    hub('ajmer', 'Ajmer', 74.64, 26.45, 120, 52, 'shrine', 'Rajputana', 'Dargah town and the traditional Mughal gate into Rajputana.'),
    hub('chittor', 'Chittor', 74.63, 24.88, 160, 58, 'fort', 'Mewar', 'Hill fort of Mewar, the prestige object of the whole campaign.'),
    hub('ranthambore', 'Ranthambore', 76.5, 26.02, 90, 48, 'fort', 'Rajputana', 'Jungle fort watching the road between Amber and Mewar.'),
    hub('gwalior', 'Gwalior', 78.18, 26.22, 130, 54, 'fort', 'Gird', 'Rock fortress and magazine on the Agra road.'),
    hub('kalinjar', 'Kalinjar', 80.0, 24.99, 70, 44, 'fort', 'Baghelkhand', 'Eastern hill gate; a long siege drains the same granaries as Chittor.'),
  ],
  corridors: [
    cor('mr-1', 'delhi', 'agra', 'road', 220, 80, 0.06),
    cor('mr-2', 'delhi', 'amber', 'road', 260, 60, 0.07),
    cor('mr-3', 'amber', 'ajmer', 'road', 140, 50, 0.06),
    cor('mr-4', 'amber', 'ranthambore', 'road', 180, 45, 0.08),
    cor('mr-5', 'ranthambore', 'chittor', 'road', 240, 40, 0.1),
    cor('mr-6', 'agra', 'gwalior', 'road', 120, 65, 0.05),
    cor('mr-7', 'gwalior', 'kalinjar', 'road', 230, 45, 0.09),
    cor('mr-8', 'agra', 'chittor', 'road', 330, 50, 0.08),
    cor('mr-9', 'ajmer', 'chittor', 'road', 260, 40, 0.1),
    cor('mr-10', 'agra', 'delhi', 'river', 180, 55, 0.04),
  ],
  decisions: [
    {
      id: 'mr-d1562',
      year: 1562,
      title: 'The Amber Compact',
      prompt: 'How shall the Kachwaha house be brought into the imperial order?',
      context:
        'Amber controls the road to Ajmer and the passes toward Mewar. Its raja can be bound by marriage, reduced by storm, or bought with a tribute settlement.',
      options: [
        {
          id: 'mr-d1562-historical',
          label: 'Seal the marriage alliance',
          detail: 'A Kachwaha bride enters the court and the raja becomes a Mughal commander. The road opens without a siege.',
          historical: true,
          effects: { trade: 5, security: 4, tariff: -0.01 },
        },
        {
          id: 'mr-d1562-storm',
          label: 'Storm Amber',
          detail: 'Gunpowder and escalade take the fort quickly, but the hill clans remember it for a generation.',
          effects: { security: 2, trade: -3, tariff: 0.02 },
        },
        {
          id: 'mr-d1562-tribute',
          label: 'Accept a tribute pact',
          detail: 'The raja pays in horse and cash but keeps his forts. The treasury gains; the road stays uncertain.',
          effects: { trade: 3, tariff: -0.01, security: -1 },
        },
      ],
    },
    {
      id: 'mr-d1568',
      year: 1568,
      title: 'The Chittor Siege',
      prompt: 'Mewar will not submit. What is the campaign plan?',
      context:
        'Chittor sits on a hill above a fertile valley. Mines and batteries cost powder; a blockade costs time and grain; a settlement costs prestige.',
      options: [
        {
          id: 'mr-d1568-storm',
          label: 'Mine the walls and storm',
          detail: 'The imperial train can breach the fort, but the sappers and the garrison are paid from the same supply column.',
          effects: { security: 5, trade: -4, tariff: 0.01 },
        },
        {
          id: 'mr-d1568-blockade',
          label: 'Blockade the valley',
          detail: 'Starve the garrison while the army eats the harvest. Slow, but the treasury keeps its powder.',
          effects: { security: 2, trade: 1, tariff: 0 },
        },
        {
          id: 'mr-d1568-settle',
          label: 'Negotiate a submission',
          detail: 'Recognise the Rana in exchange for tribute and safe passage. The merchants approve; the court may not.',
          effects: { trade: 4, security: -2, tariff: -0.02 },
        },
      ],
    },
  ],
  events: [
    {
      id: 'mr-e1556',
      year: 1556,
      title: 'Second Battle of Panipat',
      kind: 'battle',
      hubId: 'delhi',
      summary: 'Akbar and Bairam Khan recover the north after Hemu’s defeat.',
      detail: 'The victory secures Delhi and Agra, but the Rajputana frontier is still a patchwork of independent forts.',
    },
    {
      id: 'mr-e1562',
      year: 1562,
      title: 'The Amber marriage',
      kind: 'treaty',
      hubId: 'amber',
      summary: 'The Kachwaha alliance is sealed and Rajput nobles enter Mughal service.',
    },
    {
      id: 'mr-e1568',
      year: 1568,
      title: 'Fall of Chittor',
      kind: 'battle',
      hubId: 'chittor',
      summary: 'After months of siege, the fort is stormed and the road into Mewar opens.',
    },
  ],
  basins: [
    {
      id: 'chambal',
      name: 'Chambal',
      supply: 180,
      rainfall: 0.72,
      provinces: ['agra', 'gwalior'],
      color: '#7A6A4F',
      path: [
        [77.0, 27.5],
        [77.8, 26.9],
        [78.18, 26.22],
      ],
    },
  ],
  factions: [
    { id: 'mughal', name: 'Mughal court', color: '#6B1D2F', neighbors: ['rajput'], base: 14 },
    { id: 'rajput', name: 'Rajput houses', color: '#B45309', neighbors: ['mughal'], base: 10 },
  ],
  commodityBase: { grain: 18, textiles: 26, silver: 80, horses: 24, opium: 5 },
};

const DECCAN: Scenario = {
  id: 'era-deccan-1760',
  title: 'Deccan-Maratha Logistics',
  subtitle: 'Monsoon roads, horse markets and the cost of a northern expedition',
  era: '1748 – 1772',
  range: [1748, 1772],
  startYear: 1760,
  center: [76.4, 19.0],
  zoom: 5.15,
  summary:
    'The Maratha confederacy is a fiscal machine strung across the Deccan. Horse, grain and credit must travel from the Godavari ghats to the northern war all at once, while the Nizam and the English weigh in from Hyderabad and Bombay.',
  hubs: [
    hub('pune', 'Pune', 73.85, 18.52, 200, 60, 'capital', 'Desh', 'Peshwa capital and pay office for the southern army.'),
    hub('satara', 'Satara', 74.0, 17.68, 110, 50, 'capital', 'Desh', 'Ceremonial Chhatrapati seat; legitimacy matters even when the accounts do not balance.'),
    hub('aurangabad', 'Aurangabad', 75.34, 19.88, 180, 58, 'city', 'Deccan plateau', 'Nizam’s northern base and the old Mughal magazine.'),
    hub('burhanpur', 'Burhanpur', 76.24, 21.31, 120, 53, 'city', 'Tapti road', 'Tapti crossing and the hinge between the northern war and the Deccan.'),
    hub('hyderabad', 'Hyderabad', 78.47, 17.38, 260, 64, 'capital', 'Telangana', 'Nizam’s capital, full of bankers and imported horses.'),
    hub('nagpur', 'Nagpur', 79.08, 21.15, 140, 52, 'city', 'Berar', 'Bhosale base for the Berar cotton and grain country.'),
    hub('solapur', 'Solapur', 75.9, 17.66, 90, 45, 'city', 'Desh', 'Market town on the Bhima where the army buys its bullocks.'),
    hub('kolhapur', 'Kolhapur', 74.23, 16.7, 100, 46, 'city', 'Desh', 'Southern jagir and a rival court for the Peshwa.'),
  ],
  corridors: [
    cor('dc-1', 'pune', 'satara', 'road', 120, 60, 0.05),
    cor('dc-2', 'pune', 'aurangabad', 'road', 230, 55, 0.07),
    cor('dc-3', 'aurangabad', 'burhanpur', 'road', 260, 50, 0.08),
    cor('dc-4', 'pune', 'hyderabad', 'road', 560, 45, 0.09),
    cor('dc-5', 'hyderabad', 'nagpur', 'road', 500, 40, 0.1),
    cor('dc-6', 'pune', 'solapur', 'road', 250, 50, 0.06),
    cor('dc-7', 'solapur', 'kolhapur', 'road', 150, 45, 0.06),
    cor('dc-8', 'kolhapur', 'satara', 'road', 130, 40, 0.05),
    cor('dc-9', 'aurangabad', 'hyderabad', 'road', 560, 55, 0.08),
    cor('dc-10', 'burhanpur', 'nagpur', 'road', 480, 35, 0.11),
    cor('dc-11', 'pune', 'solapur', 'river', 140, 35, 0.04),
  ],
  decisions: [
    {
      id: 'dc-d1760',
      year: 1760,
      title: 'The Northern Levée',
      prompt: 'How much of the Deccan establishment goes north?',
      context:
        'The northern expedition needs horse, grain and credit. Every bullock sent north is a bullock not carrying cotton to the coast.',
      options: [
        {
          id: 'dc-d1760-historical',
          label: 'Send the Deccan horse north',
          detail: 'The grand army marches for Panipat. Prestige is at stake; the Deccan treasury is emptied.',
          historical: true,
          effects: { security: 3, trade: -3, tariff: 0.01 },
        },
        {
          id: 'dc-d1760-consolidate',
          label: 'Consolidate the Deccan',
          detail: 'Keep the army near the ghats, collect revenue and let the northern coalition fend for itself.',
          effects: { trade: 5, security: -2 },
        },
        {
          id: 'dc-d1760-ghats',
          label: 'Tax the river ghats',
          detail: 'Raise transit dues on Godavari and Bhima traffic. The treasury fills; the grain merchants grumble.',
          effects: { trade: 3, tariff: 0.02, security: 1 },
        },
      ],
    },
    {
      id: 'dc-d1765',
      year: 1765,
      title: 'The Nizam Question',
      prompt: 'Hyderabad is weak. What terms will you offer?',
      context:
        'The Nizam can be a buffer, a target or a transit partner. Anything that opens the Hyderabad road also opens your flank.',
      options: [
        {
          id: 'dc-d1765-treaty',
          label: 'Treaty with Hyderabad',
          detail: 'Recognise the Nizam’s Deccan claims in exchange for supply transit and a subsidy.',
          effects: { trade: 6, security: 2, tariff: -0.01 },
        },
        {
          id: 'dc-d1765-seize',
          label: 'Seize Aurangabad',
          detail: 'Take the magazine by force. The army gains stores and loses every neutral banker in the plateau.',
          effects: { security: 5, trade: -4, tariff: 0.02 },
        },
        {
          id: 'dc-d1765-transit',
          label: 'Guarantee free transit',
          detail: 'No dues on grain moving between the ghats. Cheap food, less revenue.',
          effects: { trade: 4, tariff: -0.02, security: -1 },
        },
      ],
    },
  ],
  events: [
    {
      id: 'dc-e1761',
      year: 1761,
      title: 'Panipat',
      kind: 'battle',
      hubId: 'pune',
      summary: 'The northern Maratha army is destroyed; the Deccan must rebuild horse, men and credit.',
      detail: 'News reaches Pune as a fiscal as much as a military disaster: the southern treasury now finances a northern vacuum.',
    },
    {
      id: 'dc-e1763',
      year: 1763,
      title: 'War with the Nizam',
      kind: 'battle',
      hubId: 'aurangabad',
      summary: 'Maratha and Nizam forces contest the plateau and the Hyderabad road.',
    },
    {
      id: 'dc-e1767',
      year: 1767,
      title: 'English alliance in Bombay',
      kind: 'treaty',
      hubId: 'pune',
      summary: 'Bombay weighs into the Deccan balance, bringing silver and artillery.',
    },
  ],
  basins: [
    {
      id: 'godavari',
      name: 'Godavari',
      supply: 220,
      rainfall: 0.92,
      provinces: ['pune', 'aurangabad', 'nagpur'],
      color: '#3F6C7A',
      path: [
        [73.85, 18.52],
        [75.34, 19.88],
        [79.08, 21.15],
      ],
    },
  ],
  factions: [
    { id: 'maratha', name: 'Maratha confederacy', color: '#B45309', neighbors: ['nizam', 'british'], base: 12 },
    { id: 'nizam', name: 'Nizam of Hyderabad', color: '#3F6C7A', neighbors: ['maratha', 'british'], base: 1 },
    { id: 'british', name: 'English East India Company', color: '#6B1D2F', neighbors: ['maratha', 'nizam'], base: 6 },
  ],
  commodityBase: { grain: 20, cotton: 35, textiles: 30, silver: 70, horses: 28 },
};

const RAIL: Scenario = {
  id: 'era-rail-1914',
  title: 'Continental Rail Mobilization',
  subtitle: 'Timetables, frontier forts and the coal that feeds both',
  era: '1914 – 1918',
  range: [1914, 1918],
  startYear: 1914,
  center: [4.7, 49.5],
  zoom: 5.05,
  summary:
    'Mobilization is a railway problem before it is a battlefield. Six million men and their shell reserve move on a schedule measured in half-days; a single blocked marshalling yard can decide which frontier is held and which is crossed.',
  hubs: [
    hub('paris', 'Paris', 2.35, 48.86, 500, 85, 'capital', 'Ile-de-France', 'Northern railway hub and the political cost of any withdrawal.'),
    hub('verdun', 'Verdun', 5.38, 49.16, 120, 60, 'fort', 'Meuse', 'Fortress belt and the terminus of the sacred road.'),
    hub('nancy', 'Nancy', 6.18, 48.69, 130, 62, 'fort', 'Lorraine', 'Eastern rail junction behind the frontier forts.'),
    hub('metz', 'Metz', 6.18, 49.12, 140, 64, 'fort', 'Lorraine', 'German fortress and rail node on the Moselle.'),
    hub('cologne', 'Cologne', 6.96, 50.94, 220, 70, 'city', 'Rhineland', 'Rhine bridgehead where German and Belgian traffic crosses.'),
    hub('brussels', 'Brussels', 4.35, 50.85, 260, 75, 'capital', 'Brabant', 'Belgian rail and banking center, neutral until it is not.'),
    hub('liege', 'Liege', 5.57, 50.63, 110, 58, 'fort', 'Meuse', 'Ring fortress that closes or opens the Meuse valley railway.'),
    hub('charleroi', 'Charleroi', 4.44, 50.41, 90, 52, 'city', 'Hainaut', 'Coal country and a marshalling yard on the Paris-Brussels line.'),
  ],
  corridors: [
    cor('rl-1', 'paris', 'verdun', 'rail', 260, 90, 0.05),
    cor('rl-2', 'paris', 'nancy', 'rail', 330, 85, 0.05),
    cor('rl-3', 'verdun', 'metz', 'rail', 90, 70, 0.06),
    cor('rl-4', 'nancy', 'metz', 'rail', 60, 65, 0.06),
    cor('rl-5', 'brussels', 'liege', 'rail', 95, 75, 0.05),
    cor('rl-6', 'liege', 'cologne', 'rail', 110, 80, 0.05),
    cor('rl-7', 'brussels', 'charleroi', 'rail', 60, 70, 0.05),
    cor('rl-8', 'charleroi', 'paris', 'rail', 280, 75, 0.06),
    cor('rl-9', 'verdun', 'nancy', 'rail', 130, 60, 0.06),
    cor('rl-10', 'cologne', 'metz', 'road', 240, 40, 0.08),
    cor('rl-11', 'paris', 'brussels', 'rail', 310, 80, 0.05),
    cor('rl-12', 'liege', 'metz', 'rail', 220, 55, 0.07),
  ],
  decisions: [
    {
      id: 'rl-d1914',
      year: 1914,
      title: 'Mobilization Plan XVII',
      prompt: 'What does the timetable carry?',
      context:
        'Railways can concentrate faster than they can supply. A frontier offensive empties the depots that a defensive line would have kept full.',
      options: [
        {
          id: 'rl-d1914-offensive',
          label: 'Concentrate and attack',
          detail: 'Use the rail net to put every corps on the frontier at once. Speed buys ground; the shell reserve goes forward with the army.',
          historical: true,
          effects: { security: 4, trade: -5, tariff: 0.01 },
        },
        {
          id: 'rl-d1914-defensive',
          label: 'Defend the frontier forts',
          detail: 'Keep the army on its depots and let the forts absorb the crossing. Slower; the depots stay full.',
          effects: { security: 5, trade: -2 },
        },
        {
          id: 'rl-d1914-negotiate',
          label: 'Hold the rails and negotiate',
          detail: 'Declare no mobilization south of the frontier and keep rolling stock for grain. The markets breathe; the generals do not.',
          effects: { trade: 3, security: -3, tariff: -0.01 },
        },
      ],
    },
    {
      id: 'rl-d1916',
      year: 1916,
      title: 'The Verdun Cauldron',
      prompt: 'The fortress belt is bleeding trains. What is the order?',
      context:
        'Verdun is supplied by one narrow-gauge corridor and a road. Every division sent in is a division not sent elsewhere.',
      options: [
        {
          id: 'rl-d1916-hold',
          label: 'Hold at all costs',
          detail: 'Feed the cauldron. Prestige is preserved; the rail net is consumed.',
          effects: { security: 4, trade: -6, tariff: 0.02 },
        },
        {
          id: 'rl-d1916-withdraw',
          label: 'Withdraw to the second line',
          detail: 'Shorten the salient and free rolling stock for the rest of the front.',
          effects: { security: -2, trade: 2 },
        },
        {
          id: 'rl-d1916-settle',
          label: 'Probe a negotiated settlement',
          detail: 'Quiet sectors and open channels. The war may not end, but the timetable gets a breathing space.',
          effects: { trade: 5, security: -5, tariff: -0.02 },
        },
      ],
    },
  ],
  events: [
    {
      id: 'rl-e1914',
      year: 1914,
      title: 'The Marne',
      kind: 'battle',
      hubId: 'paris',
      summary: 'The rail-borne advance is stopped short of the capital and both sides race to the sea.',
      detail: 'Requisitions, a broken timetable and exhausted corps turn a planned envelopment into a counter-attack.',
    },
    {
      id: 'rl-e1916',
      year: 1916,
      title: 'Verdun',
      kind: 'battle',
      hubId: 'verdun',
      summary: 'A battle designed to bleed the other army turns into a logistics siege on both sides.',
    },
    {
      id: 'rl-e1918',
      year: 1918,
      title: 'Armistice',
      kind: 'treaty',
      hubId: 'metz',
      summary: 'The railways that built the war finally cannot carry it any longer.',
    },
  ],
  basins: [
    {
      id: 'rhine',
      name: 'Rhine',
      supply: 260,
      rainfall: 1.1,
      provinces: ['cologne', 'metz'],
      color: '#3F6C7A',
      path: [
        [6.96, 50.94],
        [7.2, 49.9],
        [6.18, 49.12],
      ],
    },
  ],
  factions: [
    { id: 'entente', name: 'Entente', color: '#3F6C7A', neighbors: ['central', 'belgium'], base: 12 },
    { id: 'central', name: 'Central Powers', color: '#6B1D2F', neighbors: ['entente', 'belgium'], base: 11 },
    { id: 'belgium', name: 'Belgium', color: '#B45309', neighbors: ['entente', 'central'], base: 2 },
  ],
  commodityBase: { grain: 30, steel: 90, coal: 80, munitions: 120, rollingStock: 60 },
};

export const ERA_SCENARIOS: Scenario[] = [MUGHAL, DECCAN, RAIL];

export const ERA_SCENARIO_BY_ID: Record<string, Scenario> = Object.fromEntries(
  ERA_SCENARIOS.map((scenario) => [scenario.id, scenario]),
);
