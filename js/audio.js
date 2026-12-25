// LAUA — procedural WebAudio: ukulele-ish plucked music + synthesized SFX.
// No audio assets required; everything is generated live (great for the quad speakers).
import { clamp } from './utils.js';

const CHORDS = [ // [rootMidi, [offsets...]]  C – G – Am – F  (summer in the key of C)
  [48, [0, 4, 7, 12, 16]],
  [43, [0, 4, 7, 11, 14]],
  [45, [0, 3, 7, 12, 15]],
  [41, [0, 4, 7, 12, 16]],
];
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16];
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

export class AudioEngine {
  constructor() {
    this.ctx = null; this.ready = false;
    this.musicOn = false; this.musicTimer = null;
    this.nextNoteTime = 0; this.step = 0; this.melodyIdx = 4;
    this.level = 0;            // 0 menu (calm) … 1 boss (busy), set by game
    this.lastPlay = {};
  }
  unlock() {
    if (this.ready) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -18; this.comp.ratio.value = 6;
    this.comp.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 1; this.master.connect(this.comp);
    this.musicGain = ctx.createGain(); this.musicGain.gain.value = this.musicVol * 0.5; this.musicGain.connect(this.master);
    this.sfxGain = ctx.createGain(); this.sfxGain.gain.value = this.sfxVol; this.sfxGain.connect(this.master);
    // shared noise buffer
    const len = ctx.sampleRate * 1.2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    this.ready = true;
    this.startMusic();
  }
  setMusicVol(v) { this.musicVol = v; if (this.musicGain) this.musicGain.gain.setTargetAtTime(v * 0.5, this.ctx.currentTime, 0.05); }
  setSfxVol(v) { this.sfxVol = v; if (this.sfxGain) this.sfxGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.03); }

  // ---------- music sequencer (lookahead scheduler) ----------
  startMusic() {
    if (!this.ready || this.musicOn) return;
    this.musicOn = true; this.step = 0; this.nextNoteTime = this.ctx.currentTime + 0.08;
    this.musicTimer = setInterval(() => this.schedule(), 40);
  }
  schedule() {
    if (!this.ready) return;
    // after tab-hide throttling, don't burst-schedule a backlog of stale notes
    if (this.nextNoteTime < this.ctx.currentTime - 0.25) this.nextNoteTime = this.ctx.currentTime + 0.06;
    const stepDur = 60 / (104 + this.level * 24) / 2; // 8th notes, brisk ~104–128bpm
    while (this.nextNoteTime < this.ctx.currentTime + 0.16) {
      this.playStep(this.step, this.nextNoteTime);
      this.nextNoteTime += stepDur; this.step++;
    }
  }
  playStep(step, t) {
    const bar = (step >> 3) % 4, inBar = step & 7;
    const [root, chord] = CHORDS[bar];
    // ukulele strum pattern (chord tones, soft)
    const strum = [0, 2, 1, 3, 0, 2, 4, 2];
    if (inBar % 2 === 0 || this.level > 0.4) this.pluck(mtof(root + 12 + chord[strum[inBar] % chord.length]), t, 0.10 + (inBar === 0 ? 0.05 : 0));
    // bass on 1 & 3
    if (inBar === 0 || inBar === 4) this.bass(mtof(root), t);
    // shaker offbeats when things heat up
    if (inBar === 2 || inBar === 6) this.shaker(t, 0.05 + this.level * 0.06);
    if (inBar === 4 && this.level > 0.3) this.kick(t, 0.16);
    // sparse melody notes (random walk on pentatonic) when playing
    if (this.level > 0.15 && (inBar === 3 || inBar === 6) && Math.random() < 0.55) {
      this.melodyIdx = clamp(this.melodyIdx + (Math.random() < 0.5 ? -1 : 1) * (Math.random() < 0.2 ? 2 : 1), 0, PENTA.length - 1);
      this.pluck(mtof(72 + PENTA[this.melodyIdx]), t, 0.07, true);
    }
  }
  pluck(freq, t, vol, bright = false) {
    const ctx = this.ctx;
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o1.type = 'triangle'; o1.frequency.value = freq;
    o2.type = 'sine'; o2.frequency.value = freq * 2.003;
    f.type = 'lowpass'; f.frequency.value = bright ? 5200 : 3200;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (bright ? 0.5 : 0.34));
    const g2 = ctx.createGain(); g2.gain.value = 0.35;
    o1.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(this.musicGain);
    o1.start(t); o2.start(t); o1.stop(t + 0.6); o2.stop(t + 0.6);
  }
  bass(freq, t) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.20, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    o.connect(g); g.connect(this.musicGain); o.start(t); o.stop(t + 0.3);
  }
  shaker(t, vol) {
    const ctx = this.ctx, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = this.noiseBuf; s.playbackRate.value = 1.7;
    f.type = 'highpass'; f.frequency.value = 6000;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    s.connect(f); f.connect(g); g.connect(this.musicGain); s.start(t, Math.random()); s.stop(t + 0.1);
  }
  kick(t, vol) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.11);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    o.connect(g); g.connect(this.sfxGain); o.start(t); o.stop(t + 0.16);
  }

  // ---------- SFX ----------
  gate(name, ms) {
    if (!this.ready || this.muted) return false;
    const now = performance.now();
    if (this.lastPlay[name] && now - this.lastPlay[name] < ms) return false;
    this.lastPlay[name] = now; return true;
  }
  tone(type, f0, f1, dur, vol, t = 0) {
    if (!this.ready) return;
    const ctx = this.ctx, st = ctx.currentTime + t;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, st);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), st + dur);
    g.gain.setValueAtTime(vol, st); g.gain.exponentialRampToValueAtTime(0.001, st + dur);
    o.connect(g); g.connect(this.sfxGain); o.start(st); o.stop(st + dur + 0.02);
  }
  noiseBurst(dur, vol, cutoff, type = 'lowpass') {
    if (!this.ready) return;
    const ctx = this.ctx, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = this.noiseBuf; f.type = type; f.frequency.value = cutoff;
    g.gain.setValueAtTime(vol, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    s.connect(f); f.connect(g); g.connect(this.sfxGain); s.start(ctx.currentTime, Math.random() * 0.5); s.stop(ctx.currentTime + dur + 0.02);
  }
  shoot() { if (this.gate('shoot', 45)) this.tone('square', 720 + Math.random() * 120, 240, 0.09, 0.045); }
  hit() { if (this.gate('hit', 40)) this.tone('triangle', 320, 130, 0.07, 0.09); }
  pop() { if (this.gate('pop', 50)) { this.tone('sine', 500, 90, 0.14, 0.22); this.noiseBurst(0.12, 0.10, 1800); } }
  boom(big = false) { if (this.gate('boom', 80)) { this.tone('sine', big ? 120 : 160, 34, big ? 0.7 : 0.35, big ? 0.5 : 0.28); this.noiseBurst(big ? 0.7 : 0.35, big ? 0.4 : 0.2, big ? 700 : 1200); } }
  pickup(step = 0) {
    if (!this.gate('pickup', 35)) return;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const f = mtof(76 + scale[clamp(step, 0, scale.length - 1)]);
    this.tone('sine', f, f, 0.16, 0.12); this.tone('sine', f * 2, f * 2, 0.1, 0.04);
  }
  heart() { if (this.gate('heart', 150)) { this.tone('sine', 523, 523, 0.14, 0.14); this.tone('sine', 784, 784, 0.22, 0.14, 0.09); } }
  hurt() { if (this.gate('hurt', 140)) { this.tone('sawtooth', 220, 70, 0.2, 0.16); this.noiseBurst(0.15, 0.12, 900); } }
  dash() { if (this.gate('dash', 120)) this.noiseBurst(0.18, 0.12, 2600, 'bandpass'); }
  nova() { this.tone('sine', 90, 40, 0.8, 0.55); this.noiseBurst(0.8, 0.4, 3200, 'highpass'); this.tone('triangle', 880, 1760, 0.5, 0.10, 0.05); }
  ui() { if (this.gate('ui', 40)) this.tone('sine', 660, 880, 0.07, 0.08); }
  waveClear() { [523, 659, 784, 1046].forEach((f, i) => this.tone('triangle', f, f, 0.24, 0.12, i * 0.09)); }
  warn() { if (this.gate('warn', 400)) { this.tone('sawtooth', 98, 98, 0.32, 0.20); this.tone('sawtooth', 147, 98, 0.32, 0.14, 0.02); } }
  gameOver() { [392, 330, 262, 196].forEach((f, i) => this.tone('triangle', f, f * 0.98, 0.4, 0.14, i * 0.22)); }
  upgrade() { [659, 880, 1318].forEach((f, i) => this.tone('sine', f, f, 0.2, 0.11, i * 0.07)); }
}
AudioEngine.prototype.muted = false;
AudioEngine.prototype.musicVol = 0.8;
AudioEngine.prototype.sfxVol = 0.9;
