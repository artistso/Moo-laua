// LAUA — DOM UI layer: screens, HUD caching (no layout thrash), banners,
// upgrade cards, settings. Heavy per-frame DOM writes are avoided by caching.
import { clamp, formatScore, formatTime } from './utils.js';

const $ = id => document.getElementById(id);

export class UI {
  constructor(actions, settings, onSettings) {
    this.a = actions; this.settings = settings; this.onSettings = onSettings;
    this.cache = {};
    this.settingsReturn = 'title';
    this.shakeOn = settings.shake !== false;
    this.bind();
    this.applySettingsToControls();
    this.minimapCtx = $('minimapCanvas')?.getContext('2d') || null;
    this.minimapEl = $('minimapCanvas');
    this.lastMinimap = 0;
    this.bannerTimer = null; this.toastTimer = null;
  }
  el(id) { return $(id); }

  bind() {
    const A = this.a;
    $('btnPlay').addEventListener('click', () => A.startGame());
    $('btnAgain').addEventListener('click', () => A.startGame());
    $('btnHow').addEventListener('click', () => { A.uiClick?.(); this.showScreen('how'); });
    $('btnHowBack').addEventListener('click', () => { A.uiClick?.(); this.showScreen('title'); });
    $('btnSettings').addEventListener('click', () => { A.uiClick?.(); this.showSettings('title'); });
    $('btnSettingsP').addEventListener('click', () => { A.uiClick?.(); this.showSettings('pause'); });
    $('btnSettingsBack').addEventListener('click', () => { A.uiClick?.(); this.showSettingsBack(); });
    $('btnPause').addEventListener('click', () => A.togglePause());
    $('btnResume').addEventListener('click', () => A.resume());
    $('btnRestartP').addEventListener('click', () => A.startGame());
    $('btnQuitTitle').addEventListener('click', () => A.quitToMenu());
    $('btnTitle2').addEventListener('click', () => A.quitToMenu());
    $('btnMute').addEventListener('click', () => A.toggleMute());
    $('btnFull').addEventListener('click', () => A.toggleFullscreen());
    $('btnPerf').addEventListener('click', () => A.togglePerf());
    $('btnHealCoco').addEventListener('click', () => A.buyHeal());
    // action buttons: pointerdown for zero-latency on touch/pen/mouse
    const bindHold = (id, fn) => {
      const b = $(id);
      b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); fn(); });
      b.addEventListener('click', e => e.preventDefault());
      b.addEventListener('contextmenu', e => e.preventDefault());
    };
    bindHold('btnDash', () => A.dash());
    bindHold('btnSpecial', () => A.special());

    // settings controls
    const S = this.settings;
    $('selQuality').addEventListener('change', e => { S.quality = e.target.value; this.onSettings(); });
    $('selTargetFps').addEventListener('change', e => { S.targetFps = +e.target.value; this.onSettings(); });
    $('chkAdaptive').addEventListener('change', e => { S.adaptive = e.target.checked; this.onSettings(); });
    $('chkShake').addEventListener('change', e => { S.shake = e.target.checked; this.shakeOn = S.shake; this.onSettings(); });
    $('chkPerf').addEventListener('change', e => { S.showPerf = e.target.checked; this.onSettings(); });
    $('volMusic').addEventListener('input', e => { S.musicVol = +e.target.value / 100; this.onSettings(); });
    $('volSfx').addEventListener('input', e => { S.sfxVol = +e.target.value / 100; this.onSettings(); });
  }
  applySettingsToControls() {
    const S = this.settings;
    $('selQuality').value = S.quality || 'auto';
    $('selTargetFps').value = String(S.targetFps || 120);
    $('chkAdaptive').checked = S.adaptive !== false;
    $('chkShake').checked = S.shake !== false;
    $('chkPerf').checked = !!S.showPerf;
    $('volMusic').value = Math.round((S.musicVol ?? 0.8) * 100);
    $('volSfx').value = Math.round((S.sfxVol ?? 0.9) * 100);
    this.shakeOn = S.shake !== false;
    this.syncPerfButton();
  }
  syncPerfButton() { $('btnPerf')?.classList.toggle('on', !!this.settings.showPerf); $('perfPanel')?.classList.toggle('hidden', !this.settings.showPerf); }
  setMuted(m) { const b = $('btnMute'); if (b) { b.textContent = m ? '✕' : '♪'; b.classList.toggle('on', !m); } }

  showScreen(name) {
    for (const [id, scr] of [['screenTitle', 'title'], ['screenHow', 'how'], ['screenSettings', 'settings'], ['screenPause', 'pause'], ['screenUpgrade', 'upgrade'], ['screenOver', 'over']]) {
      $(id).classList.toggle('hidden', scr !== name);
    }
    if (name === 'pause') this.showScreenBaseOnly('pause');
  }
  showScreenBaseOnly(name) { /* pause stacks over a frozen game; nothing else needed */ }
  showSettings(from) { this.settingsReturn = from; this.showScreen('settings'); }
  showSettingsBack() {
    if (this.settingsReturn === 'pause') this.showScreen('pause');
    else this.showScreen('title');
  }

  setGameState(state) {
    const inGame = state === 'playing' || state === 'paused' || state === 'upgrade';
    this.el('hud').classList.toggle('hidden', !inGame);
    this.el('actionBtns').classList.toggle('playing', state === 'playing');
    this.el('actionBtns').classList.toggle('playing-mouse', state === 'playing');
    if (state === 'menu') this.showScreen('title');
    if (state === 'playing') this.showScreen(null);
    if (state === 'paused') this.showScreen('pause');
    if (state === 'over') { /* game-over screen shown via showGameOver */ }
    if (state === 'upgrade') { /* cards shown via showUpgrades */ }
    if (state !== 'playing') this.el('app').classList.remove('lowhp');
  }

  showBanner(title, sub) {
    const b = this.el('waveBanner');
    this.el('bannerTitle').textContent = title;
    this.el('bannerSub').textContent = sub || '';
    b.classList.remove('hidden', 'show'); void b.offsetWidth; b.classList.add('show');
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => b.classList.remove('show'), 2450);
  }
  showToast(msg) {
    const t = this.el('toast');
    t.textContent = msg;
    t.classList.add('show'); t.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }
  showHint(text) {
    const h = this.el('hintBar');
    if (!text) { h.classList.add('hidden'); return; }
    h.textContent = text; h.classList.remove('hidden');
    clearTimeout(this._hintTimer);
    this._hintTimer = setTimeout(() => h.classList.add('hidden'), 7000);
  }
  onHurtFX() {
    if (!this.shakeOn) return;
    const el = this.el('hurtFlash');
    if (el.animate) el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' });
  }
  onNovaFX() {
    if (!this.shakeOn) return;
    const el = this.el('novaFlash');
    if (el.animate) el.animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: 560, easing: 'ease-out' });
  }

  showUpgrades(wave, choices, isBoss) {
    this.showScreen('upgrade');
    this.el('waveClearTitle').textContent = isBoss ? 'King Coconut bonked!' : `Wave ${wave} cleared!`;
    const wrap = this.el('upgradeCards');
    wrap.innerHTML = '';
    choices.forEach((u, i) => {
      const b = document.createElement('button');
      b.className = 'up-card';
      b.innerHTML = `<div class="up-icon">${u.icon}</div><div class="up-name">${u.name}</div><div class="up-desc">${u.desc}</div><div class="up-key">PRESS ${i + 1}</div>`;
      b.addEventListener('click', () => this.a.chooseUpgrade(u.id));
      wrap.appendChild(b);
    });
    this.currentChoices = choices;
  }
  showGameOver(stats, best, isNewBest) {
    this.showScreen('over');
    this.el('finalScore').textContent = formatScore(stats.score);
    this.el('finalWave').textContent = stats.wave;
    this.el('finalKills').textContent = stats.kills;
    this.el('finalTime').textContent = formatTime(stats.time);
    this.el('newBestBadge').classList.toggle('hidden', !isNewBest);
    if (best) {
      this.el('bestTitle').textContent = `Best luau yet: ${formatScore(best.score)} pts · Wave ${best.wave}`;
      this.el('bestTitle').classList.remove('hidden');
    }
  }
  setBest(best) {
    if (!best) return;
    const el = this.el('bestTitle');
    el.textContent = `Best luau yet: ${formatScore(best.score)} pts · Wave ${best.wave}`;
    el.classList.remove('hidden');
  }
  setDeviceBadge(text) { const b = this.el('deviceBadge'); if (b) b.textContent = text; }

  setText(id, val) { if (this.cache[id] !== val) { this.cache[id] = val; $(id).textContent = val; } }

  updateHUD(h, now) {
    // hp
    this.el('hpBarFill').style.transform = `scaleX(${h.hpFrac})`;
    this.el('hpBarFill').classList.toggle('low', h.hpFrac <= 0.3);
    this.setText('hpText', h.hp + '/' + h.maxHp);
    // special
    this.el('specialFill').style.transform = `scaleX(${clamp(h.special / 100, 0, 1)})`;
    const pct = Math.floor(h.special) + '%';
    this.setText('specialPct', pct);
    const ready = h.special >= 100;
    this.el('specialPill').classList.toggle('ready', ready);
    const spBtn = this.el('btnSpecial');
    spBtn.classList.toggle('ready', ready);
    spBtn.disabled = !ready;
    this.el('btnDash').disabled = h.dashFrac < 1;
    // wave/score/coco
    this.setText('waveText', 'WAVE ' + h.wave);
    this.setText('scoreText', formatScore(h.score));
    this.setText('cocoText', '' + h.coconuts);
    // combo
    const showCombo = h.combo >= 2;
    this.el('comboWrap').classList.toggle('hidden', !showCombo);
    if (showCombo) {
      this.setText('comboText', '×' + (Number.isInteger(h.mult) ? h.mult : h.mult.toFixed(1)) + ' · ' + h.combo);
      this.el('comboFill').style.transform = `scaleX(${clamp(h.comboT / 3, 0, 1)})`;
    }
    // boss
    const bossOn = h.bossFrac >= 0;
    this.el('bossBarWrap').classList.toggle('hidden', !bossOn);
    if (bossOn) this.el('bossBarFill').style.transform = `scaleX(${h.bossFrac})`;
    // low hp pulse
    this.el('app').classList.toggle('lowhp', h.hpFrac <= 0.3 && h.hpFrac > 0 && h.state === 'playing');
    // upgrade screen heal button
    if (h.state === 'upgrade') {
      this.setText('healCostTxt', '' + h.healCost);
      this.setText('healCocoHave', '' + h.coconuts);
      this.el('btnHealCoco').disabled = h.coconuts < h.healCost || h.hp >= h.maxHp;
    }
    // minimap ~11Hz
    if (this.minimapCtx && now - this.lastMinimap > 90 && h.state !== 'menu') {
      this.lastMinimap = now;
      this.a.drawMinimap?.(this.minimapCtx, this.minimapEl.width, this.minimapEl.height);
    }
  }
  updatePerf(p) {
    this.setText('perfFps', '' + Math.round(p.fps));
    this.setText('perfMs', p.ms.toFixed(1) + ' ms');
    this.setText('perfScale', Math.round(p.scale * 100) + '%');
    this.setText('perfRes', p.res);
    this.setText('perfSprites', '' + p.sprites);
    this.setText('perfGpu', p.gpu);
  }
}
