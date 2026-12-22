import type { CaseStudy } from './caseStudies';

/**
 * The thirty case studies. Every field is authored offline and validated by
 * `validateCaseStudies`; none of it depends on a network call.
 */
export const CASE_STUDIES: CaseStudy[] = [
  {
    id: 'indus-urbanism',
    order: 1,
    title: 'Indus Urban Planning & Hydraulic Engineering',
    subtitle: 'Gridded cities, covered drains and standardised weights at Mohenjo-daro and Dholavira',
    region: 'South Asia · Indus basin',
    themes: ['urbanism', 'trade'],
    span: { start: -2600, end: -1900, anchor: -2600 },
    coord: { lon: 68.139, lat: 27.329 },
    place: { historical: 'Mohenjo-daro (Mound of the Dead)', modern: 'Larkana District, Sindh, Pakistan' },
    polity: { id: 'harappan', name: 'Indus Valley Civilisation' },
    overview:
      'Harappan cities were laid out on orthogonal streets of baked brick, with covered drains, wells, granaries and standardised chert weights. Dholavira, on an island in the Rann of Kutch, added elaborate reservoirs and stone gateways. The striking absence of a securely identified royal palace or tomb has made Harappan political organisation one of archaeology\u2019s liveliest puzzles.',
    causes: {
      structural: [
        'Monsoon-fed wheat, barley and cotton agriculture generated the surplus that supported dense, non-farming populations.',
        'Riverine and maritime exchange with the Gulf and Mesopotamia (Meluhha in cuneiform records) rewarded standardised seals, weights and craft production.',
        'Uniform brick proportions, seal conventions and weight systems lowered transaction costs across a vast, culturally coherent area.',
      ],
      trigger:
        'The integration of floodplain farming, the river and a long-distance trade network into a shared urban package around 2600 BCE produced the mature Harappan phase.',
    },
    consequences: {
      firstOrder: [
        'De-urbanisation after 1900 BCE: big cities were abandoned and population dispersed into smaller village settlements.',
        'Craft and ceramic traditions continued in post-urban cultures rather than disappearing outright.',
      ],
      secondOrder: [
        'South Asia would not see comparable urban density again until the second urbanisation of the Ganga plain, more than a millennium later.',
        'Undeciphered script and colonial-era excavation shaped later debates over whether the end of Harappan cities was caused by invasion, climate or internal change.',
      ],
    },
    historiography: {
      primary: {
        kind: 'artifact',
        citation: 'John Marshall (ed.), Mohenjo-daro and the Indus Civilization (1931); Archaeological Survey of India corpus.',
        excerpt:
          'A steatite seal shows a horned figure surrounded by animals above a short sign sequence; the same signs recur on thousands of seals and are paired with standardised chert weights. The material record documents plumbing and measurement and is still silent on names and dynasties.',
      },
      interpretations: [
        {
          school: 'Early colonial archaeology',
          claim: 'Marshall and others read the cities through a Mesopotamian lens and imagined priest-kings; the lack of palaces was treated as an anomaly.',
        },
        {
          school: 'Postcolonial / South Asian agency',
          claim: 'Scholars such as Kenoyer emphasise indigenous craft specialisation, decentralised corporate authority and a distinct Harappan cultural logic.',
        },
        {
          school: 'Climate and systems archaeology',
          claim: 'Paleoclimate and settlement data point to a weakening summer monsoon, a shifting Ghaggar-Hakra system and gradual de-urbanisation rather than a single foreign invasion.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Egypt',
        text: 'The Old Kingdom was concentrating labour on pyramid complexes: Djoser\u2019s step pyramid was already a century old and Giza was rising within a few generations.',
      },
      {
        region: 'Mesopotamia',
        text: 'Early Dynastic city-states such as Ur, Uruk and Lagash used cuneiform scribes and temple economies, and the Royal Cemetery of Ur was not far in the future.',
      },
      {
        region: 'China',
        text: 'Late Neolithic Longshan communities along the Yellow River were developing walled settlements and early copper-working before the Erlitou state.',
      },
    ],
    links: { wikipedia: 'Indus Valley Civilisation', commons: 'Category:Indus Valley Civilisation' },
  },
  {
    id: 'hammurabi-code',
    order: 2,
    title: 'Code of Hammurabi & Babylonian Statecraft',
    subtitle: 'Lex talionis, class-stratified justice and the stele as royal administration',
    region: 'West Asia · Mesopotamia',
    themes: ['empires', 'science'],
    span: { start: -1792, end: -1750, anchor: -1754 },
    coord: { lon: 44.4208, lat: 32.5364 },
    place: { historical: 'Babylon (B\u0101bilim)', modern: 'Hillah, Babil Governorate, Iraq' },
    polity: { id: 'old-babylonian', name: 'Old Babylonian Empire' },
    overview:
      'Hammurabi\u2019s laws were carved on a diorite stele, framed as a royal commission from the gods, and cover contracts, courts, family law, and injuries with tariffs and penalties graded by social rank. They are the most complete surviving legal compilation from the early second millennium BCE and a statement of palace authority as much as a working statute book.',
    causes: {
      structural: [
        'Competition among Isin, Larsa, Mari and Babylon relied on irrigation, scribal administration and mobilised labour.',
        'An urban economy of temples, merchants, elders and palace dependants needed predictable rules for debt, contracts and inheritance.',
        'Conquest made Hammurabi ruler of multiple legal customs, creating pressure for a single royal idiom.',
      ],
      trigger:
        'After defeating Larsa in 1763 BCE and Mari in 1761 BCE, Hammurabi controlled an unprecedented Babylonian core; the stele was erected late in his reign as a public assertion of that unified order.',
    },
    consequences: {
      firstOrder: [
        'Royal courts and judges gained a reference text; penalties were formally differentiated among an elite (aw\u012blum), commoners (mu\u0161k\u0113num) and enslaved people (wardum).',
        'The stele became an instrument of royal ideology, displaying the king as the guarantor of justice before Marduk and Shamash.',
      ],
      secondOrder: [
        'Scribal schools copied and transmitted the text, and similar legal compilations appear in later Assyrian and biblical traditions.',
        'The phrase \u201can eye for an eye\u201d entered global legal memory, often stripped of the class distinctions that structure the actual Code.',
      ],
    },
    historiography: {
      primary: {
        kind: 'quote',
        citation: 'Code of Hammurabi \u00a7196, trans. L. W. King (1915).',
        excerpt:
          '\u201cIf a man put out the eye of another man, his eye shall be put out.\u201d Neighbouring articles make clear that the penalty depends on the ranks of both parties, not on the injury alone.',
      },
      interpretations: [
        {
          school: 'Functionalist legal history',
          claim: 'The Code records settled practice and served as a training text for judges and scribes.',
        },
        {
          school: 'Royal ideology',
          claim: 'The prologue and stele format matter as much as the articles: law is presented as divine order mediated by the king.',
        },
        {
          school: 'Social-history / stratification',
          claim: 'The tariff-like gradations reveal a hierarchical society in which status, gender and dependency determined legal exposure.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Egypt',
        text: 'The Middle Kingdom was fragmenting into the 13th Dynasty; the Hyksos ascendancy followed within a century.',
      },
      {
        region: 'China',
        text: 'The Erlitou state in the Yellow River valley was producing palace compounds and bronze casting before the Shang consolidation.',
      },
      {
        region: 'South Asia',
        text: 'Harappan cities had already de-urbanised; the post-urban phase continued in Sindh and Gujarat.',
      },
    ],
    links: { wikipedia: 'Code of Hammurabi', wikidata: 'Q16560' },
  },
  {
    id: 'bronze-age-collapse',
    order: 3,
    title: 'Late Bronze Age Collapse & the Sea Peoples',
    subtitle: 'A connected palace world unravels across the Aegean, Anatolia and the Levant',
    region: 'Eastern Mediterranean · West Asia',
    themes: ['empires', 'revolutions'],
    span: { start: -1200, end: -1150, anchor: -1200 },
    coord: { lon: 34.615, lat: 40.019 },
    place: { historical: '\u1e2aattu\u0161a, capital of \u1e2aatti', modern: 'Bo\u011fazkale, \u00c7orum, Türkiye' },
    polity: { id: 'hittite', name: 'Hittite Empire' },
    overview:
      'Within roughly two generations the Hittite capital was abandoned, Mycenaean palaces burned, Ugarit destroyed, and trade routes from Cyprus to the Aegean contracted sharply. Egypt survived in diminished form. Explanations have moved from a single invasion story to a cascade of drought, earthquakes, migration, and the fragility of palace-centred interdependence.',
    causes: {
      structural: [
        'Bronze production depended on tin and copper moving over long distances under palace supervision.',
        'Palace economies were highly specialised and had thin reserves for feeding their dependants when harvests failed.',
        'Elite competition, tribute extraction and chariot warfare were expensive, and legitimacy rested on visible royal success.',
      ],
      trigger:
        'A cluster of harvest failures (a broad drought horizon is visible in pollen and lake records), seismic activity and maritime raiding broke the exchange network; the Hittite capital and several Mycenaean centres fell within a few decades.',
    },
    consequences: {
      firstOrder: [
        'Collapse of the Hittite state, the Mycenaean palace system, Ugarit and Alashiya (Cyprus), while Egypt and Assyria survived in altered form.',
        'Loss of Linear B literacy in Greece and the disappearance of many palace-supported craft specialisms.',
      ],
      secondOrder: [
        'The rise of smaller Phoenician, Philistine, Aramean and Neo-Hittite polities, and the eventual spread of alphabetic scripts and iron working.',
        'The disruption reshaped later Greek memory, from the Trojan War epics to the stories of wandering heroes.',
      ],
    },
    historiography: {
      primary: {
        kind: 'quote',
        citation: 'Great Harris Papyrus, reign of Ramesses III, trans. J. H. Breasted (1906).',
        excerpt:
          '\u201cThe foreign countries made a conspiracy in their islands. All at once the lands were removed and scattered in the fray.\u201d The papyrus is a later royal account and must be read as ideology as well as reportage.',
      },
      interpretations: [
        {
          school: 'Invasion / Sea Peoples narrative',
          claim: 'Egyptian reliefs and the name \u201cSea Peoples\u201d long supported a migration-war explanation.',
        },
        {
          school: 'Systems collapse',
          claim: 'Eric Cline and others stress the interconnection of palace economies: a shock in one sector propagated because no node could substitute for another.',
        },
        {
          school: 'Climate-driven archaeology',
          claim: 'Drought proxy records and crop data argue that multi-decadal aridity undermined palace agriculture before raiders arrived.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Egypt',
        text: 'The late 19th and early 20th Dynasties were fighting off Libyans and maritime groups; Ramesses III later celebrated victories in the Medinet Habu reliefs.',
      },
      {
        region: 'China',
        text: 'Late Shang Anyang was still a major bronze-working state; the Zhou conquest came in the 11th century BCE.',
      },
      {
        region: 'South Asia',
        text: 'Rigvedic communities in the northwest were composing pastoral and sacrificial hymns that were transmitted orally for centuries.',
      },
      {
        region: 'Mesoamerica',
        text: 'The Olmec centre of San Lorenzo was flourishing in the tropical lowlands of the Gulf coast.',
      },
    ],
    links: { wikipedia: 'Late Bronze Age collapse', commons: 'Category:Late Bronze Age collapse' },
  },
  {
    id: 'magadha-rise',
    order: 4,
    title: 'Iron-Age Janapadas & the Rise of Magadha',
    subtitle: 'Rice surplus, riverine trade and elephant armies in the Ganga plain',
    region: 'South Asia · Indo-Gangetic Plain',
    themes: ['empires', 'urbanism'],
    span: { start: -600, end: -321, anchor: -600 },
    coord: { lon: 85.144, lat: 25.611 },
    place: { historical: 'P\u0101\u1e6daliputra / R\u0101jag\u1e5bha', modern: 'Patna / Rajgir, Bihar, India' },
    polity: { id: 'magadha', name: 'Magadha (Haryanka, Shishunaga, Nanda)' },
    overview:
      'From a landscape of competing mahajanapadas, Magadha in Bihar assembled the first large state in the Ganga plain. Iron tools, wet-rice cultivation, fortified towns, punch-marked coinage, elephant corps, and control of the river between the iron-rich east and the commercial west all contributed. Its Nanda treasury passed to Chandragupta Maurya in 321 BCE.',
    causes: {
      structural: [
        'Iron ploughshares and irrigation expanded rice production in the middle Ganga valley, supporting larger populations.',
        'River transport and the emerging trade between the Ganga towns and the western Deccan created tollable wealth.',
        'Warfare changed from tribe-based levies to standing forces, elephants and fortified capitals, favouring the richest janapada.',
        'Punch-marked coins and professional merchants gave rulers a monetised fiscal base.',
      ],
      trigger:
        'Bimbisara and Ajatashatru expanded Magadha by absorbing Anga and the Vajji confederacy; the Shishunaga and Nanda dynasties then concentrated the revenue and army that Chandragupta seized.',
    },
    consequences: {
      firstOrder: [
        'The Maurya empire was founded in 321 BCE with its capital at Pataliputra.',
        'Taxation, espionage, forest and mine administration were theorised in the Arthashastra tradition.',
      ],
      secondOrder: [
        'Buddhist and Jain communities flourished under Magadhan patronage, shaping South Asian religion for millennia.',
        'Administrative templates and the idea of a pan-Indic imperial capital survived through the Maurya, Gupta and later states.',
      ],
    },
    historiography: {
      primary: {
        kind: 'artifact',
        citation: 'Northern Black Polished Ware horizons, punch-marked coin hoards, and the Pali Buddhist canon (e.g. the Mahaparinibbana Sutta).',
        excerpt:
          'Fortification ramparts at Rajgir, NBPW in urban layers and silver punch-marked coins attest to a new scale of city life. The Buddhist texts describe a world of sixteen kingdoms and a Magadhan court that both Buddha and Mahavira visited.',
      },
      interpretations: [
        {
          school: 'Buddhist textual tradition',
          claim: 'The canon presents Magadha as the powerful neighbour of the Buddha\u2019s preaching career, with Ajatashatru as both patron and parricide.',
        },
        {
          school: 'Second urbanisation archaeology',
          claim: 'Excavators emphasise the material threshold of iron, rice, NBPW and coinage rather than dynastic heroics.',
        },
        {
          school: 'Political-economy / Marxist',
          claim: 'R. S. Sharma and others analyse the transition from tribal lineage states to territorial states with surplus extraction.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Achaemenid Persia',
        text: 'Cyrus the Great was expanding an empire that would eventually include Gandhara and the Indus frontier under Darius I.',
      },
      {
        region: 'Greece',
        text: 'Athens, Sparta and Corinth were experimenting with citizenship, lawgivers and hoplite war; the Ionian philosophers were active.',
      },
      {
        region: 'China',
        text: 'The Eastern Zhou Spring and Autumn period saw competing states, iron working and the teachings of Confucius (551–479 BCE).',
      },
      {
        region: 'Egypt',
        text: 'The 26th Dynasty under Necho II was rebuilding Egyptian power before the Persian conquest of 525 BCE.',
      },
    ],
    links: { wikipedia: 'Magadha', commons: 'Category:Magadha' },
  },
  {
    id: 'salamis',
    order: 5,
    title: 'Battle of Salamis & Athenian Naval Hegemony',
    subtitle: 'Trireme warfare, the Delian League and the funding of classical democracy',
    region: 'Europe · Aegean',
    themes: ['revolutions', 'empires'],
    span: { start: -480, end: -480, anchor: -480 },
    coord: { lon: 23.57, lat: 37.95 },
    place: { historical: 'Salamis (\u03a3\u03b1\u03bb\u03b1\u03bc\u03af\u03c2)', modern: 'Salamina, Attica, Greece' },
    polity: { id: 'athens', name: 'Classical Athens / Hellenic League' },
    overview:
      'The Persian fleet under Xerxes was drawn into the narrow water between Salamis and the Attic coast, where its numerical advantage could not be deployed. The Greek coalition, led at sea by Themistocles, won; Xerxes withdrew and the remaining Persian army was beaten at Plataea in 479. Athens then converted the naval alliance into the Delian League and, eventually, its own empire.',
    causes: {
      structural: [
        'Persian expansion under Cyrus and Darius incorporated Ionia and created a frontier with the Greek city-states.',
        'Athenian silver from Laurion financed a trireme fleet, and the rowers came from poorer citizens (thetes), tying naval power to democratic participation.',
        'The Ionian Revolt (499–493 BCE) and Persian retribution made another confrontation likely.',
      ],
      trigger:
        'After Thermopylae and the evacuation of Athens, Themistocles sent Xerxes a deceptive message that the Greeks were about to flee; the Persian fleet entered the narrows at dawn.',
    },
    consequences: {
      firstOrder: [
        'Xerxes withdrew to Asia; the Hellenic coalition defeated Mardonius at Plataea and Mycale in 479 BCE.',
        'Athens rebuilt its walls and became the leading naval power of the Delian League (478 BCE).',
      ],
      secondOrder: [
        'League tribute funded Athenian public buildings, festivals and rowers, while allied states lost their fleets and influence.',
        'The rivalry between Athens and Sparta matured into the Peloponnesian War (431–404 BCE), and the naval-democratic model shaped later arguments about empire and liberty.',
      ],
    },
    historiography: {
      primary: {
        kind: 'summary',
        citation: 'Herodotus, Histories VIII.40–96; Aeschylus, Persians (472 BCE).',
        excerpt:
          'Herodotus narrates the deception, the cramped battle line and the Greek victory. Aeschylus, a veteran, stages the news arriving at the Persian court: the same event seen from the losers\u2019 side as an overwhelming disaster.',
      },
      interpretations: [
        {
          school: 'Herodotean narrative',
          claim: 'The victory is read as a defence of Greek freedom against despotic number, with Themistocles as the cunning architect.',
        },
        {
          school: 'Naval-technology history',
          claim: 'Trireme design, rower training and shallow-water tactics, not moral superiority, explain the Greek advantage.',
        },
        {
          school: 'Imperial-fiscal revisionism',
          claim: 'The battle saved Athens but the league\u2019s tribute converted a defensive alliance into an empire whose beneficiaries included Athenian citizens.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Achaemenid Persia',
        text: 'Xerxes was fighting the same campaign; his court at Susa and Persepolis administered an empire from the Aegean to the Indus frontier.',
      },
      {
        region: 'Magadha',
        text: 'Ajatashatru (c. 492–460 BCE) was expanding the Magadhan state in Bihar, roughly contemporary with the Buddha\u2019s later life.',
        caseStudyId: 'magadha-rise',
      },
      {
        region: 'Carthage and Sicily',
        text: 'Gelon of Syracuse defeated a Carthaginian army at Himera in 480 BCE, a western Mediterranean mirror of the Greek-Persian contest.',
      },
      {
        region: 'China',
        text: 'Confucius was in his seventies during the late Spring and Autumn period; the Zhou royal house was already nominal.',
      },
    ],
    links: { wikipedia: 'Battle of Salamis', commons: 'Category:Battle of Salamis' },
  },
  {
    id: 'ashoka-kalinga',
    order: 6,
    title: 'Ashoka\u2019s Kalinga War & the Dhamma Edicts',
    subtitle: 'From Digvijaya to Dhammavijaya in bilingual imperial epigraphy',
    region: 'South Asia · Maurya Empire',
    themes: ['empires', 'science'],
    span: { start: -261, end: -232, anchor: -261 },
    coord: { lon: 85.838, lat: 20.192 },
    place: { historical: 'Kali\u1e45ga (Dhauli edict site)', modern: 'Dhauli, Khordha district, Odisha, India' },
    polity: { id: 'maurya', name: 'Maurya Empire' },
    overview:
      'In his eighth regnal year Ashoka attacked Kalinga. Rock Edict XIII admits the killing and deportation and describes the king\u2019s remorse and turn toward Dhamma. The Mauryan epigraphic programme then spread moral instructions and welfare measures across the subcontinent and into Greek, Aramaic and Prakrit regions. Whether this was sincere Buddhism, imperial ideology, or both remains contested.',
    causes: {
      structural: [
        'The Maurya state inherited Magadha\u2019s fiscal and military apparatus and needed to integrate regions with different languages and elites.',
        'Kalinga controlled coastal routes and fertile delta resources on the eastern edge of the empire.',
        'Buddhist and other ascetic networks offered a moral vocabulary that could travel beyond the court\u2019s military reach.',
      ],
      trigger:
        'The Kalinga campaign\u2019s casualties, recorded by Ashoka himself, preceded his public profession of Dhamma and the deployment of dhamma-mahamattas (officers of Dhamma).',
    },
    consequences: {
      firstOrder: [
        'Kalinga was annexed; edicts, wells, roads, medical support and missions to Sri Lanka and Hellenistic courts followed.',
        'Ashoka\u2019s patronage strengthened Buddhist institutions and the transmission of the canon.',
      ],
      secondOrder: [
        'The Maurya empire fragmented soon after his death (c. 232 BCE), and Pushyamitra Shunga overthrew the dynasty around 185 BCE.',
        'The edicts became a modern political symbol: the lion capital is the Indian state emblem, the Ashoka Chakra is on the national flag, and Ambedkarite Buddhism reinterpreted his legacy.',
      ],
    },
    historiography: {
      primary: {
        kind: 'quote',
        citation: 'Rock Edict XIII, trans. E. Hultzsch (1925).',
        excerpt:
          '\u201cKalinga was conquered by His Sacred and Gracious Majesty when it was eight years since his consecration. One hundred and fifty thousand were there deported, one hundred thousand were there slain, and many times as many died.\u201d The numbers are royal claims and should not be treated as a census.',
      },
      interpretations: [
        {
          school: 'Buddhist romantic',
          claim: 'The traditional Buddhist accounts (and later Ashokavadana) treat the conversion as a sincere moral transformation.',
        },
        {
          school: 'Political pragmatism',
          claim: 'Dhamma is read as a portable imperial ideology that unified a multi-ethnic state after conquest.',
        },
        {
          school: 'Postcolonial / Dalit-Buddhist',
          claim: 'Ambedkar and others reclaim Ashoka as an ethical alternative to Brahmanical hierarchy, while critics note the gap between edict and social reality.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Seleucid West Asia',
        text: 'Antiochus II Theos ruled a fractured Seleucid empire; Ashoka claims to have sent missions to Hellenistic kings.',
      },
      {
        region: 'Egypt',
        text: 'Ptolemy II Philadelphus was patronising the Library and Museum of Alexandria.',
      },
      {
        region: 'Rome',
        text: 'The First Punic War (264–241 BCE) was drawing Roman power into the Mediterranean.',
      },
      {
        region: 'China',
        text: 'Qin had not yet unified China; King Zheng of Qin was born in 259 BCE.',
      },
    ],
    links: { wikipedia: 'Ashoka', commons: 'Category:Edicts of Ashoka' },
  },
  {
    id: 'zhang-qian',
    order: 7,
    title: 'Zhang Qian & the Opening of the Overland Silk Road',
    subtitle: 'Han–Xiongnu diplomacy, Fergana horses and trans-Eurasian exchange',
    region: 'East Asia · Central Asia',
    themes: ['trade', 'empires'],
    span: { start: -138, end: -119, anchor: -138 },
    coord: { lon: 108.95, lat: 34.2667 },
    place: { historical: 'Chang\u2019an (\u9577\u5b89)', modern: 'Xi\u2019an, Shaanxi, China' },
    polity: { id: 'han', name: 'Han dynasty' },
    overview:
      'Emperor Wu sent Zhang Qian west in 138 BCE to find the Yuezhi and forge an alliance against the Xiongnu. He was captured, spent years among the Xiongnu, reached Dayuan, Kangju and Daxia (Bactria), and returned with detailed intelligence about Central Asian states. The diplomatic mission failed, but its report reshaped Han strategy and trade.',
    causes: {
      structural: [
        'The Han-Xiongnu war made Central Asian alliances strategically valuable.',
        'Han court demand for jade, horses and exotic goods, and the capacity to produce silk, created a commercial gradient across Eurasia.',
        'Oasis city-states and pastoral confederations were already exchanging goods across the Pamirs before Han envoys arrived.',
      ],
      trigger:
        'Emperor Wu dispatched Zhang Qian in 138 BCE; his extraordinary travels and report of the \u201cwestern regions\u201d convinced the court that Central Asia was both a threat environment and an opportunity.',
    },
    consequences: {
      firstOrder: [
        'Han missions multiplied and the Hexi Corridor was absorbed into the empire, securing the route.',
        'The Fe-gana \u201cblood-sweating horses\u201d became a military obsession, leading to the Han expedition against Dayuan (104–101 BCE).',
      ],
      secondOrder: [
        'Silk, horses, grapes, alfalfa, glass and metals moved across Eurasia, and Buddhism would later travel the same corridors.',
        'The concept of a connected Silk Road was later romanticised; modern historians stress many routes, local intermediaries and episodic trade rather than a single road.',
      ],
    },
    historiography: {
      primary: {
        kind: 'summary',
        citation: 'Sima Qian, Shiji 123 (Dayuan), c. 94 BCE.',
        excerpt:
          'Sima Qian recounts Zhang Qian\u2019s detention by the Xiongnu, his escape through Dayuan and Kangju, and the court\u2019s fascination with the rich settlements of Daxia. The chapter is a court history, written by a Han official with his own political grievances.',
      },
      interpretations: [
        {
          school: 'Silk diplomacy',
          claim: 'The mission is read as a state-sponsored opening of exchange, with Zhang Qian as the proto-ambassador of the Silk Road.',
        },
        {
          school: 'Commercial / world-systems history',
          claim: 'Scholars emphasise demand, merchant diasporas and steppe intermediaries; the Han envoy is not merely the cause of trade.',
        },
        {
          school: 'Revisionist Silk Road',
          claim: 'Warwick Ball and others argue that the \u201cSilk Road\u201d is an anachronistic label and that sea routes carried more bulk goods than the overland corridor.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Han China',
        text: 'Emperor Wu was centralising government and fighting the Xiongnu; the same court sponsored Confucian academies and frontier colonization.',
      },
      {
        region: 'Parthia',
        text: 'Mithridates I was expanding Parthian power into Mesopotamia and had reached the Indus borderlands earlier in the century.',
      },
      {
        region: 'Rome',
        text: 'The Numantine War in Spain and the tribunate of Tiberius Gracchus (133 BCE) were testing the Roman Republic\u2019s agrarian order.',
      },
      {
        region: 'South Asia',
        text: 'The Shunga dynasty under Pushyamitra held Magadha after the Maurya collapse, while Indo-Greek kings ruled in the northwest.',
      },
    ],
    links: { wikipedia: 'Zhang Qian', commons: 'Category:Zhang Qian' },
  },
  {
    id: 'rubicon-republic',
    order: 8,
    title: 'Fall of the Roman Republic & the Crossing of the Rubicon',
    subtitle: 'Legionary loyalty, agrarian inequality and the end of republican norms',
    region: 'Europe · Mediterranean',
    themes: ['empires', 'revolutions'],
    span: { start: -49, end: -27, anchor: -49 },
    coord: { lon: 12.39, lat: 44.09 },
    place: { historical: 'Rubicon (r\u012bvus) crossing', modern: 'Savignano sul Rubicone, Emilia-Romagna, Italy' },
    polity: { id: 'rome', name: 'Roman Republic \u2192 Principate' },
    overview:
      'On 10 January 49 BCE Caesar led the XIII Legion across the Rubicon, the boundary of his province, into Italy. Civil war followed; Caesar was dictator, then assassinated in 44. The Second Triumvirate proscribed its enemies, Octavian defeated Antony and Cleopatra at Actium in 31 BCE, and in 27 BCE he became Augustus, the first princeps.',
    causes: {
      structural: [
        'Latifundia and slave agriculture displaced smallholders; landless veterans looked to commanders for farms and pay.',
        'Provincial commands gave generals armies whose client loyalty outweighed the Republic\u2019s rotating magistracy.',
        'Senatorial oligarchy blocked reform, while the tribunate and popular assemblies became weapons of rival dynasts.',
        'Conquest and slavery generated enormous wealth for an elite, intensifying constitutional crisis and class tension.',
      ],
      trigger:
        'The Senate demanded that Caesar disband his army before standing for consul; rather than comply, he crossed into Italy and began the civil war with Pompey and the optimates.',
    },
    consequences: {
      firstOrder: [
        'Civil war, Pompey\u2019s death in Egypt, Caesar\u2019s dictatorship and his assassination on 15 March 44 BCE.',
        'The triumviral proscriptions and the final war against Antony ended republican government in practice.',
      ],
      secondOrder: [
        'The Principate preserved republican forms while concentrating military power in the emperor; the Pax Romana followed.',
        'Republican rhetoric survived as a vocabulary of liberty used by later revolutions and critics of Caesarism.',
      ],
    },
    historiography: {
      primary: {
        kind: 'artifact',
        citation: 'Caesar\u2019s denarius inscribed CAESAR \u00b7 DICT \u00b7 PERPETVO (44 BCE); Suetonius, Divus Julius 32.',
        excerpt:
          'The coin names Caesar dictator perpetuus and shows a wreathed portrait, an unmissable visual claim to permanent authority. Suetonius reports the dice metaphor at the river: \u201cthe die is cast\u201d in later tradition.',
      },
      interpretations: [
        {
          school: 'Constitutionalist',
          claim: 'Caesar destroyed a working constitution; the Senate defended legitimate order against a warlord.',
        },
        {
          school: 'Structural / military-client',
          claim: 'The Republic\u2019s institutions had already been hollowed out by professional armies and imperial scale; Caesar accelerated an inevitable crisis.',
        },
        {
          school: 'Agrarian / social-history',
          claim: 'The Gracchan land question and the dispossession of peasants created the recruits for both sides.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Han China',
        text: 'Emperor Xuan was consolidating Han rule; court Confucianism and frontier administration were expanding, and Wang Mang would usurp the throne only in 9 CE.',
      },
      {
        region: 'Egypt',
        text: 'Cleopatra VII and Ptolemy XIII were locked in a dynastic struggle that Caesar would soon intervene in.',
      },
      {
        region: 'Parthia',
        text: 'Orodes II had defeated Crassus at Carrhae in 53 BCE, a wound Rome remembered.',
      },
      {
        region: 'South Asia',
        text: 'The Shunga world was fragmenting; Indo-Greek and other regional polities held the northwest.',
      },
    ],
    links: { wikipedia: 'Crossing the Rubicon', commons: 'Category:Roman Republic' },
  },
  {
    id: 'kushan-gandhara',
    order: 9,
    title: 'Kushan Empire & Gandharan Greco-Buddhist Synthesis',
    subtitle: 'Silk Road tariffs, gold coinage and the image of the Buddha',
    region: 'South Asia · Central Asia',
    themes: ['trade', 'science', 'empires'],
    span: { start: 30, end: 375, anchor: 127 },
    coord: { lon: 71.578, lat: 34.015 },
    place: { historical: 'Puru\u1e63apura (Gandh\u0101ra)', modern: 'Peshawar, Khyber Pakhtunkhwa, Pakistan' },
    polity: { id: 'kushan', name: 'Kushan Empire' },
    overview:
      'The Kushans, descendants of the Yuezhi, built an empire from Bactria across Gandhara into northern India. Their gold coins circulated along the Silk Road, and their patronage helped establish anthropomorphic images of the Buddha, Bodhisattvas and Buddhist monasteries. Gandharan sculpture combines Hellenistic drapery and Indian iconography in a style that later travelled to Central Asia and China.',
    causes: {
      structural: [
        'Yuezhi migration and the collapse of Greco-Bactrian power created a new steppe-descended elite in the region.',
        'Silk Road exchange between Han China, Parthia, India and Rome generated customs revenue and demand for luxury goods.',
        'Buddhist monastic communities needed lay patronage, and merchants benefited from monasteries as trust networks and rest stops.',
      ],
      trigger:
        'Kujula Kadphises unified the Yuezhi around the first century CE; Kanishka\u2019s reign (usually placed in the early second century, chronology debated) consolidated a trans-Pamir empire and its Buddhist iconography.',
    },
    consequences: {
      firstOrder: [
        'Anthropomorphic Buddha and Bodhisattva images became canonical in Gandhara and Mathura.',
        'Monastic networks and portable texts carried Buddhism across the Pamirs into Central Asia and Han China.',
      ],
      secondOrder: [
        'Gandharan style influenced later Buddhist art from Dunhuang to Japan, though each region evolved distinct local forms.',
        'Kushan coin designs and Bactrian inscriptions provide key evidence for a still-disputed chronology of South Asian history.',
      ],
    },
    historiography: {
      primary: {
        kind: 'artifact',
        citation: 'Kanishka reliquary, Peshawar Museum (found near Shah-ji-ki-Dheri, 1908).',
        excerpt:
          'The inscribed reliquary names Kanishka in the first year of his era and bears small Buddha figures. Coins pair Bactrian legends with Greek, Iranian and Indian deities, a material index of the empire\u2019s composite religious vocabulary.',
      },
      interpretations: [
        {
          school: 'Hellenistic influence',
          claim: 'Early scholars traced the Buddha image to Greek craftsmen and Apollonian models.',
        },
        {
          school: 'Indian-origin / hybridity',
          claim: 'Later art historians argue for Indian iconographic roots, local workshops and a two-way synthesis rather than Greek authorship.',
        },
        {
          school: 'Buddhist economic history',
          claim: 'Monasteries are analysed as institutions of trust, banking and long-distance merchant support.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Rome',
        text: 'Hadrian ruled in 127 CE, consolidating frontiers and reviving monumental building; Roman gold reached Indian ports.',
      },
      {
        region: 'Han China',
        text: 'Emperor Shun presided over a weakening Eastern Han court, while envoys and Buddhist communities entered via the northwest.',
      },
      {
        region: 'Parthia',
        text: 'Vologases III held the Iranian plateau, competing with Kushan and Roman interests along the trade routes.',
      },
      {
        region: 'South India',
        text: 'The Satavahana and Chera worlds were linked to Roman maritime trade (see the Muziris study).',
        caseStudyId: 'muziris-trade',
      },
    ],
    links: { wikipedia: 'Kushan Empire', commons: 'Category:Kushan Empire' },
  },
  {
    id: 'muziris-trade',
    order: 10,
    title: 'Indian Ocean Monsoon Navigation & Muziris–Roman Trade',
    subtitle: 'Hippalus winds, pepper, bullion and the archaeology of Pattanam',
    region: 'South Asia · Indian Ocean',
    themes: ['trade', 'urbanism'],
    span: { start: 50, end: 250, anchor: 77 },
    coord: { lon: 76.214, lat: 10.153 },
    place: { historical: 'Muziris (\u039c\u03bf\u03c5\u03b6\u03b9\u03c1\u03af\u03c2)', modern: 'Pattanam near Kodungallur, Kerala, India' },
    polity: { id: 'chera', name: 'Chera kingdom' },
    overview:
      'Roman traders learned to ride the monsoon across the Indian Ocean rather than hug the coast. Muziris on the Malabar coast became the great pepper port; the Periplus of the Erythraean Sea describes it, Roman amphorae and coins appear at Pattanam, and Pliny complained that pepper, gems and spices drained gold from Rome. The port declined after the third century and the focus shifted south to Kollam.',
    causes: {
      structural: [
        'Monsoon wind cycles made a direct Arabian Sea crossing possible both ways within a single year.',
        'Roman elite demand for pepper, pearls, ivory and textiles was matched by Indian demand for gold and wine.',
        'Chera ports collected tolls and offered ships, warehouses and merchant communities.',
      ],
      trigger:
        'The practical mastery of the southwest and northeast monsoons, conventionally associated with the pilot Hippalus, turned the Red Sea–Malabar crossing into a regular commercial route under the Julio-Claudians.',
    },
    consequences: {
      firstOrder: [
        'Roman coin hoards, amphora sherds and glass beads appear along the Malabar coast, while pepper and gems reached Rome.',
        'Pliny the Elder estimated a vast annual bullion drain from the Roman treasury to India, China and Arabia, a figure that reflects anxiety as much as accounting.',
      ],
      secondOrder: [
        'The route outlasted Rome: Jewish, Christian, Muslim and later European merchants reused the monsoon network.',
        'Muziris\u2019s identification with modern Kodungallur, and Pattanam as its archaeological candidate, remains debated, a reminder that port names are not stable places.',
      ],
    },
    historiography: {
      primary: {
        kind: 'summary',
        citation: 'Periplus of the Erythraean Sea \u00a756 (c. 40–70 CE).',
        excerpt:
          'The anonymous Greek navigator describes Muziris as a fortified port under Keprobotras, receiving Roman coin and exporting pepper, pearls and tortoise shell. His practical sailing notes are a merchant\u2019s manual, not a court chronicle.',
      },
      interpretations: [
        {
          school: 'Roman bullion-drain history',
          claim: 'Pliny and later historians read the trade as an imperial balance-of-payments problem.',
        },
        {
          school: 'Indian Ocean network history',
          claim: 'K. N. Chaudhuri and others emphasise multi-directional exchange, local shipping and South Asian agency.',
        },
        {
          school: 'Archaeological skepticism',
          claim: 'Critics note that Muziris has never been securely located and that amphora fragments do not prove a Roman colony.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Rome',
        text: 'Vespasian and then Titus ruled in the 70s CE; the Colosseum was under construction and the empire was nearing its greatest extent.',
      },
      {
        region: 'Kushan northwest',
        text: 'Kushan power and Buddhist patronage were consolidating Gandhara (see the Kushan study).',
        caseStudyId: 'kushan-gandhara',
      },
      {
        region: 'Han China',
        text: 'Emperor Zhangdi\u2019s court was administering a far-flung empire; Han envoys had opened Central Asian routes, and Buddhist communities were establishing themselves at Luoyang.',
      },
      {
        region: 'Axum',
        text: 'The Red Sea kingdom was a rising intermediary between the Mediterranean and Indian Ocean, long before Ezana\u2019s Christianity.',
      },
    ],
    links: { wikipedia: 'Muziris', commons: 'Category:Muziris' },
  },
  {
    id: 'gupta-nalanda',
    order: 11,
    title: 'Gupta Golden Age & Nalanda\u2019s Knowledge Network',
    subtitle: 'Place-value mathematics, Sanskrit cosmopolitanism and monastic scholarship',
    region: 'South Asia · Magadha',
    themes: ['science', 'urbanism', 'empires'],
    span: { start: 320, end: 550, anchor: 499 },
    coord: { lon: 85.444, lat: 25.136 },
    place: { historical: 'N\u0101land\u0101 Mah\u0101vih\u0101ra', modern: 'Nalanda, Bihar, India' },
    polity: { id: 'gupta', name: 'Gupta Empire' },
    overview:
      'The Gupta kings rebuilt a north Indian imperial order after Kushan contraction. Their courts patronised Sanskrit poetry, temple architecture and astronomical scholarship, while Buddhist monasteries such as Nalanda accumulated manuscripts, teachers and students from across Asia. Aryabhata\u2019s Aryabhatiya (499 CE) is the emblem of the period\u2019s mathematical achievement; Xuanzang later described Nalanda as a residential university with thousands of monks.',
    causes: {
      structural: [
        'Post-Kushan urban and commercial recovery gave elite patrons wealth to endow temples and monasteries.',
        'Sanskrit became a shared administrative and literary language across competing regional courts.',
        'Buddhist lay donations and land grants created permanent monastic institutions with libraries and teachers.',
      ],
      trigger:
        'Gupta patronage and monastic endowment concentrated scholars at Nalanda, while Aryabhata\u2019s compact Sanskrit textbook (499 CE) codified astronomical and mathematical methods that travelled widely.',
    },
    consequences: {
      firstOrder: [
        'Mathematics and astronomy advanced: sine tables, eclipse theory, algorithms for indeterminate equations and an approximation of \u03c0.',
        'Nalanda became a trans-Asian centre attracting Chinese, Tibetan and Korean pilgrims and shaping Buddhist curricula.',
      ],
      secondOrder: [
        'Indian astronomical and numerical methods reached Abbasid Baghdad and later Latin Europe, feeding algebra and the decimal system.',
        'Nalanda was sacked around 1200 CE during Turkish conquests; its memory became central to modern debates about Indian scientific heritage and secularism.',
      ],
    },
    historiography: {
      primary: {
        kind: 'summary',
        citation: 'Aryabhata, Aryabhatiya (499 CE); Xuanzang, Si-yu-ki (Da Tang Xiyu Ji, 646 CE).',
        excerpt:
          'Aryabhata gives a circumference of 62,832 for a diameter of 20,000 (\u03c0 \u2248 3.1416), a table of sines and an eclipse model using shadow cones. Decimal place-value with a zero symbol is documented in Indian inscriptions and in Brahmagupta\u2019s writings a century later. Xuanzang describes Nalanda\u2019s lecture halls, monks and rigorous debate.',
      },
      interpretations: [
        {
          school: 'Golden Age nationalism',
          claim: 'The Gupta era is presented as a classical flowering of Hindu and Sanskrit civilisation.',
        },
        {
          school: 'Regionalisation revisionism',
          claim: 'Historians such as Romila Thapar stress regional variation, inequality and the coexistence of Brahmanical and Buddhist institutions rather than a unified golden age.',
        },
        {
          school: 'History of science transmission',
          claim: 'Scholars track specific algorithms and texts through Persian, Arabic and Latin translations instead of attributing whole disciplines to one civilisation.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Sasanian Persia',
        text: 'Kavad I and then Khosrow I were centralising a Zoroastrian empire and sponsoring medical and astronomical learning at Gundeshapur.',
      },
      {
        region: 'Byzantium',
        text: 'Anastasius and Justin I ruled a Mediterranean empire before Justinian\u2019s reconquests and legal codification.',
      },
      {
        region: 'China',
        text: 'The Southern Qi and then Liang dynasties in the south competed with Northern Wei, a period of Buddhist translation and political fragmentation.',
      },
      {
        region: 'Mesoamerica',
        text: 'The Maya Classic cities such as Tikal and Teotihuacan\u2019s far-reaching influence were at their height.',
      },
    ],
    links: { wikipedia: 'Gupta Empire', commons: 'Category:Gupta Empire' },
  },
  {
    id: 'justinian-plague',
    order: 12,
    title: 'Justinian\u2019s Plague & the Nika Riots',
    subtitle: 'Hippodrome politics, legal codification and the first pandemic',
    region: 'Europe · Eastern Mediterranean',
    themes: ['empires', 'revolutions', 'science'],
    span: { start: 532, end: 542, anchor: 541 },
    coord: { lon: 28.9784, lat: 41.0082 },
    place: { historical: 'Constantinople (\u039a\u03c9\u03bd\u03c3\u03c4\u03b1\u03bd\u03c4\u03b9\u03bd\u03bf\u03cd\u03c0\u03bf\u03bb\u03b9\u03c2)', modern: 'Istanbul, Türkiye' },
    polity: { id: 'byzantium', name: 'Byzantine (Eastern Roman) Empire' },
    overview:
      'In January 532 the Blues and Greens united against Justinian\u2019s tax officials during the Nika riot; the emperor considered flight before Theodora stiffened his resolve and his generals massacred the crowd in the Hippodrome. He then rebuilt Hagia Sophia and codified Roman law. Nine years later plague arrived from Egypt on grain ships, killing a large share of the capital and spreading across the Mediterranean and beyond.',
    causes: {
      structural: [
        'Justinian\u2019s reconquests and building programme strained a fiscally fragile empire, while taxation and corruption inflamed the Hippodrome factions.',
        'The circus factions were social coalitions as well as sports teams, capable of toppling regimes.',
        'Grain fleets, rat populations and urban density across the Mediterranean created an efficient corridor for Yersinia pestis.',
      ],
      trigger:
        'The Nika riot of 532 and the plague\u2019s arrival at Pelusium in 541 were paired shocks: one political and one epidemiological. The plague reached Constantinople in 542 and recurred for centuries.',
    },
    consequences: {
      firstOrder: [
        'The riot ended with a massacre of tens of thousands (the sources\u2019 figure), Hagia Sophia was rebuilt, and the Corpus Juris Civilis reorganised Roman law.',
        'Plague mortality disrupted taxation, agriculture and military recruitment across the empire.',
      ],
      secondOrder: [
        'A weakened fiscal base made the Byzantine–Sasanian war of the seventh century harder to survive, a link to early Islamic conquests that historians weight differently.',
        'The Justinianic plague is now studied as part of a long history of Yersinia pestis pandemics, not a single isolated catastrophe.',
      ],
    },
    historiography: {
      primary: {
        kind: 'quote',
        citation: 'Procopius, Wars II.22, trans. H. B. Dewing (1914).',
        excerpt:
          '\u201cDuring these times there was a pestilence, by which the whole human race came near to being annihilated.\u201d Procopius, an eyewitness at Constantinople, also reports court politics in the same history and is famously hostile in his Secret History.',
      },
      interpretations: [
        {
          school: 'Gibbonian decline',
          claim: 'Plague and Justinian\u2019s overreach are seen as a turning point in the fall of the classical Mediterranean order.',
        },
        {
          school: 'Resilience / continuity',
          claim: 'John Haldon and others stress that states, cities and Christianity continued; demographic catastrophe was uneven and longer-term transition dominated.',
        },
        {
          school: 'Climate and disease history',
          claim: 'A 536 volcanic dust veil, crop failures and plague are analysed together, while ancient DNA confirms Yersinia pestis in early medieval burials.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Sasanian Persia',
        text: 'Khosrow I was reforming taxation and administration; his sack of Antioch in 540 began a renewed war with Byzantium.',
      },
      {
        region: 'China',
        text: 'The Liang dynasty in the south and Northern Wei successors in the north were immersed in Buddhist translation and civil war.',
      },
      {
        region: 'Axum',
        text: 'The Aksumite kingdom remained a Red Sea trading power, though its political centre was shifting inland toward the Ethiopian highlands.',
      },
      {
        region: 'South Asia',
        text: 'Post-Gupta regional kingdoms were consolidating while Buddhist monastic centres like Nalanda grew (see the Gupta study).',
        caseStudyId: 'gupta-nalanda',
      },
    ],
    links: { wikipedia: 'Plague of Justinian', commons: 'Category:Plague of Justinian' },
  },
  {
    id: 'house-of-wisdom',
    order: 13,
    title: 'Abbasid House of Wisdom in Baghdad',
    subtitle: 'A translation economy, paper and the making of algebra',
    region: 'West Asia · Mesopotamia',
    themes: ['science', 'trade', 'urbanism'],
    span: { start: 750, end: 1000, anchor: 830 },
    coord: { lon: 44.3661, lat: 33.3152 },
    place: { historical: 'Baghd\u0101d (Mad\u012bnat as-Sal\u0101m)', modern: 'Baghdad, Iraq' },
    polity: { id: 'abbasid', name: 'Abbasid Caliphate' },
    overview:
      'The Abbasid court at Baghdad sponsored a translation movement that rendered Greek, Syriac, Persian and Sanskrit works into Arabic. Paper from Samarkand, a multilingual bureaucracy and caliphal patronage created a knowledge economy in which al-Khwarizmi wrote on algebra and Indian numbers, Hunayn ibn Ishaq translated Galen, and the Banu Musa sponsored astronomical and mechanical research. \u201cHouse of Wisdom\u201d is a name from the sources, but its institutional reality has been debated.',
    causes: {
      structural: [
        'The Abbasid revolution (750) drew on Persian bureaucratic traditions and needed legitimacy beyond Arab tribal aristocracy.',
        'Paper-making, imported from Tang China via Central Asia, made copying cheaper than parchment or papyrus.',
        'Greek, Persian and Indian knowledge was available through conquered populations and long-distance trade.',
        'Patronage competition among caliphs, viziers and wealthy families made scholarship a route to status.',
      ],
      trigger:
        'Al-Ma\u2019mun\u2019s caliphate (813–833) and the founding of the Bayt al-Hikma around 830 crystallised court patronage, though translation had begun under earlier Abbasids.',
    },
    consequences: {
      firstOrder: [
        'A vast Arabic scientific, medical and philosophical corpus was created, including algebra, optics, hospital medicine and astronomical tables.',
        'Baghdad became a magnet for scholars from across the Islamic world and beyond.',
      ],
      secondOrder: [
        'Translations into Latin in Toledo and Sicily from the 12th century helped reshape European universities and science.',
        'Modern debates over the \u201cIslamic golden age\u201d now stress the role of non-Muslim translators, local patrons and the uneven survival of texts.',
      ],
    },
    historiography: {
      primary: {
        kind: 'summary',
        citation: 'Al-Khwarizmi, Kitab al-Jabr wa-l-Muqabala (c. 820), trans. F. Rosen (1831).',
        excerpt:
          'In his preface al-Khwarizmi presents algebra as a practical art for inheritance, contracts, surveying and commerce, and promises to solve \u201cwhat is difficult and complex\u201d in calculation. He then works with equations in words, not modern symbols.',
      },
      interpretations: [
        {
          school: 'Golden-age romanticism',
          claim: 'Baghdad is portrayed as a singular beacon of reason between two dark ages.',
        },
        {
          school: 'Gutas revisionism',
          claim: 'Dimitri Gutas argues the translation movement was driven by Abbasid court ideology and social demand, and that the \u201cHouse\u201d was less a research institute than a library complex.',
        },
        {
          school: 'Global history of knowledge',
          claim: 'Scholars trace specific texts and instruments across Greek, Syriac, Sanskrit, Arabic, Persian and Latin milieus, emphasising translation as creative labour.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Tang China',
        text: 'Around 830 the Tang court under Wenzong was struggling with eunuch power and regional commands; paper and printing technologies were maturing.',
      },
      {
        region: 'Carolingian Europe',
        text: 'Louis the Pious\u2019s sons fractured the Frankish empire, whose scriptoria preserved Latin texts with far less scientific breadth.',
      },
      {
        region: 'South Asia',
        text: 'The Rashtrakutas under Amoghavarsha and the Pala kings patronised Jain, Buddhist and Hindu learning in a multilingual landscape.',
      },
      {
        region: 'Mesoamerica',
        text: 'Classic Maya cities were declining amid drought and political fragmentation, even as Mesoamerican astronomy continued.',
      },
    ],
    links: { wikipedia: 'House of Wisdom', commons: 'Category:House of Wisdom' },
  },
  {
    id: 'chola-srivijaya',
    order: 14,
    title: 'Chola Naval Expeditions to Srivijaya',
    subtitle: 'Bay of Bengal hegemony, strait chokepoints and Tamil merchant guilds',
    region: 'South Asia · Southeast Asia',
    themes: ['empires', 'trade'],
    span: { start: 1025, end: 1025, anchor: 1025 },
    coord: { lon: 79.842, lat: 10.766 },
    place: { historical: 'Nagapattinam / Kadaram (Kedah)', modern: 'Nagapattinam, Tamil Nadu, India' },
    polity: { id: 'chola', name: 'Chola Empire' },
    overview:
      'Rajendra Chola I, son of Rajaraja I, sent a naval expedition across the Bay of Bengal against Srivijaya in 1025. A Tanjavur inscription boasts of capturing Kadaram and other ports. The raid combined imperial prestige with the commercial interests of Tamil merchant guilds and the Buddhist/Chola port institutions at Nagapattinam. It did not create a lasting Chola occupation of Sumatra or the Malay Peninsula.',
    causes: {
      structural: [
        'Chola revenue depended on Indian Ocean trade, and Srivijaya controlled the Malacca strait gateway to China.',
        'Tamil merchant guilds (the Ayyavole and others) needed port access and diplomatic protection.',
        'Naval power and elephant warfare gave the Cholas capabilities far beyond the Kaveri delta.',
      ],
      trigger:
        'Srivijaya\u2019s commercial dominance and probably a diplomatic dispute prompted Rajendra\u2019s expedition, celebrated in the Tanjavur inscription as a conquest of Kadaram.',
    },
    consequences: {
      firstOrder: [
        'Srivijaya ports were attacked and its prestige damaged; Tamil merchants gained leverage across the Bay of Bengal.',
        'Chola embassies to Song China multiplied, linking trade and tribute diplomacy.',
      ],
      secondOrder: [
        'The strait trade shifted among Srivijaya, Kedah, Melaka and Chinese ports over the following centuries.',
        'The expedition became a touchstone in modern Tamil cultural memory, while historians caution that conquest inscriptions are not administrative records.',
      ],
    },
    historiography: {
      primary: {
        kind: 'summary',
        citation: 'Tanjavur (Tanjore) inscription of Rajendra I; South Indian Inscriptions volumes.',
        excerpt:
          'The inscription lists captured places, including Kadaram, and describes a fleet sent across the sea. Its rhetoric is royal victory, not a census of occupation: the Cholas did not rule Srivijaya for a century.',
      },
      interpretations: [
        {
          school: 'Imperial conquest',
          claim: 'Nationalist and early colonial histories treat the raid as proof of a Tamil maritime empire.',
        },
        {
          school: 'Commercial-diplomatic raid',
          claim: 'Maritime historians emphasise trade routes, guilds and negotiated port access rather than territorial empire.',
        },
        {
          school: 'Source-critical revisionism',
          claim: 'Inscriptions are celebratory and one-sided; Chinese and Southeast Asian sources show a rapid return to local rule.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Song China',
        text: 'Emperor Renzong presided over a wealthy commercial state whose ports received Indian Ocean and Southeast Asian shipping.',
      },
      {
        region: 'Fatimid Egypt',
        text: 'Al-Zahir ruled Cairo, a hub of the Red Sea and Mediterranean trade.',
      },
      {
        region: 'Srivijaya',
        text: 'The maritime kingdom in Sumatra and the Malay Peninsula was the expedition\u2019s target, controlling the strait between India and China.',
      },
      {
        region: 'England',
        text: 'Canute the Great was consolidating a North Sea empire, a reminder that maritime power took very different forms in the Atlantic.',
      },
    ],
    links: { wikipedia: 'Rajendra I', commons: 'Category:Chola Empire' },
  },
  {
    id: 'manzikert',
    order: 15,
    title: 'Battle of Manzikert & the Transformation of Anatolia',
    subtitle: 'Seljuk horse archers, Byzantine factionalism and the road to the Crusades',
    region: 'West Asia · Anatolia',
    themes: ['empires', 'revolutions'],
    span: { start: 1071, end: 1071, anchor: 1071 },
    coord: { lon: 42.544, lat: 39.145 },
    place: { historical: 'Manzikert (\u039c\u03b1\u03bd\u03c4\u03b6\u03b9\u03ba\u03ad\u03c1\u03c4)', modern: 'Malazgirt, Mu\u015f, Türkiye' },
    polity: { id: 'byzantium', name: 'Byzantine Empire \u2192 Seljuk Sultanate of Rum' },
    overview:
      'Emperor Romanos IV Diogenes met Alp Arslan\u2019s Seljuk army at Manzikert in 1071. Byzantine divisions, unreliable mercenaries and a contested command led to the emperor\u2019s capture. He was released, but the Doukas faction deposed and blinded him, and civil war left Anatolia open to Turkman raiders and settlers. The Sultanate of Rum emerged, and Alexios Komnenos\u2019s appeals later fed the First Crusade.',
    causes: {
      structural: [
        'Byzantine civil-military factions repeatedly undermined emperors; the tagmata and foreign mercenaries were expensive and divided.',
        'Seljuk expansion from Iran into the Caucasus and Anatolia was driven by nomadic pastoralism, ghazi raiding and dynastic competition.',
        'The Byzantine fiscal system and provincial aristocracy had been reorganised after Basil II, weakening the Armenian and Anatolian frontier arrangements.',
      ],
      trigger:
        'Romanos IV marched east to relieve Manzikert; a confused withdrawal and the desertion of the right wing led to encirclement and the emperor\u2019s capture.',
    },
    consequences: {
      firstOrder: [
        'Civil war and depopulation followed; Turkman groups scattered across the Anatolian plateau and the Sultanate of Rum was established in 1077 (Iznik first, Konya later).',
        'Alexios Komnenos\u2019s request for western help contributed to the First Crusade (1096–99).',
      ],
      secondOrder: [
        'Anatolia, formerly the Byzantine military heartland, became a patchwork of Turkish beyliks and eventually the Ottoman base.',
        'The battle became a symbol of decline in Greek memory and of Turkish arrival in Turkish national memory, both oversimplifying a long process.',
      ],
    },
    historiography: {
      primary: {
        kind: 'summary',
        citation: 'Michael Attaleiates, Historia (eyewitness, 11th century); Anna Komnene, Alexiad (12th century).',
        excerpt:
          'Attaleiates, a Byzantine judge and official, describes the emperor surrounded and captured as parts of his army withdrew. Anna Komnene, writing two generations later, frames the battle as a catastrophe from which her father Alexios had to rescue the empire.',
      },
      interpretations: [
        {
          school: 'Catastrophe narrative',
          claim: 'Byzantine sources and Gibbon-influenced history treat 1071 as the decisive loss of Anatolia.',
        },
        {
          school: 'Revisionist continuity',
          claim: 'Scholars such as Speros Vryonis and later Ottomanists stress gradual migration, negotiation and coexistence rather than a single battle\u2019s conquest.',
        },
        {
          school: 'Military-political',
          claim: 'The civil war after 1071, not the battlefield alone, destroyed Byzantine control; horse-archer tactics and fortress negotiations shaped the longer outcome.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Song China',
        text: 'Shenzong\u2019s court was pursuing Wang Anshi\u2019s reform programme, contested by conservative officials.',
      },
      {
        region: 'England',
        text: 'William the Conqueror had just taken the throne after Hastings (1066); Norman administration was reshaping landholding.',
      },
      {
        region: 'West Africa',
        text: 'The Ghana Empire dominated trans-Saharan gold and salt routes before the rise of Mali.',
      },
      {
        region: 'Great Seljuk Empire',
        text: 'Alp Arslan\u2019s victory strengthened the Seljuk court, but Malik Shah\u2019s succession and the Nizam al-Mulk administration soon redistributed power.',
      },
    ],
    links: { wikipedia: 'Battle of Manzikert', commons: 'Category:Battle of Manzikert' },
  },
  {
    id: 'genghis-pax',
    order: 16,
    title: 'Genghis Khan & the Pax Mongolica',
    subtitle: 'Decimal armies, the Yam relay and transcontinental transmission',
    region: 'Inner Asia · Eurasian steppe',
    themes: ['empires', 'trade', 'revolutions'],
    span: { start: 1206, end: 1294, anchor: 1206 },
    coord: { lon: 102.825, lat: 47.197 },
    place: { historical: 'Qaraqorum', modern: 'Karakorum, \u00d6v\u00f6rkhangai, Mongolia' },
    polity: { id: 'mongol', name: 'Mongol Empire' },
    overview:
      'At the 1206 kurultai Tem\u00fcjin became Genghis Khan, uniting the steppe confederations. The Mongol armies conquered the Jin, Khwarazm, parts of Rus\u2019 and the Abbasid caliphate, and established khanates from China to the Pontic steppe. The Yam postal relay, protected merchants and a single imperial command created an unusually connected space across Eurasia, while conquest also spread disease and terror.',
    causes: {
      structural: [
        'Steppe pastoralism supported horse-mobile warriors, and clan competition generated military expertise and aristocratic followers.',
        'The composite bow, stirrup and horse archery gave mobility and firepower, while captured engineers supplied siege technology.',
        'Wealth from China and Central Asia and the desire to bind rival tribes into one hierarchy motivated sustained expansion.',
        'Genghis\u2019s meritocratic command and decimal organisation cut across older clan loyalties.',
      ],
      trigger:
        'The 1206 kurultai made Tem\u00fcjin sole khan; Khwarazm\u2019s murder of Mongol envoys then provided the casus belli for the western campaigns.',
    },
    consequences: {
      firstOrder: [
        'The Jin capital fell in 1215, Khwarazm was destroyed, Rus\u2019 principalities were subjugated, and Baghdad was sacked in 1258 under H\u00fcl\u00e4g\u00fc.',
        'The Yam relay and paiza tablets enabled envoys and merchants to travel with protection and fresh horses.',
      ],
      secondOrder: [
        'Technology, paper, printing, gunpowder, medicine, crops and religions moved across Eurasia, as did the plague that struck in the 1340s.',
        'Successor khanates (\u00fcg\u00fcdei, Chagatai, Ilkhanate, Golden Horde, Yuan) shaped Russian, Chinese, Iranian and Central Asian political development for centuries.',
      ],
    },
    historiography: {
      primary: {
        kind: 'summary',
        citation: 'Marco Polo, Travels (c. 1300); The Secret History of the Mongols (c. 1240).',
        excerpt:
          'Marco Polo describes relay stations where couriers found fresh horses and could cover extraordinary distances. The Secret History, written from within Mongol tradition, presents Tem\u00fcjin\u2019s rise through oaths, betrayal and steppe alliances, a very different register from the Persian court chronicles of \u201cTartar\u201d destruction.',
      },
      interpretations: [
        {
          school: 'Barbarian catastrophe',
          claim: 'Persian, Russian and Chinese chronicles emphasise massacre, enslavement and cultural destruction.',
        },
        {
          school: 'Pax Mongolica / commercial integration',
          claim: 'Historians note protected trade, lowered information costs and the diffusion of technologies across Eurasia.',
        },
        {
          school: 'Ecological and revisionist history',
          claim: 'Recent work stresses plague ecology, climate cooling, succession warfare and the rapid fragmentation of the empire.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Delhi Sultanate',
        text: 'Qutb al-Din Aibak ruled in 1206 after Muhammad of Ghor\u2019s death, founding a Turkish slave-dynasty state that would face Mongol raids.',
      },
      {
        region: 'China',
        text: 'The Jin held the north and the Southern Song the south; both would be conquered by the Mongols in different generations.',
      },
      {
        region: 'Europe',
        text: 'The Latin Empire in Constantinople (after 1204), the Albigensian Crusade and the commercial revival of Italian city-states were reshaping Latin Christendom.',
      },
      {
        region: 'Japan',
        text: 'The Kamakura shogunate was consolidating warrior government, later shaped by the Mongol invasions of 1274 and 1281.',
      },
    ],
    links: { wikipedia: 'Genghis Khan', commons: 'Category:Mongol Empire' },
  },
  {
    id: 'mansa-musa',
    order: 17,
    title: 'Mansa Musa\u2019s Hajj & the Trans-Saharan Gold–Salt Economy',
    subtitle: 'Mali\u2019s bullion, Cairo\u2019s inflation and Timbuktu\u2019s manuscript libraries',
    region: 'West Africa · Sahel',
    themes: ['trade', 'empires', 'urbanism'],
    span: { start: 1324, end: 1325, anchor: 1324 },
    coord: { lon: -3.007, lat: 16.773 },
    place: { historical: 'Timbuktu (Tombouctou)', modern: 'Timbuktu, Mali' },
    polity: { id: 'mali', name: 'Mali Empire' },
    overview:
      'Mansa Musa, ruler of Mali, crossed the Sahara on hajj in 1324–25 with a vast caravan and enormous quantities of gold. In Cairo he distributed and spent so much bullion that al-Umari reports the gold market was depressed for years. Mali\u2019s wealth rested on the Bambuk and Bure goldfields, the Niger bend\u2019s agricultural surplus and control of salt, copper and slave caravans. Timbuktu grew as a commercial and scholarly city, its Sankore mosques and manuscript libraries linked to the wider Islamic world.',
    causes: {
      structural: [
        'West African goldfields supplied the Mediterranean and Middle East, creating a trade gradient across the Sahara.',
        'Sahelian states controlled the Niger bend, where agriculture and river transport met camel caravan termini.',
        'Islam provided a diplomatic and legal vocabulary connecting West African courts with North Africa and the Middle East.',
        'Salt from the Sahara was essential to tropical diets and could be exchanged for gold and agricultural goods.',
      ],
      trigger:
        'Mansa Musa\u2019s hajj displayed Malian wealth to the Mediterranean world and deepened diplomatic and scholarly ties; the Cairo gold shock made him famous far beyond West Africa.',
    },
    consequences: {
      firstOrder: [
        'Cairo\u2019s gold exchange rate fell and, according to al-Umari, did not recover for years.',
        'Mali gained international prestige, imported scholars and architects, and invested in Timbuktu\u2019s mosques.',
      ],
      secondOrder: [
        'The Sankore manuscript collections became a major African intellectual heritage; European maps such as the Catalan Atlas (1375) depicted a golden king.',
        'Later Atlantic slave trade, Songhai conquest and colonial rule transformed the same routes; modern Malian heritage is now threatened by conflict and climate.',
      ],
    },
    historiography: {
      primary: {
        kind: 'summary',
        citation: 'Shihab al-Din al-Umari, Masalik al-Absar fi Mamalik al-Amsar (14th century); Ibn Battuta, Rihla (1352).',
        excerpt:
          'Al-Umari, writing in Cairo, describes the Malian caravan and says the gold it distributed depressed prices. Ibn Battuta, who visited Mali in 1352, records its court ceremonies, justice system and the prominence of its scholars, while also expressing his own cultural judgments.',
      },
      interpretations: [
        {
          school: 'Wealth and ostentation',
          claim: 'Early accounts treat the hajj as a spectacle of African gold and royal display.',
        },
        {
          school: 'African agency and Islamic networks',
          claim: 'Africana and Islamic historians emphasise Mali\u2019s diplomacy, scholarship and control of trade rather than passive wealth.',
        },
        {
          school: 'Economic history',
          claim: 'Bullion-flow historians ask how much Malian gold actually reached Europe and how much the Cairo inflation episode reflects local politics.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Yuan China',
        text: 'The Yuan court in Beijing was managing a paper-money regime and factional conflict as the dynasty approached its later crisis.',
      },
      {
        region: 'Delhi Sultanate',
        text: 'Muhammad bin Tughlaq was experimenting with token currency and shifting capitals, projects remembered for their disruptive costs.',
      },
      {
        region: 'Europe',
        text: 'The Avignon papacy under John XXII and the English crown of Edward II were entangled in the start of the Hundred Years\u2019 War; the Black Death was still a generation away.',
      },
      {
        region: 'Egypt',
        text: 'The Mamluk sultanate was the commercial and political power that received Mansa Musa in Cairo.',
      },
    ],
    links: { wikipedia: 'Mansa Musa', commons: 'Category:Mansa Musa' },
  },
  {
    id: 'black-death',
    order: 18,
    title: 'Black Death & the Dissolution of European Serfdom',
    subtitle: 'Yersinia pestis, labour scarcity and the crisis of manorialism',
    region: 'Europe · Eurasia',
    themes: ['revolutions', 'trade', 'science'],
    span: { start: 1347, end: 1353, anchor: 1347 },
    coord: { lon: 35.383, lat: 45.029 },
    place: { historical: 'Caffa (Kaffa)', modern: 'Feodosia, Crimea, Ukraine' },
    polity: { id: 'genoa', name: 'Republic of Genoa · Golden Horde' },
    overview:
      'Plague reached the Black Sea trading port of Caffa, under Mongol siege, and sailed with Genoese ships to Messina in 1347. Over the next five years it killed a very large fraction of the population of Europe, North Africa and the Middle East, with estimates usually between a third and three-fifths for the first wave. The social consequences included pogroms, flagellant movements, wage increases and peasant revolts that reshaped manorial labour.',
    causes: {
      structural: [
        'Mongol-protected trade and dense shipping carried grain, furs and rodents across Eurasia.',
        'Grain storage, urban crowding and commensal rats and fleas created transmission niches.',
        'The Great Famine of 1315–17 and pre-plague population pressure may have left survivors vulnerable (a debated factor).',
      ],
      trigger:
        'Yersinia pestis reached the Black Sea commercial network and then Mediterranean ports in 1347; from there it spread along ships, roads and rivers.',
    },
    consequences: {
      firstOrder: [
        'Mass mortality, abandoned fields, pogroms against Jewish communities (despite plague affecting Jews equally), and a wave of flagellant religiosity.',
        'Labour shortages raised wages and bargaining power for surviving peasants and artisans, especially in Western Europe.',
      ],
      secondOrder: [
        'Manorial serfdom eroded in much of Western Europe, though landlords tried to reimpose obligations and revolts followed (the 1381 Peasants\u2019 Revolt in England).',
        'The shock is linked to state centralisation, medical theory\u2019s slow shift toward contagion, and the demographic rebound that fed the Renaissance; causal claims remain contested.',
      ],
    },
    historiography: {
      primary: {
        kind: 'summary',
        citation: 'Agnolo di Tura, Cronaca di Siena (1348); Giovanni Boccaccio, Decameron, Introduction.',
        excerpt:
          'Di Tura, a Sienese chronicler, records mass burial trenches and says he buried his own five children with his hands. Boccaccio opens the Decameron with the flight of Florentine nobles from a city where social order was collapsing. Both are literary as well as testimonial sources.',
      },
      interpretations: [
        {
          school: 'Malthusian',
          claim: 'Pre-plague population had outrun food supply; the plague restored a demographic balance.',
        },
        {
          school: 'Labour-scarcity / Marxist',
          claim: 'Robert Brenner and others focus on the balance of class forces: the plague only ended serfdom where peasant bargaining power allowed it.',
        },
        {
          school: 'Climate and disease ecology',
          claim: 'Recent scholars combine famine, climate data and ancient DNA, and debate whether rats or human ectoparasites drove transmission.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Yuan China',
        text: 'Red Turban rebellions and plague compounded Yuan fiscal crisis; Zhu Yuanzhang would found the Ming in 1368.',
      },
      {
        region: 'Delhi Sultanate',
        text: 'Muhammad bin Tughlaq faced rebellion and the rise of regional sultanates; the plague also struck the Islamic world unevenly.',
      },
      {
        region: 'Mali',
        text: 'Mansa Suleyman ruled the western Sahelian empire, connected to North Africa through the same caravan routes.',
      },
      {
        region: 'Ottoman Anatolia',
        text: 'Orhan I was expanding the Ottoman principality in northwestern Anatolia and into Thrace, benefiting from Byzantine civil wars.',
      },
    ],
    links: { wikipedia: 'Black Death', commons: 'Category:Black Death' },
  },
  {
    id: 'zheng-he',
    order: 19,
    title: 'Zheng He\u2019s Ming Treasure Voyages',
    subtitle: 'Nanjing shipyards, tribute diplomacy and the Indian Ocean withdrawal',
    region: 'East Asia · Indian Ocean',
    themes: ['trade', 'empires'],
    span: { start: 1405, end: 1433, anchor: 1405 },
    coord: { lon: 118.7969, lat: 32.0603 },
    place: { historical: 'Nanjing (Yingtian), Longjiang shipyards', modern: 'Nanjing, Jiangsu, China' },
    polity: { id: 'ming', name: 'Ming dynasty' },
    overview:
      'Between 1405 and 1433 the Ming court sent seven enormous fleets under the eunuch admiral Zheng He to Southeast Asia, Ceylon, Calicut, Hormuz, Aden and the East African coast. The voyages enrolled ports in a tribute network, suppressed piracy, and brought exotic animals to the Yongle court. They were cancelled after the Xuande reign amid fiscal and political disputes, and the Ming turned toward maritime restrictions.',
    causes: {
      structural: [
        'Yongle seized the throne from his nephew and needed grandiose legitimacy projects (Beijing\u2019s Forbidden City, the voyages, the encyclopedia).',
        'Chinese shipbuilding, compass navigation, gunpowder weapons and a commercial Indian Ocean economy made long voyages feasible.',
        'The tribute system promised ritual prestige and access to goods, while eunuch networks competed with the Confucian bureaucracy.',
      ],
      trigger:
        'Yongle\u2019s 1405 order dispatched the first fleet under Zheng He to secure overseas recognition and trade; the voyages continued under Xuande before the policy was reversed.',
    },
    consequences: {
      firstOrder: [
        'Malacca became a protected entrepôt and tribute partner; the Chinese navy overawed or fought local rulers from Ceylon to Sumatra.',
        'The fleets brought back spices, gems, medicines and animals including the giraffe presented as a qilin.',
      ],
      secondOrder: [
        'Ming maritime withdrawal (haijin restrictions) left the Indian Ocean to Gujarati, Malabari, Arab, Malay and later Portuguese shipping.',
        'Modern historiography debates whether the voyages were commercial, diplomatic or primarily domestic legitimacy projects; Chinese memory of Zheng He spans nationalism, Muslim heritage and global-history romance.',
      ],
    },
    historiography: {
      primary: {
        kind: 'summary',
        citation: 'Ma Huan, Ying-yai Sheng-lan (The Overall Survey of the Ocean\u2019s Shores, c. 1433); Liujiagang stele (1431).',
        excerpt:
          'Ma Huan, a Muslim interpreter on the voyages, describes Calicut as a hub of the western ocean, lists goods exchanged, and records local customs with a mixture of admiration and ethnocentric judgment. The Liujiagang stele presents the voyages as extending imperial virtue to distant lands.',
      },
      interpretations: [
        {
          school: 'Tribute diplomacy',
          claim: 'The voyages are read as ritual assertions of Ming centrality rather than colonial conquest.',
        },
        {
          school: 'Commercial expansion',
          claim: 'Historians note the fleets\u2019 trade, piracy suppression and the interests of eunuchs and merchant networks.',
        },
        {
          school: 'Revisionist / global oceans',
          claim: 'Others stress limited lasting territorial impact and situate the voyages within a multi-centred Indian Ocean world, criticising later \u201cChina discovered America\u201d claims.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Timurid Central Asia',
        text: 'Timur died in 1405 while marching on China; his successors fought over Samarkand and Herat.',
      },
      {
        region: 'Ottoman lands',
        text: 'The Ottoman interregnum after Bayezid I\u2019s defeat at Ankara (1402) was still under way; Mehmed I would reunify the state by 1413.',
      },
      {
        region: 'Europe',
        text: 'The Hundred Years\u2019 War continued; the Portuguese were already probing the Atlantic and the Moroccan coast.',
      },
      {
        region: 'Southeast Asia',
        text: 'Malacca emerged as a major strait port around 1400, soon drawn into the Ming tribute system.',
      },
    ],
    links: { wikipedia: 'Zheng He', commons: 'Category:Zheng He' },
  },
  {
    id: 'gutenberg',
    order: 20,
    title: 'Gutenberg\u2019s Movable-Type Printing Press',
    subtitle: 'Metallurgy, oil ink and the collapse of the cost of a page',
    region: 'Europe · Rhineland',
    themes: ['science', 'urbanism', 'trade'],
    span: { start: 1440, end: 1455, anchor: 1450 },
    coord: { lon: 8.273, lat: 49.999 },
    place: { historical: 'Moguntiacum / Mainz', modern: 'Mainz, Rhineland-Palatinate, Germany' },
    polity: { id: 'hre', name: 'Holy Roman Empire · Electorate of Mainz' },
    overview:
      'Johannes Gutenberg combined a punch-and-matrix system for casting reusable metal type, an oil-based ink that adhered to metal, and a screw press adapted from wine-making. The 42-line Latin Bible (c. 1455) demonstrated the method. His financier Johann Fust and assistant Peter Sch\u00f6ffer continued the business after a lawsuit; printing shops spread across Europe within a generation.',
    causes: {
      structural: [
        'Paper from China via the Islamic world was far cheaper than parchment.',
        'Metallurgical skills in the Rhineland supported type casting and ink manufacture.',
        'Universities, the Church and a literate lay public created demand for standardized texts.',
      ],
      trigger:
        'Gutenberg\u2019s integration of type, ink and press around 1450 turned a series of artisanal techniques into a reproducible commercial process.',
    },
    consequences: {
      firstOrder: [
        'The marginal cost of a book fell sharply; print shops produced Bibles, grammars, indulgences and polemics.',
        'Standardized texts accelerated scholarly communication and made censorship a new political problem.',
      ],
      secondOrder: [
        'Vernacular literacy, the Reformation\u2019s pamphlet wars and the scientific republic of letters are commonly linked to print.',
        'Historians caution that manuscript culture persisted and that cheap print also spread witch-hunting manuals and political propaganda; causality is interactive, not one-way.',
      ],
    },
    historiography: {
      primary: {
        kind: 'summary',
        citation: 'Enea Silvio Piccolomini to Cardinal Carvajal, 12 March 1455.',
        excerpt:
          'Piccolomini, later Pope Pius II, reports seeing quires of a printed Bible at Frankfurt and praises their legibility. He notes that copies were for sale and that buyers had already been found for most of them, making it one of the earliest external descriptions of print commerce.',
      },
      interpretations: [
        {
          school: 'Technological determinism',
          claim: 'Elizabeth Eisenstein argues print created the \u201cprint culture\u201d that made the Reformation and modern science possible.',
        },
        {
          school: 'Social history of the book',
          claim: 'Febvre and Martin emphasise markets, literacy, capital and censorship; technology only matters through social demand.',
        },
        {
          school: 'Global precedence',
          claim: 'Comparisons with Chinese woodblock and Korean metal type show that movable type was not uniquely European, though its economic uptake differed.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Ming China',
        text: 'The Jingtai emperor ruled during the aftermath of the 1449 Tumu crisis, when the Zhengtong emperor had been captured by the Mongols.',
      },
      {
        region: 'Ottoman lands',
        text: 'Mehmed II was preparing the siege of Constantinople, which fell in 1453.',
        caseStudyId: 'constantinople-1453',
      },
      {
        region: 'Inca highlands',
        text: 'Pachacuti\u2019s expansion was building the largest Andean state, with no writing but elaborate quipu record-keeping.',
      },
      {
        region: 'England',
        text: 'The Hundred Years\u2019 War was ending and the Wars of the Roses were beginning; Henry VI\u2019s court was politically unstable.',
      },
    ],
    links: { wikipedia: 'Johannes Gutenberg', commons: 'Category:Johannes Gutenberg' },
  },
  {
    id: 'constantinople-1453',
    order: 21,
    title: 'Fall of Constantinople & the Redirection of Eurasian Trade',
    subtitle: 'Ottoman bombards, the end of Eastern Rome and the search for ocean routes',
    region: 'Europe · Eastern Mediterranean',
    themes: ['empires', 'revolutions'],
    span: { start: 1453, end: 1453, anchor: 1453 },
    coord: { lon: 28.9784, lat: 41.0082 },
    place: { historical: 'Constantinople (\u039a\u03c9\u03bd\u03c3\u03c4\u03b1\u03bd\u03c4\u03b9\u03bd\u03bf\u03cd\u03c0\u03bf\u03bb\u03b9\u03c2)', modern: 'Istanbul, Türkiye' },
    polity: { id: 'ottoman', name: 'Ottoman Empire' },
    overview:
      'After a fifty-three-day siege, Mehmed II\u2019s army breached the Theodosian walls on 29 May 1453. Giant bombards, a fleet hauled overland into the Golden Horn, and divisions among the defenders overwhelmed a city already reduced to a fraction of its Roman population. The last Eastern Roman emperor, Constantine XI, died in the fighting. The Ottomans made the city their capital; the Genoese colony at Galata negotiated its own surrender.',
    causes: {
      structural: [
        'Ottoman consolidation across Anatolia and the Balkans had reduced Byzantium to a city-state dependent on foreign powers.',
        'The Byzantine economy and population had shrunk through civil war, plague and centuries of loss.',
        'Gunpowder artillery made traditional walls increasingly vulnerable; Ottoman foundries could cast enormous bombards.',
        'Venetian and Genoese commercial rivalries fragmented the Latin aid that might have relieved the city.',
      ],
      trigger:
        'Mehmed II, determined to take the city and its strait, mobilised a huge army and siege train in 1453; the defenders\u2019 refusal to surrender led to the final assault.',
    },
    consequences: {
      firstOrder: [
        'The Ottoman Empire acquired a prestigious capital and strategic control of the Bosphorus; Hagia Sophia became a mosque.',
        'Greek refugees and scholars moved to Italy and other Mediterranean courts, carrying manuscripts and texts.',
      ],
      secondOrder: [
        'The Ottoman-Venetian wars and Ottoman control of the eastern Mediterranean reshaped trade, but the old claim that 1453 \u201ccaused\u201d Columbus is weaker than often stated: Portuguese Atlantic voyages had begun decades earlier and the motive was more complex.',
        'The Byzantine legacy passed to Muscovite \u201cThird Rome\u201d claims, Greek Orthodox millets and modern Greek national memory, while Istanbul became a multi-religious imperial city.',
      ],
    },
    historiography: {
      primary: {
        kind: 'summary',
        citation: 'Nicol\u00f2 Barbaro, Diary of the Siege of Constantinople (1453); Kritovoulos, History of Mehmed the Conqueror.',
        excerpt:
          'Barbaro, a Venetian surgeon, records the bombardment of the walls, the chain across the Golden Horn and the final assault. Kritovoulos, writing for the Ottoman side, presents Mehmed as a conqueror fulfilling destiny. The two accounts agree on the technology and the scale of the siege while disagreeing on its meaning.',
      },
      interpretations: [
        {
          school: 'Catastrophe / continuity',
          claim: 'The event is either a decisive break with antiquity or one stage in a long Byzantine decline; both readings appear in Greek and Western histories.',
        },
        {
          school: 'Military revolution',
          claim: 'Historians debate whether Ottoman gunpowder technology was decisive or merely one factor among numbers, logistics and Byzantine weakness.',
        },
        {
          school: 'Economic redirection',
          claim: 'The thesis that Ottoman tolls pushed Iberia toward the Atlantic is popular but challenged by the earlier Portuguese voyages and the continuing profitability of Mediterranean trade.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'England and France',
        text: 'The Hundred Years\u2019 War ended with the French victory at Castillon in 1453, and the Wars of the Roses began soon after.',
      },
      {
        region: 'Ming China',
        text: 'The Jingtai emperor ruled after the Tumu crisis, and Zheng He\u2019s voyages had already been abandoned.',
      },
      {
        region: 'Inca highlands',
        text: 'Pachacuti was expanding the Andean state, a non-literate empire of roads and quipu record-keeping.',
      },
      {
        region: 'Rhineland',
        text: 'Gutenberg\u2019s press was in production; print would soon give Europe a new medium for both humanist scholarship and religious conflict.',
        caseStudyId: 'gutenberg',
      },
    ],
    links: { wikipedia: 'Fall of Constantinople', commons: 'Category:Fall of Constantinople' },
  },
  {
    id: 'panipat',
    order: 22,
    title: 'First Battle of Panipat',
    subtitle: 'Babur\u2019s artillery and tulughma tactics against the Lodi war elephants',
    region: 'South Asia · Haryana',
    themes: ['empires', 'revolutions'],
    span: { start: 1526, end: 1526, anchor: 1526 },
    coord: { lon: 76.97, lat: 29.39 },
    place: { historical: 'Panipat (पानीपत)', modern: 'Panipat, Haryana, India' },
    polity: { id: 'mughal', name: 'Mughal Empire · Lodi dynasty' },
    overview:
      'On 20 April 1526 Babur, the Timurid ruler of Kabul, defeated Ibrahim Lodi, sultan of Delhi, at Panipat. Babur posted carts and matchlockmen in a fortified line, placed cannon between them, and used the tulughma manoeuvre to envelop the larger Lodi army. Ibrahim was killed. The victory founded the Mughal dynasty and marked the arrival of gunpowder artillery as an Indian imperial language.',
    causes: {
      structural: [
        'Babur combined Timurid legitimacy, Kabul\u2019s mountain cavalry and exposure to Ottoman gunpowder technology.',
        'The Lodi sultanate was divided among Afghan factions, with a young and contested ruler in Ibrahim.',
        'The Punjab was a contested frontier between Afghan, Rajput and Central Asian elites.',
        'Northern India\u2019s wealth and agricultural revenue made it a prize for any successful cavalry-artillery commander.',
      ],
      trigger:
        'Babur\u2019s invasion of the Punjab in 1525–26 brought the two armies together at Panipat; Lodi\u2019s elephants and masses were broken by artillery and flank attack.',
    },
    consequences: {
      firstOrder: [
        'The Mughal Empire was founded at Delhi; Humayun succeeded Babur in 1530 amid Afghan revivals and Rajput wars.',
        'Artillery, matchlocks and the wagon fort became standard features of Indian warfare, though cavalry and elephants remained central.',
      ],
      secondOrder: [
        'The Mughal order produced the Akbari administration, Persianate court culture and the Taj Mahal, and was later succeeded in Bengal by the East India Company.',
        'Panipat became a byword for decisive battles in Indian memory, especially after the third battle in 1761.',
      ],
    },
    historiography: {
      primary: {
        kind: 'summary',
        citation: 'Babur, Baburnama (Chagatai Turkish memoir, c. 1530).',
        excerpt:
          'Babur describes ranging the carts as a fortified line, placing cannon and matchlockmen between them, and ordering the tulughma wheels to strike the enemy flanks. He also admits his own anxiety before the battle and the enormous treasure captured afterwards.',
      },
      interpretations: [
        {
          school: 'Gunpowder-empire',
          claim: 'Historians see Panipat as the beginning of early-modern gunpowder warfare in South Asia.',
        },
        {
          school: 'Tactical / military history',
          claim: 'Babur\u2019s use of carts, artillery and flanking cavalry mattered more than any single technology.',
        },
        {
          school: 'Dynastic-Afghan history',
          claim: 'The battle is read as a continuation of Afghan-Timurid competition rather than a clash of \u201cIndians\u201d and \u201cforeigners\u201d.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Ottoman Empire',
        text: 'Suleiman the Magnificent crushed the Hungarians at Moh\u00e1cs in 1526, the same year as Panipat.',
      },
      {
        region: 'Ming China',
        text: 'The Jiajing emperor\u2019s court was fighting piracy along the coast and managing a silver-hungry fiscal system.',
      },
      {
        region: 'Americas',
        text: 'Cort\u00e9s had taken Tenochtitlan in 1521; the Inca civil war and Pizarro\u2019s expedition were approaching Cajamarca in 1532.',
      },
      {
        region: 'Europe',
        text: 'The Habsburg-Valois wars continued after Pavia (1525), while Luther\u2019s Reformation was tearing at imperial unity.',
      },
    ],
    links: { wikipedia: 'First Battle of Panipat', commons: 'Category:First Battle of Panipat' },
  },
  {
    id: 'potosi-silver',
    order: 23,
    title: 'Columbian Exchange & Potos\u00ed Silver',
    subtitle: 'Mita labour, Manila galleons and the monetisation of Ming taxation',
    region: 'South America · Global',
    themes: ['trade', 'revolutions', 'science'],
    span: { start: 1545, end: 1650, anchor: 1545 },
    coord: { lon: -65.75, lat: -19.583 },
    place: { historical: 'Potos\u00ed (Villa Imperial de Potos\u00ed)', modern: 'Potos\u00ed, Bolivia' },
    polity: { id: 'spain', name: 'Spanish Empire · Viceroyalty of Peru' },
    overview:
      'The Cerro Rico silver mountain was discovered in 1545. Spanish extraction used the mita, a rotating forced-labour draft of Andean communities, and mercury amalgamation from Huancavelica. Potos\u00ed silver travelled to Seville and across the Pacific via Acapulco and Manila, feeding Ming China\u2019s silverisation. The same ecological network exchanged potatoes, maize, wheat, horses, smallpox and measles, with catastrophic demographic effects in the Americas.',
    causes: {
      structural: [
        'Spanish colonial fiscal and ecclesiastical demands required bullion; the crown taxed silver at the source.',
        'Andean agriculture and mining communities had labour obligations that the viceroyalty repurposed as the mita.',
        'Ming taxation increasingly demanded silver (codified in the Single Whip reforms of 1581), creating enormous Chinese demand for imported bullion.',
        'Mercury deposits and European metallurgical knowledge made low-grade ore profitable.',
      ],
      trigger:
        'The 1545 discovery at Cerro Rico and the 1570s Toledo reforms (mita, mercury amalgamation) turned a spectacular deposit into a globally connected extraction system.',
    },
    consequences: {
      firstOrder: [
        'Catastrophic mortality and dislocation among mita communities; Potos\u00ed became one of the largest and highest cities in the world.',
        'Silver flowed to Europe and Manila, contributing to the 16th-century \u201cprice revolution\u201d and to Ming fiscal dependence on silver.',
      ],
      secondOrder: [
        'The Columbian Exchange reshaped diets and ecologies on every continent: potatoes and maize spread to Eurasia; wheat, horses and cattle to the Americas.',
        'Colonial extraction entrenched racial hierarchies and mining economies whose legacies persist in Bolivia, Mexico and the Andes.',
      ],
    },
    historiography: {
      primary: {
        kind: 'summary',
        citation: 'Jos\u00e9 de Acosta, Historia natural y moral de las Indias (1590).',
        excerpt:
          'The Jesuit Acosta describes Potos\u00ed as the great magnet of the Indies trade and discusses mercury amalgamation, while acknowledging the gruelling conditions of indigenous workers. He is an elite eyewitness, not a neutral observer.',
      },
      interpretations: [
        {
          school: 'Price-revolution (Hamilton)',
          claim: 'Earl Hamilton argued that American silver caused the sustained European price inflation.',
        },
        {
          school: 'Revisionist monetary history',
          claim: 'Jack Goldstone and others point to population growth, urbanisation and demand shifts; silver was one factor, not the whole cause.',
        },
        {
          school: 'World-systems and global history',
          claim: 'Wallerstein and Flynn-Gir\u00e1ldez place Potos\u00ed in a single silver circuit linking China, Japan, the Americas and Europe.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Mughal India',
        text: 'In 1545 Humayun was returning from Safavid exile; Akbar would consolidate the empire after 1556 and import American and Japanese silver through Surat.',
      },
      {
        region: 'Ming China',
        text: 'The Jiajing court was managing coastal piracy and a silver-driven fiscal transition; the Single Whip reforms were codified under Wanli in 1581.',
      },
      {
        region: 'Ottoman Empire',
        text: 'Suleiman the Magnificent ruled a Mediterranean-Indian Ocean empire, competing with Portuguese and Habsburg networks.',
      },
      {
        region: 'Europe',
        text: 'The Reformation and Habsburg-Valois wars raged while Seville\u2019s Casa de Contrataci\u00f3n administered Atlantic trade.',
      },
    ],
    links: { wikipedia: 'Potosí', commons: 'Category:Potosí' },
  },
  {
    id: 'westphalia',
    order: 24,
    title: 'Peace of Westphalia & the Birth of State Sovereignty',
    subtitle: 'Ending the Thirty Years\u2019 War and inventing the diplomatic congress',
    region: 'Europe · Holy Roman Empire',
    themes: ['empires', 'revolutions'],
    span: { start: 1648, end: 1648, anchor: 1648 },
    coord: { lon: 7.6261, lat: 51.9607 },
    place: { historical: 'M\u00fcnster (Westphalia)', modern: 'M\u00fcnster, North Rhine-Westphalia, Germany' },
    polity: { id: 'hre', name: 'Holy Roman Empire · European powers' },
    overview:
      'The Peace of Westphalia comprises the Treaties of M\u00fcnster (January 1648) and Osnabr\u00fcck (October 1648), ending the Thirty Years\u2019 War and the Spanish-Dutch war. It recognised Calvinism, adjusted imperial estates, granted Brandenburg and Sweden territory, and made the Imperial Estates more independent in alliances. The idea that it created modern state sovereignty is a later myth, but its congress format and treaty language did reshape European diplomacy.',
    causes: {
      structural: [
        'The Habsburg-Catholic bloc\u2019s attempt to re-Catholicise Bohemia and the empire triggered Protestant revolt and dynastic war.',
        'French, Swedish, Danish and Dutch interventions turned a German religious conflict into a European balance-of-power struggle.',
        'Mercenary armies lived off the land, producing devastating mortality, famine and displacement.',
        'Rival Habsburg and Bourbon claims to Spain and the Netherlands connected the war to wider dynastic competition.',
      ],
      trigger:
        'Exhaustion and military stalemate after decades of war, combined with French and Swedish pressure, brought delegates to M\u00fcnster and Osnabr\u00fcck; the 1648 settlements ended the fighting in Germany.',
    },
    consequences: {
      firstOrder: [
        'The Dutch Republic and Swiss Confederacy gained recognition; Sweden and Brandenburg received territory; Calvinism was legalised within the empire.',
        'Imperial estates gained the right to make alliances, increasing the Empire\u2019s decentralisation.',
      ],
      secondOrder: [
        'The treaty congress became a model for multilateral diplomacy, cited in later peace settlements and the United Nations Charter.',
        'The \u201cWestphalian sovereignty\u201d story (non-interference among equal states) is a later construction; post-1648 Europe continued to have hierarchy, religion and empire in its politics.',
      ],
    },
    historiography: {
      primary: {
        kind: 'summary',
        citation: 'Instrumentum Pacis Osnabrugense (IPO) and Instrumentum Pacis Monasteriense (IPM), 1648.',
        excerpt:
          'The treaties declare a perpetual peace and amnesty, settle confessional rights, and confirm the liberties of the Imperial Estates. Their dense legal clauses deal with debts, pensions, borders and the Palatinate succession as much as with grand principles.',
      },
      interpretations: [
        {
          school: 'Sovereignty myth',
          claim: 'Andreas Osiander and Stephen Krasner argue that Westphalia did not create modern sovereignty; the myth serves later international-relations theory.',
        },
        {
          school: 'Imperial constitutional history',
          claim: 'Peter Wilson emphasises the Holy Roman Empire\u2019s legal order and the estates\u2019 negotiated liberties rather than a new state system.',
        },
        {
          school: 'Religious toleration',
          claim: 'The settlement entrenched confessional coexistence while still discriminating among Catholics, Lutherans, Calvinists and Jews.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Qing China',
        text: 'The Manchus had taken Beijing in 1644; the Qing conquest of the south was ongoing in 1648.',
      },
      {
        region: 'British Isles',
        text: 'The English Civil War entered its second phase; Charles I was executed in January 1649.',
      },
      {
        region: 'Mughal India',
        text: 'Shah Jahan ruled until 1658, when Aurangzeb\u2019s succession struggle began.',
      },
      {
        region: 'Japan',
        text: 'The Tokugawa shogunate was consolidating its \u201cclosed country\u201d policy and a long peace.',
      },
      {
        region: 'France',
        text: 'The Fronde erupted the same year, challenging royal authority during Anne of Austria\u2019s regency.',
      },
    ],
    links: { wikipedia: 'Peace of Westphalia', commons: 'Category:Peace of Westphalia' },
  },
  {
    id: 'plassey',
    order: 25,
    title: 'Battle of Plassey & Corporate Colonialism',
    subtitle: 'The East India Company, the Jagat Seth bankers and the Diwani of Bengal',
    region: 'South Asia · Bengal',
    themes: ['empires', 'trade', 'revolutions'],
    span: { start: 1757, end: 1757, anchor: 1757 },
    coord: { lon: 88.25, lat: 23.8 },
    place: { historical: 'Palashi (পলাশী)', modern: 'Palashi, Nadia district, West Bengal, India' },
    polity: { id: 'eic', name: 'East India Company · Nawab of Bengal' },
    overview:
      'On 23 June 1757 Robert Clive\u2019s East India Company force defeated the far larger army of Siraj ud-Daulah. The outcome depended on a conspiracy with Mir Jafar and the Jagat Seth banking family as much as on the battlefield. After Buxar (1764) and the grant of the Diwani (1765), the Company became the revenue sovereign of Bengal, Bihar and Orissa, a joint-stock corporation ruling tens of millions of people.',
    causes: {
      structural: [
        'The Company sought duty-free trade and the restoration of privileges granted by a 1717 Mughal farman, which the nawabs resisted.',
        'European rivalry (the Carnatic Wars) turned mercantile disputes into armed conflict with French and British forces backing rival Indian factions.',
        'Bengal\u2019s bankers and court factions were divided over Siraj ud-Daulah\u2019s rule and his conflicts with the Company.',
        'The Company had a private army, fortifications and credit that allowed it to operate as a sovereign-like entity.',
      ],
      trigger:
        'Clive\u2019s alliance with Mir Jafar and the Jagat Seths isolated the nawab; at Plassey, parts of the Bengal army did not engage, and Siraj fled.',
    },
    consequences: {
      firstOrder: [
        'Mir Jafar became a Company-backed nawab; the Company extracted payments and privileges.',
        'After Buxar and the 1765 Diwani, the Company collected Bengal\u2019s revenues, transforming from a trading firm into a territorial power.',
      ],
      secondOrder: [
        'The Bengal famine of 1770 killed an estimated third of the population amid revenue extraction and crop failure, a central charge in Indian economic nationalism.',
        'Company rule became the bridge to the British Raj after 1858; the drain, deindustrialisation and colonial institution debates continue in economic history.',
      ],
    },
    historiography: {
      primary: {
        kind: 'summary',
        citation: 'Robert Clive to the Company Secret Committee, 23 June 1757; Treaty with Mir Jafar (1757).',
        excerpt:
          'Clive reports a victory against vastly superior numbers with small Company losses, a self-serving military account. The treaty with Mir Jafar specifies payments to the Company and its leaders, making the political-economic bargain visible.',
      },
      interpretations: [
        {
          school: 'Nationalist catastrophe',
          claim: 'Romesh Chunder Dutt and others treat Plassey as the origin of colonial drain and Bengal\u2019s economic decline.',
        },
        {
          school: 'Revisionist regional history',
          claim: 'C. A. Bayly and Pamela Nightingale emphasise Indian bankers, commercial continuities and Bengal\u2019s own internal divisions.',
        },
        {
          school: 'Company-state / global history',
          claim: 'Philip Stern and others analyse the Company as a hybrid corporate-sovereign institution, not a simple foreign conqueror.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Europe',
        text: 'The Seven Years\u2019 War (1756–63) pitted Britain and Prussia against France, Austria and others, a global conflict fought in Europe, India and North America.',
      },
      {
        region: 'Qing China',
        text: 'The Qianlong emperor\u2019s armies were completing the conquest of the Dzungar khanate in Central Asia.',
      },
      {
        region: 'Ottoman Empire',
        text: 'Mustafa III ruled an empire under pressure from Russia and Austria.',
      },
      {
        region: 'North America',
        text: 'The French and Indian War was radically shifting British and French territorial claims in the Americas.',
      },
    ],
    links: { wikipedia: 'Battle of Plassey', commons: 'Category:Battle of Plassey' },
  },
  {
    id: 'haitian-revolution',
    order: 26,
    title: 'Haitian Revolution & the Abolition of Atlantic Slavery',
    subtitle: 'Sugar, insurrection and the first Black republic',
    region: 'Caribbean · Atlantic world',
    themes: ['revolutions', 'trade', 'empires'],
    span: { start: 1791, end: 1804, anchor: 1791 },
    coord: { lon: -72.198, lat: 19.759 },
    place: { historical: 'Cap-Fran\u00e7ais, Saint-Domingue', modern: 'Cap-Ha\u00eftien, Haiti' },
    polity: { id: 'haiti', name: 'French Saint-Domingue \u2192 Hayti' },
    overview:
      'Saint-Domingue was the most profitable sugar and coffee colony in the world, worked by an enslaved African-majority population. The August 1791 uprising in the north set plantations alight; the French Revolution\u2019s factions, Spain and Britain intervened; Toussaint Louverture emerged as a military and diplomatic leader; the Convention abolished slavery in 1794; Napoleon\u2019s expedition failed amid yellow fever and resistance; Dessalines declared independence on 1 January 1804.',
    causes: {
      structural: [
        'The plantation economy was based on extreme coerced labour and a rigid racial-legal hierarchy of whites, free people of colour and enslaved people.',
        'African-born captives brought military experience, maroon communities offered refuge, and Vodou networks sustained solidarity.',
        'The French Revolution opened a language of liberty and citizenship that free people of colour and enslaved people seized and reinterpreted.',
        'Britain and Spain used the colony as a theatre in their wars with France.',
      ],
      trigger:
        'The August 1791 uprising and plantation burnings forced the colonial question into the revolutionary assemblies; Sonthonax\u2019s 1793 abolition and the National Convention\u2019s 1794 decree converted survival into legal emancipation.',
    },
    consequences: {
      firstOrder: [
        'Slavery was abolished in French colonies in 1794 (briefly restored by Napoleon in 1802), and Haiti became independent in 1804.',
        'The war and massacres devastated the plantation economy; French forces lost tens of thousands to yellow fever.',
      ],
      secondOrder: [
        'Haiti\u2019s example terrified slaveholders across the Americas and inspired enslaved people elsewhere; it is often linked to Napoleon\u2019s sale of Louisiana to the United States (1803).',
        'France imposed a 1825 indemnity in exchange for recognition, which Haiti paid into the 20th century and which contributed to enduring poverty.',
      ],
    },
    historiography: {
      primary: {
        kind: 'summary',
        citation: 'Act of Independence of Haiti, 1 January 1804; Toussaint Louverture, M\u00e9moire du 21 juillet 1801.',
        excerpt:
          'The 1804 declaration, read by Dessalines, asserts that the former enslaved had won liberty by arms and forbids any foreign domination. Toussaint\u2019s constitutional project had earlier claimed loyalty to France while asserting local autonomy and the abolition of slavery.',
      },
      interpretations: [
        {
          school: 'Marxist / class history',
          claim: 'C. L. R. James reads the revolution as enslaved workers\u2019 self-emancipation through mass struggle, with leaders shaped by that base.',
        },
        {
          school: 'Atlantic republicanism',
          claim: 'Laurent Dubois emphasises the circulation of revolutionary rights claims among free people of colour, enslaved people and colonial whites.',
        },
        {
          school: 'Racial-genocide framing',
          claim: 'Some conservative historians emphasise the 1804 massacres of whites; critics argue this abstracts them from the preceding slavery and counter-revolutionary violence. The debate is itself part of how revolutions are judged.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'France',
        text: 'The Revolution radicalised from the Bastille through the Terror and the Directory; Napoleon seized power in 1799.',
      },
      {
        region: 'Britain',
        text: 'Abolitionists such as Wilberforce campaigned against the slave trade, which Parliament abolished in 1807, shortly after Haiti\u2019s independence.',
      },
      {
        region: 'South Asia',
        text: 'Tipu Sultan fought the Third Mysore War (1790–92) against the British and their allies; the British took Seringapatam in 1799.',
      },
      {
        region: 'Spanish America',
        text: 'Bourbon reforms and the upheavals of the Napoleonic wars would soon open the independence movements of Bol\u00edvar and San Mart\u00edn.',
      },
    ],
    links: { wikipedia: 'Haitian Revolution', commons: 'Category:Haitian Revolution' },
  },
  {
    id: 'meiji',
    order: 27,
    title: 'Meiji Restoration & State-Led Industrialisation',
    subtitle: 'Perry\u2019s squadron, the abolition of the han and the Iwakura Mission',
    region: 'East Asia · Japan',
    themes: ['empires', 'science', 'revolutions'],
    span: { start: 1868, end: 1890, anchor: 1868 },
    coord: { lon: 139.6503, lat: 35.6762 },
    place: { historical: 'Edo \u2192 T\u014dky\u014d (東京)', modern: 'Tokyo, Japan' },
    polity: { id: 'japan', name: 'Tokugawa shogunate \u2192 Empire of Japan' },
    overview:
      'Commodore Perry\u2019s 1853 squadron forced open Japanese ports after two centuries of Tokugawa regulation. Satsuma and Ch\u014dsh\u016b samurai, using the imperial court as a political instrument, overthrew the shogunate in 1868. The Meiji state abolished the domains in 1871, replaced them with prefectures, sent the Iwakura Mission around the world, introduced conscription and compulsory education, and built railways and state-supported industry. The 1889 constitution created a Diet alongside imperial sovereignty.',
    causes: {
      structural: [
        'Tokugawa fiscal crisis, rice-price volatility and peasant unrest weakened the shogunate\u2019s legitimacy.',
        'Commercialisation and a wealthy merchant class coexisted with a rigid status order that frustrated lower samurai.',
        'Dutch learning (rangaku) and news of the Opium War gave Japanese elites evidence of Western military superiority.',
        'Extraterritorial unequal treaties after 1858 inflamed anti-foreign politics.',
      ],
      trigger:
        'Perry\u2019s 1853 arrival and the 1858 treaty negotiations split the court and shogunate; Satsuma and Ch\u014dsh\u016b forces then fought for the emperor and abolished the shogunate in 1868.',
    },
    consequences: {
      firstOrder: [
        'Centralisation: han abolished (1871), prefectures established, samurai stipends commuted, a conscript army and a land tax introduced.',
        'Education, telegraph, railways and state-owned model factories were created; zaibatsu firms grew from state-linked enterprises.',
      ],
      secondOrder: [
        'Japan became an imperial power (Taiwan 1895, Korea 1910), a trajectory shaped by both industrial success and the same global imperialism it had resisted.',
        'The 1889 constitution and 1890 Diet became contested institutions; the Meiji experience became a model of \u201clate development\u201d for reformers from China to Egypt.',
      ],
    },
    historiography: {
      primary: {
        kind: 'quote',
        citation: 'Charter Oath, 6 April 1868, trans. W. G. Beasley.',
        excerpt:
          '\u201cKnowledge shall be sought throughout the world so as to strengthen the foundations of imperial rule.\u201d The oath\u2019s five articles mix deliberative assemblies, abolition of \u201cevil customs\u201d and a return to imperial sovereignty, showing that \u201cmodernisation\u201d and \u201crestoration\u201d were inseparable.',
      },
      interpretations: [
        {
          school: 'Modernisation / Whig',
          claim: 'The restoration is presented as a successful elite-led modernisation that avoided colonisation.',
        },
        {
          school: 'Social history',
          claim: 'Peasant protests, tenant movements and the dispossession of samurai show that the transformation had heavy losers and was not a consensus project.',
        },
        {
          school: 'Postcolonial / imperial history',
          claim: 'Japan both resisted Western imperialism and reproduced it in Korea, Taiwan and China; \u201cmodernisation\u201d cannot be separated from that empire.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'United States',
        text: 'Reconstruction struggled over the rights of formerly enslaved people while US expansion across the continent continued.',
      },
      {
        region: 'Britain',
        text: 'The Second Reform Act (1867) enlarged the electorate; London was the centre of global finance and the British Raj was consolidating in India.',
      },
      {
        region: 'Germany',
        text: 'Prussian victories led to German unification in 1871, another rapid state-led consolidation.',
      },
      {
        region: 'Qing China',
        text: 'The Tongzhi Restoration and Self-Strengthening Movement tried to adopt Western arms and industry within a Confucian order; they are often contrasted with Meiji but historians increasingly stress shared constraints.',
      },
    ],
    links: { wikipedia: 'Meiji Restoration', commons: 'Category:Meiji Restoration' },
  },
  {
    id: 'berlin-conference',
    order: 28,
    title: 'Berlin Conference & the Scramble for Africa',
    subtitle: '\u201cEffective occupation\u201d and the geometry of colonial borders',
    region: 'Africa · Europe',
    themes: ['empires', 'revolutions', 'trade'],
    span: { start: 1884, end: 1885, anchor: 1884 },
    coord: { lon: 13.405, lat: 52.52 },
    place: { historical: 'Berlin', modern: 'Berlin, Germany' },
    polity: { id: 'german-empire', name: 'German Empire (host) · European colonial powers' },
    overview:
      'Representatives of fourteen powers, including the United States and the Ottoman Empire but no African rulers, met in Berlin from November 1884 to February 1885. The General Act recognised the Congo Free State under Leopold II, proclaimed free trade in the Congo basin, and required notification of new annexations on the coast. It did not divide Africa on a map, but the \u201ceffective occupation\u201d norm accelerated the competition that produced the colonial boundaries of the 20th century.',
    causes: {
      structural: [
        'European industrial powers competed for markets, raw materials, strategic coaling stations and prestige.',
        'Chartered companies, explorers and missionaries had already signed treaties and claimed territory in Africa.',
        'The British-French-German-Belgian rivalry over the Congo and Niger basins made coordination urgent for the powers.',
        'Quinine, steamships, telegraphs and breech-loading weapons lowered the military and logistical costs of conquest.',
      ],
      trigger:
        'Germany\u2019s entry into colonial competition and Leopold II\u2019s Congo claims brought the powers to the table; the Act\u2019s procedural rules then accelerated annexation between 1885 and 1914.',
    },
    consequences: {
      firstOrder: [
        'The Congo Free State was recognised as Leopold\u2019s personal possession, later annexed by Belgium after international outrage over rubber terror.',
        'European powers rushed to annex hinterlands, leading to conquest wars, treaty manipulation and resistance (Samori Tour\u00e9, Mahdist Sudan, Herero-Nama, Zulu, and many others).',
      ],
      secondOrder: [
        'Borders cut through kingdoms, ecological zones and trade networks, while grouping rivals; the 1964 OAU commitment to colonial boundaries entrenched them.',
        'Railways built to extract minerals and cash crops, and colonial administrative and linguistic divisions, shaped post-independence economies and conflicts, though scholars reject simple determinism.',
      ],
    },
    historiography: {
      primary: {
        kind: 'summary',
        citation: 'General Act of the Berlin Conference, 26 February 1885.',
        excerpt:
          'The Act provides for freedom of trade in the Congo basin, the suppression of the slave trade, neutrality of certain territories and notification of future annexations. Its humanitarian language coexisted with the recognition of a private concessionaire state.',
      },
      interpretations: [
        {
          school: 'Economic imperialism',
          claim: 'Hobson and Lenin argued that monopoly capital and surplus sought African markets and raw materials.',
        },
        {
          school: 'Diplomatic / political revisionism',
          claim: 'Robinson and Gallagher emphasise rivalry among European powers and local crises more than capital, while others stress African intermediaries.',
        },
        {
          school: 'African agency',
          claim: 'Historians document African states, traders and resistance shaping and limiting colonial conquest; colonial maps were claims, not immediate control.',
        },
        {
          school: 'Border-legacy scholarship',
          claim: 'Comparisons show inherited borders correlate with some conflicts but also with durable administration; the effect is conditional, not uniform.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'British India',
        text: 'The British Raj was consolidating railways, surveys and a professional Indian Civil Service; the Indian National Congress would be founded in 1885.',
      },
      {
        region: 'Japan',
        text: 'Meiji reforms were in full flow (see the Meiji study), a non-Western state copying European imperial methods while resisting extraterritoriality.',
        caseStudyId: 'meiji',
      },
      {
        region: 'Qing China',
        text: 'The Qing were losing tributary influence in Vietnam (war with France 1884–85) and confronting informal European empire along the coast.',
      },
      {
        region: 'United States',
        text: 'The Gilded Age saw industrial expansion and westward conquest; the 1890 census would declare the frontier closed.',
      },
    ],
    links: { wikipedia: 'Berlin Conference', commons: 'Category:Berlin Conference' },
  },
  {
    id: 'partition-1947',
    order: 29,
    title: 'Partition of British India & the Radcliffe Line',
    subtitle: 'Accelerated decolonisation, mass displacement and the Indus waters',
    region: 'South Asia · India–Pakistan',
    themes: ['empires', 'revolutions'],
    span: { start: 1947, end: 1947, anchor: 1947 },
    coord: { lon: 74.573, lat: 31.604 },
    place: { historical: 'Punjab boundary award (Radcliffe Line)', modern: 'Wagah–Attari crossing, India–Pakistan' },
    polity: { id: 'british-raj', name: 'British Raj \u2192 India / Pakistan' },
    overview:
      'Britain announced in 1947 that it would leave India by June 1948, then moved the date to August 1947. A boundary commission chaired by Cyril Radcliffe, who had never visited India, drew the Punjab and Bengal lines with outdated maps and vague principles in about five weeks. The award was published after independence celebrations. Roughly 14–18 million people were displaced and an estimated one to two million died in communal violence. The Indus basin and Kashmir disputes followed immediately.',
    causes: {
      structural: [
        'Colonial electoral and religious-separate electorates entrenched communal categories, though historians debate how far divide-and-rule caused the outcome.',
        'The Muslim League\u2019s two-nation demand, Congress\u2019s unitary vision and the inability of the Cabinet Mission to force a settlement produced a deadlock.',
        'World War II weakened Britain financially and Indian unrest grew; the Quit India movement, INA trials and rural revolts made continued rule costly.',
        'Provincial politics in Punjab, Bengal and the princely states gave partition different meanings in different regions.',
      ],
      trigger:
        'Attlee\u2019s February 1947 decision to withdraw early, Mountbatten\u2019s rushed plan, and the June 3 agreement on partition produced the boundary commission and the August transfer of power.',
    },
    consequences: {
      firstOrder: [
        'India and Pakistan became independent dominions; mass refugee movements, train massacres and organised violence accompanied the transfer.',
        'The princely states were pressured to accede; Kashmir\u2019s disputed status led to the first India-Pakistan war in 1947–48.',
      ],
      secondOrder: [
        'The Indus Waters Treaty (1960), the 1971 Bangladesh war, nuclear weapons tests (1974/1998), and recurring border conflicts form an enduring fault line.',
        'Partition memories shaped literature, cinema and diaspora identities; the Radcliffe line remains one of the most cited examples of hasty imperial boundary-making.',
      ],
    },
    historiography: {
      primary: {
        kind: 'quote',
        citation: 'Jawaharlal Nehru, \u201cTryst with Destiny\u201d, 14 August 1947.',
        excerpt:
          '\u201cAt the stroke of the midnight hour, when the world sleeps, India will awake to life and freedom.\u201d Nehru\u2019s speech captures the elation of independence and the sober burden of the violence that surrounded it; Muhammad Ali Jinnah\u2019s 11 August address offered a different, secular-citizenship vision for Pakistan.',
      },
      interpretations: [
        {
          school: 'Nationalist / inevitability',
          claim: 'Communal division is seen as the product of irreconcilable religious identities, with leaders responding to popular feeling.',
        },
        {
          school: 'Revisionist (Jalal)',
          claim: 'Ayesha Jalal argues Jinnah\u2019s demand for Pakistan was a bargaining position for Muslim rights within a confederation; partition was a contingent outcome of Congress, League and British choices.',
        },
        {
          school: 'Subaltern / social history',
          claim: 'Local studies show violence and \u201cethnic cleansing\u201d driven by neighbourhood networks, rumours, defenders\u2019 failures and ordinary people, not only elite leaders.',
        },
        {
          school: 'Imperial policy',
          claim: 'Britain\u2019s accelerated timetable and vague boundary process created avoidable chaos, though other historians stress Indian agency too.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'Cold War world',
        text: 'The Truman Doctrine (March 1947) and the Marshall Plan debates were dividing Europe; India\u2019s independence coincided with the onset of the bipolar order.',
      },
      {
        region: 'China',
        text: 'The Chinese Civil War was moving toward Communist victory (1949) after Japanese defeat.',
      },
      {
        region: 'Palestine / Israel',
        text: 'The UN partition vote of November 1947 and Israel\u2019s independence in 1948 produced a parallel and intertwined refugee crisis.',
      },
      {
        region: 'Indonesia',
        text: 'The Indonesian revolution against Dutch rule was in its final years (independence recognised 1949).',
      },
    ],
    links: { wikipedia: 'Partition of India', commons: 'Category:Partition of India' },
  },
  {
    id: 'berlin-wall',
    order: 30,
    title: 'Fall of the Berlin Wall & Dissolution of the Soviet Bloc',
    subtitle: 'Glasnost feedback, civic revolutions and the end of the bipolar order',
    region: 'Europe · Cold War',
    themes: ['revolutions', 'empires'],
    span: { start: 1989, end: 1991, anchor: 1989 },
    coord: { lon: 13.405, lat: 52.52 },
    place: { historical: 'Berlin (East and West), GDR', modern: 'Berlin, Germany' },
    polity: { id: 'soviet-union', name: 'Soviet Union and Warsaw Pact \u2192 unified Germany' },
    overview:
      'The Berlin Wall, built in 1961, fell on 9 November 1989 after a bungled East German press conference. Crowds overwhelmed the Bornholmer Strasse crossing; the regime collapsed, free elections followed in March 1990, and Germany reunified on 3 October 1990. Poland\u2019s Solidarity movement, Hungary\u2019s border opening, Gorbachev\u2019s reforms and economic failure all contributed. The Soviet Union itself dissolved in December 1991.',
    causes: {
      structural: [
        'Command economies stagnated, consumer shortages grew, and Soviet military spending and Afghanistan drained resources.',
        'Glasnost and perestroika, intended to revive socialism, loosened censorship and legitimacy without delivering prosperity.',
        'Helsinki Accords human-rights language and dissident networks gave oppositions a moral vocabulary.',
        'Poland\u2019s Solidarity, Hungary\u2019s reforms and East German emigration through opened borders demonstrated alternatives.',
        'Nationalism in the Baltic and other republics made the Soviet union itself fragile.',
      ],
      trigger:
        'On 9 November 1989 G\u00fcnter Schabowski announced that travel would be permitted \u201cimmediately, without delay\u201d; guards at Bornholmer Strasse, without clear orders and under crowd pressure, opened the gates.',
    },
    consequences: {
      firstOrder: [
        'The GDR regime fell, free elections were held in 1990, and German reunification followed.',
        'Communist governments in Poland, Hungary, Czechoslovakia, Bulgaria and Romania fell within months; the Soviet Union dissolved in December 1991.',
      ],
      secondOrder: [
        'The 1990s brought market shock therapy, NATO and EU expansion, and conflicts in the former Yugoslavia and the Caucasus.',
        'Authoritarian revivals, Russia\u2019s war on Ukraine and debates over \u201cend of history\u201d triumphalism show that 1989 was a turning point rather than a final settlement.',
      ],
    },
    historiography: {
      primary: {
        kind: 'quote',
        citation: 'G\u00fcnter Schabowski, East German press conference, 9 November 1989 (television transcript).',
        excerpt:
          '\u201cAs far as I know, effective immediately, without delay.\u201d Asked when the travel regulation took effect, the unprepared spokesman improvised; his words were broadcast and crowds immediately went to the border.',
      },
      interpretations: [
        {
          school: 'Triumphalist / great-leader',
          claim: 'Reagan\u2019s \u201ctear down this wall\u201d and Gorbachev\u2019s restraint are cast as the decisive choices of democratic resolve.',
        },
        {
          school: 'Structural / economic',
          claim: 'Stephen Kotkin and others argue the system collapsed from economic failure, imperial overreach and the unintended consequences of reform.',
        },
        {
          school: 'Civic society / \u201cfrom below\u201d',
          claim: 'Timothy Garton Ash emphasises dissidents, workers and crowds; the negotiated outcome was shaped by popular mobilisation.',
        },
        {
          school: 'Post-1991 revisionism',
          claim: 'Later historians and political scientists reject \u201cend of history\u201d narratives and stress uneven transitions, nationalism and post-Soviet authoritarian consolidation.',
        },
      ],
    },
    meanwhile: [
      {
        region: 'China',
        text: 'The Tiananmen Square protests were crushed in June 1989, a counterpoint to the East European revolutions; market reforms continued after 1992.',
      },
      {
        region: 'South Africa',
        text: 'Apartheid was collapsing; Mandela was released in February 1990 and negotiations led to the 1994 democratic election.',
      },
      {
        region: 'India',
        text: 'The 1991 balance-of-payments crisis triggered liberalising reforms, even as the Soviet Union dissolved; India\u2019s foreign policy reshuffled its alignments.',
      },
      {
        region: 'Japan',
        text: 'The asset bubble peaked as the Cold War ended, beginning a long stagnation that challenged the era\u2019s capitalism triumphalism.',
      },
    ],
    links: { wikipedia: 'Berlin Wall', commons: 'Category:Berlin Wall' },
  },
];

export const CASE_STUDY_BY_ID: Record<string, CaseStudy> = Object.fromEntries(
  CASE_STUDIES.map((study) => [study.id, study]),
);

export const CASE_STUDY_COUNT = CASE_STUDIES.length;

