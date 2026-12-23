/**
 * Lightweight case index for the app shell, map pins and deep links.
 *
 * The full dossiers live in caseStudiesData.ts and are loaded by the lazy case
 * studio (and on demand for dossier or arc lookups). caseStudyIndex.test.ts
 * keeps this index in sync with the corpus.
 */
import type { CaseStudyTheme } from './caseStudies';

export interface CaseStudyIndexEntry {
  id: string;
  title: string;
  region: string;
  themes: CaseStudyTheme[];
  anchor: number;
  start: number;
  end: number;
  lon: number;
  lat: number;
}

export const CASE_STUDY_INDEX: CaseStudyIndexEntry[] = [
  {
    "id": "indus-urbanism",
    "title": "Indus Urban Planning & Hydraulic Engineering",
    "region": "South Asia · Indus basin",
    "themes": [
      "urbanism",
      "trade"
    ],
    "anchor": -2600,
    "start": -2600,
    "end": -1900,
    "lon": 68.139,
    "lat": 27.329
  },
  {
    "id": "hammurabi-code",
    "title": "Code of Hammurabi & Babylonian Statecraft",
    "region": "West Asia · Mesopotamia",
    "themes": [
      "empires",
      "science"
    ],
    "anchor": -1754,
    "start": -1792,
    "end": -1750,
    "lon": 44.4208,
    "lat": 32.5364
  },
  {
    "id": "bronze-age-collapse",
    "title": "Late Bronze Age Collapse & the Sea Peoples",
    "region": "Eastern Mediterranean · West Asia",
    "themes": [
      "empires",
      "revolutions"
    ],
    "anchor": -1200,
    "start": -1200,
    "end": -1150,
    "lon": 34.615,
    "lat": 40.019
  },
  {
    "id": "magadha-rise",
    "title": "Iron-Age Janapadas & the Rise of Magadha",
    "region": "South Asia · Indo-Gangetic Plain",
    "themes": [
      "empires",
      "urbanism"
    ],
    "anchor": -600,
    "start": -600,
    "end": -321,
    "lon": 85.144,
    "lat": 25.611
  },
  {
    "id": "salamis",
    "title": "Battle of Salamis & Athenian Naval Hegemony",
    "region": "Europe · Aegean",
    "themes": [
      "revolutions",
      "empires"
    ],
    "anchor": -480,
    "start": -480,
    "end": -480,
    "lon": 23.57,
    "lat": 37.95
  },
  {
    "id": "ashoka-kalinga",
    "title": "Ashoka’s Kalinga War & the Dhamma Edicts",
    "region": "South Asia · Maurya Empire",
    "themes": [
      "empires",
      "science"
    ],
    "anchor": -261,
    "start": -261,
    "end": -232,
    "lon": 85.838,
    "lat": 20.192
  },
  {
    "id": "zhang-qian",
    "title": "Zhang Qian & the Opening of the Overland Silk Road",
    "region": "East Asia · Central Asia",
    "themes": [
      "trade",
      "empires"
    ],
    "anchor": -138,
    "start": -138,
    "end": -119,
    "lon": 108.95,
    "lat": 34.2667
  },
  {
    "id": "rubicon-republic",
    "title": "Fall of the Roman Republic & the Crossing of the Rubicon",
    "region": "Europe · Mediterranean",
    "themes": [
      "empires",
      "revolutions"
    ],
    "anchor": -49,
    "start": -49,
    "end": -27,
    "lon": 12.39,
    "lat": 44.09
  },
  {
    "id": "kushan-gandhara",
    "title": "Kushan Empire & Gandharan Greco-Buddhist Synthesis",
    "region": "South Asia · Central Asia",
    "themes": [
      "trade",
      "science",
      "empires"
    ],
    "anchor": 127,
    "start": 30,
    "end": 375,
    "lon": 71.578,
    "lat": 34.015
  },
  {
    "id": "muziris-trade",
    "title": "Indian Ocean Monsoon Navigation & Muziris–Roman Trade",
    "region": "South Asia · Indian Ocean",
    "themes": [
      "trade",
      "urbanism"
    ],
    "anchor": 77,
    "start": 50,
    "end": 250,
    "lon": 76.214,
    "lat": 10.153
  },
  {
    "id": "gupta-nalanda",
    "title": "Gupta Golden Age & Nalanda’s Knowledge Network",
    "region": "South Asia · Magadha",
    "themes": [
      "science",
      "urbanism",
      "empires"
    ],
    "anchor": 499,
    "start": 320,
    "end": 550,
    "lon": 85.444,
    "lat": 25.136
  },
  {
    "id": "justinian-plague",
    "title": "Justinian’s Plague & the Nika Riots",
    "region": "Europe · Eastern Mediterranean",
    "themes": [
      "empires",
      "revolutions",
      "science"
    ],
    "anchor": 541,
    "start": 532,
    "end": 542,
    "lon": 28.9784,
    "lat": 41.0082
  },
  {
    "id": "house-of-wisdom",
    "title": "Abbasid House of Wisdom in Baghdad",
    "region": "West Asia · Mesopotamia",
    "themes": [
      "science",
      "trade",
      "urbanism"
    ],
    "anchor": 830,
    "start": 750,
    "end": 1000,
    "lon": 44.3661,
    "lat": 33.3152
  },
  {
    "id": "chola-srivijaya",
    "title": "Chola Naval Expeditions to Srivijaya",
    "region": "South Asia · Southeast Asia",
    "themes": [
      "empires",
      "trade"
    ],
    "anchor": 1025,
    "start": 1025,
    "end": 1025,
    "lon": 79.842,
    "lat": 10.766
  },
  {
    "id": "manzikert",
    "title": "Battle of Manzikert & the Transformation of Anatolia",
    "region": "West Asia · Anatolia",
    "themes": [
      "empires",
      "revolutions"
    ],
    "anchor": 1071,
    "start": 1071,
    "end": 1071,
    "lon": 42.544,
    "lat": 39.145
  },
  {
    "id": "genghis-pax",
    "title": "Genghis Khan & the Pax Mongolica",
    "region": "Inner Asia · Eurasian steppe",
    "themes": [
      "empires",
      "trade",
      "revolutions"
    ],
    "anchor": 1206,
    "start": 1206,
    "end": 1294,
    "lon": 102.825,
    "lat": 47.197
  },
  {
    "id": "mansa-musa",
    "title": "Mansa Musa’s Hajj & the Trans-Saharan Gold–Salt Economy",
    "region": "West Africa · Sahel",
    "themes": [
      "trade",
      "empires",
      "urbanism"
    ],
    "anchor": 1324,
    "start": 1324,
    "end": 1325,
    "lon": -3.007,
    "lat": 16.773
  },
  {
    "id": "black-death",
    "title": "Black Death & the Dissolution of European Serfdom",
    "region": "Europe · Eurasia",
    "themes": [
      "revolutions",
      "trade",
      "science"
    ],
    "anchor": 1347,
    "start": 1347,
    "end": 1353,
    "lon": 35.383,
    "lat": 45.029
  },
  {
    "id": "zheng-he",
    "title": "Zheng He’s Ming Treasure Voyages",
    "region": "East Asia · Indian Ocean",
    "themes": [
      "trade",
      "empires"
    ],
    "anchor": 1405,
    "start": 1405,
    "end": 1433,
    "lon": 118.7969,
    "lat": 32.0603
  },
  {
    "id": "gutenberg",
    "title": "Gutenberg’s Movable-Type Printing Press",
    "region": "Europe · Rhineland",
    "themes": [
      "science",
      "urbanism",
      "trade"
    ],
    "anchor": 1450,
    "start": 1440,
    "end": 1455,
    "lon": 8.273,
    "lat": 49.999
  },
  {
    "id": "constantinople-1453",
    "title": "Fall of Constantinople & the Redirection of Eurasian Trade",
    "region": "Europe · Eastern Mediterranean",
    "themes": [
      "empires",
      "revolutions"
    ],
    "anchor": 1453,
    "start": 1453,
    "end": 1453,
    "lon": 28.9784,
    "lat": 41.0082
  },
  {
    "id": "panipat",
    "title": "First Battle of Panipat",
    "region": "South Asia · Haryana",
    "themes": [
      "empires",
      "revolutions"
    ],
    "anchor": 1526,
    "start": 1526,
    "end": 1526,
    "lon": 76.97,
    "lat": 29.39
  },
  {
    "id": "potosi-silver",
    "title": "Columbian Exchange & Potosí Silver",
    "region": "South America · Global",
    "themes": [
      "trade",
      "revolutions",
      "science"
    ],
    "anchor": 1545,
    "start": 1545,
    "end": 1650,
    "lon": -65.75,
    "lat": -19.583
  },
  {
    "id": "westphalia",
    "title": "Peace of Westphalia & the Birth of State Sovereignty",
    "region": "Europe · Holy Roman Empire",
    "themes": [
      "empires",
      "revolutions"
    ],
    "anchor": 1648,
    "start": 1648,
    "end": 1648,
    "lon": 7.6261,
    "lat": 51.9607
  },
  {
    "id": "plassey",
    "title": "Battle of Plassey & Corporate Colonialism",
    "region": "South Asia · Bengal",
    "themes": [
      "empires",
      "trade",
      "revolutions"
    ],
    "anchor": 1757,
    "start": 1757,
    "end": 1757,
    "lon": 88.25,
    "lat": 23.8
  },
  {
    "id": "haitian-revolution",
    "title": "Haitian Revolution & the Abolition of Atlantic Slavery",
    "region": "Caribbean · Atlantic world",
    "themes": [
      "revolutions",
      "trade",
      "empires"
    ],
    "anchor": 1791,
    "start": 1791,
    "end": 1804,
    "lon": -72.198,
    "lat": 19.759
  },
  {
    "id": "meiji",
    "title": "Meiji Restoration & State-Led Industrialisation",
    "region": "East Asia · Japan",
    "themes": [
      "empires",
      "science",
      "revolutions"
    ],
    "anchor": 1868,
    "start": 1868,
    "end": 1890,
    "lon": 139.6503,
    "lat": 35.6762
  },
  {
    "id": "berlin-conference",
    "title": "Berlin Conference & the Scramble for Africa",
    "region": "Africa · Europe",
    "themes": [
      "empires",
      "revolutions",
      "trade"
    ],
    "anchor": 1884,
    "start": 1884,
    "end": 1885,
    "lon": 13.405,
    "lat": 52.52
  },
  {
    "id": "partition-1947",
    "title": "Partition of British India & the Radcliffe Line",
    "region": "South Asia · India–Pakistan",
    "themes": [
      "empires",
      "revolutions"
    ],
    "anchor": 1947,
    "start": 1947,
    "end": 1947,
    "lon": 74.573,
    "lat": 31.604
  },
  {
    "id": "berlin-wall",
    "title": "Fall of the Berlin Wall & Dissolution of the Soviet Bloc",
    "region": "Europe · Cold War",
    "themes": [
      "revolutions",
      "empires"
    ],
    "anchor": 1989,
    "start": 1989,
    "end": 1991,
    "lon": 13.405,
    "lat": 52.52
  }
];

export const CASE_STUDY_INDEX_BY_ID: Record<string, CaseStudyIndexEntry> = Object.fromEntries(
  CASE_STUDY_INDEX.map((entry) => [entry.id, entry]),
);
