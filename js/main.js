// Dream Pro Baseball, batting practice. 2D renderer (Canvas 2D with perspective), game state and HUD.
import {
  VERSION, STAGE_LABEL, ZONE, BASES, FIELDERS, BATTER, DIFFICULTY, PHYS, FIELD, SETTINGS_DEFAULT, grade,
} from './config.js?v=0.2.5';
import { choosePitch, pitchPosition } from './pitching.js?v=0.2.5';
import { SWING, cursorSize, evaluateSwing, simulateBattedBall, resolvePlay } from './hitting.js?v=0.2.5';
import { Input } from './input.js?v=0.2.5';
import { unlockAudio, sfx } from './audio.js?v=0.2.5';
import { TEAMS } from './teams.js?v=0.2.5';
import { Camera2D } from './view2d.js?v=0.2.5';
import { drawStadium, groundShadow } from './stadium2d.js?v=0.2.5';
import { drawPlayer, POSE, posePitcher, poseBatter, poseBatterIdle, poseRun, loadArt, lerpPose, ease } from './rig2d.js?v=0.2.5';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- saved data
const SAVE_KEY = 'baseball-game-stage1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch (e) { saved = {}; }
const settings = { ...SETTINGS_DEFAULT, ...(saved.settings || {}) };
if (!TEAMS[settings.myTeam]) settings.myTeam = 'stripes';
if (!TEAMS[settings.oppTeam]) settings.oppTeam = 'titans';
const emptyStats = () => ({ pa: 0, ab: 0, h: 0, d2: 0, d3: 0, hr: 0, so: 0, bb: 0 });
const stats = { ...emptyStats(), ...(saved.stats || {}) };
function persist() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ settings, stats })); } catch (e) { /* storage unavailable */ }
}
const myTeam = () => TEAMS[settings.myTeam];
// Illustrated part images, loaded per team (null until loaded or when the team has none yet).
const ART = {};
for (const t of Object.values(TEAMS)) {
  ART[t.key] = {};
  for (const [view, path] of Object.entries(t.art || {})) {
    loadArt(path, VERSION).then((a) => { ART[t.key][view] = a; })
      .catch((e) => window.__showError && window.__showError(String(e && e.stack || e)));
  }
}
// Art for an actor's current view (side art is also passed for running fielders).
const artFor = (team, view) => ({ art: ART[team.key][view], sideArt: ART[team.key].side });
const oppTeam = () => TEAMS[settings.oppTeam];

// ---------------------------------------------------------------- canvas
const canvas = $('view');
const ctx = canvas.getContext('2d');
let W = 1, H = 1, DPR = 1;
const cam = new Camera2D();
const bgCache = document.createElement('canvas');
let bgValid = false;

let BAT_CAM = { pos: { x: 0, y: 2.1, z: 6.6 }, target: { x: 0, y: 0.35, z: -6 } };
let BAT_CAM_PORTRAIT = { pos: { x: 0, y: 2.3, z: 8.2 }, target: { x: 0, y: 0.3, z: -6 } };
let baseFov = 36;
let FOV_OVERRIDE = null;

function resize() {
  W = window.innerWidth; H = window.innerHeight;
  DPR = Math.min(window.devicePixelRatio || 1, [1, 1.5, 2.5][settings.quality] || 1.5);
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  cam.setSize(W, H);
  baseFov = W < H ? 44 : W / H < 1.45 ? 36 : 28;
  if (FOV_OVERRIDE) baseFov = W < H ? FOV_OVERRIDE[1] : FOV_OVERRIDE[0];
  bgCache.width = canvas.width; bgCache.height = canvas.height;
  bgValid = false;
  if (state !== 'play' && state !== 'result') resetCamera();
}
function resetCamera() {
  const c = W < H ? BAT_CAM_PORTRAIT : BAT_CAM;
  cam.set(c.pos, c.target, baseFov);
  bgValid = false;
}

// ---------------------------------------------------------------- actors
// Each fielder: world position, how it is drawn and its current pose.
const actors = FIELDERS.map((f, i) => ({ i, x: f.x, z: f.z, y: i === 0 ? 0.25 : 0, view: 'front', flip: false, pose: POSE.ready, moving: false, runT: 0 }));
const pitcherA = actors[0], catcherA = actors[1];
const batterA = { x: -0.78, z: 0.05, y: 0, view: 'side', flip: false, pose: poseBatter('idle'), running: false, runT: 0 };

function resetActors() {
  actors.forEach((a, i) => {
    const f = FIELDERS[i];
    a.x = f.x; a.z = f.z; a.moving = false;
    a.view = i === 1 ? 'back' : 'front';
    a.flip = false;
    a.pose = i === 0 ? posePitcher(0) : i === 1 ? POSE.catcher : f.infield ? POSE.ready : POSE.stand;
    a.snap = true;
  });
  pitcherA.z = FIELD.moundZ + 0.3;
}
function placeBatter() {
  const R = settings.side === 'R';
  batterA.x = R ? -0.78 : 0.78; batterA.z = 0.05;
  batterA.flip = !R; batterA.view = 'side'; batterA.running = false;
  batterA.pose = poseBatter('idle');
  batterA.snap = true;
}
const sideSign = () => (settings.side === 'R' ? 1 : -1);
const batterHome = () => ({ x: settings.side === 'R' ? -0.78 : 0.78, z: 0.05 });

// ---------------------------------------------------------------- HUD
function dots(el, n, max) { el.innerHTML = Array.from({ length: max }, (_, i) => `<span class="${i < n ? 'on' : ''}"></span>`).join(''); }
function updateCountHUD() { dots($('dots-b'), count.b, 3); dots($('dots-s'), count.s, 2); dots($('dots-o'), count.o, 2); }
function avgText(h, ab) { if (!ab) return '.000'; const a = h / ab; return a >= 1 ? '1.000' : '.' + String(Math.round(a * 1000)).padStart(3, '0'); }
function updateStatsHUD() {
  $('stats').innerHTML = `打率 <span class="avg">${avgText(stats.h, stats.ab)}</span><br>`
    + `${stats.pa}打席 ${stats.h}安打 ${stats.hr}本塁打<br>三振 ${stats.so}　四球 ${stats.bb}`;
}
function g(v) { const k = grade(v); return `<span class="g g${k}">${k}</span>`; }
function updateBatterInfo() {
  const me = myTeam(), op = oppTeam();
  $('batter-info').innerHTML = `<span class="team" style="--tc:${me.accent}">${me.short}</span> <b>${me.batter.name}</b> #${me.batter.number}（${settings.side === 'R' ? '右' : '左'}）<br>`
    + `弾道 ${BATTER.trajectory}　ミート${g(BATTER.meet)}　パワー${g(BATTER.power)}<br>`
    + `<span class="team" style="--tc:${op.accent}">${op.short}</span> 投手 ${op.pitcher.name}（${DIFFICULTY[settings.difficulty].label}）`;
}
function updateModeHUD() {
  const m = effMode();
  const el = $('mode-label');
  el.textContent = SWING[m].label;
  el.className = m;
  $('btn-mode').textContent = swingMode === 'power' ? 'ミート' : '強振';
  $('btn-mode').classList.toggle('on', swingMode === 'power');
  $('btn-bunt').classList.toggle('on', buntOn);
}
function showPitchInfo(p) { $('pitch-info').innerHTML = `${p.name}<span class="spd">${p.speedKmh}km/h</span>`; $('pitch-info').classList.add('show'); }
function hidePitchInfo() { $('pitch-info').classList.remove('show'); }
function restartAnim(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
function showCall(text, color = '#fff') { const el = $('call'); el.textContent = text; el.style.color = color; restartAnim(el, 'show'); }
function showMessage(text, cls, sub = '') {
  const el = $('message');
  el.className = cls;
  el.innerHTML = text + (sub ? `<span class="sub">${sub}</span>` : '');
  restartAnim(el, 'show');
}
function hideMessage() { $('message').className = ''; }
let toastTimer = 0;
function toast(text) { const el = $('toast'); el.textContent = text; el.classList.add('show'); toastTimer = 2.2; }
function updateTouchVisibility() {
  const batting = ['ready', 'windup', 'pitch', 'call', 'menu'].includes(state);
  $('touch-controls').classList.toggle('hidden', input.lastDevice !== 'touch' || state === 'title' || !batting);
  $('mode-label').classList.toggle('hidden', !batting);
}
function updatePadStatus() {
  const pad = input.getPad();
  $('pad-status').textContent = pad ? '🎮 コントローラー接続中' : '';
}

// ---------------------------------------------------------------- input
const input = new Input(canvas);
input.onDeviceChange = () => updateTouchVisibility();
input.onGamepadConnect = (id, on) => { toast(on ? 'コントローラーを接続しました' : 'コントローラーが外れました'); updatePadStatus(); };
window.addEventListener('pointerdown', () => unlockAudio());
window.addEventListener('keydown', () => unlockAudio());

function bindTouch(id, actions) {
  const el = $(id);
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    unlockAudio();
    input.setDevice('touch');
    actions.forEach((a) => input.trigger(a));
    el.classList.add('pressed');
  });
  const up = () => el.classList.remove('pressed');
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('pointerleave', up);
}
bindTouch('btn-swing', ['swing', 'confirm']);
bindTouch('btn-mode', ['mode']);
bindTouch('btn-bunt', ['bunt']);
bindTouch('btn-menu', ['menu']);
$('btn-start').addEventListener('click', () => { unlockAudio(); startGame(); });
$('btn-update').addEventListener('click', () => updateToLatest());

// Reload the newest version from the server, skipping the browser cache.
async function updateToLatest() {
  let latest = VERSION;
  try {
    const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) latest = (await res.json()).version || VERSION;
  } catch (e) { /* offline */ }
  try {
    if ('caches' in window) for (const k of await caches.keys()) await caches.delete(k);
    if (navigator.serviceWorker) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
  } catch (e) { /* ignore */ }
  location.replace(`${location.pathname}?v=${encodeURIComponent(latest)}&t=${Date.now()}`);
}

// ---------------------------------------------------------------- game state
let state = 'title';
let stateBeforeMenu = null;
const count = { b: 0, s: 0, o: 0 };
let swingMode = 'meet';
let buntOn = false;
const effMode = () => (buntOn ? 'bunt' : swingMode);
const cursor = { x: 0, y: (ZONE.bottom + ZONE.top) / 2 };

let pitch = null, pitchT = 0, swing = null, hitLaunched = false, pitchJudged = false, mittPlayed = false;
let readyT = 0, windT = 0, callT = 0, resultT = 0, resultMin = 0, markerT = 0;
let swingAnimT = -1, followT = -1;
let play = null;
let clock = 0;
const WINDUP = 1.15;
const MITT_Z = 0.95;
const ballPos = { x: 0, y: 0, z: 0 };
let ballVisible = false;
let marker = null;
const mittT = () => pitch.T * (1 + MITT_Z / Math.abs(pitch.release.z));

function startGame() {
  if (state !== 'title') return;
  $('title-screen').classList.add('hidden');
  $('hud').classList.remove('hidden');
  state = 'ready';
  updateTouchVisibility();
  nextBatter(true);
}

function startReady(delay) {
  state = 'ready';
  readyT = delay;
  ballVisible = false;
  pitcherA.pose = posePitcher(0);
}

function beginWindup() {
  pitch = choosePitch(settings.difficulty, count.b, count.s);
  state = 'windup';
  windT = 0; swing = null; hitLaunched = false; pitchJudged = false; mittPlayed = false;
  marker = null;
}

function release() {
  state = 'pitch';
  pitchT = 0;
  ballVisible = true;
  followT = 0;
  sfx.release();
  showPitchInfo(pitch);
}

function doSwing() {
  const mode = swingMode;
  const dt = pitchT - pitch.T;
  const res = evaluateSwing({ mode, cursor: { ...cursor }, ball: pitch.target, dt, batter: BATTER, sideSign: sideSign() });
  swing = { ts: pitchT, res, mode };
  swingAnimT = 0;
  sfx.whoosh();
  if (res.contact && dt >= 0) contact(res);
}

function contact(res) {
  if (hitLaunched) return;
  hitLaunched = true;
  if (res.foulTip) {
    sfx.foulTip();
    if (settings.vibration) input.rumble(0.3, 0.3, 60);
    applyPitchResult('foul');
    return;
  }
  const from = { x: pitch.target.x, y: pitch.target.y, z: 0 };
  const sim = simulateBattedBall(from, res.v0, res.launch, res.spray);
  const out = resolvePlay(sim, BATTER.speed);
  const strength = clamp((res.v0 - 12) / 36, 0, 1);
  sfx.bat(strength);
  if (settings.vibration) input.rumble(0.4 + strength * 0.6, 0.5, 90 + strength * 120);
  hidePitchInfo();
  play = { sim, out, t: 0, msgShown: false, res, look: { ...ballPos } };
  state = 'play';
  updateTouchVisibility();
  catcherA.pose = POSE.stand;
}

function applyPitchResult(kind) {
  if (kind === 'ball') {
    count.b++;
    if (count.b >= 4) { endAtBat('walk'); return; }
    showCall('ボール', '#81ecec');
  } else if (kind === 'strike' || kind === 'swingMiss') {
    count.s++;
    if (count.s >= 3) { endAtBat('strikeout', kind === 'strike' ? '見逃し三振' : '空振り三振'); return; }
    showCall(kind === 'strike' ? 'ストライク' : '空振り', '#ffeaa7');
  } else if (kind === 'foul') {
    if (count.s < 2) count.s++;
    showCall('ファウル', '#ffeaa7');
  }
  updateCountHUD();
  state = 'call';
  callT = 1.1;
}

function endAtBat(kind, label = '', bases = 0) {
  stats.pa++;
  let cls = 'out', text = label, sub = '';
  if (kind === 'walk') { stats.bb++; cls = 'bb'; text = 'フォアボール'; sfx.call(); }
  else if (kind === 'strikeout') { stats.so++; stats.ab++; count.o++; cls = 'k'; text = '三振'; sub = label; sfx.groan(); }
  else if (kind === 'out') { stats.ab++; count.o++; }
  else if (kind === 'hit') { stats.ab++; stats.h++; if (bases === 2) stats.d2++; if (bases === 3) stats.d3++; cls = 'hit'; }
  else if (kind === 'homerun') { stats.ab++; stats.h++; stats.hr++; cls = 'hr'; }
  if (count.o >= 3) sub = (sub ? sub + '　' : '') + 'スリーアウト チェンジ';
  if (kind === 'walk' || kind === 'strikeout') showMessage(text, cls, sub);
  else if (sub) showCall(sub, '#ff7675');
  updateCountHUD();
  updateStatsHUD();
  persist();
  hidePitchInfo();
  state = 'result';
  resultT = kind === 'homerun' ? 1.8 : 1.4;
  resultMin = 0.4;
}

function nextBatter(first = false) {
  hideMessage();
  count.b = 0; count.s = 0;
  if (count.o >= 3) count.o = 0;
  resetActors();
  placeBatter();
  resetCamera();
  ballVisible = false;
  marker = null;
  play = null;
  swingAnimT = -1;
  updateCountHUD(); updateStatsHUD(); updateBatterInfo(); updateModeHUD();
  startReady(first ? 2.0 : 1.6);
  updateTouchVisibility();
}

// ---------------------------------------------------------------- menu
let menuIndex = 0;
let debugOn = false;
const teamKeys = Object.keys(TEAMS);
const menuItems = [
  { label: () => '続ける', act: () => closeMenu() },
  { label: () => `自分のチーム：${myTeam().name}`,
    act: () => { settings.myTeam = teamKeys[(teamKeys.indexOf(settings.myTeam) + 1) % teamKeys.length]; updateBatterInfo(); } },
  { label: () => `相手チーム：${oppTeam().name}`,
    act: () => { settings.oppTeam = teamKeys[(teamKeys.indexOf(settings.oppTeam) + 1) % teamKeys.length]; updateBatterInfo(); } },
  { label: () => `相手の強さ：${DIFFICULTY[settings.difficulty].label}`,
    act: () => { const k = Object.keys(DIFFICULTY); settings.difficulty = k[(k.indexOf(settings.difficulty) + 1) % k.length]; updateBatterInfo(); } },
  { label: () => `打席：${settings.side === 'R' ? '右打ち' : '左打ち'}`,
    act: () => { settings.side = settings.side === 'R' ? 'L' : 'R'; placeBatter(); updateBatterInfo(); } },
  { label: () => `カーソルの速さ：${['おそい', 'ふつう', 'はやい'][settings.cursorSpeed]}`,
    act: () => { settings.cursorSpeed = (settings.cursorSpeed + 1) % 3; } },
  { label: () => `画質：${['低', '標準', '高'][settings.quality]}`,
    act: () => { settings.quality = (settings.quality + 1) % 3; resize(); } },
  { label: () => `コントローラーの振動：${settings.vibration ? 'オン' : 'オフ'}`,
    act: () => { settings.vibration = !settings.vibration; if (settings.vibration) input.rumble(0.8, 0.8, 200); } },
  { label: () => `入力テスト：${debugOn ? 'オン' : 'オフ'}`,
    act: () => { debugOn = !debugOn; $('input-debug').classList.toggle('hidden', !debugOn); } },
  { label: () => '記録をリセット',
    act: () => { Object.assign(stats, emptyStats()); count.o = 0; updateStatsHUD(); updateCountHUD(); toast('記録をリセットしました'); } },
  { label: () => '最新版に更新', act: () => updateToLatest() },
];
function renderMenu() {
  const box = $('menu-items');
  box.innerHTML = '';
  menuItems.forEach((it, i) => {
    const b = document.createElement('button');
    b.className = 'menu-item' + (i === menuIndex ? ' focus' : '');
    b.textContent = it.label();
    b.addEventListener('click', () => { menuIndex = i; selectMenu(); });
    box.appendChild(b);
  });
}
function selectMenu() { sfx.ui(); menuItems[menuIndex].act(); persist(); if (state === 'menu') renderMenu(); }
function openMenu() {
  stateBeforeMenu = state;
  state = 'menu';
  menuIndex = 0;
  renderMenu();
  $('menu-screen').classList.remove('hidden');
}
function closeMenu() {
  $('menu-screen').classList.add('hidden');
  state = stateBeforeMenu || 'ready';
  persist();
}

// ---------------------------------------------------------------- per-state updates
function updateCursor(dt) {
  const ax = input.axis();
  const speed = [0.9, 1.35, 1.9][settings.cursorSpeed];
  cursor.x += ax.x * speed * dt;
  cursor.y += ax.y * speed * dt;
  const d = input.takeTouchDelta();
  const sens = 0.45 / (0.25 * Math.max(window.innerWidth, 320)) * [0.7, 1, 1.4][settings.cursorSpeed];
  cursor.x += d.x * sens;
  cursor.y -= d.y * sens;
  cursor.x = clamp(cursor.x, -ZONE.halfW - 0.2, ZONE.halfW + 0.2);
  cursor.y = clamp(cursor.y, ZONE.bottom - 0.18, ZONE.top + 0.18);
}

function handleModeButtons() {
  let changed = false;
  if (input.pressed('mode')) { buntOn = false; swingMode = swingMode === 'meet' ? 'power' : 'meet'; changed = true; }
  if (input.pressed('bunt')) { buntOn = !buntOn; changed = true; }
  if (changed) { updateModeHUD(); sfx.ui(); }
}

function animateBatter(dt) {
  if (batterA.running) return;
  if (swingAnimT >= 0) {
    swingAnimT += dt;
    if (swingAnimT <= 0.6 || state === 'play' || state === 'result') {
      batterA.pose = poseBatter('swing', clamp(swingAnimT / 0.32, 0, 1));
    } else {
      batterA.pose = lerpPose(poseBatter('swing', 1), poseBatterIdle(clock), ease((swingAnimT - 0.6) / 0.45));
    }
    if (swingAnimT > 1.05 && state !== 'play' && state !== 'result') swingAnimT = -1;
    return;
  }
  if (buntOn && state !== 'play' && state !== 'result') { batterA.pose = poseBatter('bunt', 0, clamp(cursor.y, 0.4, 1.25)); return; }
  batterA.pose = poseBatterIdle(clock);
}

function animatePitcher(dt) {
  if (state === 'play' && play && play.out.fielder === 0) { followT = -1; return; }
  if (state === 'windup') pitcherA.pose = posePitcher(windT / WINDUP);
  else if (followT >= 0) {
    followT += dt;
    if (followT < 0.45) pitcherA.pose = posePitcher(1 + (followT / 0.45) * 0.4);
    else pitcherA.pose = lerpPose(posePitcher(1.4), posePitcher(0), ease((followT - 0.45) / 0.75));
    if (followT > 1.2) { followT = -1; pitcherA.pose = posePitcher(0); }
  }
}

function updatePitch(dt) {
  pitchT += dt;
  pitchPosition(pitch, Math.min(pitchT, mittT()), ballPos);
  if (pitchT >= mittT() && !mittPlayed && !hitLaunched) { mittPlayed = true; sfx.mitt(); }

  if (!swing && !buntOn && input.pressed('swing')) doSwing();
  if (!hitLaunched && swing && swing.res.contact && pitchT >= pitch.T) contact(swing.res);

  if (buntOn && !swing && pitchT >= pitch.T) {
    const res = evaluateSwing({ mode: 'bunt', cursor: { ...cursor }, ball: pitch.target, dt: 0, batter: BATTER, sideSign: sideSign() });
    swing = { ts: pitchT, res, mode: 'bunt', buntMiss: !res.contact };
    if (res.contact) contact(res);
  }

  if (state === 'pitch' && !hitLaunched && !pitchJudged && pitchT >= pitch.T + 0.17) {
    pitchJudged = true;
    marker = { x: pitch.target.x, y: pitch.target.y };
    markerT = 1.2;
    if (swing && !swing.buntMiss) applyPitchResult('swingMiss');
    else applyPitchResult(pitch.strike ? 'strike' : 'ball');
  }
}

const RUN_PATH = () => {
  const h = batterHome();
  return [{ x: h.x, z: h.z }, BASES.first, BASES.second, BASES.third, BASES.home];
};

function runnerAt(t, out) {
  const P = RUN_PATH();
  const slow = out.kind === 'homerun' ? 1.5 : 1;
  const T = [0.35, ...out.runnerTimes.map((x) => x * slow)];
  const maxBase = out.kind === 'homerun' ? 4 : Math.max(1, out.bases);
  let stopT = Infinity;
  if (out.kind === 'out' && !out.ground) stopT = out.catchT + 0.4;
  const tt = Math.min(t, stopT);
  if (tt <= T[0]) return { pos: P[0], moving: false };
  for (let k = 0; k < maxBase; k++) {
    if (tt < T[k + 1]) {
      const u = (tt - T[k]) / (T[k + 1] - T[k]);
      return { pos: { x: lerp(P[k].x, P[k + 1].x, u), z: lerp(P[k].z, P[k + 1].z, u) }, moving: t < stopT };
    }
  }
  return { pos: P[maxBase], moving: false };
}

function moveToward(a, from, to, speed, t0, t) {
  const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz);
  const s = clamp(speed * Math.max(0, t - t0), 0, d);
  a.x = from.x + (d ? dx / d * s : 0);
  a.z = from.z + (d ? dz / d * s : 0);
  a.moving = s > 0 && s < d;
  return a.moving;
}

function updatePlay(dt) {
  play.t += dt;
  const t = play.t;
  const { sim, out } = play;
  const P = sim.points;

  // Ball position.
  const ci = out.fielder;
  if (out.catchT != null && t >= out.catchT) {
    if (!play.caughtSfx) { play.caughtSfx = true; sfx.catchBall(); }
    const fa = actors[ci];
    const hand = { x: fa.x, y: 1.1, z: fa.z };
    if (out.throwTo && !out.carry) {
      const t0 = out.catchT + (out.ground ? 0.45 : 0.5);
      const dur = Math.max(0.25, (out.throwDur || 1.0) - 0.45);
      if (t < t0) Object.assign(ballPos, hand);
      else {
        const u = clamp((t - t0) / dur, 0, 1);
        ballPos.x = lerp(hand.x, out.throwTo.x, u);
        ballPos.y = lerp(hand.y, out.throwTo.y, u) + Math.sin(u * Math.PI) * dur * 2.5;
        ballPos.z = lerp(hand.z, out.throwTo.z, u);
        if (u >= 1 && !play.thrownSfx) { play.thrownSfx = true; sfx.catchBall(); }
      }
    } else Object.assign(ballPos, hand);
  } else {
    const fi = t / PHYS.dt;
    const i = Math.min(Math.floor(fi), P.length - 1);
    const j = Math.min(i + 1, P.length - 1);
    const u = fi - Math.floor(fi);
    ballPos.x = lerp(P[i].x, P[j].x, u); ballPos.y = lerp(P[i].y, P[j].y, u); ballPos.z = lerp(P[i].z, P[j].z, u);
    if (out.kind === 'homerun' && i >= P.length - 1) ballVisible = false;
  }

  // Fielders.
  actors.forEach((a, i) => {
    const f = FIELDERS[i];
    const home = { x: f.x, z: i === 0 ? FIELD.moundZ + 0.3 : f.z };
    const px = a.x;
    if (i === ci && out.catchPos) {
      moveToward(a, home, out.catchPos, f.speed, f.react, Math.min(t, out.catchT));
      if (out.carry && t > out.catchT) moveToward(a, out.catchPos, BASES.first, f.speed, out.catchT, t);
    } else if (i === 2 && out.ground) {
      moveToward(a, home, BASES.first, f.speed, 0.3, t);
    }
    a.runT += dt;
    if (a.moving) {
      a.view = 'side';
      const sp = cam.project(a.x, 0, a.z), sp0 = cam.project(px, 0, a.z);
      if (sp && sp0 && Math.abs(sp.x - sp0.x) > 0.01) a.flip = sp.x < sp0.x;
      a.pose = poseRun(a.runT);
    } else if (a.view === 'side') {
      a.view = i === 1 ? 'back' : 'front';
      a.flip = false;
      a.pose = POSE.ready;
    }
    // Reach up for a fly ball when it is close.
    if (i === ci && !a.moving && out.catchT != null && t < out.catchT + 0.3 && t > out.catchT - 0.8) {
      a.view = 'front';
      a.pose = { ...POSE.stand, hL: [0.2, Math.min(2.1, 0.9 + ballPos.y * 0.5)], hR: [-0.15, 1.2] };
    }
  });

  // Batter runs (not on a foul).
  if (out.kind !== 'foul' && t > 0.3) {
    batterA.running = true;
    const px = batterA.x;
    const r = runnerAt(t, out);
    batterA.x = r.pos.x; batterA.z = r.pos.z;
    batterA.runT = (batterA.runT || 0) + dt;
    if (r.moving) {
      const sp = cam.project(batterA.x, 0, batterA.z), sp0 = cam.project(px, 0, batterA.z);
      if (sp && sp0 && Math.abs(sp.x - sp0.x) > 0.01) batterA.flip = sp.x < sp0.x;
      batterA.pose = poseRun(batterA.runT);
    } else batterA.pose = { hip: [0, 0.9], thL: 6, shL: -4, thR: -6, shR: 4, uaL: 10, faL: 20, uaR: -10, faR: 20 };
  }

  // Camera follows the ball from behind home plate.
  const r = Math.hypot(ballPos.x, ballPos.z);
  const k = 1 - Math.exp(-3.0 * dt);
  const want = { x: ballPos.x * 0.3, y: 7 + r * 0.14 + ballPos.y * 0.3, z: 16 + r * 0.06 };
  const p = cam.pos;
  const look = play.look;
  look.x = lerp(look.x, ballPos.x, 1 - Math.exp(-6 * dt));
  look.y = lerp(look.y, ballPos.y * 0.7, 1 - Math.exp(-6 * dt));
  look.z = lerp(look.z, ballPos.z, 1 - Math.exp(-6 * dt));
  cam.set({ x: lerp(p.x, want.x, k), y: lerp(p.y, want.y, k), z: lerp(p.z, want.z, k) }, look, lerp(cam.fov, Math.max(baseFov, 48), k));

  if (!play.msgShown && t >= out.decisiveT) {
    play.msgShown = true;
    if (out.kind === 'homerun') { showMessage(out.label, 'hr'); sfx.cheer(3.5, true); if (settings.vibration) input.rumble(1, 1, 400); }
    else if (out.kind === 'hit') { showMessage(out.label, 'hit'); sfx.cheer(2, false); }
    else if (out.kind === 'out') showMessage(out.label, 'out');
    else if (out.kind === 'foul') showCall('ファウル', '#ffeaa7');
  }

  if (t >= out.endT && !play.ended) {
    play.ended = true;
    if (out.kind === 'foul') {
      resetCamera(); placeBatter(); resetActors(); swingAnimT = -1; ballVisible = false;
      if (count.s < 2) count.s++;
      updateCountHUD();
      state = 'call'; callT = 0.6;
      return;
    }
    endAtBat(out.kind, out.label, out.bases);
  }
}

// ---------------------------------------------------------------- drawing
// Displayed pose follows the target pose with a short ease, so a change of pose never snaps.
let frameDt = 1 / 60;
function smoothPose(a) {
  if (!a.shown || a.snap || a.shownView !== a.view || a.shownFlip !== a.flip) {
    a.shown = a.pose; a.snap = false; a.shownView = a.view; a.shownFlip = a.flip;
  } else {
    a.shown = lerpPose(a.shown, a.pose, 1 - Math.exp(-frameDt * 28));
  }
  return a.shown;
}
function drawActor(a, team, opts) {
  const sp = cam.project(a.x, a.y || 0, a.z);
  if (!sp) return;
  drawPlayer(ctx, { x: sp.x, y: sp.y, ppm: sp.s, team, view: a.view, flip: a.flip, pose: smoothPose(a), ...opts });
}

function drawBall() {
  if (!ballVisible) return;
  groundShadow(ctx, cam, ballPos.x, ballPos.z, 0.06 + ballPos.y * 0.01, clamp(0.35 - ballPos.y * 0.01, 0.08, 0.35));
  const sp = cam.project(ballPos.x, ballPos.y, ballPos.z);
  if (!sp) return;
  const r = Math.max(2.5, 0.06 * sp.s);
  ctx.beginPath();
  ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#fbfbf7';
  ctx.fill();
  ctx.lineWidth = Math.max(1, r * 0.18);
  ctx.strokeStyle = '#1b1b1f';
  ctx.stroke();
  if (r > 5) {
    ctx.strokeStyle = '#d63031';
    ctx.lineWidth = Math.max(1, r * 0.12);
    ctx.beginPath(); ctx.arc(sp.x - r * 0.9, sp.y, r * 0.75, -0.9, 0.9); ctx.stroke();
    ctx.beginPath(); ctx.arc(sp.x + r * 0.9, sp.y, r * 0.75, Math.PI - 0.9, Math.PI + 0.9); ctx.stroke();
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawZoneAndCursor() {
  const a = cam.project(-ZONE.halfW, ZONE.top, 0), b = cam.project(ZONE.halfW, ZONE.bottom, 0);
  if (!a || !b) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const f of [1 / 3, 2 / 3]) {
    ctx.moveTo(a.x + (b.x - a.x) * f, a.y); ctx.lineTo(a.x + (b.x - a.x) * f, b.y);
    ctx.moveTo(a.x, a.y + (b.y - a.y) * f); ctx.lineTo(b.x, a.y + (b.y - a.y) * f);
  }
  ctx.stroke();
  // Cursor.
  const m = effMode();
  const { w, h } = cursorSize(m, BATTER.meet);
  const c = cam.project(cursor.x, cursor.y, 0);
  const pw = w * 2 * c.s, ph = h * 2 * c.s;
  const col = m === 'power' ? '255,122,89' : m === 'bunt' ? '85,239,196' : '255,225,77';
  roundRect(c.x - pw / 2, c.y - ph / 2, pw, ph, Math.min(pw, ph) * 0.3);
  ctx.fillStyle = `rgba(${col},0.3)`;
  ctx.fill();
  ctx.strokeStyle = `rgba(${col},1)`;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(c.x, c.y, Math.max(2.5, 0.014 * c.s), 0, Math.PI * 2);
  ctx.fillStyle = m === 'bunt' ? '#00b894' : '#ff3b30';
  ctx.fill();
  if (marker) {
    const mp = cam.project(marker.x, marker.y, 0);
    ctx.beginPath();
    ctx.arc(mp.x, mp.y, Math.max(4, 0.045 * mp.s), 0, Math.PI * 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.restore();
}

function render() {
  const battingView = state !== 'play' && state !== 'result' && state !== 'title';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (battingView) {
    if (!bgValid) {
      const bctx = bgCache.getContext('2d');
      bctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      drawStadium(bctx, cam);
      bgValid = true;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bgCache, 0, 0);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  } else {
    drawStadium(ctx, cam);
  }

  const opp = oppTeam(), me = myTeam();
  // Everyone except the catcher, far to near.
  const list = actors.filter((a) => a !== catcherA || !battingView).map((a) => ({ a, d: cam.toCam(a.x, 0, a.z).z }));
  list.push({ a: batterA, d: cam.toCam(batterA.x, 0, batterA.z).z, batter: true });
  list.sort((p, q) => q.d - p.d);
  for (const it of list) {
    if (it.d < 0.3) continue;
    groundShadow(ctx, cam, it.a.x, it.a.z, 0.45, 0.22);
    if (it.batter) {
      drawActor(it.a, me, { helmet: true, number: me.batter.number, noBat: batterA.running, ...artFor(me, 'side') });
    } else {
      const i = it.a.i;
      drawActor(it.a, opp, { glove: i !== 1, catcherGear: i === 1, number: i === 0 ? opp.pitcher.number : opp.numbers[i], ...artFor(opp, it.a.view), noBat: true, cap: true });
    }
  }

  if (battingView) {
    // The catcher is drawn low so the strike zone stays visible.
    const zb = cam.project(0, ZONE.bottom, 0);
    const sp = cam.project(catcherA.x, 0, catcherA.z);
    if (sp && zb) {
      const ppm = sp.s;
      const y = Math.max(sp.y, zb.y + 1.5 * ppm + 6);
      let pose = POSE.catcher;
      if (state === 'windup' || state === 'pitch' || state === 'call') {
        const u = state === 'windup' ? clamp(windT / WINDUP * 1.5, 0, 1) : 1;
        // Mitt stays at chest height in front and leans toward the pitch's location.
        const tx = lerp(0, pitch.target.x, u), ty = lerp(0.75, pitch.target.y, u);
        pose = { ...POSE.catcher, hLrel: [-0.04 + tx * 0.5, 0.27 + (ty - 0.75) * 0.25] };
      }
      catcherA.pose = pose;
      const shown = smoothPose(catcherA);
      drawPlayer(ctx, { x: sp.x, y, ppm, team: opp, view: 'back', pose: shown, number: opp.numbers[1], catcherGear: true, ...artFor(opp, 'back') });
    }
  }
  drawBall();
  if (battingView && state !== 'menu') drawZoneAndCursor();
  else if (state === 'menu' && stateBeforeMenu && !['play', 'result'].includes(stateBeforeMenu)) drawZoneAndCursor();
}

// ---------------------------------------------------------------- main loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  frameDt = dt || 1 / 60;
  input.poll();
  if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) $('toast').classList.remove('show'); }
  if (debugOn) {
    const d = input.debug, pad = input.getPad();
    $('input-debug').textContent = d.id
      ? `コントローラー: ${d.id}\nマッピング: ${d.mapping}\n押しているボタン番号: ${d.buttons.join(', ') || 'なし'}\nスティック: ${d.axes.join('  ')}\n振動: ${pad && pad.vibrationActuator ? '対応' : '未対応'}\n最後の入力: ${input.lastDevice}`
      : `コントローラー: 未接続\n最後の入力: ${input.lastDevice}`;
  }

  if (state === 'title') {
    if (input.pressed('confirm')) { unlockAudio(); startGame(); }
    if (Math.floor(now / 500) !== Math.floor((now - dt * 1000) / 500)) updatePadStatus();
    requestAnimationFrame(frame);
    return;
  }
  if (state === 'menu') {
    if (input.pressed('up')) { menuIndex = (menuIndex + menuItems.length - 1) % menuItems.length; renderMenu(); sfx.ui(); }
    if (input.pressed('down')) { menuIndex = (menuIndex + 1) % menuItems.length; renderMenu(); sfx.ui(); }
    if (input.pressed('confirm') && input.lastDevice !== 'touch') selectMenu();
    else if (input.pressed('back') || input.pressed('menu')) closeMenu();
    render();
    requestAnimationFrame(frame);
    return;
  }
  if (input.pressed('menu')) { openMenu(); render(); requestAnimationFrame(frame); return; }

  clock += dt;
  if (markerT > 0) { markerT -= dt; if (markerT <= 0) marker = null; }

  const batting = state === 'ready' || state === 'windup' || state === 'pitch' || state === 'call';
  if (batting) { updateCursor(dt); handleModeButtons(); } else input.takeTouchDelta();

  switch (state) {
    case 'ready':
      readyT -= dt;
      if (readyT <= 0) beginWindup();
      break;
    case 'windup':
      windT += dt;
      if (windT >= WINDUP) release();
      break;
    case 'pitch':
      updatePitch(dt);
      break;
    case 'call':
      callT -= dt;
      if (pitch && !hitLaunched) {
        pitchPosition(pitch, mittT(), ballPos);
        if (callT < 0.5) ballVisible = false;
      }
      if (callT <= 0) { hidePitchInfo(); startReady(1.6); }
      break;
    case 'play':
      updatePlay(dt);
      break;
    case 'result':
      resultT -= dt;
      resultMin -= dt;
      if (play) updatePlay(dt * 0.5);
      if (resultT <= 0 || (resultMin <= 0 && input.pressed('confirm'))) nextBatter();
      break;
  }
  animateBatter(dt);
  animatePitcher(dt);
  render();
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- boot
// If the browser served old cached files, reload once with the latest version in the URL.
(async () => {
  try {
    const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const latest = (await res.json()).version;
    const params = new URLSearchParams(location.search);
    if (latest && latest !== VERSION && params.get('v') !== latest) {
      params.set('v', latest);
      location.replace(`${location.pathname}?${params.toString()}`);
    }
  } catch (e) { /* offline: keep the cached version */ }
})();

$('stage-label').textContent = STAGE_LABEL;
$('version').textContent = `v${VERSION}`;
$('title-version').textContent = `v${VERSION}`;
$('title-screen').style.backgroundImage = `url(art/title.jpg?v=${VERSION})`;
document.title = `ドリームプロ野球 by Urushihara v${VERSION}`;
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));
resize();
resetActors();
placeBatter();
resetCamera();
updateModeHUD();
updatePadStatus();
updateTouchVisibility();
requestAnimationFrame(frame);

// For automated checks.
window.__game = {
  get state() { return state; }, count, stats, cursor, get pitch() { return pitch; }, input, startGame, cam, actors, batterA,
  forceHit(v0, launch, spray) { if (state === 'pitch' && !hitLaunched) contact({ contact: true, v0, launch, spray }); },
  set settings(v) { Object.assign(settings, v); updateBatterInfo(); placeBatter(); },
  setBatCam(land, port, fovL, fovP) { if (land) BAT_CAM = land; if (port) BAT_CAM_PORTRAIT = port; FOV_OVERRIDE = [fovL, fovP]; resize(); },
};
