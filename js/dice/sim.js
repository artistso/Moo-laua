// DICE MILK — simulation engine: procedural planet, colonist pawns with
// traits/skills/needs/mood, priority-driven job AI, farming/animals,
// research, drafted combat with cover, storyteller events and five
// different endings (build a ship, Cookie's ship, the Dunkening visit,
// the Hotfudge maps, awakening Lloyd).
import {
  GRID_W, GRID_H, TILE, WORK_TYPES, FIRST_NAMES, NICKNAMES, BACKGROUNDS, TRAITS,
  BUILDINGS, SHIP_PARTS, RESEARCH, STORYTELLERS, DIFFICULTIES, SCENARIOS, WEAPONS,
} from './data.js';

export class RNG {
  constructor(seed) { this.s = (seed >>> 0) || 1; }
  next() {
    let t = (this.s = (this.s + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + this.next() * (b - a); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length) % arr.length]; }
  chance(p) { return this.next() < p; }
  weighted(pairs) {
    let total = 0; for (const [, w] of pairs) total += w;
    let r = this.next() * total;
    for (const [v, w] of pairs) { r -= w; if (r <= 0) return v; }
    return pairs[pairs.length - 1][0];
  }
}

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const key = (x, y) => x + ',' + y;
const inB = (x, y) => x >= 0 && y >= 0 && x < GRID_W && y < GRID_H;
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const tileOf = (p) => ({ x: clamp(Math.floor(p.x), 0, GRID_W - 1), y: clamp(Math.floor(p.y), 0, GRID_H - 1) });
export const SKIN_TONES = ['#f2c79b', '#e8b08a', '#c68642', '#8d5524', '#5c3a21', '#ffdbac'];
export const HAIR_COLORS = ['#2b1d12', '#6b4423', '#b5533c', '#d9a441', '#8f8f96', '#3e2723', '#7a4a21'];
export const SHIRT_COLORS = ['#b5523c', '#3c6e91', '#5d8a4a', '#c98a2d', '#6d5ba8', '#3f8f8a', '#a85d8f', '#51606e'];

function logEvent(state, text, kind = 'info') {
  state.log.push({ day: state.time.day, text, kind });
  if (state.log.length > 120) state.log.shift();
  state.uiEvents.push({ kind, message: text });
}

// ------------------------------------------------------------------ creation
export function createGame(cfg) {
  const seed = cfg.seed ?? ((Math.random() * 0xffffffff) >>> 0);
  const state = {
    version: 1,
    cfg: {
      colonyName: cfg.colonyName || 'New Dice Milk',
      scenario: cfg.scenario || 'crashlanded',
      storyteller: cfg.storyteller || 'cassandra',
      difficulty: cfg.difficulty || 'strive',
      custom: cfg.custom || { threat: 1, freq: 1, positive: 1 },
      saveMode: cfg.saveMode || 'reload',
      seed,
    },
    rngState: seed,
    rng: new RNG(seed),
    time: { day: 1, hour: 6, elapsed: 0 },
    terrain: new Uint8Array(GRID_W * GRID_H),
    flora: {}, buildings: {}, fires: [],
    zones: { stockpile: [], farm: [] },
    designated: { chop: [], harvest: [], hunt: [] },
    items: [], pawns: [], raiders: [], visitors: [], animals: [], projectiles: [],
    claims: {},
    blocked: new Set(),
    resources: { wood: 0, rawFood: 0, meals: 0, components: 0, steel: 0, cloth: 0, medicine: 0, garments: 0 },
    research: { current: null, progress: {}, done: [] },
    story: { nextEventAt: 26, tension: 0.2, weather: { type: 'clear', daysLeft: 0 } },
    endings: {
      ship: { partsBuilt: {} },
      cookie: { integrity: 0, recruited: false },
      stellarch: { active: false, daysLeft: 0, score: 0, cooldown: 0 },
      hotfudge: { pieces: 0, uploadDays: 0, active: false },
      lloyd: { active: false, daysLeft: 0, awakened: false },
    },
    launch: { active: false, route: null, daysLeft: 0 },
    flags: { monolithSeen: false, terminalSeen: false, cookieMet: false },
    landmarks: {},
    stats: { mealsCooked: 0, animalsTamed: 0, kills: 0, raidsSurvived: 0, researchDone: 0 },
    log: [], uiEvents: [],
    ended: null,
    nextId: 1,
    hourAcc: 0,
  };
  const scen = SCENARIOS.find(s => s.id === state.cfg.scenario) || SCENARIOS[0];
  Object.assign(state.resources, scen.resources);
  state.research.done = [...(scen.researchDone || [])];

  generateTerrain(state);
  scatterFlora(state);
  setupLanding(state, scen);
  scatterAnimals(state);
  for (let i = 0; i < scen.pawns; i++) spawnColonist(state, scen.guaranteedSkills?.[i]);
  assignRelations(state);
  spawnCookie(state);
  spawnCats(state);
  logEvent(state, `${state.cfg.colonyName} is founded on a frontier world. The tale begins…`, 'good');
  return state;
}

function generateTerrain(state) {
  const rng = state.rng;
  const coarse = (w, h, cell) => {
    const gw = Math.ceil(w / cell) + 2, gh = Math.ceil(h / cell) + 2;
    const g = new Float32Array(gw * gh);
    for (let i = 0; i < g.length; i++) g[i] = rng.next();
    return { at(x, y) {
      const fx = x / cell + 1, fy = y / cell + 1;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = fx - x0, ty = fy - y0;
      const s = (a, b) => a + (b - a) * (tx * tx * (3 - 2 * tx));
      const top = s(g[y0 * gw + x0], g[y0 * gw + x0 + 1]);
      const bot = s(g[(y0 + 1) * gw + x0], g[(y0 + 1) * gw + x0 + 1]);
      return top + (bot - top) * (ty * ty * (3 - 2 * ty));
    } };
  };
  const elev = coarse(GRID_W, GRID_H, 11), moist = coarse(GRID_W, GRID_H, 9);
  const T = state.terrain;
  for (let y = 0; y < GRID_H; y++) for (let x = 0; x < GRID_W; x++) {
    const e = elev.at(x, y) * 0.75 + moist.at(x, y) * 0.25;
    const m = moist.at(x, y);
    let t;
    if (e < 0.30) t = TILE.WATER;
    else if (e < 0.36) t = TILE.SAND;
    else if (e < 0.80) t = (m > 0.58 ? TILE.SOIL : TILE.GRASS);
    else if (e < 0.90) t = TILE.ROCKY;
    else t = TILE.MOUNTAIN;
    if ((x === 0 || y === 0 || x === GRID_W - 1 || y === GRID_H - 1) && rng.chance(0.7)) t = TILE.MOUNTAIN;
    T[y * GRID_W + x] = t;
  }
  // Landing clearing near the centre
  const landing = findLandArea(state, Math.floor(GRID_W / 2), Math.floor(GRID_H / 2), 9, 7, 400);
  state.landmarks.landing = { x: landing.x, y: landing.y };
  for (let y = landing.y - 2; y < landing.y + 5; y++) for (let x = landing.x - 3; x < landing.x + 6; x++) {
    if (inB(x, y)) T[y * GRID_W + x] = (x >= landing.x && x < landing.x + 3 && y >= landing.y && y < landing.y + 2) ? TILE.FLOOR : TILE.GRASS;
  }
  // Pumpkin patch soil patches (the sonshine patch)
  for (let p = 0; p < 3; p++) {
    const c = findLandArea(state, rng.int(8, GRID_W - 9), rng.int(6, GRID_H - 7), 5, 4, 200);
    for (let y = c.y; y < c.y + 4; y++) for (let x = c.x; x < c.x + 5; x++) if (inB(x, y) && T[y * GRID_W + x] !== TILE.WATER) T[y * GRID_W + x] = TILE.PUMPKIN_SOIL;
  }
  // Landmarks: Cookie's wreck (east), Lloyd's monolith (south-west), Hotfudge terminal (north-west)
  const ship = findLandArea(state, GRID_W - 10, Math.floor(GRID_H / 2), 8, 5, 600);
  state.landmarks.cookieShip = { x: ship.x, y: ship.y, w: 7, h: 4 };
  for (let y = ship.y; y < ship.y + 4; y++) for (let x = ship.x; x < ship.x + 7; x++) if (inB(x, y)) T[y * GRID_W + x] = TILE.ROCKY;
  const mono = findLandArea(state, 6, GRID_H - 8, 4, 4, 600);
  state.landmarks.monolith = { x: mono.x + 1, y: mono.y + 1 };
  for (let y = mono.y; y < mono.y + 4; y++) for (let x = mono.x; x < mono.x + 4; x++) if (inB(x, y)) T[y * GRID_W + x] = TILE.ROCKY;
  const term = findLandArea(state, 5, 5, 4, 4, 600);
  state.landmarks.terminal = { x: term.x + 1, y: term.y + 1 };
  for (let y = term.y; y < term.y + 4; y++) for (let x = term.x; x < term.x + 4; x++) if (inB(x, y)) T[y * GRID_W + x] = TILE.FLOOR;
}

function findLandArea(state, cx, cy, w, h, tries) {
  const rng = state.rng, T = state.terrain;
  let best = { x: clamp(cx, 2, GRID_W - w - 2), y: clamp(cy, 2, GRID_H - h - 2) }, bestScore = -1;
  for (let i = 0; i < tries; i++) {
    const x = clamp(cx + rng.int(-16, 16), 1, GRID_W - w - 1);
    const y = clamp(cy + rng.int(-12, 12), 1, GRID_H - h - 1);
    let score = 0;
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
      const t = T[yy * GRID_W + xx];
      if (t === TILE.GRASS || t === TILE.SOIL || t === TILE.FLOOR) score += 2;
      else if (t === TILE.ROCKY || t === TILE.SAND || t === TILE.PUMPKIN_SOIL) score += 1;
      else score -= 6;
    }
    score -= (Math.abs(x - cx) + Math.abs(y - cy)) * 0.05;
    if (score > bestScore) { bestScore = score; best = { x, y }; }
  }
  return best;
}

function scatterFlora(state) {
  const rng = state.rng, T = state.terrain, L = state.landmarks;
  const nearLandmarkInterior = (x, y) => {
    const s = L.cookieShip;
    if (x >= s.x - 1 && x < s.x + s.w + 1 && y >= s.y - 1 && y < s.y + s.h + 1) return true;
    const m = L.monolith, t = L.terminal;
    return (Math.abs(x - m.x) <= 2 && Math.abs(y - m.y) <= 2) || (Math.abs(x - t.x) <= 2 && Math.abs(y - t.y) <= 2);
  };
  const addFlora = (kind, x, y, extra = {}) => {
    state.flora[key(x, y)] = { id: state.nextId++, kind, x, y, growth: rng.range(0.5, 1), ...extra };
  };
  // apple grove near landing (Fiona's apples)
  for (let i = 0; i < 7; i++) {
    const x = L.landing.x + rng.int(-10, 13), y = L.landing.y + rng.int(-8, 10);
    if (inB(x, y) && !state.flora[key(x, y)] && ![TILE.WATER, TILE.MOUNTAIN].includes(T[y * GRID_W + x])) {
      addFlora('appleTree', x, y, { apples: rng.int(2, 4), hp: 40 });
    }
  }
  for (let i = 0; i < 1100; i++) {
    const x = rng.int(1, GRID_W - 2), y = rng.int(1, GRID_H - 2), k = key(x, y);
    if (state.flora[k] || nearLandmarkInterior(x, y)) continue;
    const t = T[y * GRID_W + x];
    if (t === TILE.WATER || t === TILE.MOUNTAIN) continue;
    const r = rng.next();
    if (t === TILE.GRASS || t === TILE.SOIL) {
      if (r < 0.16) addFlora(rng.chance(0.4) ? 'pine' : 'oak', x, y, { hp: 45 });
      else if (r < 0.20) addFlora('berryBush', x, y, { berries: rng.int(2, 4), hp: 15 });
      else if (r < 0.23) addFlora('flower', x, y, { hp: 5 });
    } else if (t === TILE.PUMPKIN_SOIL) {
      if (r < 0.55) addFlora('pumpkin', x, y, { hp: 10 });
    } else if (t === TILE.ROCKY) {
      if (r < 0.10) addFlora('rockDeposit', x, y, { hp: 80, steel: rng.int(20, 40), components: rng.chance(0.4) ? rng.int(2, 6) : 0 });
    } else if (t === TILE.SAND) {
      if (r < 0.02) addFlora('flower', x, y, { hp: 5 });
    }
  }
  rebuildBlocked(state);
}

function setupLanding(state, scen) {
  const L = state.landmarks.landing;
  // starting structures around the supply point
  const placeFree = (type, x, y) => {
    const def = BUILDINGS[type];
    state.buildings[state.nextId] = { id: state.nextId, type, x, y, w: def.w, h: def.h, built: true, progress: 1, workNeeded: def.work, hp: def.hp, seq: state.nextId };
    state.nextId++;
  };
  placeFree('campfire', L.x + 1, L.y + 3);
  placeFree('sleepSpot', L.x - 2, L.y);
  placeFree('sleepSpot', L.x + 3, L.y);
  placeFree('sleepSpot', L.x + 4, L.y);
  placeFree('torch', L.x, L.y + 2);
  // stockpile zone around the supply point
  for (let y = L.y - 1; y < L.y + 3; y++) for (let x = L.x - 1; x < L.x + 3; x++) state.zones.stockpile.push(key(x, y));
  // a few supply crates as scenery the colonists can haul from (abstracted into stock)
  rebuildBlocked(state);
}

function scatterAnimals(state) {
  const rng = state.rng, L = state.landmarks.landing;
  const landTile = (minLandingDist) => {
    for (let i = 0; i < 200; i++) {
      const x = rng.int(2, GRID_W - 3), y = rng.int(2, GRID_H - 3);
      const t = state.terrain[y * GRID_W + x];
      if (t === TILE.WATER || t === TILE.MOUNTAIN) continue;
      if (dist(x, y, L.x, L.y) < minLandingDist) continue;
      return { x, y };
    }
    return { x: L.x + 5, y: L.y + 5 };
  };
  for (let i = 0; i < 7; i++) { const p = landTile(10); spawnAnimal(state, 'grazer', p.x, p.y); }
  for (let i = 0; i < 5; i++) { const p = landTile(14); spawnAnimal(state, 'boar', p.x, p.y); }
}

export function spawnAnimal(state, kind, x, y, opts = {}) {
  const a = {
    id: state.nextId++, kind, name: opts.name || null,
    x: x + 0.5, y: y + 0.5, hp: kind === 'boar' ? 55 : kind === 'grazer' ? 70 : 22,
    maxHp: kind === 'boar' ? 55 : kind === 'grazer' ? 70 : 22,
    tamed: !!opts.tamed, masterId: opts.masterId ?? null, bond: opts.bond || 0,
    hunger: 70, wanderT: state.rng.range(0, 4), tx: x, ty: y, fleeT: 0, attackCd: 0,
    scale: opts.scale || 1, isBaby: !!opts.isBaby, haul: kind !== 'boar', follow: true,
    phase: state.rng.range(0, 6.28), dead: false, path: [],
  };
  state.animals.push(a);
  return a;
}

function spawnCats(state) {
  const L = state.landmarks.landing;
  const masters = state.pawns.filter(p => !p.isCookie);
  spawnAnimal(state, 'cat', L.x + 2, L.y + 2, { name: 'Sonshine', tamed: true, masterId: masters[0]?.id ?? null, bond: 60 });
  spawnAnimal(state, 'cat', L.x + 3, L.y + 1, { name: 'Orbit', tamed: true, masterId: masters[1]?.id ?? masters[0]?.id ?? null, bond: 55 });
}

// ------------------------------------------------------------------ pawns
export function makePawn(state, opts = {}) {
  const rng = state.rng;
  const bg = opts.backgroundObj || (opts.backgroundId && BACKGROUNDS.find(b => b.id === opts.backgroundId)) || rng.pick(BACKGROUNDS);
  const traits = [];
  const traitPool = [...TRAITS];
  for (let i = 0; i < 2 && traitPool.length; i++) {
    const t = traitPool.splice(rng.int(0, traitPool.length - 1), 1)[0];
    traits.push(t.id);
  }
  const skills = {};
  for (const w of WORK_TYPES) skills[w.id] = clamp(Math.round((bg.skills[w.id] ?? 0) + rng.range(0, 3.5)), 0, 14);
  skills.firefight = clamp(Math.round((bg.id === 'hunter' ? 7 : bg.id === 'brawler' ? 8 : 2) + rng.range(0, 4)), 0, 14);
  const incapable = new Set([...(bg.incapable || [])]);
  if (opts.hostile) incapable.delete('haul');
  const work = {};
  const sortedWorks = WORK_TYPES.filter(w => w.id !== 'firefight').sort((a, b) => (skills[b.id] || 0) - (skills[a.id] || 0));
  WORK_TYPES.forEach(w => { work[w.id] = incapable.has(w.id) ? 0 : 4; });
  if (sortedWorks[0] && !incapable.has(sortedWorks[0].id)) work[sortedWorks[0].id] = 2;
  if (sortedWorks[1] && !incapable.has(sortedWorks[1].id)) work[sortedWorks[1].id] = 3;
  work.haul = incapable.has('haul') ? 0 : Math.min(work.haul, 3);
  work.firefight = incapable.has('violence') ? 0 : 3;
  const weapon = opts.weapon || (bg.id === 'hunter' ? 'rifle' : bg.id === 'brawler' ? (rng.chance(0.5) ? 'blade' : 'pistol') : rng.chance(0.3) ? 'pistol' : 'fists');
  const p = {
    id: state.nextId++,
    name: opts.name || `${rng.pick(FIRST_NAMES)} ${rng.pick(NICKNAMES)}`,
    age: opts.age ?? rng.int(19, 62),
    backgroundId: bg.id, backgroundTitle: bg.title, backgroundDesc: bg.desc,
    traits, skills, skillXp: {}, incapable: [...incapable], work,
    relations: [], faction: opts.faction || (opts.hostile ? 'raider' : 'colony'),
    isCookie: !!opts.isCookie, isVisitor: !!opts.isVisitor,
    x: (opts.x ?? 0) + 0.5, y: (opts.y ?? 0) + 0.5, path: [], facing: rng.range(0, 6.28),
    hp: 100, maxHp: 100, pain: 0, downed: false, dead: false, sick: 0, tended: 0,
    needs: { food: opts.needs?.food ?? rng.range(55, 85), rest: rng.range(60, 90), rec: rng.range(45, 80), clothes: rng.range(50, 85) },
    mood: 60, moodBreakCd: 0, breakKind: null, breakT: 0,
    job: null, drafted: false, moveTarget: null, fireCd: 0, weapon,
    carry: null, bedId: null, sleeping: false, animPhase: rng.range(0, 6.28),
    skin: rng.pick(SKIN_TONES), hair: rng.pick(HAIR_COLORS), shirt: rng.pick(SHIRT_COLORS),
    wanderT: 0, idleT: 0, bloodlustT: 0, visitT: opts.visitT ?? 0,
    traitObjsCache: traits.map(id => TRAITS.find(t => t.id === id)).filter(Boolean),
  };
  return p;
}

function spawnColonist(state, guaranteedBgId) {
  const L = state.landmarks.landing;
  const p = makePawn(state, { backgroundId: guaranteedBgId || undefined, x: L.x + state.rng.int(0, 2), y: L.y + state.rng.int(1, 3) });
  state.pawns.push(p);
  return p;
}

function assignRelations(state) {
  const rng = state.rng;
  const ps = state.pawns;
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    const r = rng.next();
    if (r < 0.16) { ps[i].relations.push({ otherId: ps[j].id, type: 'friend' }); ps[j].relations.push({ otherId: ps[i].id, type: 'friend' }); }
    else if (r < 0.26) { ps[i].relations.push({ otherId: ps[j].id, type: 'rival' }); ps[j].relations.push({ otherId: ps[i].id, type: 'rival' }); }
    else if (r < 0.31) { ps[i].relations.push({ otherId: ps[j].id, type: 'partner' }); ps[j].relations.push({ otherId: ps[i].id, type: 'partner' }); }
  }
}

function spawnCookie(state) {
  if (state.pawns.some(p => p.isCookie)) return;
  const s = state.landmarks.cookieShip;
  const c = makePawn(state, {
    isCookie: true, name: 'Cookie', faction: 'colony', backgroundId: 'mechanic', weapon: 'fists',
    x: s.x + 3, y: s.y + 2,
  });
  c.skills.construct = 12; c.skills.research = 10; c.skills.haul = 8;
  c.work = { construct: 1, research: 2, haul: 2, plants: 4, cook: 0, craft: 3, animals: 4, medical: 4, firefight: 0 };
  c.incapable = ['cook'];
  c.dormant = true;
  state.pawns.push(c);
  return c;
}

// ------------------------------------------------------------------ grid / path
export function terrainAt(state, x, y) { return inB(x, y) ? state.terrain[y * GRID_W + x] : TILE.WATER; }

export function rebuildBlocked(state) {
  const blocked = new Set();
  for (const b of Object.values(state.buildings)) {
    const def = BUILDINGS[b.type] || {};
    if (!def.blocks) continue;
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) blocked.add(key(x, y));
  }
  for (const f of Object.values(state.flora)) {
    if (f.kind === 'tree' || f.kind === 'oak' || f.kind === 'pine' || f.kind === 'appleTree' || f.kind === 'rockDeposit') blocked.add(key(f.x, f.y));
  }
  const s = state.landmarks.cookieShip;
  if (s) for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) blocked.add(key(x, y));
  const m = state.landmarks.monolith, t = state.landmarks.terminal;
  if (m) blocked.add(key(m.x, m.y));
  if (t) blocked.add(key(t.x, t.y));
  state.blocked = blocked;
}

export function isPassable(state, x, y) {
  if (!inB(x, y)) return false;
  const t = state.terrain[y * GRID_W + x];
  if (t === TILE.WATER || t === TILE.MOUNTAIN) return false;
  return !state.blocked.has(key(x, y));
}

export function findPath(state, sx, sy, tx, ty) {
  sx = clamp(Math.round(sx), 0, GRID_W - 1); sy = clamp(Math.round(sy), 0, GRID_H - 1);
  tx = clamp(Math.round(tx), 0, GRID_W - 1); ty = clamp(Math.round(ty), 0, GRID_H - 1);
  if (sx === tx && sy === ty) return [];
  if (!isPassable(state, tx, ty)) return null;
  const open = [{ x: sx, y: sy, f: 0 }];
  const came = new Map(), gScore = new Map([[key(sx, sy), 0]]);
  const h = (x, y) => Math.abs(x - tx) + Math.abs(y - ty);
  let guard = 0;
  while (open.length && guard++ < 9000) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const cur = open.splice(bi, 1)[0];
    if (cur.x === tx && cur.y === ty) {
      const path = [];
      let k = key(tx, ty), cx = tx, cy = ty;
      while (came.has(k)) { path.unshift({ x: cx, y: cy }); const p = came.get(k); cx = p.x; cy = p.y; k = key(cx, cy); }
      return path;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!isPassable(state, nx, ny)) continue;
      if (dx && dy && (!isPassable(state, cur.x + dx, cur.y) || !isPassable(state, cur.x, cur.y + dy))) continue;
      const nk = key(nx, ny);
      const ng = (gScore.get(key(cur.x, cur.y)) || 0) + (dx && dy ? 1.41 : 1);
      if (ng < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, ng);
        came.set(nk, { x: cur.x, y: cur.y });
        open.push({ x: nx, y: ny, f: ng + h(nx, ny) });
      }
    }
  }
  return null;
}

export function findStandTile(state, tx, ty, fromX, fromY) {
  if (isPassable(state, tx, ty)) return { x: tx, y: ty };
  let best = null, bd = Infinity;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const x = tx + dx, y = ty + dy;
    if (!isPassable(state, x, y)) continue;
    const d = dist(x, y, fromX, fromY);
    if (d < bd) { bd = d; best = { x, y }; }
  }
  // widen search a bit for big buildings
  if (!best) {
    for (let r = 2; r <= 4 && !best; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const x = tx + dx, y = ty + dy;
        if (!isPassable(state, x, y)) continue;
        const d = dist(x, y, fromX, fromY);
        if (d < bd) { bd = d; best = { x, y }; }
      }
    }
  }
  return best;
}

function goTo(state, p, tx, ty, adjacent = false) {
  const t = tileOf(p);
  const target = adjacent ? findStandTile(state, tx, ty, t.x, t.y) : (isPassable(state, tx, ty) ? { x: tx, y: ty } : findStandTile(state, tx, ty, t.x, t.y));
  if (!target) { p.path = []; return false; }
  const path = findPath(state, t.x, t.y, target.x, target.y);
  if (!path) { p.path = []; return false; }
  p.path = path;
  return true;
}

function moveAlong(state, p, dtH, speedMul = 1) {
  if (!p.path) p.path = [];
  if (p.downed) speedMul *= 0.35;
  let speed = 26 * speedMul;
  for (const t of p.traitObjsCache || []) if (t.speedMul) speed *= t.speedMul;
  if (p.sick > 0) speed *= 0.6;
  if (p.pain > 40) speed *= 0.75;
  let budget = speed * dtH;
  while (budget > 0 && p.path.length) {
    const n = p.path[0];
    const txp = n.x + 0.5, typ = n.y + 0.5;
    const dx = txp - p.x, dy = typ - p.y, d = Math.hypot(dx, dy);
    if (d < 0.05) { p.path.shift(); continue; }
    const step = Math.min(budget, d);
    p.x += dx / d * step; p.y += dy / d * step;
    p.facing = Math.atan2(dy, dx);
    p.animPhase += step * 2.4;
    budget -= step;
    if (step >= d - 1e-6) p.path.shift();
  }
  return p.path.length === 0;
}

// ------------------------------------------------------------------ helpers
export function aliveColonists(state) { return state.pawns.filter(p => !p.dead && !p.isVisitor); }
export function activeColonists(state) { return state.pawns.filter(p => !p.dead && !p.isCookie); }

export function computeMood(state, p) {
  if (p.isCookie) return 100;
  const n = p.needs;
  let mood = 52;
  mood += (n.food - 50) * 0.35;
  mood += (n.rest - 50) * 0.4;
  mood += (n.rec - 50) * 0.25;
  mood += (n.clothes - 50) * 0.22;
  mood -= p.pain * 0.35;
  if (p.sick > 0) mood -= 14;
  const t = tileOf(p);
  // comforts nearby: torches, flowers, tables, thrones
  let beauty = 0;
  for (const b of Object.values(state.buildings)) {
    if (!b.built) continue;
    const def = BUILDINGS[b.type];
    if (def?.beauty && dist(b.x, b.y, t.x, t.y) < 6) beauty += def.beauty;
    if (b.type === 'table' && dist(b.x, b.y, t.x, t.y) < 2.5) beauty += 1;
  }
  let flowers = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const f = state.flora[key(t.x + dx, t.y + dy)];
    if (f?.kind === 'flower') flowers++;
  }
  mood += Math.min(8, beauty * 1.2 + flowers * 0.8);
  // pets bond
  if (state.animals.some(a => a.tamed && a.masterId === p.id && !a.dead)) mood += 5;
  // shelter: a built bed owned / nearby roof-ish structures at night
  const night = state.time.hour < 6 || state.time.hour >= 20;
  if (night && p.bedId && state.buildings[p.bedId]) mood += 4;
  // relationships nearby
  for (const rel of p.relations) {
    const o = state.pawns.find(q => q.id === rel.otherId);
    if (o && !o.dead && dist(o.x, o.y, p.x, p.y) < 5) mood += rel.type === 'rival' ? -6 : rel.type === 'partner' ? 6 : 3;
  }
  for (const tr of p.traitObjsCache || []) {
    if (tr.mood) mood += tr.mood;
    if (tr.haunted) {
      const m = state.landmarks.monolith;
      if (m && dist(m.x, m.y, t.x, t.y) < 9) mood -= 10;
    }
    if (tr.greedy) {
      if (!p.bedId) mood -= 6;
      if (n.clothes < 45) mood -= 5;
    }
    if (tr.bloodlust) mood += p.bloodlustT > 0 ? 12 : -3;
  }
  if (p.traitObjsCache?.some(tr => tr.moodDamp)) mood = 52 + (mood - 52) * 0.5;
  return clamp(mood, 0, 100);
}

function gainXp(state, p, work, hours) {
  const rate = hours * 0.55;
  p.skillXp[work] = (p.skillXp[work] || 0) + rate;
  if (p.skillXp[work] >= 6) {
    p.skillXp[work] -= 6;
    if ((p.skills[work] || 0) < 20) p.skills[work] = clamp((p.skills[work] || 0) + 1, 0, 20);
  }
}

function workSpeedMul(p) {
  let m = 1;
  for (const t of p.traitObjsCache || []) if (t.workMul) m *= t.workMul;
  return m;
}

export function damagePawn(state, target, amount, source = null) {
  if (!target || target.dead) return;
  target.hp -= amount;
  target.pain = clamp(100 - target.hp, 0, 90);
  if (source?.traitObjsCache?.some(t => t.bloodlust)) source.bloodlustT = 6;
  const isHostile = target.faction === 'raider' || target.faction === 'anomaly';
  if (target.hp <= 0) {
    if (!isHostile && !target.isCookie && target.hp > -30) {
      if (!target.downed) { target.downed = true; clearJob(state, target); logEvent(state, `${target.name} is downed!`, 'bad'); }
    } else {
      killPawn(state, target, source);
    }
  }
}

function killPawn(state, p, source = null) {
  if (p.dead) return;
  p.dead = true; p.hp = 0;
  clearJob(state, p);
  if (p.carry) { dropItem(state, p.carry.kind, p.x, p.y, p.carry.amount); p.carry = null; }
  if (p.faction === 'raider' || p.faction === 'anomaly') {
    state.stats.kills++;
    for (const a of state.pawns) if (a.traitObjsCache?.some(t => t.bloodlust)) a.bloodlustT = 8;
    if (state.rng.chance(0.6)) dropItem(state, state.rng.pick(['components', 'steel', 'rawFood']), p.x, p.y, state.rng.int(1, 3));
    logEvent(state, `A hostile is down. (${state.stats.kills} total)`, 'good');
  } else if (!p.isCookie) {
    logEvent(state, `${p.name} has died. The colony feels the loss.`, 'bad');
    for (const rel of p.relations) {
      const o = state.pawns.find(q => q.id === rel.otherId);
      if (o && !o.dead) o.moodBreakCd = Math.max(o.moodBreakCd, 0); // grief applied via recentDeathT below
      if (o) o.griefT = 72;
    }
  }
}

export function dropItem(state, kind, x, y, amount = 1) {
  const t = tileOf({ x, y });
  const item = { id: state.nextId++, kind, x: t.x, y: t.y, amount };
  state.items.push(item);
  return item;
}

function nearestStorageTile(state, x, y) {
  const L = state.landmarks.landing;
  const zone = state.zones.stockpile.map(k => { const [a, b] = k.split(',').map(Number); return { x: a, y: b }; });
  const cands = zone.length ? zone : [{ x: L.x, y: L.y }];
  let best = cands[0], bd = Infinity;
  for (const c of cands) { const d = dist(c.x, c.y, x, y); if (d < bd) { bd = d; best = c; } }
  const stand = findStandTile(state, best.x, best.y, x, y);
  return stand || { x: L.x, y: L.y };
}

function buildingAtTile(state, x, y) {
  for (const b of Object.values(state.buildings)) if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) return b;
  return null;
}

function hasBuilt(state, pred) { return Object.values(state.buildings).some(b => b.built && pred(b, BUILDINGS[b.type])); }
function findBuilt(state, pred) { return Object.values(state.buildings).find(b => b.built && pred(b, BUILDINGS[b.type])); }

// ------------------------------------------------------------------ jobs
function clearJob(state, p) {
  if (p.job?.claim && state.claims[p.job.claim] === p.id) delete state.claims[p.job.claim];
  p.job = null; p.path = [];
}
const claimOk = (state, p, claim) => !state.claims[claim] || state.claims[claim] === p.id;
function setJob(state, p, job) {
  clearJob(state, p);
  p.job = job;
  if (job.claim) state.claims[job.claim] = p.id;
  return job;
}

function nearestFlora(state, p, pred, maxDist = Infinity) {
  let best = null, bd = maxDist;
  for (const f of Object.values(state.flora)) {
    if (!pred(f)) continue;
    const d = dist(f.x, f.y, p.x, p.y);
    if (d < bd) { bd = d; best = f; }
  }
  return best;
}

function tryAssignWork(state, p) {
  // always drop off carried goods before starting something new
  if (p.carry && p.carry.amount > 0) {
    const s = nearestStorageTile(state, p.x, p.y);
    setJob(state, p, { kind: 'deposit', phase: 'goto', tx: s.x, ty: s.y, workLeft: 0.05, claim: null });
    goTo(state, p, s.x, s.y);
    return true;
  }
  const rng = state.rng;
  const order = WORK_TYPES.filter(w => (p.work[w.id] || 0) > 0).sort((a, b) => p.work[a.id] - p.work[b.id]);
  for (const w of order) {
    const job = findTaskForWork(state, p, w.id);
    if (job) { setJob(state, p, job); return true; }
  }
  // fallback: wander / sightsee
  const t = tileOf(p);
  const tx = clamp(t.x + rng.int(-7, 7), 1, GRID_W - 2), ty = clamp(t.y + rng.int(-7, 7), 1, GRID_H - 2);
  if (isPassable(state, tx, ty) && goTo(state, p, tx, ty)) {
    setJob(state, p, { kind: 'idle', phase: 'goto', workLeft: rng.range(0.4, 1.4), claim: null });
    return true;
  }
  return false;
}

function findTaskForWork(state, p, work) {
  const t = tileOf(p);
  switch (work) {
    case 'firefight': {
      const f = state.fires[0];
      if (f && dist(f.x, f.y, p.x, p.y) < 45) return { kind: 'extinguish', phase: 'goto', tx: f.x, ty: f.y, workLeft: 0.22, claim: 'fire:' + f.x + ',' + f.y };
      return null;
    }
    case 'medical': {
      const patient = state.pawns.find(q => q !== p && !q.dead && !q.isCookie && (q.downed || q.sick > 0 || q.hp < 55));
      if (patient) return { kind: 'tend', phase: 'goto', targetPawnId: patient.id, workLeft: 0.35, claim: 'tend:' + patient.id };
      return null;
    }
    case 'construct': {
      // Cookie ship repairs if available (Cookie does this herself, humans help)
      const cs = state.landmarks.cookieShip;
      if (state.endings.cookie.recruited && state.endings.cookie.integrity < 100 && state.resources.components > 0) {
        return { kind: 'repairShip', phase: 'goto', tx: cs.x + 3, ty: cs.y + cs.h, adjacent: true, workLeft: 0.3, claim: 'repairShip' };
      }
      const sites = Object.values(state.buildings).filter(b => !b.built).sort((a, b) => a.seq - b.seq);
      if (sites.length) {
        const b = sites[0];
        if (claimOk(state, p, 'build:' + b.id)) return { kind: 'build', phase: 'goto', buildingId: b.id, tx: b.x, ty: b.y, adjacent: true, workLeft: 0.2, claim: 'build:' + b.id };
      }
      return null;
    }
    case 'plants': {
      // designated harvest first
      for (const k of state.designated.harvest) {
        const f = state.flora[k];
        if (f && isHarvestable(f) && claimOk(state, p, 'harvest:' + f.id)) return { kind: 'harvest', phase: 'goto', floraId: f.id, tx: f.x, ty: f.y, adjacent: true, workLeft: 0.3, claim: 'harvest:' + f.id };
      }
      // mature wild food
      const wild = nearestFlora(state, p, f => isHarvestable(f) && claimOk(state, p, 'harvest:' + f.id), 24);
      if (wild) return { kind: 'harvest', phase: 'goto', floraId: wild.id, tx: wild.x, ty: wild.y, adjacent: true, workLeft: 0.3, claim: 'harvest:' + wild.id };
      // sow empty farm tiles
      if (state.research.done.includes('planting')) {
        for (const k of state.zones.farm) {
          if (state.flora[k]) continue;
          const [x, y] = k.split(',').map(Number);
          if (claimOk(state, p, 'sow:' + k)) return { kind: 'sow', phase: 'goto', tx: x, ty: y, adjacent: true, workLeft: 0.2, claim: 'sow:' + k };
        }
      }
      // chop designated, else nearest tree when wood runs low, else any tree
      for (const k of state.designated.chop) {
        const f = state.flora[k];
        if (f && (f.kind === 'oak' || f.kind === 'pine' || f.kind === 'appleTree') && claimOk(state, p, 'chop:' + f.id)) {
          return { kind: 'chop', phase: 'goto', floraId: f.id, tx: f.x, ty: f.y, adjacent: true, workLeft: 0.35, claim: 'chop:' + f.id };
        }
      }
      const tree = nearestFlora(state, p, f => (f.kind === 'oak' || f.kind === 'pine') && claimOk(state, p, 'chop:' + f.id), state.resources.wood < 40 ? 34 : 10);
      if (tree) return { kind: 'chop', phase: 'goto', floraId: tree.id, tx: tree.x, ty: tree.y, adjacent: true, workLeft: 0.35, claim: 'chop:' + tree.id };
      return null;
    }
    case 'cook': {
      if (!state.research.done.includes('cooking')) return null;
      if (!hasBuilt(state, (b, d) => d?.cook)) return null;
      if (state.resources.rawFood >= 2 && state.resources.meals < Math.max(6, state.resources.rawFood)) {
        return { kind: 'cook', phase: 'goto', tx: 0, ty: 0, workLeft: 0.45, claim: 'cook:' + p.id };
      }
      return null;
    }
    case 'research': {
      const bench = findBuilt(state, (b, d) => d?.research);
      const cur = state.research.current;
      if (bench && cur && !state.research.done.includes(cur)) {
        return { kind: 'research', phase: 'goto', buildingId: bench.id, tx: bench.x, ty: bench.y, adjacent: true, workLeft: 1, claim: 'research' };
      }
      return null;
    }
    case 'craft': {
      if (!state.research.done.includes('tailoring')) return null;
      const bench = findBuilt(state, (b, d) => d?.craft);
      if (bench && state.resources.cloth >= 2 && state.resources.garments < activeColonists(state).length * 2) {
        return { kind: 'craft', phase: 'goto', buildingId: bench.id, tx: bench.x, ty: bench.y, adjacent: true, workLeft: 0.7, claim: 'craft:' + p.id };
      }
      return null;
    }
    case 'animals': {
      // designated hunt carries are handled via orders; gentle taming here
      if (state.resources.rawFood >= 2) {
        let best = null, bd = 34;
        for (const a of state.animals) {
          if (a.dead || a.tamed) continue;
          if (a.kind === 'boar' && state.rng.chance(0.7)) continue;
          const d = dist(a.x, a.y, p.x, p.y);
          if (d < bd && claimOk(state, p, 'tame:' + a.id)) { bd = d; best = a; }
        }
        if (best) return { kind: 'tame', phase: 'goto', animalId: best.id, tx: Math.floor(best.x), ty: Math.floor(best.y), adjacent: true, workLeft: 0.3, claim: 'tame:' + best.id };
      }
      if (state.resources.rawFood < 12) {
        const prey = state.animals.filter(a => !a.dead && !a.tamed && (a.kind === 'grazer' || a.kind === 'boar'))
          .sort((a, b) => dist(a.x, a.y, p.x, p.y) - dist(b.x, b.y, p.x, p.y))[0];
        if (prey) return { kind: 'hunt', phase: 'goto', animalId: prey.id, workLeft: 0.1, claim: 'hunt:' + prey.id };
      }
      return null;
    }
    case 'haul': {
      if (p.carry) {
        const s = nearestStorageTile(state, p.x, p.y);
        return { kind: 'deposit', phase: 'goto', tx: s.x, ty: s.y, workLeft: 0.05, claim: null };
      }
      let best = null, bd = 70;
      for (const it of state.items) {
        const d = dist(it.x, it.y, p.x, p.y);
        if (d < bd) { bd = d; best = it; }
      }
      if (best) return { kind: 'haul', phase: 'goto', itemId: best.id, tx: best.x, ty: best.y, workLeft: 0.1, claim: 'haul:' + best.id };
      return null;
    }
  }
  void t;
  return null;
}

function isHarvestable(f) {
  if (!f) return false;
  if (f.kind === 'berryBush') return (f.berries || 0) > 0;
  if (f.kind === 'appleTree') return (f.apples || 0) > 0;
  if (f.kind === 'pumpkin') return f.growth >= 0.85;
  if (f.kind === 'crop') return f.growth >= 1;
  return false;
}

function updateJob(state, p, dt) {
  const job = p.job;
  if (!job) return;
  const done = () => clearJob(state, p);
  job.workLeft = (job.workLeft ?? 0);
  // dynamic retarget for moving animals
  if ((job.kind === 'tame' || job.kind === 'hunt') && job.animalId != null) {
    const a = state.animals.find(x => x.id === job.animalId);
    if (!a || a.dead || (job.kind === 'tame' && a.tamed)) return done();
    job.tx = Math.floor(a.x); job.ty = Math.floor(a.y);
    if (job.phase === 'goto' && dist(a.x, a.y, p.x, p.y) > 2.2 && !p.path.length) {
      if (!goTo(state, p, job.tx, job.ty, true)) return done();
    }
  }
  if (job.phase === 'goto') {
    const arrived = moveAlong(state, p, dt);
    if (!p.path.length && arrived) job.phase = 'work';
    else if (arrived) job.phase = 'work';
    if (job.phase !== 'work') return;
  }
  // ---- work phase ----
  const ws = workSpeedMul(p);
  switch (job.kind) {
    case 'idle': {
      job.workLeft -= dt;
      if (job.workLeft <= 0) done();
      return;
    }
    case 'chop': {
      job.workLeft -= dt * ws;
      gainXp(state, p, 'plants', dt);
      if (job.workLeft <= 0) {
        const f = floraById(state, job.floraId);
        if (f) {
          delete state.flora[key(f.x, f.y)];
          removeFrom(state.designated.chop, key(f.x, f.y));
          rebuildBlocked(state);
          if (p.carry && p.carry.kind !== 'wood') dropItem(state, p.carry.kind, p.x, p.y, p.carry.amount);
          p.carry = { kind: 'wood', amount: 5 };
          logEvent(state, `${p.name} felled a tree (+5 wood when hauled).`, 'info');
        }
        done();
      }
      return;
    }
    case 'harvest': {
      job.workLeft -= dt * ws;
      if (job.workLeft <= 0) {
        const f = floraById(state, job.floraId);
        if (f) {
          if (p.carry && p.carry.kind !== 'rawFood') dropItem(state, p.carry.kind, p.x, p.y, p.carry.amount);
          if (f.kind === 'berryBush') { f.berries = 0; f.regrowT = 30; p.carry = { kind: 'rawFood', amount: 3 }; }
          else if (f.kind === 'appleTree') { const n = f.apples || 0; f.apples = 0; f.regrowT = 40; p.carry = { kind: 'rawFood', amount: Math.max(1, n) }; }
          else if (f.kind === 'pumpkin') { delete state.flora[key(f.x, f.y)]; p.carry = { kind: 'rawFood', amount: 4 }; }
          else if (f.kind === 'crop') { delete state.flora[key(f.x, f.y)]; p.carry = { kind: 'rawFood', amount: 5 }; if (state.rng.chance(0.4)) dropItem(state, 'cloth', f.x, f.y, 1); }
          gainXp(state, p, 'plants', dt * 2);
          const bonus = p.traitObjsCache?.find(t => t.plantMul);
          if (bonus && f.kind === 'crop') p.carry.amount += 1;
        }
        done();
      }
      return;
    }
    case 'sow': {
      job.workLeft -= dt * ws;
      if (job.workLeft <= 0) {
        const k = key(job.tx, job.ty);
        if (!state.flora[k]) state.flora[k] = { id: state.nextId++, kind: 'crop', x: job.tx, y: job.ty, growth: 0.05, hp: 12 };
        gainXp(state, p, 'plants', dt);
        done();
      }
      return;
    }
    case 'haul': {
      const idx = state.items.findIndex(i => i.id === job.itemId);
      if (idx < 0) return done();
      const it = state.items[idx];
      if (!p.carry) p.carry = { kind: it.kind, amount: 0 };
      if (p.carry.kind !== it.kind) return done();
      const take = Math.min(it.amount, 25 - p.carry.amount);
      p.carry.amount += take; it.amount -= take;
      if (it.amount <= 0) state.items.splice(idx, 1);
      job.kind = 'deposit';
      const s = nearestStorageTile(state, p.x, p.y);
      job.tx = s.x; job.ty = s.y; job.phase = 'goto'; job.workLeft = 0.05;
      goTo(state, p, s.x, s.y);
      return;
    }
    case 'deposit': {
      if (p.carry) {
        state.resources[p.carry.kind] = (state.resources[p.carry.kind] || 0) + p.carry.amount;
        p.carry = null;
      }
      return done();
    }
    case 'build': {
      const b = state.buildings[job.buildingId];
      if (!b || b.built) return done();
      const def = BUILDINGS[b.type] || SHIP_PARTS.find(s => s.id === b.type) || {};
      const rate = dt * ws * (0.7 + (p.skills.construct || 0) * 0.035);
      b.progress = clamp(b.progress + rate, 0, 1);
      b.hp = Math.max(1, def.hp * b.progress);
      gainXp(state, p, 'construct', dt);
      if (b.progress >= 1) {
        b.built = true; b.hp = def.hp || 100;
        rebuildBlocked(state);
        if (def.bed) assignBed(state, b);
        if (SHIP_PARTS.some(s => s.id === b.type)) {
          state.endings.ship.partsBuilt[b.type] = true;
          logEvent(state, `${def.name || b.type} complete! (${Object.keys(state.endings.ship.partsBuilt).length}/5 assemblies)`, 'good');
          state.uiEvents.push({ kind: 'good', message: `Ship assembly complete: ${def.name || b.type}` });
        } else {
          logEvent(state, `${def.name || b.type} built by ${p.name}.`, 'info');
        }
        if (b.type === 'stabilizer') logEvent(state, 'The Lloyd stabilizer hums. Something ancient notices.', 'bad');
      }
      return done();
    }
    case 'cook': {
      job.workLeft -= dt * ws;
      if (job.workLeft <= 0) {
        if (state.resources.rawFood >= 2) {
          state.resources.rawFood -= 2;
          state.resources.meals += 1;
          state.stats.mealsCooked++;
          gainXp(state, p, 'cook', dt * 2);
          job.workLeft = 0.45;
          if (state.resources.rawFood < 2) done();
        } else done();
      }
      return;
    }
    case 'research': {
      const cur = state.research.current;
      const def = RESEARCH.find(r => r.id === cur);
      if (!def) return done();
      const gain = dt * (13 + (p.skills.research || 0) * 2.4) * ws;
      state.research.progress[cur] = (state.research.progress[cur] || 0) + gain;
      gainXp(state, p, 'research', dt);
      if (state.research.progress[cur] >= def.cost) {
        state.research.done.push(cur);
        state.stats.researchDone++;
        state.research.current = null;
        logEvent(state, `Research complete: ${def.name} — ${def.unlocks}.`, 'good');
        state.uiEvents.push({ kind: 'good', message: `Unlocked: ${def.name}` });
        return done();
      }
      return;
    }
    case 'craft': {
      job.workLeft -= dt * ws;
      if (job.workLeft <= 0) {
        if (state.resources.cloth >= 2) {
          state.resources.cloth -= 2;
          state.resources.garments += 1;
          gainXp(state, p, 'craft', dt * 2);
          job.workLeft = 0.7;
          if (state.resources.cloth < 2) done();
        } else done();
      }
      return;
    }
    case 'tame': {
      const a = state.animals.find(x => x.id === job.animalId);
      if (!a || a.dead || a.tamed) return done();
      if (state.resources.rawFood < 1) return done();
      state.resources.rawFood -= 1;
      let chance = 0.3 + (p.skills.animals || 0) * 0.035;
      if (p.traitObjsCache?.some(t => t.tameMul)) chance *= 1.6;
      if (a.kind === 'cat') chance += 0.25;
      if (a.kind === 'boar') chance -= 0.12;
      if (state.rng.chance(clamp(chance, 0.05, 0.95))) {
        a.tamed = true; a.masterId = p.id; a.bond = 40;
        state.stats.animalsTamed++;
        gainXp(state, p, 'animals', 1);
        logEvent(state, `${p.name} tamed ${a.kind === 'cat' ? (a.name || 'a cat') : 'a ' + a.kind}!`, 'good');
      } else {
        logEvent(state, `${p.name}'s attempt to tame the ${a.kind} fails…`, 'bad');
        if (a.kind === 'boar') { damagePawn(state, p, state.rng.range(6, 14), null); a.fleeT = 0; }
        else a.fleeT = 3;
      }
      return done();
    }
    case 'hunt': {
      const a = state.animals.find(x => x.id === job.animalId);
      if (!a || a.dead) return done();
      p.attackCd = (p.attackCd || 0) - dt;
      const d = dist(a.x, a.y, p.x, p.y);
      if (d > 2.4) { if (!p.path.length) goTo(state, p, Math.floor(a.x), Math.floor(a.y), true); moveAlong(state, p, dt, 1.15); return; }
      if ((p.attackCd || 0) <= 0) {
        p.attackCd = 0.12;
        const w = WEAPONS[p.weapon] || WEAPONS.fists;
        const dmg = w.dmg * (0.8 + state.rng.next() * 0.5);
        a.hp -= dmg; a.fleeT = 2;
        spawnTracer(state, p.x, p.y - 0.3, a.x, a.y - 0.2, false);
        if (a.kind === 'boar' && state.rng.chance(0.4)) damagePawn(state, p, state.rng.range(4, 10), null);
        if (a.hp <= 0) {
          a.dead = true;
          const meat = a.kind === 'grazer' ? 6 : a.kind === 'boar' ? 5 : 2;
          dropItem(state, 'rawFood', a.x, a.y, meat);
          if (a.kind === 'grazer' && state.rng.chance(0.5)) dropItem(state, 'cloth', a.x, a.y, 2);
          logEvent(state, `${p.name} hunted a ${a.kind} (+${meat} raw food).`, 'info');
          removeFrom(state.designated.hunt, a.id);
          return done();
        }
      }
      return;
    }
    case 'eat': {
      job.workLeft -= dt;
      if (job.workLeft <= 0) {
        if (state.resources.meals > 0) { state.resources.meals--; p.needs.food = clamp(p.needs.food + 75, 0, 100); p.needs.rec = clamp(p.needs.rec + 8, 0, 100); }
        else if (state.resources.rawFood > 0) { state.resources.rawFood--; p.needs.food = clamp(p.needs.food + 42, 0, 100); p.needs.rec = clamp(p.needs.rec - 4, 0, 100); }
        done();
      }
      return;
    }
    case 'sleep': {
      p.sleeping = true;
      const nightOwl = p.traitObjsCache?.some(t => t.nightOwl);
      const isNight = state.time.hour < 6 || state.time.hour >= 19;
      const rate = (nightOwl === isNight ? 13 : 8) * (p.bedQuality || 0.55);
      p.needs.rest = clamp(p.needs.rest + dt * rate * 4, 0, 100);
      if (p.sick > 0 && state.buildings[p.bedId]?.type === 'hospitalBed') p.needs.rest += dt * 2;
      if (p.needs.rest >= 92) { p.sleeping = false; done(); }
      return;
    }
    case 'recreate': {
      job.workLeft -= dt;
      p.needs.rec = clamp(p.needs.rec + dt * 26, 0, 100);
      if (job.workLeft <= 0) done();
      return;
    }
    case 'tend': {
      const patient = state.pawns.find(q => q.id === job.targetPawnId);
      if (!patient || patient.dead || (!patient.downed && patient.sick <= 0 && patient.hp >= 80)) return done();
      job.workLeft -= dt * ws;
      if (job.workLeft <= 0) {
        const med = state.research.done.includes('medicine') && state.resources.medicine > 0;
        if (med) state.resources.medicine--;
        const heal = med ? 38 : 20;
        patient.hp = clamp(patient.hp + heal, 0, patient.maxHp);
        patient.pain = clamp(100 - patient.hp, 0, 90);
        if (patient.hp > 5) patient.downed = false;
        if (patient.sick > 0) patient.sick = Math.max(0, patient.sick - (med ? 36 : 14));
        patient.tended = 24;
        gainXp(state, p, 'medical', dt * 3);
        logEvent(state, `${p.name} tended ${patient.name} (+${heal} HP).`, 'info');
        return done();
      }
      return;
    }
    case 'extinguish': {
      job.workLeft -= dt;
      if (job.workLeft <= 0) {
        const idx = state.fires.findIndex(f => f.x === job.tx && f.y === job.ty);
        if (idx >= 0) { state.fires.splice(idx, 1); logEvent(state, `${p.name} put out a fire.`, 'good'); }
        return done();
      }
      return;
    }
    case 'repairShip': {
      if (state.resources.components <= 0) return done();
      job.workLeft -= dt * ws * (p.isCookie ? 2.2 : 1);
      if (job.workLeft <= 0) {
        if (state.resources.components > 0) {
          state.resources.components--;
          state.endings.cookie.integrity = clamp(state.endings.cookie.integrity + (p.isCookie ? 4 : 2.2), 0, 100);
          gainXp(state, p, 'construct', dt);
          if (state.endings.cookie.integrity >= 100) {
            logEvent(state, 'Cookie\u2019s ship is fully repaired and fueled for departure!', 'good');
            state.uiEvents.push({ kind: 'good', message: 'Cookie\u2019s ship is ready to launch!' });
            return done();
          }
          job.workLeft = 0.3;
        } else return done();
      }
      return;
    }
    case 'investigate': {
      job.workLeft -= dt;
      if (job.workLeft <= 0) {
        const c = state.pawns.find(x => x.isCookie);
        if (c && c.dormant) {
          c.dormant = false;
          state.endings.cookie.recruited = true;
          state.flags.cookieMet = true;
          logEvent(state, 'Cookie wakes up! She\u2019s an ancient maintenance bot — and she remembers this wreck backwards. She joins the colony.', 'good');
          state.uiEvents.push({ kind: 'good', message: 'Cookie has joined the colony!' });
        }
        return done();
      }
      return;
    }
    case 'visit': {
      job.workLeft -= dt;
      if (job.workLeft <= 0) {
        if (job.visitKind === 'monolith') { state.flags.monolithSeen = true; logEvent(state, `${p.name} stands before the monolith. It is listening. (Lloyd route unlocked in Goals)`, 'bad'); }
        if (job.visitKind === 'terminal') { state.flags.terminalSeen = true; logEvent(state, `${p.name} wakes the dusty terminal… HOTFUDGE is reachable. (Map route unlocked in Goals)`, 'good'); }
        return done();
      }
      return;
    }
    case 'move': {
      return; // drafted movement handled in combat update
    }
    default:
      return done();
  }
}

function floraById(state, id) {
  for (const f of Object.values(state.flora)) if (f.id === id) return f;
  return null;
}
function removeFrom(arr, v) { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); }

function assignBed(state, building) {
  const def = BUILDINGS[building.type];
  if (!def?.bed) return;
  const slots = building.type === 'bed' ? 2 : 1;
  for (const p of state.pawns) {
    if (p.dead || p.isCookie || p.bedId) continue;
    let taken = 0;
    for (const q of state.pawns) if (q.bedId === building.id) taken++;
    if (taken < slots) { p.bedId = building.id; break; }
  }
}

export function spawnTracer(state, x1, y1, x2, y2, hostile) {
  state.projectiles.push({ x1, y1, x2, y2, life: 0.14, hostile: !!hostile });
  if (state.projectiles.length > 60) state.projectiles.shift();
}

// ------------------------------------------------------------------ pawn update
function updatePawnNeeds(state, p, dt) {
  if (p.isCookie) { p.mood = 100; return; }
  const n = p.needs;
  n.food = clamp(n.food - dt * 1.55, 0, 100);
  n.rec = clamp(n.rec - dt * 1.15, 0, 100);
  n.clothes = clamp(n.clothes - dt * 0.22, 0, 100);
  if (!p.sleeping) n.rest = clamp(n.rest - dt * 1.5, 0, 100);
  const cold = state.story.weather.type === 'coldSnap';
  if (cold) n.rest = clamp(n.rest - dt * 0.5, 0, 100);
  if (p.griefT > 0) p.griefT -= dt;
  if (p.bloodlustT > 0) p.bloodlustT -= dt;
  // gradual healing
  if (p.hp > 0 && p.hp < p.maxHp) {
    const hospital = p.bedId && state.buildings[p.bedId]?.built && state.buildings[p.bedId]?.type === 'hospitalBed';
    const healRate = hospital ? 2.4 : p.tended > 0 ? 1.6 : 0.55;
    p.hp = clamp(p.hp + dt * healRate * (p.sick > 0 ? 0.4 : 1), 0, p.maxHp);
    p.pain = clamp(100 - p.hp, 0, 90);
    if (p.hp > 12 && p.downed) p.downed = false;
  }
  if (p.tended > 0) p.tended -= dt;
  if (p.sick > 0) {
    p.sick = Math.max(0, p.sick - dt * (state.research.done.includes('medicine') ? 0.5 : 0.22));
    if (state.rng.chance(dt * 0.004)) { damagePawn(state, p, 4, null); logEvent(state, `${p.name}'s illness worsens.`, 'bad'); }
  }
  // auto-equip garments when near storage and shabby
  if (n.clothes < 32 && state.resources.garments > 0 && dist(p.x, p.y, state.landmarks.landing.x, state.landmarks.landing.y) < 10) {
    state.resources.garments--;
    n.clothes = clamp(n.clothes + 55, 0, 100);
  }
  p.mood = computeMood(state, p);
  if (p.griefT > 0) p.mood = clamp(p.mood - 14, 0, 100);
  // mental breaks
  if (p.moodBreakCd > 0) p.moodBreakCd -= dt;
  if (!p.downed && p.mood < 24 && p.moodBreakCd <= 0 && state.rng.chance(dt * 0.02 * (24 - p.mood + 4))) {
    p.moodBreakCd = 30;
    const roll = state.rng.next();
    if (roll < 0.35) {
      p.breakKind = 'daze'; p.breakT = 3;
      clearJob(state, p);
      logEvent(state, `${p.name} is in a mental daze, wandering aimlessly.`, 'bad');
    } else if (roll < 0.6) {
      p.breakKind = 'tantrum'; p.breakT = 2;
      clearJob(state, p);
      damageBuildingNear(state, p);
      logEvent(state, `${p.name} throws a tantrum and smashes things!`, 'bad');
    } else if (roll < 0.8) {
      p.breakKind = 'wander'; p.breakT = 4;
      clearJob(state, p);
      logEvent(state, `${p.name} storms off for a long sad walk.`, 'bad');
    } else {
      p.breakKind = 'fire'; p.breakT = 1.5;
      clearJob(state, p);
      const t = tileOf(p);
      ignite(state, t.x, t.y);
      logEvent(state, `${p.name} snaps and starts a fire!`, 'bad');
    }
    p.mood = clamp(p.mood + 18, 0, 100);
  }
}

function damageBuildingNear(state, p) {
  const t = tileOf(p);
  for (const b of Object.values(state.buildings)) {
    if (dist(b.x, b.y, t.x, t.y) < 3 && b.hp > 0) {
      b.hp -= 25;
      dropFloaterText(state, p.x, p.y - 1, 'SMASH!');
      if (b.hp <= 0) destroyBuilding(state, b, false);
      return;
    }
  }
}

export function dropFloaterText(state, x, y, text) {
  // lightweight: piggybacks on projectiles list as a "text ping" the renderer can read via events
  state.uiEvents.push({ kind: 'info', message: text });
  void x; void y;
}

function ignite(state, x, y) {
  if (!inB(x, y)) return;
  const f = state.flora[key(x, y)];
  const b = buildingAtTile(state, x, y);
  const flammable = (f && ['oak', 'pine', 'appleTree', 'berryBush', 'pumpkin'].includes(f.kind)) || (b && BUILDINGS[b.type]?.flammable);
  if (!flammable) return;
  if (state.fires.some(s => s.x === x && s.y === y)) return;
  state.fires.push({ x, y, hp: 30, t: 0 });
}

export function updatePawn(state, p, dt) {
  if (p.dead) return;
  updatePawnNeeds(state, p, dt);

  // mental break behaviours override work
  if (p.breakT > 0 && !p.isCookie) {
    p.breakT -= dt;
    if (p.breakKind === 'daze' || p.breakKind === 'wander') {
      moveAlong(state, p, dt, 0.55);
      if (!p.path.length) {
        const t = tileOf(p);
        goTo(state, p, clamp(t.x + state.rng.int(-9, 9), 1, GRID_W - 2), clamp(t.y + state.rng.int(-9, 9), 1, GRID_H - 2));
      }
    } else if (p.breakKind === 'tantrum') {
      if (state.rng.chance(dt * 1.5)) damageBuildingNear(state, p);
      moveAlong(state, p, dt, 0.8);
      if (!p.path.length) { const t = tileOf(p); goTo(state, p, clamp(t.x + state.rng.int(-5, 5), 1, GRID_W - 2), clamp(t.y + state.rng.int(-5, 5), 1, GRID_H - 2)); goTo(state, p, t.x, t.y); }
    }
    if (p.breakT <= 0) p.breakKind = null;
    return;
  }

  // Cookie dormant
  if (p.isCookie && p.dormant) return;

  // drafted: player-controlled combat movement
  if (p.drafted && !p.isCookie) {
    updateDraftedCombat(state, p, dt);
    return;
  }

  // raid threat: non-drafted colonists flee gunfire toward home, unless fearless
  const danger = state.raiders.find(r => !r.dead && dist(r.x, r.y, p.x, p.y) < 9)
    || state.animals.find(a => !a.dead && !a.tamed && a.kind === 'boar' && dist(a.x, a.y, p.x, p.y) < 5);
  if (danger && !p.traitObjsCache?.some(t => t.fearless) && !p.downed && p.job?.kind !== 'sleep') {
    if (state.rng.chance(dt * 2)) {
      const L = state.landmarks.landing;
      clearJob(state, p);
      setJob(state, p, { kind: 'flee', phase: 'goto', tx: L.x, ty: L.y, workLeft: 0.1, claim: null });
      goTo(state, p, L.x + state.rng.int(-2, 3), L.y + state.rng.int(-1, 3));
    }
  }

  if (p.downed) {
    // crawl slowly toward bed/home if able, else wait for rescue
    if (!p.job) {
      const L = state.landmarks.landing;
      setJob(state, p, { kind: 'idle', phase: 'goto', workLeft: 3, claim: null });
      goTo(state, p, L.x, L.y);
    }
    moveAlong(state, p, dt, 0.3);
    return;
  }

  // need-driven behaviour (overrides)
  const job = p.job;
  if (!p.isCookie && !job) {
    if (p.needs.rest < 16) { startSleep(state, p); return; }
    if (p.needs.food < 20 && (state.resources.meals > 0 || state.resources.rawFood > 0)) { startEat(state, p); return; }
    if (p.needs.rec < 16) { startRecreation(state, p); return; }
    if (p.hp < 30) { startSleep(state, p); return; }
  }
  if (!p.isCookie && job && (job.kind === 'eat' || job.kind === 'sleep' || job.kind === 'recreate' || job.kind === 'flee')) {
    updateJob(state, p, dt);
    if (job.kind === 'flee' && !p.path.length) clearJob(state, p);
    return;
  }
  if (!p.isCookie && p.needs.food < 12 && job?.kind !== 'eat' && (state.resources.meals > 0 || state.resources.rawFood > 0)) { clearJob(state, p); startEat(state, p); return; }
  if (!p.isCookie && p.needs.rest < 10 && job?.kind !== 'sleep') { clearJob(state, p); startSleep(state, p); return; }

  if (!p.job) {
    if (!tryAssignWork(state, p)) return;
  }
  // begin movement for fresh goto jobs
  if (p.job && p.job.phase === 'goto' && !p.path.length) {
    const j = p.job;
    if (j.kind === 'cook') {
      const cf = findBuilt(state, (b, d) => d?.cook);
      if (cf) goTo(state, p, cf.x, cf.y, true);
    } else if (j.kind === 'deposit') {
      goTo(state, p, j.tx, j.ty);
    } else if (j.kind === 'haul') {
      const it = state.items.find(i => i.id === j.itemId);
      if (it) goTo(state, p, it.x, it.y);
    } else if (j.tx != null) {
      goTo(state, p, j.tx, j.ty, !!j.adjacent);
    }
  }
  updateJob(state, p, dt);
}

function startSleep(state, p) {
  // find/claim a bed
  let bed = null;
  if (p.bedId && state.buildings[p.bedId]?.built) bed = state.buildings[p.bedId];
  if (!bed) {
    bed = Object.values(state.buildings).find(b => b.built && BUILDINGS[b.type]?.bed) || null;
    if (bed) assignBed(state, bed), bed = bed && p.bedId === bed.id ? bed : (state.buildings[p.bedId] || bed);
  }
  const t = bed ? { x: bed.x, y: bed.y } : tileOf(p);
  p.bedQuality = bed ? (BUILDINGS[bed.type]?.quality || 0.6) : 0.4;
  setJob(state, p, { kind: 'sleep', phase: 'goto', tx: t.x, ty: t.y, adjacent: !bed, workLeft: 0, claim: null });
  goTo(state, p, t.x, t.y, !bed);
  if (!p.path.length) p.job.phase = 'work';
}

function startEat(state, p) {
  const table = findBuilt(state, b => b.type === 'table' || b.type === 'stool');
  const t = tileOf(p);
  setJob(state, p, { kind: 'eat', phase: 'goto', tx: table ? table.x : t.x, ty: table ? table.y : t.y, adjacent: !!table, workLeft: 0.18, claim: null });
  if (table) goTo(state, p, table.x, table.y, true);
}

function startRecreation(state, p) {
  // stargazing / cloud watching / chess at a table / petting a cat
  const table = findBuilt(state, b => b.type === 'table');
  const cat = state.animals.find(a => a.tamed && a.kind === 'cat' && !a.dead);
  let tx, ty, adjacent = true;
  if (cat && dist(cat.x, cat.y, p.x, p.y) < 20) { tx = Math.floor(cat.x); ty = Math.floor(cat.y); }
  else if (table) { tx = table.x; ty = table.y; }
  else {
    const t = tileOf(p);
    tx = clamp(t.x + state.rng.int(-6, 6), 1, GRID_W - 2);
    ty = clamp(t.y + state.rng.int(-6, 6), 1, GRID_H - 2);
  }
  setJob(state, p, { kind: 'recreate', phase: 'goto', tx, ty, adjacent, workLeft: state.rng.range(0.8, 1.6), claim: null });
  goTo(state, p, tx, ty, adjacent);
}

function coverBonusAt(state, x, y, fromX, fromY) {
  const t = tileOf({ x, y });
  let cover = 0;
  for (const b of Object.values(state.buildings)) {
    const def = BUILDINGS[b.type];
    if (!def?.cover || !b.built) continue;
    if (x >= b.x - 0.5 && x < b.x + b.w + 0.5 && y >= b.y - 0.5 && y < b.y + b.h + 0.5) cover = Math.max(cover, def.cover);
  }
  const f = state.flora[key(t.x, t.y)];
  if (f && (f.kind === 'pine' || f.kind === 'oak')) cover = Math.max(cover, 0.2);
  void fromX; void fromY;
  return cover;
}

function updateDraftedCombat(state, p, dt) {
  const w = WEAPONS[p.weapon] || WEAPONS.fists;
  p.fireCd = Math.max(0, (p.fireCd || 0) - dt * 4); // cooldowns are in "real-ish" hours; scaled below
  // player move order
  if (p.moveTarget) {
    moveAlong(state, p, dt);
    if (!p.path.length) p.moveTarget = null;
  }
  // find nearest hostile (raider/anomaly) or maddened animal
  let target = null, bd = Infinity, targetIsAnimal = false;
  for (const r of state.raiders) {
    if (r.dead) continue;
    const d = dist(r.x, r.y, p.x, p.y);
    if (d < bd) { bd = d; target = r; targetIsAnimal = false; }
  }
  for (const a of state.animals) {
    if (a.dead || a.tamed) continue;
    if (a.kind !== 'boar') continue;
    const d = dist(a.x, a.y, p.x, p.y);
    if (d < bd) { bd = d; target = a; targetIsAnimal = true; }
  }
  if (!target) return;
  const range = w.range;
  if (bd > range) {
    // advance toward target (no explicit order needed)
    if (!p.path.length && !p.moveTarget) goTo(state, p, tileOf(target).x, tileOf(target).y, true);
    moveAlong(state, p, dt, 1.1);
    return;
  }
  // face target
  p.facing = Math.atan2(target.y - p.y, target.x - p.x);
  const rateMul = p.traitObjsCache?.find(t => t.fireRateMul)?.fireRateMul || 1;
  if (p.fireCd <= 0) {
    p.fireCd = w.cooldown * 6 / rateMul;
    const aimMul = p.traitObjsCache?.find(t => t.aimMul)?.aimMul || 1;
    const cover = targetIsAnimal ? 0 : coverBonusAt(state, target.x, target.y, p.x, p.y);
    const hitChance = clamp(w.accuracy * aimMul * (1 - cover) * (0.75 + (p.skills.firefight || 0) * 0.02), 0.05, 0.95);
    const txp = target.x, typ = target.y - 0.3;
    if (state.rng.chance(hitChance)) {
      const dmg = w.dmg * state.rng.range(0.75, 1.25);
      spawnTracer(state, p.x + Math.cos(p.facing) * 0.6, p.y - 0.3 + Math.sin(p.facing) * 0.6, txp, typ, false);
      if (targetIsAnimal) {
        target.hp -= dmg; target.fleeT = 2;
        if (target.hp <= 0) { target.dead = true; dropItem(state, 'rawFood', target.x, target.y, 4); }
      } else {
        damagePawn(state, target, dmg, p);
      }
    } else {
      spawnTracer(state, p.x + Math.cos(p.facing) * 0.6, p.y - 0.3, txp + state.rng.range(-1, 1), typ + state.rng.range(-0.8, 0.8), false);
    }
  }
}

function updateRaiders(state, dt) {
  for (let i = state.raiders.length - 1; i >= 0; i--) {
    const r = state.raiders[i];
    if (r.dead) { state.raiders.splice(i, 1); continue; }
    r.path = r.path || [];
    // choose target: ship during launch, else nearest colonist, else a building
    let target = null, tx = null, ty = null, bd = Infinity;
    const shipParts = Object.values(state.buildings).filter(b => SHIP_PARTS.some(s => s.id === b.type));
    if (state.launch.active && shipParts.length) {
      for (const b of shipParts) { const d = dist(b.x, b.y, r.x, r.y); if (d < bd) { bd = d; target = b; tx = b.x; ty = b.y; } }
    }
    if (!target) {
      for (const p of state.pawns) {
        if (p.dead || p.isCookie) continue;
        const d = dist(p.x, p.y, r.x, r.y);
        if (d < bd) { bd = d; target = p; tx = Math.floor(p.x); ty = Math.floor(p.y); }
      }
    }
    if (!target) {
      const b = Object.values(state.buildings).filter(x => x.built).sort((a, b2) => dist(a.x, a.y, r.x, r.y) - dist(b2.x, b2.y, r.x, r.y))[0];
      if (b) { target = b; tx = b.x; ty = b.y; }
    }
    if (!target) continue;
    const targetIsPawn = target && target.hp !== undefined && target.needs;
    const d = dist(target.x + (target.w ? target.w / 2 : 0) - 0, target.y + (target.h ? target.h / 2 : 0), r.x, r.y);
    r.ambientT = (r.ambientT || 0) - dt;
    // flee when badly hurt (and not suicidal anomaly)
    const enraged = r.faction === 'anomaly';
    if (!enraged && r.hp < r.maxHp * 0.3 && r.fleeT == null) r.fleeT = 0;
    if (r.fleeT != null) {
      r.fleeT += dt;
      if (!r.path.length) {
        const edge = nearestEdge(state, r.x, r.y);
        goTo(state, r, edge.x, edge.y);
      }
      moveAlong(state, r, dt, 1.25);
      const t = tileOf(r);
      if (t.x <= 1 || t.y <= 1 || t.x >= GRID_W - 2 || t.y >= GRID_H - 2) {
        state.raiders.splice(i, 1);
        logEvent(state, 'The attackers break off and flee into the wilds.', 'good');
      }
      continue;
    }
    const w = WEAPONS[r.weapon] || WEAPONS.blade;
    r.fireCd = Math.max(0, (r.fireCd || 0) - dt * 4);
    if (d > w.range + 1) {
      if (!r.path.length || r.ambientT <= 0) { goTo(state, r, tx, ty, true); r.ambientT = 1.2; }
      moveAlong(state, r, dt, 1.05);
      continue;
    }
    r.facing = Math.atan2((target.y || ty) - r.y, (target.x || tx) - r.x);
    if (r.fireCd > 0) continue;
    r.fireCd = w.cooldown * 7;
    if (targetIsPawn) {
      const cover = coverBonusAt(state, target.x, target.y, r.x, r.y);
      const hitChance = clamp(w.accuracy * (1 - cover) * (0.7 + (r.skills.firefight || 0) * 0.02), 0.05, 0.92);
      spawnTracer(state, r.x, r.y - 0.3, target.x, target.y - 0.3, true);
      if (state.rng.chance(hitChance)) {
        damagePawn(state, target, w.dmg * state.rng.range(0.75, 1.25), r);
        if (target.downed) clearJob(state, target);
      }
    } else {
      // attacking a building / ship part
      target.hp -= w.dmg;
      spawnTracer(state, r.x, r.y - 0.3, target.x + (target.w || 1) / 2, target.y + (target.h || 1) / 2 - 0.3, true);
      if (target.hp <= 0) destroyBuilding(state, target, true);
    }
  }
}

function nearestEdge(state, x, y) {
  const cands = [
    { x: 1, y: clamp(Math.floor(y), 1, GRID_H - 2) },
    { x: GRID_W - 2, y: clamp(Math.floor(y), 1, GRID_H - 2) },
    { x: clamp(Math.floor(x), 1, GRID_W - 2), y: 1 },
    { x: clamp(Math.floor(x), 1, GRID_W - 2), y: GRID_H - 2 },
  ];
  cands.sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y));
  for (const c of cands) if (isPassable(state, c.x, c.y)) return c;
  return cands[0];
}

export function destroyBuilding(state, b, byAttack) {
  if (!state.buildings[b.id]) return;
  logEvent(state, `${(BUILDINGS[b.type] || SHIP_PARTS.find(s => s.id === b.type) || {}).name || b.type} was destroyed!`, 'bad');
  if (SHIP_PARTS.some(s => s.id === b.type)) {
    delete state.endings.ship.partsBuilt[b.type];
    if (state.launch.active && state.launch.route === 'ship') {
      state.launch.active = false;
      logEvent(state, 'The ship is damaged — launch aborted! Rebuild and try again.', 'bad');
      state.uiEvents.push({ kind: 'bad', message: 'Launch aborted: ship damaged!' });
    }
  }
  for (const p of state.pawns) if (p.bedId === b.id) p.bedId = null;
  delete state.buildings[b.id];
  rebuildBlocked(state);
  void byAttack;
}

// ------------------------------------------------------------------ animals
function updateAnimals(state, dt) {
  for (let i = state.animals.length - 1; i >= 0; i--) {
    const a = state.animals[i];
    if (a.dead) { state.animals.splice(i, 1); continue; }
    a.phase += dt * 4;
    if (a.attackCd > 0) a.attackCd -= dt;
    if (a.fleeT > 0) {
      a.fleeT -= dt;
      if (!a.path?.length) {
        const t = tileOf(a);
        goTo(state, a, clamp(t.x + state.rng.int(-8, 8), 1, GRID_W - 2), clamp(t.y + state.rng.int(-8, 8), 1, GRID_H - 2));
      }
      moveAlong(state, a, dt, 1.3);
      continue;
    }
    // boars fight back when hunters are close
    if (a.kind === 'boar' && !a.tamed) {
      const victim = state.pawns.find(p => !p.dead && dist(p.x, p.y, a.x, a.y) < 1.8);
      if (victim && a.attackCd <= 0) {
        a.attackCd = 0.35;
        damagePawn(state, victim, state.rng.range(5, 11), null);
        logEvent(state, `A bristleback mauls ${victim.name}!`, 'bad');
        continue;
      }
    }
    if (a.tamed && a.follow) {
      const master = state.pawns.find(p => p.id === a.masterId && !p.dead);
      if (master) {
        const d = dist(master.x, master.y, a.x, a.y);
        if (d > 3.2) {
          if (!a.path?.length) goTo(state, a, tileOf(master).x, tileOf(master).y, true);
          moveAlong(state, a, dt, 1.15);
          // hauling pets carry small items home occasionally
          if (a.haul && state.rng.chance(dt * 0.5)) {
            const it = state.items.find(i => dist(i.x, i.y, a.x, a.y) < 2.5);
            if (it) {
              const s = nearestStorageTile(state, a.x, a.y);
              const amt = Math.min(it.amount, 3);
              it.amount -= amt; if (it.amount <= 0) state.items.splice(state.items.indexOf(it), 1);
              state.resources[it.kind] = (state.resources[it.kind] || 0) + amt;
              void s;
            }
          }
          continue;
        }
      }
    }
    // wander / graze
    a.wanderT -= dt;
    a.hunger = clamp(a.hunger - dt * 0.8, 0, 100);
    if (a.wanderT <= 0 || !a.path?.length) {
      a.wanderT = state.rng.range(2, 6);
      const t = tileOf(a);
      const tx = clamp(t.x + state.rng.int(-6, 6), 1, GRID_W - 2), ty = clamp(t.y + state.rng.int(-6, 6), 1, GRID_H - 2);
      if (isPassable(state, tx, ty)) goTo(state, a, tx, ty);
      if (a.hunger < 30 && state.rng.chance(0.3)) a.hunger = clamp(a.hunger + 30, 0, 100); // grazed
    }
    moveAlong(state, a, dt, a.kind === 'cat' ? 0.9 : 0.7);
  }
}

// ------------------------------------------------------------------ fires / flora growth
function updateFires(state, dt) {
  for (let i = state.fires.length - 1; i >= 0; i--) {
    const f = state.fires[i];
    f.t += dt;
    f.hp -= dt * (state.story.weather.type === 'rain' ? 26 : 8);
    if (f.t > 0.8 && state.rng.chance(dt * 0.25)) {
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      const [dx, dy] = state.rng.pick(dirs);
      ignite(state, f.x + dx, f.y + dy);
    }
    if (f.hp <= 0) {
      state.fires.splice(i, 1);
      const fl = state.flora[key(f.x, f.y)];
      if (fl && ['oak', 'pine', 'appleTree'].includes(fl.kind)) {
        delete state.flora[key(f.x, f.y)];
        rebuildBlocked(state);
        dropItem(state, 'wood', f.x, f.y, 1);
      }
      const b = buildingAtTile(state, f.x, f.y);
      if (b && BUILDINGS[b.type]?.flammable) { b.hp -= 40; if (b.hp <= 0) destroyBuilding(state, b, false); }
    }
  }
}

function dailyGrowth(state) {
  const weather = state.story.weather.type;
  const growthMul = weather === 'coldSnap' ? 0.35 : weather === 'rain' ? 1.35 : weather === 'heatWave' ? 0.8 : 1;
  for (const f of Object.values(state.flora)) {
    if (f.kind === 'crop' || f.kind === 'pumpkin') f.growth = clamp((f.growth || 0) + 0.24 * growthMul, 0, 1.15);
    if (f.kind === 'berryBush' && f.regrowT != null) { f.regrowT -= 1; if (f.regrowT <= 0) { f.berries = state.rng.int(2, 4); delete f.regrowT; } }
    if (f.kind === 'appleTree' && f.regrowT != null) { f.regrowT -= 1; if (f.regrowT <= 0) { f.apples = state.rng.int(2, 4); delete f.regrowT; } }
  }
  // animal breeding: tame pairs with full bellies occasionally produce young
  const tamedByKind = {};
  for (const a of state.animals) if (a.tamed && !a.dead && !a.isBaby) (tamedByKind[a.kind] ||= []).push(a);
  for (const [kind, list] of Object.entries(tamedByKind)) {
    if (list.length >= 2 && state.animals.length < 34 && state.resources.rawFood > 8 && state.rng.chance(0.2)) {
      const m = state.rng.pick(list);
      spawnAnimal(state, kind, Math.floor(m.x), Math.floor(m.y), { tamed: true, masterId: m.masterId, isBaby: true, scale: 0.55, name: kind === 'cat' ? state.rng.pick(['Pebble', 'Miso', 'Pudding', 'Waffle']) : null });
      logEvent(state, `A baby ${kind} is born at ${state.cfg.colonyName}!`, 'good');
    }
  }
  for (const a of state.animals) if (a.isBaby && state.rng.chance(0.25)) { a.isBaby = false; a.scale = 1; }
}

// ------------------------------------------------------------------ visitors
function updateVisitors(state, dt) {
  for (let i = state.visitors.length - 1; i >= 0; i--) {
    const v = state.visitors[i];
    v.visitT -= dt;
    const L = state.landmarks.landing;
    if (!v.path?.length) goTo(state, v, L.x + state.rng.int(-2, 3), L.y + state.rng.int(0, 3));
    moveAlong(state, v, dt, 0.9);
    if (v.visitT <= 0) {
      const edge = nearestEdge(state, v.x, v.y);
      goTo(state, v, edge.x, edge.y);
      const t = tileOf(v);
      if (dist(v.x, v.y, edge.x, edge.y) < 1.5 || t.x <= 1 || t.y <= 1) {
        state.visitors.splice(i, 1);
        if (v.faction === 'stellarch') logEvent(state, 'The High Stellarch\u2019s retinue departs.', 'info');
        else logEvent(state, `${v.name} the trader wanders on.`, 'info');
      }
    }
  }
}

// ------------------------------------------------------------------ storyteller
function storyDef(state) { return STORYTELLERS.find(s => s.id === state.cfg.storyteller) || STORYTELLERS[0]; }
function diffDef(state) {
  const d = DIFFICULTIES.find(x => x.id === state.cfg.difficulty) || DIFFICULTIES[2];
  if (d.custom) {
    const c = state.cfg.custom || { threat: 1, freq: 1, positive: 1 };
    return { ...d, threatMul: c.threat, eventMul: c.freq, positiveMul: c.positive };
  }
  return d;
}
export function threatPoints(state) {
  const d = diffDef(state), s = storyDef(state);
  const wealth = Object.values(state.buildings).filter(b => b.built).length * 2 + activeColonists(state).length * 6 + state.resources.components + state.resources.steel * 0.5;
  return clamp((4 + state.time.day * 1.6 + wealth * 0.06) * d.threatMul * s.threatMul, state.cfg.difficulty === 'peaceful' ? 0 : 2, 90);
}

function scheduleNextEvent(state) {
  const d = diffDef(state), s = storyDef(state);
  const base = 20;
  let interval = base * s.intervalMul * (2 - d.eventMul);
  if (s.pattern === 'classic') interval *= (state.story.tension < 0.35 ? 1.5 : 0.8);
  if (s.pattern === 'gentle') interval *= 1.25;
  if (s.pattern === 'random') interval *= state.rng.range(0.5, 1.7);
  state.story.nextEventAt = state.time.elapsed + clamp(interval * state.rng.range(0.8, 1.3), 8, 90);
}

function updateStoryteller(state, dt) {
  const st = state.story;
  st.tension = clamp(st.tension + dt * 0.002, 0, 1);
  if (state.time.elapsed < st.nextEventAt) return;
  scheduleNextEvent(state);
  const d = diffDef(state), s = storyDef(state);
  const day = state.time.day;
  // guaranteed early beats
  if (day <= 2 && !state.flags.cookieHintShown) {
    state.flags.cookieHintShown = true;
    logEvent(state, 'Old star-charts mention a wreck east of here — and a caretaker who never stopped tending it. (Explore the eastern ruins.)', 'good');
    st.tension = 0.25;
    return;
  }
  const weights = [];
  const peaceful = state.cfg.difficulty === 'peaceful';
  if (!peaceful) weights.push(['raid', 2 + st.tension * 2.5], ['animalAttack', 0.9]);
  weights.push(['trader', 1.4 * s.positiveMul * d.positiveMul], ['joiner', 0.9 * s.positiveMul], ['cargo', 0.8], ['meteor', 0.45], ['disease', 0.5], ['weather', 0.8], ['fire', 0.35], ['gift', 1.1 * s.positiveMul * d.positiveMul]);
  if (s.pattern === 'random') for (const w of weights) w[1] *= state.rng.range(0.4, 1.8);
  const kind = state.rng.weighted(weights);
  runEvent(state, kind);
  st.tension = kind === 'raid' || kind === 'animalAttack' ? 0.85 : Math.max(0.15, st.tension - 0.3);
}

function runEvent(state, kind) {
  const rng = state.rng, d = diffDef(state);
  switch (kind) {
    case 'raid': return spawnRaid(state, threatPoints(state) * rng.range(0.8, 1.25), 'raider');
    case 'animalAttack': {
      const boars = state.animals.filter(a => !a.dead && !a.tamed && a.kind === 'boar');
      const src = boars[0] || spawnAnimal(state, 'boar', state.landmarks.landing.x + 14, state.landmarks.landing.y);
      src.fleeT = 0;
      const t = tileOf(src);
      goTo(state, src, state.landmarks.landing.x, state.landmarks.landing.y);
      logEvent(state, 'A maddened bristleback charges the colony from the wilds!', 'bad');
      return;
    }
    case 'trader': {
      const L = state.landmarks.landing;
      const trader = makePawn(state, { isVisitor: true, faction: 'trader', x: 2, y: clamp(L.y + 4, 2, GRID_H - 3), visitT: 26 });
      trader.offers = genTradeOffers(state);
      state.visitors.push(trader);
      logEvent(state, `${trader.name} the trader has arrived at the landing. Select them to trade.`, 'good');
      state.uiEvents.push({ kind: 'info', message: 'A trader has arrived!' });
      return;
    }
    case 'joiner': {
      const L = state.landmarks.landing;
      const joiner = makePawn(state, { x: 2, y: clamp(L.y - 3, 2, GRID_H - 3) });
      joiner.joiner = true;
      state.visitors.push(joiner);
      logEvent(state, `A wanderer (${joiner.name}, ${joiner.backgroundTitle}) stumbles in from the wastes, begging shelter. Once they reach the landing, they'll be offered a home.`, 'good');
      state.uiEvents.push({ kind: 'good', message: 'A wanderer seeks shelter!' });
      return;
    }
    case 'cargo': {
      const L = state.landmarks.landing;
      const n = Math.round(rng.range(4, 9) * (d.lootMul || 1));
      dropItem(state, 'components', L.x + rng.int(-3, 5), L.y + rng.int(-2, 4), n);
      dropItem(state, 'steel', L.x + rng.int(-3, 5), L.y + rng.int(-2, 4), Math.max(2, n - 2));
      logEvent(state, `A cargo pod drops from orbit near the landing (+${n} components, +${Math.max(2, n - 2)} steel when hauled).`, 'good');
      return;
    }
    case 'meteor': {
      const L = state.landmarks.landing;
      const x = clamp(L.x + rng.int(-14, 14), 2, GRID_W - 3), y = clamp(L.y + rng.int(-10, 10), 2, GRID_H - 3);
      ignite(state, x, y);
      dropItem(state, 'steel', x, y, rng.int(4, 8));
      const f = state.flora[key(x, y)];
      if (f) delete state.flora[key(x, y)];
      rebuildBlocked(state);
      logEvent(state, 'A meteor slams into the dirt! Salvageable steel — and fire.', 'bad');
      return;
    }
    case 'disease': {
      const victims = activeColonists(state).filter(p => !p.downed);
      const v = rng.pick(victims.length ? victims : activeColonists(state));
      if (v) { v.sick = rng.range(30, 60); logEvent(state, `${v.name} has come down with fever. Tending and medicine help.`, 'bad'); }
      return;
    }
    case 'weather': {
      const roll = rng.next();
      const type = roll < 0.4 ? 'coldSnap' : roll < 0.7 ? 'rain' : 'heatWave';
      state.story.weather = { type, daysLeft: rng.int(2, 3) };
      const names = { coldSnap: 'A cold snap grips the colony. Crops slow; sleep suffers.', rain: 'Monsoon rains sweep the valley. Crops love it; fires don\u2019t.', heatWave: 'A heat wave shimmers over everything. Everyone is miserable and thirsty.' };
      logEvent(state, names[type], 'bad');
      return;
    }
    case 'fire': {
      const L = state.landmarks.landing;
      ignite(state, L.x + rng.int(-6, 8), L.y + rng.int(-4, 6));
      logEvent(state, 'Lightning starts a fire near the colony!', 'bad');
      return;
    }
    case 'gift': {
      const gifts = [['meals', rng.int(4, 9)], ['medicine', rng.int(2, 5)], ['components', rng.int(2, 5)], ['cloth', rng.int(3, 7)]];
      const [k, n] = rng.pick(gifts);
      state.resources[k] += n;
      logEvent(state, `A grateful caravan drone drops supplies: +${n} ${k}.`, 'good');
      return;
    }
  }
}

export function genTradeOffers(state) {
  const rng = state.rng;
  const offers = [
    { id: 'o1', label: 'Sell 10 meals → +12 wood', give: { meals: 10 }, take: { wood: 12 } },
    { id: 'o2', label: 'Buy 8 components for 15 steel', give: { steel: 15 }, take: { components: 8 } },
    { id: 'o3', label: 'Buy 6 medicine for 10 cloth', give: { cloth: 10 }, take: { medicine: 6 } },
    { id: 'o4', label: 'Buy 15 raw food for 20 wood', give: { wood: 20 }, take: { rawFood: 15 } },
  ];
  if (state.endings.hotfudge.pieces < 3) {
    offers.push({ id: 'map', label: 'A Hotfudge map piece ★ (15 components + 10 meals)', give: { components: 15, meals: 10 }, take: {}, mapPiece: true });
  }
  rng.pick(offers); // keep deterministic-ish ordering simple
  return offers;
}

export function executeTrade(state, visitorId, offerId) {
  const v = state.visitors.find(x => x.id === visitorId);
  const offer = (v?.offers || []).find(o => o.id === offerId);
  if (!offer) return { ok: false, msg: 'Offer not found.' };
  for (const [k, n] of Object.entries(offer.give)) if ((state.resources[k] || 0) < n) return { ok: false, msg: `Not enough ${k} (need ${n}).` };
  for (const [k, n] of Object.entries(offer.give)) state.resources[k] -= n;
  for (const [k, n] of Object.entries(offer.take)) state.resources[k] = (state.resources[k] || 0) + n;
  if (offer.mapPiece) {
    state.endings.hotfudge.pieces = clamp(state.endings.hotfudge.pieces + 1, 0, 3);
    logEvent(state, `Hotfudge map piece acquired! (${state.endings.hotfudge.pieces}/3)`, 'good');
    state.uiEvents.push({ kind: 'good', message: `Map piece ${state.endings.hotfudge.pieces}/3 acquired!` });
    v.offers = v.offers.filter(o => o.id !== 'map');
    if (state.endings.hotfudge.pieces >= 3) v.offers = genTradeOffers(state).filter(o => !o.mapPiece);
  }
  logEvent(state, `Traded with ${v.name}: ${offer.label}.`, 'info');
  return { ok: true, msg: 'Trade complete.' };
}

export function spawnRaid(state, points, faction = 'raider') {
  const rng = state.rng;
  const n = clamp(Math.round(points / 7), 2, 14);
  const L = state.landmarks.landing;
  const angle = rng.range(0, Math.PI * 2);
  const sx = clamp(Math.round(L.x + Math.cos(angle) * 30), 2, GRID_W - 3);
  const sy = clamp(Math.round(L.y + Math.sin(angle) * 18), 2, GRID_H - 3);
  for (let i = 0; i < n; i++) {
    const r = makePawn(state, {
      hostile: true, faction,
      weapon: rng.weighted([['pistol', 4], ['rifle', 3], ['shotgun', 2], ['blade', 3], ['fists', 1]]),
      x: clamp(sx + rng.int(-3, 3), 1, GRID_W - 2), y: clamp(sy + rng.int(-3, 3), 1, GRID_H - 2),
    });
    r.path = [];
    state.raiders.push(r);
  }
  logEvent(state, `⚠ Raiders approach! (${n} hostiles) Draft your colonists and get behind cover!`, 'bad');
  state.uiEvents.push({ kind: 'bad', message: `Raid! ${n} hostiles incoming!` });
  state.story.tension = 0.7;
  return n;
}

// ------------------------------------------------------------------ orders & building (player API)
export function canAfford(state, cost) {
  for (const [k, n] of Object.entries(cost || {})) if ((state.resources[k] || 0) < n) return false;
  return true;
}
export function payCost(state, cost) { for (const [k, n] of Object.entries(cost || {})) state.resources[k] -= n; }
export function costShortfall(state, cost) {
  const miss = [];
  for (const [k, n] of Object.entries(cost || {})) { const have = state.resources[k] || 0; if (have < n) miss.push(`${k} ${have}/${n}`); }
  return miss;
}

export function placeBuilding(state, type, x, y) {
  const def = BUILDINGS[type];
  if (!def) return { ok: false, msg: 'Unknown building.' };
  if (def.requires && !state.research.done.includes(def.requires)) return { ok: false, msg: `Requires ${RESEARCH.find(r => r.id === def.requires)?.name} research.` };
  if (x < 1 || y < 1 || x + def.w > GRID_W - 1 || y + def.h > GRID_H - 1) return { ok: false, msg: 'Too close to the map edge.' };
  for (let yy = y; yy < y + def.h; yy++) for (let xx = x; xx < x + def.w; xx++) {
    const t = terrainAt(state, xx, yy);
    if (t === TILE.WATER || t === TILE.MOUNTAIN) return { ok: false, msg: `Cannot build on ${TERRAIN_NAME[t].toLowerCase()}.` };
    if (buildingAtTile(state, xx, yy)) return { ok: false, msg: 'Tile occupied by a structure.' };
    const f = state.flora[key(xx, yy)];
    if (f && (f.kind === 'oak' || f.kind === 'pine' || f.kind === 'appleTree' || f.kind === 'rockDeposit')) return { ok: false, msg: 'Clear the tree/rock there first (Chop order).' };
    const s = state.landmarks.cookieShip;
    if (xx >= s.x && xx < s.x + s.w && yy >= s.y && yy < s.y + s.h) return { ok: false, msg: 'Cookie\u2019s wreck occupies that ground.' };
    const m = state.landmarks.monolith, te = state.landmarks.terminal;
    if ((xx === m.x && yy === m.y) || (xx === te.x && yy === te.y)) return { ok: false, msg: 'A landmark stands there.' };
  }
  const miss = costShortfall(state, def.cost);
  if (miss.length) return { ok: false, msg: 'Not enough: ' + miss.join(', ') };
  payCost(state, def.cost);
  const b = { id: state.nextId++, type, x, y, w: def.w, h: def.h, built: false, progress: 0, workNeeded: def.work, hp: def.hp * 0.4, seq: state.nextId };
  state.buildings[b.id] = b;
  rebuildBlocked(state);
  return { ok: true, msg: `${def.name} construction ordered.`, building: b };
}

export function placeShipPart(state, partId, x, y) {
  const def = SHIP_PARTS.find(s => s.id === partId);
  if (!def) return { ok: false, msg: 'Unknown ship part.' };
  if (!state.research.done.includes('shipbuilding')) return { ok: false, msg: 'Requires Shipbuilding research.' };
  if (state.endings.ship.partsBuilt[partId]) return { ok: false, msg: `${def.name} already built.` };
  const w = 2, h = 2;
  if (x < 1 || y < 1 || x + w > GRID_W - 1 || y + h > GRID_H - 1) return { ok: false, msg: 'Too close to the map edge.' };
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
    const t = terrainAt(state, xx, yy);
    if (t === TILE.WATER || t === TILE.MOUNTAIN) return { ok: false, msg: 'Ship parts need dry land.' };
    if (buildingAtTile(state, xx, yy)) return { ok: false, msg: 'Tile occupied.' };
    const f = state.flora[key(xx, yy)];
    if (f && ['oak', 'pine', 'appleTree', 'rockDeposit'].includes(f.kind)) return { ok: false, msg: 'Clear that tile first.' };
  }
  const miss = costShortfall(state, def.cost);
  if (miss.length) return { ok: false, msg: 'Not enough: ' + miss.join(', ') };
  payCost(state, def.cost);
  const b = { id: state.nextId++, type: partId, x, y, w, h, built: false, progress: 0, workNeeded: def.work, hp: 250, seq: state.nextId };
  state.buildings[b.id] = b;
  rebuildBlocked(state);
  return { ok: true, msg: `${def.name} construction ordered.`, building: b };
}

export function demolishBuilding(state, id) {
  const b = state.buildings[id];
  if (!b) return { ok: false, msg: 'Nothing there.' };
  const def = BUILDINGS[b.type] || SHIP_PARTS.find(s => s.id === b.type);
  if (def?.cost) for (const [k, n] of Object.entries(def.cost)) state.resources[k] = (state.resources[k] || 0) + Math.floor(n / 2);
  if (SHIP_PARTS.some(s => s.id === b.type)) delete state.endings.ship.partsBuilt[b.type];
  for (const p of state.pawns) if (p.bedId === id) p.bedId = null;
  delete state.buildings[id];
  rebuildBlocked(state);
  return { ok: true, msg: 'Demolished (half the materials refunded).' };
}

export function applyOrder(state, tool, x, y) {
  const k = key(x, y);
  const f = state.flora[k];
  switch (tool) {
    case 'chop': {
      if (f && ['oak', 'pine', 'appleTree'].includes(f.kind)) {
        if (!state.designated.chop.includes(k)) state.designated.chop.push(k);
        return { ok: true, msg: 'Marked for chopping.' };
      }
      return { ok: false, msg: 'No tree to chop there.' };
    }
    case 'harvest': {
      if (f && ['berryBush', 'appleTree', 'pumpkin', 'crop'].includes(f.kind)) {
        if (!state.designated.harvest.includes(k)) state.designated.harvest.push(k);
        return { ok: true, msg: 'Marked for harvest.' };
      }
      return { ok: false, msg: 'Nothing harvestable there.' };
    }
    case 'hunt': {
      const a = state.animals.find(a2 => !a2.dead && !a2.tamed && Math.floor(a2.x) === x && Math.floor(a2.y) === y);
      if (a) {
        if (!state.designated.hunt.includes(a.id)) state.designated.hunt.push(a.id);
        // wake the nearest plants/animals worker immediately
        return { ok: true, msg: `Hunting ${a.kind} ordered — assign Plants work or draft a shooter nearby.` };
      }
      return { ok: false, msg: 'No wild animal on that tile.' };
    }
    case 'tameOrder': {
      const a = state.animals.find(a2 => !a2.dead && !a2.tamed && Math.floor(a2.x) === x && Math.floor(a2.y) === y);
      if (a) return { ok: true, msg: `Taming target set. A colonist with Animals work (and 1 raw food) will try.` };
      return { ok: false, msg: 'No wild animal there.' };
    }
    case 'cancel': {
      removeFrom(state.designated.chop, k); removeFrom(state.designated.harvest, k);
      return { ok: true, msg: 'Designation cleared.' };
    }
  }
  return { ok: false, msg: 'Unknown order.' };
}

export function setZoneRect(state, zone, x0, y0, x1, y1, add = true) {
  const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)];
  const [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)];
  for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) {
    if (!inB(x, y)) continue;
    const k = key(x, y);
    if (zone === 'stockpile' || zone === 'farm') {
      const arr = state.zones[zone];
      if (add && !arr.includes(k)) arr.push(k);
      if (!add) removeFrom(arr, k);
    }
  }
  return { ok: true };
}

export function orderInvestigate(state, pawnId) {
  const s = state.landmarks.cookieShip;
  let p = state.pawns.find(x => x.id === pawnId && !x.dead && !x.isCookie) || activeColonists(state)[0];
  if (!p) return { ok: false, msg: 'No colonist available.' };
  clearJob(state, p);
  setJob(state, p, { kind: 'investigate', phase: 'goto', tx: s.x + 3, ty: s.y + s.h, adjacent: true, workLeft: 1.6, claim: 'investigateCookie' });
  goTo(state, p, s.x + 3, s.y + s.h, true);
  return { ok: true, msg: `${p.name} goes to investigate the wreck…` };
}

export function orderVisit(state, pawnId, kind) {
  const lm = kind === 'monolith' ? state.landmarks.monolith : state.landmarks.terminal;
  let p = state.pawns.find(x => x.id === pawnId && !x.dead && !x.isCookie) || activeColonists(state)[0];
  if (!p) return { ok: false, msg: 'No colonist available.' };
  clearJob(state, p);
  setJob(state, p, { kind: 'visit', phase: 'goto', tx: lm.x, ty: lm.y, adjacent: true, workLeft: 1.2, visitKind: kind, claim: null });
  goTo(state, p, lm.x, lm.y, true);
  return { ok: true, msg: `${p.name} sets out for the ${kind === 'monolith' ? 'monolith' : 'terminal'}.` };
}

export function setPawnWork(state, pawnId, workId, value) {
  const p = state.pawns.find(x => x.id === pawnId);
  if (!p) return;
  p.work[workId] = value;
  if (value === 0 && p.job) {
    // cancel current job if its work type is now disabled
    const map = { chop: 'plants', harvest: 'plants', sow: 'plants', build: 'construct', repairShip: 'construct', cook: 'cook', research: 'research', craft: 'craft', tame: 'animals', hunt: 'animals', haul: 'haul', deposit: 'haul', tend: 'medical', extinguish: 'firefight' };
    if (map[p.job.kind] === workId) clearJob(state, p);
  }
}

export function toggleDraft(state, pawnId, all = false) {
  const targets = all ? activeColonists(state) : state.pawns.filter(p => p.id === pawnId);
  let anyUndraft = targets.some(p => p.drafted);
  for (const p of targets) {
    if (all) p.drafted = !anyUndraft ? true : false;
    else p.drafted = !p.drafted;
    if (!p.drafted) { p.moveTarget = null; p.path = []; clearJob(state, p); }
    else clearJob(state, p);
  }
  return { ok: true };
}

export function giveMoveOrder(state, pawnId, x, y) {
  const p = state.pawns.find(q => q.id === pawnId);
  if (!p || p.dead) return { ok: false, msg: 'No such colonist.' };
  p.drafted = true;
  clearJob(state, p);
  if (!goTo(state, p, x, y)) {
    const s = findStandTile(state, x, y, x, y);
    if (s) goTo(state, p, s.x, s.y);
  }
  p.moveTarget = { x, y };
  // attack targeted animal if clicking one
  const a = state.animals.find(a2 => !a2.dead && !a2.tamed && Math.floor(a2.x) === x && Math.floor(a2.y) === y);
  if (a) p.moveTarget = { x: Math.floor(a.x), y: Math.floor(a.y), animalId: a.id };
  return { ok: true };
}

export function setResearch(state, id) {
  const def = RESEARCH.find(r => r.id === id);
  if (!def || state.research.done.includes(id)) return { ok: false, msg: 'Already researched.' };
  if (def.req && !state.research.done.includes(def.req)) return { ok: false, msg: `Requires ${RESEARCH.find(r => r.id === def.req).name} first.` };
  state.research.current = id;
  return { ok: true, msg: `Researching: ${def.name}` };
}

// ------------------------------------------------------------------ endings
export function shipReady(state) { return SHIP_PARTS.every(s => state.endings.ship.partsBuilt[s.id]); }
export function cookieShipReady(state) { return state.endings.cookie.recruited && state.endings.cookie.integrity >= 100; }

export function canLaunch(state, route) {
  if (state.launch.active) return { ok: false, msg: 'Launch already started!' };
  if (activeColonists(state).filter(p => !p.downed).length < 1) return { ok: false, msg: 'No able colonist to pilot.' };
  if (route === 'ship') {
    if (!shipReady(state)) return { ok: false, msg: 'All five ship assemblies must be built first.' };
    if (!state.research.done.includes('astrogation')) return { ok: false, msg: 'Requires Astrogation research.' };
    if (state.resources.components < 40) return { ok: false, msg: `Launch needs 40 components of fuel/ignition mass (have ${state.resources.components}).` };
    return { ok: true };
  }
  if (route === 'cookie') {
    if (!cookieShipReady(state)) return { ok: false, msg: 'Cookie\u2019s ship needs repairs (100%) first — investigate the eastern wreck.' };
    return { ok: true };
  }
  return { ok: false, msg: 'Unknown route.' };
}

export function startLaunch(state, route) {
  const chk = canLaunch(state, route);
  if (!chk.ok) return chk;
  if (route === 'ship') state.resources.components -= 40;
  state.launch = { active: true, route, daysLeft: route === 'ship' ? 15 : 5 };
  logEvent(state, route === 'ship'
    ? 'THE SHIP STARTS UP. Fifteen days until launch — every desperate soul on this planet will come for it. Hold the line.'
    : 'Cookie spins up her ancient engines. Five days of startup — defend her ship!', 'bad');
  state.uiEvents.push({ kind: 'bad', message: route === 'ship' ? 'Launch sequence started: 15 days to defend the ship!' : 'Cookie\u2019s ship is starting up: 5 days!' });
  spawnRaid(state, threatPoints(state) * 0.8, 'raider');
  return { ok: true, msg: 'Launch started!' };
}

export function cancelLaunch(state) {
  if (!state.launch.active) return { ok: false, msg: 'No launch in progress.' };
  state.launch.active = false;
  logEvent(state, 'Launch aborted by decree. The ship goes quiet.', 'info');
  return { ok: true };
}

export function stellarchRequirements(state) {
  const checks = [];
  checks.push({ label: 'Dignity chair built', ok: hasBuilt(state, b => b.type === 'throne') });
  checks.push({ label: 'A proper bed (Bed or better)', ok: hasBuilt(state, b => b.type === 'bed' || b.type === 'hospitalBed') });
  checks.push({ label: 'Light: lamp or 2+ torches', ok: hasBuilt(state, b => b.type === 'lamp') || Object.values(state.buildings).filter(b => b.built && b.type === 'torch').length >= 2 });
  checks.push({ label: '20 meals stocked for the feast', ok: state.resources.meals >= 20 });
  checks.push({ label: 'At least 3 colonists to host', ok: activeColonists(state).length >= 3 });
  return checks;
}

export function inviteStellarch(state) {
  const reqs = stellarchRequirements(state);
  const missing = reqs.filter(r => !r.ok);
  if (missing.length) return { ok: false, msg: 'Not ready: ' + missing.map(m => m.label).join('; ') };
  if (state.endings.stellarch.active) return { ok: false, msg: 'The Stellarch is already here.' };
  const L = state.landmarks.landing;
  const v = makePawn(state, { isVisitor: true, faction: 'stellarch', name: 'High Stellarch Vess', x: 2, y: clamp(L.y + 2, 2, GRID_H - 3), visitT: 9999 });
  v.skills.research = 8;
  state.visitors.push(v);
  state.endings.stellarch = { active: true, daysLeft: 3, score: 0, cooldown: 0 };
  logEvent(state, 'The High Stellarch of the Dunkening has arrived to inspect your little cup of a colony. Three days of hospitality await.', 'good');
  state.uiEvents.push({ kind: 'good', message: 'The High Stellarch has arrived! Host well for 3 days.' });
  return { ok: true, msg: 'The Stellarch has arrived.' };
}

export function startHotfudgeUpload(state) {
  if (state.endings.hotfudge.pieces < 3) return { ok: false, msg: `Need 3 map pieces (have ${state.endings.hotfudge.pieces}). Trade with caravans.` };
  if (!state.flags.terminalSeen) return { ok: false, msg: 'Visit the northern terminal first (click it with a colonist selected, or use Explore orders).' };
  if (state.resources.components < 30) return { ok: false, msg: `Upload offering needs 30 components (have ${state.resources.components}).` };
  if (state.endings.hotfudge.active) return { ok: false, msg: 'Upload already running.' };
  state.resources.components -= 30;
  state.endings.hotfudge.active = true;
  state.endings.hotfudge.uploadDays = 2;
  logEvent(state, 'The terminal screams into the sky — HOTFUDGE is reading your maps. Two days of upload. Defend the terminal!', 'bad');
  spawnRaid(state, threatPoints(state) * 0.7, 'raider');
  return { ok: true, msg: 'Hotfudge upload started!' };
}

export function awakenLloyd(state) {
  if (!state.flags.monolithSeen) return { ok: false, msg: 'Scout the southern monolith first.' };
  if (!hasBuilt(state, b => b.type === 'stabilizer')) return { ok: false, msg: 'Build a Lloyd stabilizer pylon (Machining) first.' };
  if (state.resources.components < 25) return { ok: false, msg: `Awakening offering needs 25 components (have ${state.resources.components}).` };
  if (state.endings.lloyd.active || state.endings.lloyd.awakened) return { ok: false, msg: 'Lloyd is already waking…' };
  state.resources.components -= 25;
  state.endings.lloyd.active = true;
  state.endings.lloyd.daysLeft = 2;
  const m = state.landmarks.monolith;
  for (let i = 0; i < 4; i++) {
    const h = makePawn(state, { hostile: true, faction: 'anomaly', weapon: 'blade', x: clamp(m.x + state.rng.int(-3, 3), 1, GRID_W - 2), y: clamp(m.y + state.rng.int(-3, 3), 1, GRID_H - 2) });
    h.name = 'Husk';
    state.raiders.push(h);
  }
  logEvent(state, 'THE MONOLITH OPENS. Lloyd is waking. Whatever comes out of the dark, hold the crater for two days.', 'bad');
  state.uiEvents.push({ kind: 'bad', message: 'Lloyd is awakening! Defend the monolith!' });
  return { ok: true };
}

function winGame(state, title, text) {
  if (state.ended) return;
  state.ended = {
    won: true, title, text,
    stats: { days: state.time.day, colonists: activeColonists(state).filter(p => !p.downed).length, kills: state.stats.kills, meals: state.stats.mealsCooked, tamed: state.stats.animalsTamed },
  };
  logEvent(state, title, 'good');
}

function loseGame(state, reason) {
  if (state.ended) return;
  state.ended = { won: false, title: 'The colony falls silent', text: reason, stats: { days: state.time.day, colonists: 0, kills: state.stats.kills, meals: state.stats.mealsCooked, tamed: state.stats.animalsTamed } };
}

// ------------------------------------------------------------------ daily
function dailyTick(state) {
  state.time.day++;
  logEvent(state, `Day ${state.time.day} dawns over ${state.cfg.colonyName}.`, 'info');
  dailyGrowth(state);
  // weather duration
  const w = state.story.weather;
  if (w.daysLeft > 0) { w.daysLeft--; if (w.daysLeft <= 0) { state.story.weather = { type: 'clear', daysLeft: 0 }; logEvent(state, 'The skies clear.', 'info'); } }
  // launch countdown
  if (state.launch.active) {
    state.launch.daysLeft--;
    const left = state.launch.daysLeft;
    logEvent(state, `Launch in ${left} day${left === 1 ? '' : 's'}!`, left <= 1 ? 'bad' : 'info');
    if ([11, 7, 3, 1].includes(left) || (state.launch.route === 'cookie' && [3, 1].includes(left))) {
      spawnRaid(state, threatPoints(state) * (1.25 - left * 0.03), 'raider');
    }
    if (left <= 0) {
      const crew = activeColonists(state).filter(p => !p.downed);
      if (crew.length >= 1) {
        if (state.launch.route === 'cookie') winGame(state, 'Cookie flies you home', `Cookie\u2019s ancient engines scream a lullaby of melting chocolate and starlight. ${crew.length} colonist${crew.length === 1 ? '' : 's'} leave the frontier behind — forever grateful to a very small, very brave caretaker.`);
        else winGame(state, 'The ship ascends', `On the fifteenth dawn the engines finally sing — and the colony you built rises off the frontier world into the dark between stars. ${crew.length} colonist${crew.length === 1 ? '' : 's'} escape. The tale of ${state.cfg.colonyName} becomes legend.`);
      }
    }
  }
  // cookie wanders in on day 3 if never recruited (she comes to you)
  const cookie = state.pawns.find(p => p.isCookie);
  if (cookie && cookie.dormant && state.time.day >= 3 && !state.flags.cookieApproached) {
    state.flags.cookieApproached = true;
    const L = state.landmarks.landing;
    cookie.x = L.x + 6.5; cookie.y = L.y + 3.5; cookie.dormant = false;
    cookie.path = [];
    state.endings.cookie.recruited = true;
    logEvent(state, 'A round little maintenance bot trundles into camp and doffs her cap: “Cookie, at your service. Your eastern wreck? That\u2019s my ship. Shall we fix her?”', 'good');
    state.uiEvents.push({ kind: 'good', message: 'Cookie has found you — her repair help is now available!' });
  }
  // stellarch hosting
  const st = state.endings.stellarch;
  if (st.active) {
    st.daysLeft--;
    const mealsUsed = Math.min(7, state.resources.meals);
    state.resources.meals -= mealsUsed;
    let score = mealsUsed >= 7 ? 34 : mealsUsed * 4;
    if (hasBuilt(state, b => b.type === 'throne')) score += 18;
    if (hasBuilt(state, b => b.type === 'lamp')) score += 12;
    if (hasBuilt(state, b => b.type === 'hospitalBed' || b.type === 'bed')) score += 12;
    score += Object.values(state.buildings).filter(b => b.built && BUILDINGS[b.type]?.beauty).length * 3;
    st.score += score;
    logEvent(state, `Stellarch hospitality day scored ${score} (feasts served: ${mealsUsed}). Total ${st.score}/150.`, 'info');
    if (st.daysLeft <= 0) {
      const v = state.visitors.find(x => x.faction === 'stellarch');
      if (v) { v.visitT = 0.2; }
      if (st.score >= 150) {
        winGame(state, 'Departing with the Stellarch', `The High Stellarch clasps your hand and laughs like thunder over warm fudge. “A cup worth drinking from — to my capital, little host of the frontier.” The colony leaves in state, and the galaxy is yours.`);
      } else {
        logEvent(state, 'The Stellarch departs… impressed only mildly. The Dunkening route can be attempted again in a few days.', 'bad');
        state.uiEvents.push({ kind: 'bad', message: 'The Stellarch was not sufficiently hosted (need 150).' });
      }
      state.endings.stellarch = { active: false, daysLeft: 0, score: 0, cooldown: 4 };
    }
  } else if (st.cooldown > 0) st.cooldown--;
  // hotfudge upload
  if (state.endings.hotfudge.active) {
    state.endings.hotfudge.uploadDays--;
    spawnRaid(state, threatPoints(state) * 0.6, 'raider');
    if (state.endings.hotfudge.uploadDays <= 0) {
      state.endings.hotfudge.active = false;
      winGame(state, 'HOTFUDGE accepts you', `The terminal exhales warm chocolate light. Somewhere inside the planet-sized mind, your maps unfold like a feast laid out for a god. HOTFUDGE offers you the frontier — every road, every gate, every secret. You take it.`);
    } else {
      logEvent(state, `Hotfudge upload: ${state.endings.hotfudge.uploadDays} day(s) remaining. Defend the terminal!`, 'bad');
    }
  }
  // lloyd awakening
  if (state.endings.lloyd.active) {
    state.endings.lloyd.daysLeft--;
    const m = state.landmarks.monolith;
    for (let i = 0; i < 3; i++) {
      const h = makePawn(state, { hostile: true, faction: 'anomaly', weapon: 'blade', x: clamp(m.x + state.rng.int(-4, 4), 1, GRID_W - 2), y: clamp(m.y + state.rng.int(-4, 4), 1, GRID_H - 2) });
      h.name = 'Husk';
      state.raiders.push(h);
    }
    if (state.endings.lloyd.daysLeft <= 0) {
      state.endings.lloyd.active = false;
      state.endings.lloyd.awakened = true;
      const aliveHusks = state.raiders.filter(r => r.faction === 'anomaly').length;
      if (aliveHusks <= 2) {
        winGame(state, 'Lloyd wakes — and smiles', `The monolith opens like a door in a cathedral of dark chocolate. Lloyd steps out… and thanks you for holding the line. The frontier bows. Some doors, once opened, never close again.`);
      } else {
        logEvent(state, 'The husks overwhelm the crater. Lloyd settles back into dreaming — this time.', 'bad');
        state.endings.lloyd.awakened = false;
      }
    } else {
      logEvent(state, `Lloyd stirs… ${state.endings.lloyd.daysLeft} day(s) until He wakes. Hold the crater!`, 'bad');
    }
  }
  // autosave signal for commitment mode
  state.uiEvents.push({ kind: 'autosave', message: 'autosave' });
}

// ------------------------------------------------------------------ main update
export function updateGame(state, dtHours) {
  if (state.ended) return;
  if (!state.rng) state.rng = new RNG(state.rngState || 1);
  let remaining = Math.min(dtHours, 1.5);
  while (remaining > 0) {
    const step = Math.min(remaining, 0.06);
    remaining -= step;
    const t = state.time;
    t.elapsed += step;
    t.hour += step;
    if (t.hour >= 24) {
      t.hour -= 24;
      dailyTick(state);
      if (state.ended) return;
    }
    // colonists
    for (const p of state.pawns) updatePawn(state, p, step);
    // visitors: traders leave on timer, joiners join when they arrive
    updateVisitors(state, step);
    for (let i = state.visitors.length - 1; i >= 0; i--) {
      const v = state.visitors[i];
      if (v.joiner && !v.dead) {
        const L = state.landmarks.landing;
        if (dist(v.x, v.y, L.x, L.y) < 4) {
          state.visitors.splice(i, 1);
          v.joiner = false; v.isVisitor = false; v.faction = 'colony';
          state.pawns.push(v);
          logEvent(state, `${v.name} (${v.backgroundTitle}) joins ${state.cfg.colonyName}!`, 'good');
          state.uiEvents.push({ kind: 'good', message: `${v.name} joined the colony!` });
        }
      }
    }
    updateRaiders(state, step);
    updateAnimals(state, step);
    updateFires(state, step);
    // designated hunt orders: wake nearest hunter
    if (state.designated.hunt.length) {
      const target = state.animals.find(a => state.designated.hunt.includes(a.id) && !a.dead);
      if (target && state.rng.chance(step * 2)) {
        const hunter = activeColonists(state).filter(p => !p.drafted && (p.work.animals || 0) > 0)
          .sort((a, b) => dist(a.x, a.y, target.x, target.y) - dist(b.x, b.y, target.x, target.y))[0]
          || activeColonists(state).filter(p => !p.drafted).sort((a, b) => dist(a.x, a.y, target.x, target.y) - dist(b.x, b.y, target.x, target.y))[0];
        if (hunter) {
          clearJob(state, hunter);
          setJob(state, hunter, { kind: 'hunt', phase: 'goto', animalId: target.id, workLeft: 0.1, claim: 'hunt:' + target.id });
          goTo(state, hunter, Math.floor(target.x), Math.floor(target.y), true);
        }
      }
    }
    // turrets
    updateTurrets(state, step);
    // projectiles decay
    for (let i = state.projectiles.length - 1; i >= 0; i--) {
      state.projectiles[i].life -= step * 6;
      if (state.projectiles[i].life <= 0) state.projectiles.splice(i, 1);
    }
    // storyteller
    updateStoryteller(state, step);
    checkDefeat(state);
    if (state.ended) return;
  }
  state.rngState = state.rng.s;
}

function updateTurrets(state, dt) {
  for (const b of Object.values(state.buildings)) {
    if (b.type !== 'turret' || !b.built) continue;
    b.fireCd = Math.max(0, (b.fireCd || 0) - dt * 4);
    let target = null, bd = 9;
    for (const r of state.raiders) {
      if (r.dead) continue;
      const d = dist(r.x, r.y, b.x + 0.5, b.y + 0.5);
      if (d < bd) { bd = d; target = r; }
    }
    if (!target) continue;
    b.aimAngle = Math.atan2(target.y - b.y, target.x - b.x);
    if (b.fireCd <= 0) {
      b.fireCd = 0.9;
      const cover = coverBonusAt(state, target.x, target.y, b.x, b.y);
      spawnTracer(state, b.x + 0.5, b.y - 0.2, target.x, target.y - 0.3, false);
      if (state.rng.chance(clamp(0.72 * (1 - cover), 0.05, 0.9))) {
        damagePawn(state, target, 11 * state.rng.range(0.8, 1.2), null);
      }
    }
  }
}

function checkDefeat(state) {
  if (state.ended) return;
  const alive = activeColonists(state).filter(p => !p.downed);
  const anyAlive = state.pawns.some(p => !p.dead && !p.isCookie);
  if (!anyAlive && alive.length === 0) {
    // colonists all dead (cookie alone can't win)
    if (state.pawns.some(p => !p.isCookie)) loseGame(state, `Every colonist of ${state.cfg.colonyName} is gone. Cookie keeps the kettle warm for no one, and the frontier forgets your name.`);
  }
}

// ------------------------------------------------------------------ alerts & persistence
export function computeAlerts(state) {
  const alerts = [];
  const pop = activeColonists(state);
  const food = state.resources.meals + state.resources.rawFood;
  if (food < Math.max(3, pop.length * 2)) alerts.push({ level: 'bad', text: `Low food (${food} total)` });
  const sad = pop.filter(p => !p.downed && p.mood < 25);
  if (sad.length) alerts.push({ level: 'warn', text: `Mental break risk: ${sad.map(p => p.name.split(' ')[0]).join(', ')}` });
  const downed = pop.filter(p => p.downed);
  if (downed.length) alerts.push({ level: 'bad', text: `${downed.map(p => p.name.split(' ')[0]).join(', ')} downed — needs rescue/tending` });
  if (state.fires.length) alerts.push({ level: 'bad', text: `${state.fires.length} fire(s) burning!` });
  if (state.raiders.length) alerts.push({ level: 'bad', text: `${state.raiders.length} hostile(s) in the colony!` });
  if (state.launch.active) alerts.push({ level: 'warn', text: `Launch in ${state.launch.daysLeft} day(s) — defend the ship!` });
  if (state.story.weather.type === 'coldSnap') alerts.push({ level: 'warn', text: 'Cold snap — crops and sleep suffer' });
  if (state.resources.wood <= 0) alerts.push({ level: 'warn', text: 'No wood — order chopping (Plants/Construct work)' });
  return alerts;
}

export function serializeGame(state) {
  const copy = { ...state };
  delete copy.rng;
  delete copy.blocked;
  copy.terrain = Array.from(state.terrain);
  // jobs/paths are rebuilt on load to avoid stale references
  copy.pawns = state.pawns.map(p => ({ ...p, job: null, path: [], traitObjsCache: undefined, moveTarget: null }));
  copy.raiders = state.raiders.map(p => ({ ...p, job: null, path: [], traitObjsCache: undefined, moveTarget: null }));
  copy.visitors = state.visitors.map(p => ({ ...p, job: null, path: [], traitObjsCache: undefined, moveTarget: null }));
  copy.claims = {};
  return JSON.parse(JSON.stringify(copy));
}

export function reviveGame(data) {
  const state = { ...data };
  state.terrain = new Uint8Array(data.terrain);
  state.rng = new RNG(data.rngState || data.cfg.seed || 1);
  state.blocked = new Set();
  state.claims = {};
  for (const arr of [state.pawns, state.raiders, state.visitors]) {
    for (const p of arr) {
      p.job = null; p.path = []; p.moveTarget = null;
      p.traitObjsCache = (p.traits || []).map(id => TRAITS.find(t => t.id === id)).filter(Boolean);
      if (p.isCookie && p.dormant === undefined) p.dormant = false;
    }
  }
  for (const a of state.animals) a.path = a.path || [];
  rebuildBlocked(state);
  return state;
}
