import * as THREE from 'three';
import { pathHit } from './flight.js';

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function wrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }

const FIELD_TXT = '-350,-546,7;-350,-534,7;-350,-507,7;-350,-231,7;-350,-201,7;-350,-192,7;-350,-117,7;-350,435,3;-347,450,5;-344,-510,7;-344,-228,7;-344,-117,7;-344,456,7;-341,-192,7;-338,-594,7;-338,-552,7;-338,-204,7;-335,-606,7;-335,-558,7;-335,-471,7;-329,-498,7;-329,-468,7;-329,-393,7;-329,210,7;-320,-603,7;-320,-255,5;-320,-144,7;-317,-531,7;-317,-258,6;-314,-267,7;-311,-507,7;-308,-546,7;-308,-486,7;-308,-24,7;-305,-537,7;-302,-273,5;-302,252,7;-299,-540,7;-299,639,7;-293,-564,7;-293,-549,7;-290,-609,7;-287,-42,7;-287,300,4;-284,-498,7;-284,-261,5;-281,-567,7;-281,-447,7;-281,-45,7;-281,636,7;-278,-579,7;-278,-456,7;-278,-48,7;-275,-594,7;-260,-387,5;-254,-396,7;-254,-390,4;-251,-366,3;-248,-669,7;-248,-576,7;-245,-603,3;-242,-588,5;-239,-666,7;-239,-606,5;-239,-414,3;-236,-588,3;-230,-93,7;-227,-390,3;-227,-90,7;-224,-87,7;-224,105,7;-221,-618,4;-221,-393,4;-218,-423,6;-218,-420,4;-215,-609,5;-215,-102,7;-212,-633,3;-209,-612,7;-206,-663,7;-206,-435,6;-206,-99,7;-206,-87,7;-203,-633,4;-203,-627,4;-203,-438,6;-200,120,7;-200,624,7;-197,594,7;-197,603,7;-194,-633,7;-194,618,7;-191,-96,7;-188,582,7;-188,591,7;-185,-648,7;-185,606,7;-179,579,7;-176,-648,7;-173,-642,7;-173,-75,7;-170,-81,7;-170,591,7;-170,609,7;-164,-120,7;-164,573,5;-164,597,7;-164,603,7;-161,372,7;-158,135,3;-155,102,7;-152,-222,7;-152,27,3;-152,561,5;-149,3,7;-149,21,3;-149,558,4;-143,-219,7;-143,138,3;-140,-300,7;-140,-174,7;-140,363,7;-140,642,7;-137,-204,5;-137,411,7;-134,-216,3;-134,90,5;-134,627,5;-131,645,7;-128,18,7;-128,87,4;-128,639,7;-125,3,6;-125,387,7;-122,135,7;-122,390,7;-119,15,3;-116,0,7;-113,-3,7;-113,627,7;-110,411,7;-110,645,4;-107,639,7;-104,636,7;-98,387,7;-98,507,7;-95,366,7;-92,12,6;-80,504,7;-77,-162,7;-74,-162,7;-53,405,7;-50,-264,4;-47,-144,7;-47,-135,7;-44,-144,6;-41,-291,7;-41,-93,6;-41,-90,7;-35,-273,7;-35,-264,7;-29,-258,3;-26,-54,6;-23,-102,3;-17,-312,4;-17,-279,7;4,552,3;7,-108,7;7,-99,5;31,111,4;34,102,3;34,639,7;43,126,3;43,177,7;43,180,4;46,117,4;46,126,6;46,213,7;49,174,5;52,84,5;55,72,3;58,162,5;61,144,3;61,159,6;61,165,4;64,189,4;67,45,5;67,60,5;73,-699,7;73,36,6;76,-696,4;79,33,7;82,27,7;88,-69,5;88,-57,4;88,-9,7;91,-69,4;91,-15,7;91,9,6;91,15,4;94,-87,7;97,-93,7;97,-48,4;97,-42,3;97,-21,7;100,-225,3;103,-132,7;103,-114,7;106,-105,4;106,-69,4;106,-15,5;109,-144,7;109,-117,7;109,-24,7;112,-129,7;115,-183,5;115,-159,7;115,-90,3;118,-180,5;118,-36,4;121,-225,7;121,-138,7;121,-135,6;121,-33,3;124,-207,5;124,-174,7;124,-51,6;127,-228,7;127,-183,7;127,-159,7;127,-69,6;130,-273,5;133,-261,7;133,-255,5;136,-264,7;136,-150,7;139,-228,3;139,-153,4;142,-255,7;142,-219,7;142,-204,7;142,-189,7;148,-177,4;187,537,7;190,546,7;199,534,7;202,546,7;208,-333,3;220,-489,3;226,-402,4;247,-282,3;268,-408,4;271,-96,4;271,324,7;277,-369,7;289,-417,3;289,-402,4;289,468,7;289,492,7;298,-306,4;298,456,7;301,-306,4;301,480,7;307,-78,4;313,-138,4;313,456,7;316,468,7;322,-135,7;325,438,7;331,453,7;331,507,7;334,423,7;340,-588,7;340,63,7;340,81,7;343,-165,7;346,-168,7;346,-15,3;346,420,7;349,-573,7;352,-564,7;355,453,7;355,474,7;355,648,7;358,-549,7;358,69,7;361,267,7;361,648,7;364,-621,7;364,-114,5;367,-522,7;367,471,7;370,444,7;370,453,7;373,-228,7;376,-228,7;379,-507,7;379,-225,7;379,-198,7;379,-195,7;379,-117,4;382,447,7;382,456,7;385,465,7;391,456,7;391,465,7;397,-555,7;400,-561,7;412,-546,7;412,-537,7;415,-564,7;421,-549,7;424,-534,7;424,-477,7;424,-189,7;424,438,7;424,468,7;424,612,7;427,-609,7;427,-486,7;427,456,7;430,-618,7;430,-594,7;436,-624,7;436,-492,7;439,-603,7;439,-597,7;439,-318,7;439,-312,7;439,408,7;439,447,7;442,-501,7;442,231,7;442,246,7;442,432,7;442,456,7;442,468,7;445,-648,7;451,-471,7;454,-633,7;454,-603,7;454,-249,7;454,237,7;454,246,7;457,-630,5;457,-579,7;457,432,7;457,456,7;457,474,7;460,-570,7;460,-498,7;460,-495,7;460,441,7;466,-489,7;469,-627,7;469,-516,7;469,-345,7;469,-177,3;469,441,7;469,456,7;472,-633,4;472,-243,7;472,207,7;472,474,7;472,480,7;475,-240,7;475,432,7;481,-258,7;487,-489,7;487,-144,7;487,441,7;487,459,7;487,471,7;487,594,7;493,-552,6;493,201,7;496,-333,7;499,-216,7;499,201,7;499,441,7;502,-615,7;508,-627,7;508,183,7;511,-351,7;517,-381,7;517,-255,7;517,171,7;520,189,7;520,195,7;523,-258,4;526,-258,7;526,-255,7;526,180,7;529,-648,7;529,-234,7;529,174,7;532,-531,4;532,-390,6;535,-627,7;535,606,7;538,-309,6;541,-636,7;541,-627,7;541,-312,5;541,-204,7;544,615,7;550,-369,7;550,-183,7;550,-180,7;550,606,7';
const ZONE_OPEN = 60;
export const GAPS = {
  wire: { name: 'UNDER THE WIRE', pts: 260, style: 9 },
  bridge: { name: 'UNDER THE BRIDGE', pts: 280, style: 10 },
  trees: { name: 'TREE GAP', pts: 200, style: 8 },
  chalets: { name: 'CHALET GAP', pts: 240, style: 9 },
  roof: { name: 'ROOF SKIM', pts: 140, style: 6 },
  spray: { name: 'THROUGH THE SPRAY', pts: 300, style: 10 },
  notch: { name: 'RIDGE NOTCH', pts: 220, style: 8 }
};
const GAP_POI = { wire: 'wire', spray: 'fall' };
export const ESC = { headings: [0, -0.5, 0.5, -1, 1, -1.6, 1.6, -2.4, 2.4], horizon: 4, step: 0.5, clear: 6, glide: 2.0, pullMax: 25, pullK: 0.3, turnRate: 0.9, turnSink: 4, flyGlide: 1.6, flySpeed: 22, flyTime: 2.5, graceEta: 2, urgentEta: 2 };

export function escapeCheck(H, f) {
  const hv = Math.hypot(f.vel.x, f.vel.z);
  const v = Math.hypot(f.vel.x, f.vel.y, f.vel.z);
  const sink = Math.max(1, -f.vel.y);
  const G = hv > 5 ? Math.max(ESC.glide, Math.min(3.2, hv / sink)) : 0.6;
  const spd = Math.max(hv, 8);
  const pull = Math.min(ESC.pullMax, (v * v) / 19.62 * ESC.pullK);
  let bestMin = -Infinity, bestEta = 0;
  for (const dh of ESC.headings) {
    const tt = Math.abs(dh) / ESC.turnRate;
    let x = f.pos.x, z = f.pos.z, minC = Infinity, eta = Infinity;
    for (let t = ESC.step; t <= ESC.horizon + 1e-6; t += ESC.step) {
      const h = f.heading + dh * Math.min(1, t / Math.max(0.01, tt));
      x -= Math.sin(h) * spd * ESC.step;
      z -= Math.cos(h) * spd * ESC.step;
      const y = f.pos.y - (spd * t) / G - Math.abs(dh) * ESC.turnSink * Math.min(1, t / 1.5) + pull * Math.min(1, t / 2) * (Math.abs(dh) < 0.6 ? 1 : 0.5);
      const c = y - H(x, z);
      if (c < minC) minC = c;
      if (c < ESC.clear && eta === Infinity) eta = t;
    }
    if (minC >= ESC.clear) return { ok: true, min: Math.round(minC), eta: Infinity, heading: dh };
    if (minC > bestMin) { bestMin = minC; bestEta = eta; }
  }
  return { ok: false, min: Math.round(bestMin), eta: bestEta };
}

export const WALL = { prox: 16, above: 75, contact: 3, side: 25, rise: 25, cool: 4 };
export const GAP = { poiOverlap: 3, every: 0.1, fresh: 12, cool: 1.5, cell: 40, stale: 0.25, chargeFresh: 1.4, chargeStale: 0.3, styleStale: 1 };
export const FIELDS = FIELD_TXT.split(';').map((t) => { const v = t.split(',').map(Number); return { x: v[0] * 10, z: v[1] * 10, open: v[2] * 10 }; });

export const STYLE_RANKS = [
  { at: 0, label: 'CRUISE' },
  { at: 20, label: 'SMOOTH' },
  { at: 40, label: 'SHARP' },
  { at: 60, label: 'WILD' },
  { at: 80, label: 'LEGEND' }
];
export const FLOW = { secs: 12, mult: 2, after: 55 };
const STYLE = { trickFresh: 16, trickRepeat: 2, combo: 12, close: 10, prox: 9, poi: 20, challenge: 16, speed: 2.5, idle: 1.6, decay: 7, lost: 0.4 };

export const POI_PTS = { fall: 200, wire: 300, over: 150, wall: 150, low: 120 };
const FIRST_MULT = 1;
const DISCOVER_PTS = 0;

export const POIS = [
  { id: 'staubbach-mist', name: 'Staubbach Falls', kind: 'fall', fall: 'staubbach', x: 744, z: -2931, dx: 1, dz: 0.02, text: 'Fly through the mist' },
  { id: 'muerrenbach-mist', name: 'Mürrenbach Falls', kind: 'fall', fall: 'muerrenbach', x: 40, z: 866, dx: 0.93, dz: 0.36, text: 'Fly through the spray' },
  { id: 'spissbach-mist', name: 'Spissbach Falls', kind: 'fall', fall: 'spissbach', x: 641, z: -2195, dx: 0.89, dz: -0.45, text: 'Fly through the spray' },
  { id: 'buchenbach-mist', name: 'Buchenbach Falls', kind: 'fall', fall: 'buchenbach', x: 762, z: -1960, dx: 1, dz: 0.08, text: 'Fly through the spray' },
  { id: 'hasenbach-mist', name: 'Hasenbach Falls', kind: 'fall', fall: 'hasenbach', x: 1745, z: -1970, dx: -1, dz: 0.04, text: 'Fly through the spray' },
  { id: 'mattenbach-mist', name: 'Mattenbach Falls', kind: 'fall', fall: 'mattenbach', x: 1282, z: 1910, dx: -1, dz: 0, text: 'Fly through the spray' },
  { id: 'staldenbach-mist', name: 'Staldenbach Falls', kind: 'fall', fall: 'staldenbach', x: 1382, z: 2276, dx: -0.94, dz: 0.34, text: 'Fly through the spray' },
  { id: 'sefinen-mist', name: 'Sefinen Falls', kind: 'fall', fall: 'sefinen', x: 136, z: 2226, dx: 1, dz: 0, text: 'Fly through the spray' },
  { id: 'truemmelbach-gorge', name: 'Trümmelbach Falls', kind: 'fall', fall: 'truemmelbach', x: 1424, z: -509, dx: -0.98, dz: -0.17, text: 'Fly past the gorge mouth', near: 60 },
  { id: 'maettlibach-mist', name: 'Mättlibach Falls', kind: 'fall', fall: 'maettlibach', x: 1728, z: -3636, dx: -0.9, dz: -0.42, text: 'Fly through the spray' },
  { id: 'gryfenbach-mist', name: 'Gryfenbach Falls', kind: 'fall', fall: 'gryfenbach', x: 584, z: -3470, dx: 1, dz: 0, text: 'Fly through the spray' },
  { id: 'stechelberg-cable', name: 'Stechelberg cable car', kind: 'wire', sag: 0.034, spans: [[-58.81, 1360.45, 1733.8, 503.8, 874.88, 927.08]], text: 'Fly under the rope' },
  { id: 'gimmelwald-cable', name: 'Gimmelwald cable car', kind: 'wire', sag: 0.03, spans: [[-247.87, 1591.84, 917.4, -170.53, 1462.02, 1445.14], [-170.53, 1462.02, 1445.14, -120.52, 1370.21, 1797.48]], text: 'Fly under the rope' },
  { id: 'grutschalp-cable', name: 'Grütschalp cable car', kind: 'wire', sag: 0.03, spans: [[-292.98, 1484.3, -3698.94, 29.67, 1312.21, -3764.58], [29.67, 1312.21, -3764.58, 607.35, 974.17, -3880.7], [607.35, 974.17, -3880.7, 852.6, 839.3, -3929.39]], text: 'Fly under the rope' },
  { id: 'murren-roofs', name: 'Mürren', kind: 'over', x: -150, z: 420, r: 260, agl: 60, text: 'Skim the rooftops' },
  { id: 'gimmelwald-roofs', name: 'Gimmelwald', kind: 'over', x: -250, z: 1950, r: 170, agl: 50, text: 'Skim the rooftops' },
  { id: 'lauterbrunnen-street', name: 'Lauterbrunnen', kind: 'over', x: 1000, z: -3450, r: 300, agl: 35, text: 'Fly low down the main street' },
  { id: 'stechelberg-roofs', name: 'Stechelberg', kind: 'over', x: 600, z: 2150, r: 200, agl: 40, text: 'Skim the rooftops' },
  { id: 'wengen-roofs', name: 'Wengen', kind: 'over', x: 2100, z: -4600, r: 330, agl: 50, text: 'Skim the rooftops' },
  { id: 'murren-wall', name: 'Mürren wall', kind: 'wall', line: [[174, 800], [139, 1000], [114, 1200], [142, 1400], [150, 1570]], w: 150, near: 35, secs: 4, text: 'Ride the wall within 35 m for 4 s' },
  { id: 'staubbach-wall', name: 'Staubbach wall', kind: 'wall', line: [[730, -1440], [805, -1680], [850, -1940], [745, -2200], [840, -2420]], w: 170, near: 35, secs: 4, text: 'Ride the wall within 35 m for 4 s' },
  { id: 'wengen-wall', name: 'Wengen wall', kind: 'wall', line: [[1680, -900], [1582, -1250], [1674, -1600], [1648, -1950]], w: 160, near: 35, secs: 4, text: 'Ride the wall within 35 m for 4 s' },
  { id: 'schwarzmonch-face', name: 'Schwarzmönch face', kind: 'wall', line: [[1266, 1000], [1247, 1250], [1179, 1500], [1025, 1760]], w: 180, near: 35, secs: 4, text: 'Ride the face within 35 m for 4 s' },
  { id: 'sefinen-gorge', name: 'Sefinen gorge', kind: 'wall', line: [[-200, 2545], [20, 2480], [170, 2400], [370, 2200]], w: 140, near: 40, secs: 3, text: 'Thread the gorge within 40 m for 3 s' },
  { id: 'valley-floor', name: 'Valley floor', kind: 'low', line: [[1050, -3300], [1150, -2600], [1300, -1800], [1300, -1000], [1000, -200], [700, 500], [500, 1200], [450, 1800], [650, 2200]], w: 260, agl: 25, secs: 5, text: 'Race the meadows under 25 m for 5 s' }
];

const KIND_ICON = { fall: 'falls', wire: 'cable', over: 'village', wall: 'wall', low: 'meadow' };

export const ROUTES = [
  { id: 'murren-line', exit: 'murren-wall', name: 'Mürrenbach line', blurb: 'Along the wall, over the Mürrenbach falls, down to the valley floor.', par: 40, rings: [[174, 1371, 800, 26], [100, 1334, 892, 26], [140, 1241, 1150, 26], [250, 1187, 1290, 26], [430, 1113, 1480, 26]] },
  { id: 'schwarzmonch-carve', exit: 'schwarzmonch', name: 'Schwarzmönch carve', blurb: 'The whole face, then out over the Mattenbach falls.', par: 45, rings: [[1361, 1842, 854, 26], [1266, 1784, 1000, 26], [1247, 1711, 1250, 26], [1179, 1633, 1500, 26], [1160, 1508, 1880, 26]] },
  { id: 'three-falls', exit: 'staubbach-wall', name: 'Three falls', blurb: 'Buchenbach, Spissbach and the Staubbach mist in one run north.', par: 63, rings: [[730, 1463, -1440, 26], [810, 1376, -1700, 26], [850, 1287, -1960, 26], [780, 1179, -2250, 26], [820, 1049, -2600, 26], [850, 927, -2930, 26]] },
  { id: 'hasenbach-run', exit: 'wengen-wall', name: 'Hasenbach run', blurb: 'Past the Hasenbach falls and out across the meadows.', par: 45, rings: [[1560, 1218, -1650, 26], [1640, 1115, -1960, 26], [1480, 1013, -2250, 26], [1320, 897, -2560, 26]] },
  { id: 'cable-country', exit: 'gimmelwald-wall', name: 'Cable country', blurb: 'Out over the Stechelberg cable car and down the valley.', par: 31, rings: [[200, 1167, 1200, 26], [260, 1121, 1320, 26], [420, 1054, 1480, 26], [540, 974, 1720, 26]] },
  { id: 'into-the-mist', exit: 'staubbach-falls', name: 'Into the mist', blurb: 'A hard left straight back into the Staubbach spray.', par: 20, rings: [[900, 1040, -2860, 26], [980, 989, -2990, 26], [890, 939, -2960, 26]] },
  { id: 'trummelbach-traverse', exit: 'jungfrau-shoulder', name: 'Trümmelbach traverse', blurb: 'Over the Trümmelbach gorge and down the Wengen wall.', par: 71, rings: [[1560, 1747, -200, 26], [1430, 1640, -480, 26], [1620, 1472, -900, 26], [1600, 1341, -1250, 26], [1660, 1192, -1650, 26]] },
  { id: 'sefinen-dive', exit: 'sefinen-rim', name: 'Sefinen dive', blurb: 'Down the gorge and out over the Sefinen falls.', par: 43, rings: [[-200, 1431, 2545, 26], [20, 1355, 2480, 26], [200, 1252, 2240, 26], [420, 1167, 2150, 26]] }
];
export const ROUTE_PTS = { ring: 60, finish: 300, best: 200 };
const ROUTE_KEY = 'wl.route1';

export function routeBests() { return readJson(ROUTE_KEY); }

const CH = {
  ring: { pts: [150, 200, 260], secs: 9 },
  skim: { pts: [220, 300, 380], secs: 8 },
  hold: { pts: [200, 300, 420], secs: 10 },
  trees: { pts: [200, 280, 360], secs: 10 },
  speed: { pts: [150, 200, 260], secs: 9 },
  float: { pts: [120, 160, 200], secs: 10 },
  roll: { pts: [150, 250, 350], secs: 10 },
  flip: { pts: [220, 300, 380], secs: 10 },
  climb: { pts: [150, 200, 260], secs: 8 },
  close: { pts: [200, 280, 360], secs: 10 },
  chain: { pts: [200, 300, 400], secs: 14 },
  poi: { pts: [200, 250, 300], secs: 30 },
  low: { pts: [200, 260, 320], secs: 10 }
};
const SPAWN = { first: 0.8, coolDone: 1.2, coolFail: 2.0, exitTime: 3.5, scan: 0.2, discoverAfter: 2, discoverGap: 1.5 };
const DISCOVER_R = { fall: 320, wire: 220, over: 150, wall: 0, low: 0 };

const PRESS = {
  float: ['Space'],
  roll: ['Shift', 'A / D'],
  flip: ['Shift', 'W / S'],
  speed: ['Shift'],
  climb: ['S'],
  skim: ['W'],
  ring: ['A / D'],
  hold: ['S', 'W'],
  trees: ['W'],
  close: ['A / D'],
  chain: ['Shift', 'A / D'],
  poi: ['A / D'],
  low: ['W']
};

const POI_KEY = 'wl.poi1';
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
};
function readJson(k) { try { const v = JSON.parse(store.get(k) || 'null'); return v && typeof v === 'object' ? v : {}; } catch (_) { return {}; } }

export function poiState() {
  const got = readJson(POI_KEY);
  return POIS.map((p) => ({ id: p.id, name: p.name, kind: p.kind, text: p.text, found: !!(got[p.id] && got[p.id].found), done: Number(got[p.id] && got[p.id].done) || 0 }));
}

function segDist(px, pz, ax, az, bx, bz) {
  const ux = bx - ax, uz = bz - az;
  const L2 = ux * ux + uz * uz;
  const s = L2 > 0 ? clamp(((px - ax) * ux + (pz - az) * uz) / L2, 0, 1) : 0;
  const cx = ax + ux * s, cz = az + uz * s;
  return { d: Math.hypot(px - cx, pz - cz), x: cx, z: cz, s };
}

function lineDist(line, px, pz) {
  let best = { d: Infinity, x: 0, z: 0 };
  for (let i = 0; i < line.length - 1; i++) {
    const r = segDist(px, pz, line[i][0], line[i][1], line[i + 1][0], line[i + 1][1]);
    if (r.d < best.d) best = r;
  }
  return best;
}

function ropeY(sp, sag, t) {
  const L = Math.hypot(sp[3] - sp[0], sp[5] - sp[2]);
  return sp[1] + (sp[4] - sp[1]) * t - 4 * sag * L * t * (1 - t);
}

function passLabel(p, how) {
  if (p.kind === 'fall') return p.near ? 'PAST ' + p.name.toUpperCase() : 'THROUGH THE MIST';
  if (p.kind === 'wire') return 'UNDER THE CABLE CAR';
  if (p.kind === 'over') return 'OVER ' + p.name.toUpperCase();
  if (p.kind === 'low') return 'VALLEY FLOOR RUN';
  return (p.kind === 'wall' && /gorge/i.test(p.name) ? 'THROUGH THE ' : 'ALONG THE ') + p.name.toUpperCase();
}

export function rankOf(v) {
  let r = 0;
  for (let i = 0; i < STYLE_RANKS.length; i++) if (v >= STYLE_RANKS[i].at) r = i;
  return r;
}

export function createFreeFlight(opts = {}) {
  const scene = opts.scene || null;
  const terrain = opts.terrain || null;
  const emit = typeof opts.emit === 'function' ? opts.emit : () => {};
  const feed = typeof opts.feed === 'function' ? opts.feed : () => {};
  const scoreFn = typeof opts.score === 'function' ? opts.score : () => 0;
  const comboFn = typeof opts.combo === 'function' ? opts.combo : () => null;
  let queue = [];
  const out = (e) => { queue.push(e); if (queue.length > 48) queue.shift(); };
  const H = (x, z) => (terrain && terrain.getHeight ? terrain.getHeight(x, z) : 0);
  const rnd = typeof opts.random === 'function' ? opts.random : Math.random;
  let fallsFn = null;
  let chainFn = null;
  let treeClrFn = null;
  let varietyFn = null;
  let treesFn = null;
  let surfaceFn = null;

  const group = scene ? new THREE.Group() : null;
  let ring = null;
  let ringMat = null;
  const routeMats = {};
  const routeMeshes = [];
  let torus = null;
  function fadeMat(color, opacity) {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity, toneMapped: false, depthWrite: false });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vCamD;').replace('#include <project_vertex>', '#include <project_vertex>\nvCamD = -mvPosition.z;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCamD;').replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a *= smoothstep(4.0, 14.0, vCamD);');
    };
    m.customProgramCacheKey = () => 'freeflight-ring';
    return m;
  }
  if (group) {
    group.name = 'freeflight';
    ringMat = fadeMat(0xff6b14, 0.95);
    routeMats.next = fadeMat(0x9fe8ff, 0.85);
    routeMats.later = fadeMat(0xffffff, 0.22);
    routeMats.gate = fadeMat(0xffd27a, 0.85);
    torus = new THREE.TorusGeometry(1, 0.07, 8, 48);
    ring = new THREE.Mesh(torus, ringMat);
    ring.visible = false;
    ring.renderOrder = 2;
    ring.frustumCulled = false;
    group.add(ring);
    group.visible = false;
    scene.add(group);
  }

  const S = {
    on: false,
    exit: null,
    t: 0,
    flyT: 0,
    challenge: null,
    nextId: 1,
    cool: SPAWN.first,
    lastKind: null,
    kinds: [],
    done: 0,
    failed: 0,
    offered: 0,
    pts: { poi: 0, chal: 0 },
    poiRun: {},
    poiProg: {},
    wireSide: {},
    found: [],
    newFound: [],
    completed: [],
    firsts: 0,
    markers: [],
    markerT: 0,
    scanT: 0,
    nearList: [],
    style: 0,
    styleRank: 0,
    stylePeak: 0,
    styleIdle: 0,
    flowOn: false,
    flowT: 0,
    flowCount: 0,
    prevPos: new THREE.Vector3(),
    hasPrev: false,
    lull: 0,
    lullMax: 0,
    lullSum: 0,
    events: 0,
    fastT: 0,
    firstAt: null,
    legacy: false,
    teach: true,
    discT: -10,
    spot: null,
    zone: null,
    zoneT: 0,
    cue: null,
    cueT: 0,
    gapT: 0,
    gapOn: {},
    gapAt: {},
    gapCool: {},
    gapPlaces: {},
    gapList: [],
    poiKindT: {},
    wall: null,
    wallT: 0,
    wallAt: -99,
    wallProx: Infinity,
    esc: null,
    escT: 0,
    route: null,
    busyLull: 0,
    busyLullMax: 0
  };

  let poiCache = null;
  let fallCache = null;
  let listCache = null;
  let listAt = -1;
  function poiStore() { if (!poiCache) poiCache = readJson(POI_KEY); return poiCache; }

  function persistPoi(id, what) {
    const got = readJson(POI_KEY);
    const e = got[id] && typeof got[id] === 'object' ? got[id] : {};
    let fresh = false;
    if (what === 'found' && !e.found) { e.found = Date.now(); fresh = true; }
    if (what === 'done') { fresh = !e.done; e.done = (Number(e.done) || 0) + 1; if (!e.found) e.found = Date.now(); }
    got[id] = e;
    store.set(POI_KEY, JSON.stringify(got));
    poiCache = got;
    listCache = null;
    return fresh;
  }

  function knownPoi(id) {
    return poiStore()[id] || null;
  }

  function fallGeom(p) {
    let list = fallCache;
    if (!list) { try { list = fallsFn ? fallsFn() : null; } catch (_) { list = null; } fallCache = list || []; }
    if (Array.isArray(list)) {
      for (const f of list) {
        if (!f || f.id !== p.fall || !f.base || !f.top) continue;
        return { tx: f.top.x, tz: f.top.z, ty: f.top.y, bx: f.base.x, bz: f.base.z, by: f.base.y, w: Number.isFinite(f.width) ? f.width : 20, flow: Number.isFinite(f.flow) ? f.flow : 1 };
      }
    }
    if (!p._g) {
      const top = H(p.x, p.z);
      let bx = p.x, bz = p.z, by = top;
      for (let d = 5; d <= 200; d += 5) {
        const h = H(p.x + p.dx * d, p.z + p.dz * d);
        const h2 = H(p.x + p.dx * (d + 10), p.z + p.dz * (d + 10));
        if (h < by) { by = h; bx = p.x + p.dx * d; bz = p.z + p.dz * d; }
        if (top - h > 40 && (h - h2) / 10 < 0.4) break;
      }
      p._g = { tx: p.x + p.dx * 8, tz: p.z + p.dz * 8, ty: top, bx, bz, by, w: 20, flow: 1 };
    }
    return p._g;
  }

  function poiAnchor(p, f) {
    if (p.kind === 'fall') { const g = fallGeom(p); return { x: (g.tx + g.bx) / 2, y: (g.ty + g.by) / 2, z: (g.tz + g.bz) / 2 }; }
    if (p.kind === 'wire') {
      let best = null;
      for (const sp of p.spans) {
        const r = segDist(f.pos.x, f.pos.z, sp[0], sp[2], sp[3], sp[5]);
        const t = clamp(r.s, 0.15, 0.85);
        const x = sp[0] + (sp[3] - sp[0]) * t, z = sp[2] + (sp[5] - sp[2]) * t;
        const d = Math.hypot(x - f.pos.x, z - f.pos.z);
        if (!best || d < best.d) best = { d, x, z, y: Math.max(H(x, z) + 10, ropeY(sp, p.sag, t) - 25) };
      }
      return best;
    }
    if (p.kind === 'over') return { x: p.x, y: H(p.x, p.z) + p.agl * 0.5, z: p.z };
    const r = lineDist(p.line, f.pos.x, f.pos.z);
    return { x: r.x, y: H(r.x, r.z) + (p.kind === 'low' ? p.agl * 0.5 : 30), z: r.z };
  }

  function poiDist(p, f) {
    if (p.kind === 'fall') { const g = fallGeom(p); return segDist(f.pos.x, f.pos.z, g.tx, g.tz, g.bx, g.bz).d; }
    if (p.kind === 'wire') { let d = Infinity; for (const sp of p.spans) d = Math.min(d, segDist(f.pos.x, f.pos.z, sp[0], sp[2], sp[3], sp[5]).d); return d; }
    if (p.kind === 'over') return Math.max(0, Math.hypot(f.pos.x - p.x, f.pos.z - p.z) - p.r);
    return Math.max(0, lineDist(p.line, f.pos.x, f.pos.z).d - p.w);
  }

  function discover(p) {
    if (S.found.includes(p.id)) return;
    S.found.push(p.id);
    const fresh = persistPoi(p.id, 'found');
    if (fresh) {
      S.newFound.push(p.id);
      if (DISCOVER_PTS > 0) feed('poi', DISCOVER_PTS, 0.5);
      gainStyle(STYLE.poi * 0.4);
    }
    S.discT = S.t;
    emit({ type: 'poi-discover', id: p.id, name: p.name, kind: p.kind, icon: KIND_ICON[p.kind], text: p.text, fresh, pts: fresh ? DISCOVER_PTS : 0 });
    out({ type: 'discover', id: p.id, name: p.name, kind: KIND_ICON[p.kind], sub: p.text, pts: fresh ? DISCOVER_PTS : 0, fresh });
  }

  function completePoi(p, how) {
    if (S.poiRun[p.id]) return;
    S.poiRun[p.id] = true;
    if (!S.found.includes(p.id)) discover(p);
    const fresh = persistPoi(p.id, 'done');
    const base = POI_PTS[p.kind] || 250;
    const pts = base * (fresh ? FIRST_MULT : 1);
    if (fresh) S.firsts++;
    S.completed.push(p.id);
    S.pts.poi += pts;
    S.poiKindT[p.kind] = S.t;
    feed('poi', pts, 2);
    gainStyle(STYLE.poi);
    noteEvent();
    emit({ type: 'poi', id: p.id, name: p.name, kind: p.kind, icon: KIND_ICON[p.kind], text: p.text, how: how || p.text, label: passLabel(p, how), pts, first: fresh });
    out({ type: 'pass', id: p.id, name: p.name, kind: KIND_ICON[p.kind], label: passLabel(p, how), pts, first: fresh });
    const c = S.challenge;
    if (c && c.kind === 'poi' && c.poi === p.id) finishChallenge(true);
  }

  function checkPoi(p, f, dt) {
    if (S.poiRun[p.id]) return;
    const prog = S.poiProg[p.id] || (S.poiProg[p.id] = { t: 0, out: 0 });
    const v = f.vel.length();
    if (p.kind === 'fall') {
      const g = fallGeom(p);
      const r = segDist(f.pos.x, f.pos.z, g.tx, g.tz, g.bx, g.bz);
      const reach = p.near || 22 + g.w * 0.5;
      if (r.d < reach && f.pos.y < g.ty + 15 && f.pos.y > g.by + 8 && v > 15) completePoi(p, 'through the ' + (p.near ? 'gorge mouth' : 'mist'));
      return;
    }
    if (p.kind === 'wire') {
      p.spans.forEach((sp, i) => {
        const key = p.id + ':' + i;
        const ux = sp[3] - sp[0], uz = sp[5] - sp[2];
        const side = ux * (f.pos.z - sp[2]) - uz * (f.pos.x - sp[0]);
        const prev = S.wireSide[key];
        S.wireSide[key] = side;
        if (prev == null || Math.sign(prev) === Math.sign(side) || side === 0) return;
        const L2 = ux * ux + uz * uz;
        const t = ((f.pos.x - sp[0]) * ux + (f.pos.z - sp[2]) * uz) / L2;
        if (t < 0.04 || t > 0.96) return;
        const ry = ropeY(sp, p.sag, t);
        if (f.pos.y < ry - 6 && f.pos.y > H(f.pos.x, f.pos.z) + 1) completePoi(p, 'under the rope');
      });
      return;
    }
    if (p.kind === 'over') {
      const d = Math.hypot(f.pos.x - p.x, f.pos.z - p.z);
      const agl = f.pos.y - H(f.pos.x, f.pos.z);
      if (d < p.r && agl < p.agl && agl > 0 && v > 20) prog.t += dt; else prog.t = Math.max(0, prog.t - dt * 0.5);
      prog.need = 1.0;
      if (prog.t >= 1.0) completePoi(p, p.text.toLowerCase());
      return;
    }
    const r = lineDist(p.line, f.pos.x, f.pos.z);
    const inside = r.d < p.w;
    let ok = false;
    if (p.kind === 'wall') ok = inside && Number.isFinite(f.proximity) && f.proximity < p.near && v > 22;
    else ok = inside && (f.pos.y - H(f.pos.x, f.pos.z)) < p.agl && v > 22;
    if (ok) { prog.t += dt; prog.out = 0; } else { prog.out += dt; if (prog.out > (p.kind === 'wall' ? 1.2 : 0.5)) prog.t = 0; }
    prog.need = p.secs;
    if (prog.t >= p.secs) completePoi(p, p.text.toLowerCase());
  }

  function gainStyle(x) {
    if (S.flowOn) return;
    S.style = clamp(S.style + x, 0, 100);
    S.styleIdle = 0;
    if (S.style > S.stylePeak) S.stylePeak = S.style;
  }

  function noteEvent() {
    S.events++;
  }

  function updateStyle(f, dt) {
    if (S.flowOn) {
      S.flowT += dt;
      S.style = 100;
      if (S.flowT >= FLOW.secs) {
        S.flowOn = false;
        S.style = FLOW.after;
        emit({ type: 'flow', on: false, t: S.t });
        out({ type: 'flow', on: false });
      }
    } else {
      S.styleIdle += dt;
      const kmh = f.vel.length() * 3.6;
      if (kmh > 200) S.style = clamp(S.style + STYLE.speed * dt * clamp((kmh - 200) / 40, 0, 1.5), 0, 100);
      if (S.styleIdle > STYLE.idle) S.style = Math.max(0, S.style - STYLE.decay * dt * (S.styleIdle > 4 ? 1.6 : 1));
      if (S.style >= 100) {
        S.flowOn = true;
        S.flowT = 0;
        S.flowCount++;
        emit({ type: 'flow', on: true, secs: FLOW.secs, mult: FLOW.mult, t: S.t });
        out({ type: 'flow', on: true, secs: FLOW.secs, mult: FLOW.mult });
      }
    }
    if (S.style > S.stylePeak) S.stylePeak = S.style;
    const r = rankOf(S.style);
    if (r !== S.styleRank) {
      const up = r > S.styleRank;
      S.styleRank = r;
      if (up && r >= 2) { emit({ type: 'style-rank', rank: r, label: STYLE_RANKS[r].label, t: S.t }); out({ type: 'style', level: r, name: STYLE_RANKS[r].label }); }
    }
  }

  function makeChallenge(kind, extra) {
    const tier = Math.min(2, Math.floor(S.done / 3));
    const def = CH[kind];
    const c = Object.assign({ id: S.nextId++, kind, tier, pts: def.pts[tier], limit: def.secs, t: 0, progress: 0, state: 'on', target: null, keys: PRESS[kind] || [], text: '' }, extra || {});
    return c;
  }

  function clearPath(f, x, y, z, minClr) {
    for (let i = 1; i <= 8; i++) {
      const k = i / 8;
      const px = f.pos.x + (x - f.pos.x) * k, py = f.pos.y + (y - f.pos.y) * k, pz = f.pos.z + (z - f.pos.z) * k;
      if (py - H(px, pz) < minClr) return false;
    }
    return true;
  }

  function ringSpot(f, skim) {
    const v = f.vel;
    const hv = Math.hypot(v.x, v.z);
    if (hv < 18) return null;
    const fx = v.x / hv, fz = v.z / hv;
    const rx = -fz, rz = fx;
    const lead = skim ? 4.5 : 5.5;
    const dist = Math.max(hv, 38) * lead;
    const base = { x: f.pos.x + fx * dist, y: f.pos.y - dist / 2.4, z: f.pos.z + fz * dist };
    let best = null;
    const lats = skim ? [-70, -50, -30, -15, 0, 15, 30, 50, 70] : [-45, -25, 25, 45, 0];
    const drops = skim ? [0, -10, -20, -30, -45] : [0, -10, -20];
    for (const L of lats) {
      for (const dy of drops) {
        const x = base.x + rx * L, z = base.z + rz * L;
        const g = H(x, z);
        let y = base.y + dy;
        if (skim) {
          const clr = y - g;
          if (clr < 8 || clr > 18) { const yy = g + 12; if (Math.abs(yy - base.y) > 50) continue; y = yy; }
        } else if (y - g < 28) continue;
        const hd = Math.hypot(x - f.pos.x, z - f.pos.z);
        const slope = (f.pos.y - y) / Math.max(1, hd);
        if (slope < -0.02 || slope > 0.85) continue;
        if (!clearPath(f, x, y, z, skim ? 5 : 12)) continue;
        if (skim) {
          let wall = Infinity;
          for (const a of [0, 1.57, 3.14, 4.71]) { const gx = H(x + Math.cos(a) * 18, z + Math.sin(a) * 18); wall = Math.min(wall, y - gx); }
          if (wall > 14) continue;
        }
        const score = Math.abs(L) * 0.02 + (skim ? Math.abs(y - g - 12) * 0.1 : 0) + Math.abs(dy) * 0.01 + rnd() * 0.2;
        if (!best || score < best.score) best = { x, y, z, score, nx: fx, nz: fz, ny: (y - f.pos.y) / Math.max(1, Math.hypot(x - f.pos.x, y - f.pos.y, z - f.pos.z)) };
      }
    }
    return best;
  }

  function poiAhead(f) {
    const hv = Math.hypot(f.vel.x, f.vel.z);
    if (hv < 15) return null;
    let best = null;
    for (const p of POIS) {
      if (S.poiRun[p.id]) continue;
      const a = poiAnchor(p, f);
      if (!a) continue;
      const dx = a.x - f.pos.x, dz = a.z - f.pos.z, d = Math.hypot(dx, dz);
      if (d < 150 || d > 1300) continue;
      const ang = Math.abs(wrap(Math.atan2(-dx, -dz) - f.heading));
      if (ang > 1.1) continue;
      const need = (f.pos.y - a.y) / d;
      if (need < 0.12) continue;
      const sc = d / 400 + ang;
      if (!best || sc < best.sc) best = { p, a, d, sc };
    }
    return best;
  }

  function pick(f, ctx, force) {
    const agl = f.agl;
    const v = f.vel.length();
    const kmh = v * 3.6;
    const prox = Number.isFinite(f.proximity) ? f.proximity : Infinity;
    const ahead = f.ahead && f.ahead.t > 0 && f.ahead.t < 4;
    const tier = Math.min(2, Math.floor(S.done / 3));
    const hv0 = Math.hypot(f.vel.x, f.vel.z);
    const settled = !!f.start || hv0 / Math.max(1, -f.vel.y) > 1.6;
    const cands = [];
    const add = (kind, w, make) => { if (w > 0 && (force ? kind === force : kind !== S.lastKind)) cands.push({ kind, w, make }); };
    if (S.teach && S.offered === 0 && agl > 80 && !ahead) {
      add('roll', 6, () => makeChallenge('roll', { text: 'Barrel roll', need: 'barrel-roll', keys: PRESS.roll }));
    }
    if (prox < 45 && v > 25) {
      const h = [20, 15, 10][tier], secs = [3, 4, 5][tier];
      add('hold', 3, () => makeChallenge('hold', { text: 'Hold under ' + h + ' m for ' + secs + ' s', h, need: secs }));
    }
    const routing = !!(S.route && S.route.state === 'on');
    const homing = homingNow(f);
    if (homing) {
      if (agl > 70 && !ahead) add('roll', 1.5, () => makeChallenge('roll', { text: 'Barrel roll', need: 'barrel-roll' }));
      if (agl > 60) add('float', 1.4, () => makeChallenge('float', { text: 'Spread wide: hold Space for 3 s', need: 3 }));
      if ('yawBody' in f && agl > 130 && !ahead) add('flip', 1, () => makeChallenge('flip', { text: 'Flip: tap Shift + W or Shift + S', need: 'flip' }));
      if (agl > 110 && !ahead) add('chain', 0.8, () => makeChallenge('chain', { text: 'Chain ' + [2, 2, 3][tier] + ' different tricks', need: [2, 2, 3][tier] }));
      if (!cands.length) return null;
      let sumH = 0; for (const c of cands) sumH += c.w;
      let rh = rnd() * sumH; for (const c of cands) { rh -= c.w; if (rh <= 0) return c.make(); }
      return cands[cands.length - 1].make();
    }
    if (settled && !routing && agl < 260 && v > 25) {
      const spot = ringSpot(f, true);
      if (spot) add('skim', 3.2, () => makeChallenge('skim', { text: 'Skim the ledge: through the ring', target: { x: spot.x, y: spot.y, z: spot.z, r: [18, 15, 12][tier], nx: spot.nx, ny: spot.ny, nz: spot.nz } }));
    }
    if (settled && !routing && agl > 60) {
      const spot = ringSpot(f, false);
      if (spot) add('ring', 1.8, () => makeChallenge('ring', { text: 'Hit the ring', target: { x: spot.x, y: spot.y, z: spot.z, r: [20, 16, 13][tier], nx: spot.nx, ny: spot.ny, nz: spot.nz } }));
    }
    const tc = treeClrFn ? treeClrFn() : Infinity;
    if (tc < 50) {
      const h = [15, 12, 9][tier];
      add('trees', 2.4, () => makeChallenge('trees', { text: 'Thread the treetops under ' + h + ' m for 3 s', h, need: 3 }));
    }
    if (agl > 220) {
      const target = [200, 220, 240][tier];
      if (kmh < target - 25) add('speed', 2, () => makeChallenge('speed', { text: 'Dive to ' + target + ' km/h', need: target, keys: PRESS.speed }));
    }
    if (agl > 100 && v < 48) add('float', S.done < 2 ? 1.6 : 0.8, () => makeChallenge('float', { text: 'Spread wide: hold Space for 3 s', need: 3 }));
    if (agl > 90 && !ahead) {
      const want = ['barrel-roll', 'combo-corkscrew', 'combo-corkscrew'][tier];
      add('roll', 1.8, () => makeChallenge('roll', { text: tier === 0 ? 'Barrel roll' : 'Corkscrew: roll one way, then back', need: want }));
    }
    if ('yawBody' in f && settled && agl > 130 && !ahead) {
      const want = ['flip', 'flip', 'combo-mobius'][tier];
      add('flip', 1.6, () => makeChallenge('flip', { text: tier < 2 ? 'Flip: tap Shift + W or Shift + S' : 'Mobius: a flip and a roll back to back', need: want }));
    }
    if (v > 50 && agl > 70) add('climb', 1.4, () => makeChallenge('climb', { text: 'Swoop up: climb 20 m', need: 20 }));
    if (prox < 35 && v > 33) {
      const d = [7, 5, 3.5][tier];
      add('close', 2, () => makeChallenge('close', { text: 'Close pass under ' + d + ' m', need: d }));
    }
    if (agl > 140 && !ahead) {
      const n = [2, 3, 4][tier];
      add('chain', 1, () => makeChallenge('chain', { text: 'Chain ' + n + ' different tricks', need: n }));
    }
    const pa = settled ? poiAhead(f) : null;
    if (pa) add('poi', 2.6, () => makeChallenge('poi', { text: pa.p.text + ': ' + pa.p.name, poi: pa.p.id, limit: Math.max(12, pa.d / 40 + 8), target: { x: pa.a.x, y: pa.a.y, z: pa.a.z, r: 0 } }));
    if (agl < 140 && agl > 25) {
      const g0 = H(f.pos.x, f.pos.z);
      const flat = Math.abs(H(f.pos.x + f.vel.x * 3, f.pos.z + f.vel.z * 3) - g0) < 40;
      if (flat && prox > 20) add('low', 1.6, () => makeChallenge('low', { text: 'Fly under 25 m for 4 s', h: 25, need: 4 }));
    }
    if (!cands.length) return null;
    let sum = 0;
    for (const c of cands) sum += c.w;
    let r = rnd() * sum;
    for (const c of cands) { r -= c.w; if (r <= 0) return c.make(); }
    return cands[cands.length - 1].make();
  }

  function startChallenge(c, f) {
    S.challenge = c;
    S.lastKind = c.kind;
    S.kinds.push(c.kind);
    S.offered++;
    c.y0 = f.pos.y;
    c.low = f.pos.y;
    c.hold = 0;
    c.out = 0;
    c.chain0 = varietyFn ? varietyFn() : 0;
    if (c.target && c.target.r > 0 && ring) {
      ring.position.set(c.target.x, c.target.y, c.target.z);
      ring.scale.setScalar(c.target.r);
      ring.lookAt(c.target.x + c.target.nx, c.target.y + c.target.ny, c.target.z + c.target.nz);
      ring.visible = true;
    }
    c.prevSide = null;
    emit({ type: 'challenge', state: 'on', id: c.id, kind: c.kind, text: c.text, keys: c.keys, pts: c.pts, limit: c.limit, target: c.target ? { x: c.target.x, y: c.target.y, z: c.target.z, r: c.target.r } : null, t: S.t });
    out({ type: 'challenge', state: 'on', id: c.id, kind: c.kind, text: c.text, keys: c.keys, pts: c.pts, done: false });
    if (S.legacy) emit({ type: 'tutor-note', text: (c.keys && c.keys.length && (c.kind === 'roll' || c.kind === 'float' || c.kind === 'speed' || c.kind === 'chain') ? c.keys.join(' + ') + ' · ' : '') + c.text, t: S.t });
  }

  function finishChallenge(ok) {
    const c = S.challenge;
    if (!c) return;
    c.state = ok ? 'done' : 'failed';
    S.challenge = null;
    if (ring) ring.visible = false;
    if (ok) {
      S.done++;
      S.pts.chal += c.pts;
      feed('challenge', c.pts, 1.5);
      gainStyle(STYLE.challenge);
      noteEvent();
      S.cool = SPAWN.coolDone;
      emit({ type: 'challenge', state: 'done', id: c.id, kind: c.kind, text: c.text, pts: c.pts, done: S.done, t: S.t });
      out({ type: 'challenge', state: 'done', id: c.id, kind: c.kind, text: c.text, pts: c.pts, done: true, count: S.done });
      if (S.legacy) emit({ type: 'objective', id: 'ff-' + c.id, text: c.text, pts: c.pts, season: null, t: S.t });
    } else {
      S.failed++;
      S.cool = SPAWN.coolFail;
      emit({ type: 'challenge', state: 'failed', id: c.id, kind: c.kind, text: c.text, miss: c.miss != null ? c.miss : null, t: S.t });
      out({ type: 'challenge', state: 'failed', id: c.id, kind: c.kind, text: c.text, pts: 0, done: false, failed: true });
    }
  }

  function tickChallenge(f, dt) {
    const c = S.challenge;
    if (!c) return;
    c.t += dt;
    const v = f.vel.length();
    const prox = Number.isFinite(f.proximity) ? f.proximity : Infinity;
    switch (c.kind) {
      case 'ring':
      case 'skim': {
        const T = c.target;
        const side = (f.pos.x - T.x) * T.nx + (f.pos.y - T.y) * T.ny + (f.pos.z - T.z) * T.nz;
        if (c.prevSide != null && c.prevSide < 0 && side >= 0) {
          const k = c.prevSide / (c.prevSide - side);
          const px = S.prevPos.x + (f.pos.x - S.prevPos.x) * k, py = S.prevPos.y + (f.pos.y - S.prevPos.y) * k, pz = S.prevPos.z + (f.pos.z - S.prevPos.z) * k;
          const d = Math.hypot(px - T.x, py - T.y, pz - T.z);
          c.miss = Math.round(d - T.r);
          finishChallenge(d <= T.r);
          return;
        }
        c.prevSide = side;
        const dd = Math.hypot(f.pos.x - T.x, f.pos.y - T.y, f.pos.z - T.z);
        c.progress = clamp(1 - dd / 300, 0, 0.99);
        c.dist = Math.round(dd);
        break;
      }
      case 'hold':
      case 'trees':
      case 'low': {
        let on = false;
        if (c.kind === 'hold') on = prox < c.h && v > 22;
        else if (c.kind === 'trees') on = (treeClrFn ? treeClrFn() : Infinity) < c.h && v > 22;
        else on = f.agl < c.h && v > 22;
        if (on) { c.hold += dt; c.out = 0; } else { c.out += dt; if (c.out > 0.4) c.hold = 0; }
        c.progress = clamp(c.hold / c.need, 0, 1);
        if (c.hold >= c.need) { finishChallenge(true); return; }
        break;
      }
      case 'speed': {
        const kmh = v * 3.6;
        c.progress = clamp(kmh / c.need, 0, 1);
        if (kmh >= c.need) { finishChallenge(true); return; }
        break;
      }
      case 'float': {
        if (f.wing >= 0.9) c.hold += dt;
        c.progress = clamp(c.hold / c.need, 0, 1);
        if (c.hold >= c.need) { finishChallenge(true); return; }
        break;
      }
      case 'climb': {
        if (f.pos.y < c.low) c.low = f.pos.y;
        const gain = f.pos.y - c.low;
        c.progress = clamp(gain / c.need, 0, 1);
        if (gain >= c.need) { finishChallenge(true); return; }
        break;
      }
      case 'chain': {
        const n = varietyFn ? varietyFn() : 0;
        c.progress = clamp(n / c.need, 0, 1);
        if (n >= c.need) { finishChallenge(true); return; }
        break;
      }
      case 'poi': {
        const p = POIS.find((q) => q.id === c.poi);
        if (p) { const a = poiAnchor(p, f); if (a) { c.target.x = a.x; c.target.y = a.y; c.target.z = a.z; c.dist = Math.round(Math.hypot(a.x - f.pos.x, a.z - f.pos.z)); c.progress = clamp(1 - c.dist / 1300, 0, 0.99); } }
        break;
      }
      default:
        break;
    }
    if (c.t >= c.limit) finishChallenge(false);
  }

  function updateMarkers(f) {
    const out = [];
    for (const p of POIS) {
      if (S.poiRun[p.id]) continue;
      const a = poiAnchor(p, f);
      if (!a) continue;
      const d = Math.hypot(a.x - f.pos.x, a.z - f.pos.z);
      if (d > 2600) continue;
      const k = knownPoi(p.id);
      out.push({ id: p.id, name: p.name, kind: p.kind, icon: KIND_ICON[p.kind], text: p.text, x: a.x, y: a.y, z: a.z, dist: Math.round(d), bearing: wrap(Math.atan2(-(a.x - f.pos.x), -(a.z - f.pos.z)) - f.heading), state: k && k.done ? 'done' : k && k.found ? 'known' : 'new', pts: (POI_PTS[p.kind] || 250) * (k && k.done ? 1 : FIRST_MULT), progress: S.poiProg[p.id] && S.poiProg[p.id].need ? clamp(S.poiProg[p.id].t / S.poiProg[p.id].need, 0, 1) : 0 });
    }
    out.sort((a, b) => a.dist - b.dist);
    S.markers = out.slice(0, 4);
    S.nearList = POIS.filter((p) => !S.poiRun[p.id] && poiDist(p, f) < 600);
  }

  const PROBE = { mode: 'wingsuit', pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: -40, z: 0 }, ahead: null };
  const RING = [[0, 0, 12], [20, 0, 12], [-20, 0, 12], [0, 20, 12], [0, -20, 12], [25, 25, 10], [-25, 25, 10], [25, -25, 10], [-25, -25, 10], [38, 0, 8], [-38, 0, 8], [0, 38, 8], [0, -38, 8]];
  function clearOfBuildings(x, z) {
    for (const [ox, oz, r] of RING) {
      PROBE.pos.x = x + ox; PROBE.pos.z = z + oz; PROBE.pos.y = H(x + ox, z + oz) + 35;
      let o = null;
      try { o = pathHit(PROBE, 1, r); } catch (_) { return true; }
      if (o && o.t >= 0) return false;
    }
    return true;
  }

  function spotOk(x, z) {
    const g = H(x, z);
    const sl = Math.max(Math.abs(H(x + 6, z) - g), Math.abs(H(x - 6, z) - g), Math.abs(H(x, z + 6) - g), Math.abs(H(x, z - 6) - g)) / 6;
    if (sl > 0.12) return false;
    if (surfaceFn) { try { for (const [ox, oz] of [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]]) if (surfaceFn(x + ox, z + oz) === 'water') return false; } catch (_) {} }
    for (const [ox, oz] of [[22, 0], [-22, 0], [0, 22], [0, -22], [16, 16], [-16, 16], [16, -16], [-16, -16]]) if (Math.abs(H(x + ox, z + oz) - g) > 7) return false;
    if (treesFn) { try { const list = treesFn(x, z, 40); if (Array.isArray(list) && list.some((t) => t && Math.hypot(t.x - x, t.z - z) < (t.radius || 3) + 30)) return false; } catch (_) {} }
    if (!clearOfBuildings(x, z)) return false;
    return true;
  }

  let gateMesh = null;
  function placeGate(f, spot) {
    S.gate = null;
    if (gateMesh) gateMesh.visible = false;
    const dx = spot.x - f.pos.x, dz = spot.z - f.pos.z, dl = Math.hypot(dx, dz);
    if (dl < 50) return;
    const ux = dx / dl, uz = dz / dl;
    const gx = spot.x - ux * 20, gz = spot.z - uz * 20;
    const g0 = H(gx, gz), gs = H(spot.x, spot.z);
    for (let k = 0; k <= 5; k++) { const h = H(gx + ux * 5 * k, gz + uz * 5 * k); if (Math.abs(h - gs) > 4) return; }
    S.gate = { x: gx, y: g0 + 6, z: gz, r: 6.5, top: 14, nx: ux, nz: uz, prevSide: null, passed: false, tried: false };
    if (group) {
      if (!gateMesh) { gateMesh = new THREE.Mesh(torus, routeMats.gate); gateMesh.renderOrder = 2; gateMesh.frustumCulled = false; group.add(gateMesh); }
      gateMesh.position.set(gx, S.gate.y, gz);
      gateMesh.scale.setScalar(S.gate.r);
      gateMesh.lookAt(gx + ux, S.gate.y, gz + uz);
      gateMesh.visible = true;
    }
  }

  function tickGate(f) {
    const G = S.gate;
    if (!G || G.passed || G.tried || f.mode !== 'canopy') return;
    const side = (f.pos.x - G.x) * G.nx + (f.pos.z - G.z) * G.nz;
    const prev = G.prevSide;
    G.prevSide = side;
    if (prev == null || !(prev < 0 && side >= 0)) return;
    const q = prev / (prev - side);
    const hx = S.prevPos.x + (f.pos.x - S.prevPos.x) * q, hy = S.prevPos.y + (f.pos.y - S.prevPos.y) * q, hz = S.prevPos.z + (f.pos.z - S.prevPos.z) * q;
    const lat = Math.hypot(hx - G.x, hz - G.z);
    if (lat > G.r * 6) return;
    const over = Math.max(0, hy - H(hx, hz) - G.top);
    const d = Math.hypot(Math.max(0, lat - G.r), over) + G.r;
    G.tried = true;
    G.passed = lat <= G.r && over <= 0;
    if (gateMesh) gateMesh.visible = false;
    emit({ type: 'landing-gate', state: G.passed ? 'passed' : 'missed', passed: G.passed, by: Math.round(Math.max(0, d - G.r)), t: S.t });
    out({ type: 'landing-gate', state: G.passed ? 'passed' : 'missed', passed: G.passed, by: Math.round(Math.max(0, d - G.r)) });
    if (G.passed) gainStyle(10);
  }

  function findRefuge(f) {
    const reach = clamp(f.agl * 2.2, 60, 600);
    const hv = Math.hypot(f.vel.x, f.vel.z);
    const head = hv > 1 ? Math.atan2(f.vel.x, f.vel.z) : Math.atan2(-Math.sin(f.heading), -Math.cos(f.heading));
    let best = null;
    for (let i = 1; i <= 6; i++) {
      const d = reach * i / 6;
      for (let k = -8; k <= 8; k++) {
        const a = head + k * 0.35;
        const x = f.pos.x + Math.sin(a) * d, z = f.pos.z + Math.cos(a) * d;
        const g = H(x, z);
        if (f.pos.y - g < d / 2.6) continue;
        const sl = Math.max(Math.abs(H(x + 6, z) - g), Math.abs(H(x - 6, z) - g), Math.abs(H(x, z + 6) - g), Math.abs(H(x, z - 6) - g)) / 6;
        if (sl > 0.3) continue;
        const wide = Math.max(Math.abs(H(x + 16, z) - g), Math.abs(H(x - 16, z) - g), Math.abs(H(x, z + 16) - g), Math.abs(H(x, z - 16) - g)) / 16;
        if (wide > 0.4) continue;
        if (surfaceFn) { try { if (surfaceFn(x, z) === 'water') continue; } catch (_) {} }
        let open = 40;
        if (treesFn) { try { const list = treesFn(x, z, 40); if (Array.isArray(list)) for (const t of list) open = Math.min(open, Math.hypot(t.x - x, t.z - z) - (t.radius || 3)); } catch (_) {} }
        const sc = open - Math.abs(k) * 1.5 - sl * 20 - wide * 40;
        if (best && sc <= best.sc) continue;
        PROBE.pos.x = x; PROBE.pos.z = z; PROBE.pos.y = g + 35;
        let o = null;
        try { o = pathHit(PROBE, 1, 10); } catch (_) { o = null; }
        if (o && o.t >= 0) continue;
        best = { x, z, y: g, sc };
      }
    }
    return best ? { x: best.x, y: best.y, z: best.z, r: 20, refuge: true } : null;
  }

  function findSpot(f) {
    const reach = clamp(f.agl * 2.6, 80, 1000);
    const hv = Math.hypot(f.vel.x, f.vel.z);
    const fx = hv > 1 ? f.vel.x / hv : -Math.sin(f.heading), fz = hv > 1 ? f.vel.z / hv : -Math.cos(f.heading);
    const head = Math.atan2(fx, fz);
    let pick = null;
    for (const fd of FIELDS) {
      const dx = fd.x - f.pos.x, dz = fd.z - f.pos.z, d = Math.hypot(dx, dz);
      if (d > reach) continue;
      const g = H(fd.x, fd.z);
      if (f.pos.y - g < d / 3.2) continue;
      const sc = Math.abs(wrap(Math.atan2(dx, dz) - head)) + Math.abs(d - reach * 0.55) / reach - fd.open / ZONE_OPEN;
      if (pick && sc >= pick.sc) continue;
      if (!spotOk(fd.x, fd.z)) continue;
      pick = { x: fd.x, z: fd.z, y: g, sc };
    }
    if (pick) return { x: pick.x, y: pick.y, z: pick.z, r: 30, field: true };
    let best = null;
    for (let i = 1; i <= 8; i++) {
      const d = reach * i / 8;
      for (let k = -10; k <= 10; k++) {
        const a = head + k * 0.3;
        const x = f.pos.x + Math.sin(a) * d, z = f.pos.z + Math.cos(a) * d;
        if (f.pos.y - H(x, z) < d / (Math.abs(k) > 6 ? 2.2 : 3.2)) continue;
        if (best && Math.abs(k) * 0.35 >= best.sc) continue;
        if (!spotOk(x, z)) continue;
        const sc = Math.abs(k) * 0.35 + Math.abs(d - reach * 0.55) / reach;
        if (!best || sc < best.sc) best = { x, z, sc };
      }
    }
    if (!best) return null;
    return { x: best.x, y: H(best.x, best.z), z: best.z, r: 30 };
  }

  function buildRoute(exit) {
    S.route = null;
    for (const m of routeMeshes) m.visible = false;
    const def = exit ? ROUTES.find((r) => r.exit === exit.id) : null;
    if (!def) return;
    const best = Number(routeBests()[def.id]) || null;
    const rings = def.rings.map((q, i) => {
      const prev = i === 0 ? [exit.x, H(exit.x, exit.z) + 1, exit.z] : def.rings[i - 1];
      const nx = q[0] - prev[0], ny = q[1] - prev[1], nz = q[2] - prev[2], nl = Math.hypot(nx, ny, nz) || 1;
      return { x: q[0], y: q[1], z: q[2], r: q[3] || 22, nx: nx / nl, ny: ny / nl, nz: nz / nl, prevSide: null };
    });
    S.route = { def, rings, i: 0, state: 'ready', time: null, best, isBest: false };
    if (group) rings.forEach((g, i) => {
      let m = routeMeshes[i];
      if (!m) { m = new THREE.Mesh(torus, routeMats.later); m.renderOrder = 2; m.frustumCulled = false; group.add(m); routeMeshes[i] = m; }
      m.position.set(g.x, g.y, g.z);
      m.scale.setScalar(g.r);
      m.lookAt(g.x + g.nx, g.y + g.ny, g.z + g.nz);
    });
    paintRoute();
  }

  function paintRoute() {
    const R = S.route;
    routeMeshes.forEach((m, i) => {
      if (!R || i >= R.rings.length || R.state === 'failed' || R.state === 'off' || i < R.i) { m.visible = false; return; }
      m.visible = true;
      m.material = i === R.i ? routeMats.next : routeMats.later;
    });
  }

  function routeEvent(state, extra) {
    const R = S.route;
    const e = Object.assign({ type: 'route', state, id: R.def.id, name: R.def.name, next: R.i, total: R.rings.length, best: R.best, par: R.def.par }, extra || {});
    emit(Object.assign({ t: S.t }, e));
    out(e);
  }

  function tickRoute(f) {
    const R = S.route;
    if (!R || (R.state !== 'ready' && R.state !== 'on')) return;
    if (f.mode !== 'wingsuit') { R.state = 'off'; paintRoute(); return; }
    for (let k = R.i; k < Math.min(R.rings.length, R.i + 2); k++) {
      const g = R.rings[k];
      const side = (f.pos.x - g.x) * g.nx + (f.pos.y - g.y) * g.ny + (f.pos.z - g.z) * g.nz;
      const prev = g.prevSide;
      g.prevSide = side;
      if (prev == null || !(prev < 0 && side >= 0)) continue;
      const q = prev / (prev - side);
      const hx = S.prevPos.x + (f.pos.x - S.prevPos.x) * q, hy = S.prevPos.y + (f.pos.y - S.prevPos.y) * q, hz = S.prevPos.z + (f.pos.z - S.prevPos.z) * q;
      const d = Math.hypot(hx - g.x, hy - g.y, hz - g.z);
      if (k === R.i && d <= g.r) {
        R.i++;
        if (R.state === 'ready') { R.state = 'on'; routeEvent('start'); }
        feed('route', ROUTE_PTS.ring, 0.6);
        gainStyle(6);
        if (R.i >= R.rings.length) {
          R.state = 'done';
          R.time = +S.flyT.toFixed(2);
          R.isBest = R.best == null || R.time < R.best;
          if (R.isBest) { const all = routeBests(); all[R.def.id] = R.time; store.set(ROUTE_KEY, JSON.stringify(all)); }
          feed('route', ROUTE_PTS.finish + (R.isBest && R.best != null ? ROUTE_PTS.best : 0), 1.5);
          gainStyle(STYLE.challenge);
          routeEvent('done', { time: R.time, isBest: R.isBest, prevBest: R.best });
          if (R.isBest) R.best = R.time;
        } else routeEvent('ring', { time: +S.flyT.toFixed(2) });
        paintRoute();
        return;
      }
      if (d <= g.r * 3) { R.state = 'failed'; routeEvent('failed', { missed: k + 1, by: Math.round(d - g.r) }); paintRoute(); return; }
    }
  }

  function pathClear(f, x, z, g) {
    const top = f.pos.y, end = g + 70;
    for (let i = 1; i <= 8; i++) {
      const u = i / 9;
      const px = f.pos.x + (x - f.pos.x) * u, pz = f.pos.z + (z - f.pos.z) * u;
      if (H(px, pz) > top + (end - top) * u - 30) return false;
    }
    return true;
  }

  function zoneReach(f, z) {
    const h = f.pos.y - z.y, d = Math.hypot(z.x - f.pos.x, z.z - f.pos.z);
    return { h, d, ok: (h - 70) * 2.4 >= d && pathClear(f, z.x, z.z, z.y) };
  }

  const ZONE_RINGS = [120, 220, 340, 480, 640, 820, 1020, 1250, 1500, 1800, 2200];

  function findZone(f) {
    const hv = Math.hypot(f.vel.x, f.vel.z);
    const head = hv > 3 ? Math.atan2(f.vel.x, f.vel.z) : Math.atan2(-Math.sin(f.heading), -Math.cos(f.heading));
    let pick = null;
    for (const fd of FIELDS) {
      const dx = fd.x - f.pos.x, dz = fd.z - f.pos.z, d = Math.hypot(dx, dz);
      if (d < 100 || d > 2300) continue;
      const g = H(fd.x, fd.z), R = (f.pos.y - g - 70) * 2.4;
      if (R < d) continue;
      const sc = Math.abs(wrap(Math.atan2(dx, dz) - head)) * 1.2 + Math.abs(d / R - 0.6) - fd.open / ZONE_OPEN;
      if (pick && sc >= pick.sc) continue;
      if (!pathClear(f, fd.x, fd.z, g) || !spotOk(fd.x, fd.z)) continue;
      pick = { x: fd.x, z: fd.z, y: g, sc };
    }
    if (pick) return { x: pick.x, y: pick.y, z: pick.z, r: 30, field: true };
    let best = null;
    for (const d of ZONE_RINGS) {
      for (let k = -12; k <= 12; k++) {
        const a = head + k * 0.25;
        const x = f.pos.x + Math.sin(a) * d, z = f.pos.z + Math.cos(a) * d;
        const g = H(x, z);
        const R = (f.pos.y - g - 70) * 2.4;
        if (R < d) continue;
        if (best && Math.abs(k) * 0.3 >= best.sc) continue;
        if (!spotOk(x, z)) continue;
        if (!pathClear(f, x, z, g)) continue;
        const sc = Math.abs(k) * 0.3 + Math.abs(d / R - 0.6);
        if (!best || sc < best.sc) best = { x, z, y: g, sc };
      }
    }
    return best ? { x: best.x, y: best.y, z: best.z, r: 30 } : null;
  }

  function homingNow(f) {
    if (!S.zone || f.time < 8) return false;
    const zr = zoneReach(f, S.zone);
    return (zr.h - 70) * 2.4 - zr.d < 300;
  }

  const GP = { mode: 'wingsuit', pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, ahead: null };
  function gapProbe(x, y, z, vx, vy, vz, r) {
    GP.pos.x = x; GP.pos.y = y; GP.pos.z = z; GP.vel.x = vx; GP.vel.y = vy; GP.vel.z = vz;
    let o = null;
    try { o = pathHit(GP, 1, r); } catch (_) { o = null; }
    return o && o.t >= 0 ? o.kind || 'building' : null;
  }

  function fallCurtain(fl, px, pz, y) {
    let ox = fl.dir ? fl.dir.x : 0, oz = fl.dir ? fl.dir.z : 0;
    let ol = Math.hypot(ox, oz);
    if (!(ol > 1e-6)) { ox = fl.base.x - fl.top.x; oz = fl.base.z - fl.top.z; ol = Math.hypot(ox, oz) || 1; }
    ox /= ol; oz /= ol;
    for (let d = 0; d <= 60; d += 5) {
      const qx = px + ox * d, qz = pz + oz * d;
      if (H(qx, qz) < y - 2) return { x: qx + ox * 4, z: qz + oz * 4, ox, oz };
    }
    return { x: px, z: pz, ox, oz };
  }

  function scanGaps(f) {
    const found = [];
    const hv = Math.hypot(f.vel.x, f.vel.z);
    if (hv < 15) return found;
    const x = f.pos.x, y = f.pos.y, z = f.pos.z;
    const fx = f.vel.x / hv, fz = f.vel.z / hv, rx = fz, rz = -fx;
    const agl = f.agl;
    if (agl < 160) {
      const up = gapProbe(x, y + 1.5, z, 0, 70, 0, 3);
      if (up === 'cable' || up === 'wire' || up === 'cabin' || up === 'chair') found.push('wire');
      else if (up === 'bridge') found.push('bridge');
    }
    if (agl < 26) {
      const dn = gapProbe(x, y - 0.5, z, 0, -12, 0, 2);
      if (dn === 'roof' || dn === 'building') found.push('roof');
      const l = gapProbe(x, y, z, rx * 14, 0, rz * 14, 1);
      if (l === 'building' || l === 'roof') {
        const r = gapProbe(x, y, z, -rx * 14, 0, -rz * 14, 1);
        if (r === 'building' || r === 'roof') found.push('chalets');
      }
    }
    if (treesFn && agl < 30) {
      let left = false, right = false;
      try {
        const list = treesFn(x, z, 14);
        if (Array.isArray(list)) for (const t of list) {
          if (!t || y < (t.y || 0) + 1.5 || y > (t.y || 0) + (t.height || 0) - 1) continue;
          const dx = t.x - x, dz = t.z - z;
          if (Math.abs(dx * fx + dz * fz) > 6) continue;
          const lat = dx * rx + dz * rz, edge = Math.abs(lat) - (t.radius || 3) * 0.75;
          if (edge < 0 || edge > 4) continue;
          if (lat > 0) right = true; else left = true;
        }
      } catch (_) {}
      if (left && right) found.push('trees');
    }
    if (agl < 45) {
      const hL = H(x + rx * 30, z + rz * 30), hR = H(x - rx * 30, z - rz * 30);
      if (hL > y + 4 && hR > y + 4 && H(x + fx * 60, z + fz * 60) < y - 12 && H(x - fx * 60, z - fz * 60) < y - 12) found.push('notch');
    }
    let falls = fallCache;
    if (!falls) { try { falls = fallsFn ? fallsFn() : null; } catch (_) { falls = null; } fallCache = falls || []; }
    if (Array.isArray(falls)) for (const fl of falls) {
      if (!fl || !fl.top || !fl.base || fl.top.y - fl.base.y < 20) continue;
      if (y > fl.top.y - 4 || y < fl.base.y + 4) continue;
      const u = (fl.top.y - y) / (fl.top.y - fl.base.y);
      const px = fl.top.x + (fl.base.x - fl.top.x) * u, pz = fl.top.z + (fl.base.z - fl.top.z) * u;
      if (Math.hypot(px - x, pz - z) > 140) continue;
      const curtain = fallCurtain(fl, px, pz, y);
      if (Math.hypot(curtain.x - x, curtain.z - z) < (Number.isFinite(fl.width) ? fl.width : 20) / 2 + 6) { found.push('spray'); break; }
    }
    return found;
  }

  function scoreGap(kind, f) {
    const G = GAPS[kind];
    const place = kind + ':' + Math.round(f.pos.x / GAP.cell) + ':' + Math.round(f.pos.z / GAP.cell);
    const recent = S.gapAt[kind] != null && S.t - S.gapAt[kind] < GAP.fresh;
    const fresh = !recent && !S.gapPlaces[place];
    S.gapPlaces[place] = true;
    S.gapAt[kind] = S.t;
    const pts = Math.round(G.pts * (fresh ? 1 : GAP.stale));
    feed('gap', pts, fresh ? GAP.chargeFresh : GAP.chargeStale);
    gainStyle(fresh ? G.style : GAP.styleStale);
    noteEvent();
    S.gapList.push({ kind, fresh, pts, t: +S.t.toFixed(1) });
    const ev = { type: 'gap', kind, name: G.name, pts, fresh, x: Math.round(f.pos.x), y: Math.round(f.pos.y), z: Math.round(f.pos.z) };
    emit(Object.assign({ t: S.t }, ev));
    out(ev);
  }

  function updateGaps(f, dt) {
    S.gapT -= dt;
    if (S.gapT > 0) return;
    S.gapT = GAP.every;
    const now = scanGaps(f);
    for (const k of Object.keys(GAPS)) {
      const on = now.includes(k);
      const poiKind = GAP_POI[k];
      const covered = !!poiKind && S.poiKindT[poiKind] != null && Math.abs(S.t - S.poiKindT[poiKind]) < GAP.poiOverlap;
      if (on && !S.gapOn[k] && !(S.gapCool[k] > S.t) && !covered) { scoreGap(k, f); S.gapCool[k] = S.t + GAP.cool; }
      S.gapOn[k] = on;
    }
  }

  function updateWall(f, dt) {
    S.wallT -= dt;
    if (S.wallT > 0) return;
    S.wallT = 0.1;
    const loss = Number.isFinite(f.deployLoss) && f.deployLoss > 0 ? f.deployLoss : 40;
    const hv = Math.hypot(f.vel.x, f.vel.z);
    let w = null;
    const px = Number.isFinite(f.proximity) ? f.proximity : Infinity;
    const closing = Number.isFinite(S.wallProx) && Number.isFinite(px) ? (S.wallProx - px) / 0.1 : 0;
    S.wallProx = px;
    const contact = closing > 0.5 ? px / closing : Infinity;
    if (f.time > 4 && hv > 12 && px < WALL.prox && (f.agl < loss + WALL.above || contact < WALL.contact)) {
      const fx = f.vel.x / hv, fz = f.vel.z / hv, rx = -fz, rz = fx;
      const hR = H(f.pos.x + rx * WALL.side, f.pos.z + rz * WALL.side), hL = H(f.pos.x - rx * WALL.side, f.pos.z - rz * WALL.side);
      const g = H(f.pos.x, f.pos.z);
      if (Math.max(hR, hL) > g + WALL.rise) w = { side: hR > hL ? 'right' : 'left', away: hR > hL ? 'left' : 'right', agl: Math.round(f.agl), prox: Math.round(px), contact: Number.isFinite(contact) ? +contact.toFixed(1) : null };
    }
    S.wall = w;
    if (w && S.t - S.wallAt > WALL.cool) {
      S.wallAt = S.t;
      emit({ type: 'wall-warn', side: w.side, away: w.away, agl: w.agl, t: S.t });
      out({ type: 'wall-warn', side: w.side, away: w.away, agl: w.agl });
    }
  }

  function gapAhead(f) {
    const hv = Math.hypot(f.vel.x, f.vel.z);
    if (hv < 15 || f.agl > 260) return null;
    const fx = f.vel.x / hv, fz = f.vel.z / hv;
    for (const a of [0, -0.3, 0.3]) {
      const c = Math.cos(a), s2 = Math.sin(a), dx = fx * c - fz * s2, dz = fx * s2 + fz * c;
      for (const t of [2, 4, 6]) {
        const x = f.pos.x + dx * hv * t, z = f.pos.z + dz * hv * t, y = f.pos.y + f.vel.y * t * 0.6;
        const g = H(x, z);
        if (y - g < 15) break;
        const up = gapProbe(x, g + 15, z, 0, Math.max(30, y - g + 40), 0, 4);
        if (up === 'cable' || up === 'wire' || up === 'cabin' || up === 'chair') return 'wire';
        if (up === 'bridge') return 'bridge';
      }
    }
    return null;
  }

  function updateZone(f, dt) {
    S.zoneT -= dt;
    if (S.zoneT > 0) return;
    S.zoneT = 1.5;
    if (S.zone && zoneReach(f, S.zone).ok) {
      if (Math.hypot(S.zone.x - f.pos.x, S.zone.z - f.pos.z) > 700 || spotOk(S.zone.x, S.zone.z)) return;
      S.zone = null;
    }
    if (f.agl > 600 && f.time < 12) return;
    const z = findZone(f);
    if (z) {
      const moved = !S.zone || Math.hypot(z.x - S.zone.x, z.z - S.zone.z) > 5;
      S.zone = z;
      if (moved) { emit({ type: 'landing-zone', x: z.x, y: z.y, z: z.z, r: z.r, t: S.t }); out({ type: 'landing-zone', x: z.x, y: z.y, z: z.z, r: z.r }); }
    }
  }

  function updateCue(f, dt) {
    const loss = Number.isFinite(f.deployLoss) && f.deployLoss > 0 ? f.deployLoss : 40;
    let on = false, urgent = false, reason = null;
    if (f.mode === 'wingsuit' && f.time > 3 && !(f.drop && f.drop.door)) {
      const sink = Math.max(0, -f.vel.y);
      const hv = Math.hypot(f.vel.x, f.vel.z);
      const flying = !!f.start || f.glide > ESC.flyGlide || (hv > ESC.flySpeed && f.time > ESC.flyTime);
      S.escT -= dt;
      if (S.escT <= 0 || !S.esc) { S.escT = 0.1; S.esc = escapeCheck(H, f); }
      const esc = S.esc;
      if (flying && S.zone) {
        const z = zoneReach(f, S.zone);
        if (z.h <= loss + 15 + sink * 0.6 + Math.min(40, z.d / 2.2) && z.d <= (z.h - loss) * 2.2) { on = true; reason = 'zone'; }
      }
      if (!esc.ok && (flying ? true : esc.eta <= ESC.graceEta && f.agl > loss + 10)) { on = true; urgent = esc.eta <= ESC.urgentEta; reason = 'terrain'; }
    }
    S.cueT = on ? S.cueT + dt : 0;
    S.cue = on ? { on: true, urgent, reason, since: +S.cueT.toFixed(2), zone: S.zone ? { x: S.zone.x, y: S.zone.y, z: S.zone.z, dist: Math.round(Math.hypot(S.zone.x - f.pos.x, S.zone.z - f.pos.z)) } : null } : null;
  }

  function doorTick(f) {
    if (!S.on || !f || S.doorZone) return;
    S.doorZone = true;
    S.zone = null;
    const z0 = findZone(f);
    if (z0) { S.zone = z0; S.zoneT = 1.5; emit({ type: 'landing-zone', x: z0.x, y: z0.y, z: z0.z, r: z0.r, t: S.t }); out({ type: 'landing-zone', x: z0.x, y: z0.y, z: z0.z, r: z0.r }); }
  }

  function update(f, dt, ctx) {
    if (!S.on || !f) return;
    const mode = f.mode;
    S.lastF = f;
    if (mode === 'wingsuit' && !(f.drop && f.drop.door)) { updateZone(f, dt); updateCue(f, dt); updateGaps(f, dt); updateWall(f, dt); } else { S.cue = null; S.wall = null; }
    if (mode === 'canopy' && !S.spot && (f.canopy == null || f.canopy > 0.3)) {
      const zr = S.zone ? zoneReach(f, S.zone) : null;
      const loss0 = Number.isFinite(f.deployLoss) && f.deployLoss > 0 ? f.deployLoss : 30;
      S.spot = S.zone && zr.d <= Math.max(0, f.agl - loss0 * 0.5) * 2.3 + 40 && spotOk(S.zone.x, S.zone.z) ? Object.assign({}, S.zone, { fromZone: true }) : (findSpot(f) || findRefuge(f) || { none: true });
      if (!S.spot.none) {
        emit({ type: 'landing-spot', x: S.spot.x, y: S.spot.y, z: S.spot.z, r: S.spot.r, t: S.t });
        out({ type: 'landing-spot', x: S.spot.x, y: S.spot.y, z: S.spot.z, r: S.spot.r });
      }
    }
    if (mode === 'canopy' && S.spot && !S.spot.none && !S.gateTried) {
      const ds = Math.hypot(S.spot.x - f.pos.x, S.spot.z - f.pos.z);
      if (ds < 140 && ds > 60 && f.agl < 60) {
        S.gateTried = true;
        placeGate(f, S.spot);
        if (S.gate) { emit({ type: 'landing-gate', state: 'on', x: S.gate.x, y: S.gate.y, z: S.gate.z, r: S.gate.r, t: S.t }); out({ type: 'landing-gate', state: 'on', x: S.gate.x, y: S.gate.y, z: S.gate.z, r: S.gate.r }); }
      }
    }
    if (mode === 'canopy') tickGate(f);
    else if (mode !== 'wingsuit' && gateMesh) gateMesh.visible = false;
    if (mode !== 'wingsuit' && mode !== 'canopy') {
      if (S.challenge) finishChallenge(false);
      if (ring) ring.visible = false;
      if (S.route && (S.route.state === 'ready' || S.route.state === 'on')) { S.route.state = 'off'; paintRoute(); }
      return;
    }
    S.t += dt;
    if (mode === 'wingsuit') S.flyT += dt;
    if (!S.hasPrev) { S.prevPos.copy(f.pos); S.hasPrev = true; }
    S.markerT -= dt;
    if (S.markerT <= 0) {
      S.markerT = 0.2;
      fallCache = null;
      updateMarkers(f);
      if (S.t >= SPAWN.discoverAfter && S.t - S.discT >= SPAWN.discoverGap) {
        for (const p of S.nearList) if (!S.found.includes(p.id) && poiDist(p, f) <= DISCOVER_R[p.kind]) { discover(p); break; }
      }
    }
    for (const p of S.nearList) checkPoi(p, f, dt);
    tickRoute(f);
    if (mode === 'wingsuit') {
      const prox = Number.isFinite(f.proximity) ? f.proximity : Infinity;
      if (prox < 40 && f.vel.length() > 22) gainStyle(STYLE.prox * dt * (1 - prox / 40) * 1.4);
      updateStyle(f, dt);
      if (S.challenge) tickChallenge(f, dt);
      else if (S.flyT > SPAWN.exitTime) {
        S.cool -= dt;
        S.scanT -= dt;
        if (S.cool <= 0 && S.scanT <= 0) {
          S.scanT = SPAWN.scan;
          const c = pick(f, ctx);
          if (c) startChallenge(c, f);
        }
      }
      const doing = !!S.challenge || !!(chainFn && chainFn());
      const busy = doing || S.nearList.length > 0;
      if (doing || S.flyT < SPAWN.exitTime) { if (S.lull > S.lullMax) S.lullMax = S.lull; S.lull = 0; } else { S.lull += dt; S.lullSum += dt; }
      if (busy || S.flyT < SPAWN.exitTime) { if (S.busyLull > S.busyLullMax) S.busyLullMax = S.busyLull; S.busyLull = 0; } else S.busyLull += dt;
      if (f.vel.length() * 3.6 > 200) S.fastT += dt;
    } else if (S.challenge) finishChallenge(false);
    S.prevPos.copy(f.pos);
  }

  function onTrick(ev) {
    if (!S.on || !ev || ev.skill) return;
    const rep = Number.isFinite(ev.repeat) ? ev.repeat : 1;
    if (ev.combo || ev.fresh || rep >= 0.45) gainStyle(ev.combo ? STYLE.combo : ev.fresh ? STYLE.trickFresh : STYLE.trickRepeat * rep);
    noteEvent();
    const c = S.challenge;
    if (c && c.kind === 'roll') {
      if (c.need === 'barrel-roll' ? ev.name === 'barrel-roll' || ev.name === 'carve-roll' : ev.name === c.need) { c.progress = 1; finishChallenge(true); }
    }
    if (c && c.kind === 'flip') {
      if (c.need === 'flip' ? ev.name === 'front-flip' || ev.name === 'back-flip' || ev.name === 'flip' : ev.name === c.need) { c.progress = 1; finishChallenge(true); }
    }
  }

  function onRunEvent(e) {
    if (!S.on || !e) return;
    if (e.type === 'near-miss') {
      gainStyle(STYLE.close);
      noteEvent();
      const c = S.challenge;
      if (c && c.kind === 'close' && e.dist <= c.need) { c.progress = 1; finishChallenge(true); }
    } else if (e.type === 'bank') {
      out({ type: 'bank', pts: e.pts, mult: e.mult, flow: e.flow || 0, secs: e.secs });
    } else if (e.type === 'combo-lost') {
      out({ type: 'combo-lost', pts: e.pts, mult: e.mult });
      S.style *= STYLE.lost;
      if (S.flowOn) { S.flowOn = false; emit({ type: 'flow', on: false, lost: true, t: S.t }); }
    } else if (e.type === 'crash') {
      S.style = 0;
      S.flowOn = false;
    }
  }

  function load(exit) {
    S.on = true;
    S.exit = exit || null;
    if (group) group.visible = true;
    reset();
  }

  function routeSummary() {
    const R = S.route;
    if (!R) return null;
    return { id: R.def.id, name: R.def.name, state: R.state, passed: R.i, total: R.rings.length, time: R.time, best: R.best, isBest: !!R.isBest, par: R.def.par };
  }

  function unload() {
    S.on = false;
    S.challenge = null;
    S.route = null;
    S.gate = null;
    if (gateMesh) gateMesh.visible = false;
    for (const m of routeMeshes) m.visible = false;
    if (group) group.visible = false;
    if (ring) ring.visible = false;
  }

  function reset() {
    poiCache = null;
    listCache = null;
    fallCache = null;
    S.t = 0;
    S.flyT = 0;
    S.challenge = null;
    S.cool = SPAWN.first;
    S.lastKind = null;
    S.kinds = [];
    S.done = 0;
    S.failed = 0;
    S.offered = 0;
    S.pts = { poi: 0, chal: 0 };
    S.poiRun = {};
    S.poiProg = {};
    S.wireSide = {};
    S.found = [];
    S.newFound = [];
    S.completed = [];
    S.firsts = 0;
    S.markers = [];
    S.markerT = 0;
    S.scanT = 0;
    S.nearList = [];
    S.style = 0;
    S.styleRank = 0;
    S.stylePeak = 0;
    S.styleIdle = 0;
    S.flowOn = false;
    S.flowT = 0;
    S.flowCount = 0;
    S.hasPrev = false;
    S.lull = 0;
    S.lullMax = 0;
    S.lullSum = 0;
    S.busyLull = 0;
    S.busyLullMax = 0;
    S.discT = -10;
    S.spot = null;
    S.zone = null;
    S.zoneT = 0;
    S.doorZone = false;
    S.gapT = 0;
    S.gapOn = {};
    S.gapAt = {};
    S.gapCool = {};
    S.gapPlaces = {};
    S.gapList = [];
    S.poiKindT = {};
    S.wall = null;
    S.wallT = 0;
    S.wallAt = -99;
    S.esc = null;
    S.escT = 0;
    S.cue = null;
    S.cueT = 0;
    S.gate = null;
    S.gateTried = false;
    if (gateMesh) gateMesh.visible = false;
    buildRoute(S.exit);
    S.events = 0;
    queue = [];
    S.fastT = 0;
    if (ring) ring.visible = false;
  }

  function summary() {
    if (S.lull > S.lullMax) S.lullMax = S.lull;
    return {
      challenges: S.done,
      offered: S.offered,
      failed: S.failed,
      kinds: S.kinds.slice(),
      poiPts: Math.round(S.pts.poi),
      chalPts: Math.round(S.pts.chal),
      pois: S.completed.slice(),
      found: S.found.slice(),
      newFound: S.newFound.slice(),
      names: (ids) => ids.map((id) => (POIS.find((p) => p.id === id) || { name: id }).name),
      firsts: S.firsts,
      stylePeak: Math.round(S.stylePeak),
      styleRank: rankOf(S.stylePeak),
      styleLabel: STYLE_RANKS[rankOf(S.stylePeak)].label,
      flows: S.flowCount,
      route: routeSummary(),
      lullMax: +Math.max(S.lull, S.lullMax).toFixed(1),
      quietMax: +Math.max(S.busyLull, S.busyLullMax).toFixed(1),
      lullSum: +S.lullSum.toFixed(1),
      fastTime: +S.fastT.toFixed(1),
      gaps: (S.gapList || []).slice(),
      gapsFresh: (S.gapList || []).filter((g) => g.fresh).length,
      gapKinds: Array.from(new Set((S.gapList || []).filter((g) => g.fresh).map((g) => g.kind))),
      flyTime: +S.flyT.toFixed(1)
    };
  }

  function poiList() {
    const now = Date.now();
    if (listCache && now - listAt < 500) return listCache;
    listAt = now;
    const by = poiStore();
    listCache = POIS.map((p) => {
      let x = p.x, z = p.z, y = 0, r = p.r || 40;
      if (p.kind === 'fall') { const g = fallGeom(p); x = (g.tx + g.bx) / 2; z = (g.tz + g.bz) / 2; y = (g.ty + g.by) / 2; r = 30; }
      else if (p.kind === 'wire') { const sp = p.spans[Math.floor(p.spans.length / 2)]; x = (sp[0] + sp[3]) / 2; z = (sp[2] + sp[5]) / 2; y = ropeY(sp, p.sag, 0.5) - 20; r = 60; }
      else if (p.kind === 'over') { y = H(x, z) + p.agl * 0.5; }
      else { const m = p.line[Math.floor(p.line.length / 2)]; x = m[0]; z = m[1]; y = H(x, z) + 30; r = p.w; }
      const k = by[p.id] || {};
      return { id: p.id, name: p.name, kind: KIND_ICON[p.kind], type: p.kind, text: p.text, x, y, z, r, found: !!k.found, done: Number(k.done) || 0, flown: !!S.poiRun[p.id], pts: (POI_PTS[p.kind] || 250) * (k.done ? 1 : FIRST_MULT) };
    });
    return listCache;
  }

  const api = {
    load,
    unload,
    reset,
    update,
    doorTick,
    spotCheck(x, z) { return spotOk(x, z); },
    onTrick,
    onRunEvent,
    summary,
    group,
    poiList,
    takeEvents() { const q = queue; queue = []; return q; },
    get active() { return S.on; },
    get score() { try { return Math.round(scoreFn() || 0); } catch (_) { return 0; } },
    get combo() { const c = comboFn(); return c ? { active: !!c.active, mult: c.mult, value: c.value, t: c.active ? Math.max(0, Math.min(1, c.grace)) : 0, close: c.close || 0, inRange: !!c.inRange, secs: c.secs || 0 } : null; },
    get pois() { return poiList(); },
    get foundCount() { const st = poiStore(); return POIS.filter((p) => st[p.id] && st[p.id].found).length; },
    get poiTotal() { return POIS.length; },
    setFalls(fn) { fallsFn = typeof fn === 'function' ? fn : null; },
    setChain(fn) { chainFn = typeof fn === 'function' ? fn : null; },
    setTreeClearance(fn) { treeClrFn = typeof fn === 'function' ? fn : null; },
    setVariety(fn) { varietyFn = typeof fn === 'function' ? fn : null; },
    setTrees(fn) { treesFn = typeof fn === 'function' ? fn : null; },
    setSurface(fn) { surfaceFn = typeof fn === 'function' ? fn : null; },
    get route() {
      const R = S.route;
      if (!R) return null;
      return Object.assign(routeSummary(), { blurb: R.def.blurb, live: R.state === 'on' ? +S.flyT.toFixed(1) : null, rings: R.rings.map((g, i) => ({ x: g.x, y: g.y, z: g.z, r: g.r, state: i < R.i ? 'done' : i === R.i ? 'next' : 'later' })) });
    },
    get canopyCue() { return S.cue; },
    get wallWarn() { return S.wall; },
    gapAhead(f) { return S.on && f && f.mode === 'wingsuit' ? gapAhead(f) : null; },
    fallCurtain(fl, y) { if (!fl || !fl.top || !fl.base) return null; const u = (fl.top.y - y) / (fl.top.y - fl.base.y); return fallCurtain(fl, fl.top.x + (fl.base.x - fl.top.x) * u, fl.top.z + (fl.base.z - fl.top.z) * u, y); },
    get homing() { return !!(S.on && S.lastF && S.lastF.mode === 'wingsuit' && homingNow(S.lastF)); },
    get zone() { return S.zone ? { x: S.zone.x, y: S.zone.y, z: S.zone.z, r: S.zone.r } : null; },
    get landing() { if (!(S.spot && !S.spot.none) && S.zone) return { x: S.zone.x, y: S.zone.y, z: S.zone.z, r: S.zone.r, zone: true, gate: null }; return S.spot && !S.spot.none ? { x: S.spot.x, y: S.spot.y, z: S.spot.z, r: S.spot.r, field: !!S.spot.field, refuge: !!S.spot.refuge, fromZone: !!S.spot.fromZone, gate: S.gate ? { x: S.gate.x, y: S.gate.y, z: S.gate.z, r: S.gate.r, passed: S.gate.passed, tried: S.gate.tried } : null } : null; },
    get gatePassed() { return !!(S.gate && S.gate.passed); },
    setReplay(on) { if (group) group.visible = S.on && !on; },
    spawnChallenge(kind, f) { if (!S.on || !f || f.mode !== 'wingsuit') return null; if (S.challenge) finishChallenge(false); const c = pick(f, null, kind); if (c) startChallenge(c, f); return c ? c.kind : null; },
    get on() { return S.on; },
    get flowOn() { return S.flowOn; },
    get legacyNotes() { return S.legacy; },
    set legacyNotes(v) { S.legacy = !!v; },
    get teach() { return S.teach; },
    set teach(v) { S.teach = !!v; },
    get markers() { return S.markers; },
    get challenge() {
      const c = S.challenge;
      if (!c) return null;
      return { id: c.id, kind: c.kind, text: c.text, keys: c.keys, pts: c.pts, tier: c.tier, progress: c.progress, timeLeft: Math.max(0, c.limit - c.t), left: Math.max(0, c.limit - c.t), limit: c.limit, dist: c.dist != null ? c.dist : null, target: c.target ? { x: c.target.x, y: c.target.y, z: c.target.z, r: c.target.r } : null };
    },
    get style() { return { value: S.style / 100, pct: Math.round(S.style), level: S.styleRank, rank: S.styleRank, name: STYLE_RANKS[S.styleRank].label, label: STYLE_RANKS[S.styleRank].label, next: S.styleRank < STYLE_RANKS.length - 1 ? STYLE_RANKS[S.styleRank + 1].at / 100 : 1, flow: S.flowOn, flowLeft: S.flowOn ? Math.max(0, FLOW.secs - S.flowT) : 0, peak: S.stylePeak / 100 }; },
    get stats() { return { done: S.done, offered: S.offered, failed: S.failed, pois: S.completed.length, found: S.found.length, poiPts: S.pts.poi, chalPts: S.pts.chal, lull: S.lull, lullMax: Math.max(S.lull, S.lullMax), flows: S.flowCount }; },
    get nearby() { return S.nearList.map((p) => p.id); }
  };
  return api;
}
