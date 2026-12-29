import { glyph, hold, glyphOf, pollDevice, onDevice, device, GLYPH_CSS } from './device.js';
import { createValleyMap } from './map.js';
import { SEASONS, SEASON_LABELS, SEASON_PARAMS } from '../season.js';

const SEASON_LABEL = Object.assign({ summer: 'Summer', autumn: 'Autumn', winter: 'Winter', spring: 'Spring' }, SEASON_LABELS || {});
const DEFAULT_SEASONS = SEASONS && SEASONS.length ? SEASONS.slice() : ['summer', 'autumn', 'winter', 'spring'];
const monthOf = (s) => (SEASON_PARAMS && SEASON_PARAMS[s] && SEASON_PARAMS[s].month) || '';

const LINE_INFO = {
  'murren-wall': { key: 'murren', blurb: 'Leave the rim below Mürren and run the west wall south, close to the limestone, then fly the canopy down to a meadow on the valley floor.' },
  'staubbach-wall': { key: 'staubbach', blurb: 'Exit high above Lauterbrunnen and follow the cliff down past Staubbach Falls, gate by gate, to a meadow on the valley floor.' },
  schwarzmonch: { key: 'schwarzmonch', blurb: 'The high line. From the east wall below the Jungfrau, seven gates and the longest drop in the valley.' }
};
const OUTCOME_TEXT = { bronze: 'Land under canopy', silver: 'All rings, then land inside the target ring', gold: 'All rings, a soft landing inside the ring' };
const FREE_INFO = { key: 'free', blurb: 'No gates and no clock. Pick an exit, then fly anywhere: tricks, close passes and new places score, and a combo keeps the points coming while you keep flying with style.' };
const EXIT_ART = { 'staubbach-falls': 'staubbach', 'wengen-wall': 'wengen', 'gimmelwald-wall': 'sefinen', 'murren-wall': 'murren', 'schwarzmonch': 'schwarzmonch' };

const CREDITS = [
  ['Terrain and imagery ©swisstopo', 'swissALTI3D heights and SWISSIMAGE aerial photos of the Lauterbrunnen valley, Federal Office of Topography swisstopo'],
  ['Buildings ©swisstopo', 'swissBUILDINGS3D 3.0'],
  ['Roads, railways, cableways and power lines ©swisstopo', 'swissTLM3D'],
  ['Rock materials', 'Marble Cliff 01, 03 and 04 by Amal Kumar, Poly Haven (CC0)'],
  ['Building textures', 'Timber, plaster, stone, roof, window and geranium textures generated for Wingline with Qwen-Image'],
  ['Pilot motion and cows', 'Universal Animation Library and Ultimate Animated Animal Pack by Quaternius (CC0)'],
  ['Ground detail', 'Meadow, forest floor, scree, gravel path and snow textures generated for Wingline with Qwen-Image'],
  [['three', 'js'].join('.'), '3D engine, MIT licence'],
  ['OpenGame SDK', 'Apache License 2.0'],
  ['Line cards and loading art', 'Frames rendered from the game itself'],
  ['Pilot voice', 'Recordings by Sadiquecat (freesound.org), CC0'],
  ['Everything else', 'Forests, pilot, canopy, sky, water, sound effects and interface are made in code for this game']
];

const SETTING_ROWS = [
  { key: 'quality', label: 'Quality', hint: 'Auto picks a level from your graphics chip and a short timing on the title, then trims resolution or detail to keep frames smooth. High adds sharper clouds, edge smoothing and denser forests.' },
  { key: 'season', label: 'Season', own: true, hint: 'Summer, autumn, winter or spring over the real valley: snow line, larches, meadows, waterfalls and light. It changes at once, behind this menu.' },
  { key: 'suit', label: 'Suit', own: true, hint: 'Wingsuit colours and print. The suit flies the same in every design.' },
  { key: 'guide', label: 'Guide line', own: true, hint: 'A dashed line through the rings. Auto shows it on a line until you have landed that line once.' },
  { key: 'volume', label: 'Volume', hint: 'Everything you hear, on top of Music and Effects.' },
  { key: 'music', label: 'Music', own: true, hint: 'Adaptive score; menus have a calm theme.' },
  { key: 'effects', label: 'Effects', own: true, hint: 'Wind, terrain rush, canopy, landings and the valley.' },
  { key: 'shake', label: 'Camera shake', hint: 'Subtle camera shake when flying fast close to terrain.' },
  { key: 'slowmo', label: 'Slow-mo replays', hint: 'Slow motion on close passes, centred gates, tricks and landings.' },
  { key: 'reducedMotion', label: 'Reduced motion', hint: 'Turns off camera shake, speed blur and interface motion.' },
  { key: 'invertPitch', label: 'Invert pitch', hint: 'Swaps dive and pull-up in wingsuit flight. The canopy keeps brakes and flare where they are.' },
  { key: 'tilt', label: 'Tilt steering', hint: 'Steer by tilting the phone like a wing. It zeroes to how you hold the phone when you jump. Off uses the thumb stick.' }
];

const CONTROL_ROWS = [
  ['sec', 'Wingsuit'],
  ['Jump from the exit', 'Space', 'jump'],
  ['Dive for speed · pull up to slow and climb', '@pitch', 'pitch'],
  ['Bank and turn', 'A D', 'steer'],
  ['Wings open: air brake, then a long flat glide', 'Space', 'open', 'hold'],
  ['Tuck: faster and steeper', 'Shift', 'fold', 'hold'],
  ['Open the canopy', 'E', 'canopy'],
  ['Look around: drag with the right mouse button', 'Right-drag', 'look'],
  ['sec', 'Canopy'],
  ['Steer', 'A D', 'steer'],
  ['Brakes · hold when FLARE shows to land soft', 'S', 'brake'],
  ['Front risers: faster and steeper', 'W', 'pitch'],
  ['sec', 'Tricks'],
  ['Barrel roll left · right', 'Shift+A Shift+D', 'roll'],
  ['Front flip · back flip', 'Shift+W Shift+S', 'flips', 'tap'],
  ['Flat spin, toward A or D', 'Q', 'spin'],
  ['Carve roll: roll while banked hard', 'Shift+A Shift+D', 'roll'],
  ['Back fly: roll onto your back, and back', 'X', 'flip'],
  ['sec', 'Game'],
  ['Camera: chase, helmet, drone', 'C', 'camera'],
  ['Next exit in free flight', 'Tab', 'exit'],
  ['Restart the run', 'R', 'restart', 'hold in flight'],
  ['After a run: highlights · full replay', 'V F', 'results'],
  ['Pause', 'Esc', 'pause']
];

const PAD_CONTROL = {
  xbox: { flips: 'D-pad ↑ ↓', spin: 'D-pad ← →', jump: 'A', pitch: 'Left stick', steer: 'Left stick', open: 'A · RT', fold: 'LT', roll: 'LB RB', flip: 'L3', canopy: 'X', look: 'Right stick', brake: 'Left stick', camera: 'Y', pause: 'Menu', results: 'Results menu', exit: 'View', restart: 'Pause menu' },
  ps: { flips: 'D-pad ↑ ↓', spin: 'D-pad ← →', jump: '✕', pitch: 'Left stick', steer: 'Left stick', open: '✕ · R2', fold: 'L2', roll: 'L1 R1', flip: 'L3', canopy: '□', look: 'Right stick', brake: 'Left stick', camera: '△', pause: 'Options', results: 'Results menu', exit: 'Create', restart: 'Pause menu' },
  nin: { flips: 'D-pad ↑ ↓', spin: 'D-pad ← →', jump: 'B', pitch: 'Left stick', steer: 'Left stick', open: 'B · ZR', fold: 'ZL', roll: 'L R', flip: 'L stick press', canopy: 'Y', look: 'Right stick', brake: 'Left stick', camera: 'X', pause: '+', results: 'Results menu', exit: '−', restart: 'Pause menu' }
};

const QUICK = [['open', 'wings open', 1], ['fold', 'tuck', 1], ['roll', 'roll'], ['flipF', 'front flip'], ['flipB', 'back flip'], ['spin', 'flat spin'], ['canopy', 'canopy'], ['look', 'look']];

const CSS = `
.wf { --m: clamp(0.85px, min(100vw / 1600, 100vh / 900), 1.6px); --ink: #f2efe8; --dim: rgba(242, 239, 232, 0.66); --faint: rgba(242, 239, 232, 0.32); --rule: rgba(242, 239, 232, 0.14); --accent: #ff7a2e; --gold: #e9bd52; --silver: #c9d1d9; --bronze: #c98552; --mint: #7cf0c8; --red: #ff5a4f;
  --display: "Bahnschrift", "Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", ui-sans-serif, system-ui, sans-serif; --text: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --fs-xs: max(11.5px, calc(var(--m) * 12.5)); --fs-s: max(12.5px, calc(var(--m) * 14)); --fs-m: max(14px, calc(var(--m) * 16.5)); --fs-l: max(16px, calc(var(--m) * 20)); --pad: max(28px, 6vw); --ease: cubic-bezier(.16, 1, .3, 1);
  position: fixed; inset: 0; z-index: 10; pointer-events: none; color: var(--ink); font-family: var(--text); font-variant-numeric: tabular-nums; line-height: 1.3; -webkit-font-smoothing: antialiased; }
.wf * { box-sizing: border-box; }
:where(.wf) button { all: unset; box-sizing: border-box; cursor: pointer; }
.wf-scrim { position: absolute; inset: 0; opacity: 0; transition: opacity 220ms ease; background: linear-gradient(90deg, rgba(6, 9, 13, 0.8) 0%, rgba(6, 9, 13, 0.5) 26%, rgba(6, 9, 13, 0.12) 44%, rgba(6, 9, 13, 0) 55%), linear-gradient(0deg, rgba(6, 9, 13, 0.4) 0%, rgba(6, 9, 13, 0) 14%); }
.wf.s-pause .wf-scrim, .wf.s-settings.from-pause .wf-scrim, .wf.s-controls.from-pause .wf-scrim { background: linear-gradient(90deg, rgba(6, 9, 13, 0.86) 0%, rgba(6, 9, 13, 0.62) 34%, rgba(6, 9, 13, 0.3) 70%, rgba(6, 9, 13, 0.22) 100%); }
.wf.s-credits .wf-scrim, .wf.s-controls .wf-scrim { background: linear-gradient(90deg, rgba(6, 9, 13, 0.88) 0%, rgba(6, 9, 13, 0.76) 42%, rgba(6, 9, 13, 0.56) 74%, rgba(6, 9, 13, 0.46) 100%); }
.wf-credits, .wf-controls { text-shadow: 0 1px 3px rgba(0, 0, 0, 0.55); }
.wf.s-free .wf-scrim { background: linear-gradient(90deg, rgba(6, 9, 13, 0.82) 0%, rgba(6, 9, 13, 0.62) 30%, rgba(6, 9, 13, 0.3) 58%, rgba(6, 9, 13, 0.22) 100%), linear-gradient(0deg, rgba(6, 9, 13, 0.62) 0%, rgba(6, 9, 13, 0) 45%); }
.wf.s-lines .wf-scrim { background: linear-gradient(90deg, rgba(6, 9, 13, 0.82) 0%, rgba(6, 9, 13, 0.62) 30%, rgba(6, 9, 13, 0.34) 58%, rgba(6, 9, 13, 0.28) 100%), linear-gradient(0deg, rgba(6, 9, 13, 0.6) 0%, rgba(6, 9, 13, 0) 45%); }
.wf.on .wf-scrim { opacity: 1; }
.wf-s { position: absolute; inset: 0; display: none; pointer-events: auto; }
.wf-s.on { display: block; }
.wf-s.on .wf-in { animation: wf-in 220ms var(--ease) both; }
@keyframes wf-in { from { opacity: 0; translate: calc(var(--m) * -10) 0; } to { opacity: 1; translate: 0 0; } }
html.reduce-motion .wf-s.on .wf-in { animation: none; }
.wf-col { position: absolute; left: var(--pad); top: 50%; transform: translateY(-50%); width: min(calc(var(--m) * 460), calc(100vw - 2 * var(--pad))); max-height: calc(100vh - 2 * max(16px, calc(var(--m) * 40))); overflow: auto; scrollbar-width: none; }
.wf-col::-webkit-scrollbar { display: none; }
.wf-col.wide { width: min(calc(var(--m) * 640), calc(100vw - 2 * var(--pad))); }
.wf-word { margin: 0; font-family: var(--display); font-stretch: 87.5%; font-weight: 700; font-size: calc(var(--m) * 70); line-height: 0.95; letter-spacing: 0.13em; text-transform: uppercase; margin-right: -0.13em; text-shadow: 0 calc(var(--m) * 2) calc(var(--m) * 18) rgba(0, 0, 0, 0.35); }
@font-face { font-family: 'mentrialogo'; src: url('./textures/ui/mentrialogofont.woff2') format('woff2'); font-display: swap; }
.wf-rulerow { display: flex; align-items: center; gap: calc(var(--m) * 14); }
.wf-by { font-size: var(--fs-xs); color: var(--dim); letter-spacing: 0.06em; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5); }
.wf-by b { font-family: 'mentrialogo', var(--display); font-weight: 800; font-size: 1.2em; letter-spacing: 0.02em; color: var(--ink); }
.wf-by b .wf-ai { font-style: normal; color: #99fe1a; }
.wf-rule { width: calc(var(--m) * 46); height: max(2px, calc(var(--m) * 2.5)); background: var(--accent); margin: calc(var(--m) * 16) 0 calc(var(--m) * 12); }
.wf-place { margin: 0 0 calc(var(--m) * 34); display: flex; flex-wrap: wrap; gap: calc(var(--m) * 6) calc(var(--m) * 14); align-items: baseline; font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-s); letter-spacing: 0.2em; text-transform: uppercase; color: var(--dim); font-weight: 600; }
.wf-place b { color: var(--ink); font-weight: 700; }
.wf-h { margin: 0; font-family: var(--display); font-stretch: 87.5%; font-weight: 700; font-size: calc(var(--m) * 46); line-height: 1; letter-spacing: 0.08em; text-transform: uppercase; }
.wf-sub { margin: calc(var(--m) * 12) 0 calc(var(--m) * 26); font-size: var(--fs-s); color: var(--dim); letter-spacing: 0.04em; }
.wf-nav { display: grid; gap: calc(var(--m) * 4); }
.wf-row { position: relative; display: flex; justify-content: space-between; align-items: center; gap: calc(var(--m) * 16); min-height: max(36px, calc(var(--m) * 50)); padding: calc(var(--m) * 6) calc(var(--m) * 18) calc(var(--m) * 6) calc(var(--m) * 20); font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-l); font-weight: 650; letter-spacing: 0.07em; text-transform: uppercase; color: rgba(242, 239, 232, 0.86); background: rgba(9, 13, 18, 0.28); border-left: max(2px, calc(var(--m) * 3)) solid transparent; transition: background 120ms ease, color 120ms ease, border-color 120ms ease; }
.wf-row > span { font-family: var(--text); font-size: var(--fs-xs); font-weight: 550; letter-spacing: 0.04em; text-transform: none; color: var(--dim); text-align: right; }
.wf-row.focus { background: rgba(242, 239, 232, 0.12); color: var(--ink); border-left-color: var(--accent); }
.wf-row.fly { font-size: calc(var(--fs-l) * 1.15); letter-spacing: 0.1em; color: var(--ink); }
.wf-row.focus > span { color: rgba(242, 239, 232, 0.86); }
.wf-row.arm { border-left-color: var(--red); }
.wf-row.set > span { display: flex; align-items: center; gap: calc(var(--m) * 4); font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-m); font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: var(--ink); }
.wf-row.set i { font-style: normal; display: inline-grid; place-items: center; width: max(22px, calc(var(--m) * 28)); height: max(22px, calc(var(--m) * 28)); color: var(--faint); transition: color 120ms ease; font-family: var(--text); }
.wf-row.set.focus i, .wf-row.set:hover i { color: var(--ink); }
.wf-row.set b { min-width: calc(var(--m) * 132); text-align: center; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; gap: calc(var(--m) * 8); }
.wf-sw { display: inline-flex; gap: max(2px, calc(var(--m) * 2)); }
.wf-sw u { display: block; width: max(8px, calc(var(--m) * 10)); height: max(14px, calc(var(--m) * 16)); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.2); }
.wf-top5 { display: grid; gap: calc(var(--m) * 5); margin-top: calc(var(--m) * 14); font-size: var(--fs-xs); color: var(--dim); }
.wf-top5 div { display: grid; grid-template-columns: 2.2em 1fr auto; gap: calc(var(--m) * 8); }
.wf-top5 div.me { color: var(--ink); }
.wf-who { color: var(--ink); }
.wf-ach { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: calc(var(--m) * 6) calc(var(--m) * 20); margin: 0 0 calc(var(--m) * 22); }
.wf-ach .wf-ch { font-size: var(--fs-xs); }
.wf-hint { margin-top: calc(var(--m) * 16); min-height: calc(var(--m) * 44); font-size: var(--fs-s); line-height: 1.55; color: var(--dim); max-width: calc(var(--m) * 560); }
.wf-prog { margin-top: calc(var(--m) * 28); display: flex; flex-wrap: wrap; gap: calc(var(--m) * 8) calc(var(--m) * 22); font-size: var(--fs-xs); color: var(--dim); letter-spacing: 0.04em; }
.wf-prog b { color: var(--ink); font-weight: 650; }
.wf-prog .m { display: inline-flex; align-items: center; gap: calc(var(--m) * 6); }
.wf-medal { display: inline-block; flex: none; width: max(10px, calc(var(--m) * 12)); height: max(10px, calc(var(--m) * 12)); border-radius: 50%; box-shadow: inset 0 0 0 max(1.5px, calc(var(--m) * 1.5)) var(--faint); vertical-align: -0.1em; }
.wf-medal.gold { background: var(--gold); box-shadow: inset 0 0 0 max(1.5px, calc(var(--m) * 2)) rgba(0, 0, 0, 0.18); }
.wf-medal.silver { background: var(--silver); box-shadow: inset 0 0 0 max(1.5px, calc(var(--m) * 2)) rgba(0, 0, 0, 0.18); }
.wf-medal.bronze { background: var(--bronze); box-shadow: inset 0 0 0 max(1.5px, calc(var(--m) * 2)) rgba(0, 0, 0, 0.18); }
.wf-foot { position: absolute; left: var(--pad); right: var(--pad); bottom: max(14px, calc(var(--m) * 26)); display: flex; justify-content: space-between; align-items: center; gap: calc(var(--m) * 18); font-size: var(--fs-xs); color: var(--dim); letter-spacing: 0.03em; pointer-events: none; }
.wf-keys { display: flex; flex-wrap: wrap; gap: calc(var(--m) * 6) calc(var(--m) * 20); align-items: center; }
.wf-keys > span, .wf-keys > button { display: inline-flex; align-items: center; gap: calc(var(--m) * 6); pointer-events: auto; }
.wf-keys > button:hover { color: var(--ink); }
html[data-input="touch"] .wf-keys > span { display: none; }
html[data-input="touch"] .wf-keys > button { min-height: 40px; padding: 0 calc(var(--m) * 10); border: 1px solid var(--rule); border-radius: 8px; }
.wf-copy { opacity: 0.85; white-space: nowrap; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6); }
.wf-foot > button.wf-cred { all: unset; display: inline-flex !important; align-items: center; gap: 0.35em; white-space: nowrap; cursor: pointer; pointer-events: auto; font: inherit; color: inherit; letter-spacing: inherit; }
.wf-cred u { text-decoration-color: rgba(242, 239, 232, 0.4); text-underline-offset: 0.2em; }
.wf-cred:hover, .wf-cred:focus-visible { color: var(--ink); opacity: 1; }
.wf-foot > button.wf-cred > .wf-ck { display: inline-block !important; width: auto !important; font-size: max(11px, 0.85em); line-height: 1.3; padding: 0 0.4em; border: 1px solid rgba(242, 239, 232, 0.35); border-radius: 3px; }
.wf-lines .wf-top { position: absolute; left: var(--pad); right: var(--pad); top: max(18px, calc(var(--m) * 40)); display: flex; justify-content: space-between; align-items: flex-end; gap: calc(var(--m) * 20); flex-wrap: wrap; }
.wf-lines .wf-h { font-size: calc(var(--m) * 38); }
.wf-tab { padding: calc(var(--m) * 8) calc(var(--m) * 14); font-family: var(--display); font-stretch: 87.5%; font-weight: 650; font-size: var(--fs-m); letter-spacing: 0.12em; text-transform: uppercase; color: var(--dim); border-bottom: max(2px, calc(var(--m) * 2.5)) solid transparent; transition: color 120ms ease, border-color 120ms ease; }
.wf-tab:hover { color: var(--ink); }
.wf-tab.on { color: var(--ink); border-bottom-color: var(--accent); }
.wf-lbody { position: absolute; left: var(--pad); right: var(--pad); top: calc(max(18px, calc(var(--m) * 40)) + calc(var(--m) * 70)); bottom: calc(max(14px, calc(var(--m) * 26)) + calc(var(--m) * 44)); display: grid; grid-template-columns: min(calc(var(--m) * 430), 36vw) minmax(0, 1fr); gap: calc(var(--m) * 30); max-width: calc(var(--m) * 1560); align-items: start; min-height: 0; }
.wf-list { display: grid; gap: calc(var(--m) * 4); align-content: start; min-height: 0; overflow: auto; scrollbar-width: none; max-height: 100%; }
.wf-list::-webkit-scrollbar { display: none; }
.wf-lrow { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: calc(var(--m) * 4) calc(var(--m) * 12); min-height: max(40px, calc(var(--m) * 56)); padding: calc(var(--m) * 7) calc(var(--m) * 14) calc(var(--m) * 7) calc(var(--m) * 18); background: rgba(9, 13, 18, 0.42); border-left: max(2px, calc(var(--m) * 3)) solid transparent; transition: background 120ms ease, border-color 120ms ease; }
.wf-lrow.focus { background: rgba(242, 239, 232, 0.13); border-left-color: var(--accent); }
.wf-lrow .n { font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-l); font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: rgba(242, 239, 232, 0.88); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.5; }
.wf-lrow.focus .n { color: var(--ink); }
.wf-lrow .d { grid-column: 1; font-size: var(--fs-xs); color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.6; }
.wf-lrow .r { grid-column: 2; grid-row: 1 / span 2; display: grid; justify-items: end; gap: calc(var(--m) * 5); }
.wf-lrow .sn { font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-xs); font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; color: var(--dim); }
.wf-pips { display: flex; gap: max(3px, calc(var(--m) * 4)); }
.wf-pip { width: max(8px, calc(var(--m) * 9)); height: max(8px, calc(var(--m) * 9)); border-radius: 50%; box-shadow: inset 0 0 0 max(1.2px, calc(var(--m) * 1.3)) var(--faint); }
.wf-pip.cur { box-shadow: inset 0 0 0 max(1.2px, calc(var(--m) * 1.3)) var(--ink); }
.wf-pip.gold { background: var(--gold); box-shadow: none; }
.wf-pip.silver { background: var(--silver); box-shadow: none; }
.wf-pip.bronze { background: var(--bronze); box-shadow: none; }
.wf-pip.flown { background: rgba(242, 239, 232, 0.38); box-shadow: none; }
.wf-prev { display: grid; gap: calc(var(--m) * 16); min-width: 0; min-height: 0; }
.wf-art { position: relative; width: min(100%, calc(48vh * 16 / 9)); aspect-ratio: 16 / 9; overflow: hidden; background: #26313b; outline: 1px solid var(--rule); outline-offset: -1px; box-shadow: 0 calc(var(--m) * 14) calc(var(--m) * 40) rgba(0, 0, 0, 0.35); }
.wf-art img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; opacity: 0; transition: opacity 200ms ease; }
.wf-art img.ok { opacity: 1; }
.wf-art img.old { opacity: 0; }
.wf-art::after { content: ""; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(6, 9, 13, 0) 50%, rgba(6, 9, 13, 0.62) 100%); pointer-events: none; }
.wf-badge { position: absolute; z-index: 1; left: calc(var(--m) * 16); top: calc(var(--m) * 14); display: flex; gap: calc(var(--m) * 6); align-items: center; font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-xs); font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7); }
.wf-ss { position: absolute; z-index: 1; left: calc(var(--m) * 10); right: calc(var(--m) * 10); bottom: calc(var(--m) * 6); display: flex; align-items: center; gap: calc(var(--m) * 2); flex-wrap: wrap; }
.wf-ss .wf-tab { display: inline-flex; align-items: center; gap: calc(var(--m) * 7); text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7); }
.wf-ss .wl-k { margin: 0 calc(var(--m) * 4); }
.wf-tag { display: inline-block; padding: calc(var(--m) * 2) calc(var(--m) * 7); font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-xs); font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: #0b1015; background: var(--accent); }
.wf-count { font-size: var(--fs-xs); color: var(--dim); letter-spacing: 0.06em; }
.wf-detail { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 0.85fr) minmax(0, 1.2fr); gap: calc(var(--m) * 26); min-height: 0; }
.wf-dname { font-family: var(--display); font-stretch: 87.5%; font-size: calc(var(--m) * 30); font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; line-height: 1.05; }
.wf-blurb { margin: calc(var(--m) * 8) 0 calc(var(--m) * 14); font-size: var(--fs-s); line-height: 1.5; color: rgba(242, 239, 232, 0.8); }
.wf-stats { display: flex; flex-wrap: wrap; gap: calc(var(--m) * 10) calc(var(--m) * 26); }
.wf-stat { display: grid; gap: calc(var(--m) * 2); }
.wf-stat b { font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-l); font-weight: 700; letter-spacing: 0.03em; }
.wf-lbl { font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-xs); letter-spacing: 0.16em; text-transform: uppercase; color: var(--dim); font-weight: 650; }
.wf-mlist { display: grid; gap: calc(var(--m) * 7); margin-top: calc(var(--m) * 10); }
.wf-mrow { display: grid; grid-template-columns: auto 1fr auto; gap: calc(var(--m) * 10); align-items: center; font-size: var(--fs-s); color: var(--dim); }
.wf-mrow b { font-weight: 650; color: var(--dim); }
.wf-mrow.out { grid-template-columns: auto 1fr; align-items: start; line-height: 1.35; }
.wf-mrow.out .wf-medal { margin-top: 0.2em; }
.wf-mrow.out b { display: none; }
.wf-mrow.got, .wf-mrow.got b { color: var(--ink); }
.wf-best { margin-top: calc(var(--m) * 12); display: flex; gap: calc(var(--m) * 10); align-items: baseline; font-size: var(--fs-s); color: var(--dim); }
.wf-best b { font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-l); color: var(--ink); font-weight: 700; }
.wf-clist { display: grid; gap: calc(var(--m) * 8); margin-top: calc(var(--m) * 10); }
.wf-ch { display: grid; grid-template-columns: max(14px, calc(var(--m) * 16)) 1fr; gap: calc(var(--m) * 8); align-items: start; font-size: var(--fs-s); color: var(--dim); line-height: 1.35; }
.wf-ch::before { content: ""; width: max(9px, calc(var(--m) * 10)); height: max(9px, calc(var(--m) * 10)); margin-top: 0.3em; border-radius: 50%; box-shadow: inset 0 0 0 max(1.5px, calc(var(--m) * 1.5)) var(--faint); justify-self: center; }
.wf-ch.done { color: var(--ink); }
.wf-ch.done::before { background: var(--mint); box-shadow: none; }
.wf-stats-grid { display: grid; grid-template-columns: repeat(3, auto); justify-content: start; gap: calc(var(--m) * 6) calc(var(--m) * 34); margin: 0 0 calc(var(--m) * 26); }
.wf-stats-grid b { font-family: var(--display); font-stretch: 87.5%; font-size: calc(var(--m) * 26); font-weight: 700; letter-spacing: 0.02em; }
.wf-ctl { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: calc(var(--m) * 7) calc(var(--m) * 22); align-items: baseline; font-size: var(--fs-s); margin-bottom: calc(var(--m) * 22); }
.wf-ctl .sec { grid-column: 1 / -1; margin-top: calc(var(--m) * 10); padding-bottom: calc(var(--m) * 4); border-bottom: 1px solid var(--rule); }
.wf-ctl .k { white-space: nowrap; text-align: right; }
.wf-ctl .p { white-space: nowrap; color: var(--dim); font-size: var(--fs-xs); text-align: right; min-width: calc(var(--m) * 90); }
.wf-ctl .head { color: var(--dim); }
.wf-cred { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: calc(var(--m) * 14) calc(var(--m) * 34); margin-bottom: calc(var(--m) * 24); font-size: var(--fs-s); line-height: 1.45; }
.wf-credits .wf-col { width: min(calc(var(--m) * 1040), calc(100vw - 2 * var(--pad))); }
.wf-cred b { display: block; font-family: var(--display); font-stretch: 87.5%; font-size: var(--fs-m); letter-spacing: 0.06em; text-transform: uppercase; font-weight: 700; }
.wf-cred span { color: var(--dim); }
.wf-controls .wf-col { width: min(calc(var(--m) * 1180), calc(100vw - 2 * var(--pad))); }
.wf-ctl2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 calc(var(--m) * 48); align-items: start; }
.wf-ctl .k { display: inline-flex; justify-content: flex-end; align-items: center; gap: 0; flex-wrap: nowrap; }
.wf-ctl .k .wf-or { margin: 0 calc(var(--m) * 5); color: var(--faint); }
.wf-ctl .hn { color: var(--dim); font-size: var(--fs-xs); margin-left: calc(var(--m) * 6); }
.wf-ctabs { display: flex; align-items: center; gap: calc(var(--m) * 4); margin: calc(var(--m) * -10) 0 calc(var(--m) * 14); }
.wf-ctabs:empty { display: none; }
.wf-ctabk { margin-left: calc(var(--m) * 10); color: var(--dim); }
.wf-trk { grid-template-columns: minmax(0, 1fr) auto; }
.wf-trk .k { gap: calc(var(--m) * 5); }
.wf-trk > span:not(.head) em { display: block; font-style: normal; font-size: var(--fs-xs); color: var(--dim); margin-top: calc(var(--m) * 2); line-height: 1.35; }
.wf-trk .k.pts { font-family: var(--display); font-stretch: 87.5%; font-weight: 700; color: var(--gold); }
.wf-quick { display: grid; grid-template-columns: repeat(2, max-content); gap: calc(var(--m) * 7) calc(var(--m) * 28); margin: 0 0 calc(var(--m) * 24); font-size: var(--fs-xs); color: var(--dim); }
.wf-quick span { display: inline-flex; align-items: center; gap: calc(var(--m) * 5); white-space: nowrap; }
.wf-map { position: relative; width: min(100%, calc(50vh * 2)); aspect-ratio: 2 / 1; background: #121a21; outline: 1px solid var(--rule); outline-offset: -1px; box-shadow: 0 calc(var(--m) * 14) calc(var(--m) * 40) rgba(0, 0, 0, 0.35); overflow: hidden; }
.wf-map canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.wf-ssrow { display: flex; align-items: center; gap: calc(var(--m) * 2); flex-wrap: wrap; margin-top: calc(var(--m) * -6); }
.wf-ssrow .wf-tab { display: inline-flex; align-items: center; gap: calc(var(--m) * 7); }
.wf-ssrow .wl-k { margin: 0 calc(var(--m) * 4); }
.wf-poi { display: grid; grid-template-columns: max(14px, calc(var(--m) * 16)) 1fr auto; gap: calc(var(--m) * 8); align-items: start; font-size: var(--fs-s); color: var(--dim); line-height: 1.35; }
.wf-poi::before { content: ""; width: max(8px, calc(var(--m) * 9)); height: max(8px, calc(var(--m) * 9)); margin-top: 0.32em; transform: rotate(45deg); box-shadow: inset 0 0 0 max(1.5px, calc(var(--m) * 1.5)) var(--faint); justify-self: center; }
.wf-poi.done { color: var(--ink); }
.wf-poi.seen::before { box-shadow: inset 0 0 0 max(1.5px, calc(var(--m) * 1.5)) var(--mint); }
.wf-poi.done::before { background: var(--mint); box-shadow: none; }
.wf-poi i { font-style: normal; }
.wf-hrow { width: 100%; text-align: left; cursor: pointer; }
.wf-hrow:hover { color: var(--ink); }
.wf-poi b { font-weight: 500; color: var(--faint); font-size: var(--fs-xs); white-space: nowrap; }
.wf-tagm { background: var(--mint); }
.wf-k { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; min-width: 1.9em; height: 1.6em; padding: 0 0.45em; border: 1px solid rgba(242, 239, 232, 0.6); border-radius: 0.28em; font: 600 max(11px, 0.82em)/1 var(--text); letter-spacing: 0.02em; color: var(--ink); background: rgba(8, 12, 16, 0.35); white-space: nowrap; text-transform: none; }
${GLYPH_CSS.replace(/\.wl-k/g, '.wf .wl-k')}
.wf .wl-k { font-size: max(11px, 0.82em); }
#veil .wv { position: absolute; inset: 0; display: none; }
#veil.on .wv { display: block; }
#veil .wv-art { position: absolute; inset: 0; background: #1b2530 center / cover no-repeat; }
#veil .wv-art::after { content: ""; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(6, 9, 13, 0.1) 40%, rgba(6, 9, 13, 0.8) 100%); }
#veil .wv-box { position: absolute; left: max(28px, 6vw); bottom: max(28px, 9vh); color: #f2efe8; display: grid; gap: max(6px, calc(var(--m, 1px) * 8)); --m: clamp(0.85px, min(100vw / 1600, 100vh / 900), 1.6px); }
#veil .wv-k { font: 650 max(12px, calc(var(--m) * 14)) / 1 "Bahnschrift", "Avenir Next Condensed", "Arial Narrow", system-ui, sans-serif; letter-spacing: 0.2em; text-transform: uppercase; color: rgba(242, 239, 232, 0.72); }
#veil .wv-n { font: 700 calc(var(--m) * 48) / 1 "Bahnschrift", "Avenir Next Condensed", "Arial Narrow", system-ui, sans-serif; letter-spacing: 0.08em; text-transform: uppercase; text-shadow: 0 2px 14px rgba(0, 0, 0, 0.4); }
#veil .wv-s { font: 500 max(12.5px, calc(var(--m) * 14)) / 1.4 ui-sans-serif, system-ui, sans-serif; color: rgba(242, 239, 232, 0.8); letter-spacing: 0.03em; }
#veil .wv-s { animation: wv-pulse 1.6s ease-in-out infinite alternate; }
@keyframes wv-pulse { from { opacity: 0.9; } to { opacity: 0.5; } }
html.reduce-motion #veil .wv-s { animation: none; }
#veil.on ~ #hud #msg { visibility: hidden; }
@media (max-width: 999px) {
  .wf-ctl2 { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 1250px) {
  .wf-detail { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); row-gap: calc(var(--m) * 14); }
  .wf-detail > :first-child { grid-column: 1 / -1; }
  .wf-detail .wf-blurb { display: none; }
}
@media (max-height: 899px) {
  .wf-ach { display: none; }
  .wf-settings .wf-row { min-height: max(30px, calc(var(--m) * 42)); padding-top: calc(var(--m) * 3); padding-bottom: calc(var(--m) * 3); }
  .wf-settings .wf-nav { gap: max(2px, calc(var(--m) * 3)); }
  .wf-settings .wf-hint { margin-top: calc(var(--m) * 10); min-height: calc(var(--m) * 36); }
}
@media (max-height: 620px) {
  .wf-title .wf-col { top: calc(50% - max(10px, 3vh)); max-height: calc(100vh - max(56px, 15vh)); }
  .wf-title .wf-word { font-size: clamp(30px, 9vh, calc(var(--m) * 70)); }
  .wf-title .wf-rule { margin: max(6px, 1.6vh) 0 max(5px, 1.2vh); }
  .wf-title .wf-place { margin-bottom: max(8px, 2.4vh); }
  .wf-title .wf-nav { gap: 2px; }
  .wf-title .wf-row { min-height: max(26px, 6.8vh); padding-top: 2px; padding-bottom: 2px; font-size: max(14px, 3.4vh); }
  .wf-title .wf-row.fly { font-size: max(16px, 3.9vh); }
  .wf-title .wf-prog { display: none; }
}
@media (max-height: 680px) {
  .wf-free .wf-lrow { grid-template-columns: minmax(0, 1fr) auto; }
  .wf-free .wf-lrow .d { display: none; }
  .wf-free .wf-lrow .r { grid-row: 1; }
}
@media (max-height: 760px) {
  .wf-art { width: min(100%, calc(38vh * 16 / 9)); }
  .wf-map { width: min(100%, calc(40vh * 2)); }
  .wf-free .wf-map { width: min(100%, calc(34vh * 2)); }
  .wf-free .wf-lrow { min-height: max(34px, calc(var(--m) * 44)); padding-top: calc(var(--m) * 4); padding-bottom: calc(var(--m) * 4); }
  .wf-free .wf-poi:nth-child(n+4), .wf-free .wf-poi i, .wf-free .wf-detail > :last-child .wf-clist { display: none; }
  .wf-free .wf-prev { gap: calc(var(--m) * 10); }
  .wf-ss .wf-tab { padding-left: calc(var(--m) * 9); padding-right: calc(var(--m) * 9); }
  .wf-trk > span:not(.head) em { display: none; }
  .wf-ctabs { margin: 0 0 calc(var(--m) * 8); }
  .wf-quick { margin-bottom: calc(var(--m) * 14); gap: calc(var(--m) * 4) calc(var(--m) * 22); }
  .wf-blurb { display: none; }
  .wf-ctl { gap: calc(var(--m) * 3) calc(var(--m) * 18); margin-bottom: calc(var(--m) * 12); }
  .wf-ctl .sec { margin-top: calc(var(--m) * 6); }
  .wf-controls .wf-sub, .wf-settings .wf-sub, .wf-credits .wf-sub { display: none; }
  .wf-cred { gap: calc(var(--m) * 10) calc(var(--m) * 28); line-height: 1.35; margin-bottom: calc(var(--m) * 14); }
  .wf-controls .wf-h, .wf-settings .wf-h, .wf-credits .wf-h { font-size: calc(var(--m) * 38); margin-bottom: calc(var(--m) * 14); }
  .wf-row { min-height: max(32px, calc(var(--m) * 44)); }
  .wf-place { margin-bottom: calc(var(--m) * 22); }
}
`;

function el(tag, cls, parent, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  if (parent) parent.appendChild(e);
  return e;
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function fmt(n) {
  n = Math.round(n || 0);
  return n.toLocaleString('en-US');
}

function fmtPar(s) {
  if (!(s > 0)) return '–';
  const m = Math.floor(s / 60);
  const r = Math.round(s - m * 60);
  return m + ':' + (r < 10 ? '0' : '') + r;
}

function cap(s) {
  return SEASON_LABEL[s] || (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
}

export function lineArt(key, season) {
  return './textures/ui/card-' + key + '-' + (season || 'summer') + '.webp';
}

export function createFront(opts) {
  opts = opts || {};
  const lines = opts.lines || [];
  const freeExits = opts.freeExits || [];
  const on = opts.on || {};
  const audio = opts.audio || { event() {} };
  const settings = opts.settings || {};
  const seasons = (opts.seasons && opts.seasons.length ? opts.seasons : DEFAULT_SEASONS).slice();
  const savedSeason = () => {
    try {
      let v = localStorage.getItem('wl.season');
      if (v && v.charAt(0) === '"') v = JSON.parse(v);
      return v && seasons.includes(v) ? v : null;
    } catch (_) { return null; }
  };
  let localSeason = settings.season && seasons.includes(settings.season) ? settings.season : savedSeason() || seasons[0];
  const seasonObj = () => opts.season || (typeof window !== 'undefined' && window.__wingsuit && window.__wingsuit.season) || null;
  const season = () => {
    let s = null;
    try { const so = seasonObj(); s = opts.getSeason ? opts.getSeason() : so ? so.name : null; } catch (_) { s = null; }
    return s && seasons.includes(s) ? s : localSeason;
  };
  const allSuits = () => { try { const s = opts.suits ? (typeof opts.suits === 'function' ? opts.suits() : opts.suits) : null; return Array.isArray(s) && s.length ? s : null; } catch (_) { return null; } };
  const suitStates = () => { try { const st = opts.suitState ? opts.suitState() : null; return Array.isArray(st) ? st : null; } catch (_) { return null; } };
  const suits = () => {
    const all = allSuits();
    if (!all) return null;
    const st = suitStates();
    if (!st) return all;
    const open = all.filter((x) => { const e = st.find((y) => y.id === x.id); return !e || e.unlocked; });
    return open.length ? open : all.slice(0, 1);
  };
  function suitColors(x) {
    if (!x) return [];
    if (Array.isArray(x.colors)) return x.colors.slice(0, 3);
    const p = x.pal || {};
    return [p.base, p.panel, p.accent].filter((n) => Number.isFinite(n)).map((n) => '#' + (n >>> 0).toString(16).padStart(6, '0'));
  }
  function suitHint() {
    const all = allSuits();
    const st = suitStates();
    if (!all || !st) return SETTING_ROWS.find((r) => r.key === 'suit').hint;
    const open = suits().length;
    const next = st.find((e) => !e.unlocked && all.some((x) => x.id === e.id));
    const nm = next ? (all.find((x) => x.id === next.id) || {}).name : '';
    return open + ' of ' + all.length + ' suits unlocked.' + (next ? ' Next: ' + nm + ', ' + String(next.text || '').replace(/^./, (c) => c.toLowerCase()) + '.' : ' Every suit is yours.') + ' The suit flies the same in every design.';
  }

  if (!document.getElementById('wf-style')) {
    const st = document.createElement('style');
    st.id = 'wf-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  document.documentElement.classList.add('wl-front');
  document.documentElement.dataset.season = season();

  const root = el('div', 'wf', opts.root || document.body);
  root.id = 'wl-front';
  el('div', 'wf-scrim', root);

  let screen = 'loading';
  let ret = { settings: 'title', controls: 'title' };
  let focus = 0;
  const focusMem = {};
  let armed = null;
  let armTimer = 0;

  const sTitle = el('section', 'wf-s wf-title', root);
  const tCol = el('div', 'wf-col wf-in', sTitle);
  el('h1', 'wf-word', tCol, 'Wingline');
  const tRuleRow = el('div', 'wf-rulerow', tCol);
  el('div', 'wf-rule', tRuleRow);
  el('span', 'wf-by', tRuleRow, 'by <b>MENTRIA<i class="wf-ai">AI</i></b>');
  const tPlace = el('p', 'wf-place', tCol);
  const tNav = el('nav', 'wf-nav', tCol);
  const tProg = el('div', 'wf-prog', tCol);
  const tFoot = el('div', 'wf-foot', sTitle);
  const tKeys = el('div', 'wf-keys', tFoot);
  const tCred = el('button', 'wf-copy wf-cred', tFoot, '<u>Credits</u><span class="wf-ck">C</span>');
  tCred.type = 'button';
  tCred.addEventListener('click', () => { if (screen === 'title') { audio.event('uiClick'); show('credits'); } });

  const sLines = el('section', 'wf-s wf-lines', root);
  const lTop = el('div', 'wf-top wf-in', sLines);
  el('h2', 'wf-h', lTop, 'Challenges');
  const lCount = el('div', 'wf-count', lTop);
  const lBody = el('div', 'wf-lbody wf-in', sLines);
  const lList = el('nav', 'wf-list', lBody);
  const lPrev = el('div', 'wf-prev', lBody);
  const lArt = el('div', 'wf-art', lPrev);
  const lImgs = [el('img', '', lArt), el('img', '', lArt)];
  for (const im of lImgs) { im.alt = ''; im.decoding = 'async'; }
  let lFront = 0;
  const lBadge = el('div', 'wf-badge', lArt);
  const lSS = el('div', 'wf-ss', lArt);
  const lDetail = el('div', 'wf-detail', lPrev);
  const lFoot = el('div', 'wf-foot', sLines);
  const lKeys = el('div', 'wf-keys', lFoot);

  const sFree = el('section', 'wf-s wf-lines wf-free', root);
  const fTop = el('div', 'wf-top wf-in', sFree);
  el('h2', 'wf-h', fTop, 'Free flight');
  const fCount = el('div', 'wf-count', fTop);
  const fBody = el('div', 'wf-lbody wf-in', sFree);
  const fList = el('nav', 'wf-list', fBody);
  const fPrev = el('div', 'wf-prev', fBody);
  const vmap = createValleyMap({ heightAt: opts.heightAt });
  fPrev.appendChild(vmap.el);
  const fSS = el('div', 'wf-ssrow', fPrev);
  const fDetail = el('div', 'wf-detail', fPrev);
  const fFoot = el('div', 'wf-foot', sFree);
  const fKeys = el('div', 'wf-keys', fFoot);

  const sSet = el('section', 'wf-s wf-settings', root);
  const setCol = el('div', 'wf-col wide wf-in', sSet);
  el('h2', 'wf-h', setCol, 'Settings');
  el('p', 'wf-sub', setCol, 'Left and right change the setting. Changes save at once.');
  const setNav = el('nav', 'wf-nav', setCol);
  const setHint = el('p', 'wf-hint', setCol);
  const setFoot = el('div', 'wf-foot', sSet);
  const setKeys = el('div', 'wf-keys', setFoot);

  const sCtl = el('section', 'wf-s wf-controls', root);
  const ctlCol = el('div', 'wf-col wide wf-in', sCtl);
  el('h2', 'wf-h', ctlCol, 'Controls');
  const ctlSub = el('p', 'wf-sub', ctlCol);
  const ctlTabs = el('div', 'wf-ctabs', ctlCol);
  let ctlTab = 'keys';
  let trickMod = null;
  import('../tricks.js').then((m) => { trickMod = m && Array.isArray(m.TRICK_LIST) ? m : null; if (screen === 'controls') buildControls(); }).catch(() => {});
  const ctlGrid = el('div', 'wf-ctl2', ctlCol);
  const ctlNav = el('nav', 'wf-nav', ctlCol);
  const ctlFoot = el('div', 'wf-foot', sCtl);
  const ctlKeys = el('div', 'wf-keys', ctlFoot);

  const sCred = el('section', 'wf-s wf-credits', root);
  const credCol = el('div', 'wf-col wide wf-in', sCred);
  el('h2', 'wf-h', credCol, 'Credits');
  el('p', 'wf-sub', credCol, 'Wingline, made for the OpenGame Game Jam');
  const credList = el('div', 'wf-cred', credCol);
  const credNav = el('nav', 'wf-nav', credCol);
  const credFoot = el('div', 'wf-foot', sCred);
  const credKeys = el('div', 'wf-keys', credFoot);

  const sPause = el('section', 'wf-s wf-pause', root);
  const pCol = el('div', 'wf-col wf-in', sPause);
  el('h2', 'wf-h', pCol, 'Paused');
  const pWhere = el('p', 'wf-sub', pCol);
  const pStats = el('div', 'wf-stats-grid', pCol);
  const pQuick = el('div', 'wf-quick', pCol);
  const pNav = el('nav', 'wf-nav', pCol);
  const pFoot = el('div', 'wf-foot', sPause);
  const pKeys = el('div', 'wf-keys', pFoot);

  const sections = { title: sTitle, lines: sLines, free: sFree, settings: sSet, controls: sCtl, credits: sCred, pause: sPause };

  const og = opts.og || null;
  let player = null;
  if (og && typeof og.onPlayer === 'function') {
    try { og.onPlayer((p) => { const n = p && p.name ? String(p.name) : null; if (n !== player) { player = n; if (screen === 'title') buildTitle(); } }); } catch (_) {}
  }
  const boards = {};
  const curItem = () => (screen === 'free' ? -1 : itemAt(focus));
  const curItemSeason = () => { try { return seasonOfItem(curItem()); } catch (_) { return season(); } };
  let boardTimer = 0;
  function paintBoard(id) {
    const box = lDetail.querySelector('.wf-top5');
    if (!box || box.dataset.line !== id) return;
    const bk = boards[id + ':' + curItemSeason()];
    const d = bk && bk.data;
    const list = d && Array.isArray(d.entries) ? d.entries.slice(0, 5) : [];
    box.innerHTML = list.length ? '<span class="wf-lbl">OpenGame top ' + list.length + '</span>' + list.map((e) => '<div class="' + (e.isMe ? 'me' : '') + '"><span>#' + esc(e.rank) + '</span><span>' + esc(e.name || 'Pilot') + '</span><b>' + fmt(e.score) + '</b></div>').join('') : '';
  }
  function requestBoard(id) {
    if (!og || typeof og.board !== 'function' || og.hasBoards === false) return;
    const sn = curItemSeason();
    const key = id + ':' + sn;
    const c = boards[key];
    paintBoard(id);
    if (c && (c.pending || performance.now() - c.at < 60000)) return;
    clearTimeout(boardTimer);
    boardTimer = setTimeout(() => {
      boards[key] = { pending: true, at: performance.now(), data: c ? c.data : null };
      Promise.resolve().then(() => og.board(id, { limit: 5, season: sn })).then((d) => { boards[key] = { at: performance.now(), data: d || null }; paintBoard(id); }).catch(() => { boards[key] = { at: performance.now(), data: null }; });
    }, 250);
  }

  function row(parent, act, label, sub) {
    const b = el('button', 'wf-row', parent);
    b.type = 'button';
    b.dataset.act = act;
    b.innerHTML = esc(label) + (sub != null ? '<span>' + esc(sub) + '</span>' : '');
    return b;
  }
  function setRow(parent, key, label) {
    const b = el('button', 'wf-row set', parent);
    b.type = 'button';
    b.dataset.set = key;
    b.innerHTML = esc(label) + '<span><i data-d="-1">‹</i><b></b><i data-d="1">›</i></span>';
    return b;
  }

  function summaryOf(line, sn) {
    let s = null;
    try { s = opts.summary ? opts.summary(line, sn || season()) : null; } catch (_) { s = null; }
    return s || { best: 0, medal: null, objectivesDone: 0, objectivesTotal: (line.objectives || []).length, runs: 0 };
  }
  function recordOf(line) {
    try { return opts.record ? opts.record(line.id) : null; } catch (_) { return null; }
  }
  function objectivesOf(line, sn) {
    let list = null;
    try { list = opts.objectives ? opts.objectives(line, sn || season()) : null; } catch (_) { list = null; }
    return Array.isArray(list) ? list : line.objectives || [];
  }
  function infoOf(i) {
    if (i < 0 || i >= lines.length) return FREE_INFO;
    const line = lines[i];
    const li = LINE_INFO[line.id] || {};
    return { key: li.key || String(line.id).split('-')[0], blurb: line.blurb || li.blurb || '' };
  }
  function computeOrder() {
    let list = null;
    try { list = opts.menuLines ? opts.menuLines() : null; } catch (_) { list = null; }
    const idx = list && list.length ? list.map((o) => (typeof o === 'number' ? o : o && o.index)) : lines.map((_, i) => i);
    const out = idx.filter((i) => Number.isInteger(i) && i >= 0 && i < lines.length);
    for (let i = 0; i < lines.length; i++) if (!out.includes(i)) out.push(i);
    return out;
  }
  let cardOrder = computeOrder();
  const itemAt = (pos) => cardOrder[Math.max(0, Math.min(cardOrder.length - 1, pos | 0))];
  const posOf = (i) => { const p = cardOrder.indexOf(i); return p >= 0 ? p : 0; };
  const LAST_KEY = 'wl.lastLine';
  let lastIdx = null;
  try { const id = localStorage.getItem(LAST_KEY); const k = id === 'free' ? -1 : lines.findIndex((l) => l.id === id); if (id && (k >= 0 || id === 'free')) lastIdx = k; } catch (_) { lastIdx = null; }
  function saveLast(i) { try { localStorage.setItem(LAST_KEY, i < 0 ? 'free' : lines[i].id); } catch (_) {} }
  function defaultPos() {
    if (lastIdx != null) return posOf(lastIdx);
    for (let p = 0; p < cardOrder.length; p++) {
      const i = cardOrder[p];
      if (i >= 0 && summaryOf(lines[i]).recommended) return p;
    }
    return 0;
  }
  function medalHtml(m) {
    return '<i class="wf-medal' + (m ? ' ' + m : '') + '"></i>';
  }
  const dropCache = {};
  function dropOf(line) {
    if (dropCache[line.id] != null) return dropCache[line.id];
    if (!opts.heightAt || !line.landing || !line.exit) return null;
    let h = null;
    try { h = opts.heightAt(line.landing.x, line.landing.z); } catch (_) { h = null; }
    if (!Number.isFinite(h) || h <= 0) return null;
    const d = Math.round((line.exit.y - h) / 10) * 10;
    if (d > 0) dropCache[line.id] = d;
    return d > 0 ? d : null;
  }

  function paintSeasonText() {
    const s = season();
    document.documentElement.dataset.season = s;
    const mo = monthOf(s);
    tPlace.innerHTML = '<span>Lauterbrunnen · Switzerland</span><span><b>' + esc(cap(s)) + '</b>' + (mo ? ' · ' + esc(mo) : '') + '</span>';
  }

  function firstName() {
    for (const i of computeOrder()) if (i >= 0 && summaryOf(lines[i]).recommended) return lines[i].name;
    const i0 = computeOrder()[0];
    return i0 >= 0 ? lines[i0].name : 'the first line';
  }
  function recommendedIdx() {
    for (const i of computeOrder()) if (i >= 0 && summaryOf(lines[i]).recommended) return i;
    return -1;
  }
  function tutorialIdx() {
    return lines.findIndex((l) => l.kind === 'tutorial' || l.tutorial || l.id === 'first-flight');
  }
  let titleNew = null;
  function newPilot() {
    const t = tutorialIdx();
    if (t < 0) return false;
    const r = recordOf(lines[t]);
    return !!r && !(r.landings > 0);
  }
  function titleFocus() {
    const nw = newPilot();
    const was = titleNew;
    titleNew = nw;
    if (nw) { const k = focusables().findIndex((b) => b.dataset.act === 'first'); if (k >= 0) return k; }
    if (was) return 0;
    return focusMem.title != null ? focusMem.title : 0;
  }
  function syncLastExit() {
    try {
      if (!opts.mode || opts.mode() !== 'free' || !opts.exitName) return;
      const nm = opts.exitName();
      const ex = freeExits.find((e) => e.name === nm);
      if (ex) localStorage.setItem(LAST_EXIT_KEY, ex.id || ex.name);
    } catch (_) {}
  }
  function buildTitle() {
    syncLastExit();
    tNav.textContent = '';
    const fsn = seasonOfItem(-1);
    const lx = freeExits[lastExitIdx()];
    const freeSub = freeExits.length + ' exits · no clock';
    const tut = tutorialIdx();
    const rec = recommendedIdx();
    if (rec >= 0 && rec === tut) {
      const b = row(tNav, 'first', 'Fly', lines[rec].name + ' · guided · 1 min'); b.dataset.i = String(rec); b.classList.add('fly');
      row(tNav, 'freeplay', 'Free flight', freeSub);
    } else {
      const fb = row(tNav, lx ? 'flyfree' : 'freeplay', 'Fly', (lx ? lx.name + ' · ' : '') + cap(fsn) + ' · free flight'); fb.classList.add('fly');
      if (lx) fb.dataset.k = String(lastExitIdx());
      row(tNav, 'freeplay', 'Free flight', freeSub);
      if (lastIdx != null && lastIdx >= 0 && lastIdx < lines.length) { const b = row(tNav, 'first', 'Continue', lines[lastIdx].name + ' · ' + cap(seasonOfItem(lastIdx))); b.dataset.i = String(lastIdx); }
      else if (rec >= 0) { const b = row(tNav, 'first', lines[rec].name, 'next challenge'); b.dataset.i = String(rec); }
    }
    const nLines = lines.filter((l, i) => i !== tut).length;
    row(tNav, 'play', 'Challenges', nLines + ' lines · rings · medals');
    setRow(tNav, 'season', 'Season');
    row(tNav, 'settings', 'Settings');
    row(tNav, 'controls', 'Controls');
    let medals = { gold: 0, silver: 0, bronze: 0 }, ch = 0, chTot = 0, flown = 0;
    for (const line of lines) {
      const s = summaryOf(line);
      if (s.medal) medals[s.medal]++;
      ch += s.objectivesDone || 0;
      chTot += s.objectivesTotal || 0;
      if (s.runs || s.best) flown++;
    }
    const pois = ffPois();
    const found = pois.filter((p) => p.done).length;
    const mm = ['gold', 'silver', 'bronze'].map((k) => '<span class="m">' + medalHtml(k) + '<b>' + medals[k] + '</b></span>').join('');
    let pilot = null;
    try { pilot = poiMod && typeof poiMod.pilotState === 'function' ? poiMod.pilotState() : null; } catch (_) { pilot = null; }
    const pil = pilot && pilot.rank ? '<span>Pilot <b>' + esc(pilot.rank.name) + '</b>' + (pilot.next ? ' · ' + fmt(pilot.xp) + ' / ' + fmt(pilot.next.xp) + ' XP' : '') + '</span>' : '';
    tProg.innerHTML = pil + mm + '<span>Goals <b>' + ch + ' / ' + chTot + '</b></span>' + (pois.length ? '<span>Places <b>' + found + ' / ' + pois.length + '</b></span>' : '') + (player ? '<span>Flying as <b class="wf-who">' + esc(player) + '</b></span>' : flown ? '' : '<span>New pilot? First flight teaches the controls in a minute</span>');
    paintSeasonText();
    paintSetValues(tNav);
  }

  const LS_KEY = 'wl.lineSeason';
  const HOME = { 'first-flight': 'summer', 'murren-wall': 'autumn', 'staubbach-wall': 'winter', schwarzmonch: 'spring' };
  let lineSeasons = {};
  try { lineSeasons = JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; } catch (_) { lineSeasons = {}; }
  function idOf(i) { return i < 0 ? 'free' : lines[i].id; }
  function seasonOfItem(i) {
    const v = lineSeasons[idOf(i)];
    if (seasons.includes(v)) return v;
    if (i < 0) return season();
    const l = lines[i];
    const h = l.homeSeason || HOME[l.id];
    if (seasons.includes(h)) return h;
    const p = cardOrder.indexOf(i);
    return seasons[(p < 0 ? i : p) % seasons.length];
  }
  function setItemSeason(i, sn) {
    if (!seasons.includes(sn) || seasonOfItem(i) === sn) return false;
    lineSeasons[idOf(i)] = sn;
    try { localStorage.setItem(LS_KEY, JSON.stringify(lineSeasons)); } catch (_) {}
    return true;
  }
  function medalAt(line, sn) {
    const sum = summaryOf(line, sn);
    if (sum.seasonMedals && typeof sum.seasonMedals === 'object') return sum.seasonMedals[sn] || null;
    if (sum.seasonMedal !== undefined) return sum.seasonMedal || (sum.seasonBest ? 'flown' : null);
    return sn === seasonOfItem(lines.indexOf(line)) ? sum.medal || null : null;
  }
  function pipsHtml(i, cur) {
    if (i < 0) return '';
    const line = lines[i];
    return '<span class="wf-pips">' + seasons.map((sn) => { const m = medalAt(line, sn); return '<i class="wf-pip' + (m ? ' ' + m : '') + (sn === cur ? ' cur' : '') + '"></i>'; }).join('') + '</span>';
  }
  function rowHtml(i) {
    const free = i < 0;
    const line = free ? null : lines[i];
    const sn = seasonOfItem(i);
    const sum = free ? null : summaryOf(line, sn);
    let d;
    if (free) d = freeExits.length + ' exits · no gates';
    else if (sum.recommended) d = '<span class="wf-tag">Start here</span> · about 1 min';
    else if (sum.kind === 'tutorial' || line.kind === 'tutorial') d = 'Guided · about 1 min';
    else d = line.gates.length + ' gates · exit ' + fmt(line.exit.y) + ' m' + (sum.best ? ' · best ' + fmt(sum.best) : '');
    return '<span class="n">' + esc(free ? 'Free flight' : line.name) + '</span><span class="r"><span class="sn">' + esc(cap(sn)) + '</span>' + pipsHtml(i, sn) + '</span><span class="d">' + d + '</span>';
  }

  const FFBEST_KEY = 'wl.ffBest';
  const LAST_EXIT_KEY = 'wl.lastExit';
  function ffRef() {
    try {
      if (opts.freeflight) return typeof opts.freeflight === 'function' ? opts.freeflight() : opts.freeflight;
      if (opts.run && opts.run.freeflight) return opts.run.freeflight;
      const w = window.__wingsuit;
      return (w && (w.freeflight || w.ff)) || null;
    } catch (_) { return null; }
  }
  let poiMod = null;
  import('../lines.js').then((m) => {
    poiMod = m && Array.isArray(m.POIS) ? m : null;
    if (!poiMod) return;
    if (screen === 'free') { buildFree(); paintFocus(); } else if (screen === 'title') buildTitle();
  }).catch(() => {});
  function poiPos(p) {
    if (Number.isFinite(p.x) && Number.isFinite(p.z)) return [p.x, p.z];
    if (Array.isArray(p.spans) && p.spans.length) { const sp = p.spans[Math.floor(p.spans.length / 2)]; if (sp && sp.length >= 6) return [(sp[0] + sp[3]) / 2, (sp[2] + sp[5]) / 2]; }
    if (Array.isArray(p.line) && p.line.length) { const q = p.line[Math.floor(p.line.length / 2)]; if (q) return [q[0], q[1]]; }
    return null;
  }
  function ffPois() {
    if (poiMod) {
      let st = [];
      try { st = typeof poiMod.poiState === 'function' ? poiMod.poiState() || [] : []; } catch (_) { st = []; }
      const by = new Map(st.map((e) => [e.id, e]));
      const out = [];
      for (const p of poiMod.POIS) {
        const pos = poiPos(p);
        if (!pos) continue;
        const e = by.get(p.id) || {};
        out.push({ id: p.id, name: p.name, kind: p.kind, text: p.text, x: pos[0], z: pos[1], found: !!(e.found || e.done), done: !!e.done });
      }
      return out;
    }
    const ff = ffRef();
    let list = null;
    try { list = ff ? (typeof ff.poiList === 'function' ? ff.poiList() : typeof ff.pois === 'function' ? ff.pois() : ff.pois) : null; } catch (_) { list = null; }
    return Array.isArray(list) ? list.filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.z)) : [];
  }
  function ffExitStats(ex, sn) {
    let rec = null;
    try { rec = opts.record ? opts.record('free-' + ex.id) : null; } catch (_) { rec = null; }
    if (rec && (rec.runs > 0 || rec.best > 0)) return { best: rec.best || 0, runs: rec.runs || 0, seasonBest: rec.seasonBest ? Number(rec.seasonBest[sn]) || 0 : 0, bestCombo: rec.bestChain || 0 };
    let all = {};
    try { all = JSON.parse(localStorage.getItem(FFBEST_KEY) || '{}') || {}; } catch (_) { all = {}; }
    const r = all[ex.id] || {};
    return { best: r.best || 0, runs: r.runs || 0, seasonBest: r.seasons ? r.seasons[sn] || 0 : 0, bestCombo: r.bestCombo || 0 };
  }
  function lastExitIdx() {
    let id = null;
    try { id = localStorage.getItem(LAST_EXIT_KEY); } catch (_) { id = null; }
    const k = freeExits.findIndex((e) => e.id === id || e.name === id);
    return k >= 0 ? k : 0;
  }
  const dropFree = {};
  function exitDrop(ex) {
    if (dropFree[ex.id || ex.name] != null) return dropFree[ex.id || ex.name];
    if (!opts.heightAt) return null;
    const fx = -Math.sin(ex.heading || 0), fz = -Math.cos(ex.heading || 0);
    let lo = Infinity;
    for (let d = 200; d <= 3000; d += 100) {
      let h = null;
      try { h = opts.heightAt(ex.x + fx * d, ex.z + fz * d); } catch (_) { h = null; }
      if (Number.isFinite(h)) lo = Math.min(lo, h);
    }
    if (!Number.isFinite(lo)) return null;
    const v = Math.round((ex.y - lo) / 10) * 10;
    if (v > 0) dropFree[ex.id || ex.name] = v;
    return v > 0 ? v : null;
  }
  function fmtDist(m) {
    return m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m / 10) * 10 + ' m';
  }
  function freeRowHtml(k) {
    const ex = freeExits[k];
    const sn = seasonOfItem(-1);
    const st = ffExitStats(ex, sn);
    const near = ffPois().filter((p) => Math.hypot(p.x - ex.x, p.z - ex.z) < 1800);
    const found = near.filter((p) => p.done).length;
    const d = fmt(ex.y) + ' m' + (near.length ? ' · ' + found + ' / ' + near.length + ' places' : '') + (st.best ? ' · best ' + fmt(st.best) : '');
    return '<span class="n">' + esc(ex.name) + '</span><span class="r"><span class="sn">' + esc(cap(sn)) + '</span></span><span class="d">' + d + '</span>';
  }
  function buildFree() {
    fList.textContent = '';
    freeExits.forEach((ex, k) => {
      const b = el('button', 'wf-lrow', fList, freeRowHtml(k));
      b.type = 'button';
      b.dataset.act = 'flyfree';
      b.dataset.k = String(k);
    });
    if (dropAvail()) {
      const b = el('button', 'wf-lrow wf-droprow', fList, dropRowHtml());
      b.type = 'button';
      b.dataset.act = 'drop';
      b.dataset.k = 'drop';
    }
    fCount.textContent = freeExits.length + ' exits' + (dropAvail() ? ' · drop anywhere' : '') + ' · no clock';
    mapBounds();
    paintSeasonText();
  }
  function mapBounds() {
    const pts = freeExits.slice();
    for (const l of lines) { if (l.exit) pts.push(l.exit); if (l.landing) pts.push(l.landing); }
    vmap.setBounds(pts, 900);
  }
  let freeWarm = false;
  function warmFree() {
    if (freeWarm) return;
    freeWarm = true;
    setTimeout(() => { try { mapBounds(); } catch (err) { console.warn(err); } }, 1200);
  }
  function repaintFreeRows() {
    for (const b of fList.querySelectorAll('.wf-lrow')) b.innerHTML = b.dataset.k === 'drop' ? dropRowHtml() : freeRowHtml(Number(b.dataset.k));
  }
  const DROP_KEY = 'wl.lastDrop';
  const DROP_H = ['low', 'mid', 'high'];
  const DROP_M = { low: 900, mid: 1300, high: 1800 };
  let dropMode = false;
  let dropPt = null;
  let dropH = 'mid';
  let dropPrev = null;
  let dropHd = null;
  let lastWasDrop = false;
  let wantDrop = false;
  try { const d = JSON.parse(localStorage.getItem(DROP_KEY) || 'null'); if (d && Number.isFinite(d.x) && Number.isFinite(d.z)) { dropPt = { x: d.x, z: d.z }; if (DROP_H.includes(d.height)) dropH = d.height; if (Number.isFinite(d.heading) && d.manual) dropHd = d.heading; lastWasDrop = !!d.last; } } catch (_) {}
  function dropStarter() {
    if (typeof on.drop === 'function') return (pick, sn) => on.drop(pick, sn);
    try { const w = window.__wingsuit; if (w && typeof w.startDrop === 'function') return (pick, sn) => w.startDrop(pick, sn); } catch (_) {}
    return null;
  }
  function dropAvail() { return !!(poiMod && typeof poiMod.dropPick === 'function' && dropStarter()); }
  const isDropRow = () => screen === 'free' && focus >= freeExits.length;
  function dropTerrain() {
    try { const w = window.__wingsuit; if (w && w.terrain && w.terrain.getHeight) return w.terrain; } catch (_) {}
    return { getHeight: (x, z) => (opts.heightAt ? opts.heightAt(x, z) : 0) };
  }
  function dropDefault() {
    const ex = freeExits[lastExitIdx()] || freeExits[0];
    if (!ex) return { x: 900, z: -800 };
    const fx = -Math.sin(ex.heading || 0), fz = -Math.cos(ex.heading || 0);
    return { x: ex.x + fx * 600, z: ex.z + fz * 600 };
  }
  function dropUpdate() {
    if (!dropPt) dropPt = dropDefault();
    try { dropPrev = poiMod.dropPick(dropTerrain(), dropPt.x, dropPt.z, dropH, Number.isFinite(dropHd) ? dropHd : undefined); } catch (err) { dropPrev = null; console.warn(err); }
    if (dropPrev) { dropPt.x = dropPrev.x; dropPt.z = dropPrev.z; }
  }
  function dropRowHtml() {
    const nm = dropPrev && dropPrev.name ? dropPrev.name.replace(/^Drop( · )?(near )?/, '') : '';
    return '<span class="n">Drop anywhere</span><span class="r"><span class="sn">' + esc(cap(seasonOfItem(-1))) + '</span></span><span class="d">helicopter · ' + (nm ? 'near ' + esc(nm) + ' · ' : '') + esc(dropH) + '</span>';
  }
  function compassWord(h) {
    const deg = ((-h * 180 / Math.PI) % 360 + 360) % 360;
    return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(deg / 45) % 8];
  }
  function paintDropDetail() {
    if (!dropPrev) dropUpdate();
    const d = dropPrev;
    const pad = device().kind === 'pad';
    const mv = pad ? '<kbd class="wl-k pad">LS</kbd>' : '<kbd class="wf-k">←</kbd><kbd class="wf-k">↑</kbd><kbd class="wf-k">↓</kbd><kbd class="wf-k">→</kbd>';
    const stats = d ? [['Above ground', fmt(d.agl) + ' m'], ['Altitude', fmt(d.y) + ' m'], ['Heading', compassWord(d.heading || 0) + (Number.isFinite(dropHd) ? '' : ' · auto')]] : [];
    const hs = DROP_H.map((h) => '<button type="button" class="wf-ch wf-hrow' + (h === dropH ? ' done' : '') + '" data-dh="' + h + '">' + cap(h) + ' · ' + fmt(DROP_M[h]) + ' m over the ground</button>').join('');
    const qe = pad ? glyph('prev') + glyph('next') : '<kbd class="wf-k">Q</kbd><kbd class="wf-k">E</kbd>';
    const hk = pad ? '<kbd class="wl-k pad round">X</kbd>' : '<kbd class="wf-k">X</kbd>';
    fDetail.innerHTML = '<div><div class="wf-dname">' + esc(d ? d.name : 'Drop anywhere') + '</div><p class="wf-blurb">Pick any point over the valley. A helicopter takes you up; hold ' + glyph('open') + ' to step off the door.</p><div class="wf-stats">' + stats.map((x) => '<div class="wf-stat"><span class="wf-lbl">' + x[0] + '</span><b>' + esc(x[1]) + '</b></div>').join('') + '</div></div>' +
      '<div><span class="wf-lbl">Height · ' + hk + '</span><div class="wf-clist">' + hs + '</div></div>' +
      '<div><span class="wf-lbl">' + (dropMode ? 'Pick the point' : 'How') + '</span><div class="wf-clist"><div class="wf-ch"><span>' + (dropMode ? mv + ' move' : glyph('confirm') + ' choose a point') + '</span></div><div class="wf-ch"><span>' + qe + ' heading · or drag on the map</span></div><div class="wf-ch"><span>' + hk + ' height</span></div><div class="wf-ch"><span>' + (dropMode ? glyph('confirm') + ' drop · ' : '') + 'or click the map</span></div></div></div>';
  }
  function dropLabel() { return dropPrev ? dropPrev.name : 'Drop'; }
  function launchDrop() {
    const start = dropStarter();
    if (!start) return;
    dropUpdate();
    if (!dropPrev) return;
    pfFlush();
    try { const so = seasonObj(); if (so && so.transitioning) so.set(so.name, { duration: 0 }); } catch (_) {}
    try { localStorage.setItem(DROP_KEY, JSON.stringify({ x: Math.round(dropPt.x), z: Math.round(dropPt.z), height: dropH, heading: dropPrev.heading, manual: Number.isFinite(dropHd), last: true })); } catch (_) {}
    lastWasDrop = true;
    lastIdx = -1;
    saveLast(-1);
    dropMode = false;
    fillVeil(-1, dropPrev.name);
    audio.event('uiStart');
    try { start({ x: dropPt.x, z: dropPt.z, height: dropH, heading: dropPrev.heading }, seasonOfItem(-1)); } catch (err) { console.warn(err); }
  }
  function dropMove(dx, dz) {
    if (!dropPt) dropPt = dropDefault();
    const step = Math.max(60, vmap.metresPerPx() * 14);
    dropPt.x += dx * step;
    dropPt.z += dz * step;
    dropUpdate();
    audio.event('uiHover');
    repaintFreeRows();
    paintFocus();
  }
  function dropTurn(d) {
    if (!dropPrev) dropUpdate();
    const h0 = Number.isFinite(dropHd) ? dropHd : dropPrev ? dropPrev.heading || 0 : 0;
    dropHd = h0 - d * Math.PI / 8;
    dropUpdate();
    audio.event('uiHover');
    paintFocus();
  }
  function dropHeight(d, abs) {
    const i = DROP_H.indexOf(dropH);
    const j = abs != null ? DROP_H.indexOf(abs) : (i + d + DROP_H.length) % DROP_H.length;
    if (j === i || j < 0) return;
    dropH = DROP_H[j];
    dropUpdate();
    audio.event('uiClick');
    repaintFreeRows();
    paintFocus();
  }
  let dragFrom = null;
  vmap.el.addEventListener('pointerdown', (e) => {
    if (screen !== 'free' || !dropAvail()) return;
    const w = vmap.toWorld(e.clientX, e.clientY);
    if (!w) return;
    e.preventDefault();
    try { vmap.el.setPointerCapture(e.pointerId); } catch (_) {}
    dragFrom = { cx: e.clientX, cy: e.clientY, x: w.x, z: w.z };
    dropPt = { x: w.x, z: w.z };
    dropUpdate();
    dropMode = true;
    focus = freeExits.length;
    audio.event('uiClick');
    repaintFreeRows();
    paintFocus();
    paintKeys();
  });
  vmap.el.addEventListener('pointermove', (e) => {
    if (!dragFrom || screen !== 'free') return;
    if (Math.hypot(e.clientX - dragFrom.cx, e.clientY - dragFrom.cy) < 14) return;
    const w = vmap.toWorld(e.clientX, e.clientY);
    if (!w) return;
    dropHd = Math.atan2(-(w.x - dragFrom.x), -(w.z - dragFrom.z));
    dropPt = { x: dragFrom.x, z: dragFrom.z };
    dropUpdate();
    paintFreeMap();
    paintFreeDetail();
  });
  const endDrag = () => { if (dragFrom) { dragFrom = null; if (screen === 'free') { repaintFreeRows(); paintFocus(); } } };
  vmap.el.addEventListener('pointerup', endDrag);
  vmap.el.addEventListener('pointercancel', endDrag);
  function paintFreeSS() {
    const sn = seasonOfItem(-1);
    fSS.innerHTML = glyph('prev') + seasons.map((k) => seasonTab(-1, k, sn)).join('') + glyph('next');
  }
  function paintFreeDetail() {
    if (isDropRow()) { paintDropDetail(); return; }
    const ex = freeExits[focus];
    if (!ex) { fDetail.innerHTML = ''; return; }
    const sn = seasonOfItem(-1);
    const st = ffExitStats(ex, sn);
    const all = ffPois();
    const ranked = all.map((p) => [Math.hypot(p.x - ex.x, p.z - ex.z), p]).sort((a, b) => a[0] - b[0]);
    const found = all.filter((p) => p.done).length;
    const drop = exitDrop(ex);
    const stats = [['Exit', fmt(ex.y) + ' m'], drop ? ['Drop', fmt(drop) + ' m'] : null, ['Places', all.length ? found + ' / ' + all.length : '–']].filter(Boolean);
    const near = ranked.slice(0, 4).map((e) => '<div class="wf-poi' + (e[1].done ? ' done' : e[1].found ? ' seen' : '') + '"><span>' + esc(e[1].name) + (e[1].text ? '<i> · ' + esc(String(e[1].text).replace(/^./, (c) => c.toLowerCase())) + '</i>' : '') + '</span><b>' + fmtDist(e[0]) + '</b></div>').join('');
    const generic = ['Waterfall mist', 'Under the cable cars', 'Gaps between the walls', 'Low over the villages'].map((t) => '<div class="wf-poi"><span>' + t + '</span><b></b></div>').join('');
    const best = st.seasonBest || 0;
    lDetailFree(ex, stats, near || generic, st, best, sn);
  }
  function lDetailFree(ex, stats, near, st, best, sn) {
    fDetail.innerHTML = '<div><div class="wf-dname">' + esc(ex.name) + '</div><p class="wf-blurb">' + esc(ex.blurb || FREE_INFO.blurb) + '</p><div class="wf-stats">' + stats.map((x) => '<div class="wf-stat"><span class="wf-lbl">' + x[0] + '</span><b>' + x[1] + '</b></div>').join('') + '</div></div>' +
      '<div><span class="wf-lbl">Worth flying to</span><div class="wf-clist">' + near + '</div></div>' +
      '<div><span class="wf-lbl">Your flights</span><div class="wf-best"><span class="wf-lbl">Best · ' + esc(cap(sn)) + '</span><b>' + (best ? fmt(best) : '–') + '</b>' + (st.best && st.best !== best ? '<span>overall ' + fmt(st.best) + '</span>' : st.runs ? '<span>' + st.runs + (st.runs === 1 ? ' flight' : ' flights') + '</span>' : '') + '</div><div class="wf-clist"><div class="wf-ch">Tricks, close passes and new places score</div><div class="wf-ch">Keep flying with style to hold the combo</div><div class="wf-ch"><span>' + glyph('exit') + ' next exit, any time</span></div></div></div>';
  }
  function paintFreeMap() {
    const dr = isDropRow();
    if (dr && !dropPrev) dropUpdate();
    try { vmap.render({ exits: freeExits, pois: ffPois(), focus, pick: dr && dropPt ? { x: dropPt.x, z: dropPt.z, heading: dropPrev ? dropPrev.heading : null, label: dropLabel() } : null, pickOn: dr && dropMode }); } catch (err) { console.warn(err); }
  }
  function launchFree(k) {
    const ex = freeExits[k];
    if (!ex) return;
    pfFlush();
    try { const so = seasonObj(); if (so && so.transitioning) so.set(so.name, { duration: 0 }); } catch (_) {}
    try { localStorage.setItem(LAST_EXIT_KEY, ex.id || ex.name); } catch (_) {}
    lastIdx = -1;
    saveLast(-1);
    focusMem.free = k;
    lastWasDrop = false;
    try { const d = JSON.parse(localStorage.getItem(DROP_KEY) || 'null'); if (d && d.last) { d.last = false; localStorage.setItem(DROP_KEY, JSON.stringify(d)); } } catch (_) {}
    fillVeil(-1, ex.name);
    audio.event('uiStart');
    if (on.free) on.free(k, seasonOfItem(-1));
  }

  function hasArt(src) {
    const a = window.__wlArt && window.__wlArt.cards;
    const m = /card-([a-z]+-[a-z]+)\.webp$/.exec(src || '');
    return !!(a && m && a.indexOf(m[1]) >= 0);
  }
  function artFor(src) {
    if (hasArt(src)) return src;
    const sum = String(src || '').replace(/-(autumn|winter|spring)\.webp$/, '-summer.webp');
    return hasArt(sum) ? sum : './textures/loading.webp';
  }


  function buildLines() {
    cardOrder = computeOrder();
    lList.textContent = '';
    cardOrder.forEach((i) => {
      const b = el('button', 'wf-lrow', lList, rowHtml(i));
      b.type = 'button';
      b.dataset.act = 'fly';
      b.dataset.i = String(i);
    });
    const nLines = cardOrder.filter((i) => i >= 0).length;
    lCount.textContent = nLines + ' lines · rings · medals';
    paintSeasonText();
    paintDetail();
  }
  function repaintRow(i) {
    const b = lList.querySelector('.wf-lrow[data-i="' + i + '"]');
    if (b) b.innerHTML = rowHtml(i);
  }
  let artKey = '';
  function seasonTab(i, k, sn) {
    let pip = '';
    if (i >= 0) { const m = medalAt(lines[i], k); pip = '<i class="wf-pip' + (m ? ' ' + m : '') + '"></i>'; }
    return '<button type="button" class="wf-tab' + (k === sn ? ' on' : '') + '" data-iseason="' + k + '">' + pip + esc(cap(k)) + '</button>';
  }
  function paintPreview() {
    const i = itemAt(focus);
    const sn = seasonOfItem(i);
    const info = infoOf(i);
    const src = artFor(lineArt(info.key, sn));
    if (src !== artKey) {
      artKey = src;
      const cur = lImgs[lFront], nxt = lImgs[1 - lFront];
      lFront = 1 - lFront;
      nxt.classList.remove('ok', 'old');
      nxt.style.zIndex = '0';
      cur.style.zIndex = '0';
      nxt.onload = () => { if (artKey !== src) return; nxt.style.zIndex = '0'; cur.classList.add('old'); cur.classList.remove('ok'); nxt.classList.add('ok'); };
      nxt.style.objectPosition = src.indexOf('/ui/') >= 0 ? '' : ['22% 50%', '50% 40%', '78% 50%', '50% 70%'][(i + 4) % 4];
      nxt.src = src;
    }
    let badge = '';
    if (i >= 0) {
      const sum = summaryOf(lines[i], sn);
      const m = medalAt(lines[i], sn);
      if (sum.recommended) badge = '<span class="wf-tag">Start here</span>';
      else if (m && m !== 'flown') badge = medalHtml(m) + esc(cap(m)) + ' · ' + esc(cap(sn));
    }
    lBadge.innerHTML = badge;
    lSS.innerHTML = glyph('prev') + seasons.map((k) => seasonTab(i, k, sn)).join('') + glyph('next');
  }

  function levelHtml(d, tut) {
    if (tut) return 'Intro';
    const n = Math.max(1, Math.min(3, d | 0));
    return '<span style="letter-spacing:0.12em">' + '●'.repeat(n) + '<span style="opacity:.3">' + '●'.repeat(3 - n) + '</span></span>';
  }

  function paintDetail() {
    const i = itemAt(focus);
    const info = infoOf(i);
    if (i < 0) {
      lDetail.innerHTML = '<div><div class="wf-dname">Free flight</div><p class="wf-blurb">' + esc(info.blurb) + '</p><div class="wf-stats"><div class="wf-stat"><span class="wf-lbl">Exits</span><b>' + freeExits.length + '</b></div><div class="wf-stat"><span class="wf-lbl">Wind</span><b>4 m/s</b></div></div></div><div><span class="wf-lbl">Exits</span><div class="wf-clist">' + freeExits.map((e) => '<div class="wf-ch">' + esc(e.name) + ' · ' + fmt(e.y) + ' m</div>').join('') + '</div></div><div><span class="wf-lbl">Scoring</span><div class="wf-clist"><div class="wf-ch">Tricks, proximity and near misses score; no medals</div><div class="wf-ch"><span>' + glyph('exit') + ' next exit, any time</span></div></div></div>';
      return;
    }
    const line = lines[i];
    const sn = seasonOfItem(i);
    const sum = summaryOf(line, sn);
    const rec = recordOf(line);
    const drop = dropOf(line);
    const m = line.medals || {};
    const best = sum.seasonBest !== undefined ? sum.seasonBest || 0 : sum.best || 0;
    const tut = sum.kind === 'tutorial' || line.kind === 'tutorial';
    const stats = [['Exit', fmt(line.exit.y) + ' m'], drop ? ['Drop', fmt(drop) + ' m'] : null, ['Gates', String(line.gates.length)], line.par ? ['Par', fmtPar(line.par)] : null, (tut || Number.isFinite(sum.difficulty != null ? sum.difficulty : line.difficulty)) ? ['Level', levelHtml(sum.difficulty != null ? sum.difficulty : line.difficulty, tut)] : null].filter(Boolean);
    const outcome = tut || line.medalRule === 'outcome';
    const mt = (opts.medalText && opts.medalText.outcome) || OUTCOME_TEXT;
    const ranks = { bronze: 1, silver: 2, gold: 3 };
    const curMedal = medalAt(line, sn);
    const medals = outcome
      ? ['gold', 'silver', 'bronze'].map((k) => { const got = ranks[curMedal] >= ranks[k]; return '<div class="wf-mrow out' + (got ? ' got' : '') + '">' + medalHtml(got ? k : null) + '<span>' + esc(mt[k] || cap(k)) + '</span><b></b></div>'; }).join('')
      : ['gold', 'silver', 'bronze'].filter((k) => m[k]).map((k) => '<div class="wf-mrow' + (best >= m[k] ? ' got' : '') + '">' + medalHtml(best >= m[k] ? k : null) + '<span>' + cap(k) + '</span><b>' + fmt(m[k]) + '</b></div>').join('');
    const objList = objectivesOf(line, sn);
    const objs = objList.map((o) => {
      const done = rec && rec.objectives ? !!rec.objectives[o.id] : !!o.done;
      return '<div class="wf-ch' + (done ? ' done' : '') + '">' + esc(o.text) + '</div>';
    }).join('');
    const doneN = objList.filter((o) => (rec && rec.objectives ? !!rec.objectives[o.id] : !!o.done)).length;
    lDetail.innerHTML = '<div><div class="wf-dname">' + esc(line.name) + '</div><p class="wf-blurb">' + esc(info.blurb) + '</p><div class="wf-stats">' + stats.map((x) => '<div class="wf-stat"><span class="wf-lbl">' + x[0] + '</span><b>' + x[1] + '</b></div>').join('') + '</div></div>' +
      '<div><span class="wf-lbl">Medals</span><div class="wf-mlist">' + medals + '</div><div class="wf-best"><span class="wf-lbl">Best · ' + esc(cap(sn)) + '</span><b>' + (best ? fmt(best) : '–') + '</b>' + (sum.seasonBest !== undefined && sum.best && sum.best !== best ? '<span>overall ' + fmt(sum.best) + '</span>' : sum.runs ? '<span>' + sum.runs + (sum.runs === 1 ? ' run' : ' runs') + '</span>' : '') + '</div><div class="wf-top5" data-line="' + esc(line.id) + '"></div></div>' +
      '<div><span class="wf-lbl">Goals · ' + doneN + ' / ' + objList.length + '</span><div class="wf-clist">' + objs + '</div></div>';
    requestBoard(line.id);
  }

  const GUIDE_KEY = 'wl.guide';
  const GUIDE_OPTS = ['auto', 'on', 'off'];
  function guideMode() { let v = null; try { v = localStorage.getItem(GUIDE_KEY); } catch (_) { v = null; } return GUIDE_OPTS.includes(v) ? v : 'auto'; }
  function applyGuide() { const r = opts.run; if (r && typeof r.setGuide === 'function') { const g = guideMode(); try { r.setGuide(g === 'on' ? true : g === 'off' ? false : null); } catch (_) {} } }
  applyGuide();
  function cycleGuide(dir) {
    const i = GUIDE_OPTS.indexOf(guideMode());
    const v = GUIDE_OPTS[(i + dir + GUIDE_OPTS.length) % GUIDE_OPTS.length];
    try { localStorage.setItem(GUIDE_KEY, v); } catch (_) {}
    applyGuide();
    audio.event('uiClick');
  }
  const MIX_KEY = 'wl.mix';
  const hasMix = () => !!(audio && typeof audio.setVolumes === 'function');
  function mixGet() {
    let m = null;
    try { m = JSON.parse(localStorage.getItem(MIX_KEY) || 'null'); } catch (_) { m = null; }
    const ok = (v, d) => (typeof v === 'number' && v >= 0 && v <= 1 ? Math.round(v * 10) / 10 : d);
    return { music: ok(m && m.music, 0.8), effects: ok(m && m.effects, 1) };
  }
  function applyMix() {
    if (!hasMix()) return;
    const m = mixGet();
    try { audio.setVolumes({ master: typeof settings.volume === 'number' ? settings.volume : 1, music: m.music, effects: m.effects }); } catch (_) {}
  }
  applyMix();
  function cycleMix(key, dir) {
    const m = mixGet();
    const v = Math.max(0, Math.min(10, Math.round(m[key] * 10) + dir)) / 10;
    if (v === m[key]) return;
    m[key] = v;
    try { localStorage.setItem(MIX_KEY, JSON.stringify(m)); } catch (_) {}
    applyMix();
    audio.event('uiSlide', { value: v });
  }
  function settingRows() {
    return SETTING_ROWS.filter((r) => (r.key !== 'tilt' || device().kind === 'touch' || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) && (r.key !== 'suit' || suits()) && (r.key !== 'guide' || (opts.run && typeof opts.run.setGuide === 'function')) && ((r.key !== 'music' && r.key !== 'effects') || hasMix()));
  }
  function buildSettings() {
    setNav.textContent = '';
    for (const r of settingRows()) setRow(setNav, r.key, r.label);
    row(setNav, 'back', 'Back');
    paintSetValues(setNav);
  }
  function valueOf(key) {
    if (key === 'season') return cap(season());
    if (key === 'guide') return cap(guideMode());
    if (key === 'music' || key === 'effects') { const v = mixGet()[key]; return v <= 0 ? 'Off' : Math.round(v * 100) + '%'; }
    if (key === 'suit') {
      const list = suits();
      const cur = settings.suit;
      const s = list ? list.find((x) => x.id === cur) || list[0] : null;
      return s ? s.name : '–';
    }
    try { if (opts.settingValue) return opts.settingValue(key); } catch (_) {}
    const v = settings[key];
    return typeof v === 'boolean' ? (v ? 'On' : 'Off') : String(v);
  }
  function paintSetValues(nav) {
    for (const b of (nav || root).querySelectorAll('button[data-set]')) {
      const v = b.querySelector('b');
      if (!v) continue;
      if (b.dataset.set === 'suit') {
        const list = suits();
        const cur = list ? list.find((x) => x.id === settings.suit) || list[0] : null;
        const sw = cur ? suitColors(cur).map((c) => '<u style="background:' + esc(c) + '"></u>').join('') : '';
        v.innerHTML = (sw ? '<em class="wf-sw">' + sw + '</em>' : '') + esc(valueOf('suit'));
      } else v.textContent = valueOf(b.dataset.set);
    }
  }

  function cycleSeason(dir, wrap) {
    const i = seasons.indexOf(season());
    let j = i + dir;
    if (wrap) j = (j + seasons.length) % seasons.length;
    if (j < 0 || j >= seasons.length) j = (j + seasons.length) % seasons.length;
    applySeason(seasons[j]);
  }
  function applySeason(name) {
    if (!seasons.includes(name) || name === season()) return;
    localSeason = name;
    settings.season = name;
    try {
      const so = seasonObj();
      if (opts.setSeason) opts.setSeason(name, { duration: 2.5 });
      else if (so && so.set) so.set(name, { duration: 2.5 });
    } catch (err) { console.warn(err); }
    audio.event('uiClick');
    paintSeasonText();
    paintSetValues();
    if (screen === 'lines') { repaintRow(-1); if (itemAt(focus) < 0) { paintPreview(); paintDetail(); } }
  }
  function cycleItemSeason(d) {
    const i = curItem();
    const k = seasons.indexOf(seasonOfItem(i));
    const sn = seasons[(((k + d) % seasons.length) + seasons.length) % seasons.length];
    if (!setItemSeason(i, sn)) return;
    audio.event('uiClick');
    if (screen === 'free') { repaintFreeRows(); paintFreeSS(); paintFreeDetail(); return; }
    repaintRow(i);
    paintFocus();
  }
  function cycleSuit(dir) {
    const list = suits();
    if (!list) return;
    if (list.length < 2) { audio.event('uiBack'); return; }
    let i = list.findIndex((x) => x.id === settings.suit);
    if (i < 0) i = 0;
    const j = (i + dir + list.length) % list.length;
    settings.suit = list[j].id;
    try { if (opts.setSuit) opts.setSuit(list[j].id); } catch (err) { console.warn(err); }
    audio.event('uiClick');
    paintSetValues();
  }
  function change(key, dir, wrap) {
    if (key === 'season') cycleSeason(dir, true);
    else if (key === 'suit') cycleSuit(dir);
    else if (key === 'guide') cycleGuide(dir);
    else if (key === 'music' || key === 'effects') cycleMix(key, dir);
    else if (opts.changeSetting) {
      const before = settings[key];
      opts.changeSetting(key, dir, wrap);
      if (key === 'volume') { applyMix(); audio.event('uiSlide', { value: settings.volume }); }
      else if (typeof before === 'boolean' && settings[key] !== before) audio.event('uiToggle', { on: !!settings[key] });
    }
    paintSetValues();
    if (key === 'invertPitch' && screen === 'controls') buildControls();
  }

  function kbHtml(keys) {
    return keys.split(' ').map((tok) => tok.split(/(?<=[^+])\+(?=[^+])/).map((k) => '<kbd class="wf-k">' + esc(k) + '</kbd>').join('<i class="wl-plus">+</i>')).join('');
  }
  function buildControls() {
    const dev = document.documentElement.dataset.input || 'kb';
    const fam = dev.startsWith('pad-') ? dev.slice(4) : 'xbox';
    const pad = PAD_CONTROL[fam] || PAD_CONTROL.xbox;
    const lr = device().kind === 'pad' ? glyph('prev') + glyph('next') : '<kbd class="wl-k">←</kbd><kbd class="wl-k">→</kbd>';
    ctlTabs.innerHTML = trickMod ? '<button type="button" class="wf-tab' + (ctlTab === 'keys' ? ' on' : '') + '" data-ctab="keys">Controls</button><button type="button" class="wf-tab' + (ctlTab === 'tricks' ? ' on' : '') + '" data-ctab="tricks">Tricks and combos</button><span class="wf-ctabk">' + lr + '</span>' : '';
    ctlNav.textContent = '';
    row(ctlNav, 'back', 'Back');
    if (trickMod && ctlTab === 'tricks') { buildTricks(); return; }
    ctlSub.textContent = 'Keyboard and mouse, or a controller. Prompts follow the device you last used.';
    const head = '<span class="head wf-lbl">Action</span><span class="head wf-lbl k">Keyboard</span><span class="head wf-lbl p">Controller</span>';
    const cols = [[], []];
    let col = 0;
    for (const r of CONTROL_ROWS) {
      if (r[0] === 'sec') { if (r[1] === 'Tricks') col = 1; cols[col].push('<span class="sec wf-lbl">' + esc(r[1]) + '</span>'); continue; }
      let keys = r[1];
      if (keys === '@pitch') keys = settings.invertPitch ? 'S W' : 'W S';
      let kb;
      if (keys.indexOf(' ') > 0 && keys.indexOf('+') > 0) kb = keys.split(' ').map(kbHtml).join('<span class="wf-or">·</span>');
      else kb = kbHtml(keys);
      const hn = r[3] ? '<span class="hn">' + esc(r[3]) + '</span>' : '';
      const p = r[2] && pad[r[2]] ? esc(pad[r[2]]) : '–';
      cols[col].push('<span>' + esc(r[0]) + '</span><span class="k">' + kb + hn + '</span><span class="p">' + p + '</span>');
    }
    ctlGrid.innerHTML = cols.map((c) => '<div class="wf-ctl">' + head + c.join('') + '</div>').join('');
  }
  function howHtml(t) {
    return esc(t).replace(/\b(Shift|Space|[A-Z])\b(?![a-z])/g, (m) => '<kbd class="wf-k">' + m + '</kbd>').replace(/ \+ /g, '<i class="wl-plus">+</i>');
  }
  function buildTricks() {
    ctlSub.textContent = 'Tricks score more close to the terrain. Chain them inside one combo, and string the right ones together for a named combo.';
    const HOW = { 'front-flip': () => glyph('flipF') + ' tap', 'back-flip': () => glyph('flipB') + ' tap', 'flat-spin': () => glyph('spin'), 'carve-roll': () => glyph('roll') + ' banked', 'barrel-roll': () => glyph('roll'), 'tuck-dive': () => hold('fold'), 'flare-climb': () => glyph('pull') + ' at speed', float: () => hold('open'), carve: () => 'hold ' + glyph('steer'), 'back-fly': () => glyph('flip') };
    const tl = trickMod.TRICK_LIST.map((t) => '<span>' + esc(t.label) + '<em>' + esc(t.text || '') + '</em></span><span class="k">' + (HOW[t.id] ? HOW[t.id]() : howHtml(t.how || '')) + '</span>').join('');
    const cl = (trickMod.COMBOS || []).map((c) => '<span>' + esc(String(c.label || '').replace(/\b\w+/g, (w) => w.charAt(0) + w.slice(1).toLowerCase())) + '<em>' + esc(c.text || '') + '</em></span><span class="k pts">+' + fmt(c.pts || 0) + '</span>').join('');
    ctlGrid.innerHTML = '<div class="wf-ctl wf-trk"><span class="head wf-lbl">Trick</span><span class="head wf-lbl k">How</span>' + tl + '</div><div class="wf-ctl wf-trk"><span class="head wf-lbl">Named combo</span><span class="head wf-lbl k">Bonus</span>' + cl + '</div>';
  }
  function setCtlTab(t) {
    if (!trickMod || t === ctlTab) return;
    ctlTab = t;
    audio.event('uiClick');
    buildControls();
  }

  function buildCredits() {
    let ach = [];
    try { ach = og && typeof og.achievements === 'function' ? og.achievements() || [] : opts.achievements ? opts.achievements() || [] : []; } catch (_) { ach = []; }
    ach = ach.map((a) => Object.assign({}, a, { earned: !!(a.earned || a.unlocked) }));
    const got = ach.filter((a) => a.earned).length;
    credList.innerHTML = CREDITS.map((c) => '<p style="margin:0"><b>' + esc(c[0]) + '</b><span>' + esc(c[1]) + '</span></p>').join('') +
      (ach.length ? '<p style="margin:0"><b>Achievements · ' + got + ' / ' + ach.length + '</b><span>' + esc(ach.filter((a) => a.earned).slice(-3).map((a) => a.title).join(' · ') || 'Fly a line to earn the first') + '</span></p>' : '');
    credNav.textContent = '';
    row(credNav, 'back', 'Back');
  }

  function buildPause() {
    const mode = opts.mode ? opts.mode() : 'line';
    const run = opts.run;
    const f = opts.flyer;
    const line = run && run.line;
    const s = cap(season());
    if (mode === 'free' || !line || line.free) pWhere.textContent = 'Free flight · ' + (opts.exitName ? opts.exitName() : (line && line.name) || '') + ' · ' + s;
    else pWhere.textContent = line.name + ' · ' + s;
    const t = f && f.time ? f.time : 0;
    const mm = Math.floor(t / 60), ss = t - mm * 60;
    const time = mm + ':' + (ss < 10 ? '0' : '') + ss.toFixed(1);
    const cells = [['Time', time]];
    if (line && !line.free && mode !== 'free') {
      const got = run.passed ? run.passed.filter((p) => p === true).length : 0;
      cells.push(['Gates', got + ' / ' + line.gates.length]);
      cells.push(['Score', fmt(Math.max(0, run.points || 0))]);
    } else {
      const ff = ffRef();
      let st = null;
      try { st = ff ? ff.stats : null; } catch (_) { st = null; }
      const sc = run && Number.isFinite(run.points) ? run.points : opts.tricks ? opts.tricks.total || 0 : 0;
      cells.push(['Score', fmt(Math.max(0, sc || 0))]);
      if (opts.tricks) cells.push(['Tricks', String(opts.tricks.count || 0)]);
      if (st) cells.push(['Places', String(st.pois || 0)]);
      if (st && st.done) cells.push(['Challenges', String(st.done)]);
    }
    pStats.innerHTML = cells.map((c) => '<span class="wf-lbl">' + c[0] + '</span>').join('') + cells.map((c) => '<b>' + esc(c[1]) + '</b>').join('');
    pStats.style.gridTemplateColumns = 'repeat(' + cells.length + ', auto)';
    paintQuick();
    pNav.textContent = '';
    row(pNav, 'resume', 'Resume');
    row(pNav, 'restart', 'Restart', 'from the exit');
    if ((mode === 'free' || !line || line.free) && typeof on.exits === 'function') row(pNav, 'exits', 'Pick exit', 'leaves the run');
    if (typeof on.photo === 'function') row(pNav, 'photo', 'Photo mode');
    row(pNav, 'settings', 'Settings');
    row(pNav, 'controls', 'Controls');
    row(pNav, 'menu', 'Main menu', 'leaves the run');
    disarm();
  }

  function paintQuick() {
    pQuick.innerHTML = QUICK.map((q) => '<span>' + (q[2] ? hold(q[0]) : glyph(q[0])) + esc(q[1]) + '</span>').join('');
  }
  function keysHtml(list) {
    return list.map((k) => '<span>' + k[0] + '<span>' + esc(k[1]) + '</span></span>').join('');
  }
  function paintKeys() {
    const pad = device().kind === 'pad';
    const ud = pad ? '<kbd class="wl-k pad">D-pad</kbd>' : '<kbd class="wf-k">↑</kbd><kbd class="wf-k">↓</kbd>';
    const lr = pad ? '<kbd class="wl-k pad">D-pad</kbd>' : '<kbd class="wf-k">←</kbd><kbd class="wf-k">→</kbd>';
    tKeys.innerHTML = keysHtml([[glyph('confirm'), 'Select'], [ud, 'Move']]);
    lKeys.innerHTML = '<button type="button" data-act="flykey">' + glyph('confirm') + '<span>Fly</span></button><button type="button" data-act="back">' + glyph('back') + '<span>Back</span></button><span>' + ud + '<span>Line</span></span><span>' + lr + '<span>Season</span></span>';
    if (screen === 'free' && dropMode && isDropRow()) fKeys.innerHTML = '<button type="button" data-act="flykey">' + glyph('confirm') + '<span>Drop</span></button><span>' + glyph('back') + '<span>Back to the list</span></span><span>' + (pad ? '<kbd class="wl-k pad">LS</kbd>' : '<kbd class="wf-k">←</kbd><kbd class="wf-k">↑</kbd><kbd class="wf-k">↓</kbd><kbd class="wf-k">→</kbd>') + '<span>Move</span></span><span>' + (pad ? glyph('prev') + glyph('next') : '<kbd class="wf-k">Q</kbd><kbd class="wf-k">E</kbd>') + '<span>Heading</span></span><span>' + (pad ? '<kbd class="wl-k pad round">X</kbd>' : '<kbd class="wf-k">X</kbd>') + '<span>Height</span></span>';
    else fKeys.innerHTML = '<button type="button" data-act="flykey">' + glyph('confirm') + '<span>Fly</span></button><button type="button" data-act="back">' + glyph('back') + '<span>Back</span></button><span>' + ud + '<span>Exit</span></span><span>' + lr + '<span>Season</span></span>';
    setKeys.innerHTML = keysHtml([[lr, 'Change'], [glyph('back'), 'Back']]);
    ctlKeys.innerHTML = keysHtml(trickMod ? [[lr, 'Controls · Tricks'], [glyph('back'), 'Back']] : [[glyph('back'), 'Back']]);
    credKeys.innerHTML = keysHtml([[glyph('back'), 'Back']]);
    pKeys.innerHTML = keysHtml([[glyph('confirm'), 'Select'], [glyph('back'), 'Resume']]);
    if (screen === 'lines') { buildLines(); paintFocus(); }
    if (screen === 'free') { paintFreeSS(); paintFreeDetail(); }
    if (screen === 'controls') buildControls();
    if (screen === 'pause') paintQuick();
  }
  onDevice(() => paintKeys());

  function focusables() {
    if (screen === 'lines') return Array.from(lList.querySelectorAll('.wf-lrow'));
    if (screen === 'free') return Array.from(fList.querySelectorAll('.wf-lrow'));
    const s = sections[screen];
    if (!s) return [];
    const nav = s.querySelector('.wf-nav');
    return nav ? Array.from(nav.querySelectorAll('button')) : [];
  }
  function paintFocus() {
    const list = focusables();
    if (focus >= list.length) focus = Math.max(0, list.length - 1);
    list.forEach((b, i) => b.classList.toggle('focus', i === focus));
    if (screen === 'settings') {
      const b = list[focus];
      const r = b && b.dataset.set ? SETTING_ROWS.find((x) => x.key === b.dataset.set) : null;
      setHint.textContent = r ? (r.key === 'suit' ? suitHint() : r.hint) : '';
    }
    if (screen === 'lines') { paintPreview(); paintDetail(); preview(); const b = list[focus]; if (b && b.scrollIntoView) b.scrollIntoView({ block: 'nearest' }); }
    if (screen === 'free' && dropMode && !isDropRow()) { dropMode = false; paintKeys(); }
    if (screen === 'free') { paintFreeSS(); paintFreeDetail(); paintFreeMap(); const b = list[focus]; if (b && b.scrollIntoView) b.scrollIntoView({ block: 'nearest' }); }
    if (screen === 'pause' && armed && list[focus] !== armed) disarm();
    if (screen === 'title' || screen === 'free' || screen === 'lines') intent();
  }
  let intentKey = '';
  const PF_REST = 260;
  let pfTimer = 0;
  let pfFire = null;
  const artWarm = new Set();
  function warmArt(src) {
    if (!src || artWarm.has(src)) return;
    artWarm.add(src);
    try { const im = new Image(); im.decoding = 'async'; im.src = src; } catch (_) {}
  }
  function intent() {
    let p = null, art = null;
    try {
      const b = focusables()[focus];
      const a = b ? b.dataset.act : null;
      if (screen === 'title') {
        if (a === 'first' && b.dataset.i != null) { const l = lines[Number(b.dataset.i)]; if (l) { p = l.exit; art = lineArt(infoOf(Number(b.dataset.i)).key, seasonOfItem(Number(b.dataset.i))); } }
        else if (a === 'play') { const i = itemAt(defaultPos()); if (i >= 0 && lines[i]) { p = lines[i].exit; art = lineArt(infoOf(i).key, seasonOfItem(i)); } }
        else if (a === 'flyfree') { p = freeExits[Number(b.dataset.k)] || freeExits[lastExitIdx()]; art = lineArt('free', seasonOfItem(-1)); }
        else if (a === 'freeplay' || !intentKey) { p = lastWasDrop && dropPt ? dropPt : freeExits[lastExitIdx()]; art = lineArt('free', seasonOfItem(-1)); }
      } else if (screen === 'free') {
        p = isDropRow() ? dropPt : freeExits[focus];
        art = lineArt('free', seasonOfItem(-1));
      } else if (screen === 'lines') {
        const i = itemAt(focus);
        if (i >= 0 && lines[i]) { p = lines[i].exit; art = lineArt(infoOf(i).key, seasonOfItem(i)); }
      }
    } catch (_) { p = null; }
    if (art) warmArt(artFor(art));
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return;
    const k = Math.round(p.x / 50) + ':' + Math.round(p.z / 50);
    if (k === intentKey) return;
    intentKey = k;
    const x = p.x, z = p.z;
    if (pfTimer) { clearTimeout(pfTimer); pfTimer = 0; }
    pfFire = () => { pfTimer = 0; pfFire = null; if (typeof opts.prefetch === 'function') { try { opts.prefetch(x, z); } catch (err) { console.warn(err); } } };
    if (screen === 'free' || screen === 'lines') pfTimer = setTimeout(pfFire, PF_REST); else pfFire();
  }
  function pfFlush() { if (pfTimer) { clearTimeout(pfTimer); pfTimer = 0; } if (pfFire) pfFire(); }
  function moveFocus(i, silent) {
    const list = focusables();
    if (!list.length) return;
    const n = list.length;
    i = ((i % n) + n) % n;
    if (i === focus) return;
    focus = i;
    paintFocus();
    if (!silent) audio.event('uiHover');
  }

  function disarm() {
    if (armTimer) clearTimeout(armTimer);
    armTimer = 0;
    if (armed) {
      armed.classList.remove('arm');
      const sp = armed.querySelector('span');
      if (sp) sp.textContent = 'leaves the run';
    }
    armed = null;
  }

  const inMenuOf = (s) => s === 'title' || s === 'lines' || s === 'free' || s === 'credits' || ((s === 'settings' || s === 'controls') && ret[s] !== 'pause');
  const pausedOf = (s) => s === 'pause' || ((s === 'settings' || s === 'controls') && ret[s] === 'pause');

  let seasonHooked = false;
  function hookSeason() {
    if (seasonHooked) return;
    const so = seasonObj();
    if (!so || typeof so.onChange !== 'function') return;
    seasonHooked = true;
    try {
      so.onChange((n) => {
        if (seasons.includes(n)) localSeason = n;
        paintSeasonText();
        paintSetValues();
        if (screen === 'free') { repaintFreeRows(); paintFreeSS(); }
      });
    } catch (_) { seasonHooked = false; }
  }
  function show(name, silent) {
    hookSeason();
    const prev = screen;
    if (screen && screen !== name) focusMem[screen] = focus;
    if ((name === 'settings' || name === 'controls') && screen !== name) ret[name] = screen === 'pause' ? 'pause' : 'title';
    screen = name;
    for (const [k, s] of Object.entries(sections)) s.classList.toggle('on', k === name);
    const menuish = !!sections[name];
    root.className = 'wf' + (menuish ? ' on s-' + name : '') + (pausedOf(name) && name !== 'pause' ? ' from-pause' : '');
    document.documentElement.classList.toggle('wl-paused', pausedOf(name));
    if (name === 'title') { buildTitle(); focus = titleFocus(); warmFree(); }
    else if (name === 'lines') { buildLines(); focus = focusMem.lines != null ? focusMem.lines : defaultPos(); artKey = ''; }
    else if (name === 'free') { syncLastExit(); buildFree(); focus = (wantDrop || lastWasDrop) && dropAvail() && (wantDrop || !(opts.mode && opts.mode() === 'free' && !(opts.run && opts.run.dropExit))) ? freeExits.length : lastExitIdx(); if (wantDrop && focus === freeExits.length) { dropMode = true; dropUpdate(); } wantDrop = false; }
    else if (name === 'settings') { buildSettings(); focus = 0; }
    else if (name === 'controls') { buildControls(); focus = 0; }
    else if (name === 'credits') { buildCredits(); focus = 0; }
    else if (name === 'pause') { if (prev === 'play') audio.event('pause'); buildPause(); focus = (prev === 'settings' || prev === 'controls') && focusMem.pause != null ? focusMem.pause : 0; }
    paintKeys();
    paintFocus();
    preview();
    if (opts.onScreen) opts.onScreen(name, { inMenu: inMenuOf(name), paused: pausedOf(name), ret: ret[name] || null });
    void silent;
  }

  function fillVeil(i, nameOverride) {
    const veil = document.getElementById('veil');
    if (!veil) return;
    let box = veil.querySelector('.wv');
    if (!box) box = el('div', 'wv', veil);
    const free = i < 0 || i >= lines.length;
    const info = infoOf(free ? -1 : i);
    const name = nameOverride || (free ? (freeExits[0] ? freeExits[0].name : 'Free flight') : lines[i].name);
    const where = free ? 'Free flight' : lines[i].gates.length + ' gates';
    const src = artFor(lineArt(info.key, season()));
    box.innerHTML = '<div class="wv-art" style="background-image:url(\'' + src + '\')"></div><div class="wv-box"><span class="wv-k">Lauterbrunnen · ' + esc(cap(season())) + ' · ' + esc(where) + '</span><b class="wv-n">' + esc(name) + '</b><span class="wv-s">Getting to the exit</span></div>';
  }

  function launch(i) {
    if (i < 0) { launchFree(lastExitIdx()); return; }
    pfFlush();
    try { const so = seasonObj(); if (so && so.transitioning) so.set(so.name, { duration: 0 }); } catch (_) {}
    lastIdx = i;
    saveLast(i);
    focusMem.lines = posOf(i);
    fillVeil(i);
    audio.event('uiStart');
    const sn = seasonOfItem(i);
    if (i < 0) { if (on.free) on.free(0, sn); }
    else if (on.line) on.line(i, sn);
  }

  function back() {
    if (screen === 'lines' || screen === 'free' || screen === 'credits') { audio.event('uiBack'); show('title'); return true; }
    if (screen === 'settings' || screen === 'controls') { audio.event('uiBack'); const r = ret[screen] || 'title'; if (r === 'pause') show('pause'); else show('title'); return true; }
    if (screen === 'pause') { audio.event('resume'); if (on.resume) on.resume(); return true; }
    return false;
  }

  function act(b, dir) {
    if (!b) return;
    if (b.dataset.set) { change(b.dataset.set, dir || 1, true); return; }
    const a = b.dataset.act;
    if (a === 'fly' || a === 'first') { launch(Number(b.dataset.i)); return; }
    if (a === 'flyfree') { launchFree(Number(b.dataset.k)); return; }
    if (a === 'drop') { if (dropMode) launchDrop(); else { dropMode = true; focus = freeExits.length; dropUpdate(); audio.event('uiClick'); paintFocus(); paintKeys(); } return; }
    if (a === 'flykey') { if (screen === 'free' && isDropRow()) { if (dropMode) launchDrop(); else { dropMode = true; dropUpdate(); paintFocus(); paintKeys(); } } else if (screen === 'free') launchFree(focus); else launch(itemAt(focus)); return; }
    if (a === 'back') { back(); return; }
    if (a === 'resume') { audio.event('resume'); if (on.resume) on.resume(); return; }
    if (a === 'menu') {
      if (armed !== b) {
        disarm();
        armed = b;
        b.classList.add('arm');
        const sp = b.querySelector('span');
        if (sp) sp.textContent = 'press again to leave';
        audio.event('uiHover');
        armTimer = setTimeout(disarm, 3500);
        return;
      }
      disarm();
      audio.event('uiBack');
      if (on.menu) on.menu();
      return;
    }
    audio.event('uiClick');
    if (a === 'play') show('lines');
    else if (a === 'freeplay') show('free');
    else if (a === 'settings') show('settings');
    else if (a === 'controls') show('controls');
    else if (a === 'credits') show('credits');
    else if (a === 'restart') { if (on.restart) on.restart(); }
    else if (a === 'exits') { if (on.exits) on.exits(); }
    else if (a === 'photo') { if (on.photo) on.photo(); }
  }

  let dwell = 0;
  root.addEventListener('mouseover', (e) => {
    const b = e.target.closest('.wf-row, .wf-lrow');
    if (dwell) { clearTimeout(dwell); dwell = 0; }
    if (!b) return;
    const i = focusables().indexOf(b);
    if (i < 0) return;
    if (b.classList.contains('wf-lrow')) dwell = setTimeout(() => { dwell = 0; if (b.matches(':hover')) moveFocus(focusables().indexOf(b)); }, 130);
    else moveFocus(i);
  });
  root.addEventListener('click', (e) => {
    const dh = e.target.closest('button[data-dh]');
    if (dh) { dropHeight(0, dh.dataset.dh); return; }
    const ct = e.target.closest('button[data-ctab]');
    if (ct) { setCtlTab(ct.dataset.ctab); return; }
    const it = e.target.closest('button[data-iseason]');
    if (it) { const i = curItem(); const k = seasons.indexOf(seasonOfItem(i)); const want = seasons.indexOf(it.dataset.iseason); if (want >= 0 && want !== k) cycleItemSeason(want - k); return; }
    const b = e.target.closest('button');
    if (!b || !root.contains(b)) return;
    const d = e.target.closest('[data-d]');
    act(b, d ? Number(d.dataset.d) : 1);
  });

  function drain(input, codes) {
    let n = 0;
    for (const c of codes) while (input.take(c)) n++;
    return n;
  }

  function handleKeys(input) {
    pollDevice(performance.now());
    if (!sections[screen]) { input.clearPressed(); return; }
    const down = drain(input, ['ArrowDown', 'KeyS']);
    const up = drain(input, ['ArrowUp', 'KeyW']);
    const left = drain(input, ['ArrowLeft', 'KeyA']);
    const right = drain(input, ['ArrowRight', 'KeyD']);
    const prev = drain(input, ['KeyQ']);
    const next = drain(input, ['KeyE']);
    const ok = drain(input, ['Enter', 'Space', 'NumpadEnter']);
    const esc_ = drain(input, ['Escape', 'Backspace', 'KeyP']);
    const xk = drain(input, ['KeyX']);
    const ck = drain(input, ['KeyC']);
    if (ck && screen === 'title') { audio.event('uiClick'); show('credits'); return; }
    const list = focusables();
    if (screen === 'controls' && (left || right || prev || next)) setCtlTab(right + next > left + prev ? 'tricks' : 'keys');
    if (screen === 'free' && dropMode && isDropRow()) {
      if (up || down || left || right) dropMove(up - down, right - left);
      if (prev || next) dropTurn(next - prev);
      if (xk) dropHeight(1);
      if (ok) launchDrop();
      else if (esc_) { dropMode = false; audio.event('uiBack'); paintFocus(); paintKeys(); }
      return;
    }
    const dropRow = screen === 'free' && isDropRow();
    if (dropRow && (prev || next)) dropTurn(next - prev);
    if (dropRow && xk) dropHeight(1);
    if (screen === 'lines' || screen === 'free') {
      const steps = down - up;
      if (steps) moveFocus(focus + steps);
      const ds = right - left + (dropRow ? 0 : next - prev);
      if (ds) cycleItemSeason(ds);
    } else {
      const steps = down - up;
      if (steps) moveFocus(focus + steps);
      const b = list[focus];
      if (b && b.dataset.set && (left || right)) {
        for (let k = 0; k < left; k++) change(b.dataset.set, -1, b.dataset.set === 'season');
        for (let k = 0; k < right; k++) change(b.dataset.set, 1, b.dataset.set === 'season');
      }
    }
    if (ok) act(focusables()[focus], 1);
    else if (esc_) back();
  }

  const cam = { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0, init: false, t: 0, poses: null };
  function linePoses() {
    if (cam.poses) return cam.poses;
    const H = (x, z) => { try { const h = opts.heightAt ? opts.heightAt(x, z) : 0; return Number.isFinite(h) ? h : 0; } catch (_) { return 0; } };
    const out = [];
    for (const line of lines) {
      const g = line.gates || [];
      if (!g.length || !line.exit) { out.push(null); continue; }
      let mx = 0, my = 0, mz = 0;
      for (const p of g) { mx += p.x; my += p.y; mz += p.z; }
      mx /= g.length; my /= g.length; mz /= g.length;
      const end = line.landing || g[g.length - 1];
      let dx = end.x - line.exit.x, dz = end.z - line.exit.z;
      const span = Math.hypot(dx, dz) || 1;
      dx /= span; dz /= span;
      const ty = my - 60;
      let best = null;
      for (let k = 0; k < 24; k++) {
        const a = k / 24 * Math.PI * 2;
        const cx = Math.cos(a), cz = Math.sin(a);
        for (const d of [750, 1000, 1300]) {
          const px = mx + cx * d, pz = mz + cz * d;
          const hc = H(px, pz);
          const py = Math.max(my + 240, hc + 230);
          let clear = Infinity;
          for (let i = 1; i < 12; i++) {
            const u = i / 12;
            const x = px + (mx - px) * u, z = pz + (mz - pz) * u, y = py + (ty - py) * u;
            clear = Math.min(clear, y - H(x, z));
          }
          const along = cx * dx + cz * dz;
          const side = 1 - Math.abs(along);
          const score = (clear > 40 ? 1000 : clear * 5) + side * 260 - along * 140 - (py - my) * 0.6 - Math.abs(d - 1000) * 0.05;
          if (!best || score > best.score) best = { score, px, py, pz, tx: mx, ty, tz: mz };
        }
      }
      out.push(best);
    }
    const fy = Math.max(2250, H(820, -5600) + 900);
    cam.free = { px: 820, py: fy, pz: -5600, tx: 650, ty: 950, tz: 900 };
    cam.poses = out;
    return out;
  }
  function preview() {
    const run = opts.run;
    if (!run || !run.group) return;
    const menuNow = inMenuOf(screen);
    if (!menuNow) { run.group.visible = true; return; }
    const i = screen === 'lines' ? itemAt(focus) : -1;
    if (i >= 0 && i < lines.length) {
      if (run.line !== lines[i] && typeof run.load === 'function') { try { run.load(lines[i]); } catch (err) { console.warn(err); } }
      run.group.visible = true;
    } else run.group.visible = false;
  }
  function updateCamera(dt, camera, reduced) {
    cam.t += dt * (reduced ? 0.4 : 1);
    const t = cam.t;
    let px, py, pz, tx, ty, tz, fov = 62;
    if (screen === 'lines') {
      const poses = linePoses();
      const it = itemAt(focus);
      const p = (it >= 0 && poses[it]) || cam.free;
      const a = Math.sin(t * 0.035) * 0.07;
      const ox = p.px - p.tx, oz = p.pz - p.tz;
      const c = Math.cos(a), s = Math.sin(a);
      px = p.tx + ox * c - oz * s; pz = p.tz + ox * s + oz * c; py = p.py + Math.sin(t * 0.05) * 25;
      tx = p.tx; ty = p.ty; tz = p.tz;
    } else if (screen === 'free' && freeExits.length) {
      const ex = isDropRow() && dropPt && dropPrev ? { x: dropPt.x, y: dropPrev.y, z: dropPt.z, heading: dropPrev.heading } : freeExits[Math.max(0, Math.min(freeExits.length - 1, focus))];
      const fx = -Math.sin(ex.heading || 0), fz = -Math.cos(ex.heading || 0);
      const a = Math.sin(t * 0.035) * 0.08;
      const ox0 = fx * 640 - fz * 240, oz0 = fz * 640 + fx * 240;
      const c = Math.cos(a), s = Math.sin(a);
      px = ex.x + ox0 * c - oz0 * s; pz = ex.z + ox0 * s + oz0 * c; py = ex.y + 70 + Math.sin(t * 0.05) * 14;
      tx = ex.x + fx * 60; ty = ex.y - 90; tz = ex.z + fz * 60;
      fov = 56;
    } else if (season() !== 'autumn') {
      px = 1350 + Math.sin(t * 0.05) * 60;
      py = 1130 + Math.sin(t * 0.07) * 20;
      pz = -3400 + Math.sin(t * 0.0135) * 150;
      tx = 370; ty = 1120; tz = 600;
      fov = 55;
    } else {
      px = 700 + Math.sin(t * 0.05) * 120;
      py = 1480 + Math.sin(t * 0.07) * 40;
      pz = 2250 + Math.sin(t * 0.0135) * 450;
      tx = 650; ty = 1050; tz = -1600;
    }
    if (!cam.init || reduced) {
      cam.px = px; cam.py = py; cam.pz = pz; cam.tx = tx; cam.ty = ty; cam.tz = tz; cam.fov = fov; cam.init = true;
    } else {
      const k = 1 - Math.exp(-Math.min(0.1, dt) * 0.9);
      cam.px += (px - cam.px) * k; cam.py += (py - cam.py) * k; cam.pz += (pz - cam.pz) * k;
      cam.tx += (tx - cam.tx) * k; cam.ty += (ty - cam.ty) * k; cam.tz += (tz - cam.tz) * k;
      cam.fov += (fov - (cam.fov || fov)) * k;
    }
    if (opts.heightAt) {
      let h = 0;
      try { h = opts.heightAt(cam.px, cam.pz); } catch (_) { h = 0; }
      if (Number.isFinite(h) && cam.py < h + 80) cam.py = h + 80;
    }
    if (!Number.isFinite(cam.px + cam.py + cam.pz + cam.tx + cam.ty + cam.tz)) { cam.init = false; cam.poses = null; return; }
    camera.position.set(cam.px, cam.py, cam.pz);
    camera.up.set(0, 1, 0);
    camera.lookAt(cam.tx, cam.ty, cam.tz);
    const fv = Math.round((cam.fov || 62) * 100) / 100;
    if (camera.fov !== fv) { camera.fov = fv; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
  }

  function keyHint(invert) {
    const pitch = glyph('pitch');
    const p = invert && document.documentElement.dataset.input === 'kb' ? '<kbd class="wl-k">S</kbd><kbd class="wl-k">W</kbd>' : pitch;
    return '<span class="wh">' + glyph('jump') + ' jump</span><span class="wh">' + p + ' dive · pull up</span><span class="wh">' + glyph('steer') + ' turn</span><span class="wh">' + hold('open') + ' wings open</span><span class="wh">' + glyph('roll') + ' roll</span>';
  }
  function exitHint(freeName, wind, invert) {
    const ln = opts.run && opts.run.line;
    if ((ln && ln.drop) || (opts.run && opts.run.dropExit)) return '';
    const top = freeName
      ? 'Free flight from ' + esc(freeName) + ' · hold ' + glyph('open') + '+' + glyph('pull') + ' off the edge for a clean exit · ' + glyph('exit') + ' next exit'
      : ln && ln.exitHint ? esc(modernText(ln.exitHint)) : 'Fly the orange rings, then open the canopy and land on the target.';
    return '<span class="wt">' + top + '</span><br>' + keyHint(invert);
  }
  function modernText(t) {
    return String(t == null ? '' : t)
      .replace(/\b(Q or E|Q and E|Q\/E|Q, E)\b/g, 'Shift + A or D')
      .replace(/\bSpace (when|at) OPEN CANOPY/g, 'E $1 OPEN CANOPY')
      .replace(/\bF \+ S\b/g, 'Space + S')
      .replace(/\bF and S\b/g, 'Space and S')
      .replace(/\bhold F\b/gi, (m) => (m[0] === 'H' ? 'Hold' : 'hold') + ' Space')
      .replace(/\bF(?=[\s,.:]|$)(?![a-z])/g, 'Space');
  }

  return {
    show,
    handleKeys,
    keyHint,
    exitHint,
    prepareVeil(i, name) { fillVeil(i >= 0 && i < lines.length ? i | 0 : -1, name); },
    updateCamera,
    refresh() { if (screen === 'title') buildTitle(); else if (screen === 'lines') buildLines(); else if (screen === 'free') { buildFree(); paintFocus(); } },
    paintSettings() { paintSetValues(); },
    suitInfo(id) {
      const all = allSuits();
      const x = all ? all.find((q) => q.id === id) : null;
      return x ? { id: x.id, name: x.name, colors: suitColors(x) } : null;
    },
    wearSuit(id) {
      const all = allSuits();
      if (all && !all.some((x) => x.id === id)) return false;
      settings.suit = id;
      try { if (opts.setSuit) opts.setSuit(id); } catch (err) { console.warn(err); }
      paintSetValues();
      return true;
    },
    syncSeason(name) { if (seasons.includes(name)) { localSeason = name; paintSeasonText(); paintSetValues(); } },
    nextLine(i) {
      const ord = computeOrder().filter((x) => x >= 0);
      if (!ord.length) return 0;
      const p = ord.indexOf(i);
      return ord[(p + 1) % ord.length];
    },
    goalInfo(g) {
      if (!g) return null;
      if (g.action === 'free') { const k = Math.max(0, freeExits.findIndex((e) => e.id === g.id)); return freeExits[k] ? { label: 'Free flight', sub: freeExits[k].name } : null; }
      if (g.action === 'drop') return dropAvail() && typeof on.exits === 'function' ? { label: 'Drop anywhere', sub: 'pick a spot' } : null;
      if (g.action === 'line') { const i = lines.findIndex((l) => l.id === g.id); return i >= 0 ? { label: lines[i].name, sub: 'guided' } : null; }
      return null;
    },
    goal(g) {
      if (!g) return false;
      if (g.action === 'free') { const k = Math.max(0, freeExits.findIndex((e) => e.id === g.id)); if (!freeExits[k]) return false; launchFree(k); return true; }
      if (g.action === 'drop') { if (!dropAvail() || typeof on.exits !== 'function') return false; wantDrop = true; audio.event('uiClick'); on.exits(); return true; }
      if (g.action === 'line') { const i = lines.findIndex((l) => l.id === g.id); if (i < 0) return false; launch(i); return true; }
      return false;
    },
    focusLine(i) { lastIdx = i >= 0 && i < lines.length ? i | 0 : -1; saveLast(lastIdx); cardOrder = computeOrder(); focusMem.lines = posOf(lastIdx); },
    get screen() { return screen; },
    get inMenu() { return inMenuOf(screen); },
    get paused() { return pausedOf(screen); },
    get season() { return season(); },
    get focusedAction() { const b = focusables()[focus]; return b ? b.dataset.act || b.dataset.set || null : null; },
    el: root
  };
}
