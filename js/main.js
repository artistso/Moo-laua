// LAUA — boot, device profiling, adaptive quality, and the main loop.
// Targets Galaxy Tab S10 Ultra (2960×1848, 120Hz, Dimensity 9300+) and
// Tab S12 Ultra (2960×1848, 120Hz, Dimensity 9500) — same panel, huge GPUs.
import { Renderer } from './renderer.js';
import { buildAtlas, makeGroundCanvas } from './sprites.js';
import { Game } from './game.js';
import { InputManager } from './input.js';
import { AudioEngine } from './audio.js';
import { UI } from './ui.js';
import { clamp, lerp } from './utils.js';

const SETTINGS_KEY = 'laua.settings.v1';
const BEST_KEY = 'laua.best.v1';

const dpr = Math.min(window.devicePixelRatio || 1, 3);
const physW = Math.round(window.screen.width * dpr);
const physH = Math.round(window.screen.height * dpr);
const isUltraClass = Math.max(physW, physH) >= 2600;

function loadJSON(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? { ...fallback, ...JSON.parse(v) } : fallback; }
  catch (e) { return fallback; }
}
function saveJSON(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* private mode */ } }

const settings = loadJSON(SETTINGS_KEY, {
  quality: 'auto', targetFps: 120, adaptive: true, shake: true, showPerf: false,
  musicVol: 0.8, sfxVol: 0.9, muted: false,
});
let best = null;
try { const b = localStorage.getItem(BEST_KEY); if (b) best = JSON.parse(b); } catch (e) { /* noop */ }

// ---------------- audio ----------------
const audio = new AudioEngine();
audio.musicVol = settings.musicVol ?? 0.8;
audio.sfxVol = settings.sfxVol ?? 0.9;
audio.muted = !!settings.muted;

// ---------------- renderer / world ----------------
const canvas = document.getElementById('gameCanvas');
const renderer = new Renderer(canvas);
const atlas = buildAtlas();
renderer.dprCap = isUltraClass ? 2 : 2;
const glOK = renderer.init(atlas.canvas, makeGroundCanvas());

const input = new InputManager(document.getElementById('touchLayer'), {
  stickMoveEl: document.getElementById('stickMove'),
  stickAimEl: document.getElementById('stickAim'),
  onInteract: () => { audio.unlock(); },
  onDash: () => gameRef?.tryDash(),
  onSpecial: () => gameRef?.trySpecial(),
});
let gameRef = null;

// ---------------- quality / adaptive resolution ----------------
const PRESETS = {
  ultra: { scale: 1.0, particles: 1.0 },
  high: { scale: 0.85, particles: 0.8 },
  balanced: { scale: 0.65, particles: 0.55 },
};
const SCALE_STEPS = [0.5, 0.6, 0.7, 0.8, 0.9, 1.0];
let scaleCeiling = 1, adaptScale = 1, detectedHz = 120, hzMeasured = false;
function presetFor() {
  if (settings.quality === 'ultra') return PRESETS.ultra;
  if (settings.quality === 'high') return PRESETS.high;
  if (settings.quality === 'balanced') return PRESETS.balanced;
  return isUltraClass ? PRESETS.ultra : PRESETS.high; // auto
}
function applyQuality() {
  const p = presetFor();
  scaleCeiling = p.scale;
  adaptScale = clamp(adaptScale, 0.5, scaleCeiling);
  if (!settings.adaptive) adaptScale = scaleCeiling;
  renderer.setRenderScale(adaptScale);
  if (gameRef) gameRef.particleFactor = p.particles * (0.55 + 0.45 * (adaptScale / Math.max(0.01, scaleCeiling)));
}
function effectiveTargetFps() { return Math.min(settings.targetFps || 120, hzMeasured ? detectedHz : 120); }

// ---------------- UI actions ----------------
let wakeLock = null;
async function requestWakeLock() {
  try { if (document.visibilityState === 'visible' && navigator.wakeLock && !wakeLock) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* noop */ }
}
wakeLock?.addEventListener?.('release', () => { wakeLock = null; });

const ui = new UI({
  startGame() { audio.unlock(); audio.ui(); gameRef.startRun(); requestWakeLock(); },
  resume() { audio.unlock(); audio.ui(); gameRef.setPaused(false); },
  togglePause() {
    audio.unlock();
    if (gameRef.state === 'playing' && !gameRef.paused) gameRef.setPaused(true);
    else if (gameRef.paused) gameRef.setPaused(false);
    else if (gameRef.state === 'menu') { /* nothing */ }
  },
  quitToMenu() { audio.unlock(); audio.ui(); gameRef.quitToMenu(); },
  dash() { audio.unlock(); gameRef.tryDash(); },
  special() { audio.unlock(); gameRef.trySpecial(); },
  chooseUpgrade(id) { audio.unlock(); gameRef.chooseUpgrade(id); },
  buyHeal() { audio.unlock(); gameRef.buyHeal(); },
  uiClick() { audio.unlock(); audio.ui(); },
  drawMinimap(ctx, w, h) { gameRef.drawMinimap(ctx, w, h); },
  toggleMute() {
    audio.unlock();
    settings.muted = !settings.muted;
    audio.setMuted(settings.muted);
    ui.setMuted(settings.muted);
    saveJSON(SETTINGS_KEY, settings);
  },
  toggleFullscreen() { toggleFullscreen(); },
  togglePerf() {
    settings.showPerf = !settings.showPerf;
    ui.syncPerfButton();
    const chk = document.getElementById('chkPerf'); if (chk) chk.checked = settings.showPerf;
    saveJSON(SETTINGS_KEY, settings);
  },
}, settings, () => {
  // settings changed from the panel
  audio.setMusicVol(settings.musicVol ?? 0.8);
  audio.setSfxVol(settings.sfxVol ?? 0.9);
  audio.setMuted(!!settings.muted);
  ui.setMuted(!!settings.muted);
  ui.syncPerfButton();
  gameRef.shakeEnabled = settings.shake !== false;
  applyQuality();
  saveJSON(SETTINGS_KEY, settings);
});

function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) {
      const p = document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
      if (p && p.catch) p.catch(() => document.documentElement.requestFullscreen?.().catch(() => {}));
    } else document.exitFullscreen?.();
  } catch (e) { /* noop */ }
}

const game = new Game({ renderer, atlas, input, audio });
gameRef = game;
game.shakeEnabled = settings.shake !== false;
applyQuality();

game.hooks = {
  onBanner: (t, s) => ui.showBanner(t, s),
  onHint: t => ui.showHint(t),
  onToast: t => ui.showToast(t),
  onHurt: () => ui.onHurtFX(),
  onNova: () => ui.onNovaFX(),
  onWaveClear: (wave, choices, isBoss) => ui.showUpgrades(wave, choices, isBoss),
  onGameOver: stats => {
    const isNew = !best || stats.score > best.score;
    if (isNew) { best = { score: stats.score, wave: stats.wave }; saveJSON(BEST_KEY, best); }
    ui.showGameOver(stats, best, isNew);
  },
  onState: state => {
    ui.setGameState(state);
    if (state === 'playing') requestWakeLock();
  },
};

if (!glOK) {
  document.getElementById('webglError').classList.remove('hidden');
  document.getElementById('screenTitle').classList.add('hidden');
}
ui.setMuted(!!settings.muted);
if (best) ui.setBest(best);
ui.setGameState('menu');

// audio unlock on any first interaction (required by browser autoplay rules)
window.addEventListener('pointerdown', () => audio.unlock(), { passive: true });
window.addEventListener('keydown', () => audio.unlock());

// ---------------- device badge ----------------
function updateDeviceBadge(reason = '') {
  const badge = document.getElementById('deviceBadge');
  if (!badge) return;
  const cssW = window.screen.width, cssH = window.screen.height;
  const back = renderer.backW ? `${renderer.backW}×${renderer.backH}` : '—';
  const hzTxt = hzMeasured ? `~${detectedHz} Hz` : 'refresh…';
  const profile = isUltraClass ? 'ULTRA profile (Tab S10/S12 Ultra class)' : (Math.max(physW, physH) >= 1800 ? 'large-tablet profile' : 'standard profile');
  badge.textContent = `${cssW}×${cssH} CSS · render ${back} · ${hzTxt} · ${profile}${reason}`;
}
updateDeviceBadge();

// ---------------- keyboard shortcuts (meta) ----------------
window.addEventListener('keydown', e => {
  if (e.code === 'KeyM') { ui.a.toggleMute(); return; }
  if (e.code === 'KeyF') { toggleFullscreen(); return; }
  if (e.code === 'Escape' || e.code === 'KeyP') {
    const settingsVisible = !document.getElementById('screenSettings').classList.contains('hidden');
    const howVisible = !document.getElementById('screenHow').classList.contains('hidden');
    if (game.state === 'playing' && !game.paused) { game.setPaused(true); return; }
    if (game.paused && !settingsVisible) { game.setPaused(false); return; }
    if (settingsVisible) { ui.showSettingsBack(); return; }
    if (howVisible) { ui.showScreen('title'); return; }
  }
  if (game.state === 'upgrade' && ['Digit1', 'Digit2', 'Digit3'].includes(e.code)) {
    const idx = +e.code.slice(-1) - 1;
    const choice = ui.currentChoices?.[idx];
    if (choice) game.chooseUpgrade(choice.id);
  }
  if (e.code === 'Enter' && game.state === 'menu') ui.a.startGame();
  if (e.code === 'Enter' && game.state === 'over') ui.a.startGame();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (game.state === 'playing' && !game.paused) game.setPaused(true);
    wakeLock = null;
    try { audio.ctx?.suspend(); } catch (e) { /* noop */ }
  } else {
    try { if (audio.ready) audio.ctx?.resume(); } catch (e) { /* noop */ }
    if (game.state === 'playing') requestWakeLock();
  }
});
document.addEventListener('fullscreenchange', () => { renderer.backW = 0; updateDeviceBadge(); });

// ---------------- main loop ----------------
let lastNow = performance.now();
let fpsEMA = 60, msEMA = 16.7;
let adaptTimer = 0, adaptCooldown = 0, goodWindows = 0, perfUiTimer = 0;
const hzSamples = [];
let badgeTimer = 0;

function adaptiveStep() {
  if (!settings.adaptive || settings.quality !== 'auto' && settings.quality !== 'ultra' && settings.quality !== 'high') {
    // adaptive resolution is allowed on auto/ultra/high; balanced stays pinned
    if (settings.quality === 'balanced') return;
  }
  if (!settings.adaptive) return;
  const target = effectiveTargetFps();
  adaptCooldown -= 0.6;
  if (adaptCooldown > 0) return;
  if (fpsEMA < target * 0.88 && adaptScale > 0.5) {
    const idx = SCALE_STEPS.reduce((bi, v, i) => Math.abs(v - adaptScale) < Math.abs(SCALE_STEPS[bi] - adaptScale) ? i : bi, 0);
    adaptScale = SCALE_STEPS[Math.max(0, idx - 1)];
    adaptScale = Math.min(adaptScale, scaleCeiling);
    renderer.setRenderScale(adaptScale);
    if (gameRef) gameRef.particleFactor = presetFor().particles * (0.55 + 0.45 * (adaptScale / Math.max(0.01, scaleCeiling)));
    adaptCooldown = 1.4; goodWindows = 0;
  } else if (fpsEMA > target * 0.97 && adaptScale < scaleCeiling) {
    if (++goodWindows >= 2) {
      const idx = SCALE_STEPS.reduce((bi, v, i) => Math.abs(v - adaptScale) < Math.abs(SCALE_STEPS[bi] - adaptScale) ? i : bi, 0);
      adaptScale = Math.min(scaleCeiling, SCALE_STEPS[Math.min(SCALE_STEPS.length - 1, idx + 1)]);
      renderer.setRenderScale(adaptScale);
      adaptCooldown = 1.4; goodWindows = 0;
    }
  } else goodWindows = 0;
}

function frame(now) {
  requestAnimationFrame(frame);
  let raw = (now - lastNow) / 1000;
  lastNow = now;
  if (!(raw > 0)) raw = 0.016;
  const rawClamped = Math.min(raw, 0.25);

  // display refresh measurement (first ~40 frames)
  if (!hzMeasured && now - bootTime < 2500) {
    hzSamples.push(raw * 1000);
    if (hzSamples.length >= 40) {
      const sorted = [...hzSamples].sort((a, b) => a - b);
      const median = sorted[sorted.length >> 1];
      if (median > 2) {
        const measured = 1000 / median;
        const snaps = [30, 48, 60, 90, 120, 144, 165, 240];
        detectedHz = snaps.reduce((bestHz, v) => Math.abs(v - measured) < Math.abs(bestHz - measured) ? v : bestHz, measured);
        hzMeasured = true;
        updateDeviceBadge();
      }
    }
  }
  fpsEMA = lerp(fpsEMA, 1 / Math.max(raw, 0.0001), 0.045);
  msEMA = lerp(msEMA, raw * 1000, 0.045);

  input.pollGamepad();
  renderer.resize();
  game.update(rawClamped);
  if (glOK) game.render();

  const hud = game.getHUD();
  if (hud.state !== 'menu') ui.updateHUD(hud, now);

  adaptTimer += rawClamped; badgeTimer += rawClamped; perfUiTimer += rawClamped;
  if (adaptTimer >= 0.6) { adaptTimer = 0; if (game.state === 'playing') adaptiveStep(); }
  if (settings.showPerf && perfUiTimer >= 0.25 && hud.state !== 'menu') {
    perfUiTimer = 0;
    ui.updatePerf({
      fps: fpsEMA, ms: msEMA, scale: renderer.renderScale,
      res: `${renderer.backW}×${renderer.backH}`,
      sprites: renderer.stats.sprites,
      gpu: renderer.gpuName || (renderer.is2d ? 'Canvas2D fallback' : 'WebGL'),
    });
  }
  if (badgeTimer > 3) { badgeTimer = 0; updateDeviceBadge(); }
}
const bootTime = performance.now();
requestAnimationFrame(frame);

// expose for debugging in the tablet browser console
window.LAUA = { game, renderer, settings, audio };
