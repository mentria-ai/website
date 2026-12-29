import * as THREE from 'three';
import { Terrain } from './terrain.js';
import { createFlyer, placeFlyer, jump, openCanopy, stepFlyer, setObstacleQuery, setSurfaceQuery, setThermalSun, startAirborne, flareCue, setWind, setColliders, createColliderSet, createMoverSet, buildingPrims, setSeason as setAirSeason, WIND_SEASON } from './flight.js';
import { createInput } from './input.js';
import { createTouch } from './touch.js';
import { device as inputDevice, setTouchTilt } from './ui/device.js';
import { createFlyerMesh, animateFlyerMesh, orientFlyerMesh, setFlyerQuality, setFlyerTerrain, flyerAnchors, SUITS, setFlyerSuit, setFlyerSeason, defaultSuitFor, setCanopyWind, setFlyerEnv, setFlyerContactShadow, loadPilotClips } from './flyer-mesh.js';
import { LINES, LineRun, lineSummary, FREE_EXITS, exitPose, exitRunway, ghostKey, getRecord, ACHIEVEMENTS, LEADERBOARDS, achievementState, menuLines, lineObjectives, suitState, grantAchievement } from './lines.js';
import { createTricks } from './tricks.js';
import { createHud, RESULT_KEYS } from './hud.js';
import { createStreaks } from './streaks.js';
import { createTrails } from './trails.js';
import { createGhost, createGuide } from './ghost.js';
import { createAudio } from './audio.js';
import { createSky } from './sky.js';
import { createWater } from './water.js';
import { createPost } from './post.js';
import { createPerf, createPerfOverlay } from './perf.js';
import { createVegetation } from './vegetation.js';
import { createCameraRig } from './camera.js';
import { createReplay } from './replay.js';
import { createFront } from './ui/front.js';
import { createSeason, SEASONS } from './season.js';
import { createLife } from './life.js';
import { createBuildings } from './buildings.js';
import { createShadows, sunVisibleAt } from './shadows.js';
import { DEPLOY_BEATS } from './canopy-mesh.js';
import { createVfx } from './vfx.js';
import { createPhotoMode } from './photo.js';
import { createInfra } from './infra.js';
import { createGroundcover } from './groundcover.js';
import { TERRAIN_SNOW_GLSL, TERRAIN_GROUND_GLSL, terrainSnowUniforms } from './terrain-shader.js';
import { createOg } from './og.js';

const ogl = createOg({ lines: LINES, freeExits: FREE_EXITS, achievements: ACHIEVEMENTS, leaderboards: LEADERBOARDS, localBest: (id, season) => { const r = getRecord(id); return season ? ((r.seasonBest || {})[season] || 0) : r.best; }, unlocked: () => achievementState().filter((a) => a.unlocked).map((a) => a.id) });
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
};

const SETTINGS_KEY = 'wl.settings';
const QUALITY_OPTS = [0, 1, 2, 'auto'];
const TIER_NAMES = ['Low', 'Medium', 'High'];
const prefersReduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const settings = loadSettings();
function loadSettings() {
  const s = { quality: 'auto', volume: 0.7, shake: true, slowmo: true, reducedMotion: prefersReduced, invertPitch: false, tilt: false, suit: null };
  let saved = null;
  try { saved = JSON.parse(store.get(SETTINGS_KEY) || 'null'); } catch (_) { saved = null; }
  if (saved && typeof saved === 'object') {
    if (QUALITY_OPTS.includes(saved.quality)) s.quality = saved.quality;
    if (typeof saved.volume === 'number' && saved.volume >= 0 && saved.volume <= 1) s.volume = Math.round(saved.volume * 10) / 10;
    for (const k of ['shake', 'slowmo', 'reducedMotion', 'invertPitch', 'tilt']) if (typeof saved[k] === 'boolean') s[k] = saved[k];
    if (typeof saved.suit === 'string' && SUITS.some((x) => x.id === saved.suit)) s.suit = saved.suit;
  }
  return s;
}
function saveSettings() { store.set(SETTINGS_KEY, JSON.stringify(settings)); }
let tier = settings.quality === 'auto' ? 1 : settings.quality;
let lowRatio = 0.8;
let resMul = 1;
function pixelRatioFor(q) {
  const d = window.devicePixelRatio || 1;
  return resMul * (q >= 2 ? Math.min(d, 1.5) : q === 1 ? Math.min(d, 1) : Math.min(d, 1) * lowRatio);
}

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const perf = createPerf(renderer, { onLog: (l) => console.info('[quality]', l.t + 's', l.from, '->', l.to, l.reason) });
const gpu = perf.gpu;
tier = perf.startTier(settings.quality);
resMul = perf.startRes(settings.quality);
renderer.setPixelRatio(pixelRatioFor(tier));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.info.autoReset = false;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.5, 40000);

const sun = new THREE.Vector3(0.52, 0.70, 0.49).normalize();
const env = {
  sunDir: { value: sun },
  sunColor: { value: new THREE.Color(1.0, 0.95, 0.86) },
  fogColor: { value: new THREE.Color(0.66, 0.74, 0.84) },
  fogDensity: { value: 0.000085 },
  fogHeight: { value: 600 },
  rockMap: { value: null }
};
{
  const rt = new THREE.TextureLoader().load('./textures/rock.webp');
  rt.colorSpace = THREE.SRGBColorSpace;
  rt.wrapS = rt.wrapT = THREE.RepeatWrapping;
  rt.anisotropy = 8;
  env.rockMap.value = rt;
}
const season = createSeason(env, { initial: store.get('wl.season') || undefined });
setThermalSun(env.sunDir.value);
season.onChange((n) => store.set('wl.season', n));

const sky = createSky(scene, renderer, env);
const post = createPost(renderer, scene, camera);
env.taaFrame = post.frameUniform;
post.setLensWet(sky.lens);
const shadows = createShadows(renderer, scene, env, { quality: tier });
const heroCentre = new THREE.Vector3();
const light = { sunVis: 1 };
let vfx = null;
let infra = null;
let groundcover = null;
env.taaJitter = post.jitterUniform;
post.setScale(perf.startScale(settings.quality));
let water = null;
let vegetation = null;
const mods = [];
function addMod(name, m) {
  if (!m) return null;
  mods.push({ name, m, off: false });
  if (m.setQuality) { try { m.setQuality(tier); } catch (err) { console.error('[wingline] ' + name + ' setQuality failed', err); } }
  return m;
}
function modFailed(e, err) {
  e.off = true;
  console.error('[wingline] ' + e.name + ' failed', err);
}
function updateMods(dt, ctx) {
  for (const e of mods) {
    if (e.off || !e.m.update) continue;
    try { e.m.update(dt, ctx); } catch (err) { modFailed(e, err); }
  }
}
function modByName(name) {
  const e = mods.find((x) => x.name === name);
  return e ? e.m : null;
}

const sunLight = new THREE.DirectionalLight(0xfff1dc, 2.4);
sunLight.position.copy(sun).multiplyScalar(100);
scene.add(sunLight, sunLight.target);
const skyLight = new THREE.HemisphereLight(0xbcd2ff, 0x5a5040, 0.9);
scene.add(skyLight);
const SKY_LIGHT_K = 0.55;
function syncLights() {
  sunLight.position.copy(env.sunDir.value).multiplyScalar(100);
  sunLight.color.copy(env.sunColor.value);
  sunLight.intensity = 0.84 * Math.PI * (0.06 + 0.94 * light.sunVis);
  const a = env.skyAmbient && env.skyAmbient.value, b = env.groundBounce && env.groundBounce.value;
  if (!a || !b) return;
  skyLight.color.setRGB(a.r + 0.1 * b.r, a.g + 0.1 * b.g, a.b + 0.1 * b.b);
  skyLight.groundColor.setRGB(0.2 * a.r + b.r, 0.2 * a.g + b.g, 0.2 * a.b + b.b);
  skyLight.intensity = Math.PI * SKY_LIGHT_K;
}
syncLights();

const terrain = new Terrain(scene, './terrain/lauterbrunnen/', env);
const flyer = createFlyer();
const flyerMesh = createFlyerMesh();
loadPilotClips(new URL('../anim/pilot.json', import.meta.url).href);
shadows.addHero(flyerMesh);
shadows.setCloudSource(() => (env.cloudShadow && env.cloudShadowAmt && env.cloudShadowAmt.value > 0 ? { texture: env.cloudShadow.value, amount: env.cloudShadowAmt.value } : null));
shadows.setTreeSource(() => { const t = vegetation && vegetation.treeShadow ? vegetation.treeShadow() : null; return t && t.uniforms.treeShadow.value ? { texture: t.uniforms.treeShadow.value, win: t.uniforms.treeShadowWin.value, version: t.count } : null; });
scene.add(flyerMesh);
const input = createInput(window);
const touch = createTouch();
input.touch = touch;
setTouchTilt(settings.tilt);
let tiltArmed = !!settings.tilt;
let touchModePrev = '';
window.addEventListener('pointerdown', (e) => {
  if (!tiltArmed || e.pointerType !== 'touch') return;
  tiltArmed = false;
  touch.setTilt(true).then((ok) => { if (!ok) { settings.tilt = false; setTouchTilt(false); saveSettings(); } });
}, true);
function wantFull() {
  if (inputDevice().kind !== 'touch' || innerWidth < innerHeight) return;
  if (document.fullscreenElement || document.webkitFullscreenElement) return;
  if (ogl.goFull && ogl.goFull()) return;
  if (typeof window.__wlFullscreen === 'function') window.__wlFullscreen();
}
window.addEventListener('click', (e) => {
  const t = e.target && e.target.closest ? e.target.closest('[data-act="fly"], [data-act="first"], [data-act="flyfree"], [data-act="flykey"], [data-act="drop"]') : null;
  if (t) wantFull();
}, true);
touch.onStart = wantFull;
function syncTouch() {
  const m = flyer.mode === 'ready' ? 'ready' : flyer.mode === 'canopy' ? 'canopy' : 'wingsuit';
  const on = screen === 'play' && inputDevice().kind === 'touch' && !isPaused() && !hud.resultsOpen && !replay.active && !photo.busy && !camRig.introActive && flyer.mode !== 'landed' && flyer.mode !== 'crashed';
  if (touchModePrev === 'ready' && m === 'wingsuit' && touch.state.tilt) touch.calibrate();
  touchModePrev = m;
  touch.setVisible(on, m);
  hud.setLite(inputDevice().kind === 'touch');
}
const streaks = createStreaks(scene);
const trails = createTrails(scene, flyerMesh);
setFlyerTerrain(flyerMesh, terrain);
setFlyerSeason(flyerMesh, season);
setFlyerEnv(flyerMesh, env);
setFlyerSuit(flyerMesh, settings.suit || defaultSuitFor(season.name));
season.onChange((n) => { if (!settings.suit) setFlyerSuit(flyerMesh, defaultSuitFor(n)); });
function setSuit(id) {
  settings.suit = SUITS.some((x) => x.id === id) ? id : undefined;
  saveSettings();
  setFlyerSuit(flyerMesh, settings.suit || defaultSuitFor(season.name));
}
const ghost = createGhost(scene);
const guide = createGuide(scene);
post.setDynamic([flyerMesh, ghost.mesh, guide.mesh]);
const audio = createAudio();
const unlockAudio = () => { try { audio.unlock(); } catch (_) {} };
window.addEventListener('keydown', unlockAudio, true);
window.addEventListener('pointerdown', unlockAudio, true);
if (ogl.sdk) ogl.onMute((m) => { if (!m && navigator.userActivation && navigator.userActivation.hasBeenActive) unlockAudio(); });

const run = new LineRun(scene, terrain);
const tricks = createTricks();
run.attachTricks(tricks);
run.bindInput(input);
run.setSeason(season.name);
setAirSeason(season.name);
season.onChange((n) => { run.setSeason(n); setAirSeason(n); });
ogl.attach({ run, tricks, season });
const hud = createHud(document.getElementById('hud'));
hud.attachOg(ogl);
hud.attachInput(input);
hud.attachAudio(audio);
hud.attachGhost(ghost);
audio.attach({ deployBeats: DEPLOY_BEATS });
const camRig = createCameraRig(camera, terrain, { mode: 'chase' });
const postFx = {
  setDof: (focus, strength) => post.setDof(focus, strength),
  setMotion: (amount) => post.setMotion(settings.reducedMotion ? 0 : amount)
};
audio.attach({ terrain, run, tricks, hud, camRig, env, season });
const replay = createReplay({
  rig: camRig,
  terrain,
  mesh: flyerMesh,
  animate: animateFlyerMesh,
  input,
  post: postFx,
  falls: () => (water ? water.falls() : []),
  autoSlowmo: settings.slowmo,
  onSlowmo: () => {},
  scene,
  liveCuts: 2
});
let photoFromPause = false;
const introSeen = new Set();
let introLockUntil = 0;
const pendingJump = { on: false, at: 0 };
let introSpaceAt = 0;
const photo = createPhotoMode({
  camera, renderer, post, terrain, input, replay, scene, sight: camRig.sight, season: () => season,
  title: () => (mode === 'line' && run.line && !run.line.free ? run.line.name : EXITS[exitIndex].name),
  canEnter: () => screen === 'play' && !veiled && !camRig.introActive,
  onCapture: () => ogl.note('photo'),
  onExit: () => { if (photoFromPause) { photoFromPause = false; showScreen('pause'); } },
  motionDefault: () => (settings.reducedMotion ? 0 : null)
});

const ui = {
  msg: document.getElementById('msg'),
  loading: document.getElementById('loading'),
  hud: document.getElementById('hud'),
  veil: document.getElementById('veil')
};
let mode = 'line';
let lineIndex = 0;
let screen = 'loading';
let frontState = { inMenu: false, paused: false };

const inMenu = () => frontState.inMenu;
const isPaused = () => frontState.paused;
const ctxScreen = () => (screen === 'play' ? 'play' : isPaused() ? 'pause' : screen === 'controls' || screen === 'credits' ? 'controls' : 'title');

const EXITS = FREE_EXITS;
let exitIndex = 0;

const front = createFront({
  lines: LINES,
  freeExits: EXITS,
  summary: lineSummary,
  record: getRecord,
  heightAt: (x, z) => (terrain.heightCoarse ? terrain.heightCoarse(x, z) : terrain.getHeight(x, z)),
  prefetch: (x, z) => (terrain.prefetchAt ? terrain.prefetchAt(x, z) : undefined),
  audio,
  settings,
  settingValue,
  changeSetting,
  run,
  flyer,
  tricks,
  suits: SUITS,
  menuLines,
  objectives: lineObjectives,
  suitState,
  setSuit,
  season,
  og: ogl,
  mode: () => mode,
  exitName: () => EXITS[exitIndex].name,
  onScreen: (name, st) => { screen = name; frontState = st; ui.hud.style.visibility = st.inMenu ? 'hidden' : 'visible'; },
  on: {
    line: (i, sn) => { mode = 'line'; lineIndex = i; run.load(LINES[lineIndex]); startPlay(sn); },
    free: (i, sn) => { mode = 'free'; exitIndex = (i || 0) % EXITS.length; run.loadFree(EXITS[exitIndex].name); startPlay(sn); },
    resume: () => resume(),
    restart: () => { resume(); placeAtExit(); },
    menu: () => goTitle(),
    photo: () => { resume(); photoFromPause = true; photo.enter(); },
    exits: () => { goTitle(); front.show('free'); },
    drop: (pick, sn) => startDrop(pick, sn)
  }
});

function showScreen(name) {
  front.show(name);
}

function settingValue(key) {
  if (key === 'quality') return settings.quality === 'auto' ? 'Auto · ' + TIER_NAMES[tier] : TIER_NAMES[settings.quality];
  if (key === 'volume') return settings.volume <= 0 ? 'Off' : Math.round(settings.volume * 100) + '%';
  return settings[key] ? 'On' : 'Off';
}

function changeSetting(key, dir, wrap) {
  if (key === 'quality') {
    const i = QUALITY_OPTS.indexOf(settings.quality);
    let j = i + dir;
    if (wrap) j = (j + QUALITY_OPTS.length) % QUALITY_OPTS.length;
    j = Math.max(0, Math.min(QUALITY_OPTS.length - 1, j));
    if (j === i) return;
    settings.quality = QUALITY_OPTS[j];
    perf.setCeiling(2);
    lowRatio = 0.8;
    resMul = perf.startRes(settings.quality);
    applyQuality(perf.startTier(settings.quality));
    setRenderScale(perf.startScale(settings.quality));
  } else if (key === 'volume') {
    let v = Math.round(settings.volume * 10) + dir;
    if (wrap && v > 10) v = 0;
    v = Math.max(0, Math.min(10, v));
    if (v / 10 === settings.volume) return;
    settings.volume = v / 10;
  } else settings[key] = !settings[key];
  if (key === 'tilt') {
    setTouchTilt(settings.tilt);
    tiltArmed = false;
    touch.setTilt(settings.tilt).then((ok) => { if (!ok && settings.tilt) { settings.tilt = false; setTouchTilt(false); saveSettings(); front.paintSettings(); } });
  }
  saveSettings();
  applySettings();
  front.paintSettings();
  audio.event('uiClick');
}

function applySettings() {
  audio.setVolume(settings.volume);
  replay.autoSlowmo = !!settings.slowmo;
  camRig.shakeScale = settings.shake && !settings.reducedMotion ? 1 : 0;
  if (!replay.slowmo && !replay.active) post.setMotion(settings.reducedMotion ? 0 : null);
  document.documentElement.classList.toggle('reduce-motion', !!settings.reducedMotion);
  camRig.reduced = !!settings.reducedMotion;
  paintControls();
}

function applyQuality(q) {
  tier = Math.max(0, Math.min(2, q | 0));
  renderer.setPixelRatio(pixelRatioFor(tier));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  terrain.setQuality(tier);
  if (vegetation) vegetation.setQuality(tier);
  sky.setQuality(tier);
  if (water) water.setQuality(tier);
  post.setQuality(tier);
  post.setSize(window.innerWidth, window.innerHeight);
  setFlyerQuality(flyerMesh, tier);
  setFlyerQuality(ghost.mesh, tier);
  ghost.setQuality(tier);
  guide.setQuality(tier);
  streaks.setQuality(tier);
  trails.setQuality(tier);
  camRig.setQuality(tier);
  replay.setQuality(tier);
  hud.setQuality(tier);
  tricks.setQuality(tier);
  shadows.setQuality(tier);
  setFlyerContactShadow(flyerMesh, tier === 0);
  audio.setQuality(tier);
  if (infra) infra.setQuality(tier);
  if (groundcover) groundcover.setQuality(tier);
  if (vfx) vfx.setQuality(tier);
  for (const e of mods) if (!e.off && e.m.setQuality) { try { e.m.setQuality(tier); } catch (err) { modFailed(e, err); } }
  liveCtx.quality = viewCtx.quality = tier;
  perf.reset();
  if (screen !== 'loading') compileScene();
  front.paintSettings();
}

let playToken = 0;
let veiled = false;
function setVeil(on) {
  veiled = !!on;
  if (ui.veil) ui.veil.classList.toggle('on', veiled);
}

async function startPlay(sn) {
  const token = ++playToken;
  showScreen('play');
  input.clearPressed();
  const reseason = !!sn && SEASONS.includes(sn) && sn !== season.name;
  if (reseason) { setVeil(true); season.set(sn, { duration: 0 }); front.prepareVeil(mode === 'line' ? lineIndex : LINES.length, mode === 'line' ? undefined : EXITS[exitIndex].name); }
  pendingJump.on = false;
  placeAtExit();
  const ex = currentExit();
  const ready = terrain.readyAt(ex.x, ex.z) && !reseason;
  if (!ready) { setVeil(true); setMsg('Getting to the exit…'); }
  try { await waitForFine(ex.x, ex.z, 5000); } catch (err) { console.error('[wingline] exit wait failed', err); }
  try { await season.ready(4000); } catch (err) { console.error('[wingline] season wait failed', err); }
  if (token !== playToken || screen === 'title') { setVeil(false); return; }
  if (flyer.mode === 'ready') placeAtExit();
  else if (!ready) setMsg('');
  setVeil(false);
  pendingJump.at = performance.now() + 350;
  const key = mode + ':' + (mode === 'line' ? lineIndex : exitIndex);
  if (token === playToken && flyer.mode === 'ready' && !introSeen.has(key)) { introSeen.add(key); pendingJump.on = false; startIntro(); }
}

function startIntro() {
  const line = mode === 'line' && run.line && !run.line.free ? run.line : null, ex = currentExit();
  const info = camRig.intro({ pos: flyer.pos, heading: flyer.heading, gates: line ? line.gates : [], landing: line ? line.landing : null,
    name: line ? line.name : ex.name, kicker: line ? 'Lauterbrunnen' : 'Free flight', season: season.name,
    onCard: (c) => hud.locationCard(c), onEnd: (why) => {
      hud.cinematic(false);
      input.clearPressed();
      const go = why === 'skip' && performance.now() - introSpaceAt < 600;
      introLockUntil = go ? 0 : performance.now() + 350;
      if (go) { pendingJump.on = true; pendingJump.at = performance.now() + 60; }
    } });
  if (info) hud.cinematic(true);
  return info;
}

const pace = { ramp: 0, cue: 1, cueT: 0, lost: false };
const RESUME_RAMP = 0.8;
window.addEventListener('blur', () => { pace.lost = true; });
document.addEventListener('visibilitychange', () => { if (document.hidden) pace.lost = true; });
function flying() { return flyer.mode === 'wingsuit' || flyer.mode === 'canopy'; }
function liveScale(dt, paused) {
  if (paused || replay.active || screen !== 'play') return 1;
  if (pace.ramp > 0) pace.ramp = Math.max(0, pace.ramp - dt);
  const r = 1 - pace.ramp / RESUME_RAMP;
  const rampK = 0.35 + 0.65 * r * r * (3 - 2 * r);
  const cueOn = !!(run.line && run.line.tutorial && flyer.mode === 'wingsuit' && hud.cue && hud.cue.name === 'canopy');
  if (cueOn) pace.cueT += dt; else if (flyer.mode !== 'wingsuit') pace.cueT = 0;
  const want = cueOn && pace.cueT < 2 ? 0.5 : 1;
  pace.cue += (want - pace.cue) * Math.min(1, dt / 0.15);
  return rampK * pace.cue * (run.canopyPace ? run.canopyPace(flyer, input, dt) : 1);
}
function resume() {
  showScreen('play');
  input.clearPressed();
  pace.ramp = flying() && !replay.active ? RESUME_RAMP : 0;
}

function pause() {
  if (screen !== 'play') return;
  input.clearPressed();
  showScreen('pause');
}

function goTitle() {
  playToken++;
  pendingJump.on = false;
  if (vfx) vfx.clear();
  setVeil(false);
  endReplay();
  hud.hideResults();
  resultDue = 0;
  trails.clear();
  guide.reset();
  showScreen('title');
  setMsg('');
}

function takeAny(...codes) {
  let hit = false;
  for (const c of codes) if (input.take(c)) hit = true;
  return hit;
}

const padPrev = { x: 0 };
const padHold = {};
function pollPadNav(dt) {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const g of pads) {
    if (!g || !g.connected) continue;
    for (const [i, code] of [[12, 'ArrowUp'], [13, 'ArrowDown'], [14, 'ArrowLeft'], [15, 'ArrowRight']]) {
      const p = !!(g.buttons[i] && g.buttons[i].pressed);
      if (p && !padPrev[i]) { input.pressed.add(code); padHold[i] = 0; }
      else if (p && input.menuRepeat) {
        const t0 = padHold[i] || 0;
        const t1 = t0 + dt;
        padHold[i] = t1;
        if (t1 >= 0.42 && Math.floor((t1 - 0.42) / 0.11) !== Math.floor((t0 - 0.42) / 0.11)) input.pressed.add(code);
      }
      padPrev[i] = p;
    }
    const ax = g.axes[0] || 0;
    const nx = ax > 0.6 ? 1 : ax < -0.6 ? -1 : 0;
    if (nx && nx !== padPrev.x && screen !== 'play') input.pressed.add(nx > 0 ? 'ArrowRight' : 'ArrowLeft');
    padPrev.x = nx;
    break;
  }
}

const exitCam = new THREE.Vector3();
let resultDue = 0;
let lastScore = null;
let flareCued = false;
let replayFromResults = false;
let suppressReplayEnd = false;

function currentExit() {
  if (mode === 'free' && run.dropExit) return run.dropExit;
  return mode === 'line' && run.line && !run.line.free ? Object.assign({ name: run.line.name }, run.line.exit) : EXITS[exitIndex];
}

function keyHint() {
  return front.keyHint(settings.invertPitch);
}
function paintControls() {
  const el = document.getElementById('ctl-pitch');
  if (el) el.innerHTML = settings.invertPitch ? '<kbd>S</kbd> <kbd>W</kbd>' : '<kbd>W</kbd> <kbd>S</kbd>';
}

function freeWind() { const w = WIND_SEASON[season.name]; return Number.isFinite(w) ? w : 4; }
function applyWind(ex) {
  const free = mode === 'free' && ex && Number.isFinite(ex.heading);
  const fw = freeWind();
  const wx = free ? Math.sin(ex.heading) * fw : 0, wz = free ? Math.cos(ex.heading) * fw : 0;
  setWind(wx, wz);
  if (vegetation) { if (free) vegetation.setWind(wx, wz, Math.min(1, fw / 8)); else vegetation.setWind(0.86, 0.51, 0.72); }
  if (vfx) vfx.setWind(free ? wx : 1.4, free ? wz : 0.83);
  setCanopyWind(flyerMesh, free ? { x: wx, z: wz } : null);
  if (groundcover) { if (free) groundcover.setWind(wx, wz, Math.min(1, fw / 8)); else groundcover.setWind(0.86, 0.51, 0.72); }
  return free;
}

function placeAtExit() {
  endReplay();
  if (vfx) vfx.clear();
  hud.hideResults();
  hud.reset();
  lastScore = null;
  cowNote = null;
  resultDue = 0;
  flareCued = false;
  const ex = currentExit();
  run.reset();
  if (mode === 'line' || mode === 'free') { ghost.load(ghostKey(run.line)); ghost.startRecording(); } else ghost.hide();
  guide.load(mode === 'line' && run.guideOn ? './ghosts/' + run.line.id + '.json' : null);
  const windy = applyWind(ex);
  if (ex.drop) startAirborne(flyer, { x: ex.x, y: ex.y, z: ex.z, heading: ex.heading, door: true, wait: ex.wait });
  else { const pose = exitRunway(ex, terrain); placeFlyer(flyer, pose.x, pose.y, pose.z, pose.heading); }
  const heading = flyer.heading;
  lead = 0;
  exitCam.set(flyer.pos.x + Math.sin(heading) * 7, flyer.pos.y + 2.5, flyer.pos.z + Math.cos(heading) * 7);
  exitCam.y = Math.max(exitCam.y, terrain.getHeight(exitCam.x, exitCam.z) + 2);
  trails.clear();
  guide.reset();
  camRig.snap();
  input.clearPressed();
  setMsg(ex.drop ? '' : front.exitHint(mode === 'line' ? null : ex.name, windy ? freeWind() : 0, settings.invertPitch));
  if (screen !== 'loading') compileScene();
}

function setMsg(html) { if (ui.msg.innerHTML !== html) ui.msg.innerHTML = html; }

function updateFlyerMesh() {
  flyerMesh.position.copy(flyer.pos);
  animateFlyerMesh(flyerMesh, flyer, gameClock);
  orientFlyerMesh(flyerMesh, flyer);
}

function startDrop(pick, sn) {
  mode = 'free';
  const ex = run.loadDrop(pick);
  front.prepareVeil(LINES.length, ex && ex.name);
  startPlay(sn);
}

function lineSeasonOf(i) {
  const line = LINES[i];
  if (!line) return null;
  let v = null;
  try { v = (JSON.parse(store.get('wl.lineSeason') || '{}') || {})[line.id]; } catch (_) { v = null; }
  if (SEASONS.includes(v)) return v;
  return SEASONS.includes(line.homeSeason) ? line.homeSeason : null;
}
function nextRun() {
  let sn = null;
  if (mode === 'line') { lineIndex = front.nextLine(lineIndex); front.focusLine(lineIndex); front.prepareVeil(lineIndex); run.load(LINES[lineIndex]); sn = lineSeasonOf(lineIndex); }
  else { exitIndex = (exitIndex + 1) % EXITS.length; front.prepareVeil(LINES.length, EXITS[exitIndex].name); run.loadFree(EXITS[exitIndex].name); }
  startPlay(sn);
}

const resultHandlers = { retry: () => placeAtExit(), guide: () => { run.setPractice(true); placeAtExit(); }, next: () => nextRun(), replay: () => startReplay('highlights'), replayFull: () => startReplay('full'), menu: () => goTitle(), exits: () => { goTitle(); front.show('free'); }, solo: () => { if (run.setGuided) run.setGuided(false); placeAtExit(); } };

let cowNote = null;
function cowVisit(e) {
  if (screen !== 'play' || replay.active) return;
  cowNote = e && e.lie ? 'A cow checked on you' : 'Licked by a cow';
  if (hud.resultVisitor(cowNote, 'Visitor')) cowNote = null;
  const a = grantAchievement('cow_kiss');
  if (a) ogl.earn(a.id);
}

function showResult() {
  const s = run.commit(run.score(flyer));
  if (!s) return;
  if (s.isBest && (mode === 'line' || mode === 'free')) ghost.save(ghostKey(run.line));
  s.replayHint = replayLengths();
  s.reason = flyer.result ? flyer.result.reason : null;
  s.nextName = mode === 'line' ? LINES[front.nextLine(lineIndex)].name : EXITS[(exitIndex + 1) % EXITS.length].name;
  s.nextLineMedal = mode === 'line' ? lineSummary(LINES[front.nextLine(lineIndex)]).medal || null : undefined;
  lastScore = s;
  hud.showResults(s, resultHandlers);
  if (cowNote) { hud.resultVisitor(cowNote, 'Visitor'); cowNote = null; }
  audio.event('results');
  if (s.isBest) setTimeout(() => audio.event('record'), 1300);
  setMsg('');
  try { ogl.runEnd(s, liveCtx); } catch (err) { console.warn(err); }
}

function replayLengths() {
  if (!replay.hasRun()) return null;
  try { return { replay: Math.round(replay.estimate('highlights')), replayFull: Math.round(replay.estimate('full')) }; } catch (_) { return null; }
}

function startReplay(cut) {
  if (replay.hasRun() && replay.startReplay({ source: 'run', cut: cut === 'full' ? 'full' : 'highlights', onEnd: onReplayEnd })) {
    replayFromResults = true;
    hud.hideResults();
    hud.setVisible(false);
    setMsg('');
    ogl.note('replay');
    return true;
  }
  if (lastScore) hud.showResults(lastScore, resultHandlers);
  return false;
}

function onReplayEnd() {
  hud.setVisible(true);
  const reshow = replayFromResults && !suppressReplayEnd && lastScore && screen === 'play';
  replayFromResults = false;
  if (reshow) hud.showResults(lastScore, resultHandlers);
}

function endReplay() {
  suppressReplayEnd = true;
  replay.stop();
  suppressReplayEnd = false;
  replayFromResults = false;
  hud.setVisible(true);
}

const rHold = { down: false, t: 0 };
window.addEventListener('keydown', (e) => { if (e.code === 'KeyR' && !e.repeat) rHold.down = true; }, true);
window.addEventListener('keyup', (e) => { if (e.code === 'KeyR') { rHold.down = false; if (rHold.t > 0) { rHold.t = 0; setMsg(''); } } }, true);
window.addEventListener('blur', () => { rHold.down = false; rHold.t = 0; });
function updatePendingJump() {
  if (!pendingJump.on || veiled || camRig.introActive || performance.now() < pendingJump.at || performance.now() < introLockUntil) return;
  pendingJump.on = false;
  if (flyer.mode === 'ready' && screen === 'play' && !hud.resultsOpen) { jump(flyer, { runup: true }); setMsg(''); audio.event('jump'); }
}
function updateHoldR(dt) {
  if (rHold.t <= 0) return;
  if (!rHold.down || screen !== 'play' || replay.active || hud.resultsOpen || !flying()) { rHold.t = 0; setMsg(''); return; }
  rHold.t += dt;
  if (rHold.t >= 0.4) { rHold.t = 0; placeAtExit(); return; }
  setMsg('Hold <kbd>R</kbd> · restart');
}
function handleKeys() {
  if (hud.resultsOpen) {
    for (const k of RESULT_KEYS) if (input.take(k) && hud.resultsKey(k)) audio.event(k === 'Escape' || k === 'Backspace' ? 'uiBack' : 'uiClick');
    return;
  }
  if (takeAny('Escape', 'KeyP')) { pause(); return; }
  if (input.take('Space')) {
    if (flyer.mode === 'ready' && veiled) pendingJump.on = true;
    else if (flyer.mode === 'ready') { if (performance.now() >= introLockUntil) { jump(flyer, { runup: true }); setMsg(''); audio.event('jump'); } }
    else if (flyer.mode === 'landed' || flyer.mode === 'crashed') { if (resultDue) resultDue = 1; else placeAtExit(); }
  }
  if (input.take('KeyE') && flyer.mode === 'wingsuit' && (flyer.time || 0) >= 3) { openCanopy(flyer); audio.event('canopy'); }
  if (input.take('KeyR')) {
    if (!flying() || (flyer.time || 0) < 3) placeAtExit();
    else if (rHold.down) rHold.t = 0.0001;
  }
  if (input.take('Tab') && mode === 'free') {
    exitIndex = (exitIndex + 1) % EXITS.length;
    run.loadFree(EXITS[exitIndex].name);
    placeAtExit();
  }
  if (input.take('KeyC') && !(run.line && run.line.tutorial && flying() && (run.next || 0) < 1)) {
    camRig.cycle();
    const cm = camRig.mode || 'chase';
    hud.popup('Camera: ' + cm, 'info', 'C', { dur: 1500 });
  }
  if (input.take('KeyV') && (flyer.mode === 'landed' || flyer.mode === 'crashed')) {
    if (resultDue) { resultDue = 0; showResult(); }
    startReplay('highlights');
  }
}

function quietMoment() {
  return screen === 'title' || flyer.mode === 'ready' || flyer.mode === 'canopy' || flyer.mode === 'landed' || flyer.mode === 'crashed';
}
function renderScale() { return tier > 0 ? post.scale : 1; }
function setRenderScale(sc) { if (tier > 0) post.setScale(sc); }
function setRes(r) {
  if (r === resMul) return;
  resMul = r;
  renderer.setPixelRatio(pixelRatioFor(tier));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  post.setSize(window.innerWidth, window.innerHeight);
}
const perfState = { auto: false, paused: false, loading: false, tier: 1, scale: 1, res: 1, quiet: true, screen: 'title', scaleOk: true };
function adaptQuality(now) {
  if (photo.active) return;
  const q = quietMoment();
  perfState.auto = settings.quality === 'auto';
  perfState.paused = isPaused();
  perfState.loading = screen === 'loading' || replay.active || veiled || !!compiling;
  perfState.tier = tier; perfState.scale = renderScale(); perfState.res = resMul; perfState.quiet = q; perfState.screen = screen; perfState.scaleOk = tier > 0;
  const a = perf.decide(now, perfState);
  if (!a) return;
  if (a.tier != null && a.tier !== tier) { if (a.res != null) resMul = a.res; applyQuality(a.tier); }
  else if (a.res != null) setRes(a.res);
  if (a.scale != null) setRenderScale(a.scale);
  if (screen === 'settings' && front.paintSettings) front.paintSettings();
}
const perfHud = createPerfOverlay(perf, () => ({ tier, scale: renderScale(), res: resMul }));

const SOUP_R = 14;
const soup = { tris: new Float32Array(0), n: 0, on: false, c: new THREE.Vector3(), inv: new THREE.Matrix4(), pl: new THREE.Vector3(), sph: new THREE.Sphere(), v: new THREE.Vector3() };
function buildSoup(p) {
  const out = [];
  for (const o of terrain.group.children) {
    if (!o.isMesh || !o.visible || o === terrain.far || !o.geometry || !o.geometry.attributes.position) continue;
    const g = o.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    soup.sph.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
    if (soup.sph.distanceToPoint(p) > SOUP_R) continue;
    soup.inv.copy(o.matrixWorld).invert();
    const pl = soup.pl.copy(p).applyMatrix4(soup.inv);
    const pa = g.attributes.position.array, ix = g.index ? g.index.array : null;
    const nv = g.attributes.position.count;
    const near = new Uint8Array(nv);
    let any = false;
    for (let i = 0; i < nv; i++) {
      const dx = pa[i * 3] - pl.x, dy = pa[i * 3 + 1] - pl.y, dz = pa[i * 3 + 2] - pl.z;
      if (dx > -SOUP_R && dx < SOUP_R && dy > -SOUP_R && dy < SOUP_R && dz > -SOUP_R && dz < SOUP_R) { near[i] = 1; any = true; }
    }
    if (!any) continue;
    const nt = ix ? ix.length / 3 : nv / 3;
    const m = o.matrixWorld;
    for (let t = 0; t < nt; t++) {
      const a = ix ? ix[t * 3] : t * 3, b = ix ? ix[t * 3 + 1] : t * 3 + 1, c = ix ? ix[t * 3 + 2] : t * 3 + 2;
      if (!near[a] && !near[b] && !near[c]) continue;
      for (const k of [a, b, c]) { soup.v.set(pa[k * 3], pa[k * 3 + 1], pa[k * 3 + 2]).applyMatrix4(m); out.push(soup.v.x, soup.v.y, soup.v.z); }
    }
  }
  soup.tris = new Float32Array(out);
  soup.n = out.length / 9;
  soup.c.copy(p);
  soup.on = true;
}
function soupHit(ox, oy, oz, dx, dy, dz, tmin, tmax) {
  const T = soup.tris;
  let best = Infinity;
  for (let i = 0; i < soup.n; i++) {
    const o = i * 9;
    const e1x = T[o + 3] - T[o], e1y = T[o + 4] - T[o + 1], e1z = T[o + 5] - T[o + 2];
    const e2x = T[o + 6] - T[o], e2y = T[o + 7] - T[o + 1], e2z = T[o + 8] - T[o + 2];
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (det > -1e-9 && det < 1e-9) continue;
    const inv = 1 / det;
    const sx = ox - T[o], sy = oy - T[o + 1], sz = oz - T[o + 2];
    const u = (sx * px + sy * py + sz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (t > tmin && t < tmax && t < best) best = t;
  }
  return best;
}
function soupBlocks(a, b) {
  if (!soup.on || !soup.n) return false;
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1.5) return false;
  const pad = 0.7 / len;
  return soupHit(a.x, a.y, a.z, dx, dy, dz, pad, 1 - pad) < Infinity;
}
const crashFix = { push: 0, key: '', surf: null };
function fixCrashPose(subject, dt) {
  const cf = crashFix;
  const c = flyer.crash;
  if (subject.mode !== 'crashed' || !c || !c.normal || (c.surface && c.surface !== 'terrain')) { cf.push = 0; cf.key = ''; if (soup.on && subject.mode !== 'crashed') soup.on = false; return; }
  const n = c.normal;
  const steep = Math.max(0, Math.min(1, (0.8 - n.y) / 0.5));
  const slow = subject.vel ? subject.vel.lengthSq() < 4 : true;
  if (slow && (!soup.on || soup.c.distanceToSquared(subject.pos) > 16)) { buildSoup(subject.pos); cf.key = ''; }
  let want = 0.45 * steep;
  if (soup.on && steep > 0) {
    const key = subject.pos.x.toFixed(1) + ',' + subject.pos.y.toFixed(1) + ',' + subject.pos.z.toFixed(1);
    if (key !== cf.key) {
      cf.key = key;
      const t = soupHit(subject.pos.x + n.x * 4, subject.pos.y + n.y * 4, subject.pos.z + n.z * 4, -n.x, -n.y, -n.z, 0, 8);
      cf.surf = t < Infinity ? 4 - t : null;
    }
    if (cf.surf != null) want = Math.max(-2.5, Math.min(1.5, cf.surf + 0.24));
  }
  cf.push += (want - cf.push) * Math.min(1, dt * 8);
  if (Math.abs(cf.push) > 0.005) flyerMesh.position.addScaledVector(n, cf.push);
}

function makeCtx() {
  return { flyer, camera, renderer, scene, terrain, input, time: 0, realDt: 0, timeScale: 1, screen: 'title', mode, run, env, season, flyerMesh, quality: tier };
}
const liveCtx = makeCtx();
const viewCtx = makeCtx();
let mouseLookWas = false;

let last = performance.now();
let acc = 0;
let lead = 0;
let gameClock = performance.now() / 1000;
let hudLetterbox = false;
const STEP = 1 / 120;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (lead) { flyer.pos.addScaledVector(flyer.vel, -lead); lead = 0; }
  renderer.info.reset();
  perf.begin(now);
  input.menuRepeat = screen !== 'play' || hud.resultsOpen;
  input.invertPitch = !!settings.invertPitch && flyer.mode !== 'canopy';
  syncTouch();
  input.update(dt);
  pollPadNav(dt);
  const photoOn = photo.busy;
  if (screen === 'play') {
    if (replay.active || photoOn || camRig.introActive) { if (camRig.introActive && input.pressed.has('Space')) introSpaceAt = performance.now(); input.clearPressed(); }
    else { handleKeys(); updateHoldR(dt); updatePendingJump(); }
  }
  else front.handleKeys(input);
  if (screen === 'play' && ogl.paused) pause();
  if (pace.lost) { pace.lost = false; if (screen === 'play' && !replay.active && !hud.resultsOpen && flying()) pause(); }
  const menu = inMenu();
  const paused = isPaused() || photoOn;
  const ts = replay.timeScale * liveScale(dt, paused);
  if (screen === 'play' && !replay.active && !photoOn) {
    acc += dt * ts;
    let steps = 0;
    while (acc >= STEP && steps < 8) {
      stepFlyer(flyer, input, STEP, terrain);
      run.update(flyer, STEP);
      if (mode === 'line' || mode === 'free') ghost.record(flyer, flyerMesh.quaternion, STEP);
      acc -= STEP;
      steps++;
    }
    if (steps > 0) tricks.update(flyer, steps * STEP);
  } else acc = 0;
  if (flyer.result && !flyer.resultShown) {
    flyer.resultShown = true;
    audio.event(flyer.result.ok ? 'land' : 'crash');
    resultDue = now + 1400;
  }
  if (!flyer.result) flyer.resultShown = false;
  if (resultDue > 1 && flyer.crash && !flyer.crash.rest && flyer.crash.age < 2.5) resultDue = Math.max(resultDue, now + 600);
  if (resultDue && now >= resultDue && screen === 'play' && !replay.slowmo && !replay.active) { resultDue = 0; showResult(); }
  if (flyer.mode === 'ready') flyer.pos.y = terrain.getHeight(flyer.pos.x, flyer.pos.z) + 1.0;
  if (screen === 'play' && !flareCued && flareCue(flyer)) {
    flareCued = true;
    hud.popup('FLARE', 'info', 'hold S');
  }
  const wts = paused ? 0 : ts;
  gameClock += dt * wts;
  if (screen === 'play' && !replay.active && !paused && (flyer.mode === 'wingsuit' || flyer.mode === 'canopy')) { lead = acc; flyer.pos.addScaledVector(flyer.vel, lead); }
  const wasActive = replay.active;
  if (!wasActive) updateFlyerMesh();
  flyerMesh.visible = !menu;
  const cs = photoOn ? 'pause' : ctxScreen();
  liveCtx.time = now / 1000; liveCtx.realDt = dt; liveCtx.timeScale = ts; liveCtx.screen = cs; liveCtx.mode = mode; liveCtx.veil = veiled;
  if (menu) front.updateCamera(dt, camera, settings.reducedMotion);
  else {
    replay.update(dt, liveCtx);
    if (wasActive && !replay.active) updateFlyerMesh();
  }
  const lb = replay.slowmoCut && !replay.active && screen === 'play';
  if (lb !== hudLetterbox) { hudLetterbox = lb; ui.hud.classList.toggle('letterbox', lb); }
  const subject = replay.active ? replay.view : flyer;
  const vts = paused ? 0 : replay.active ? replay.timeScale : ts;
  if (!menu) fixCrashPose(subject, dt);
  viewCtx.flyer = subject; viewCtx.time = now / 1000; viewCtx.realDt = dt; viewCtx.timeScale = vts; viewCtx.screen = cs; viewCtx.mode = mode; viewCtx.veil = veiled;
  if (!menu) camRig.update(dt, viewCtx);
  const mouseLook = !menu && !!camRig.freeLook.mouse;
  if (mouseLook && !mouseLookWas) hud.lookNote();
  mouseLookWas = mouseLook;
  photo.update(dt, viewCtx);
  run.setReplay(replay.active);
  run.updateView(camera.position);
  streaks.update(dt * vts, viewCtx);
  trails.update(dt * vts, viewCtx);
  if (vfx) vfx.update(dt * vts, viewCtx);
  input.rumbleOn = !settings.reducedMotion;
  if (flyer.events) { input.rumbleEvents(flyer.events); flyer.events.length = 0; }
  if (input.rumbleFlow) input.rumbleFlow(screen === 'play' && !replay.active && !paused ? flyer : null, dt);
  if ((mode === 'line' || mode === 'free') && !menu && subject.mode !== 'ready') ghost.update(subject.time, viewCtx); else ghost.hide();
  if (mode === 'line' && !menu) guide.update(dt * vts, viewCtx); else guide.hide();
  terrain.update(camera.position);
  if (vegetation) vegetation.update(dt, viewCtx);
  if (groundcover) groundcover.update(dt, viewCtx);
  if (infra) infra.update(dt, viewCtx);
  updateMods(dt * vts, viewCtx);
  hud.update(dt, viewCtx, run, tricks);
  ogl.update(dt, liveCtx);
  audio.setMuted(ogl.muted || ogl.paused);
  audio.setPaused(paused);
  audio.update({ results: hud.resultsOpen }, dt, viewCtx);
  {
    const an = flyerAnchors(flyerMesh);
    if (an && an.canopy && an.canopy.on && an.canopy.center) heroCentre.copy(subject.pos).lerp(an.canopy.center, 0.5); else heroCentre.copy(subject.pos);
    shadows.update({ camera, terrain, flyer: subject, heroCentre, heroVisible: flyerMesh.visible && !menu });
    const sv = menu ? 1 : sunVisibleAt(terrain, subject.pos, env.sunDir.value);
    light.sunVis += (sv - light.sunVis) * Math.min(1, dt * 6);
  }
  sky.update(dt * vts, viewCtx);
  syncLights();
  if (water) water.update(dt * vts, viewCtx);
  post.render(dt, viewCtx);
  perf.end(now);
  adaptQuality(now);
  perfHud.update(now);
}

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  post.setSize(window.innerWidth, window.innerHeight);
});

async function waitForFine(x, z, ms) {
  const t0 = performance.now();
  while (performance.now() - t0 < ms) {
    terrain.update(exitCam, 50);
    if (terrain.readyAt(x, z)) return;
    const ch = terrain.chunkAt(x, z);
    if (!ch || ch.fineState === 'failed') return;
    await new Promise((r) => setTimeout(r, 30));
  }
}

let compiling = null;
function compileScene() {
  if (compiling) { const next = compiling.then(() => compileNow()); compiling = next.finally(() => { if (compiling === next) compiling = null; }); return compiling; }
  const p = compileNow();
  compiling = p.finally(() => { if (compiling === p) compiling = null; });
  return compiling;
}
function compileNow() {
  const shown = [];
  scene.traverse((o) => { if (!o.visible) { o.visible = true; shown.push(o); } });
  try {
    renderer.setRenderTarget(post.target || null);
    renderer.compile(scene, camera);
    renderer.setRenderTarget(null);
    return Promise.resolve();
  } catch (_) {
    renderer.setRenderTarget(null);
    return Promise.resolve();
  } finally {
    for (const o of shown) o.visible = false;
  }
}

async function prewarm() {
  try {
    viewCtx.flyer = flyer; viewCtx.screen = 'title'; viewCtx.timeScale = 1; viewCtx.realDt = 1 / 60;
    if (water) water.update(1 / 60, viewCtx);
    if (vegetation) vegetation.update(1 / 60, viewCtx);
    sky.update(1 / 60, viewCtx);
    post.setDof(30, 0.5);
    post.render(1 / 60, viewCtx);
    post.setDof(30, 0);
    if (vfx) await Promise.race([vfx.prewarm(renderer, camera), new Promise((r) => setTimeout(r, 3000))]);
    replay.warm(true);
    await Promise.race([compileScene(), new Promise((r) => setTimeout(r, 5000))]);
    replay.warm(false);
  } catch (err) {
    console.warn(err);
  }
}

const loadUi = window.__wlLoad || { stage() {}, done() {}, fail() {} };
async function start() {
  loadUi.stage('Loading the valley', 0.05);
  await terrain.init(renderer);
  loadUi.stage('Growing the forests', 0.55);
  water = createWater(scene, terrain, env);
  audio.attach({ water });
  const surfaceAt = (x, z) => { const r = water && water.riverAt(x, z); return r && r.dist < 1 ? 'water' : 'terrain'; };
  setSurfaceQuery(surfaceAt);
  if (run.setSurface) run.setSurface(surfaceAt);
  vegetation = createVegetation(scene, terrain, env, { quality: tier, season });
  const buildings = addMod('buildings', createBuildings(scene, terrain, env, { quality: tier, season, camera, renderer }));
  vegetation.setBuildings(buildings);
  buildings.setShadows(shadows);
  buildings.ready.then(() => setColliders('buildings', createColliderSet(buildingPrims(buildings.obstacles())))).catch((err) => console.error('[wingline] building colliders failed', err));
  groundcover = createGroundcover(scene, terrain, env, { quality: tier, renderer, snow: { glsl: TERRAIN_SNOW_GLSL, uniforms: terrainSnowUniforms(terrain) }, ground: { glsl: TERRAIN_GROUND_GLSL } });
  vegetation.setLayers({ grass: false });
  infra = createInfra(scene, terrain, env, { quality: tier });
  infra.ready.then((ok) => {
    if (!ok) return;
    setColliders('infra', createColliderSet(infra.colliderPrims()));
    setColliders('movers', createMoverSet(() => infra.movers()));
    vegetation.setClearings(infra.clearings());
  }).catch((err) => console.error('[wingline] infra colliders failed', err));
  audio.attach({ infra });
  vfx = createVfx(scene, env, { terrain, water, vegetation, sky, quality: tier });
  post.setSoftLayer((r, d, c, w, h) => (vfx ? vfx.renderSoft(r, d, c, w, h) : null));
  post.setOverlay([streaks.mesh, trails.group, ...(ghost.overlay || []), ...(guide.overlay || []), vfx.group].filter(Boolean));
  trails.setDustEnabled(false);
  const life = addMod('life', createLife(scene, terrain, env, { quality: tier, camera, season, buildings: () => buildings }));
  audio.attach({ life });
  if (life && life.on) life.on('cow-lick', cowVisit);
  if (life && life.dropHeli) audio.attach({ dropHeli: life.dropHeli });
  setObstacleQuery((x, z, r) => (vegetation ? vegetation.treesNear(x, z, r) : []));
  run.setTrees((x, z, r) => (vegetation ? vegetation.treesNear(x, z, r) : []));
  run.setFalls(() => (water ? water.falls() : []));
  camRig.setObstacles({
    trees: (x, z, r, out) => (vegetation ? vegetation.treesNear(x, z, r, out) : ((out.length = 0), out)),
    rocks: (x, z, r, out) => (vegetation && vegetation.rocksNear ? vegetation.rocksNear(x, z, r, out) : ((out.length = 0), out)),
    canopy: () => { const a = flyerAnchors(flyerMesh); return a && a.canopy ? a.canopy : undefined; },
    ray: (a, b) => soupBlocks(a, b) || buildings.blocks(a, b, 0.25)
  });
  camRig.setAvoid('.wl-res.on .wl-card');
  camRig.setPost(post);
  applyQuality(tier);
  applySettings();
  run.load(LINES[lineIndex]);
  placeAtExit();
  front.updateCamera(0, camera, true);
  terrain.update(camera.position, 1000);
  loadUi.stage('Preparing shaders', 0.8);
  await prewarm();
  goTitle();
  loadUi.done();
  ui.loading.classList.add('done');
  ogl.ready();
  window.__wingsuit = {
    audio,
    flyer, flyerMesh, terrain, camera, input, renderer, scene, run, tricks, hud, camRig, replay, post, sky, settings, season, og: ogl,
    setSeason: (name, opts) => { season.set(name, opts); return season.name; },
    get water() { return water; },
    get vegetation() { return vegetation; },
    get vfx() { return vfx; },
    photo,
    intro: () => startIntro(),
    streaks, trails, ghost,
    get infra() { return infra; },
    get groundcover() { return groundcover; },
    get freeflight() { return run.freeflight || null; },
    shadows,
    mods: () => mods.map((e) => ({ name: e.name, off: e.off })),
    mod: modByName,
    placeAtExit,
    crashView: () => ({ soup: soup.on ? soup.n : -1, push: +crashFix.push.toFixed(2), surf: crashFix.surf, mesh: flyerMesh.position.toArray().map((v) => +v.toFixed(2)) }),
    setCam: (m) => camRig.setMode(m),
    screen: () => screen,
    veiled: () => veiled,
    quality: () => tier,
    gpu,
    perf,
    setQuality: (q) => {
      settings.quality = QUALITY_OPTS.includes(q) ? q : 'auto';
      saveSettings();
      perf.setCeiling(2);
      lowRatio = 0.8;
      resMul = perf.startRes(settings.quality);
      applyQuality(perf.startTier(settings.quality));
      setRenderScale(perf.startScale(settings.quality));
      return tier;
    },
    front,
    startLine: (i, sn) => { mode = 'line'; lineIndex = i || 0; front.prepareVeil(lineIndex); run.load(LINES[lineIndex]); startPlay(sn); },
    startDrop: (pick, sn) => startDrop(pick, sn),
    startFree: (i, sn) => { mode = 'free'; exitIndex = (i || 0) % EXITS.length; front.prepareVeil(LINES.length, EXITS[exitIndex].name); run.loadFree(EXITS[exitIndex].name); startPlay(sn); }
  };
  for (const e of mods) if (!(e.name in window.__wingsuit)) Object.defineProperty(window.__wingsuit, e.name, { get: () => e.m, enumerable: true });
  requestAnimationFrame((t) => { last = t; frame(t); });
}
start().catch((err) => { loadUi.fail('Could not load: ' + err.message); console.error(err); });
