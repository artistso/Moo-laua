// LAUA — Legends of the Azure Luau. Core game: twin-stick arena defense.
// You are Moo, host of the island luau. Storm spirits and coconut crabs have
// come to crash the feast. Hold the beach through escalating waves, eat the
// upgrades, and bonk King Coconut every fifth wave.
import { clamp, lerp, damp, rand, pick, TAU, Pool, angleLerp } from './utils.js';

export const WORLD = { w: 2400, h: 1500 };
const BOUNDS = { x0: 205, y0: 190, x1: 2195, y1: 1310 };
const GROUND = { x: 1200, y: 750, w: 2480, h: 1550 };
const FULLUV = { u0: 0, u1: 1, vTop: 1, vBot: 0 };

const PALETTES = [ // morning, noon, golden, dusk, night — [deep, shallow, glint, light]
  [[0.02, 0.42, 0.62], [0.16, 0.76, 0.82], [1.0, 0.82, 0.52], [1.02, 0.99, 0.93]],
  [[0.01, 0.46, 0.72], [0.12, 0.83, 0.88], [1.0, 0.96, 0.82], [1.06, 1.04, 0.99]],
  [[0.03, 0.31, 0.54], [0.34, 0.64, 0.70], [1.0, 0.60, 0.28], [1.09, 0.88, 0.70]],
  [[0.02, 0.15, 0.37], [0.16, 0.33, 0.55], [0.95, 0.50, 0.44], [0.80, 0.67, 0.79]],
  [[0.005, 0.07, 0.22], [0.05, 0.17, 0.35], [0.72, 0.82, 1.0], [0.58, 0.65, 0.92]],
];

const ENEMY = {
  crab:   { hp: 30,  speed: 128, r: 36, dmg: 10, score: 50,   w: 104, h: 94,  special: 4 },
  spirit: { hp: 24,  speed: 102, r: 32, dmg: 12, score: 80,   w: 88,  h: 110, special: 6 },
  roller: { hp: 42,  speed: 178, r: 34, dmg: 14, score: 70,   w: 92,  h: 102, special: 5 },
  boss:   { hp: 1150, speed: 76,  r: 92, dmg: 24, score: 2500, w: 320, h: 288, special: 100 },
};
const WAVE_NAMES = ['Crabby Arrival', 'Spirit Tide', 'Rolling Feast', 'Storm Surge', 'King Coconut'];

export const UPGRADES = [
  { id: 'rapid',  icon: '≫',  name: 'Rapid Poi',         desc: '+25% fire rate.row.', apply: p => { p.fireRate *= 1.25; } },
  { id: 'power',  icon: '✦',  name: 'Heavy Coconuts',    desc: '+30% damage, bigger poi.', apply: p => { p.damage *= 1.30; p.bulletSize *= 1.12; } },
  { id: 'speed',  icon: '➤',  name: 'Swift Hooves',      desc: '+12% movement speed.', apply: p => { p.speed *= 1.12; } },
  { id: 'twin',   icon: '✌',  name: 'Twin Poi',          desc: '+1 projectile per volley.', max: 3, apply: p => { p.projectiles += 1; } },
  { id: 'pierce', icon: '↯',  name: 'Piercing Pineapple', desc: 'Poi pierce through +1 enemy.', max: 4, apply: p => { p.pierce += 1; } },
  { id: 'heart',  icon: '♥',  name: 'Big Luau Heart',    desc: '+25 max HP and heal 40.', apply: p => { p.maxHp += 25; p.hp = Math.min(p.maxHp, p.hp + 40); } },
  { id: 'magnet', icon: '◎',  name: 'Lei Magnet',        desc: '+65% pickup attraction.', apply: p => { p.magnetR *= 1.65; } },
  { id: 'dash',   icon: '»',  name: 'Tidal Dash',        desc: 'Dash recharges 35% faster.', apply: p => { p.dashCdMax *= 0.65; } },
  { id: 'regen',  icon: '❀',  name: 'Poi Regeneration',  desc: 'Regenerate 1 HP every 2s.', apply: p => { p.regen += 0.5; } },
  { id: 'nova',   icon: '☀',  name: 'Sun-Fired Soul',    desc: 'Special charges 30% faster, hits harder.', apply: p => { p.specialGain *= 1.3; p.specialDmg *= 1.25; } },
];
// fix accidental suffix in first desc (kept data clean for UI)
UPGRADES[0].desc = '+25% fire rate. Poi, poi, poi.';

const WHITE = [1, 1, 1, 1];
const GOLD = [1.0, 0.82, 0.25, 1];
const GREEN = [0.55, 1.0, 0.6, 1];

function makePlayer() {
  return {
    x: WORLD.w / 2, y: WORLD.h / 2, vx: 0, vy: 0, r: 34,
    hp: 100, maxHp: 100, speed: 325, regen: 0, regenAcc: 0,
    fireRate: 6.5, fireCd: 0, damage: 13, bulletSize: 17, bulletSpeed: 980, projectiles: 1, pierce: 0,
    magnetR: 170, dashCdMax: 2.1, dashCd: 0, dashTime: 0, dashDx: 1, dashDy: 0,
    aimAngle: -Math.PI / 2, walkPhase: 0, moving: false,
    iframes: 0, special: 0, specialGain: 1, specialDmg: 1, charge: 0,
    dead: false, flip: false, recoil: 0,
  };
}

export class Game {
  constructor({ renderer, atlas, input, audio }) {
    this.r = renderer; this.atlas = atlas; this.input = input; this.audio = audio;
    this.state = 'menu'; this.paused = false;
    this.time = 0; this.timeScale = 1; this.slowmo = 0;
    this.player = makePlayer();
    this.cam = { x: WORLD.w / 2, y: WORLD.h / 2 };
    this.viewW = 1600; this.viewH = 1000;
    this.trauma = 0; this.deathT = 0;
    this.wave = 0; this.score = 0; this.kills = 0; this.runTime = 0;
    this.coconuts = 0; this.combo = 0; this.comboT = 0;
    this.pickupChain = 0; this.pickupChainT = 0;
    this.spawnQueue = []; this.pending = []; this.spawnT = 0; this.bossTrickleT = 0; this.bossRef = null;
    this.upgradeCounts = {}; this.ambientT = 0; this.hintStage = 0;
    this.paletteCur = PALETTES[0].map(a => [...a]);
    this.healCost = 12;
    this.hooks = {};
    // entity pools
    this.enemies = new Pool(() => this.newEnemy(), 48);
    this.bullets = new Pool(() => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, dmg: 0, size: 14, pierce: 0, hits: [], r: 15 }), 128);
    this.ebullets = new Pool(() => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, dmg: 0 }), 96);
    this.pickups = new Pool(() => ({ kind: 'coconut', x: 0, y: 0, vx: 0, vy: 0, t: 0, seed: 0 }), 64);
    this.particles = new Pool(() => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 10, grow: 0, drag: 1, grav: 0, sprite: 'softdot', tint: WHITE, add: false, seed: 0 }), 1400);
    this.floaters = new Pool(() => ({ x: 0, y: 0, life: 0, maxLife: 1, text: '', size: 34, tint: WHITE, vy: -90 }), 48);
    this.rings = new Pool(() => ({ x: 0, y: 0, r: 10, maxR: 100, life: 0, maxLife: 0.5, tint: GOLD, width: 1 }), 16);
    this.ghosts = new Pool(() => ({ x: 0, y: 0, flip: false, life: 0 }), 24);
    this.nextEnemyId = 1;
    this.decors = []; this.colliders = [];
    this.tmpMove = { x: 0, y: 0 };
    this.drawPool = []; this.drawList = [];
    this.hudObj = {};
    this.particleFactor = 1;
    this.generateDecor();
    this.setupMenuScene();
  }
  get S() { return this.atlas.slots; }

  // ---------------------------------------------------------------- setup
  generateDecor() {
    this.decors = []; this.colliders = [];
    let seedA = 1234567;
    const rnd = () => { seedA = (seedA * 1103515245 + 12345) & 0x7fffffff; return seedA / 0x7fffffff; };
    const farFromCenter = (x, y, d) => Math.hypot(x - WORLD.w / 2, y - WORLD.h / 2) > d;
    const farFromOthers = (x, y, d) => this.decors.every(o => Math.hypot(o.x - x, o.y - y) > d);
    const place = (minD) => {
      for (let tries = 0; tries < 40; tries++) {
        const x = BOUNDS.x0 + 40 + rnd() * (BOUNDS.x1 - BOUNDS.x0 - 80);
        const y = BOUNDS.y0 + 30 + rnd() * (BOUNDS.y1 - BOUNDS.y0 - 60);
        if (farFromCenter(x, y, minD) && farFromOthers(x, y, 90)) return { x, y };
      }
      return { x: BOUNDS.x0 + 60, y: BOUNDS.y0 + 60 };
    };
    // palms around the rim
    for (let i = 0; i < 24; i++) {
      const edge = i % 4; let x, y;
      const t = rnd();
      if (edge === 0) { x = BOUNDS.x0 + 30 + t * (BOUNDS.x1 - BOUNDS.x0 - 60); y = BOUNDS.y0 + 20 + rnd() * 90; }
      else if (edge === 1) { x = BOUNDS.x0 + 30 + t * (BOUNDS.x1 - BOUNDS.x0 - 60); y = BOUNDS.y1 - 20 - rnd() * 90; }
      else if (edge === 2) { x = BOUNDS.x0 + 20 + rnd() * 80; y = BOUNDS.y0 + 40 + t * (BOUNDS.y1 - BOUNDS.y0 - 80); }
      else { x = BOUNDS.x1 - 20 - rnd() * 80; y = BOUNDS.y0 + 40 + t * (BOUNDS.y1 - BOUNDS.y0 - 80); }
      if (!farFromOthers(x, y, 130)) continue;
      const s = 0.85 + rnd() * 0.45;
      this.decors.push({ sprite: 'palm', x, y, w: 250 * s, h: 305 * s, seed: rnd() * TAU, collider: 24 });
      this.colliders.push({ x, y: y - 6, r: 24 });
    }
    // tiki torches in an ellipse around the dance floor
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU + 0.2;
      const x = WORLD.w / 2 + Math.cos(a) * 800, y = WORLD.h / 2 + Math.sin(a) * 480;
      this.decors.push({ sprite: 'torch', x, y, w: 62, h: 124, seed: rnd() * TAU, torch: true });
      this.colliders.push({ x, y: y - 4, r: 15 });
    }
    // rocks, tufts, flower pots, shells
    for (let i = 0; i < 7; i++) { const p = place(420); this.decors.push({ sprite: 'rock', x: p.x, y: p.y, w: 100 + rnd() * 50, h: 78 + rnd() * 34, seed: rnd() * TAU }); this.colliders.push({ x: p.x, y: p.y - 4, r: 30 }); }
    for (let i = 0; i < 26; i++) { const p = place(300); this.decors.push({ sprite: 'tuft', x: p.x, y: p.y, w: 76, h: 55, seed: rnd() * TAU }); }
    for (let i = 0; i < 9; i++) { const p = place(380); this.decors.push({ sprite: 'flowerpot', x: p.x, y: p.y, w: 56, h: 56, seed: rnd() * TAU }); }
    for (let i = 0; i < 12; i++) { const p = place(200); this.decors.push({ sprite: 'shell', x: p.x, y: p.y, w: 38, h: 30, seed: rnd() * TAU, flat: true }); }
  }

  setupMenuScene() {
    this.clearBattlefield();
    const p = this.player = makePlayer();
    p.x = WORLD.w / 2; p.y = WORLD.h / 2 + 40;
    // a few crabs wandering behind the title
    for (let i = 0; i < 4; i++) {
      const e = this.spawnEnemyNow('crab', WORLD.w / 2 + rand(-700, 700), WORLD.h / 2 + rand(-420, 420));
      e.wanderX = e.x + rand(-300, 300); e.wanderY = e.y + rand(-200, 200); e.wanderT = rand(2, 5);
    }
    this.wave = 0;
  }
  clearBattlefield() {
    this.enemies.clear(); this.bullets.clear(); this.ebullets.clear(); this.pickups.clear();
    this.particles.clear(); this.floaters.clear(); this.rings.clear(); this.ghosts.clear();
    this.pending.length = 0; this.spawnQueue.length = 0; this.bossRef = null;
  }

  // ---------------------------------------------------------------- flow
  startRun() {
    this.clearBattlefield();
    this.upgradeCounts = {};
    this.player = makePlayer();
    this.particleInit();
    this.score = 0; this.kills = 0; this.runTime = 0; this.coconuts = 0;
    this.combo = 0; this.comboT = 0; this.trauma = 0; this.deathT = 0; this.slowmo = 0; this.timeScale = 1;
    this.wave = 0; this.hintStage = 0;
    this.state = 'playing'; this.paused = false;
    this.cam.x = WORLD.w / 2; this.cam.y = WORLD.h / 2;
    this.nextWave();
    this.hooks.onState?.('playing');
  }
  particleInit() { /* pooled particles are stateless across runs */ }

  nextWave() {
    this.wave++;
    const w = this.wave;
    const isBoss = w % 5 === 0;
    const name = WAVE_NAMES[(w - 1) % 5];
    this.hooks.onBanner?.(`WAVE ${w}`, isBoss ? '⚠ KING COCONUT IS COMING ⚠' : name);
    this.hooks.onHint?.(w === 1 ? 'Left thumb / WASD to move · Right thumb / mouse to aim & fire · Draw close to throw charged poi!' : null);
    if (this.audio) this.audio.level = isBoss ? 1 : clamp(0.3 + w * 0.06, 0, 0.85);
    if (isBoss) {
      this.spawnQueue = ['boss'];
      this.bossTrickleT = 9;
      if (this.audio) this.audio.warn();
    } else {
      const q = [];
      const crabs = 5 + w * 2;
      const spirits = w >= 2 ? 1 + w : 0;
      const rollers = w >= 3 ? w - 1 : 0;
      for (let i = 0; i < crabs; i++) q.push('crab');
      for (let i = 0; i < spirits; i++) q.push('spirit');
      for (let i = 0; i < rollers; i++) q.push('roller');
      // shuffle
      for (let i = q.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [q[i], q[j]] = [q[j], q[i]]; }
      this.spawnQueue = q;
    }
    this.spawnT = 0.8;
  }

  waveCleared() {
    const isBoss = this.wave % 5 === 0;
    if (this.audio) { this.audio.waveClear(); this.audio.level = 0.25; }
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + 10);
    const choices = this.rollUpgrades();
    this.state = 'upgrade';
    this.hooks.onWaveClear?.(this.wave, choices, isBoss);
    this.hooks.onState?.('upgrade');
  }
  rollUpgrades() {
    const avail = UPGRADES.filter(u => !u.max || (this.upgradeCounts[u.id] || 0) < u.max);
    const out = [];
    while (out.length < 3 && avail.length) {
      const i = (Math.random() * avail.length) | 0;
      out.push(avail.splice(i, 1)[0]);
    }
    return out;
  }
  chooseUpgrade(id) {
    const u = UPGRADES.find(x => x.id === id);
    if (!u) return;
    this.upgradeCounts[id] = (this.upgradeCounts[id] || 0) + 1;
    u.apply(this.player);
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + 12);
    if (this.audio) this.audio.upgrade();
    this.state = 'playing';
    this.hooks.onState?.('playing');
    this.nextWave();
  }
  buyHeal() {
    const p = this.player;
    if (this.coconuts < this.healCost || p.hp >= p.maxHp || p.dead) return false;
    this.coconuts -= this.healCost;
    p.hp = Math.min(p.maxHp, p.hp + 35);
    this.spawnFloater(p.x, p.y - 90, '+35', GREEN, 40);
    this.burst(p.x, p.y - 30, { n: 14, colors: [GREEN], speed: 160, life: 0.7, size: 26, add: true });
    if (this.audio) this.audio.heart();
    return true;
  }
  setPaused(p) {
    if (this.state !== 'playing') return;
    this.paused = p;
    this.hooks.onState?.(p ? 'paused' : 'playing');
  }
  quitToMenu() {
    this.state = 'menu'; this.paused = false; this.timeScale = 1; this.slowmo = 0;
    if (this.audio) this.audio.level = 0;
    this.setupMenuScene();
    this.hooks.onState?.('menu');
  }

  // ---------------------------------------------------------------- spawning
  newEnemy() {
    return { id: 0, type: 'crab', x: 0, y: 0, vx: 0, vy: 0, hp: 1, maxHp: 1, r: 30, speed: 100, dmg: 10, flash: 0, seed: 0, touchCd: 0, fireCd: 2, state: 'chase', stateT: 0, lungeDx: 0, lungeDy: 0, wanderX: 0, wanderY: 0, wanderT: 0, summoned: false, scale: 1, flip: false, phase: 0, dead: false };
  }
  queueSpawn(type, x, y, delay = 0.75) {
    this.pending.push({ type, x, y, t: delay, maxT: delay });
  }
  spawnEnemyNow(type, x, y) {
    const cfg = ENEMY[type];
    const e = this.enemies.obtain();
    const hpMul = type === 'boss' ? 1 + (this.wave / 5 - 1) * 0.55 : 1 + (this.wave - 1) * 0.24;
    e.id = this.nextEnemyId++; e.type = type; e.x = x; e.y = y; e.vx = 0; e.vy = 0;
    e.maxHp = e.hp = Math.round(cfg.hp * hpMul);
    e.r = cfg.r; e.speed = cfg.speed * rand(0.9, 1.12); e.dmg = cfg.dmg + Math.floor(this.wave / 4);
    e.flash = 0; e.seed = rand(TAU); e.touchCd = 0; e.phase = rand(TAU);
    e.state = 'chase'; e.stateT = 0; e.fireCd = rand(1.6, 3.2); e.summoned = false; e.dead = false;
    e.wanderX = x; e.wanderY = y; e.wanderT = 0;
    if (type === 'boss') { this.bossRef = e; this.hooks.onBoss?.(1); }
    return e;
  }
  perimeterPoint() {
    const edge = (Math.random() * 4) | 0, t = Math.random();
    if (edge === 0) return { x: lerp(BOUNDS.x0 + 60, BOUNDS.x1 - 60, t), y: BOUNDS.y0 + 45 };
    if (edge === 1) return { x: lerp(BOUNDS.x0 + 60, BOUNDS.x1 - 60, t), y: BOUNDS.y1 - 45 };
    if (edge === 2) return { x: BOUNDS.x0 + 45, y: lerp(BOUNDS.y0 + 60, BOUNDS.y1 - 60, t) };
    return { x: BOUNDS.x1 - 45, y: lerp(BOUNDS.y0 + 60, BOUNDS.y1 - 60, t) };
  }
  updateSpawning(dt) {
    // pending (warning rings -> enemies)
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const s = this.pending[i];
      s.t -= dt;
      if (s.t <= 0) {
        this.pending.splice(i, 1);
        const e = this.spawnEnemyNow(s.type, s.x, s.y);
        this.burst(s.x, s.y, { n: 10, colors: [[1, 0.7, 0.3, 1]], speed: 200, life: 0.4, size: 24, add: true });
        if (s.type === 'boss') { this.trauma = Math.max(this.trauma, 0.45); if (this.audio) this.audio.boom(true); }
        void e;
      }
    }
    const concurrentCap = Math.min(16, 6 + this.wave * 2);
    const aliveCount = this.enemies.count + this.pending.length;
    if (this.spawnQueue.length && aliveCount < concurrentCap) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnT = Math.max(0.3, 1.05 - this.wave * 0.055);
        const type = this.spawnQueue.shift();
        if (type === 'boss') {
          this.queueSpawn('boss', WORLD.w / 2, BOUNDS.y0 + 130, 1.25);
        } else {
          const pt = this.perimeterPoint();
          this.queueSpawn(type, pt.x, pt.y, 0.75);
        }
      }
    }
    // boss trickle crabs
    if (this.wave % 5 === 0 && this.bossRef && this.state === 'playing') {
      this.bossTrickleT -= dt;
      if (this.bossTrickleT <= 0 && this.enemies.count < 5) {
        this.bossTrickleT = 8;
        const pt = this.perimeterPoint();
        this.queueSpawn('crab', pt.x, pt.y, 0.75);
      }
    }
    // wave clear?
    if (this.state === 'playing' && !this.player.dead && this.spawnQueue.length === 0 && this.pending.length === 0 && this.enemies.count === 0 && this.wave > 0) {
      this.waveCleared();
    }
  }

  // ---------------------------------------------------------------- fx helpers
  burst(x, y, o = {}) {
    const n = Math.round((o.n || 10) * this.particleFactor);
    const colors = o.colors || [WHITE];
    for (let i = 0; i < n; i++) {
      if (this.particles.count > 2600) break;
      const p = this.particles.obtain();
      const a = rand(TAU), sp = rand(0.25, 1) * (o.speed || 260);
      p.x = x; p.y = y; p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp;
      p.maxLife = p.life = rand(0.6, 1.15) * (o.life || 0.55);
      p.size = rand(0.6, 1.3) * (o.size || 18);
      p.grow = o.grow || 0; p.drag = o.drag ?? 0.92; p.grav = o.grav || 0;
      p.sprite = o.sprite || 'softdot'; p.tint = pick(colors); p.add = !!o.add; p.seed = rand(TAU);
      p.vy += (o.vyBias || 0);
    }
  }
  spawnFloater(x, y, text, tint = WHITE, size = 36) {
    if (this.floaters.count > 44) return;
    const f = this.floaters.obtain();
    f.x = x + rand(-8, 8); f.y = y; f.text = String(text); f.tint = tint; f.size = size;
    f.maxLife = f.life = 0.85; f.vy = -105;
  }
  spawnRing(x, y, maxR, life, tint) {
    const r = this.rings.obtain();
    r.x = x; r.y = y; r.r = 12; r.maxR = maxR; r.maxLife = r.life = life; r.tint = tint || GOLD;
  }
  addSpecial(amount) {
    const p = this.player;
    if (p.dead) return;
    const before = p.special;
    p.special = clamp(p.special + amount * p.specialGain, 0, 100);
    if (before < 100 && p.special >= 100) {
      this.hooks.onToast?.('☀ SUN SPECIAL READY — tap the sun button!');
      if (this.audio) this.audio.pickup(8);
    }
  }

  // ---------------------------------------------------------------- combat
  tryDash() {
    const p = this.player;
    if (this.state !== 'playing' || this.paused || p.dead || p.dashCd > 0) return;
    const mv = this.input.getMove(this.tmpMove);
    let dx = mv.x, dy = mv.y;
    if (Math.hypot(dx, dy) < 0.1) { dx = Math.cos(p.aimAngle); dy = Math.sin(p.aimAngle); }
    const m = Math.hypot(dx, dy) || 1;
    p.dashDx = dx / m; p.dashDy = dy / m;
    p.dashTime = 0.17; p.dashCd = p.dashCdMax;
    p.iframes = Math.max(p.iframes, 0.26);
    if (this.audio) this.audio.dash();
    this.burst(p.x, p.y, { n: 10, colors: [[0.5, 0.9, 1, 1]], speed: 220, life: 0.4, size: 20, add: true });
  }
  trySpecial() {
    const p = this.player;
    if (this.state !== 'playing' || this.paused || p.dead || p.special < 100) return;
    p.special = 0;
    const R = 470, dmg = 75 * p.specialDmg;
    this.slowmo = 0.55;
    this.trauma = Math.max(this.trauma, 0.7);
    if (this.audio) this.audio.nova();
    this.hooks.onNova?.();
    this.spawnRing(p.x, p.y, R, 0.5, GOLD);
    this.spawnRing(p.x, p.y, R * 0.62, 0.7, [1, 0.95, 0.6, 1]);
    this.burst(p.x, p.y, { n: 46, colors: [GOLD, [1, 0.97, 0.8, 1], [1, 0.6, 0.2, 1]], speed: 720, life: 0.8, size: 30, add: true, drag: 0.90 });
    for (const e of [...this.enemies.alive]) { // snapshot: kills swap-remove from the pool
      const idx = this.enemies.alive.indexOf(e);
      if (idx < 0) continue;
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
      if (d < R + e.r) {
        const kb = e.type === 'boss' ? 120 : 760;
        e.vx += (dx / (d || 1)) * kb; e.vy += (dy / (d || 1)) * kb;
        this.damageEnemy(idx, e, dmg, true);
      }
    }
  }
  damageEnemy(index, e, dmg, crit = false) {
    e.hp -= dmg; e.flash = 1;
    if (e.hp <= 0) this.killEnemy(index, e);
    else if (crit || Math.random() < 0.6) this.spawnFloater(e.x, e.y - e.r - 16, '' + Math.round(dmg), crit ? GOLD : WHITE, crit ? 44 : 30);
  }
  killEnemy(index, e) {
    const cfg = ENEMY[e.type];
    this.combo++; this.comboT = 3;
    const mult = this.multiplier();
    const gained = Math.round(cfg.score * mult);
    this.score += gained; this.kills++;
    this.addSpecial(cfg.special);
    this.spawnFloater(e.x, e.y - 10, '+' + gained, GOLD, e.type === 'boss' ? 58 : 36);
    const cols = e.type === 'spirit' ? [[0.5, 0.85, 1, 1], [0.8, 0.95, 1, 1]] : e.type === 'boss' ? [[1, 0.55, 0.2, 1], GOLD] : [[1, 0.7, 0.35, 1], [1, 0.9, 0.6, 1]];
    this.burst(e.x, e.y - 20, { n: e.type === 'boss' ? 70 : 18, colors: cols, speed: e.type === 'boss' ? 620 : 320, life: 0.7, size: 30, add: true, grav: 260 });
    this.burst(e.x, e.y - 20, { n: 8, colors: [[0.6, 0.84, 0.35, 1]], speed: 200, life: 0.6, size: 22, grav: 500 });
    if (this.audio) { if (e.type === 'boss') this.audio.boom(true); else this.audio.pop(); }
    // drops
    const roll = Math.random();
    if (e.type !== 'boss') {
      if (roll < 0.34) this.dropPickup('coconut', e.x, e.y);
      else if (roll < 0.44) this.dropPickup('pineapple', e.x, e.y);
      else if (roll < 0.485) this.dropPickup('heart', e.x, e.y);
      else if (roll < 0.53) this.dropPickup('star', e.x, e.y);
    }
    if (e.type === 'boss') {
      this.bossRef = null; this.hooks.onBoss?.(null);
      this.trauma = Math.max(this.trauma, 0.85);
      this.spawnRing(e.x, e.y, 420, 0.8, GOLD);
      for (let i = 0; i < 5; i++) this.dropPickup(i % 2 ? 'coconut' : 'pineapple', e.x + rand(-90, 90), e.y + rand(-90, 90));
      this.dropPickup('heart', e.x, e.y);
      // remaining minions pop in celebration, then wave-clear flow handles the rest
      for (let i = this.enemies.alive.length - 1; i >= 0; i--) {
        const m = this.enemies.alive[i];
        if (m !== e) { this.burst(m.x, m.y - 16, { n: 12, colors: cols, speed: 300, life: 0.5, size: 24, add: true }); this.enemies.releaseAt(i); }
      }
    }
    { // re-find: boss death may have swapped this enemy's slot while clearing minions
      const idx = this.enemies.alive.indexOf(e);
      if (idx >= 0) this.enemies.releaseAt(idx);
      void index;
    }
  }
  dropPickup(kind, x, y) {
    if (this.pickups.count > 56) return;
    const p = this.pickups.obtain();
    p.kind = kind; p.x = clamp(x, BOUNDS.x0 + 30, BOUNDS.x1 - 30); p.y = clamp(y, BOUNDS.y0 + 30, BOUNDS.y1 - 30);
    p.vx = rand(-90, 90); p.vy = rand(-90, 90); p.t = 0; p.seed = rand(TAU);
  }
  hurtPlayer(dmg, fromX, fromY) {
    const p = this.player;
    if (p.dead || p.iframes > 0 || p.dashTime > 0) return;
    p.hp -= dmg; p.iframes = 0.75;
    const d = Math.hypot(p.x - fromX, p.y - fromY) || 1;
    p.vx += (p.x - fromX) / d * 330; p.vy += (p.y - fromY) / d * 330;
    this.trauma = Math.max(this.trauma, 0.55);
    this.hooks.onHurt?.();
    if (this.audio) this.audio.hurt();
    this.burst(p.x, p.y - 30, { n: 14, colors: [[1, 0.35, 0.3, 1]], speed: 300, life: 0.5, size: 24, add: true });
    if (p.hp <= 0) {
      p.hp = 0; p.dead = true; this.deathT = 1.15; this.slowmo = 0.9;
      this.trauma = 1;
      if (this.audio) { this.audio.boom(true); this.audio.level = 0.1; }
      this.burst(p.x, p.y - 30, { n: 60, colors: [WHITE, GOLD, [1, 0.6, 0.3, 1]], speed: 560, life: 1.0, size: 32, add: true });
      this.spawnRing(p.x, p.y - 20, 300, 0.8, GOLD);
    }
  }
  multiplier() { return clamp(1 + Math.floor(this.combo / 5) * 0.5, 1, 8); }

  // ---------------------------------------------------------------- update
  update(rawDt) {
    if (this.paused) return;
    this.time += rawDt;
    // slow-mo handling
    if (this.slowmo > 0) { this.slowmo -= rawDt; this.timeScale = damp(this.timeScale, 0.22, 14, rawDt); }
    else this.timeScale = damp(this.timeScale, 1, 6, rawDt);
    const dt = rawDt * (this.state === 'upgrade' ? 0.12 : this.timeScale);
    this.updatePalette(rawDt);
    this.trauma = Math.max(0, this.trauma - rawDt * 1.6);

    if (this.state === 'menu') {
      this.updateMenu(rawDt);
    } else if (this.state === 'playing') {
      this.runTime += dt;
      if (this.player.dead) {
        this.deathT -= rawDt;
        this.updateParticles(dt); this.updateFx(dt); this.updateEnemies(dt, true); this.updatePickups(dt);
        if (this.deathT <= 0 && this.state === 'playing') {
          this.state = 'over';
          if (this.audio) this.audio.gameOver();
          this.hooks.onGameOver?.({ score: this.score, wave: this.wave, kills: this.kills, time: this.runTime });
          this.hooks.onState?.('over');
        }
      } else {
        this.updatePlayer(dt);
        this.updateSpawning(dt);
        this.updateEnemies(dt, false);
        this.updateBullets(dt);
        this.updatePickups(dt);
        this.updateParticles(dt);
        this.updateFx(dt);
        this.updateAmbient(dt);
        if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }
        if (this.pickupChainT > 0) { this.pickupChainT -= dt; if (this.pickupChainT <= 0) this.pickupChain = 0; }
        if (this.bossRef) this.hooks.onBoss?.(clamp(this.bossRef.hp / this.bossRef.maxHp, 0, 1));
      }
      this.updateCamera(rawDt, false);
    } else if (this.state === 'upgrade') {
      this.updateParticles(dt); this.updateFx(dt); this.updateAmbient(rawDt * 0.3);
      this.updateCamera(rawDt, true);
    } else if (this.state === 'over') {
      this.updateParticles(rawDt * 0.5); this.updateFx(rawDt * 0.5); this.updateEnemies(rawDt * 0.3, true);
      this.updateCamera(rawDt, true);
    }
  }

  updatePalette(dt) {
    const target = PALETTES[this.state === 'menu' ? 2 : ((Math.max(1, this.wave) - 1) % 5)];
    const lam = 0.55;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) this.paletteCur[i][j] = damp(this.paletteCur[i][j], target[i][j], lam, dt);
    const [deep, shallow, glint, light] = this.paletteCur;
    this.r.setWater(deep, shallow, glint);
    this.r.setLight(light[0], light[1], light[2]);
    const lum = (light[0] + light[1] + light[2]) / 3;
    this.darkness = clamp(1.15 - lum, 0, 1);
  }

  updateMenu(dt) {
    const t = this.time;
    this.cam.x = WORLD.w / 2 + Math.cos(t * 0.07) * 300;
    this.cam.y = WORLD.h / 2 + Math.sin(t * 0.11) * 170;
    // critters wander; cow idles + breathes
    for (const e of this.enemies.alive) {
      e.wanderT -= dt;
      if (e.wanderT <= 0 || Math.hypot(e.wanderX - e.x, e.wanderY - e.y) < 24) {
        e.wanderX = clamp(e.x + rand(-420, 420), BOUNDS.x0 + 60, BOUNDS.x1 - 60);
        e.wanderY = clamp(e.y + rand(-260, 260), BOUNDS.y0 + 60, BOUNDS.y1 - 60);
        e.wanderT = rand(2.5, 6);
      }
      const dx = e.wanderX - e.x, dy = e.wanderY - e.y, d = Math.hypot(dx, dy) || 1;
      e.vx = damp(e.vx, dx / d * e.speed * 0.42, 4, dt); e.vy = damp(e.vy, dy / d * e.speed * 0.42, 4, dt);
      e.x += e.vx * dt; e.y += e.vy * dt; e.phase += dt * 6;
      e.flip = e.vx < 0;
    }
    this.updateAmbient(dt);
    this.updateParticles(dt);
    this.updateFx(dt);
    const p = this.player;
    p.aimAngle = Math.sin(t * 0.4) * 0.4 - Math.PI / 2;
    p.walkPhase += dt * 1.2;
  }

  updateAmbient(dt) {
    this.ambientT -= dt;
    if (this.ambientT <= 0) {
      this.ambientT = rand(0.25, 0.7);
      const night = (this.darkness || 0) > 0.35;
      const x = this.cam.x + rand(-this.viewW / 2, this.viewW / 2);
      const y = this.cam.y + rand(-this.viewH / 2, this.viewH / 2);
      const p = this.particles.obtain();
      p.x = x; p.y = y; p.vx = rand(-22, 22); p.vy = rand(-14, 26);
      p.maxLife = p.life = rand(2.5, 5); p.size = night ? rand(7, 13) : rand(9, 16);
      p.grow = 0; p.drag = 1; p.grav = 0; p.sprite = 'softdot';
      p.tint = night ? [1.0, 0.9, 0.5, 0.8] : [0.75, 1.0, 0.7, 0.7];
      p.add = night; p.seed = rand(TAU);
    }
  }

  updatePlayer(dt) {
    const p = this.player, inp = this.input;
    const mv = inp.getMove(this.tmpMove);
    // ----- aim -----
    let aimLocked = false;
    if (inp.aimStick.active && inp.aimStick.mag > 0.18) { p.aimAngle = Math.atan2(inp.aimStick.dy, inp.aimStick.dx); aimLocked = true; }
    else if (inp.gamepad.aimActive) { p.aimAngle = Math.atan2(inp.gamepad.aimY, inp.gamepad.aimX); aimLocked = true; }
    else if (inp.pen.seen && (inp.pen.down || inp.pen.hovering)) {
      const w = this.r.screenToWorld(inp.pen.x, inp.pen.y);
      p.aimAngle = Math.atan2(w.y - (p.y - 34), w.x - p.x); aimLocked = true;
      p.charge = inp.pen.down ? clamp(inp.pen.pressure, 0, 1) : 0;
    } else if (inp.mouse.seen) {
      const w = this.r.screenToWorld(inp.mouse.x, inp.mouse.y);
      p.aimAngle = Math.atan2(w.y - (p.y - 34), w.x - p.x); aimLocked = true;
      p.charge = 0;
    }
    if (!aimLocked && (mv.x || mv.y)) p.aimAngle = angleLerp(p.aimAngle, Math.atan2(mv.y, mv.x), dt * 10);
    p.flip = Math.cos(p.aimAngle) < 0;

    // ----- movement -----
    const moving = Math.hypot(mv.x, mv.y) > 0.08;
    p.moving = moving;
    if (p.dashTime > 0) {
      p.dashTime -= dt;
      p.vx = p.dashDx * 1380; p.vy = p.dashDy * 1380;
      if (Math.random() < 0.75) { const g = this.ghosts.obtain(); g.x = p.x; g.y = p.y; g.flip = p.flip; g.life = 0.32; }
    } else {
      const tx = mv.x * p.speed, ty = mv.y * p.speed;
      const lam = moving ? 11 : 8;
      p.vx = damp(p.vx, tx, lam, dt); p.vy = damp(p.vy, ty, lam, dt);
    }
    if (p.dashCd > 0) p.dashCd -= dt;
    if (p.iframes > 0) p.iframes -= dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.x = clamp(p.x, BOUNDS.x0 + p.r, BOUNDS.x1 - p.r);
    p.y = clamp(p.y, BOUNDS.y0 + p.r, BOUNDS.y1 - p.r);
    this.pushOutColliders(p, p.r);
    const spd = Math.hypot(p.vx, p.vy);
    if (spd > 24) p.walkPhase += dt * spd * 0.055;
    p.recoil *= Math.pow(0.0001, dt); // fast decay

    // regen
    if (p.regen > 0 && p.hp < p.maxHp) {
      p.regenAcc += dt * p.regen;
      if (p.regenAcc >= 1) { const whole = Math.floor(p.regenAcc); p.regenAcc -= whole; p.hp = Math.min(p.maxHp, p.hp + whole); }
    }

    // ----- firing -----
    p.fireCd -= dt;
    const wantFire = inp.firing && !p.dead;
    p.charge = inp.pen.down ? clamp(inp.pen.pressure || 0.6, 0, 1) : p.charge * Math.pow(0.02, dt);
    if (wantFire && p.fireCd <= 0) {
      p.fireCd = Math.max(0.02, 1 / p.fireRate);
      const chargeMul = 1 + p.charge * 0.85;
      const n = p.projectiles;
      const spreadStep = 0.085;
      for (let i = 0; i < n; i++) {
        const off = (i - (n - 1) / 2) * spreadStep;
        const a = p.aimAngle + off;
        const b = this.bullets.obtain();
        b.x = p.x + Math.cos(a) * 48; b.y = p.y - 38 + Math.sin(a) * 48;
        b.vx = Math.cos(a) * p.bulletSpeed; b.vy = Math.sin(a) * p.bulletSpeed;
        b.life = 1.05; b.dmg = p.damage * chargeMul * rand(0.92, 1.08);
        b.size = p.bulletSize * (1 + p.charge * 0.5); b.r = 13 + p.bulletSize * 0.35;
        b.pierce = p.pierce; b.hits.length = 0;
      }
      p.recoil = 1;
      p.vx -= Math.cos(p.aimAngle) * 26; p.vy -= Math.sin(p.aimAngle) * 26;
      if (this.audio) this.audio.shoot();
      this.burst(p.x + Math.cos(p.aimAngle) * 52, p.y - 38 + Math.sin(p.aimAngle) * 52, { n: 2, colors: [GOLD], speed: 140, life: 0.16, size: 16, add: true });
    }
    // queued dash/special from gamepad
    if (inp.gamepad.dashQueued) { inp.gamepad.dashQueued = false; this.tryDash(); }
    if (inp.gamepad.specialQueued) { inp.gamepad.specialQueued = false; this.trySpecial(); }
  }

  pushOutColliders(ent, radius) {
    for (const c of this.colliders) {
      const dx = ent.x - c.x, dy = ent.y - c.y;
      const rr = radius + c.r;
      const d2 = dx * dx + dy * dy;
      if (d2 < rr * rr && d2 > 0.01) {
        const d = Math.sqrt(d2);
        ent.x = c.x + dx / d * rr; ent.y = c.y + dy / d * rr;
      }
    }
  }

  updateEnemies(dt, passive) {
    const p = this.player;
    const arr = this.enemies.alive;
    for (let i = arr.length - 1; i >= 0; i--) {
      const e = arr[i];
      if (e.flash > 0) e.flash = Math.max(0, e.flash - dt * 7);
      if (e.touchCd > 0) e.touchCd -= dt;
      e.phase += dt * (e.type === 'spirit' ? 2.2 : 7);
      const dx = p.x - e.x, dy = p.y - e.y;
      const dp = Math.hypot(dx, dy) || 1;
      const ux = dx / dp, uy = dy / dp;

      if (e.type === 'crab') {
        e.stateT -= dt;
        if (e.state === 'chase') {
          const wob = Math.sin(this.time * 2.4 + e.seed) * 0.55;
          const tx = ux + -uy * wob, ty = uy + ux * wob;
          e.vx = damp(e.vx, tx * e.speed, 5, dt); e.vy = damp(e.vy, ty * e.speed, 5, dt);
          if (!passive && dp < 210 && e.stateT <= 0) { e.state = 'aim'; e.stateT = 0.38; }
        } else if (e.state === 'aim') {
          e.vx = damp(e.vx, 0, 8, dt); e.vy = damp(e.vy, 0, 8, dt);
          if (e.stateT <= 0) { e.state = 'lunge'; e.stateT = 0.34; e.lungeDx = ux; e.lungeDy = uy; if (this.audio) this.audio.hit(); }
        } else if (e.state === 'lunge') {
          e.vx = e.lungeDx * 540; e.vy = e.lungeDy * 540;
          if (e.stateT <= 0) { e.state = 'chase'; e.stateT = 2.2; }
        }
      } else if (e.type === 'spirit') {
        e.vx = damp(e.vx, ux * e.speed + Math.sin(this.time * 1.7 + e.seed) * 36, 2.6, dt);
        e.vy = damp(e.vy, uy * e.speed + Math.cos(this.time * 1.3 + e.seed) * 36, 2.6, dt);
        e.stateT -= dt;
        if (!passive && dp > 540 && e.stateT <= 0) { // blink closer
          this.burst(e.x, e.y - 20, { n: 8, colors: [[0.55, 0.85, 1, 1]], speed: 160, life: 0.35, size: 22, add: true });
          e.x = p.x - ux * rand(260, 340); e.y = p.y - uy * rand(260, 340);
          e.stateT = rand(3, 5);
          this.burst(e.x, e.y - 20, { n: 8, colors: [[0.55, 0.85, 1, 1]], speed: 160, life: 0.35, size: 22, add: true });
        }
      } else if (e.type === 'roller') {
        e.vx = damp(e.vx, ux * e.speed, 1.5, dt); e.vy = damp(e.vy, uy * e.speed, 1.5, dt);
      } else if (e.type === 'boss') {
        this.updateBoss(e, dt, passive, ux, uy, dp);
      }
      e.x += e.vx * dt; e.y += e.vy * dt;
      // bounds: rollers bounce, others clamp
      if (e.type === 'roller') {
        if (e.x < BOUNDS.x0 + e.r) { e.x = BOUNDS.x0 + e.r; e.vx = Math.abs(e.vx); }
        if (e.x > BOUNDS.x1 - e.r) { e.x = BOUNDS.x1 - e.r; e.vx = -Math.abs(e.vx); }
        if (e.y < BOUNDS.y0 + e.r) { e.y = BOUNDS.y0 + e.r; e.vy = Math.abs(e.vy); }
        if (e.y > BOUNDS.y1 - e.r) { e.y = BOUNDS.y1 - e.r; e.vy = -Math.abs(e.vy); }
      } else {
        e.x = clamp(e.x, BOUNDS.x0 + e.r * 0.7, BOUNDS.x1 - e.r * 0.7);
        e.y = clamp(e.y, BOUNDS.y0 + e.r * 0.7, BOUNDS.y1 - e.r * 0.7);
      }
      if (e.type !== 'boss') this.pushOutColliders(e, e.r * 0.8);
      e.flip = e.vx < -6 ? true : e.vx > 6 ? false : e.flip;
      // contact damage
      if (!passive && this.state === 'playing' && !p.dead && e.touchCd <= 0 && dp < e.r + p.r) {
        this.hurtPlayer(e.dmg, e.x, e.y);
        e.touchCd = 0.85;
      }
    }
    // separation (n is small, ≤ ~20)
    for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
      const a = arr[i], b = arr[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const rr = (a.r + b.r) * 0.82;
      const d2 = dx * dx + dy * dy;
      if (d2 < rr * rr && d2 > 0.01) {
        const d = Math.sqrt(d2), push = (rr - d) / d * 0.5;
        a.x -= dx * push; a.y -= dy * push; b.x += dx * push; b.y += dy * push;
      }
    }
  }

  updateBoss(e, dt, passive, ux, uy, dp) {
    const enraged = e.hp < e.maxHp * 0.5;
    if (enraged && !e.summoned) {
      e.summoned = true;
      this.hooks.onToast?.('King Coconut is ENRAGED! He calls his cousins!');
      if (this.audio) this.audio.warn();
      for (let i = 0; i < 4; i++) this.queueSpawn('crab', e.x + rand(-260, 260), e.y + rand(-160, 160), 0.7 + i * 0.15);
    }
    e.stateT -= dt;
    e.fireCd -= dt;
    if (e.state === 'chase') {
      const sp = e.speed * (enraged ? 1.35 : 1);
      e.vx = damp(e.vx, ux * sp, 3, dt); e.vy = damp(e.vy, uy * sp, 3, dt);
      if (!passive && e.stateT <= 0 && dp < 560) { e.state = 'telegraph'; e.stateT = 0.65; }
      if (!passive && e.fireCd <= 0) {
        e.fireCd = enraged ? 2.4 : 3.3;
        const n = enraged ? 16 : 12;
        for (let i = 0; i < n; i++) {
          const a = i / n * TAU + this.time;
          const b = this.ebullets.obtain();
          b.x = e.x; b.y = e.y - 40; b.vx = Math.cos(a) * 330; b.vy = Math.sin(a) * 330; b.life = 3.2; b.dmg = 13;
        }
        if (this.audio) this.audio.boom(false);
        this.burst(e.x, e.y - 40, { n: 16, colors: [[0.85, 0.55, 1, 1]], speed: 260, life: 0.4, size: 24, add: true });
      }
    } else if (e.state === 'telegraph') {
      e.vx = damp(e.vx, 0, 6, dt); e.vy = damp(e.vy, 0, 6, dt);
      e.lungeDx = ux; e.lungeDy = uy;
      if (e.stateT <= 0) { e.state = 'charge'; e.stateT = 0.62; if (this.audio) this.audio.dash(); }
    } else if (e.state === 'charge') {
      e.vx = e.lungeDx * 700; e.vy = e.lungeDy * 700;
      if (Math.random() < 0.6) this.burst(e.x + rand(-40, 40), e.y + rand(0, 30), { n: 2, colors: [[1, 0.8, 0.5, 1]], speed: 90, life: 0.4, size: 22, add: true, grav: 300 });
      if (e.stateT <= 0) { e.state = 'chase'; e.stateT = rand(1.6, 2.6); }
    }
  }

  updateBullets(dt) {
    const p = this.player;
    // player bullets
    for (let i = this.bullets.alive.length - 1; i >= 0; i--) {
      const b = this.bullets.alive[i];
      b.life -= dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (Math.random() < 0.5) this.burst(b.x, b.y, { n: 1, colors: [GOLD], speed: 20, life: 0.18, size: b.size * 0.8, add: true });
      let dead = b.life <= 0 || b.x < 20 || b.x > WORLD.w - 20 || b.y < 20 || b.y > WORLD.h - 20;
      if (!dead) {
        for (let j = this.enemies.alive.length - 1; j >= 0; j--) {
          const e = this.enemies.alive[j];
          if (!e || b.hits.includes(e.id)) continue; // boss death clears the whole wave
          const dx = e.x - b.x, dy = (e.y - 26) - b.y;
          const rr = e.r + b.r;
          if (dx * dx + dy * dy < rr * rr) {
            b.hits.push(e.id);
            const kb = e.type === 'boss' ? 26 : 190;
            const bl = Math.hypot(b.vx, b.vy) || 1;
            e.vx += b.vx / bl * kb; e.vy += b.vy / bl * kb;
            if (this.audio) this.audio.hit();
            this.burst(b.x, b.y, { n: 4, colors: [GOLD, WHITE], speed: 180, life: 0.25, size: 18, add: true });
            this.damageEnemy(j, e, b.dmg);
            if (b.hits.length > b.pierce) { dead = true; break; }
            if (e.dead) break;
          }
        }
      }
      if (dead) this.bullets.releaseAt(i);
    }
    // enemy bullets
    for (let i = this.ebullets.alive.length - 1; i >= 0; i--) {
      const b = this.ebullets.alive[i];
      b.life -= dt; b.x += b.vx * dt; b.y += b.vy * dt;
      let dead = b.life <= 0 || b.x < 20 || b.x > WORLD.w - 20 || b.y < 20 || b.y > WORLD.h - 20;
      if (!dead && !p.dead) {
        const dx = p.x - b.x, dy = (p.y - 30) - b.y;
        if (dx * dx + dy * dy < (p.r + 14) * (p.r + 14)) {
          this.hurtPlayer(b.dmg, b.x - b.vx * 0.1, b.y - b.vy * 0.1);
          dead = true;
        }
      }
      if (dead) this.ebullets.releaseAt(i);
    }
  }

  updatePickups(dt) {
    const p = this.player;
    const active = this.state === 'playing' && !p.dead;
    for (let i = this.pickups.alive.length - 1; i >= 0; i--) {
      const pk = this.pickups.alive[i];
      pk.t += dt;
      let consumed = false;
      if (active) {
        const dx = p.x - pk.x, dy = (p.y - 26) - pk.y;
        const d = Math.hypot(dx, dy);
        if (d < p.magnetR && pk.t > 0.25) {
          const pull = 1400 * (1 - d / p.magnetR) + 260;
          pk.vx += dx / (d || 1) * pull * dt; pk.vy += dy / (d || 1) * pull * dt;
        }
        if (d < p.r + 26 && pk.t > 0.2) {
          consumed = true;
          this.pickupChain++; this.pickupChainT = 0.9;
          if (pk.kind === 'coconut') {
            this.coconuts++; this.score += 15;
            if (this.audio) this.audio.pickup(this.pickupChain);
          } else if (pk.kind === 'pineapple') {
            this.score += 150; this.addSpecial(7);
            this.spawnFloater(pk.x, pk.y - 30, '+150', GOLD, 34);
            if (this.audio) this.audio.pickup(this.pickupChain + 3);
          } else if (pk.kind === 'heart') {
            p.hp = Math.min(p.maxHp, p.hp + 25);
            this.spawnFloater(p.x, p.y - 84, '+25', GREEN, 38);
            this.burst(p.x, p.y - 30, { n: 12, colors: [[1, 0.55, 0.75, 1]], speed: 170, life: 0.6, size: 22, add: true });
            if (this.audio) this.audio.heart();
          } else if (pk.kind === 'star') {
            this.addSpecial(30);
            this.burst(p.x, p.y - 40, { n: 16, colors: [GOLD], speed: 260, life: 0.5, size: 24, add: true });
            if (this.audio) this.audio.pickup(this.pickupChain + 5);
          }
        }
      }
      pk.x += pk.vx * dt; pk.y += pk.vy * dt;
      pk.vx *= Math.pow(0.02, dt * 0.55); pk.vy *= Math.pow(0.02, dt * 0.55);
      // expire after 25s
      if (pk.t > 25) consumed = true;
      if (consumed) this.pickups.releaseAt(i);
    }
  }

  updateParticles(dt) {
    const arr = this.particles.alive;
    for (let i = arr.length - 1; i >= 0; i--) {
      const p = arr[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.releaseAt(i); continue; }
      const dr = Math.pow(p.drag, dt * 60);
      p.vx *= dr; p.vy *= dr; p.vy += p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    const farr = this.floaters.alive;
    for (let i = farr.length - 1; i >= 0; i--) {
      const f = farr[i];
      f.life -= dt; f.y += f.vy * dt; f.vy *= Math.pow(0.05, dt);
      if (f.life <= 0) this.floaters.releaseAt(i);
    }
    const garr = this.ghosts.alive;
    for (let i = garr.length - 1; i >= 0; i--) {
      const g = garr[i]; g.life -= dt;
      if (g.life <= 0) this.ghosts.releaseAt(i);
    }
  }
  updateFx(dt) {
    for (let i = this.rings.alive.length - 1; i >= 0; i--) {
      const r = this.rings.alive[i];
      r.life -= dt;
      const t = 1 - r.life / r.maxLife;
      r.r = lerp(14, r.maxR, 1 - Math.pow(1 - t, 3));
      if (r.life <= 0) this.rings.releaseAt(i);
    }
  }

  updateCamera(dt, gentle) {
    const p = this.player;
    let tx = p.x, ty = p.y - 20;
    if (!gentle && !p.dead) {
      tx += Math.cos(p.aimAngle) * 52;
      ty += Math.sin(p.aimAngle) * 40;
      const mv = this.tmpMove;
      tx += mv.x * 46; ty += mv.y * 46;
    }
    const lam = gentle ? 2.2 : 5.2;
    this.cam.x = damp(this.cam.x, tx, lam, dt);
    this.cam.y = damp(this.cam.y, ty, lam, dt);
    this.cam.x = this.clampCam(this.cam.x, this.viewW, WORLD.w);
    this.cam.y = this.clampCam(this.cam.y, this.viewH, WORLD.h);
  }
  clampCam(v, view, world) {
    const margin = 270;
    const lo = view / 2 - margin, hi = world + margin - view / 2;
    if (lo > hi) return world / 2;
    return clamp(v, lo, hi);
  }

  // ---------------------------------------------------------------- render
  blit(name, x, y, w, h, o = {}) {
    const slot = this.S[name]; if (!slot) return;
    const anchorBottom = o.anchor !== 'center';
    const cy = anchorBottom ? y - h / 2 + (o.yOff || 0) : y + (o.yOff || 0);
    this.r.quad(this.r.texAtlas, slot, x, cy, w, h, o.rot || 0, !!o.flip, o.tint || null, o.flash || 0, !!o.add);
  }
  drawEntry(e) {
    this.blit(e.sprite, e.x, e.y, e.w, e.h, e.o);
  }
  pushDraw(sprite, x, y, w, h, o) {
    let e = this.drawPool.length ? this.drawPool.pop() : {};
    e.sprite = sprite; e.x = x; e.y = y; e.w = w; e.h = h; e.o = o || {};
    e.sortY = y + (o && o.sortOff ? o.sortOff : 0);
    this.drawList.push(e);
  }

  render() {
    const r = this.r;
    // view size from aspect (16:10 landscape tablets are the design target)
    const cw = r.canvas.clientWidth || 1280, ch = r.canvas.clientHeight || 800;
    const aspect = cw / ch;
    let viewH = 1010, viewW = viewH * aspect;
    if (viewW < 880) { viewW = 880; viewH = viewW / aspect; }
    if (viewW > 2150) { viewW = 2150; viewH = viewW / aspect; }
    this.viewW = viewW; this.viewH = viewH;
    const shakeAmp = this.shakeEnabled === false ? 0 : this.trauma * this.trauma * 22;
    const shX = shakeAmp ? rand(-shakeAmp, shakeAmp) : 0;
    const shY = shakeAmp ? rand(-shakeAmp, shakeAmp) : 0;
    const camX = this.state === 'menu' ? this.cam.x : this.clampCam(this.cam.x, viewW, WORLD.w);
    const camY = this.state === 'menu' ? this.cam.y : this.clampCam(this.cam.y, viewH, WORLD.h);
    r.setView(camX + shX, camY + shY, viewW, viewH);

    r.beginFrame(this.time);
    r.drawBackground();
    // island
    r.quad(r.texGround, FULLUV, GROUND.x, GROUND.y, GROUND.w, GROUND.h, 0, false, null, 0, false);

    const t = this.time;
    const dark = this.darkness || 0;

    // spawn warning rings
    for (const s of this.pending) {
      const pulse = 1 + Math.sin(t * 16) * 0.12;
      const R = (s.type === 'boss' ? 190 : 66) * pulse;
      this.blit('ring', s.x, s.y - 14, R * 2, R * 2, { anchor: 'center', tint: s.type === 'boss' ? [1, 0.3, 0.25, 0.95] : [1, 0.55, 0.3, 0.9], add: true });
      this.blit('softdot', s.x, s.y - 14, 40, 40, { anchor: 'center', tint: [1, 0.5, 0.3, 0.7], add: true });
    }

    // shadows (cheap blob shadows keep the 120fps budget honest)
    const shadow = (x, y, w, h, a = 1) => this.blit('shadow', x, y, w, h, { tint: [1, 1, 1, a] });
    for (const d of this.decors) {
      if (d.sprite === 'palm') shadow(d.x + 14, d.y, d.w * 0.62, d.w * 0.3, 0.8);
      else if (d.sprite === 'rock') shadow(d.x, d.y + 4, d.w * 0.9, d.h * 0.4, 0.8);
      else if (d.sprite === 'torch') shadow(d.x, d.y, 46, 20, 0.7);
    }
    for (const pk of this.pickups.alive) shadow(pk.x, pk.y + 16, 52, 22, 0.65);

    // dash ghosts under everything
    for (const g of this.ghosts.alive) {
      this.blit('cow', g.x, g.y, 106, 106, { flip: g.flip, tint: [0.65, 0.95, 1, clamp(g.life / 0.32, 0, 1) * 0.45], add: true });
    }

    // build sorted draw list (y = painter's depth)
    this.drawList.length = 0;
    for (const d of this.decors) {
      const sway = d.sprite === 'palm' ? Math.sin(t * 0.9 + d.seed) * 0.022 : 0;
      this.pushDraw(d.sprite, d.x, d.y, d.w, d.h, { rot: sway, sortOff: d.sprite === 'shell' ? -30 : 0 });
    }
    const pickupSprite = { coconut: 'pickup_coconut', pineapple: 'pickup_pineapple', heart: 'pickup_heart', star: 'star' };
    for (const pk of this.pickups.alive) {
      const bob = Math.sin(t * 3.2 + pk.seed) * 6;
      const expireBlink = pk.t > 20 ? (Math.sin(t * 14) > 0 ? 1 : 0.35) : 1;
      this.pushDraw(pickupSprite[pk.kind], pk.x, pk.y + 14 + bob, 54, 54, { tint: [1, 1, 1, expireBlink], sortOff: -6 });
    }
    for (const e of this.enemies.alive) {
      const cfg = ENEMY[e.type];
      const isBoss = e.type === 'boss';
      let bobY = 0, rot = 0, scalePulse = 1;
      if (e.type === 'spirit') bobY = Math.sin(t * 3 + e.seed) * 12 - 16;
      if (e.type === 'crab') rot = Math.sin(e.phase) * 0.05;
      if (e.type === 'roller') rot = Math.sin(e.phase * 1.4) * 0.16;
      if (isBoss && e.state === 'telegraph') { rot = rand(-0.03, 0.03); scalePulse = 1 + Math.sin(t * 30) * 0.03; }
      if (e.type === 'crab' && e.state === 'aim') scalePulse = 1 + Math.sin(t * 26) * 0.05;
      const flash = e.flash > 0 ? e.flash * 0.85 : (isBoss && e.state === 'telegraph' ? (Math.sin(t * 18) > 0 ? 0.35 : 0) : 0);
      this.pushDraw(cfg.spriteName || e.type, e.x, e.y + (e.type === 'spirit' ? 26 : 40) + bobY, cfg.w * scalePulse, cfg.h * scalePulse, { rot, flip: e.flip, flash, sortOff: 4 });
      // shadow for enemies drawn in shadow pass below would need ordering; do simple ellipse under via drawList instead:
      this.pushDraw('shadow', e.x, e.y + 18, cfg.r * 2.1, cfg.r * 0.9, { tint: [1, 1, 1, 0.55], sortOff: -40 });
    }
    const p = this.player;
    const showPlayer = this.state !== 'over' && !(p.dead && this.deathT < 0.55);
    if (showPlayer && this.state !== 'menu' || this.state === 'menu') {
      const walking = p.moving || this.state === 'menu';
      const bob = walking ? Math.abs(Math.sin(p.walkPhase)) * 7 : Math.sin(t * 2) * 2.2;
      const blink = p.iframes > 0 && this.state === 'playing' ? (Math.floor(t * 14) % 2 === 0 ? 0.35 : 1) : 1;
      const squash = p.dashTime > 0 ? 1.07 : 1;
      this.pushDraw('cow', p.x, p.y + 34 - bob * 0.4, 108 * squash, 108 / squash, { flip: p.flip, tint: [1, 1, 1, blink], sortOff: 6 });
      this.pushDraw('shadow', p.x + 2, p.y + 26, 92, 36, { tint: [1, 1, 1, 0.6], sortOff: -38 });
    }
    this.drawList.sort((a, b) => a.sortY - b.sortY);
    for (const e of this.drawList) {
      this.drawEntry(e);
      // torch flames + glows ride along with their torch
      if (e.sprite === 'torch') {
        const flick = 1 + Math.sin(t * 13 + e.x * 0.13) * 0.16 + Math.sin(t * 29 + e.y) * 0.07;
        const fw = 52 * flick, fh = 64 * flick;
        const fy = e.y - e.h + 14;
        this.blit('flame', e.x, fy, fw, fh, { anchor: 'center' });
        if (dark > 0.12) {
          const ga = dark * 0.5 * (0.85 + Math.sin(t * 11 + e.x) * 0.15);
          this.blit('glow', e.x, fy - 6, 210, 210, { anchor: 'center', tint: [1, 0.72, 0.35, ga], add: true });
        }
      }
      this.drawPool.push(e);
    }
    this.drawList.length = 0;

    // player weapon: the poi orb (glows hotter with S Pen pressure / charge)
    if (showPlayer && this.state === 'playing') {
      const hx = p.x + Math.cos(p.aimAngle) * 44 - p.recoil * Math.cos(p.aimAngle) * 7;
      const hy = p.y - 34 + Math.sin(p.aimAngle) * 44 - p.recoil * Math.sin(p.aimAngle) * 7;
      const charge = clamp(p.charge, 0, 1);
      const os = 34 + charge * 26 + Math.sin(t * 9) * 2.5;
      this.blit('glow', hx, hy, os * 2.5, os * 2.5, { anchor: 'center', tint: [1, 0.85, 0.4, 0.32 + charge * 0.4], add: true });
      this.blit('orb', hx, hy, os, os, { anchor: 'center', add: true, tint: [1, 1, 1, 1] });
      if (charge > 0.25 && Math.random() < 0.5) this.burst(hx, hy, { n: 1, colors: [GOLD], speed: 60, life: 0.25, size: 20, add: true });
    }

    // bullets
    for (const b of this.bullets.alive) {
      this.blit('glow', b.x, b.y, b.size * 2.6, b.size * 2.6, { anchor: 'center', tint: [1, 0.8, 0.3, 0.4], add: true });
      this.blit('orb', b.x, b.y, b.size * 1.7, b.size * 1.7, { anchor: 'center', add: true });
    }
    for (const b of this.ebullets.alive) {
      const s = 36 + Math.sin(t * 10 + b.x * 0.05) * 4;
      this.blit('eorb', b.x, b.y, s, s, { anchor: 'center', add: true });
    }

    // rings fx
    for (const rn of this.rings.alive) {
      const a = clamp(rn.life / rn.maxLife, 0, 1);
      this.blit('ring', rn.x, rn.y - 10, rn.r * 2, rn.r * 2, { anchor: 'center', tint: [rn.tint[0], rn.tint[1], rn.tint[2], a * 0.95], add: true });
    }

    // particles
    for (const pt of this.particles.alive) {
      const lf = clamp(pt.life / pt.maxLife, 0, 1);
      const size = pt.size * (pt.grow ? (1 + (1 - lf) * pt.grow) : (0.35 + 0.65 * lf));
      this.blit(pt.sprite, pt.x, pt.y, size * 2, size * 2, {
        anchor: 'center', add: pt.add,
        tint: [pt.tint[0], pt.tint[1], pt.tint[2], (pt.tint[3] !== undefined ? pt.tint[3] : 1) * lf],
      });
    }

    // floating texts (digit glyph sprites)
    for (const f of this.floaters.alive) {
      const lf = clamp(f.life / f.maxLife, 0, 1);
      const alpha = lf < 0.3 ? lf / 0.3 : 1;
      const size = f.size;
      const totalW = f.text.length * size * 0.62;
      let cx = f.x - totalW / 2;
      for (const ch of f.text) {
        const name = ch === '+' ? 'dplus' : 'd' + ch;
        if (this.S[name]) this.blit(name, cx + size * 0.31, f.y, size * 0.62, size, { anchor: 'center', tint: [f.tint[0], f.tint[1], f.tint[2], alpha] });
        cx += size * 0.62;
      }
    }

    r.flush();
  }

  // ---------------------------------------------------------------- HUD / minimap
  getHUD() {
    const p = this.player;
    const h = this.hudObj;
    h.state = this.state; h.paused = this.paused;
    h.hp = Math.max(0, Math.ceil(p.hp)); h.maxHp = p.maxHp;
    h.hpFrac = clamp(p.hp / p.maxHp, 0, 1);
    h.special = p.special; h.specialFrac = p.special / 100;
    h.dashFrac = clamp(1 - p.dashCd / p.dashCdMax, 0, 1);
    h.wave = Math.max(1, this.wave);
    h.score = this.score; h.kills = this.kills;
    h.coconuts = this.coconuts; h.healCost = this.healCost;
    h.combo = this.combo; h.comboT = this.comboT; h.mult = this.multiplier();
    h.charge = clamp(p.charge, 0, 1);
    h.bossFrac = this.bossRef ? clamp(this.bossRef.hp / this.bossRef.maxHp, 0, 1) : -1;
    h.enemiesLeft = this.enemies.count + this.pending.length + this.spawnQueue.length;
    h.time = this.runTime;
    return h;
  }
  drawMinimap(ctx, w, h) {
    const mx = 8, my = 8, mw = w - 16, mh = h - 16;
    const X = wx => mx + (wx / WORLD.w) * mw;
    const Y = wy => my + (wy / WORLD.h) * mh;
    ctx.clearRect(0, 0, w, h);
    const pathRR = (x, y, rw, rh, r) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, rw, rh, r); else ctx.rect(x, y, rw, rh); };
    ctx.fillStyle = 'rgba(10,40,70,0.55)';
    pathRR(2, 2, w - 4, h - 4, 12); ctx.fill();
    ctx.fillStyle = '#e9be74';
    pathRR(X(BOUNDS.x0 - 60), Y(BOUNDS.y0 - 45), X(BOUNDS.x1 + 60) - X(BOUNDS.x0 - 60), Y(BOUNDS.y1 + 45) - Y(BOUNDS.y0 - 45), 10); ctx.fill();
    for (const d of this.decors) {
      if (d.sprite === 'torch') { ctx.fillStyle = '#ff9f43'; ctx.beginPath(); ctx.arc(X(d.x), Y(d.y), 2.2, 0, TAU); ctx.fill(); }
    }
    const dot = (x, y, r, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(X(x), Y(y), r, 0, TAU); ctx.fill(); };
    for (const pk of this.pickups.alive) dot(pk.x, pk.y, 2.6, '#7CFC00');
    for (const e of this.enemies.alive) {
      if (e.type === 'boss') dot(e.x, e.y, 6, '#ff3355');
      else dot(e.x, e.y, 3.4, e.type === 'spirit' ? '#6fd3ff' : e.type === 'roller' ? '#ffe14d' : '#ff8c42');
    }
    const p = this.player;
    if (!p.dead) {
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), 5.5, 0, TAU); ctx.stroke();
      dot(p.x, p.y, 3.6, '#ffffff');
      ctx.strokeStyle = 'rgba(255,210,63,0.9)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(X(p.x), Y(p.y)); ctx.lineTo(X(p.x + Math.cos(p.aimAngle) * 90), Y((p.y - 30) + Math.sin(p.aimAngle) * 90)); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5;
    ctx.strokeRect(X(this.cam.x - this.viewW / 2), Y(this.cam.y - this.viewH / 2), (this.viewW / WORLD.w) * mw, (this.viewH / WORLD.h) * mh);
  }
}
