import * as THREE from 'three';
import { openCanopy, flareCue, dropSpot } from './flight.js';
import { createFreeFlight, POIS, poiState, STYLE_RANKS, GAPS, escapeCheck } from './freeflight.js';

export { POIS, poiState, STYLE_RANKS };

export const LINES = [
  {
    id: 'murren-wall',
    homeSeason: 'autumn',
    name: 'Mürren Wall',
    rev: 5,
    kind: 'line',
    difficulty: 1,
    blurb: 'The classic: five gates down the Mürren cliffs, close to the rock, then a meadow landing.',
    exitTech: 'float',
    exitHint: 'Hold Space and S off the exit until the suit flies, then turn right along the wall.',
    missHint: 'hold Space + S off the exit',
    exit: { x: 71.5, z: 605.7, y: 1510, heading: -1.48 },
    gates: [
      { x: 174, y: 1330, z: 800, r: 28 },
      { x: 139, y: 1250, z: 1000, r: 26 },
      { x: 114, y: 1170, z: 1200, r: 24 },
      { x: 142, y: 1095, z: 1400, r: 24 },
      { x: 170, y: 1030, z: 1595, r: 26 }
    ],
    landing: { x: 395, z: 1755, r: 30 },
    par: 37,
    medals: { bronze: 2200, silver: 3100, gold: 4600 },
    objectives: [
      { id: 'low', kind: 'low', h: 30, s: 5, text: 'Stay within 30 m of terrain for 5 s' },
      { id: 'combo3', kind: 'combo', mult: 3, text: 'Reach proximity x3' },
      { id: 'ring', kind: 'land', d: 30, text: 'Land in the ring' }
    ]
  },
  {
    id: 'staubbach-wall',
    homeSeason: 'spring',
    name: 'Staubbach Wall',
    rev: 7,
    kind: 'line',
    difficulty: 2,
    blurb: 'A fast run north down the west wall toward Lauterbrunnen, with room to build real speed.',
    exitTech: 'float',
    exitHint: 'Hold Space and S off the exit: a ledge below punishes an early dive.',
    missHint: 'hold Space + S off the exit',
    exit: { x: 539.5, z: -1242, y: 1589, heading: -1.31 },
    gates: [
      { x: 730, y: 1425, z: -1440, r: 28 },
      { x: 805, y: 1300, z: -1680, r: 26 },
      { x: 850, y: 1200, z: -1940, r: 24 },
      { x: 790, y: 1105, z: -2200, r: 24 },
      { x: 840, y: 1000, z: -2420, r: 24 },
      { x: 950, y: 940, z: -2480, r: 26 }
    ],
    landing: { x: 1215, z: -2498, r: 30 },
    par: 53,
    medals: { bronze: 2200, silver: 3500, gold: 5300 },
    objectives: [
      { id: 'rollcombo', kind: 'comboTrick', name: 'barrel-roll', text: 'Barrel roll while the proximity meter is on' },
      { id: 'bank500', kind: 'bank', pts: 500, text: 'Bank a 500 combo' },
      { id: 'speed220', kind: 'speed', kmh: 220, text: 'Reach 220 km/h' }
    ]
  },
  {
    id: 'schwarzmonch',
    homeSeason: 'winter',
    name: 'Schwarzmönch',
    rev: 5,
    kind: 'line',
    difficulty: 3,
    blurb: 'A high exit on the Jungfrau side, seven gates and a long carve back across the valley.',
    exitTech: 'fall',
    exitHint: 'Big exit: build speed first, then carve right toward the first ring.',
    exit: { x: 1535.5, z: 853.5, y: 1967, heading: 1.57 },
    gates: [
      { x: 1361, y: 1775, z: 854, r: 40 },
      { x: 1266, y: 1650, z: 1000, r: 26 },
      { x: 1247, y: 1548, z: 1250, r: 24 },
      { x: 1179, y: 1455, z: 1500, r: 24 },
      { x: 1025, y: 1345, z: 1760, r: 24 },
      { x: 860, y: 1160, z: 2010, r: 32 },
      { x: 648, y: 1018, z: 1822, r: 26 }
    ],
    landing: { x: 625, z: 1572, r: 30 },
    par: 56,
    medals: { bronze: 2300, silver: 3800, gold: 6000 },
    objectives: [
      { id: 'bank800', kind: 'bank', pts: 800, text: 'Bank an 800-point combo' },
      { id: 'near3', kind: 'near', n: 3, text: 'Three near misses' },
      { id: 'soft15', kind: 'soft', d: 15, text: 'Soft landing within 15 m' }
    ]
  },
  {
    id: 'wengen-traverse',
    homeSeason: 'summer',
    name: 'Wengen Traverse',
    rev: 2,
    kind: 'line',
    difficulty: 3,
    blurb: 'The long one: off the Jungfrau shoulder, over the Trümmelbach gorge, then a kilometre of sheer Wengen wall.',
    exitTech: 'fall',
    exitHint: 'Long line: save height over the gorge, the wall comes after ring 2.',
    exit: { x: 1840, z: 256, y: 1955, heading: 1.2 },
    gates: [
      { x: 1560, y: 1660, z: -200, r: 30 },
      { x: 1680, y: 1360, z: -900, r: 26 },
      { x: 1582, y: 1210, z: -1250, r: 24 },
      { x: 1674, y: 1070, z: -1600, r: 24 },
      { x: 1648, y: 940, z: -1950, r: 26 }
    ],
    landing: { x: 1420, z: -2150, r: 30 },
    par: 70,
    medals: { bronze: 2700, silver: 3900, gold: 5700 },
    objectives: [
      { id: 'wall6', kind: 'low', h: 25, s: 6, text: 'Hold the Wengen wall within 25 m for 6 s' },
      { id: 'combo5', kind: 'combo', mult: 5, text: 'Build a x5 proximity combo' },
      { id: 'clean', kind: 'gates', text: 'Thread every gate' }
    ]
  },
  {
    id: 'sefinen-gorge',
    homeSeason: 'winter',
    name: 'Sefinen Gorge',
    rev: 2,
    kind: 'line',
    difficulty: 2,
    blurb: 'Short and steep: dive off the rim into the Sefinen canyon and burst out over Stechelberg.',
    exitTech: 'fall',
    exitHint: 'Steep one: fly for 3 s, then dive into the canyon on your right.',
    exit: { x: -446, z: 2832, y: 1590, heading: -0.45 },
    gates: [
      { x: -200, y: 1290, z: 2545, r: 26 },
      { x: 20, y: 1170, z: 2480, r: 24 },
      { x: 170, y: 1090, z: 2400, r: 24 },
      { x: 370, y: 995, z: 2200, r: 26 }
    ],
    landing: { x: 485, z: 2102, r: 30 },
    par: 31,
    medals: { bronze: 1500, silver: 2400, gold: 3500 },
    objectives: [
      { id: 'speed200', kind: 'speed', kmh: 200, text: 'Hit 200 km/h in the dive' },
      { id: 'perfect2', kind: 'perfect', n: 2, text: 'Two perfect gates in a row' },
      { id: 'bull', kind: 'land', d: 6, text: 'Land within 6 m of the target' }
    ]
  },
  {
    id: 'first-flight',
    homeSeason: 'summer',
    name: 'First flight',
    rev: 3,
    kind: 'tutorial',
    tutorial: true,
    assist: true,
    guide: true,
    difficulty: 0,
    blurb: 'A guided minute: jump, catch the air, steer, open the canopy and land.',
    exitTech: 'float',
    exitHint: 'Follow the prompts. Nothing here can go badly wrong.',
    exit: { x: 1705, z: -1528.5, y: 1338, heading: 1.22 },
    gates: [
      { x: 1541, y: 1166, z: -1589, r: 45 },
      { x: 1336, y: 1054, z: -1794, r: 40 },
      { x: 1237, y: 910, z: -2067, r: 40 }
    ],
    landing: { x: 1263, z: -2275, r: 55 },
    par: 34,
    medals: { bronze: 1, silver: 2, gold: 3 },
    medalRule: 'outcome',
    objectives: [
    ]
  }
];

export const MEDAL_TEXT = {
  line: { bronze: 'Finished: landed with all but one gate', silver: 'A clean run', gold: 'Mastery: combos, tricks, a soft landing in the ring' },
  outcome: { bronze: 'Land under canopy', silver: 'All rings, then land inside the target ring', gold: 'All rings, a soft landing inside the ring' }
};

export const SUIT_UNLOCKS = [
  { suit: 'ember', rule: 'start', text: 'Yours from the start' },
  { suit: 'larch', rule: 'start', text: 'Yours from the start' },
  { suit: 'jungfrau', rule: 'first-flight', text: 'Land the First flight' },
  { suit: 'schwarzmoench', rule: 'bronze', text: 'Win your first bronze' },
  { suit: 'lutschine', rule: 'silver', text: 'Win your first silver' },
  { suit: 'contour', rule: 'gold', text: 'Win a gold, or land one line in all four seasons' },
  { suit: 'kestrel', rule: 'rank:1', text: 'Reach pilot rank Glider' },
  { suit: 'firn', rule: 'rank:2', text: 'Reach pilot rank Ridge Runner' },
  { suit: 'granite', rule: 'rank:3', text: 'Reach pilot rank Wall Skimmer' },
  { suit: 'gentian', rule: 'rank:4', text: 'Reach pilot rank Cliff Diver' },
  { suit: 'vapour', rule: 'rank:5', text: 'Reach pilot rank Proximity Pilot' },
  { suit: 'alpenglow', rule: 'rank:6', text: 'Reach pilot rank Valley Ace' },
  { suit: 'nordwand', rule: 'rank:7', text: 'Reach pilot rank Wingmaster' },
  { suit: 'summit', rule: 'rank:8', text: 'Reach pilot rank Summit Legend' }
];

export const PILOT_RANKS = [
  { name: 'Rookie', xp: 0 },
  { name: 'Glider', xp: 150 },
  { name: 'Ridge Runner', xp: 400 },
  { name: 'Wall Skimmer', xp: 800 },
  { name: 'Cliff Diver', xp: 1400 },
  { name: 'Proximity Pilot', xp: 2300 },
  { name: 'Valley Ace', xp: 3600 },
  { name: 'Wingmaster', xp: 5400 },
  { name: 'Summit Legend', xp: 8000 }
];
export const XP = { gap: 10, gapCap: 8, gapKind: 5, flight: 10, minTime: 10, style: [0, 10, 25, 45, 70], flow: 15, newPlace: 40, place: 5, placeCap: 4, challenge: 8, challengeCap: 10, named: 10, namedCap: 4, land: 15, onSpot: 15, swoop: 10, gate: 10, medal: { bronze: 20, silver: 35, gold: 55 }, lineGates: 20, route: 25, routeBest: 15, proxPer: 150, proxCap: 30, trickPer: 120, trickCap: 25, crash: 0.5, practice: 0.5 };
const PILOT_KEY = 'wl.pilot';

function rankOfXp(xp) {
  let i = 0;
  for (let k = 0; k < PILOT_RANKS.length; k++) if (xp >= PILOT_RANKS[k].xp) i = k;
  return i;
}

function rankProgress(xp, i) {
  const n = PILOT_RANKS[i + 1];
  return n ? +Math.min(1, Math.max(0, (xp - PILOT_RANKS[i].xp) / (n.xp - PILOT_RANKS[i].xp))).toFixed(3) : 1;
}

export function pilotState() {
  const p = readJson(PILOT_KEY);
  const xp = Math.max(0, Number(p.xp) || 0);
  const i = rankOfXp(xp);
  const nx = PILOT_RANKS[i + 1] || null;
  return { xp, flights: Number(p.flights) || 0, rank: { i, name: PILOT_RANKS[i].name }, next: nx ? { i: i + 1, name: nx.name, xp: nx.xp } : null, progress: rankProgress(xp, i), ranks: PILOT_RANKS.map((r, k) => ({ i: k, name: r.name, xp: r.xp, suit: (SUIT_UNLOCKS.find((u) => u.rule === 'rank:' + k) || {}).suit || null })) };
}

export function pilotXp(s) {
  const parts = [];
  const add = (key, label, xp) => { xp = Math.round(xp); if (xp > 0) parts.push({ key, label, xp }); };
  if (!s) return { total: 0, parts };
  const clean = s.landed && !s.crashed && !s.treeLanding && !s.waterLanding;
  if ((s.time || 0) >= XP.minTime) add('flight', 'Flight', XP.flight);
  if (s.free) {
    const st = s.style && Number.isFinite(s.style.rank) ? XP.style[Math.max(0, Math.min(XP.style.length - 1, s.style.rank))] : 0;
    add('style', 'Style' + (s.topStyle ? ' ' + String(s.topStyle).toLowerCase() : ''), st + (s.flows || 0) * XP.flow);
    const fresh = (s.newFinds || []).length;
    const again = Math.min(XP.placeCap, Math.max(0, (s.flown || []).length - fresh));
    add('places', fresh ? fresh + (fresh === 1 ? ' new place' : ' new places') : 'Places', fresh * XP.newPlace + again * XP.place);
    add('challenges', 'Challenges', Math.min(XP.challengeCap, s.challenges || 0) * XP.challenge);
    if (s.route && s.route.state === 'done') add('route', 'Route', XP.route + (s.route.isBest ? XP.routeBest : 0));
    add('gaps', 'Gaps', Math.min(XP.gapCap, s.gaps || 0) * XP.gap + (s.gapKinds || []).length * XP.gapKind);
  } else {
    if (s.medal) add('medal', s.medal[0].toUpperCase() + s.medal.slice(1) + ' medal', XP.medal[s.medal] || 0);
    if (s.gateTotal) add('rings', 'Rings', XP.lineGates * (s.gates || 0) / s.gateTotal);
    add('proximity', 'Proximity', Math.min(XP.proxCap, (s.proxPts || 0) / XP.proxPer));
    add('tricks', 'Tricks', Math.min(XP.trickCap, (s.trickPts || 0) / XP.trickPer));
  }
  add('named', 'Named combos', Math.min(XP.namedCap, new Set(s.namedCombos || []).size) * XP.named);
  if (clean) add('landing', s.onSpot ? 'Landing on the spot' : 'Landing', XP.land + (s.onSpot ? XP.onSpot : 0) + (s.swoopPts > 0 ? XP.swoop : 0) + (s.free && s.gatePts > 0 ? XP.gate : 0));
  let total = parts.reduce((a, b) => a + b.xp, 0);
  let k = 1;
  if (s.crashed) k *= XP.crash;
  if (s.practice) k *= XP.practice;
  if (k < 1) { total = Math.round(total * k); parts.push({ key: 'scale', label: s.crashed ? 'Crash: half' : 'Practice: half', xp: 0 }); }
  return { total, parts };
}
const SUIT_KEY = 'wl.suits';

export function suitState() {
  const got = readJson(SUIT_KEY);
  return SUIT_UNLOCKS.map((u) => ({ id: u.suit, text: u.text, unlocked: u.rule === 'start' || !!got[u.suit] }));
}

export const LINE_ORDER = ['first-flight', 'murren-wall', 'sefinen-gorge', 'staubbach-wall', 'wengen-traverse', 'schwarzmonch'];

export function lineIndex(id) { return LINES.findIndex((l) => l.id === id); }
export function lineById(id) { return LINES.find((l) => l.id === id) || null; }
export function menuLines() {
  return LINE_ORDER.map((id) => ({ line: lineById(id), index: lineIndex(id) })).filter((e) => e.line);
}

export const FREE_EXITS = [
  { id: 'murren-wall', name: 'Mürren Wall', x: 71.5, z: 605.7, y: 1510, heading: -1.48, blurb: 'The Mürren cliffs: wall, rooftops, cable cars and the Mürrenbach spray.' },
  { id: 'schwarzmonch', name: 'Schwarzmönch', x: 1535.5, z: 853.5, y: 1967, heading: 1.57, blurb: 'The highest exit: a long carve with the whole valley to choose from.' },
  { id: 'staubbach-wall', name: 'Staubbach Wall', x: 539.5, z: -1242, y: 1589, heading: -1.31, blurb: 'High on the west wall: three waterfalls on the way north.' },
  { id: 'wengen-wall', name: 'Wengen Wall', x: 1705, z: -1528.5, y: 1338, heading: 1.22, blurb: 'The east wall: Hasenbach spray, the meadows and Lauterbrunnen.' },
  { id: 'gimmelwald-wall', name: 'Gimmelwald Wall', x: 57, z: 1265, y: 1283, heading: -1.1, blurb: 'Two cable cars to fly under and the valley floor below.' },
  { id: 'staubbach-falls', name: 'Staubbach Falls', x: 746.5, z: -2809.5, y: 1166, heading: -2.09, blurb: 'A short low hop beside the falls: turn back through the mist.' },
  { id: 'jungfrau-shoulder', name: 'Jungfrau Shoulder', x: 1840, z: 256, y: 1955, heading: 1.2, blurb: 'Over the Trümmelbach gorge and along a kilometre of Wengen wall.' },
  { id: 'sefinen-rim', name: 'Sefinen Rim', x: -446, z: 2832, y: 1590, heading: -0.45, blurb: 'Dive the Sefinen gorge, then Stechelberg and the valley head.' }
];

export const FALLS = [
  { name: 'Staubbach Falls', x: 744, z: -2931 },
  { name: 'Mürrenbach Falls', x: 40, z: 866 },
  { name: 'Mürrenbach Falls', x: 48, z: 1443 },
  { name: 'Spissbach Falls', x: 641, z: -2195 },
  { name: 'Spissbach Falls', x: 633, z: -2263 },
  { name: 'Buchenbach Falls', x: 762, z: -1960 },
  { name: 'Hasenbach Falls', x: 1745, z: -1970 },
  { name: 'Mattenbach Falls', x: 1282, z: 1910 },
  { name: 'Mattenbach Falls', x: 1140, z: 1870 },
  { name: 'Staldenbach Falls', x: 1382, z: 2276 },
  { name: 'Mättlibach Falls', x: 1728, z: -3636 },
  { name: 'Gryfenbach Falls', x: 584, z: -3470 },
  { name: 'Sefinen Falls', x: 136, z: 2226 },
  { name: 'Trümmelbach Falls', x: 1424, z: -509 }
];

export const SEASON_CHALLENGES = {
  summer: { id: 'summer-heat', kind: 'speed', kmh: 230, text: 'Summer: reach 230 km/h' },
  autumn: { id: 'autumn-larch', kind: 'trees', h: 18, s: 2.5, text: 'Autumn: skim the golden treetops within 18 m for 2.5 s' },
  winter: { id: 'winter-powder', kind: 'low', h: 18, s: 3, text: 'Winter: skim the snow within 18 m for 3 s' },
  spring: { id: 'spring-falls', kind: 'falls', d: 90, text: 'Spring: fly within 90 m of a waterfall in full flow' }
};

const SEASON_OVERRIDES = {
  'first-flight': {
    summer: { id: 'summer-heat', kind: 'speed', kmh: 170, text: 'Summer: reach 170 km/h' },
    autumn: { id: 'autumn-larch', kind: 'low', h: 60, s: 3, text: 'Autumn: glide within 60 m of the golden meadows for 3 s' },
    winter: { id: 'winter-powder', kind: 'soft', d: 40, text: 'Winter: a soft landing in the snow' },
    spring: { id: 'spring-falls', kind: 'falls', d: 260, text: 'Spring: pass the Wengen wall waterfall' }
  },
  'murren-wall': { spring: { id: 'spring-falls', kind: 'falls', d: 70, text: 'Spring: fly within 70 m of the Mürrenbach falls' } },
  'staubbach-wall': { spring: { id: 'spring-falls', kind: 'falls', d: 70, text: 'Spring: fly within 70 m of the Buchenbach falls' } },
  'schwarzmonch': { spring: { id: 'spring-falls', kind: 'falls', d: 130, text: 'Spring: fly within 130 m of the Mattenbach falls' } },
  'wengen-traverse': { spring: { id: 'spring-falls', kind: 'falls', d: 70, text: 'Spring: fly within 70 m of the Hasenbach falls' } },
  'sefinen-gorge': { spring: { id: 'spring-falls', kind: 'falls', d: 120, text: 'Spring: fly within 120 m of the Sefinen Falls' } }
};

export function seasonChallenge(line, season) {
  const s = season && SEASON_CHALLENGES[season] ? season : 'summer';
  const o = line && SEASON_OVERRIDES[line.id] && SEASON_OVERRIDES[line.id][s];
  return Object.assign({ season: s }, o || SEASON_CHALLENGES[s]);
}

export function lineObjectives(line, season) {
  const base = (line && line.objectives) || [];
  if (!line || line.free || line.kind === 'tutorial') return base.slice();
  return base.concat([seasonChallenge(line, season)]);
}

export const ACHIEVEMENTS = [
  { id: 'first_flight', title: 'First flight', description: 'Land the guided First flight.' },
  { id: 'first_gate', title: 'Threaded', description: 'Fly through your first gate.' },
  { id: 'clean_line', title: 'Clean line', description: 'Thread every gate on a line.' },
  { id: 'in_the_ring', title: 'In the ring', description: 'Land inside a target ring.' },
  { id: 'soft_touch', title: 'Soft touch', description: 'Flare to a soft landing.' },
  { id: 'close_call', title: 'Close call', description: 'A near miss under 5 m from the rock.' },
  { id: 'wall_rider', title: 'Wall rider', description: 'Stay within 30 m of the terrain for 10 s in one stretch.' },
  { id: 'combo_x3', title: 'Multiplier', description: 'Reach a x3 proximity combo.' },
  { id: 'first_roll', title: 'Barrel roll', description: 'Land a barrel roll (Shift + A or D).' },
  { id: 'roll_in_combo', title: 'Roll in the combo', description: 'Land a barrel roll while the proximity meter is on.' },
  { id: 'club_200', title: '200 club', description: 'Reach 200 km/h.' },
  { id: 'club_250', title: '250 club', description: 'Reach 250 km/h.' },
  { id: 'bullseye', title: 'Bullseye', description: 'Land within 4 m of the target centre.' },
  { id: 'bronze_any', title: 'Bronze', description: 'Win a bronze medal or better on a line.' },
  { id: 'silver_any', title: 'Silver', description: 'Win a silver medal or better on a line.' },
  { id: 'gold_any', title: 'Gold', description: 'Win a gold medal on a line.' },
  { id: 'combo_x5', title: 'Max combo', description: 'Reach a x5 proximity combo.' },
  { id: 'clean_exit', title: 'Clean exit', description: 'Start flying within 110 m of the exit (hold Space and S off the ledge).' },
  { id: 'under_par', title: 'Under par', description: 'Thread every gate of a line faster than its par time.' },
  { id: 'long_haul', title: 'Long haul', description: 'Thread every gate of the Wengen Traverse and land.' },
  { id: 'canyon_runner', title: 'Canyon runner', description: 'Thread every gate of the Sefinen Gorge and land.' },
  { id: 'tree_hugger', title: 'Tree hugger', description: 'End a flight hanging in a tree.' },
  { id: 'explorer', title: 'Explorer', description: 'Land a free flight from every free-flight exit.' },
  { id: 'completionist', title: 'Completionist', description: 'Finish every challenge of one line, its seasonal one included.' },
  { id: 'four_seasons', title: 'Four seasons', description: 'Land a line in summer, autumn, winter and spring.' },
  { id: 'ice_cold', title: 'Ice cold', description: 'Win gold in winter.' },
  { id: 'valley_gold', title: 'Valley gold', description: 'Win gold on every line.' },
  { id: 'scout', title: 'Scout', description: 'Discover five places worth flying to in free flight.' },
  { id: 'valley_guide', title: 'Valley guide', description: 'Fly every place worth flying to in the valley.' },
  { id: 'mist_runner', title: 'Mist runner', description: 'Fly through the spray of the Staubbach Falls.' },
  { id: 'limbo', title: 'Limbo', description: 'Fly under a cable car rope.' },
  { id: 'rooftops', title: 'Rooftops', description: 'Skim the roofs of a village.' },
  { id: 'named_combo', title: 'Named it', description: 'Land a named combo, like a Corkscrew or a Swoop.' },
  { id: 'full_house', title: 'Full house', description: 'Four different tricks in one chain.' },
  { id: 'flow_state', title: 'Flow state', description: 'Fill the style meter to LEGEND and fly in flow.' },
  { id: 'taskmaster', title: 'Taskmaster', description: 'Finish ten challenges in one free flight.' },
  { id: 'freestyle', title: 'Freestyle', description: 'Score 6,000 in one free flight.' },
  { id: 'splashdown', title: 'Splashdown', description: 'Land in the river. It happens.' },
  { id: 'route_runner', title: 'Route runner', description: 'Finish a timed route in free flight.' },
  { id: 'swoop_pilot', title: 'Swoop pilot', description: 'Plane out fast and low under canopy, then touch down soft.' },
  { id: 'no_canopy', title: 'No canopy needed', description: 'Flare the wingsuit and land it on the ground without opening the canopy.' },
  { id: 'cow_kiss', title: 'Cow kiss', description: 'Land close to a herd and wait for a cow to come over and say hello.' },
  { id: 'rank_ridge', title: 'Ridge Runner', description: 'Reach pilot rank Ridge Runner.' },
  { id: 'rank_ace', title: 'Valley Ace', description: 'Reach pilot rank Valley Ace.' },
  { id: 'rank_legend', title: 'Summit Legend', description: 'Reach the top pilot rank, Summit Legend.' }
];

export function grantAchievement(id) {
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (!a) return null;
  const got = readJson(ACH_KEY);
  if (got[id]) return null;
  got[id] = Date.now();
  store.set(ACH_KEY, JSON.stringify(got));
  return a;
}


export const BOARD_SEASONS = ['summer', 'autumn', 'winter', 'spring'];
const SEASON_NAMES = { summer: 'Summer', autumn: 'Autumn', winter: 'Winter', spring: 'Spring' };
const boardId = (id) => id.replace(/-/g, '_');
export function boardKey(lineId, metric, season) {
  if (metric === 'time') return 'time_' + boardId(lineId);
  return SEASON_NAMES[season] ? 'line_' + boardId(lineId) + '_' + season : 'line_' + boardId(lineId);
}
export function freeRecordId(exitId) { return 'free-' + exitId; }

export const DROP_HEIGHTS = { low: 900, mid: 1300, high: 1800 };
const DROP_LIMITS = { min: 1500, max: 3300, half: 6400 };

export function dropPick(terrain, x, z, height, heading) {
  const H = (px, pz) => (terrain && terrain.getHeight ? terrain.getHeight(px, pz) : 0);
  const cx = clamp(Number(x) || 0, -DROP_LIMITS.half, DROP_LIMITS.half), cz = clamp(Number(z) || 0, -DROP_LIMITS.half, DROP_LIMITS.half);
  const g0 = H(cx, cz);
  const agl = Number.isFinite(height) ? height : DROP_HEIGHTS[height] || DROP_HEIGHTS.mid;
  const spot = typeof dropSpot === 'function' ? dropSpot(terrain, cx, cz, Number.isFinite(heading) ? { heading, agl } : { agl }) : { x: cx, z: cz, y: g0 + agl, heading: Number.isFinite(heading) ? heading : 0 };
  const y = clamp(Math.max(spot.y, g0 + agl), Math.max(DROP_LIMITS.min, g0 + 500), Math.max(DROP_LIMITS.max, g0 + 500));
  let near = null;
  for (const p of POIS) {
    const px = p.x != null ? p.x : p.line ? p.line[Math.floor(p.line.length / 2)][0] : p.spans ? (p.spans[0][0] + p.spans[0][3]) / 2 : 0;
    const pz = p.z != null ? p.z : p.line ? p.line[Math.floor(p.line.length / 2)][1] : p.spans ? (p.spans[0][2] + p.spans[0][5]) / 2 : 0;
    const d = Math.hypot(px - cx, pz - cz);
    if (!near || d < near.d) near = { d, name: p.name };
  }
  for (const e of FREE_EXITS) { const d = Math.hypot(e.x - cx, e.z - cz); if (!near || d < near.d) near = { d, name: e.name }; }
  const name = near && near.d < 2500 ? 'Drop · near ' + near.name : 'Drop';
  return { id: 'drop', drop: true, name, x: cx, z: cz, y: Math.round(y), heading: spot.heading, agl: Math.round(y - g0), ground: Math.round(g0) };
}
export function freeBoardKey(exitId) { return 'free_' + boardId(exitId); }
export const LEADERBOARDS = LINES.filter((l) => l.kind !== 'tutorial').flatMap((l) => [
  { key: boardKey(l.id, 'score'), lineId: l.id, season: null, metric: 'score', order: 'desc', label: l.name + ': best score', min: 0, max: 20000 },
  { key: boardKey(l.id, 'time'), lineId: l.id, season: null, metric: 'time', order: 'asc', label: l.name + ': fastest clean run (s)', min: 5, max: 600 }
]).concat(FREE_EXITS.map((e) => ({ key: freeBoardKey(e.id), lineId: freeRecordId(e.id), season: null, metric: 'score', order: 'desc', label: 'Free flight, ' + e.name + ': best score', min: 0, max: 60000 })));

export const SCORING = {
  gateBase: 200,
  gatePrecision: 80,
  perfectFrac: 0.3,
  perfectBonus: 50,
  streakStep: 25,
  streakMax: 125,
  gateSpeedMax: 40,
  missPenalty: 150,
  medalGateSlack: 1,
  comboPerGate: 150,
  paceMax: 250,
  proxRange: 40,
  holdRange: 60,
  proxMinSpeed: 22,
  proxRate: 50,
  proxFloor: 4,
  grace: 2.2,
  chargeFresh: 1.6,
  chargeRepeat: 0.4,
  chargeCombo: 1.0,
  chargeNear: 1.0,
  freeLand: 100,
  freeSpeedFrom: 200,
  freeSpeedRate: 0.5,
  freeCrashLoss: 0.5,
  freeSpot: 100,
  freeSpotBull: 5,
  freeGate: 150,
  suitLand: [600, 400, 250],
  paceMaxFF: 2.5,
  paceNearFF: 2.2,
  paceNear: 130,
  paceFinal: 20,
  paceAgl: 20,
  paceIdle: 0.5,
  paceRamp: 0.5,
  swoopSpeed: 12.5,
  swoopAgl: 3,
  swoopMin: 12,
  swoopBase: 60,
  swoopPerM: 3,
  levels: [0, 0, 2, 5, 9, 14],
  maxMult: 5,
  nearRange: 7,
  nearRelease: 12,
  nearMinSpeed: 30,
  landInner: 250,
  landCentre: 150,
  bullseye: 4,
  bullseyePts: 100,
  softMax: 150,
  objectivePts: 150,
  deployAgl: 70,
  deployDist: 210
};

const S = SCORING;
const MEDAL_RANK = { bronze: 1, silver: 2, gold: 3 };
const REC = 'wl.rec2.';
const ACH_KEY = 'wl.ach1';
const FREE_KEY = 'wl.free1';
const DEPLOY_CUE = { agl: S.deployAgl, dist: S.deployDist };

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function wrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }

const store = {
  get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
};
function readJson(k) { try { const v = JSON.parse(store.get(k) || 'null'); return v && typeof v === 'object' ? v : {}; } catch (_) { return {}; } }

export function medalGates(line) {
  if (!line || !line.gates || !line.gates.length) return 0;
  return Math.max(1, line.gates.length - S.medalGateSlack);
}

export function medalFor(line, total, gates, outcome) {
  if (!line || !line.medals) return null;
  if (line.medalRule === 'outcome') {
    if (outcome) return outcome.medal || null;
    return null;
  }
  if (gates != null && gates < medalGates(line)) return null;
  const m = line.medals;
  return total >= m.gold ? 'gold' : total >= m.silver ? 'silver' : total >= m.bronze ? 'bronze' : null;
}

export function exitPose(exit, terrain) {
  const ground = terrain && terrain.getHeight ? terrain.getHeight(exit.x, exit.z) : exit.y || 0;
  return { x: exit.x, y: ground + 1.0, z: exit.z, heading: exit.heading, ground };
}

export const EXIT_RUNWAY = { back: 2.6, step: 0.2, rise: 0.35, slope: 0.36 };
export function exitRunway(exit, terrain) {
  if (!terrain || !terrain.getHeight) return exitPose(exit, terrain);
  const R = EXIT_RUNWAY;
  const bx = Math.sin(exit.heading), bz = Math.cos(exit.heading);
  const g0 = terrain.getHeight(exit.x, exit.z);
  let back = 0, prev = g0;
  for (let d = R.step; d <= R.back + 1e-6; d += R.step) {
    const g = terrain.getHeight(exit.x + bx * d, exit.z + bz * d);
    if (!(Math.abs(g - g0) <= R.rise) || Math.abs(g - prev) / R.step > R.slope) break;
    back = d;
    prev = g;
  }
  const x = exit.x + bx * back, z = exit.z + bz * back;
  const ground = terrain.getHeight(x, z);
  return { x, y: ground + 1.0, z, heading: exit.heading, ground, runway: back };
}

export function ghostKey(line) {
  return 'wl.ghost' + ((line && line.rev) || 1) + '.' + (line ? line.ghostId || line.id : 'free');
}

export function getRecord(lineId) {
  const rec = readJson(REC + lineId);
  return {
    best: rec.best != null ? Number(rec.best) || 0 : 0,
    splits: Array.isArray(rec.splits) ? rec.splits : null,
    objectives: rec.objectives && typeof rec.objectives === 'object' ? rec.objectives : {},
    runs: Number(rec.runs) || 0,
    landings: Number(rec.landings) || 0,
    bestTime: rec.bestTime != null && Number.isFinite(Number(rec.bestTime)) ? Number(rec.bestTime) : null,
    medal: typeof rec.medal === 'string' ? rec.medal : null,
    seasons: rec.seasons && typeof rec.seasons === 'object' ? rec.seasons : {},
    seasonBest: rec.seasonBest && typeof rec.seasonBest === 'object' ? rec.seasonBest : {},
    far: Number(rec.far) || 0,
    crashStreak: Number(rec.crashStreak) || 0,
    farTime: rec.farTime != null ? Number(rec.farTime) : null,
    seasonMedal: rec.seasonMedal && typeof rec.seasonMedal === 'object' ? rec.seasonMedal : {},
    cells: rec.cells && typeof rec.cells === 'object' ? rec.cells : {},
    solo: rec.solo != null ? Number(rec.solo) || 0 : Number(rec.landings) || 0,
    bestChain: Number(rec.bestChain) || 0,
    longest: Number(rec.longest) || 0,
    bestStyle: Number(rec.bestStyle) || 0
  };
}

function saveRecord(lineId, rec) {
  store.set(REC + lineId, JSON.stringify(rec));
}

export function lineSummary(line, season) {
  const rec = getRecord(line.id);
  const objs = lineObjectives(line, season);
  const sc = seasonChallenge(line, season);
  return {
    best: rec.best,
    medal: line.medalRule === 'outcome' ? rec.medal : medalFor(line, rec.best),
    far: rec.far,
    bestTime: rec.bestTime,
    objectivesDone: objs.filter((o) => rec.objectives[o.id]).length,
    objectivesTotal: objs.length,
    seasonal: line.kind === 'tutorial' ? null : { id: sc.id, season: sc.season, text: sc.text, done: !!rec.objectives[sc.id] },
    seasonBest: season ? Number(rec.seasonBest[season]) || 0 : 0,
    seasonMedal: season ? rec.seasonMedal[season] || null : null,
    seasonMedals: Object.assign({ summer: null, autumn: null, winter: null, spring: null }, rec.seasonMedal),
    homeSeason: line.homeSeason || 'summer',
    runs: rec.runs,
    kind: line.kind || 'line',
    difficulty: line.difficulty || 0,
    blurb: line.blurb || '',
    par: line.par || null,
    gates: line.gates.length,
    medals: line.medals ? Object.assign({}, line.medals) : null,
    recommended: line.kind === 'tutorial' && !rec.landings
  };
}

export function achievementState() {
  const got = readJson(ACH_KEY);
  return ACHIEVEMENTS.map((a) => ({ id: a.id, title: a.title, description: a.description, unlocked: !!got[a.id], at: got[a.id] || null }));
}

const ACT_KEYS = {
  jump: { key: ['Space'], pad: ['A'], touch: ['JUMP'] },
  dive: { key: ['W'], inv: ['S'], pad: ['Stick ↑'], padInv: ['Stick ↓'], touch: ['Stick ↑'], touchInv: ['Stick ↓'] },
  flare: { key: ['S'], inv: ['W'], pad: ['Stick ↓'], padInv: ['Stick ↑'], touch: ['Stick ↓'], touchInv: ['Stick ↑'] },
  turn: { key: ['A', 'D'], pad: ['Stick ←', 'Stick →'], touch: ['Stick ←', 'Stick →'] },
  fold: { key: ['Shift'], pad: ['LT'], touch: ['TUCK'] },
  open: { key: ['Space'], pad: ['A'], touch: ['WINGS'] },
  canopy: { key: ['E'], pad: ['X'], touch: ['CANOPY'] },
  roll: { key: ['Shift + A', 'Shift + D'], pad: ['LB', 'RB'], touch: ['Swipe ←', 'Swipe →'], join: ' or ' },
  steer: { key: ['A', 'D'], pad: ['Stick ←', 'Stick →'], touch: ['Stick ←', 'Stick →'] },
  brake: { key: ['S'], pad: ['Stick ↓'], touch: ['Stick ↓'] },
  exitpose: { key: ['Space', 'S'], inv: ['Space', 'W'], pad: ['A', 'Stick ↓'], padInv: ['A', 'Stick ↑'], touch: ['WINGS', 'Stick ↓'], touchInv: ['WINGS', 'Stick ↑'], join: ' + ' }
};
const STEP_AT = (id) => TUTORIAL.findIndex((st) => st.id === id);

export function actionKeys(act, opts = {}) {
  const k = ACT_KEYS[act];
  if (!k) return [];
  if (opts.touch && k.touch) {
    const t = (opts.invert && k.touchInv) || k.touch;
    return opts.tilt ? t.map((x) => x.replace('Stick', 'Tilt')) : t;
  }
  if (opts.gamepad) return (opts.invert && k.padInv) || k.pad;
  return (opts.invert && k.inv) || k.key;
}

export const TUTORIAL = [
  { id: 'jump', act: 'jump', text: 'jump' },
  { id: 'exit', act: 'exitpose', text: 'catch the air', max: 8 },
  { id: 'ring1', act: null, text: 'Fly through the ring', gate: 0 },
  { id: 'roll', act: 'roll', text: 'barrel roll', max: 6 },
  { id: 'turn', act: 'turn', text: 'steer to the next ring', gate: -1 },
  { id: 'glide', act: null, text: 'Glide on to the target' },
  { id: 'canopy', act: 'canopy', text: 'open canopy' },
  { id: 'steer', act: 'steer', text: 'steer to the target' },
  { id: 'flare2', act: 'brake', text: 'flare' },
  { id: 'done', act: null, text: 'First flight done. Now fly free, or try the Mürren Wall' }
];
const FLOAT_TIP = { id: 'float', act: 'open', text: 'glide farther' };

const BUILT = { building: 'building', roof: 'roof', bridge: 'bridge', pylon: 'pylon', cable: 'cable' };
const HINT_KEY = 'wl.hints';
export const HINTS = { every: 0.5, spacing: 6, trickAfter: 6, goalFlights: 6, doorFirst: 8, door: 15 };
const TREE_WARN = { look: [0.6, 1.2, 1.8], over: 2, side: 1.5, cool: 2.5 };
const ASSIST = { canopyLow: 46, look: [0.5, 1, 1.5, 2], clear: 6, lookGuided: [0.5, 1, 1.5, 2, 2.6, 3.2], clearGuided: 10, cueWait: 1.5, idle: 0.6, canopyAgl: 60, canopyLead: 3.0, steerGain: 1.1, steerMax: 0.35, canopySteer: 0.5 };

const GUIDE_VERT = `
attribute float aSide;
attribute float aSeg;
attribute vec3 aDir;
uniform float uDone;
varying float vFade;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec3 toCam = cameraPosition - wp.xyz;
  float d = length(toCam);
  vec3 across = normalize(cross(aDir, toCam / max(d, 0.001)));
  wp.xyz += across * aSide * 0.2;
  vFade = smoothstep(50.0, 80.0, d) * (1.0 - smoothstep(600.0, 700.0, d)) * step(uDone - 0.5, aSeg);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const GUIDE_FRAG = `
uniform float uOpacity;
varying float vFade;
void main() {
  if (vFade <= 0.001) discard;
  gl_FragColor = vec4(1.0, 1.0, 1.0, uOpacity * vFade);
}`;

function pathLength(line) {
  let d = 0, px = line.exit.x, pz = line.exit.z;
  for (const g of line.gates) { d += Math.hypot(g.x - px, g.z - pz); px = g.x; pz = g.z; }
  return d;
}

const TARGET_VERT = `
varying vec2 vW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = position.xz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const TARGET_FRAG = `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uBreak;
varying vec2 vW;
float th(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float tn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(th(i), th(i + vec2(1.0, 0.0)), f.x), mix(th(i + vec2(0.0, 1.0)), th(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  float k = tn(vW * 2.3) * 0.65 + tn(vW * 7.1) * 0.35;
  float a = uOpacity * mix(1.0, smoothstep(0.26, 0.52, k), uBreak);
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function targetMat(color, brk) {
  return new THREE.ShaderMaterial({ vertexShader: TARGET_VERT, fragmentShader: TARGET_FRAG, uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0.75 }, uBreak: { value: brk } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
}

function nearFade(m, replay) {
  if (replay) {
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vCamD;\nvarying float vPx;').replace('#include <project_vertex>', '#include <project_vertex>\nvCamD = -mvPosition.z;\nvPx = projectionMatrix[1][1] / max(-mvPosition.z, 0.1);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCamD;\nvarying float vPx;').replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a *= smoothstep(30.0, 90.0, vCamD) * (1.0 - smoothstep(0.065, 0.15, vPx));');
    };
    m.customProgramCacheKey = () => 'gate-near-fade-replay';
    return;
  }
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vCamD;\nvarying float vPx;').replace('#include <project_vertex>', '#include <project_vertex>\nvCamD = -mvPosition.z;\nvPx = projectionMatrix[1][1] / max(-mvPosition.z, 0.1);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCamD;\nvarying float vPx;').replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a *= smoothstep(4.0, 14.0, vCamD) * (1.0 - smoothstep(0.065, 0.15, vPx));');
  };
  m.customProgramCacheKey = () => 'gate-near-fade';
}

export class LineRun {
  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.targetKeep = new THREE.Mesh(new THREE.PlaneGeometry(0.01, 0.01), targetMat(0xeeeeea, 0.85));
    this.targetKeep.visible = false;
    this.group.add(this.targetKeep);
    this.line = null;
    this.gateMeshes = [];
    this.next = 0;
    this.passed = [];
    this.prox = 0;
    this.prev = new THREE.Vector3();
    this.hasPrev = false;
    this.tmp = new THREE.Vector3();
    this.tmp2 = new THREE.Vector3();
    this.events = [];
    this.listeners = [];
    this.tricks = null;
    this.lastGate = null;
    this.record = null;
    this.season = 'summer';
    this.practice = false;
    this.guidedPref = null;
    this.input = null;
    this.assistPref = null;
    this.treeQuery = null;
    this.fallsFn = null;
    this.freeExit = null;
    this.ff = null;
    this.tutorState = null;
    this.assistState = { pull: 0, steer: 0, idleRoll: 0, idlePitch: 0, ovP: false, ovR: false, canopy: false, warned: 0 };
    this.mats = {
      next: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.32, 0.04), transparent: true, opacity: 1, toneMapped: false, depthWrite: false }),
      later: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }),
      done: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.9, 0.45), transparent: true, opacity: 0.3, toneMapped: false, depthWrite: false }),
      perfect: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.78, 0.25), transparent: true, opacity: 0.42, toneMapped: false, depthWrite: false }),
      missed: new THREE.MeshBasicMaterial({ color: 0xff3344, transparent: true, opacity: 0.25, depthWrite: false }),
      zone: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.62, 0.3), transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }),
      replay: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.26, depthWrite: false })
    };
    for (const [k, m] of Object.entries(this.mats)) nearFade(m, k === 'replay');
    this.replayOn = false;
    this.guide = null;
    this.guidePref = null;
    this.tdMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.tdMesh = null;
    this.touchdown = null;
    this.tdP = { x: 0, z: 0, ok: false };
    this.guideMat = new THREE.ShaderMaterial({ vertexShader: GUIDE_VERT, fragmentShader: GUIDE_FRAG, uniforms: { uDone: { value: 0 }, uOpacity: { value: 0.45 } }, transparent: true, depthWrite: false, toneMapped: false });
    this.targetMats = null;
    this.zone = null;
    this.target = null;
    this.objectives = [];
    this.resetScore();
  }

  bindInput(input) { this.input = input || null; }
  setSeason(name) {
    const s = SEASON_CHALLENGES[name] ? name : 'summer';
    if (s === this.season) return;
    this.season = s;
    if (this.targetMats) this.targetMats.ring.uniforms.uColor.value.set(s === 'winter' ? 0x3a3f47 : 0xeeeeea);
    if (this.line && !this.started) { this.objectives = lineObjectives(this.line, s); }
  }
  setAssist(on) { this.assistPref = on == null ? null : !!on; }
  setPractice(on) { this.practice = !!on; this.paintGuide(); }
  setGuided(on) { this.guidedPref = on == null ? null : !!on; this.paintGuide(); }
  get guided() { return !!this.line && !this.line.free && !this.line.tutorial && (this.practice || this.guidedPref === true); }
  get freeGuided() { return !!this.line && !!this.line.drop && this.guidedPref === true; }
  setTrees(fn) { this.treeQuery = typeof fn === 'function' ? fn : null; }
  setSurface(fn) { this.surfaceFn = typeof fn === 'function' ? fn : null; }
  setGuide(on) { this.guidePref = on == null ? null : !!on; this.paintGuide(); }
  get guideOn() { return !!this.line && !this.line.free && (this.practice || (this.guidePref != null ? this.guidePref : !!this.line.guide || this.guided)); }

  buildGuide(line) {
    const T = this.terrain;
    const pts = [new THREE.Vector3(line.exit.x, T.getHeight(line.exit.x, line.exit.z) + 1, line.exit.z)];
    for (const g of line.gates) pts.push(new THREE.Vector3(g.x, g.y, g.z));
    const last = line.gates[line.gates.length - 1];
    if (last && line.landing) {
      const dx = line.landing.x - last.x, dz = line.landing.z - last.z, d = Math.hypot(dx, dz);
      const k = Math.min(0.45, 90 / Math.max(1, d));
      pts.push(new THREE.Vector3(last.x + dx * k, last.y - (d * k) / 2.6, last.z + dz * k));
    }
    if (pts.length < 2) return null;
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const len = curve.getLength();
    const segLen = [];
    let acc = 0;
    for (let i = 1; i < pts.length; i++) { acc += pts[i].distanceTo(pts[i - 1]); segLen.push(acc); }
    const pos = [], side = [], seg = [], tan = [], idx = [];
    const a = new THREE.Vector3(), b = new THREE.Vector3(), t = new THREE.Vector3();
    let n = 0;
    for (let sd = 30; sd + 6 < len; sd += 25) {
      curve.getPointAt(sd / len, a);
      curve.getPointAt((sd + 6) / len, b);
      t.copy(b).sub(a).normalize();
      const along = (sd / len) * acc;
      let si = 0;
      while (si < segLen.length - 1 && along > segLen[si]) si++;
      for (const [p, sgn] of [[a, -1], [a, 1], [b, -1], [b, 1]]) { pos.push(p.x, p.y, p.z); side.push(sgn); seg.push(si); tan.push(t.x, t.y, t.z); }
      idx.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
      n += 4;
    }
    if (!n) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
    geo.setAttribute('aSeg', new THREE.Float32BufferAttribute(seg, 1));
    geo.setAttribute('aDir', new THREE.Float32BufferAttribute(tan, 3));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, this.guideMat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    mesh.name = 'gameplay-guide';
    return mesh;
  }

  paintGuide() {
    if (!this.guide) return;
    this.guide.visible = this.guideOn && !this.replayOn;
    this.guideMat.uniforms.uDone.value = this.next;
  }
  setFalls(fn) { this.fallsFn = typeof fn === 'function' ? fn : null; }
  get flowOn() { return !!(this.ff && this.line && this.line.free && this.ff.flowOn); }
  canopyPace(flyer, input, realDt) {
    const P = this.paceState || (this.paceState = { k: 1, idle: 0 });
    const dt = Number.isFinite(realDt) && realDt > 0 ? Math.min(0.1, realDt) : 1 / 60;
    let want = 1;
    if (this.line && this.line.free && flyer && flyer.mode === 'canopy' && (flyer.canopy == null || flyer.canopy >= 0.95) && flyer.agl > S.paceAgl && !this.finished) {
      const raw = input ? this.rawInput(input) : null;
      const sp = this.ff ? this.ff.landing : null;
      const near = !!sp && Math.hypot(sp.x - flyer.pos.x, sp.z - flyer.pos.z) < S.paceNear;
      const finale = flyer.agl < S.paceFinal;
      const busy = finale || (raw && (Math.abs(raw.pitch) > 0.05 || (Math.abs(raw.roll) > 0.05 && !sp)));
      P.idle = busy ? 0 : P.idle + dt;
      if (P.idle >= S.paceIdle) want = near ? S.paceNearFF : S.paceMaxFF;
    } else P.idle = 0;
    P.k += (want - P.k) * Math.min(1, dt / S.paceRamp * 2.2);
    if (Math.abs(P.k - want) < 0.01) P.k = want;
    this.fastForward = P.k > 1.05;
    return P.k;
  }
  get freeflight() { return this.line && this.line.free ? this.ff : null; }
  ensureFree() {
    if (!this.ff) {
      this.ff = createFreeFlight({ scene: this.scene, terrain: this.terrain, emit: (e) => this.emit(Object.assign({}, e, { t: this.t })), feed: (kind, pts, charge) => this.feed(kind, pts, charge), score: () => this.points, combo: () => Object.assign({ value: this.comboValue, secs: this.combo.active && this.combo.started != null ? this.t - this.combo.started : 0 }, this.combo) });
      this.ff.setFalls(() => (this.fallsFn ? this.fallsFn() : null));
      this.ff.setChain(() => this.combo.active);
      this.ff.setTreeClearance(() => this.treeClr);
      this.ff.setVariety(() => (this.tricks && this.tricks.variety != null ? this.tricks.variety : 0));
      this.ff.setTrees((x, z, r) => (this.treeQuery ? this.treeQuery(x, z, r) : []));
      this.ff.setSurface((x, z) => (this.surfaceFn ? this.surfaceFn(x, z) : 'terrain'));
    }
    return this.ff;
  }
  get assistOn() { if (this.guided) return true; return this.assistPref != null ? this.assistPref && !!this.line && !this.line.free : !!(this.line && this.line.assist); }

  load(line) {
    this.clear();
    this.line = line;
    this.freeExit = null;
    this.dropExit = null;
    const T = this.terrain;
    const pts = [new THREE.Vector3(line.exit.x, T.getHeight(line.exit.x, line.exit.z), line.exit.z)];
    for (const g of line.gates) pts.push(new THREE.Vector3(g.x, g.y, g.z));
    pts.push(new THREE.Vector3(line.landing.x, T.getHeight(line.landing.x, line.landing.z), line.landing.z));
    line.gates.forEach((g, i) => {
      const geo = new THREE.TorusGeometry(g.r, g.r >= 36 ? 1.2 : 0.9, 10, 64);
      const m = new THREE.Mesh(geo, this.mats.later);
      m.position.set(g.x, g.y, g.z);
      const dir = Array.isArray(g.face) ? new THREE.Vector3(g.face[0], g.face[1], g.face[2]).normalize() : pts[i + 2].clone().sub(pts[i]).normalize();
      g.normal = dir.clone();
      m.lookAt(m.position.clone().add(dir));
      this.group.add(m);
      this.gateMeshes.push(m);
    });
    this.zone = new THREE.Mesh(new THREE.TorusGeometry(1, 0.04, 6, 48), this.mats.zone);
    this.group.add(this.zone);
    this.buildTarget(line.landing);
    this.guide = this.buildGuide(line);
    if (this.guide) this.group.add(this.guide);
    const tdGeo = new THREE.RingGeometry(2.6, 3.0, 40, 1);
    tdGeo.rotateX(-Math.PI / 2);
    this.tdMesh = new THREE.Mesh(tdGeo, this.tdMat);
    this.tdMesh.visible = false;
    this.tdMesh.renderOrder = 2;
    this.tdMesh.name = 'gameplay-touchdown';
    this.group.add(this.tdMesh);
    this.touchdown = null;
    this.record = getRecord(line.id);
    this.reset();
  }

  loadDrop(pick) {
    const ex = pick && pick.drop ? pick : dropPick(this.terrain, pick ? pick.x : 0, pick ? pick.z : 0, pick ? pick.height : 'mid', pick ? pick.heading : undefined);
    this.clear();
    this.line = { id: 'free', name: ex.name, free: true, drop: true, rev: 1, ghostId: 'free-drop-' + Math.round(ex.x / 500) + '_' + Math.round(ex.z / 500) + '_' + Math.round(ex.agl / 300), gates: [], landing: null, medals: null, objectives: [] };
    this.freeExit = 'drop';
    this.dropExit = ex;
    ex.wait = getRecord(freeRecordId('drop')).runs ? HINTS.door : HINTS.doorFirst;
    this.record = getRecord(freeRecordId('drop'));
    this.ensureFree().load(ex);
    this.reset();
    return ex;
  }

  loadFree(name) {
    this.dropExit = null;
    this.clear();
    const fe = FREE_EXITS.find((e) => e.name === name || e.id === name);
    this.line = { id: 'free', name: name || 'Free flight', free: true, rev: 1, ghostId: fe ? freeRecordId(fe.id) : 'free', gates: [], landing: null, medals: null, objectives: [] };
    this.freeExit = fe ? fe.id : null;
    this.record = fe ? getRecord(freeRecordId(fe.id)) : null;
    this.ensureFree().load(fe || null);
    this.reset();
  }

  buildTarget(landing) {
    const gy = this.terrain.getHeight(landing.x, landing.z) + 0.4;
    const target = new THREE.Group();
    const ringMat = targetMat(this.season === 'winter' ? 0x3a3f47 : 0xeeeeea, 0.85);
    const coreMat = targetMat(0xd2601e, 0.35);
    this.targetMats = { ring: ringMat, core: coreMat, coreBase: coreMat.uniforms.uColor.value.clone(), landedAt: 0, drapeAt: 0 };
    for (const [inner, outer, mat, seg] of [[landing.r - 0.35, landing.r, ringMat, 128], [landing.r * 0.55 - 0.35, landing.r * 0.55, ringMat, 96], [0, 4, coreMat, 40]]) {
      const geo = new THREE.RingGeometry(Math.max(0, inner), outer, seg, 1);
      geo.rotateX(-Math.PI / 2);
      const ring = new THREE.Mesh(geo, mat);
      ring.renderOrder = 1;
      target.add(ring);
    }
    target.position.set(landing.x, gy, landing.z);
    this.drapeTarget(target);
    this.group.add(target);
    this.target = target;
    return target;
  }

  dropFreeTarget() {
    if (this.target) { this.target.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); this.group.remove(this.target); }
    this.target = null;
    this.targetMats = null;
    if (this.tdMesh) this.tdMesh.visible = false;
    this.touchdown = null;
    if (this.line && this.line.free) this.line.landing = null;
  }

  ensureTouchdownMesh() {
    if (this.tdMesh) return;
    const tdGeo = new THREE.RingGeometry(2.6, 3.0, 40, 1);
    tdGeo.rotateX(-Math.PI / 2);
    this.tdMesh = new THREE.Mesh(tdGeo, this.tdMat);
    this.tdMesh.visible = false;
    this.tdMesh.renderOrder = 2;
    this.tdMesh.name = 'gameplay-touchdown';
    this.group.add(this.tdMesh);
  }

  clear() {
    if (this.ff) this.ff.unload();
    for (const m of this.gateMeshes) m.geometry.dispose();
    if (this.zone) this.zone.geometry.dispose();
    if (this.guide) { this.guide.geometry.dispose(); this.guide = null; }
    if (this.tdMesh) { this.tdMesh.geometry.dispose(); this.tdMesh = null; }
    this.touchdown = null;
    if (this.target) {
      this.target.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    }
    this.group.clear();
    if (this.targetKeep) this.group.add(this.targetKeep);
    this.gateMeshes = [];
    this.zone = null;
    this.target = null;
    this.targetMats = null;
    this.line = null;
  }

  setReplay(on) {
    on = !!on;
    if (on === this.replayOn) return;
    this.replayOn = on;
    if (this.tdMesh && on) this.tdMesh.visible = false;
    if (this.ff) this.ff.setReplay(on);
    this.paint();
  }

  drapeTarget(target) {
    const T = this.terrain;
    if (!target || !T || !T.getHeight) return;
    target.updateMatrixWorld(true);
    const base = target.position.y;
    for (const m of target.children) {
      const pos = m.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) + target.position.x, z = pos.getZ(i) + target.position.z;
        pos.setY(i, T.getHeight(x, z) + 0.12 - base);
      }
      pos.needsUpdate = true;
      m.geometry.computeBoundingSphere();
    }
  }

  updateView(cam) {
    if (!this.target || !this.targetMats || !cam) return;
    const tm = this.targetMats;
    const p = this.target.position;
    const h = cam.y - p.y, d = Math.hypot(cam.x - p.x, cam.z - p.z);
    const now = performance.now();
    if (d < 700 && now - tm.drapeAt > 1500) { tm.drapeAt = now; this.drapeTarget(this.target); }
    const k = Math.min(1, Math.max(0, (Math.max(h, d * 0.25) - 4) / 12));
    const e = k * k * (3 - 2 * k);
    if (this.finished && !this.crashed && this.landing && !tm.landedAt) tm.landedAt = now;
    if (!this.finished) tm.landedAt = 0;
    const lf = tm.landedAt ? Math.min(1, (now - tm.landedAt) / 600) : 0;
    const low = Math.min(1, Math.max(0, (h - 2.5) / 2));
    const lowE = low * low * (3 - 2 * low);
    const ringBase = (0.15 + 0.6 * e) * lowE;
    tm.ring.uniforms.uOpacity.value = ringBase * (1 - lf);
    const coreBase = 0.14 + 0.76 * e;
    tm.core.uniforms.uOpacity.value = Math.max(lf > 0 || lowE < 1 ? 0.25 : 0, coreBase * (1 - lf) * lowE);
    tm.core.uniforms.uColor.value.copy(tm.coreBase).multiplyScalar(0.45 + 0.55 * e);
  }

  attachTricks(tricks) {
    if (this.tricks === tricks) return;
    if (this.tricks) this.tricks.onScore = null;
    this.tricks = tricks || null;
    if (tricks) tricks.onScore = (ev, flyer) => this.addTrick(ev, flyer);
  }

  resetScore() {
    this.t = 0;
    this.prox = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.perfectCount = 0;
    this.splits = [];
    this.gateDetail = [];
    this.pts = { gates: 0, gateSpeed: 0, pace: 0, prox: 0, near: 0, tricks: 0, combo: 0, land: 0, objectives: 0, miss: 0, poi: 0, chal: 0, route: 0, gap: 0, speed: 0, flow: 0 };
    this.missCount = 0;
    this.pending = { prox: 0, near: 0, tricks: 0, poi: 0, chal: 0, route: 0, gap: 0, flow: 0 };
    this.combo = { active: false, mult: 1, charge: 0, next: S.levels[2], prev: 0, grace: 1, pending: 0, best: 0, bestMult: 1, close: 0, inRange: false, started: null, len: 0 };
    this.namedCombos = [];
    this.longestChain = 0;
    this.dist = 0;
    this.planeT = 0;
    this.planeMax = 0;
    this.planeLow = 0;
    this.near = { active: false, min: Infinity, last: -10, count: 0 };
    this.lowRun = 0;
    this.objT = {};
    this.treeAt = -1;
    this.treeClr = Infinity;
    this.closeTime = 0;
    this.topSpeed = 0;
    this.speedMarks = 0;
    this.lastSink = null;
    this.lastHs = null;
    this.landing = null;
    this.finished = false;
    this.crashed = false;
    this.started = false;
    this.paceTime = null;
    this.objDone = {};
    this.minNear = Infinity;
    this.maxBank = 0;
    this.wallRun = 0;
    this.bestWall = 0;
    this.anyRoll = false;
    this.rolls = 0;
    this.rollInCombo = false;
    this.canopyAt = null;
    this.canopyAgl = null;
    this.canopyPos = null;
    this.canopyNext = 0;
    this.events.length = 0;
  }

  reset() {
    this.treeWarn = null;
    this.treeWarnAt = null;
    this.treeWarnCount = 0;
    this.next = 0;
    this.passed = this.line ? this.line.gates.map(() => null) : [];
    this.hasPrev = false;
    this.lastGate = null;
    this.resetScore();
    if (this.tdMesh) this.tdMesh.visible = false;
    this.touchdown = null;
    if (this.tdP) this.tdP.ok = false;
    this.objectives = this.line ? lineObjectives(this.line, this.season) : [];
    if (this.tricks) this.tricks.reset();
    if (this.line && this.line.free) this.dropFreeTarget();
    this.paceState = null;
    this.fastForward = false;
    if (this.ff && this.line && this.line.free) { this.ff.reset(); this.ff.teach = !(this.record && this.record.runs >= 2); }
    const a = this.assistState;
    a.pull = 0; a.steer = 0; a.idleRoll = 0; a.idlePitch = 0; a.ovP = false; a.ovR = false; a.canopy = false; a.warned = 0; a.noted = false; a.flaring = false; a.lowTurn = false; a.cueT = 0; a.pilotFlared = false; a.helped = false; a.saidWhat = null; a.avoidNote = false; a.cueSince = 0; a.saveGate = null; a.flareNoteAt = null; a.glideTip = false; a.sNote = false; a.sT = 2.4; a.sDir = 0;
    this.tutorState = this.line && this.line.tutorial ? { i: -1, t: 0, hold: 0, over: false, warn: null, note: null, noteT: 0, results: {} } : null;
    if (this.tutorState) this.tutorGo(0);
    this.paint();
  }

  paint() {
    this.paintGuide();
    this.gateMeshes.forEach((m, i) => {
      const s = this.passed[i];
      const d = this.gateDetail[i];
      m.material = this.replayOn ? this.mats.replay : s === true ? (d && d.perfect ? this.mats.perfect : this.mats.done) : s === false ? this.mats.missed : i === this.next ? this.mats.next : this.mats.later;
    });
    if (this.zone) {
      const g = this.replayOn ? null : this.nextGate();
      if (g && g.normal) {
        this.zone.visible = true;
        this.zone.position.set(g.x, g.y, g.z);
        this.zone.scale.setScalar(Math.max(3, g.r * S.perfectFrac));
        this.zone.lookAt(this.tmp2.set(g.x, g.y, g.z).add(g.normal));
      } else this.zone.visible = false;
    }
  }

  emit(ev) {
    this.events.push(ev);
    if (this.events.length > 64) this.events.shift();
    for (const fn of this.listeners) { try { fn(ev); } catch (_) {} }
    if (this.ff && this.line && this.line.free) this.ff.onRunEvent(ev);
  }

  on(fn) {
    this.listeners.push(fn);
    return () => { const i = this.listeners.indexOf(fn); if (i >= 0) this.listeners.splice(i, 1); };
  }

  takeEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  get points() {
    const p = this.pts;
    return Math.max(0, Math.round(p.gates + p.gateSpeed + p.pace + p.prox + p.near + p.tricks + this.comboBonus() + p.land + p.objectives - p.miss + p.poi + p.chal + p.route + p.gap + p.speed + p.flow));
  }

  get deployCue() { return DEPLOY_CUE; }

  comboBonus() {
    const raw = this.pts.combo;
    const line = this.line;
    if (!line || line.free || !line.gates.length) return raw;
    let decided = 0, got = 0;
    for (const v of this.passed) { if (v !== null && v !== undefined) decided++; if (v === true) got++; }
    if (!decided) return raw;
    return Math.min(raw * (got / decided), S.comboPerGate * got);
  }

  penalize(i) {
    const pen = this.line && this.line.tutorial ? 0 : S.missPenalty;
    this.pts.miss += pen;
    this.missCount++;
    return pen;
  }

  get comboValue() {
    const c = this.combo;
    return c.active ? Math.round((c.pending + this.pending.flow) * c.mult) : 0;
  }

  pendingSum() {
    const q = this.pending;
    return q.prox + q.near + q.tricks + q.poi + q.chal + q.route + q.gap;
  }

  startCombo() {
    const c = this.combo;
    if (c.active) return;
    c.active = true;
    c.mult = 1;
    c.charge = 0;
    c.grace = 1;
    c.started = this.t;
  }

  levelUp() {
    const c = this.combo;
    while (c.mult < S.maxMult && c.charge >= S.levels[c.mult + 1]) {
      c.mult++;
      if (c.mult > c.bestMult) c.bestMult = c.mult;
      this.emit({ type: 'combo-level', mult: c.mult, t: this.t });
      this.checkObjectives('combo', c.mult);
    }
    c.prev = S.levels[c.mult] || 0;
    c.next = c.mult < S.maxMult ? S.levels[c.mult + 1] : null;
  }

  feed(kind, pts, charge) {
    if (!this.line || this.finished || !(pts > 0)) return;
    const c = this.combo;
    this.startCombo();
    const key = kind === 'poi' ? 'poi' : kind === 'challenge' ? 'chal' : kind === 'route' ? 'route' : kind === 'gap' ? 'gap' : kind === 'near' ? 'near' : kind === 'prox' ? 'prox' : 'tricks';
    this.pending[key] += pts;
    if (this.flowOn) this.pending.flow += pts;
    c.grace = 1;
    c.charge += charge || 0;
    this.levelUp();
    c.pending = this.pendingSum();
  }

  completeObjective(o) {
    if (this.objDone[o.id]) return;
    this.objDone[o.id] = true;
    this.pts.objectives += S.objectivePts;
    this.emit({ type: 'objective', id: o.id, text: o.text, pts: S.objectivePts, season: o.season || null, t: this.t });
  }

  checkObjectives(kind, value, extra) {
    const objs = this.objectives;
    if (!objs) return;
    for (const o of objs) {
      if (o.kind !== kind || this.objDone[o.id]) continue;
      let ok = false;
      if (kind === 'perfect') ok = value >= o.n;
      else if (kind === 'speed') ok = value >= o.kmh;
      else if (kind === 'combo') ok = value >= o.mult;
      else if (kind === 'bank') ok = value >= o.pts;
      else if (kind === 'tricks') ok = value >= o.n;
      else if (kind === 'near') ok = value >= o.n;
      else if (kind === 'gates') ok = !!value;
      else if (kind === 'land') ok = value != null && value <= o.d;
      else if (kind === 'soft') ok = value != null && value <= o.d && extra >= 0.7;
      else if (kind === 'comboTrick') ok = !o.name || value === o.name;
      if (ok) this.completeObjective(o);
    }
  }

  addTrick(ev) {
    if (!this.line || this.finished) return;
    const free = !!this.line.free;
    if (ev.skill) {
      this.pts.tricks += ev.pts;
      return;
    }
    const c = this.combo;
    const close = c.inRange || (Number.isFinite(ev.prox) && ev.prox < S.proxRange);
    const stale = !ev.fresh && !ev.combo && Number.isFinite(ev.repeat) && ev.repeat < 0.45;
    const grace0 = c.active ? c.grace : 1;
    this.feed('tricks', ev.pts, ev.combo ? S.chargeCombo : ev.fresh ? S.chargeFresh : stale ? 0 : S.chargeRepeat * (Number.isFinite(ev.repeat) ? ev.repeat : 1));
    if (stale) c.grace = grace0;
    ev.inCombo = true;
    ev.comboMult = c.mult;
    if (close) {
      if (ev.name === 'barrel-roll') this.rollInCombo = true;
      this.checkObjectives('comboTrick', ev.name);
    }
    if (ev.name === 'barrel-roll') this.rolls++;
    if (ev.combo && ev.comboId) this.namedCombos.push(ev.comboId);
    if (this.tricks) this.checkObjectives('tricks', this.tricks.distinct);
    if (free && this.ff) this.ff.onTrick(ev);
  }

  bank(reason) {
    const c = this.combo;
    if (!c.active) return;
    const q = this.pending;
    const base = this.pendingSum();
    const total = base * c.mult;
    const flow = q.flow * c.mult;
    this.pts.prox += q.prox;
    this.pts.near += q.near;
    this.pts.tricks += q.tricks;
    this.pts.poi += q.poi;
    this.pts.chal += q.chal;
    this.pts.route += q.route;
    this.pts.gap += q.gap;
    this.pts.combo += total - base;
    this.pts.flow += flow;
    if (total + flow > c.best) c.best = total + flow;
    if (total >= 1) this.emit({ type: 'bank', pts: Math.round(total + flow), base: Math.round(base), mult: c.mult, flow: Math.round(flow), secs: c.started != null ? +(this.t - c.started).toFixed(1) : null, reason, t: this.t });
    this.checkObjectives('bank', Math.round(total + flow));
    this.endCombo();
  }

  loseCombo() {
    const c = this.combo;
    if (!c.active) return;
    const lost = (this.pendingSum() + this.pending.flow) * c.mult;
    if (lost >= 5) this.emit({ type: 'combo-lost', pts: Math.round(lost), mult: c.mult, t: this.t });
    this.endCombo();
  }

  endCombo() {
    const c = this.combo;
    if (c.active && c.started != null && this.t - c.started > this.longestChain) this.longestChain = this.t - c.started;
    c.started = null;
    if (this.tricks && this.tricks.chainEnd) this.tricks.chainEnd();
    c.active = false;
    c.mult = 1;
    c.charge = 0;
    c.prev = 0;
    c.next = S.levels[2];
    c.grace = 1;
    c.pending = 0;
    c.inRange = false;
    c.close = 0;
    this.pending.prox = this.pending.near = this.pending.tricks = this.pending.poi = this.pending.chal = this.pending.route = this.pending.gap = this.pending.flow = 0;
  }

  timedObjectives(flyer, dt, p, v) {
    const objs = this.objectives;
    for (const o of objs) {
      if (this.objDone[o.id]) continue;
      let on = false;
      if (o.kind === 'low') on = p < o.h && v > S.proxMinSpeed;
      else if (o.kind === 'band') on = p < o.h && v > S.proxMinSpeed && flyer.pos.y >= o.lo && flyer.pos.y <= o.hi;
      else if (o.kind === 'trees') on = this.treeClr < o.h && v > S.proxMinSpeed;
      else if (o.kind === 'falls') {
        let list = null;
        try { list = this.fallsFn ? this.fallsFn() : null; } catch (_) { list = null; }
        if (!Array.isArray(list) || !list.length) list = FALLS;
        if (Array.isArray(list)) for (const f of list) {
          if (!f) continue;
          const fx = f.x != null ? f.x : f.base ? f.base.x : NaN, fz = f.z != null ? f.z : f.base ? f.base.z : NaN;
          if (Math.hypot(flyer.pos.x - fx, flyer.pos.z - fz) <= o.d && flyer.agl < 450) { on = true; break; }
        }
        if (on) { this.completeObjective(o); continue; }
        continue;
      } else continue;
      if (on) {
        this.objT[o.id] = (this.objT[o.id] || 0) + dt;
        if (this.objT[o.id] >= o.s) this.completeObjective(o);
      } else this.objT[o.id] = 0;
    }
    this.lowRun = 0;
    for (const o of objs) if ((o.kind === 'low' || o.kind === 'band' || o.kind === 'trees') && !this.objDone[o.id]) { this.lowRun = this.objT[o.id] || 0; break; }
  }

  sampleTrees(flyer) {
    if (!this.treeQuery || this.t - this.treeAt < 0.1) return;
    this.treeAt = this.t;
    let best = Infinity;
    try {
      const list = this.treeQuery(flyer.pos.x, flyer.pos.z, 30);
      if (Array.isArray(list)) for (const tr of list) {
        if (!tr) continue;
        const d = Math.hypot(tr.x - flyer.pos.x, tr.z - flyer.pos.z);
        if (d > (tr.radius || 3) + 10) continue;
        const clr = flyer.pos.y - ((tr.y || 0) + (tr.height || 0));
        if (clr > 0 && clr < best) best = clr;
      }
    } catch (_) { best = Infinity; }
    this.treeClr = best;
    let warn = null;
    if (flyer.mode === 'wingsuit' && flyer.agl < 60 && !(flyer.drop && flyer.drop.door)) {
      try {
        for (const t of TREE_WARN.look) {
          const px = flyer.pos.x + flyer.vel.x * t, py = flyer.pos.y + flyer.vel.y * t, pz = flyer.pos.z + flyer.vel.z * t;
          const list = this.treeQuery(px, pz, 12);
          if (Array.isArray(list)) for (const tr of list) {
            if (!tr) continue;
            const top = (tr.y || 0) + (tr.height || 0);
            if (py < top + TREE_WARN.over && py > (tr.y || 0) && Math.hypot(tr.x - px, tr.z - pz) < (tr.radius || 3) + TREE_WARN.side) { warn = { eta: t, clr: Math.round(py - top) }; break; }
          }
          if (warn) break;
        }
      } catch (_) { warn = null; }
    }
    this.treeWarn = warn;
    if (warn && this.t - (this.treeWarnAt == null ? -99 : this.treeWarnAt) > TREE_WARN.cool) {
      this.treeWarnAt = this.t;
      this.treeWarnCount = (this.treeWarnCount || 0) + 1;
      this.emit({ type: 'tree-warn', eta: warn.eta, clr: warn.clr, t: this.t });
    }
  }

  updateCombo(flyer, dt, v) {
    const c = this.combo;
    const p = Number.isFinite(flyer.proximity) ? flyer.proximity : Infinity;
    const inRange = p < S.proxRange && v > S.proxMinSpeed;
    c.inRange = inRange;
    c.close = inRange ? 1 - p / S.proxRange : 0;
    if (inRange) {
      this.startCombo();
      c.grace = 1;
      c.charge += dt * (0.35 + c.close);
      this.levelUp();
      if (p < 30) { this.wallRun += dt; if (this.wallRun > this.bestWall) this.bestWall = this.wallRun; } else this.wallRun = 0;
      const gain = dt * (S.proxFloor + S.proxRate * Math.pow(c.close, 1.2)) * clamp((v - 20) / 25, 0, 1.6);
      this.pending.prox += gain;
      if (this.flowOn) this.pending.flow += gain;
      this.prox += gain;
      this.closeTime += dt;
    } else {
      this.wallRun = 0;
      if (c.active && this.tricks && this.tricks.holding) c.grace = Math.max(c.grace, 0.5);
      else if (c.active) {
        const hold = p < S.holdRange && v > S.proxMinSpeed * 0.8;
        c.grace -= dt / S.grace * (hold ? 0.5 : 1);
        if (c.grace <= 0) this.bank('away');
      }
    }
    c.pending = this.pendingSum();
    const n = this.near;
    if (p < S.nearRange && v > S.nearMinSpeed) {
      n.active = true;
      if (p < n.min) n.min = p;
    } else if (n.active && (p > S.nearRelease || v < S.nearMinSpeed * 0.7)) {
      if (this.t - n.last > 1.0) {
        const pts = Math.round((20 + 60 * clamp(1 - n.min / S.nearRange, 0, 1)) * clamp(v / 45, 0.7, 1.4));
        n.count++;
        n.last = this.t;
        if (n.min < this.minNear) this.minNear = n.min;
        this.feed('near', pts, S.chargeNear);
        this.emit({ type: 'near-miss', pts, dist: n.min, count: n.count, t: this.t });
        if (Array.isArray(flyer.events)) flyer.events.push({ type: 'nearmiss', dist: n.min, pts, t: flyer.time });
        this.checkObjectives('near', n.count);
      }
      n.active = false;
      n.min = Infinity;
    }
    this.sampleTrees(flyer);
    this.timedObjectives(flyer, dt, p, v);
  }

  crossGate(flyer, i, hit) {
    const g = this.line.gates[i];
    const c = this.tmp.set(g.x, g.y, g.z);
    const dist = hit.distanceTo(c);
    const e = dist / g.r;
    const ok = e <= 1;
    const kmh = flyer.vel.length() * 3.6;
    const rec = this.record;
    const split = rec && rec.splits && rec.splits[i] != null ? this.t - rec.splits[i] : null;
    this.splits[i] = this.t;
    const n = g.normal;
    const rl = n ? Math.hypot(n.x, n.z) || 1 : 1;
    const dx = n ? ((hit.x - g.x) * (-n.z / rl) + (hit.z - g.z) * (n.x / rl)) : null;
    const d = { index: i, ok, dist, e, perfect: false, pts: 0, speedPts: 0, streak: 0, split, kmh, dy: hit.y - g.y, dx };
    if (!ok && i === 0 && this.line.missHint) {
      const n0 = g.normal, rl0 = n0 ? Math.hypot(n0.x, n0.z) || 1 : 1;
      const side = n0 ? Math.abs((hit.x - g.x) * (-n0.z / rl0) + (hit.z - g.z) * (n0.x / rl0)) : 0;
      if (hit.y - g.y < -g.r && side < 2 * g.r) d.hint = this.line.missHint;
    }
    if (ok) {
      const perfect = e <= S.perfectFrac;
      this.streak = perfect ? this.streak + 1 : 0;
      if (perfect) this.perfectCount++;
      if (this.streak > this.bestStreak) this.bestStreak = this.streak;
      const bonus = perfect ? S.perfectBonus + (this.streak >= 2 ? Math.min(S.streakMax, S.streakStep * (this.streak - 1)) : 0) : 0;
      d.perfect = perfect;
      d.streak = this.streak;
      d.pts = Math.round(S.gateBase + S.gatePrecision * (1 - e) + bonus);
      d.speedPts = Math.round(S.gateSpeedMax * clamp((kmh - 140) / 90, 0, 1));
      this.pts.gates += d.pts;
      this.pts.gateSpeed += d.speedPts;
      if (this.combo.active) this.combo.grace = 1;
      this.checkObjectives('perfect', this.streak);
    } else {
      this.streak = 0;
      d.penalty = this.penalize(i);
    }
    this.passed[i] = ok;
    this.gateDetail[i] = d;
    const precision = ok ? Math.max(0, Math.min(1, 1 - e)) : 0;
    d.precision = precision;
    this.lastGate = { ok, at: performance.now(), perfect: d.perfect, precision, index: i, pts: d.pts + d.speedPts, streak: d.streak, split };
    if (Array.isArray(flyer.events)) flyer.events.push({ type: 'gate', index: i, ok, perfect: d.perfect, precision, t: flyer.time });
    this.emit(Object.assign({ type: 'gate', total: this.line.gates.length, t: this.t }, d));
  }

  finishGates() {
    if (this.paceTime != null || !this.line || this.line.free) return;
    const n = this.line.gates.length;
    const got = this.passed.filter((p) => p === true).length;
    this.paceTime = this.t;
    const par = this.line.par || pathLength(this.line) / 50;
    const k = clamp((par * 1.2 - this.t) / (par * 0.35), 0, 1) * (n ? got / n : 0);
    const pts = Math.round(S.paceMax * k);
    this.pts.pace = pts;
    if (pts > 0) this.emit({ type: 'pace', pts, time: this.t, par, t: this.t });
    this.checkObjectives('gates', got === n);
  }

  finish(flyer) {
    if (this.finished || !this.line) return;
    if (this.line.free && this.ff) this.ff.update(flyer, 0);
    this.finished = true;
    if (this.tdMesh) this.tdMesh.visible = false;
    this.touchdown = null;
    if (flyer.mode === 'crashed') {
      this.crashed = true;
      this.loseCombo();
      this.emit({ type: 'crash', out: !!(flyer.result && flyer.result.out), t: this.t });
      this.tutorFinish(flyer);
      return;
    }
    this.bank('land');
    if (!this.line.free && this.line.gates.length) {
      const gates = this.line.gates;
      for (let j = 0; j < gates.length; j++) {
        if (this.passed[j] !== null && this.passed[j] !== undefined) continue;
        this.passed[j] = false;
        this.gateDetail[j] = { index: j, ok: false, dist: Infinity, e: Infinity, perfect: false, pts: 0, speedPts: 0, streak: 0, split: null, kmh: 0 };
        const pen = this.penalize(j);
        this.emit({ type: 'gate', index: j, ok: false, skipped: true, total: gates.length, pts: 0, speedPts: 0, penalty: pen, t: this.t });
      }
      this.next = gates.length;
      this.paint();
    }
    const res0 = flyer.result || {};
    if (this.line.free || !this.line.landing) {
      const water = res0.surface === 'water', tree = res0.quality === 'tree';
      const soft = water || tree ? 0 : this.softOf(res0);
      const softPts = Math.round(S.softMax * soft);
      const spot = this.line.free && this.ff ? this.ff.landing : null;
      const sd = spot ? Math.hypot(flyer.pos.x - spot.x, flyer.pos.z - spot.z) : null;
      const onSpot = sd != null && sd <= spot.r && !water && !tree;
      const bull = onSpot && sd <= S.freeSpotBull ? S.bullseyePts : 0;
      const swoop = !water && !tree ? this.swoopBonus(res0, soft) : 0;
      const gate = this.line.free && this.ff && this.ff.gatePassed && !water && !tree && res0.quality !== 'hard' ? S.freeGate : 0;
      const suit = res0.suit && !water && !tree ? this.suitBonus(res0) : 0;
      const pts = this.line.free && !water && !tree ? S.freeLand + softPts + (onSpot ? S.freeSpot : 0) + bull + swoop + gate + suit : 0;
      this.landing = { dist: sd, acc: 0, bull, soft, softPts, pts, tree, water, onSpot, swoop, gate, suit, swoopM: swoop ? Math.round(this.planeT) : 0, quality: res0.quality || null };
      this.pts.land = pts;
      if (this.line.free) this.emit({ type: 'land', dist: null, pts, bullseye: false, soft, tree, water, t: this.t });
      this.tutorFinish(flyer);
      return;
    }
    const L = this.line.landing;
    const r = L.r;
    const dist = Math.hypot(flyer.pos.x - L.x, flyer.pos.z - L.z);
    let acc = 0;
    if (dist <= r) acc = S.landInner + S.landCentre * (1 - dist / r);
    else if (dist <= 3 * r) acc = S.landInner * (1 - (dist - r) / (2 * r));
    const bull = dist <= S.bullseye ? S.bullseyePts : 0;
    const res = flyer.result || {};
    if (res.quality === 'tree' || res.surface === 'water') {
      const water = res.surface === 'water';
      this.landing = { dist, acc: 0, bull: 0, soft: 0, softPts: 0, pts: 0, tree: !water, water };
      this.emit({ type: 'land', dist, pts: 0, bullseye: false, soft: 0, tree: !water, water, t: this.t });
      this.tutorFinish(flyer);
      return;
    }
    const sink = typeof res.impact === 'number' ? res.impact : typeof res.sink === 'number' ? res.sink : this.lastSink;
    const soft = this.softOf(res);
    const softPts = Math.round(S.softMax * soft);
    const swoop = this.swoopBonus(res, soft);
    const suit = res.suit ? this.suitBonus(res) : 0;
    const pts = Math.round(acc) + bull + softPts + swoop + suit;
    this.landing = { dist, acc: Math.round(acc), bull, soft, softPts, pts, sink, swoop, suit, swoopM: swoop ? Math.round(this.planeT) : 0, quality: res.quality || null };
    this.pts.land = pts;
    this.emit({ type: 'land', dist, pts, bullseye: bull > 0, soft, t: this.t });
    this.checkObjectives('land', dist);
    this.checkObjectives('soft', dist, soft);
    this.tutorFinish(flyer);
  }

  swoopBonus(res, soft) {
    if (!res || res.quality === 'hard' || res.quality === 'tree') return 0;
    const sw = res.swoop && typeof res.swoop === 'object' ? res.swoop : null;
    const plane = sw && Number.isFinite(sw.plane) ? sw.plane : this.planeT;
    const peak = sw && Number.isFinite(sw.peak) ? sw.peak : this.planeMax;
    if (!(plane >= S.swoopMin) || !(peak >= S.swoopSpeed)) return 0;
    this.planeT = plane;
    this.planeMax = peak;
    const pts = Math.round((S.swoopBase + S.swoopPerM * Math.min(60, plane)) * (res.quality === 'soft' || soft >= 0.7 ? 1 : 0.6) / 5) * 5;
    this.emit({ type: 'swoop-landing', pts, metres: Math.round(plane), speed: Math.round(peak * 3.6), t: this.t });
    return pts;
  }

  suitBonus(res) {
    const i = res.quality === 'soft' ? 0 : res.quality === 'ok' ? 1 : 2;
    const pts = S.suitLand[i];
    this.emit({ type: 'suit-landing', pts, quality: res.quality, speed: Math.round((res.speed || 0) * 3.6), t: this.t });
    return pts;
  }

  softOf(res) {
    const sink = typeof res.impact === 'number' ? res.impact : typeof res.sink === 'number' ? res.sink : this.lastSink;
    let soft = sink != null ? clamp((3.2 - sink) / 2.0, 0, 1) : (res.soft ? 1 : 0.4);
    if (typeof res.flare === 'number') soft = clamp(soft * 0.75 + res.flare * 0.25, 0, 1);
    const hs = typeof res.hs === 'number' ? res.hs : this.lastHs;
    if (hs != null && hs > 8) soft *= 0.85;
    return soft;
  }

  update(flyer, dt, input) {
    if (!this.line) return;
    if (input && !this.input) this.input = input;
    const inp = input || this.input;
    if (this.target && this.line.landing) this.target.position.y = this.terrain.getHeight(this.line.landing.x, this.line.landing.z) + 0.4;
    if (this.line.free && this.ff && this.ff.landing) {
      const sp = this.ff.landing;
      const cur = this.line.landing;
      if (!cur || Math.hypot(cur.x - sp.x, cur.z - sp.z) > 5) {
        if (cur && this.target && cur.r === sp.r) {
          cur.x = sp.x; cur.z = sp.z;
          this.target.position.set(sp.x, this.terrain.getHeight(sp.x, sp.z) + 0.4, sp.z);
          this.drapeTarget(this.target);
        } else {
          if (cur) this.dropFreeTarget();
          this.line.landing = { x: sp.x, z: sp.z, r: sp.r };
          this.buildTarget(this.line.landing);
          this.ensureTouchdownMesh();
        }
      }
    }
    if (this.finished) return;
    const mode = flyer.mode;
    if (this.tutorState) this.tutorTick(flyer, dt, inp);
    if (mode === 'landed' || mode === 'crashed') {
      if (this.started) this.finish(flyer);
      return;
    }
    if (mode !== 'wingsuit' && mode !== 'canopy') return;
    if (flyer.drop && flyer.drop.door) { if (this.line.free && this.ff && this.ff.doorTick) this.ff.doorTick(flyer); this.prev.copy(flyer.pos); this.hasPrev = true; return; }
    this.started = true;
    this.t += dt;
    if (inp && !this.anyRoll && mode === 'wingsuit') { const r0 = this.rawInput(inp); if (Math.abs(r0.roll) > 0.3) this.anyRoll = true; }
    if (this.assistOn && inp) this.assist(flyer, inp, dt);
    else if (this.freeGuided && inp) this.freeAssist(flyer, inp, dt);
    const v = flyer.vel.length();
    if (mode === 'wingsuit') {
      if (v > this.topSpeed) this.topSpeed = v;
      const kmh = v * 3.6;
      if (this.speedMarks < 1 && kmh >= 200) { this.speedMarks = 1; this.emit({ type: 'speed', kmh: 200, t: this.t }); }
      else if (this.speedMarks < 2 && kmh >= 250) { this.speedMarks = 2; this.emit({ type: 'speed', kmh: 250, t: this.t }); }
      this.checkObjectives('speed', kmh);
      if (this.line.free && kmh > S.freeSpeedFrom) this.pts.speed += dt * (kmh - S.freeSpeedFrom) * S.freeSpeedRate;
      this.updateCombo(flyer, dt, v);
    } else {
      if (this.combo.active) this.bank('canopy');
      this.timedObjectives(flyer, dt, Infinity, 0);
      if (this.canopyAt == null) { this.canopyAt = this.t; this.canopyAgl = flyer.agl; this.canopyPos = { x: flyer.pos.x, z: flyer.pos.z }; this.canopyNext = this.next; }
      this.updateTouchdown(flyer, dt);
      const hsC = Math.hypot(flyer.vel.x, flyer.vel.z);
      const full = flyer.canopy == null || flyer.canopy >= 0.95;
      if (full && flyer.agl < 25) { if (hsC > this.planeMax) this.planeMax = hsC; } else if (flyer.agl > 30) this.planeMax = 0;
      if (full && flyer.agl < S.swoopAgl && hsC > 7) this.planeT += hsC * dt;
      else if (flyer.agl > S.swoopAgl + 3) this.planeT = 0;
      this.lastSink = -flyer.vel.y;
      this.lastHs = Math.hypot(flyer.vel.x, flyer.vel.z);
    }
    if (this.line.free && this.ff) this.ff.update(flyer, dt);
    if (this.line.free) this.freeHints(flyer, dt);
    if (!this.line.free && flyer.mode === 'wingsuit') {
      this.escT = (this.escT || 0) - dt;
      if (this.escT <= 0) { this.escT = 0.1; this.cueEscape = escapeCheck((x, z) => this.terrain.getHeight(x, z), flyer); }
    } else this.cueEscape = null;
    const gates = this.line.gates;
    if (this.hasPrev && this.next < gates.length) {
      for (let k = 0; k < 2 && this.next + k < gates.length; k++) {
        const i = this.next + k;
        const g = gates[i];
        const c = this.tmp.set(g.x, g.y, g.z);
        const a = this.tmp2.copy(this.prev).sub(c).dot(g.normal);
        const b = this.tmp2.copy(flyer.pos).sub(c).dot(g.normal);
        if (a < 0 && b >= 0) {
          const hit = this.tmp2.copy(this.prev).lerp(flyer.pos, a / (a - b)).clone();
          if (k === 1 && hit.distanceTo(c) > g.r * 2.5) continue;
          for (let j = this.next; j < i; j++) {
            this.passed[j] = false;
            this.splits[j] = this.t;
            this.gateDetail[j] = { index: j, ok: false, dist: Infinity, e: Infinity, perfect: false, pts: 0, speedPts: 0, streak: 0, split: null, kmh: v * 3.6 };
            this.streak = 0;
            const pen = this.penalize(j);
            this.emit({ type: 'gate', index: j, ok: false, skipped: true, total: gates.length, pts: 0, speedPts: 0, penalty: pen, t: this.t });
          }
          this.crossGate(flyer, i, hit);
          this.next = i + 1;
          this.paint();
          if (this.next >= gates.length) this.finishGates();
          break;
        }
      }
    }
    if (this.hasPrev) this.dist += Math.hypot(flyer.pos.x - this.prev.x, flyer.pos.z - this.prev.z);
    this.prev.copy(flyer.pos);
    this.hasPrev = true;
  }

  updateTouchdown(flyer, dt) {
    const m = this.tdMesh, L = this.line.landing;
    if (!m || !L) return;
    const ready = flyer.mode === 'canopy' && (flyer.canopy == null || flyer.canopy >= 0.95) && flyer.agl > 6 && !this.replayOn;
    if (!ready) { m.visible = false; this.touchdown = null; this.tdP.ok = false; return; }
    const TT = this.terrain;
    const H = (x, z) => TT.getHeight(x, z);
    const vx = flyer.vel.x, vz = flyer.vel.z, sink = Math.max(1, -flyer.vel.y);
    let px = flyer.pos.x, pz = flyer.pos.z, tti = flyer.agl / sink;
    for (let k = 0; k < 2; k++) {
      px = flyer.pos.x + vx * tti; pz = flyer.pos.z + vz * tti;
      tti = Math.max(0, flyer.pos.y - H(px, pz)) / sink;
    }
    px = flyer.pos.x + vx * tti; pz = flyer.pos.z + vz * tti;
    const P = this.tdP;
    if (!P.ok) { P.x = px; P.z = pz; P.ok = true; } else { const k = Math.min(1, dt / 0.3); P.x += (px - P.x) * k; P.z += (pz - P.z) * k; }
    m.position.set(P.x, H(P.x, P.z) + 0.15, P.z);
    m.visible = true;
    const dist = Math.hypot(P.x - L.x, P.z - L.z);
    const ax = L.x - flyer.pos.x, az = L.z - flyer.pos.z, al = Math.hypot(ax, az) || 1;
    const along = ((P.x - L.x) * ax + (P.z - L.z) * az) / al;
    const on = dist <= L.r;
    this.tdMat.color.set(on ? 0x5fe08a : 0xffffff);
    this.touchdown = { x: P.x, z: P.z, dist: Math.round(dist), along: Math.round(along), state: on ? 'on' : along < 0 ? 'short' : 'long' };
  }

  rawInput(inp) {
    if (inp && inp.raw && typeof inp.raw.pitch === 'number') return { pitch: inp.raw.pitch, roll: inp.raw.roll, wing: typeof inp.raw.wing === 'number' ? inp.raw.wing : inp.wing };
    const a = this.assistState;
    return { pitch: a.ovP ? 0 : (inp ? inp.pitch : 0), roll: a.ovR ? 0 : (inp ? inp.roll : 0), wing: inp ? inp.wing : 0.75, guess: true };
  }

  assistTarget(flyer) {
    const g = this.nextGate();
    if (g) {
      let ax = g.x, az = g.z;
      if (g.normal) {
        const nh = Math.hypot(g.normal.x, g.normal.z) || 1;
        const nx = g.normal.x / nh, nz = g.normal.z / nh;
        const along = (flyer.pos.x - g.x) * nx + (flyer.pos.z - g.z) * nz;
        if (along < 0) { const k = Math.max(along * 0.5, -160); ax = g.x + nx * k; az = g.z + nz * k; }
      }
      return { x: ax, z: az };
    }
    const L = this.line.landing;
    return L ? { x: L.x, z: L.z } : null;
  }

  clearanceAlong(flyer, heading, t, sink) {
    const v = Math.hypot(flyer.vel.x, flyer.vel.z);
    const px = flyer.pos.x - Math.sin(heading) * v * t, pz = flyer.pos.z - Math.cos(heading) * v * t;
    return flyer.pos.y - sink * t - this.terrain.getHeight(px, pz);
  }

  assist(flyer, inp, dt) {
    const a = this.assistState;
    const raw = this.rawInput(inp);
    const T = this.terrain;
    const tut = !!this.line.tutorial;
    a.ovP = false;
    a.ovR = false;
    if (Math.abs(raw.roll) > 0.05) a.idleRoll = 0; else a.idleRoll += dt;
    const pitchHeld = Math.abs(raw.pitch) > 0.05;
    const help = (what, light) => { if (!light) a.helped = true; if (what === 'pull' || what === 'avoid') a.saveGate = this.next; if (what && !a.saidWhat) a.saidWhat = {}; if (what && !a.saidWhat[what]) { a.saidWhat[what] = 1; this.emit({ type: 'assist', what, t: this.t }); } };
    const note = () => { if (!a.noted) { a.noted = true; this.tutorNote(tut ? 'Guide assist: First flight only' : this.practice ? 'Guide assist: practice run, no medal' : 'Guide on for your first run here: bronze at most', 3); } };
    if (flyer.mode === 'wingsuit') {
      let danger = 0, hitT = null;
      const calm = !tut && this.next - (a.saveGate == null ? 0 : a.saveGate) >= 3;
      const look = tut || calm ? ASSIST.look : ASSIST.lookGuided;
      const clear = tut || calm ? ASSIST.clear : ASSIST.clearGuided;
      if (flyer.time > 1.0) {
        for (const t of look) {
          const px = flyer.pos.x + flyer.vel.x * t, py = flyer.pos.y + flyer.vel.y * t, pz = flyer.pos.z + flyer.vel.z * t;
          const c = py - T.getHeight(px, pz);
          if (c < clear) { const dd = clamp((clear - c) / 20 + (look[look.length - 1] + 0.2 - t) * 0.25, 0.1, 1); if (dd > danger) { danger = dd; hitT = t; } }
        }
      }
      if (this.treeWarn) danger = Math.max(danger, this.treeWarn.eta < 1 ? 0.8 : 0.5);
      const pullBlocked = tut ? pitchHeld : raw.pitch > 0.05;
      if (danger > 0 && !pullBlocked) {
        const want = clamp(0.4 + danger * 0.6, 0, 1);
        if (inp.pitch < want) { inp.pitch = want; a.ovP = true; }
        if (inp.wing < 0.75) inp.wing = 0.75;
        a.pull += dt;
        if (a.pull > 0.2) help('pull', danger < 0.45 || hitT > 1.6);
        if (a.pull > 0.2 && this.t - a.warned > 4) { a.warned = this.t; note(); this.tutorNote('Pull up: hold {flare}', 2.2); }
      } else a.pull = 0;
      let avoiding = false;
      const bleeding = flyer.time > 4 && flyer.airspeed > 0 && flyer.airspeed < 31 && flyer.agl < 60 && (a.pull > 1.0 || raw.pitch > 0.3);
      if (!tut && ((danger > 0.15 && hitT != null) || bleeding)) {
        const sink = Math.max(0, -flyer.vel.y);
        const ht = hitT != null ? hitT : 2;
        hitT = ht;
        let bestH = flyer.heading, bestC = this.clearanceAlong(flyer, flyer.heading, ht, sink);
        for (const dh of bleeding ? [-0.5, 0.5, -1.0, 1.0, -1.5, 1.5, -2.2, 2.2, 3.1] : [-0.5, 0.5, -1.0, 1.0, -1.5, 1.5]) {
          const c = this.clearanceAlong(flyer, flyer.heading + dh, hitT, sink);
          if (c > bestC + 4) { bestC = c; bestH = flyer.heading + dh; }
        }
        if (bestH !== flyer.heading) {
          const err = wrap(bestH - flyer.heading);
          inp.roll = clamp(-err * 1.4 - (flyer.bank || 0) * 0.4, -0.85, 0.85);
          a.ovR = true;
          avoiding = true;
          help('avoid', danger < 0.45 || hitT > 1.6);
        }
      }
      const gates = this.line.gates.length;
      const fade = this.next < gates ? 1 : 0;
      const Lg = this.line.landing;
      if (tut && Lg && this.next >= gates && danger === 0 && Math.abs(raw.wing - 0.75) < 0.05 && Math.abs(raw.pitch) < 0.05) {
        const ldg = Math.hypot(Lg.x - flyer.pos.x, Lg.z - flyer.pos.z);
        const above = flyer.pos.y - T.getHeight(Lg.x, Lg.z) - 60;
        const hvg = Math.hypot(flyer.vel.x, flyer.vel.z), sinkg = Math.max(0.5, -flyer.vel.y);
        if (above > 0 && ldg / above > hvg / sinkg * 1.05) {
          if (inp.wing < 1) inp.wing = 1;
          if (!a.glideTip) { a.glideTip = true; this.tutorNote('Hold {open} to glide farther: the target is a long way off', 3); }
        }
      }
      const tg = this.next < gates ? this.assistTarget(flyer) : null;
      if (!avoiding && tg && fade > 0 && a.idleRoll > ASSIST.idle && danger < 0.3) {
        const err = wrap(Math.atan2(-(tg.x - flyer.pos.x), -(tg.z - flyer.pos.z)) - flyer.heading);
        const lim = ASSIST.steerMax * fade;
        inp.roll = clamp(-err * ASSIST.steerGain - (flyer.bank || 0) * 0.5, -lim, lim);
        a.ovR = true;
        if (a.steer === 0) note();
        a.steer += dt;
      } else a.steer = 0;
      const sink = Math.max(0, -flyer.vel.y);
      let openNow = false;
      if (!a.canopy && flyer.vel.y < 0) {
        if (tut) {
          const Lt = this.line.landing;
          const lossT = Number.isFinite(flyer.deployLoss) && flyer.deployLoss > 0 ? flyer.deployLoss : 40;
          const dT = Lt ? Math.hypot(Lt.x - flyer.pos.x, Lt.z - flyer.pos.z) : 0;
          const reach = Math.max(0, flyer.agl - lossT) * 2.3 + 25;
          const far = !!Lt && this.next >= gates && dT > reach && danger === 0;
          const floor = far ? Math.max(ASSIST.canopyLow, lossT + 8) : ASSIST.canopyAgl;
          openNow = flyer.time > 6 && (flyer.agl < floor || flyer.agl < sink * ASSIST.canopyLead * (far ? 0.75 : 1));
        }
        else if (flyer.time > 2) {
          const gx = flyer.pos.x, gz = flyer.pos.z;
          const sx = (T.getHeight(gx + 4, gz) - T.getHeight(gx - 4, gz)) / 8, sz = (T.getHeight(gx, gz + 4) - T.getHeight(gx, gz - 4)) / 8;
          const flat = Math.hypot(sx, sz) < 0.7;
          const loss = Number.isFinite(flyer.deployLoss) && flyer.deployLoss > 0 ? flyer.deployLoss : 40;
          const cue = 25 + loss + sink;
          const g = this.nextGate();
          const under = !!g && g.y - flyer.pos.y > 2 * g.r;
          const L = this.line.landing;
          const tgtAbove = L ? flyer.pos.y - T.getHeight(L.x, L.z) : flyer.agl;
          const dl = L ? Math.hypot(L.x - flyer.pos.x, L.z - flyer.pos.z) : Infinity;
          const aglT = Number.isFinite(this.treeClr) ? Math.min(flyer.agl, this.treeClr) : flyer.agl;
          const cueNow = (this.next >= gates && (tgtAbove < cue || aglT < 45 || (dl < 100 && aglT < cue * 1.5))) || (under && flat && aglT < cue);
          a.cueSince = cueNow ? (a.cueSince || 0) + dt : 0;
          const ahead = flyer.pos.y + flyer.vel.y * 2 - T.getHeight(flyer.pos.x + flyer.vel.x * 2, flyer.pos.z + flyer.vel.z * 2);
          if (cueNow && (a.cueSince >= ASSIST.cueWait || ahead < 12)) openNow = true;
          else if (flat && aglT < sink * 1.2 + 4) openNow = true;
          else if (flat && danger > 0 && flyer.airspeed > 0 && flyer.airspeed < 32 && aglT < loss + 8) openNow = true;
        }
      }
      if (openNow) {
        a.canopy = true;
        openCanopy(flyer);
        note();
        help('canopy');
        this.tutorNote('Canopy opened for you: next time press {canopy} above 100 m', 3.5);
      }
    } else if (flyer.mode === 'canopy') {
      if (flareCue(flyer)) a.cueT = (a.cueT || 0) + dt;
      if (raw.pitch > 0.05 && ((a.cueT || 0) > 0 || a.flaring)) a.pilotFlared = true;
      if (!a.pilotFlared && (a.flaring || (a.cueT || 0) >= 0.6)) {
        if (!a.flaring) { a.flaring = true; a.flareNoteAt = this.t + 0.4; }
        if (inp.pitch < 1) { inp.pitch = 1; a.ovP = true; }
      }
      if (a.flareNoteAt != null && this.t >= a.flareNoteAt) {
        a.flareNoteAt = null;
        if (!a.pilotFlared) { note(); help('flare'); this.tutorNote('Flared for you: hold {brake} when FLARE shows', 3); }
      }
      let avoiding = false;
      if ((flyer.canopy == null || flyer.canopy > 0.6) && flyer.agl > 15) {
        const sink = Math.max(1, -flyer.vel.y);
        const here = T.getHeight(flyer.pos.x, flyer.pos.z);
        let worst = Infinity, worstT = 0;
        for (const t of [1.5, 3, 4.5]) {
          const c = this.clearanceAlong(flyer, flyer.heading, t, sink);
          const rise = T.getHeight(flyer.pos.x - Math.sin(flyer.heading) * Math.hypot(flyer.vel.x, flyer.vel.z) * t, flyer.pos.z - Math.cos(flyer.heading) * Math.hypot(flyer.vel.x, flyer.vel.z) * t) - here;
          if (rise > 8 && c < 6 && c < worst) { worst = c; worstT = t; }
        }
        if (worst < Infinity) {
          let bestH = flyer.heading, bestC = worst;
          for (const dh of [-0.6, 0.6, -1.2, 1.2, -1.8, 1.8, Math.PI]) {
            const c = this.clearanceAlong(flyer, flyer.heading + dh, worstT, sink);
            if (c > bestC + 3) { bestC = c; bestH = flyer.heading + dh; }
          }
          if (bestH !== flyer.heading) {
            const err = wrap(bestH - flyer.heading);
            inp.roll = clamp(-err * 1.3, -0.7, 0.7);
            a.ovR = true;
            avoiding = true;
            help('avoid');
            if (!a.avoidNote) { a.avoidNote = true; this.tutorNote('Turned you away from the slope: steer for open ground', 3); }
          }
        }
      }
      if (!avoiding && flyer.agl < 25 && Math.abs(inp.roll) > 0.35) {
        inp.roll = Math.sign(inp.roll) * 0.35;
        a.ovR = true;
        if (!a.saidWhat) a.saidWhat = {};
        if (!a.saidWhat.level) { a.saidWhat.level = 1; this.emit({ type: 'assist', what: 'level', t: this.t }); }
        if (!a.lowTurn) { a.lowTurn = true; this.tutorNote('Keep the wings level near the ground: low turns sink fast', 3); }
      }
      const L = this.line.landing;
      if (!avoiding && L && a.idleRoll > ASSIST.idle && flyer.agl > 12) {
        const dx = L.x - flyer.pos.x, dz = L.z - flyer.pos.z;
        const ld = Math.hypot(dx, dz);
        const err = wrap(Math.atan2(-dx, -dz) - flyer.heading);
        let roll = clamp(-err * 1.2, -ASSIST.canopySteer, ASSIST.canopySteer);
        if (flyer.agl - ld / 2.1 > 35 && ld < 260) roll = ASSIST.canopySteer;
        const td = this.touchdown;
        if (td && td.along > 15 && td.dist > 15 && flyer.agl > 26 && ld < 260) {
          a.sT = (a.sT || 0) + dt;
          if (a.sT > 2.4 || !a.sDir) { a.sT = 0; a.sDir = a.sDir ? -a.sDir : (err > 0 ? -1 : 1); }
          roll = a.sDir * ASSIST.canopySteer * 1.4;
          if (!a.sNote) { a.sNote = true; this.tutorNote('Long: S-turns burn height, then turn back to the target', 3); }
        } else a.sT = 2.4;
        if (flyer.agl < 30) roll = clamp(roll, -0.25, 0.25);
        inp.roll = roll;
        a.ovR = true;
      }
    }
  }

  freeHints(flyer, dt) {
    if (!this.line || !this.line.free || flyer.mode !== 'wingsuit' || (flyer.drop && flyer.drop.door)) return;
    this.hintT = (this.hintT || 0) - dt;
    if (this.hintT > 0) return;
    this.hintT = HINTS.every;
    const seen = this.hintSeen || (this.hintSeen = readJson(HINT_KEY));
    if (seen.trick && seen.combo && seen.gap) return;
    if (this.t - (this.hintLast == null ? -99 : this.hintLast) < HINTS.spacing) return;
    const show = (id, text, secs) => {
      seen[id] = Date.now();
      store.set(HINT_KEY, JSON.stringify(seen));
      this.hintLast = this.t;
      this.tutorNote(text, secs);
      this.emit({ type: 'hint', id, text: this.tutorText(text), t: this.t });
    };
    const ff = this.ff;
    const tricked = !!(this.tricks && this.tricks.list && this.tricks.list.some((e) => e.name !== 'clean-exit' && e.name !== 'clean-pull'));
    if (!seen.gap && ff && flyer.time > 3) { const g = ff.gapAhead(flyer); if (g) { show('gap', g === 'bridge' ? 'Gap ahead: fly under the bridge for style points' : 'Gap ahead: fly under the wire for style points', 3.5); return; } }
    if (!seen.trick && !tricked && flyer.time > HINTS.trickAfter && flyer.agl > 110 && !(ff && ff.challenge && /roll|flip|chain/.test(ff.challenge.kind))) { show('trick', 'Tricks: {roll} rolls, Shift + W or S flips, Q spins. Each trick starts a combo', 4.5); return; }
    if (!seen.combo && this.combo.active && tricked) show('combo', 'Combo on: chain tricks, places and close flying before the bar runs out', 4);
  }

  nextGoal(s) {
    const anyFree = FREE_EXITS.some((e) => getRecord(freeRecordId(e.id)).runs > 0);
    const ff = getRecord('first-flight');
    if (!ff.landings && !(s && s.tutorial)) return { action: 'line', id: 'first-flight', text: 'Next: First flight teaches every key in two minutes' };
    if (!anyFree) return { action: 'free', id: FREE_EXITS[0].id, text: 'Next: Free flight from ' + FREE_EXITS[0].name + '. No rings, just tricks, places and gaps' };
    if (!getRecord(freeRecordId('drop')).runs) return { action: 'drop', text: 'Next: Drop anywhere. Pick a spot on the map and step off the helicopter' };
    const p = pilotState();
    if (!p.next) return null;
    const suit = (p.ranks[p.next.i] || {}).suit;
    return { action: 'rank', text: 'Next rank: ' + p.next.name + ' in ' + Math.max(1, p.next.xp - p.xp) + ' XP' + (suit ? ', it unlocks a new suit' : '') };
  }

  goalTip(s) {
    if (!s) return;
    s.nextGoal = this.nextGoal(s);
    const clean = s.landed && !s.crashed && !s.treeLanding && !s.waterLanding;
    if (s.nextGoal && clean && pilotState().flights <= HINTS.goalFlights) s.tip = s.nextGoal.text;
  }

  freeAssist(flyer, inp, dt) {
    const a = this.assistState;
    const raw = this.rawInput(inp);
    const T = this.terrain;
    const help = (what) => { a.helped = true; if (!a.saidWhat) a.saidWhat = {}; if (!a.saidWhat[what]) { a.saidWhat[what] = 1; this.emit({ type: 'assist', what, t: this.t }); } };
    if (Math.abs(raw.roll) > 0.05) a.idleRoll = 0; else a.idleRoll = (a.idleRoll || 0) + dt;
    const ff = this.ff;
    const zone = ff ? ff.landing : null;
    if (flyer.mode === 'wingsuit') {
      if (flyer.drop && flyer.drop.door) return;
      if (!a.noted) { a.noted = true; this.tutorNote('Guide on for your first drop: it steers you to a landing spot', 3); }
      let danger = 0, hitT = null;
      if (flyer.time > 2.5) for (const t of ASSIST.lookGuided) {
        const px = flyer.pos.x + flyer.vel.x * t, py = flyer.pos.y + flyer.vel.y * t, pz = flyer.pos.z + flyer.vel.z * t;
        const c = py - T.getHeight(px, pz);
        if (c < ASSIST.clearGuided) { const dd = clamp((ASSIST.clearGuided - c) / 20 + (3.4 - t) * 0.25, 0.1, 1); if (dd > danger) { danger = dd; hitT = t; } }
      }
      if (this.treeWarn) danger = Math.max(danger, this.treeWarn.eta < 1 ? 0.8 : 0.5);
      const ww = ff ? ff.wallWarn : null;
      if (ww && Math.abs(raw.roll) < 0.05 && !(danger > 0.15)) { const want = flyer.heading + (ww.away === 'right' ? -0.8 : 0.8); inp.roll = clamp(-wrap(want - flyer.heading) * 1.4, -0.85, 0.85); help('avoid'); }
      if (danger > 0 && !(raw.pitch > 0.05)) { const want = clamp(0.4 + danger * 0.6, 0, 1); if (inp.pitch < want) inp.pitch = want; if (inp.wing < 0.75) inp.wing = 0.75; help('pull'); }
      if (danger > 0.15 && hitT != null) {
        const sink = Math.max(0, -flyer.vel.y);
        let bestH = flyer.heading, bestC = this.clearanceAlong(flyer, flyer.heading, hitT, sink);
        for (const dh of [-0.5, 0.5, -1.0, 1.0, -1.5, 1.5, -2.2, 2.2, 3.1]) { const c = this.clearanceAlong(flyer, flyer.heading + dh, hitT, sink); if (c > bestC + 4) { bestC = c; bestH = flyer.heading + dh; } }
        if (bestH !== flyer.heading) { inp.roll = clamp(-wrap(bestH - flyer.heading) * 1.4 - (flyer.bank || 0) * 0.4, -0.85, 0.85); help('avoid'); }
      } else if (zone && a.idleRoll > ASSIST.idle && flyer.agl < 500) {
        const err = wrap(Math.atan2(-(zone.x - flyer.pos.x), -(zone.z - flyer.pos.z)) - flyer.heading);
        inp.roll = clamp(-err * ASSIST.steerGain - (flyer.bank || 0) * 0.5, -ASSIST.steerMax, ASSIST.steerMax);
      }
      const cue = ff ? ff.canopyCue : null;
      a.cueSince = cue ? (cue.urgent ? 9 : (a.cueSince || 0) + dt) : 0;
      if (!a.canopy && flyer.time > 3 && cue && (cue.urgent || a.cueSince >= ASSIST.cueWait)) {
        a.canopy = true;
        openCanopy(flyer);
        help('canopy');
        this.tutorNote('Canopy opened for you: press {canopy} when OPEN CANOPY shows', 3);
      }
    } else if (flyer.mode === 'canopy') {
      if (flareCue(flyer)) a.cueT = (a.cueT || 0) + dt;
      if (raw.pitch > 0.05 && ((a.cueT || 0) > 0 || a.flaring)) a.pilotFlared = true;
      if (!a.pilotFlared && (a.flaring || (a.cueT || 0) >= 0.6)) { if (!a.flaring) { a.flaring = true; help('flare'); } if (inp.pitch < 1) inp.pitch = 1; }
      const tdz = this.touchdown;
      const offTarget = !!(zone && tdz && Number.isFinite(tdz.dist) && tdz.dist > (zone.r || 30) && flyer.agl > 20);
      if (offTarget && a.idleRoll <= ASSIST.idle) help('steer');
      if (zone && (a.idleRoll > ASSIST.idle || offTarget) && flyer.agl > 12) {
        const dx = zone.x - flyer.pos.x, dz = zone.z - flyer.pos.z;
        const err = wrap(Math.atan2(-dx, -dz) - flyer.heading);
        let roll = clamp(-err * 1.2, -ASSIST.canopySteer, ASSIST.canopySteer);
        const td = this.touchdown;
        if (td && td.along > 15 && td.dist > 15 && flyer.agl > 26) { a.sT = (a.sT || 0) + dt; if (a.sT > 2.4 || !a.sDir) { a.sT = 0; a.sDir = a.sDir ? -a.sDir : (err > 0 ? -1 : 1); } roll = a.sDir * ASSIST.canopySteer * 1.4; } else a.sT = 2.4;
        if (flyer.agl < 30) roll = clamp(roll, -0.25, 0.25);
        inp.roll = roll;
      } else if (flyer.agl < 25 && Math.abs(inp.roll) > 0.35) inp.roll = Math.sign(inp.roll) * 0.35;
    }
  }

  tutorGo(i) {
    const T = this.tutorState;
    if (!T) return;
    T.i = Math.min(i, TUTORIAL.length - 1);
    T.t = 0;
    T.hold = 0;
    T.sub = null;
    const st = TUTORIAL[T.i];
    if (st.id === 'done') T.over = true;
    this.emit({ type: 'tutor', id: st.id, act: st.act, text: st.id === 'done' && T.endText ? T.endText : st.text, line: st.id === 'done' && T.endText ? T.endText : this.tutorLine(st), keys: st.act ? actionKeys(st.act, this.keyOpts()) : [], n: T.i + 1, total: TUTORIAL.length, t: this.t });
  }

  keyOpts() {
    const inp = this.input;
    const tch = inp && inp.touch && inp.touch.active ? inp.touch : null;
    return { invert: !!(inp && inp.invertPitch), gamepad: !!(inp && inp.gamepad && inp.padSteer), touch: !!tch, tilt: !!(tch && tch.state && tch.state.tilt) };
  }

  tutorLine(st) {
    if (!st) return '';
    const ko = this.keyOpts();
    const k = st.act ? actionKeys(st.act, st.act === 'brake' ? { gamepad: ko.gamepad, touch: ko.touch, tilt: ko.tilt } : ko) : [];
    const def = ACT_KEYS[st.act];
    return k.length ? k.join(def && def.join ? def.join : ' ') + ' · ' + st.text : st.text;
  }

  tutorText(text) {
    const o = this.keyOpts();
    return String(text).replace(/\{(\w+)\}/g, (_, act) => {
      const opts = act === 'brake' ? { gamepad: o.gamepad, touch: o.touch, tilt: o.tilt } : o;
      const k = actionKeys(act, opts);
      const def = ACT_KEYS[act];
      return k.length ? k.join(def && def.join ? def.join : act === 'turn' || act === 'steer' ? ' and ' : ' / ') : act;
    });
  }

  tutorNote(text, secs) {
    const T = this.tutorState;
    if (!T) { this.emit({ type: 'tutor-note', text: this.tutorText(text), t: this.t }); return; }
    T.note = this.tutorText(text);
    T.noteT = secs || 2.5;
    this.emit({ type: 'tutor-note', text: T.note, t: this.t });
  }

  tutorDone(ok) {
    const T = this.tutorState;
    const st = TUTORIAL[T.i];
    T.results[st.id] = ok ? 'done' : 'skipped';
    this.emit({ type: 'tutor-done', id: st.id, ok: !!ok, t: this.t });
    this.tutorGo(T.i + 1);
  }

  tutorTick(flyer, dt, inp) {
    const T = this.tutorState;
    if (!T || T.over) return;
    if (T.noteT > 0) { T.noteT -= dt; if (T.noteT <= 0) T.note = null; }
    const st = TUTORIAL[T.i];
    const mode = flyer.mode;
    T.t += dt;
    const raw = this.rawInput(inp);
    const gates = this.line.gates.length;
    const iCanopy = STEP_AT('canopy');
    if (mode === 'canopy' && T.i < iCanopy) {
      for (let j = T.i; j < iCanopy; j++) T.results[TUTORIAL[j].id] = T.results[TUTORIAL[j].id] || 'skipped';
      T.results.canopy = this.assistState.canopy ? 'skipped' : 'done';
      this.tutorGo(iCanopy + 1);
      return;
    }
    if ((mode === 'landed' || mode === 'crashed') && st.id !== 'done') return;
    switch (st.id) {
      case 'jump':
        if (mode !== 'ready') this.tutorDone(true);
        break;
      case 'exit': {
        if (raw.wing > 0.95 && raw.pitch > 0.35) T.hold += dt;
        const hv = Math.hypot(flyer.vel.x, flyer.vel.z), sink = -flyer.vel.y;
        const speed = flyer.airspeed > 0 ? flyer.airspeed : flyer.vel.length();
        let started = !!flyer.start;
        if (!started && Array.isArray(flyer.events)) for (const e of flyer.events) if (e && e.type === 'start') { started = true; break; }
        if (speed > 20 && sink > 1 && hv / sink >= 2) T.flyT = (T.flyT || 0) + dt; else T.flyT = 0;
        if (started || T.flyT >= 0.5) this.tutorDone(T.hold >= 1.5);
        else if (T.t >= 12) this.tutorDone(T.hold >= 1.5);
        break;
      }
      case 'ring1':
        if (this.next > 0) this.tutorDone(this.passed[0] === true);
        break;
      case 'roll': {
        const rolling = !!(flyer.trick && flyer.trick.name === 'barrel-roll');
        if (rolling) T.rolled = true;
        if (T.rolled && !rolling) this.tutorDone(true);
        else if (!T.rolled && (T.t >= 6 || this.next >= 2 || (mode === 'wingsuit' && flyer.agl < 120))) this.tutorDone(false);
        break;
      }
      case 'turn': {
        if (Math.abs(raw.roll) > 0.3) T.hold += dt;
        const g = this.nextGate();
        let low = false;
        if (g && mode === 'wingsuit') {
          const d = Math.hypot(g.x - flyer.pos.x, g.z - flyer.pos.z);
          const hv = Math.hypot(flyer.vel.x, flyer.vel.z), sink = Math.max(0.5, -flyer.vel.y);
          const need = (flyer.pos.y - g.y) > 1 ? d / (flyer.pos.y - g.y) : 99;
          low = need > hv / sink * 1.05 && d > 60;
        }
        T.lowT = low ? (T.lowT || 0) + dt : 0;
        if (T.sub !== 'float' && T.lowT > 1 && !T.floatDone) { T.sub = 'float'; T.floatT = 0; this.emit({ type: 'tutor', id: 'float', act: 'open', text: FLOAT_TIP.text, line: this.tutorLine(FLOAT_TIP), keys: actionKeys('open', this.keyOpts()), n: T.i + 1, total: TUTORIAL.length, t: this.t }); }
        if (T.sub === 'float') {
          T.floatT += dt;
          if (raw.wing > 0.9) T.floatHold = (T.floatHold || 0) + dt;
          if ((T.floatHold || 0) >= 1 || T.floatT > 5 || !low && T.floatT > 1.5) { T.sub = null; T.floatDone = true; T.results.float = (T.floatHold || 0) >= 1 ? 'done' : 'skipped'; }
        }
        if (this.next >= gates) this.tutorDone(this.passed.every((p) => p === true));
        else if (flyer.agl < 110 && this.next >= gates - 1) this.tutorDone(false);
        break;
      }
      case 'glide': {
        const L = this.line.landing;
        const loss = Number.isFinite(flyer.deployLoss) && flyer.deployLoss > 0 ? flyer.deployLoss : 40;
        const above = L ? flyer.pos.y - this.terrain.getHeight(L.x, L.z) : flyer.agl;
        if (above < 40 + loss + Math.max(0, -flyer.vel.y) || flyer.agl < 60) this.tutorDone(true);
        break;
      }
      case 'canopy':
        if (mode === 'canopy') this.tutorDone(!this.assistState.canopy);
        break;
      case 'steer':
        if (mode === 'canopy' && flareCue(flyer)) this.tutorDone(true);
        break;
      default:
        break;
    }
  }

  tutorFinish(flyer) {
    const T = this.tutorState;
    if (!T || T.over) return;
    const ok = flyer.mode === 'landed';
    const st = TUTORIAL[T.i];
    if (st && st.id === 'flare2') T.results.flare2 = ok && this.landing && this.landing.soft >= 0.7 ? 'done' : 'skipped';
    T.results.done = ok ? 'done' : 'skipped';
    T.endText = ok ? (this.landing && this.landing.dist != null && this.landing.dist <= 30 ? 'First flight done, right on target. Now fly free, or try the Mürren Wall' : 'First flight done. Now fly free, or try the Mürren Wall') : 'That one went wrong: read the tip, then press R to fly it again';
    this.tutorGo(TUTORIAL.length - 1);
  }

  get tutor() {
    const T = this.tutorState;
    if (!T || T.i < 0) return null;
    const st0 = TUTORIAL[T.i];
    const st = T.sub === 'float' ? FLOAT_TIP : st0;
    return {
      id: st.id,
      act: st.act,
      text: st0.id === 'done' && T.endText ? T.endText : st.text,
      line: st0.id === 'done' && T.endText ? T.endText : this.tutorLine(st),
      keys: st.act ? actionKeys(st.act, st.act === 'brake' ? { gamepad: this.keyOpts().gamepad } : this.keyOpts()) : [],
      n: T.i + 1,
      total: TUTORIAL.length,
      t: T.t,
      progress: st.id === 'exit' ? clamp(T.t / 6, 0, 1) : st.id === 'float' ? clamp((T.floatHold || 0) / 1, 0, 1) : null,
      note: T.note,
      over: T.over,
      results: Object.assign({}, T.results),
      assist: this.assistOn ? { pull: this.assistState.pull > 0, steer: this.assistState.steer > 0.3, canopy: this.assistState.canopy } : null
    };
  }

  nextGate() {
    if (!this.line || this.next >= this.line.gates.length) return null;
    return this.line.gates[this.next];
  }

  objectiveList() {
    const objs = this.objectives || [];
    const rec = this.record || { objectives: {} };
    return objs.map((o) => ({ id: o.id, text: o.text, done: !!this.objDone[o.id], ever: !!rec.objectives[o.id], season: o.season || null }));
  }

  tipFor(s, flyer) {
    const line = this.line;
    const res = (flyer && flyer.result) || {};
    const kmh = res.speed ? Math.round(res.speed * 3.6) : null;
    const gates = line && line.gates ? line.gates.length : 0;
    const under = this.gateDetail.filter((d) => d && !d.ok && d.dy != null && Number.isFinite(d.dy) && d.dy < 0).length;
    if (s.crashed) {
      if (res.reason === 'out') return line && line.free ? 'Turn back sooner: you left the valley.' : 'Turn back toward the rings sooner: you left the valley.';
      if (res.reason === 'tree' && !this.anyRoll && !(line && line.free)) return 'Steer with A and D toward the rings: you never turned.';
      if (res.reason === 'tree') return 'Stay above the forest: you hit a tree' + (kmh ? ' at ' + kmh + ' km/h.' : '.');
      if (BUILT[res.reason]) return (this.canopyAt != null ? 'Steer the canopy to open grass: you hit a ' : 'Fly higher over the village: you hit a ') + BUILT[res.reason] + (kmh ? ' at ' + kmh + ' km/h.' : '.');
      if (res.reason === 'canopy') return this.canopyAgl != null && this.canopyAgl >= 80 ? 'Steer away from the rock under canopy: you opened at ' + Math.round(this.canopyAgl) + ' m.' : 'Open higher: your canopy opened at ' + Math.round(this.canopyAgl != null ? this.canopyAgl : 0) + ' m.';
      if ((flyer && flyer.time < 9) || this.t < 8) return 'Hold Space + S off the exit: you hit rock at ' + Math.max(1, Math.round(flyer ? flyer.time : this.t)) + ' s.';
      if (line && line.free && this.canopyAt == null) return 'Press E when OPEN CANOPY shows.';
      if (line && !line.free && this.next > 0 && this.next < gates && this.splits[this.next - 1] != null && this.t - this.splits[this.next - 1] < 4) {
        const g = line.gates[this.next];
        const err = wrap(Math.atan2(-(g.x - flyer.pos.x), -(g.z - flyer.pos.z)) - flyer.heading);
        if (Math.abs(err) > 0.26) return 'Start turning ' + (err > 0 ? 'left' : 'right') + ' for ring ' + (this.next + 1) + ' before ring ' + this.next + ': rock is straight ahead.';
      }
      if (this.canopyAt == null && this.next >= gates && gates) return 'Open the canopy right after the last ring.';
      if (!this.anyRoll && this.canopyAt == null) return 'Steer with A and D toward the rings: you never turned.';
      return 'Pull up earlier with S: you hit rock' + (kmh ? ' at ' + kmh + ' km/h.' : '.');
    }
    if (s.treeLanding) return 'Steer the canopy to the clearing: you landed in a tree.';
    if (s.waterLanding) return 'Steer the canopy to a meadow: you landed in the river.';
    if (s.free) {
      if (!s.pois.length) return 'Follow a marker to a waterfall or a cable car: it pays into your combo.';
      if (!s.challenges) return 'Take the challenge on screen: it pays into your combo.';
      if (s.route && s.route.state !== 'done' && !s.route.passed) return 'Fly the pale rings from the exit: a timed route with a best time.';
      if (!s.namedCombos.length) return 'Roll one way, then straight back the other: a Corkscrew.';
      if (s.bestMult <= 2) return 'Fly within 40 m of rock: the combo multiplier climbs.';
      if (!s.flows) return 'Vary tricks and fly close: a full style meter starts flow.';
      return null;
    }
    if (!s.free && !line.tutorial && s.guided && s.helped && !s.practice) return 'The guide helped this run: fly it again on your own for silver.';
    if (!s.free && this.canopyPos && this.canopyNext < gates) {
      const g = line.gates[this.canopyNext];
      const d = Math.round(Math.hypot(g.x - this.canopyPos.x, g.z - this.canopyPos.z));
      return 'Fly the last ring first: you opened ' + d + ' m early.';
    }
    if (!s.free && under >= 2) return 'Ease off W and hold Space: you passed under ' + under + ' rings.';
    if (line && line.tutorial) {
      if (s.helped) return 'Press E at OPEN CANOPY and hold S at FLARE for silver.';
      if (s.gates < s.gateTotal) return 'Steer earlier with A and D: you made ' + s.gates + ' of ' + s.gateTotal + ' rings.';
      if (!s.inRing && s.landDist != null) return 'Turn to the target sooner: you landed ' + Math.round(s.landDist) + ' m out.';
      if (s.landSoft != null && s.landSoft < 0.7 && s.landQuality !== 'soft') return 'Hold S at FLARE for gold: you landed in the ring.';
      return 'Fly free next, or the Mürren Wall: hold Space + S off the exit.';
    }
    if (!s.free && s.qualified === false) return 'Thread ' + (s.medalGates - s.gates) + ' more ring' + (s.medalGates - s.gates > 1 ? 's' : '') + ' for a medal: you made ' + s.gates + '.';
    if (!s.free && s.landDist != null && s.landDist > 60) return 'Turn to the target sooner: you landed ' + Math.round(s.landDist) + ' m out.';
    if (!s.free && s.landSoft != null && s.landSoft < 0.35) return 'Hold S when FLARE shows: you touched down hard.';
    if (s.medal !== 'gold' && s.nextMedal && s.nextMedal.medal) {
      if (s.bestMult <= 2) return 'Fly within 40 m of rock: the combo multiplies points.';
      if (!s.trickCount || !this.rollInCombo) return 'Roll with Shift + A or D near rock: combos multiply tricks.';
      if (s.perfectGates < s.gateTotal / 2) return 'Aim for ring centres: you hit ' + s.perfectGates + ' perfect.';
    }
    return null;
  }

  score(flyer, tricks) {
    if (!this.line) return null;
    if (flyer && (flyer.mode === 'landed' || flyer.mode === 'crashed') && !this.finished) { this.started = true; this.finish(flyer); }
    const line = this.line;
    const free = !!line.free;
    const crashed = !!(flyer && flyer.mode === 'crashed');
    const landed = !!(flyer && flyer.mode === 'landed');
    const p = this.pts;
    let trickPts = p.tricks;
    let trickCount = this.tricks ? this.tricks.count : 0;
    let bestTrick = this.tricks ? this.tricks.best : null;
    if (tricks && tricks !== this.tricks) { trickPts += tricks.total; trickCount = tricks.count; bestTrick = tricks.best; }
    const gates = this.passed.filter((x) => x === true).length;
    const L = this.landing || { dist: null, pts: 0, soft: 0, acc: 0, bull: 0, softPts: 0 };
    const objectives = this.objectiveList();
    const objCount = objectives.filter((o) => o.done).length;
    const rows = [];
    const R = (key, label, detail, pts) => rows.push({ key, label, detail, pts: Math.round(pts) });
    const combo = this.comboBonus();
    const ffs = free && this.ff ? this.ff.summary() : null;
    const named = this.namedCombos.slice();
    const landWord = L.water ? 'in the river' : L.tree ? 'tree landing' : (L.quality === 'soft' ? 'soft' : L.quality === 'ok' ? 'firm' : L.quality === 'hard' ? 'hard' : L.soft >= 0.7 ? 'soft' : L.soft >= 0.35 ? 'firm' : 'hard');
    const longest = Math.max(this.longestChain, this.combo.active && this.combo.started != null ? this.t - this.combo.started : 0);
    if (free) {
      R('prox', 'Proximity', this.closeTime.toFixed(1) + ' s close', p.prox);
      R('near', 'Close passes', String(this.near.count) + (Number.isFinite(this.minNear) ? ' · closest ' + Math.max(1, Math.round(this.minNear)) + ' m' : ''), p.near);
      R('tricks', 'Tricks', trickCount ? trickCount + (named.length ? ' · ' + named.length + ' named' : bestTrick ? ' · best ' + bestTrick.label.toLowerCase() : '') : 'none', trickPts);
      R('poi', 'Places', ffs && (ffs.pois.length || ffs.newFound.length) ? [ffs.pois.length ? ffs.pois.length + ' flown' : '', ffs.newFound.length ? ffs.newFound.length + ' found' : ''].filter(Boolean).join(' · ') : 'none', p.poi);
      R('chal', 'Challenges', ffs ? ffs.challenges + ' / ' + ffs.offered : '–', p.chal);
      if (p.gap > 0 || (ffs && ffs.gaps.length)) R('gap', 'Gaps', ffs ? ffs.gapsFresh + (ffs.gapKinds.length > 1 ? ' · ' + ffs.gapKinds.length + ' kinds' : ffs.gapKinds.length ? ' · ' + GAPS[ffs.gapKinds[0]].name.toLowerCase() : '') : '–', p.gap);
      if (ffs && ffs.route && (ffs.route.passed > 0 || p.route > 0)) R('route', 'Route', ffs.route.state === 'done' ? ffs.route.name + ' · ' + ffs.route.time.toFixed(1) + ' s' + (ffs.route.isBest ? ' · best' : '') : ffs.route.name + ' · ' + ffs.route.passed + ' / ' + ffs.route.total + ' rings', p.route);
      R('speed', 'Speed', 'top ' + Math.round(this.topSpeed * 3.6) + ' km/h' + (ffs && ffs.fastTime >= 1 ? ' · ' + Math.round(ffs.fastTime) + ' s over 200' : ''), p.speed);
      R('combo', 'Combo bonus', (this.combo.bestMult > 1 ? 'best x' + this.combo.bestMult : '–') + (longest >= 3 ? ' · longest ' + Math.round(longest) + ' s' : ''), combo);
      if (p.flow > 0 || (ffs && ffs.flows)) R('flow', 'Flow', (ffs ? ffs.flows : 1) + ' × flow state', p.flow);
      R('land', 'Landing', crashed ? 'crashed' : L.tree || L.water ? landWord : landWord + (L.onSpot ? (L.bull ? ' · bullseye' : ' · on the meadow') : ' landing') + (L.gate ? ' · gate' : '') + (L.swoop ? ' · swoop ' + L.swoopM + ' m' : '') + (L.suit ? ' · no canopy' : ''), L.pts);
    } else {
      R('gates', 'Gates', gates + ' / ' + line.gates.length + (this.perfectCount ? ' · ' + this.perfectCount + ' perfect' : ''), p.gates);
      R('speed', 'Speed', 'top ' + Math.round(this.topSpeed * 3.6) + ' km/h' + (this.paceTime != null ? ' · ' + this.paceTime.toFixed(1) + ' s' : ''), p.gateSpeed + p.pace);
      R('prox', 'Proximity', this.closeTime.toFixed(1) + ' s close', p.prox);
      R('near', 'Near misses', String(this.near.count), p.near);
      R('tricks', 'Tricks', trickCount ? trickCount + (bestTrick ? ' · best ' + bestTrick.label.toLowerCase() : '') : 'none', trickPts);
      const comboCut = p.combo - combo >= 1;
      R('combo', 'Combo bonus', (this.combo.bestMult > 1 ? 'best x' + this.combo.bestMult : '–') + (comboCut ? ' · scaled to gates' : ''), combo);
      R('land', 'Landing', L.dist == null ? '–' : L.tree || L.water ? landWord : Math.round(L.dist) + ' m · ' + landWord + (L.bull ? ' · bullseye' : '') + (L.swoop ? ' · swoop ' + L.swoopM + ' m' : '') + (L.suit ? ' · no canopy' : ''), L.pts);
      if (objectives.length) R('obj', 'Goals', objCount + ' / ' + objectives.length, p.objectives);
      if (!crashed && this.missCount && p.miss) R('miss', 'Missed gates', this.missCount + ' × −' + S.missPenalty, -p.miss);
    }
    let sum = rows.reduce((a, r) => a + r.pts, 0);
    if (free && crashed && sum > 0) { const cut = Math.round(sum * S.freeCrashLoss); R('crash', 'Crash', 'half the run lost', -cut); sum -= cut; }
    const total = crashed && !free ? 0 : Math.max(0, sum);
    const outcomeRule = line.medalRule === 'outcome';
    const needGates = free ? 0 : outcomeRule ? 0 : medalGates(line);
    const qualified = free || gates >= needGates;
    const inRing = !free && L.dist != null && !L.tree && !L.water && line.landing && L.dist <= line.landing.r;
    const allGates = !free && gates === line.gates.length;
    let outcome = null;
    const helped = !!(this.assistState && (this.assistState.canopy || (this.assistState.flaring && !this.assistState.pilotFlared)));
    if (outcomeRule && !crashed) outcome = { medal: landed && !L.tree ? (helped ? 'bronze' : allGates && inRing && (L.quality === 'soft' || L.soft >= 0.7) ? 'gold' : allGates && inRing ? 'silver' : 'bronze') : null, helped };
    let medal = free || crashed || (this.practice && !line.tutorial) ? null : medalFor(line, total, gates, outcome);
    const guidedHelp = !line.tutorial && !this.practice && this.guided && !!(this.assistState && this.assistState.helped);
    if (guidedHelp && medal) medal = 'bronze';
    const m = line.medals;
    let nextMedal = null;
    if (outcomeRule) {
      if (!crashed && medal !== 'gold') nextMedal = { medal: medal === 'silver' ? 'gold' : medal === 'bronze' ? 'silver' : 'bronze', need: 0, text: MEDAL_TEXT.outcome[medal === 'silver' ? 'gold' : medal === 'bronze' ? 'silver' : 'bronze'] };
    } else if (m && !crashed && !qualified) nextMedal = { medal: 'bronze', need: Math.max(0, m.bronze - total), gates: needGates - gates };
    else if (m && !crashed) {
      if (total < m.bronze) nextMedal = { medal: 'bronze', need: m.bronze - total };
      else if (total < m.silver) nextMedal = { medal: 'silver', need: m.silver - total };
      else if (total < m.gold) nextMedal = { medal: 'gold', need: m.gold - total };
    }
    const s = {
      lineId: line.id,
      lineName: line.name,
      kind: line.kind || (free ? 'free' : 'line'),
      tutorial: !!line.tutorial,
      season: this.season,
      free,
      freeExit: this.freeExit,
      gates,
      gateTotal: line.gates.length,
      ringPts: Math.round(p.gates),
      perfectGates: this.perfectCount,
      bestStreak: this.bestStreak,
      proxPts: Math.round(p.prox + p.near + combo),
      proxBase: Math.round(p.prox),
      nearPts: Math.round(p.near),
      nearCount: this.near.count,
      minNear: Number.isFinite(this.minNear) ? +this.minNear.toFixed(1) : null,
      trickPts: Math.round(trickPts),
      trickCount,
      trickNames: this.tricks ? Array.from(new Set(this.tricks.list.map((e) => e.name).filter((n) => n !== 'clean-exit' && n !== 'clean-pull'))) : [],
      comboPts: Math.round(combo),
      comboRaw: Math.round(p.combo),
      missCount: this.missCount,
      missPts: Math.round(p.miss),
      qualified,
      medalGates: needGates,
      treeLanding: !!L.tree,
      bestCombo: Math.round(this.combo.best),
      bestMult: this.combo.bestMult,
      speedPts: Math.round(p.gateSpeed + p.pace),
      pacePts: Math.round(p.pace),
      paceTime: this.paceTime,
      par: line.par || null,
      topSpeed: Math.round(this.topSpeed * 3.6),
      landPts: L.pts,
      landDist: L.dist,
      landSoft: L.soft,
      bullseye: L.bull > 0,
      objPts: Math.round(p.objectives),
      objectives,
      rows,
      sum,
      total,
      medal,
      medals: m ? Object.assign({}, m) : null,
      nextMedal,
      crashed,
      landed,
      out: !!(crashed && flyer.result && flyer.result.out),
      impactKmh: crashed && flyer.result && flyer.result.speed ? Math.round(flyer.result.speed * 3.6) : null,
      crashReason: crashed && flyer.result ? flyer.result.reason || null : null,
      time: flyer ? flyer.time : this.t,
      splits: this.splits.slice(),
      tutor: this.tutorState ? Object.assign({}, this.tutorState.results) : null,
      assisted: this.assistOn,
      medalRule: outcomeRule ? 'outcome' : 'points',
      practice: !!this.practice && !line.tutorial,
      helped: !!(outcome && outcome.helped) || guidedHelp,
      guided: !line.tutorial && this.guided,
      inRing: !!inRing,
      reached: this.next,
      wallTime: +this.bestWall.toFixed(1),
      rolls: this.rolls,
      rollInCombo: this.rollInCombo,
      cleanExit: this.tricks ? this.tricks.list.some((e) => e.name === 'clean-exit') : false,
      waterLanding: !!L.water,
      swoopPts: L.swoop || 0,
      suitPts: L.suit || 0,
      gatePts: L.gate || 0,
      landSpotDist: free && L.dist != null ? Math.round(L.dist) : null,
      onSpot: !!L.onSpot,
      swoopMetres: L.swoopM || 0,
      landQuality: L.quality || null,
      namedCombos: named,
      longestChain: +longest.toFixed(1),
      poiPts: Math.round(p.poi),
      chalPts: Math.round(p.chal),
      flowPts: Math.round(p.flow),
      freeSpeedPts: Math.round(p.speed),
      pois: ffs ? ffs.pois : [],
      poiFirsts: ffs ? ffs.firsts : 0,
      challenges: ffs ? ffs.challenges : 0,
      challengesOffered: ffs ? ffs.offered : 0,
      flows: ffs ? ffs.flows : 0,
      style: ffs ? { peak: ffs.stylePeak, rank: ffs.styleRank, label: ffs.styleLabel } : null,
      exitName: free ? line.name : null,
      drop: !!line.drop,
      freeGuided: free && this.freeGuided,
      freeHelped: free && this.freeGuided && !!(this.assistState && this.assistState.helped),
      dropPick: line.drop && this.dropExit ? { x: this.dropExit.x, z: this.dropExit.z, agl: this.dropExit.agl, heading: this.dropExit.heading } : null,
      lull: ffs ? ffs.lullMax : null,
      quiet: ffs ? ffs.quietMax : null,
      score: total,
      topKmh: Math.round(this.topSpeed * 3.6),
      distance: Math.round(this.dist),
      topStyle: ffs ? ffs.styleLabel : null,
      found: ffs ? ffs.names(ffs.found) : [],
      newFinds: ffs ? ffs.names(ffs.newFound) : [],
      flown: ffs ? ffs.names(ffs.pois) : [],
      foundCount: free ? poiState().filter((x) => x.found).length : 0,
      poiTotal: POIS.length,
      challengesDone: ffs ? ffs.challenges : 0,
      route: ffs ? ffs.route : null,
      routePts: Math.round(p.route),
      gapPts: Math.round(p.gap),
      gaps: ffs ? ffs.gapsFresh : 0,
      gapKinds: ffs ? ffs.gapKinds.slice() : [],
      gapList: ffs ? ffs.gaps.slice() : [],
      treeWarns: this.treeWarnCount || 0
    };
    s.tip = this.tipFor(s, flyer);
    return s;
  }

  boardsFor(s) {
    if (!s || s.free || s.crashed || s.tutorial || !s.landed) return [];
    const out = [];
    if (s.qualified && s.total > 0) out.push({ key: boardKey(s.lineId, 'score'), lineId: s.lineId, metric: 'score', season: s.season, value: s.total, meta: { season: s.season } });
    if (s.gates === s.gateTotal && s.paceTime != null) out.push({ key: boardKey(s.lineId, 'time'), lineId: s.lineId, metric: 'time', season: s.season, value: Math.round(s.paceTime * 100) / 100, meta: { season: s.season } });
    return out;
  }

  unlockAchievements(s) {
    const got = readJson(ACH_KEY);
    const fresh = [];
    const give = (id) => { if (!got[id] && ACHIEVEMENTS.some((a) => a.id === id)) { got[id] = Date.now(); fresh.push(id); } };
    const landed = s.landed && !s.crashed;
    const line = s.free ? null : lineById(s.lineId);
    if (s.topSpeed >= 200) give('club_200');
    if (s.topSpeed >= 250) give('club_250');
    if (s.minNear != null && s.minNear < 5) give('close_call');
    if (s.wallTime >= 10) give('wall_rider');
    if (s.bestMult >= 3) give('combo_x3');
    if (s.bestMult >= 5) give('combo_x5');
    if (s.rolls > 0) give('first_roll');
    if (s.rollInCombo) give('roll_in_combo');
    if (s.cleanExit) give('clean_exit');
    if (s.treeLanding) give('tree_hugger');
    if (Array.isArray(s.namedCombos) && s.namedCombos.length) give('named_combo');
    if (Array.isArray(s.namedCombos) && s.namedCombos.includes('full-house')) give('full_house');
    if (s.waterLanding) give('splashdown');
    if (s.swoopPts > 0 && s.landed && !s.crashed) give('swoop_pilot');
    if (s.suitPts > 0 && s.landed && !s.crashed) give('no_canopy');
    const pr = s.pilot ? s.pilot.rank.i : pilotState().rank.i;
    if (pr >= 2) give('rank_ridge');
    if (pr >= 6) give('rank_ace');
    if (pr >= 8) give('rank_legend');
    if (s.free) {
      if (landed && s.freeExit) {
        const fr = readJson(FREE_KEY);
        fr[s.freeExit] = (fr[s.freeExit] || 0) + 1;
        store.set(FREE_KEY, JSON.stringify(fr));
        if (FREE_EXITS.every((e) => fr[e.id])) give('explorer');
      }
      const ps = poiState();
      if (ps.filter((x) => x.found).length >= 5) give('scout');
      if (ps.every((x) => x.done)) give('valley_guide');
      const kinds = (s.pois || []).map((id) => (POIS.find((x) => x.id === id) || {}).kind);
      if ((s.pois || []).includes('staubbach-mist')) give('mist_runner');
      if (kinds.includes('wire')) give('limbo');
      if (kinds.includes('over')) give('rooftops');
      if (s.challenges >= 10) give('taskmaster');
      if (s.flows > 0) give('flow_state');
      if (s.total >= 6000) give('freestyle');
      if (s.route && s.route.state === 'done') give('route_runner');
    } else if (line) {
      if (s.gates > 0) give('first_gate');
      if (s.tutorial && landed && !s.treeLanding) give('first_flight');
      if (s.gates === s.gateTotal && s.gateTotal > 0) give('clean_line');
      if (landed && s.inRing) give('in_the_ring');
      if (landed && !s.treeLanding && !s.waterLanding && (s.landQuality === 'soft' || s.landSoft >= 0.7)) give('soft_touch');
      if (landed && s.landDist != null && s.landDist <= S.bullseye) give('bullseye');
      if (!s.tutorial && s.medal) give('bronze_any');
      if (!s.tutorial && (s.medal === 'silver' || s.medal === 'gold')) give('silver_any');
      if (!s.tutorial && s.medal === 'gold') give('gold_any');
      if (!s.tutorial && s.medal === 'gold' && s.season === 'winter') give('ice_cold');
      if (landed && s.lineId === 'wengen-traverse' && s.gates === s.gateTotal) give('long_haul');
      if (landed && s.lineId === 'sefinen-gorge' && s.gates === s.gateTotal) give('canyon_runner');
      if (!s.tutorial && s.paceTime != null && s.gates === s.gateTotal && line.par && s.paceTime < line.par) give('under_par');
      const real = LINES.filter((l) => l.kind !== 'tutorial');
      if (real.every((l) => medalFor(l, getRecord(l.id).best) === 'gold')) give('valley_gold');
      const rec = getRecord(line.id);
      const objs = lineObjectives(line, s.season);
      if (objs.length && objs.every((o) => rec.objectives[o.id])) give('completionist');
      const seasons = {};
      for (const l of LINES) { const r = getRecord(l.id); for (const k of Object.keys(r.seasons)) if (r.seasons[k]) seasons[k] = 1; }
      if (['summer', 'autumn', 'winter', 'spring'].every((k) => seasons[k])) give('four_seasons');
    }
    if (fresh.length) store.set(ACH_KEY, JSON.stringify(got));
    const list = fresh.map((id) => ACHIEVEMENTS.find((a) => a.id === id));
    for (const a of list) this.emit({ type: 'achievement', id: a.id, title: a.title, description: a.description, t: this.t });
    return list;
  }

  unlockSuits(s) {
    const got = readJson(SUIT_KEY);
    const fresh = [];
    const landed = s.landed && !s.crashed && !s.treeLanding;
    const fourSeasons = LINES.some((l) => { const r = getRecord(l.id); return ['summer', 'autumn', 'winter', 'spring'].every((k) => r.seasons[k]); });
    for (const u of SUIT_UNLOCKS) {
      if (u.rule === 'start' || got[u.suit]) continue;
      let ok = false;
      if (u.rule === 'first-flight') ok = s.tutorial && landed;
      else if (u.rule === 'bronze') ok = !s.tutorial && !!s.medal;
      else if (u.rule === 'silver') ok = !s.tutorial && (s.medal === 'silver' || s.medal === 'gold');
      else if (u.rule === 'gold') ok = (!s.tutorial && s.medal === 'gold') || fourSeasons;
      else if (u.rule.startsWith('rank:')) ok = pilotState().rank.i >= Number(u.rule.slice(5));
      if (ok) { got[u.suit] = Date.now(); fresh.push({ id: u.suit, text: u.text }); }
    }
    if (fresh.length) store.set(SUIT_KEY, JSON.stringify(got));
    for (const f of fresh) this.emit({ type: 'suit', id: f.id, text: f.text, t: this.t });
    return fresh;
  }

  awardPilot(s) {
    if (!s || s.pilot) return s ? s.pilot : null;
    const x = pilotXp(s);
    const p = readJson(PILOT_KEY);
    const before = Math.max(0, Number(p.xp) || 0), after = before + x.total;
    const i0 = rankOfXp(before), i1 = rankOfXp(after);
    p.xp = after;
    p.flights = (Number(p.flights) || 0) + 1;
    store.set(PILOT_KEY, JSON.stringify(p));
    const nx = PILOT_RANKS[i1 + 1] || null;
    s.pilot = { xp: after, before, gained: x.total, parts: x.parts, rank: { i: i1, name: PILOT_RANKS[i1].name }, from: { i: i0, name: PILOT_RANKS[i0].name }, next: nx ? { i: i1 + 1, name: nx.name, xp: nx.xp } : null, progressBefore: rankProgress(before, i0), progress: rankProgress(after, i1), flights: p.flights, rankUp: i1 > i0 ? { from: PILOT_RANKS[i0].name, to: PILOT_RANKS[i1].name, i: i1, unlocks: [] } : null };
    if (s.pilot.rankUp) this.emit({ type: 'rank', rank: i1, name: PILOT_RANKS[i1].name, from: PILOT_RANKS[i0].name, t: this.t });
    return s.pilot;
  }

  noteRankSuits(s) {
    if (!s || !s.pilot || !s.pilot.rankUp || !Array.isArray(s.suits)) return;
    s.pilot.rankUp.unlocks = s.suits.filter((x) => SUIT_UNLOCKS.some((u) => u.suit === x.id && u.rule.startsWith('rank:')));
  }

  commit(s) {
    if (!s || !this.line) return s;
    if (this.line.free) {
      s.boards = [];
      if (this.freeExit) {
        const id = freeRecordId(this.freeExit);
        const rec = getRecord(id);
        const prevBest = rec.best;
        const prevSeason = Number(rec.seasonBest[s.season]) || 0;
        rec.runs += 1;
        if (s.landed && !s.crashed) rec.landings += 1;
        if (s.landed && !s.crashed && !s.treeLanding && !s.waterLanding && !(this.freeGuided && this.assistState && this.assistState.helped)) rec.solo = (Number(rec.solo) || 0) + 1;
        if (s.landed && !s.crashed && !s.treeLanding && !s.waterLanding) rec.seasons[s.season] = (Number(rec.seasons[s.season]) || 0) + 1;
        if (s.total > rec.best) rec.best = s.total;
        if (s.total > prevSeason) rec.seasonBest[s.season] = s.total;
        if (s.bestCombo > rec.bestChain) rec.bestChain = s.bestCombo;
        if (s.longestChain > rec.longest) rec.longest = s.longestChain;
        if (s.style && s.style.peak > rec.bestStyle) rec.bestStyle = s.style.peak;
        const cellKey = this.freeExit === 'drop' ? this.line.ghostId || 'drop' : null;
        const prevCell = cellKey ? Number(rec.cells[cellKey]) || 0 : 0;
        if (cellKey && s.total > prevCell) rec.cells[cellKey] = s.total;
        saveRecord(id, rec);
        this.record = rec;
        s.prevBest = cellKey ? prevCell : prevBest;
        s.best = cellKey ? Math.max(prevCell, s.total) : rec.best;
        s.isBest = s.total > s.prevBest && s.total > 0;
        if (cellKey) s.dropBestAll = rec.best;
        s.seasonBest = Number(rec.seasonBest[s.season]) || 0;
        s.isSeasonBest = s.total > prevSeason && s.total > 0;
        s.prevSeasonBest = prevSeason;
        s.bestChain = rec.bestChain;
        s.runs = rec.runs;
        s.guideNext = false;
        s.offerSolo = s.guideNext;
        if (s.total > 0 && this.freeExit !== 'drop') s.boards = [{ key: freeBoardKey(this.freeExit), lineId: id, metric: 'score', season: s.season, value: s.total, meta: { season: s.season } }];
      }
      this.awardPilot(s);
      s.achievements = this.unlockAchievements(s);
      s.suits = this.unlockSuits(s);
      this.noteRankSuits(s);
      this.goalTip(s);
      return s;
    }
    const id = this.line.id;
    const rec = getRecord(id);
    const practice = s.practice;
    if (practice) this.practice = false;
    rec.crashStreak = s.crashed ? (Number(rec.crashStreak) || 0) + 1 : 0;
    const prevBest = rec.best;
    const prevMedal = this.line.medalRule === 'outcome' ? rec.medal : medalFor(this.line, prevBest);
    rec.runs += 1;
    const newObjectives = [];
    let isBest = false;
    let isBestTime = false;
    if (!s.crashed && !practice) {
      rec.landings += 1;
      if (s.landed && !s.treeLanding && !s.waterLanding && !(s.guided && s.helped)) rec.solo = (Number(rec.solo) || 0) + 1;
      if (s.landed && !s.treeLanding) rec.seasons[s.season] = (Number(rec.seasons[s.season]) || 0) + 1;
      if (s.qualified !== false && s.total > rec.best) {
        rec.best = s.total;
        isBest = true;
        if (s.gates === s.gateTotal && s.splits.length === s.gateTotal) rec.splits = s.splits.slice();
      }
      if (s.qualified !== false && s.total > (Number(rec.seasonBest[s.season]) || 0)) rec.seasonBest[s.season] = s.total;
      if (s.gates === s.gateTotal && s.paceTime != null && (rec.bestTime == null || s.paceTime < rec.bestTime)) { rec.bestTime = Math.round(s.paceTime * 100) / 100; isBestTime = true; }
      for (const o of s.objectives) if (o.done && !rec.objectives[o.id]) { rec.objectives[o.id] = 1; newObjectives.push(o.id); }
    }
    const prevFar = rec.far || 0;
    if (s.gates > prevFar || (s.gates === prevFar && s.gates > 0 && s.paceTime != null && (rec.farTime == null || s.time < rec.farTime))) {
      rec.far = s.gates;
      rec.farTime = Math.round((s.time || 0) * 10) / 10;
    }
    s.far = { gates: rec.far || 0, of: s.gateTotal, isNew: s.gates > prevFar, reached: s.reached };
    const outcomeRule = this.line.medalRule === 'outcome';
    const bestMedal = outcomeRule ? (s.medal && (!rec.medal || MEDAL_RANK[s.medal] > MEDAL_RANK[rec.medal]) ? s.medal : rec.medal) : medalFor(this.line, rec.best);
    rec.medal = bestMedal;
    if (s.medal && (!rec.seasonMedal[s.season] || MEDAL_RANK[s.medal] > MEDAL_RANK[rec.seasonMedal[s.season]])) rec.seasonMedal[s.season] = s.medal;
    saveRecord(id, rec);
    this.record = rec;
    s.prevBest = prevBest;
    s.best = rec.best;
    s.isBest = isBest && s.total > 0;
    s.bestTime = rec.bestTime;
    s.isBestTime = isBestTime;
    s.bestMedal = bestMedal;
    s.newMedal = s.medal && (!prevMedal || MEDAL_RANK[s.medal] > MEDAL_RANK[prevMedal]) ? s.medal : null;
    s.newObjectives = newObjectives;
    s.objectives = s.objectives.map((o) => Object.assign({}, o, { ever: !!rec.objectives[o.id] }));
    s.runs = rec.runs;
    s.boards = practice || (s.guided && s.helped) ? [] : this.boardsFor(s);
    this.awardPilot(s);
    s.achievements = practice ? [] : this.unlockAchievements(s);
    s.suits = practice ? [] : this.unlockSuits(s);
    this.noteRankSuits(s);
    this.goalTip(s);
    s.guideNext = false;
    s.offerSolo = s.guideNext;
    s.offerGuide = !this.line.tutorial && rec.crashStreak >= 2 && !s.guideNext;
    const nx = LINE_ORDER[LINE_ORDER.indexOf(id) + 1];
    s.nextLine = nx ? { id: nx, index: lineIndex(nx), name: lineById(nx).name } : null;
    return s;
  }
}
