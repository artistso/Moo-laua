// DICE MILK — UI / input / main integration.
// Canvas game view (renderer.js) + DOM HUD. All sim rules live in sim.js.
import { GRID_W, GRID_H, TILE, WORK_TYPES, TRAITS, BUILDINGS, SHIP_PARTS, RESEARCH, STORYTELLERS, DIFFICULTIES, SCENARIOS, RESOURCE_LABELS, ENDINGS, WEAPONS } from './data.js';
import {
  createGame, updateGame, placeBuilding, placeShipPart, demolishBuilding, applyOrder, setZoneRect,
  setResearch, serializeGame, reviveGame, computeAlerts, toggleDraft, giveMoveOrder, setPawnWork,
  orderInvestigate, orderVisit, canLaunch, startLaunch, cancelLaunch, stellarchRequirements,
  inviteStellarch, startHotfudgeUpload, awakenLloyd, shipReady, executeTrade, aliveColonists, activeColonists, terrainAt,
} from './sim.js';
import { DiceRenderer } from './render.js';

// roundRect fallback for older WebViews
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); return this; };
}

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const SAVE_KEY = 'dice-milk-save-v1';
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};

const canvas = $('#world');
const renderer = new DiceRenderer(canvas);
const view = { cx: GRID_W / 2, cy: GRID_H / 2, zoom: 30 };
const ui = {
  tool: 'select', buildType: 'wall', buildPart: 'hull', shipTool: false,
  selectedPawnId: null, selectedKind: null, selectedId: null, selectedTile: null,
  hoverTile: null, dragRect: null,
};
let state = null;
let gameStarted = false;
let speed = 1, lastSpeed = 1;
let modalOpen = false;
let endShown = false;
let tradeVisitorId = null;
const SPEED_HPS = [0, 0.5, 1.5, 4]; // game hours per real second
const RES_COLORS = { wood: '#a5713c', rawFood: '#e05a4e', meals: '#f2c14e', components: '#9db7c9', steel: '#b9c2cc', cloth: '#e8e3d5', medicine: '#f5f5f5', garments: '#7db3e8' };
const ANIMAL_LABELS = { cat: 'Cat', grazer: 'Grazer', boar: 'Wild boar' };
const JOB_LABELS = { chop: 'Chopping wood', harvest: 'Harvesting', sow: 'Sowing', build: 'Building', cook: 'Cooking', research: 'Researching', craft: 'Crafting garments', tame: 'Taming', hunt: 'Hunting', haul: 'Hauling', deposit: 'Depositing goods', tend: 'Tending patient', extinguish: 'Fighting fire', eat: 'Eating', sleep: 'Sleeping', rec: 'Recreating', wander: 'Wandering', investigate: 'Investigating the wreck', visit: 'Travelling', repairShip: 'Repairing ship', idle: 'Idle' };

// ------------------------------------------------------------------ toast
const toastEl = $('#toast');
let toastTimer = 0, lastToastAt = 0;
function toast(msg, kind = 'info') {
  const now = performance.now();
  if (kind === 'info' && now - lastToastAt < 2200) return; // throttle chatter
  lastToastAt = now;
  toastEl.textContent = msg;
  toastEl.className = kind === 'bad' ? 'bad show' : kind === 'good' ? 'good show' : 'show';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.className = ''; }, 3400);
}

// ------------------------------------------------------------------ camera helpers
function clampView() {
  view.cx = clamp(view.cx, -6, GRID_W + 6);
  view.cy = clamp(view.cy, -6, GRID_H + 6);
  view.zoom = clamp(view.zoom, 13, 110);
}
function centerOn(x, y, zoom) {
  view.cx = x; view.cy = y;
  if (zoom) view.zoom = zoom;
  clampView();
}
function fitZoom() {
  const cw = canvas.clientWidth || 1200;
  return clamp(cw / 30, 18, 46);
}
function screenToTile(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const x = clientX - rect.left, y = clientY - rect.top;
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  return {
    wx: view.cx + (x - cw / 2) / view.zoom,
    wy: view.cy + (y - ch / 2) / view.zoom,
    tx: Math.floor(view.cx + (x - cw / 2) / view.zoom),
    ty: Math.floor(view.cy + (y - ch / 2) / view.zoom),
  };
}

// ------------------------------------------------------------------ setup screen
const setup = {
  scenario: 'crashlanded', storyteller: 'cassandra', difficulty: 'strive', saveMode: 'reload',
  seed: (Math.random() * 0xffffffff) >>> 0,
};
function renderSetupCards() {
  $('#scenarioCards').innerHTML = SCENARIOS.map(s => `
    <button type="button" class="pick-card ${setup.scenario === s.id ? 'on' : ''}" data-act="pick-scenario" data-id="${s.id}">
      <b>${esc(s.name)}</b><span class="pc-title">${s.pawns} colonists</span>
      <p>${esc(s.desc)}</p>
    </button>`).join('');
  $('#storytellerCards').innerHTML = STORYTELLERS.map(s => `
    <button type="button" class="pick-card ${setup.storyteller === s.id ? 'on' : ''}" data-act="pick-storyteller" data-id="${s.id}">
      <b>${esc(s.name)}</b><span class="pc-title">${esc(s.title)}</span>
      <p>${esc(s.desc)}</p>
    </button>`).join('');
  const sel = $('#selDifficulty');
  if (!sel.options.length) {
    sel.innerHTML = DIFFICULTIES.map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join('');
    sel.value = setup.difficulty;
  }
  updateDifficultyUI();
  document.querySelectorAll('.save-mode-btn').forEach(b => b.classList.toggle('on', b.dataset.savemode === setup.saveMode));
  $('#seedText').textContent = setup.seed.toString(36).toUpperCase();
  refreshContinueBtn();
}
function updateDifficultyUI() {
  const d = DIFFICULTIES.find(x => x.id === setup.difficulty);
  $('#selDifficulty').value = setup.difficulty;
  $('#customSliders').classList.toggle('hidden', !d?.custom);
  let dd = $('#difficultyDesc');
  if (!dd) { dd = document.createElement('div'); dd.id = 'difficultyDesc'; $('#difficultyWrap').appendChild(dd); }
  dd.textContent = d ? d.desc : '';
  for (const [id, valId] of [['rngThreat', 'valThreat'], ['rngFreq', 'valFreq'], ['rngPositive', 'valPositive']]) {
    const el = document.getElementById(id);
    if (el) document.getElementById(valId).textContent = (el.value / 100).toFixed(1) + '×';
  }
}
function refreshContinueBtn() {
  $('#btnContinue').classList.toggle('hidden', !store.get(SAVE_KEY));
}
function setupCfg() {
  const name = $('#inColonyName').value.trim() || 'New Dice Milk';
  return {
    colonyName: name, scenario: setup.scenario, storyteller: setup.storyteller,
    difficulty: setup.difficulty, saveMode: setup.saveMode, seed: setup.seed,
    custom: {
      threat: (+$('#rngThreat').value || 100) / 100,
      freq: (+$('#rngFreq').value || 100) / 100,
      positive: (+$('#rngPositive').value || 100) / 100,
    },
  };
}

// ------------------------------------------------------------------ game lifecycle
let sigs = {};
function resetSigs() { sigs = {}; }
function enterGame(newState, fresh) {
  state = newState;
  renderer.cacheFor = null;
  gameStarted = true;
  endShown = false;
  speed = 1; lastSpeed = 1;
  modalOpen = false;
  ui.selectedPawnId = null; ui.selectedKind = null; ui.selectedId = null; ui.selectedTile = null;
  $('#inspector').classList.add('hidden');
  $('#endScreen').classList.add('hidden');
  ['researchScreen', 'goalsScreen', 'helpScreen', 'tradeScreen', 'menuScreen'].forEach(id => $('#' + id).classList.add('hidden'));
  $('#setupScreen').classList.add('hidden');
  const L = state.landmarks.landing || { x: GRID_W / 2, y: GRID_H / 2 };
  centerOn(L.x + 1, L.y + 2, fitZoom());
  setTool('select');
  updateSpeedButtons();
  resetSigs();
  updateDraftAllLabel();
  requestWakeLock();
  if (fresh) toast(`${state.cfg.colonyName} founded. Stay alive — and get someone home.`, 'good');
}
function fitBackdrop() {
  state = createGame({ scenario: 'crashlanded', storyteller: 'cassandra', difficulty: 'strive', saveMode: 'reload', seed: setup.seed, colonyName: 'New Dice Milk' });
  renderer.cacheFor = null;
  const L = state.landmarks.landing;
  centerOn(L.x + 1, L.y + 2, fitZoom());
}
function doSave(silent = false) {
  if (!state || state.ended) return false;
  const ok = store.set(SAVE_KEY, JSON.stringify(serializeGame(state)));
  if (!silent) toast(ok ? 'Colony saved.' : 'Save failed (storage unavailable).', ok ? 'good' : 'bad');
  refreshContinueBtn();
  return ok;
}
function doLoad() {
  const raw = store.get(SAVE_KEY);
  if (!raw) { toast('No saved colony found.', 'bad'); return false; }
  try {
    const data = JSON.parse(raw);
    enterGame(reviveGame(data), false);
    toast(`Loaded ${state.cfg.colonyName} — day ${state.time.day}.`, 'good');
    return true;
  } catch (e) {
    toast('Save data is damaged and could not be loaded.', 'bad');
    return false;
  }
}
function abandonToSetup() {
  gameStarted = false;
  modalOpen = false;
  ['researchScreen', 'goalsScreen', 'helpScreen', 'tradeScreen', 'menuScreen', 'endScreen'].forEach(id => $('#' + id).classList.add('hidden'));
  $('#setupScreen').classList.remove('hidden');
  $('#inspector').classList.add('hidden');
  $('#buildMenu').classList.add('hidden');
  fitBackdrop();
  refreshContinueBtn();
}
async function requestWakeLock() {
  try { if (navigator.wakeLock) await navigator.wakeLock.request('screen'); } catch { /* optional */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden && gameStarted && state && !state.ended) doSave(true);
});

// ------------------------------------------------------------------ modals
const MODALS = ['researchScreen', 'goalsScreen', 'helpScreen', 'tradeScreen', 'menuScreen', 'endScreen'];
function openModal(id) {
  MODALS.forEach(m => $('#' + m).classList.toggle('hidden', m !== id));
  modalOpen = true;
  if (id === 'researchScreen') renderResearch();
  if (id === 'goalsScreen') renderGoals();
  if (id === 'menuScreen') renderMenuNote();
  if (id === 'tradeScreen') renderTrade();
}
function closeModals() {
  MODALS.forEach(m => $('#' + m).classList.add('hidden'));
  modalOpen = false;
}
function anyModalOpen() { return MODALS.some(id => !$('#' + id).classList.contains('hidden')); }

// ------------------------------------------------------------------ HUD
function updateSpeedButtons() {
  const map = { 0: '#btnPause', 1: '#btnPlay1', 2: '#btnPlay2', 3: '#btnPlay3' };
  for (const [sp, sel] of Object.entries(map)) $(sel).classList.toggle('on', +sp === speed);
}
function setSpeed(sp) {
  if (sp > 0) lastSpeed = sp;
  speed = sp;
  updateSpeedButtons();
}
function hudClock() {
  if (!state) return;
  const h = state.time.hour ?? 6;
  const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  const dayTxt = `Day ${state.time.day}`;
  const hourTxt = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  if ($('#clockDay').textContent !== dayTxt) $('#clockDay').textContent = dayTxt;
  if ($('#clockHour').textContent !== hourTxt) $('#clockHour').textContent = hourTxt;
}
function hudResources() {
  if (!state) return;
  const pop = activeColonists(state).length;
  const food = state.resources.meals + state.resources.rawFood;
  $('#resourcesBar').innerHTML = Object.keys(RESOURCE_LABELS).map(k => {
    const low = (k === 'meals' || k === 'rawFood') && food < Math.max(3, pop * 2) && state.resources[k] === 0;
    return `<div class="res-pill ${low ? 'low' : ''}" title="${esc(RESOURCE_LABELS[k])}"><span class="res-dot" style="background:${RES_COLORS[k]}"></span>${esc(RESOURCE_LABELS[k])} ${Math.floor(state.resources[k] || 0)}</div>`;
  }).join('');
}
function moodColor(m) { return m > 55 ? '#6fe07f' : m > 30 ? '#ffd23f' : '#ff5a4d'; }
function hudRoster() {
  if (!state) return;
  const list = state.pawns.filter(p => !p.isVisitor);
  const sig = list.map(p => `${p.id}${p.dead ? 'D' : ''}${Math.round(p.hp / 10)}${Math.round((p.mood || 0) / 10)}${p.downed ? '!' : ''}${p.drafted ? 'F' : ''}${p.sleeping ? 'Z' : ''}`).join('|');
  if (sigs.roster === sig) return;
  sigs.roster = sig;
  $('#roster').innerHTML = list.map(p => {
    if (p.dead) return `<button class="roster-card dead" data-act="sel-pawn" data-id="${p.id}"><div class="rc-name">${esc(p.name)}</div><div class="rc-sub">Deceased</div></button>`;
    const mood = Math.round(p.mood || 0);
    return `<button class="roster-card ${ui.selectedPawnId === p.id ? 'sel' : ''} ${p.downed ? 'downed' : ''}" data-act="sel-pawn" data-id="${p.id}">
      <div class="rc-name">${esc(p.isCookie ? 'Cookie' : p.name)}</div>
      <div class="rc-sub">${esc(p.downed ? 'Downed!' : p.drafted ? 'Drafted' : p.sleeping ? 'Sleeping' : (JOB_LABELS[p.job?.kind] || 'Idle'))}</div>
      <div class="rc-bars">
        <div class="rc-bar"><div style="width:${clamp(p.hp / p.maxHp * 100, 0, 100)}%;background:#e05a4e"></div></div>
        ${p.isCookie ? '' : `<div class="rc-bar"><div style="width:${clamp(p.needs.food, 0, 100)}%;background:#f2c14e"></div></div><div class="rc-bar"><div style="width:${clamp(p.needs.rest, 0, 100)}%;background:#7db3e8"></div></div>`}
      </div>
      ${p.isCookie ? `<div class="rc-mood" style="color:#8fd8ff">${p.dormant ? 'Dormant…' : 'Helper bot'}</div>` : `<div class="rc-mood" style="color:${moodColor(mood)}">Mood ${mood}</div>`}
    </button>`;
  }).join('');
}
function hudAlerts() {
  if (!state) return;
  const alerts = computeAlerts(state);
  // launch countdown gets top billing
  if (state.launch?.active) {
    alerts.unshift({ level: 'warn', text: `Launch in ${Math.ceil(state.launch.daysLeft)} day(s) — defend the ship!` });
  }
  const sig = alerts.map(a => a.level + a.text).join('|');
  if (sigs.alerts === sig) return;
  sigs.alerts = sig;
  $('#alerts').innerHTML = alerts.map(a => `<div class="alert-chip ${a.level === 'bad' ? 'bad' : ''}">${esc(a.text)}</div>`).join('');
}
function hudLog() {
  if (!state || $('#logPanel').classList.contains('hidden')) return;
  const sig = state.log.length + '|' + (state.log[state.log.length - 1]?.text || '');
  if (sigs.log === sig) return;
  sigs.log = sig;
  $('#logList').innerHTML = state.log.map(e => `<div class="${e.kind === 'good' ? 'good' : e.kind === 'bad' ? 'bad' : e.kind === 'warn' ? 'warn' : ''}"><b>Day ${e.day}</b> — ${esc(e.text)}</div>`).join('');
  const list = $('#logList');
  list.scrollTop = list.scrollHeight;
}
function updateDraftAllLabel() {
  const any = state && activeColonists(state).some(p => p.drafted);
  const el = $('#draftAllLabel');
  if (el) el.textContent = any ? 'Undraft all' : 'Draft all';
}

// ------------------------------------------------------------------ inspector
function barRow(label, val, color) {
  const v = Math.round(clamp(val ?? 0, 0, 100));
  return `<div class="stat-bar-row"><label>${label}</label><div class="stat-bar"><div style="width:${v}%;background:${color}"></div></div><span class="stat-val">${v}</span></div>`;
}
function traitName(id) { return TRAITS.find(t => t.id === id)?.name || id; }
function pawnById(id) { return state.pawns.find(p => p.id === id) || state.visitors.find(p => p.id === id) || state.raiders.find(p => p.id === id); }
function firstColonistId() { const c = activeColonists(state).find(p => !p.downed) || activeColonists(state)[0]; return c?.id; }

function inspectorPawnHTML(p) {
  if (p.dead) {
    return `<div class="insp-sub">${esc(p.backgroundTitle || '')}</div>
      <p class="insp-note">💀 ${esc(p.name)} has died. ${p.isCookie ? 'The little round bot goes quiet…' : 'The colony feels the loss.'}</p>`;
  }
  const jobTxt = p.sleeping ? 'Sleeping' : p.downed ? 'Downed — needs rescue' : (JOB_LABELS[p.job?.kind] || 'Idle');
  const carryTxt = p.carry ? `<br>Carrying: ${esc(RESOURCE_LABELS[p.carry.kind] || p.carry.kind)} ×${p.carry.amount}` : '';
  const rels = (p.relations || []).map(r => {
    const o = state.pawns.find(q => q.id === r.otherId);
    return o ? `<span class="trait-chip" title="${esc(r.type)}">${esc(o.name.split(' ')[0])} · ${esc(r.type)}</span>` : '';
  }).join('');
  const traits = (p.traits || []).map(id => {
    const t = TRAITS.find(x => x.id === id);
    return `<span class="trait-chip" title="${esc(t?.desc || '')}">${esc(t?.name || id)}</span>`;
  }).join('');
  const skills = WORK_TYPES.map(w => {
    const incapable = (p.incapable || []).includes(w.id);
    return `<div class="skill-row"><span>${esc(w.label)}${incapable ? ' <span class="incap">(incapable)</span>' : ''}</span><b>${Math.round(p.skills?.[w.id] || 0)}</b></div>`;
  }).join('');
  const prio = WORK_TYPES.map(w => {
    const incapable = (p.incapable || []).includes(w.id);
    const cur = p.work?.[w.id] ?? 0;
    const btns = [1, 2, 3, 4, 5, 0].map(v => `<button class="prio-btn ${v === 0 ? 'off' : ''} ${cur === v ? 'on' : ''}" data-act="work" data-w="${w.id}" data-v="${v}" ${incapable ? 'disabled' : ''} title="${v === 0 ? 'Never' : 'Priority ' + v}">${v === 0 ? '✕' : v}</button>`).join('');
    return `<span class="prio-label">${esc(w.label)}</span><span class="prio-btns">${btns}</span>`;
  }).join('');
  const canAct = !p.isVisitor && p.faction !== 'raider' && p.faction !== 'anomaly';
  return `
    <div class="insp-sub">${esc(p.backgroundTitle || '')} · age ${p.age ?? '?'}${p.isCookie ? ' · round helper-bot' : ''}</div>
    <p class="insp-note" style="margin-top:0">${esc(jobTxt)}${carryTxt}${p.drafted ? '<br><b style="color:#ffd23f">Drafted — tap the map to move. They will fight back.</b>' : ''}</p>
    ${p.isCookie ? '' : `
    <div class="insp-section"><h4>NEEDS &amp; MOOD</h4>
      ${barRow('Health', p.hp / p.maxHp * 100, '#e05a4e')}
      ${barRow('Food', p.needs.food, '#f2c14e')}
      ${barRow('Rest', p.needs.rest, '#7db3e8')}
      ${barRow('Recreation', p.needs.rec, '#b79ced')}
      ${barRow('Clothes', p.needs.clothes, '#6fe07f')}
      ${barRow('Mood', p.mood, moodColor(p.mood || 0))}
      <p class="insp-note">Low mood risks mental breaks (dazes, tantrums, fire-starting). Feed, rest, clothe and entertain colonists; beds, tables, lamps and finished meals all help.</p>
    </div>`}
    ${p.backgroundDesc ? `<div class="insp-section"><h4>BACKSTORY</h4><p class="insp-note" style="margin-top:0">${esc(p.backgroundDesc)}</p></div>` : ''}
    ${traits ? `<div class="insp-section"><h4>TRAITS</h4>${traits}</div>` : ''}
    ${rels ? `<div class="insp-section"><h4>RELATIONSHIPS</h4>${rels}</div>` : ''}
    ${canAct ? `
    <div class="insp-section"><h4>SKILLS</h4>${skills}</div>
    <div class="insp-section"><h4>WORK PRIORITIES</h4><div class="prio-grid">${prio}</div>
    <p class="insp-note">1 = do first … 5 = only when free, ✕ = never. ${esc(p.name.split(' ')[0])} picks the highest-priority available work.</p></div>
    <div class="insp-actions">
      <button class="${p.drafted ? '' : 'primary'}" data-act="draft-toggle">${p.drafted ? 'Undraft' : 'Draft (combat) 🚩'}</button>
      ${!p.isCookie && !state.flags.cookieMet ? `<button data-act="investigate">Investigate eastern wreck 🔍</button>` : ''}
      <button data-act="visit" data-kind="monolith">Visit monolith 🗿</button>
      <button data-act="visit" data-kind="terminal">Visit terminal 🖥</button>
    </div>` : `<div class="insp-actions">${p.offers?.length ? `<button class="primary" data-act="open-trade">Trade 🤝</button>` : ''}</div>`}
  `;
}
function inspectorBuildingHTML(b) {
  const def = BUILDINGS[b.type] || SHIP_PARTS.find(s => s.id === b.type) || {};
  const cost = def.cost ? Object.entries(def.cost).map(([k, n]) => `${n} ${RESOURCE_LABELS[k] || k}`).join(' · ') : '';
  const prog = b.built ? 100 : Math.round(clamp(b.progress || 0, 0, 1) * 100);
  return `
    <div class="insp-sub">${b.built ? 'Built' : 'Under construction ' + prog + '%'} · ${Math.round(b.hp)}/${Math.round(b.maxHp || def.hp || 100)} HP</div>
    ${def.desc ? `<p class="insp-note" style="margin-top:0">${esc(def.desc)}</p>` : ''}
    ${cost ? `<p class="insp-note">Cost: ${esc(cost)}</p>` : ''}
    <div class="insp-actions"><button class="danger" data-act="demolish" data-id="${b.id}">Demolish (½ refund)</button></div>`;
}
function inspectorAnimalHTML(a) {
  const label = a.name || ANIMAL_LABELS[a.kind] || a.kind;
  const bondedId = a.bondedTo ?? a.bondId ?? a.masterId ?? a.bondedPawnId;
  const bondedPawn = bondedId ? state.pawns.find(p => p.id === bondedId) : null;
  return `
    <div class="insp-sub">${esc(ANIMAL_LABELS[a.kind] || a.kind)}${a.tamed ? ' · tame' : ' · wild'}${a.isBaby ? ' · baby' : ''}</div>
    ${barRow('Health', a.hp / a.maxHp * 100, '#ff9a3c')}
    ${a.tamed
      ? `<p class="insp-note">Tame and content. Follows colonists, hauls goods, and may breed. ${bondedPawn ? 'Bonded with ' + esc(bondedPawn.name) + '.' : ''} Sonshine &amp; Orbit the cats keep morale high just by existing.</p>`
      : `<p class="insp-note">Wild. A colonist with <b>Animals</b> work and raw food can lure and tame it — a failed attempt may provoke an attack!</p>
         <div class="insp-actions"><button data-act="tame-order" data-id="${a.id}">Order tame attempt</button></div>`}`;
}
function inspectorLandmarkHTML(kind) {
  const E = state.endings;
  if (kind === 'cookieShip') {
    const recruited = E.cookie.recruited;
    return `<div class="insp-sub">Far to the east · crashed courier</div>
      <p class="insp-note" style="margin-top:0">A broken starship, nose-down in the dirt. Something round and helpful tends the wreck…</p>
      ${recruited ? `<p class="insp-note"><b style="color:#6fe07f">Cookie</b> has joined the colony and is repairing the ship: <b>${Math.round(E.cookie.integrity)}%</b>. Haul components &amp; steel to the autodoc piles nearby; launch needs 5 defended days.</p>` : `<p class="insp-note">Send a colonist to investigate. Befriending Cookie may be your fastest way home.</p>`}
      <div class="insp-actions">
        <button class="primary" data-act="investigate">Send investigator 🔍</button>
        ${recruited ? `<button data-act="goal" data-goal="cookie-launch">Launch Cookie's ship 🚀</button>` : ''}
      </div>`;
  }
  if (kind === 'monolith') {
    const status = E.lloyd.awakened ? 'Lloyd has awakened. The story ends in wonder and terror.'
      : E.lloyd.active ? `Lloyd is waking — ${Math.ceil(E.lloyd.daysLeft)} day(s) left. Hold the crater!`
      : state.flags.monolithSeen ? 'Scouted. Build a <b>Lloyd stabilizer</b> here (Machining), offer 25 components, and hold the crater for 2 days.'
      : 'A black slab older than the colony, humming at the edge of hearing. Something is buried under this world.';
    return `<div class="insp-sub">South-west · the Lloyd monolith</div>
      <p class="insp-note" style="margin-top:0">${status}</p>
      <div class="insp-actions">
        <button data-act="visit" data-kind="monolith">Send scout 🗿</button>
        <button class="danger" data-act="goal" data-goal="lloyd-awaken">Awaken Lloyd 😱</button>
      </div>`;
  }
  if (kind === 'terminal') {
    const status = E.hotfudge.active ? `Upload running — ${Math.ceil(E.hotfudge.uploadDays)} day(s) left. Defend the terminal!`
      : state.flags.terminalSeen ? 'Scouted. With 3 map pieces and 30 components, HOTFUDGE can be persuaded to open the way.'
      : 'A fudge-brown terminal grown around ancient machinery. A vast AI listens on the other side.';
    return `<div class="insp-sub">North-west · HOTFUDGE terminal</div>
      <p class="insp-note" style="margin-top:0">${status}</p>
      <p class="insp-note">Map pieces: <b>${E.hotfudge.pieces}/3</b> — buy them from trader caravans.</p>
      <div class="insp-actions">
        <button data-act="visit" data-kind="terminal">Send scout 🖥</button>
        <button class="primary" data-act="goal" data-goal="hotfudge-upload">Begin upload (30 comp.)</button>
      </div>`;
  }
  // landing / colony summary
  const pop = aliveColonists(state);
  return `<div class="insp-sub">Colony heart · Day ${state.time.day}</div>
    <p class="insp-note" style="margin-top:0"><b>${esc(state.cfg.colonyName)}</b> — ${pop.length} colonist(s) standing, ${state.stats.kills} hostiles defeated, ${Math.floor(state.stats.mealsCooked)} meals cooked, ${Math.floor(state.stats.animalsTamed)} animals tamed.</p>
    <p class="insp-note">Five roads lead off this world — open <b>Endings</b> (top bar) to pursue one: your own starship, Cookie's repair job, the Dunkening visit, the Hotfudge maps, or waking Lloyd.</p>`;
}
function renderInspector(force = false) {
  const panel = $('#inspector');
  if (!state || !ui.selectedKind) { panel.classList.add('hidden'); return; }
  let title = '', html = '', sig = '';
  if (ui.selectedKind === 'pawn' || ui.selectedKind === 'visitor' || ui.selectedKind === 'enemy') {
    const p = pawnById(ui.selectedId);
    if (!p) { clearSelection(); return; }
    title = p.name;
    html = inspectorPawnHTML(p);
    sig = `${p.id}|${Math.round(p.hp)}|${Math.round(p.mood || 0)}|${p.job?.kind || ''}|${p.drafted ? 1 : 0}|${p.downed ? 1 : 0}|${p.dead ? 1 : 0}|${JSON.stringify(p.work)}|${p.carry?.kind || ''}${p.carry?.amount || 0}|${state.endings.cookie.integrity ? Math.floor(state.endings.cookie.integrity) : 0}`;
  } else if (ui.selectedKind === 'building') {
    const b = state.buildings[ui.selectedId];
    if (!b) { clearSelection(); return; }
    const def = BUILDINGS[b.type] || SHIP_PARTS.find(s => s.id === b.type);
    title = def?.name || b.type;
    html = inspectorBuildingHTML(b);
    sig = `${b.id}|${b.built ? 1 : 0}|${Math.round(clamp(b.progress || 0, 0, 1) * 50)}|${Math.round(b.hp)}`;
  } else if (ui.selectedKind === 'animal') {
    const a = state.animals.find(x => x.id === ui.selectedId);
    if (!a || a.dead) { clearSelection(); return; }
    title = a.name || (ANIMAL_LABELS[a.kind] || a.kind);
    html = inspectorAnimalHTML(a);
    sig = `${a.id}|${Math.round(a.hp)}|${a.tamed ? 1 : 0}`;
  } else if (ui.selectedKind === 'landmark') {
    const names = { cookieShip: "Cookie's wreck", monolith: 'The Monolith', terminal: 'HOTFUDGE terminal', landing: state.cfg.colonyName };
    title = names[ui.selectedId] || 'Landmark';
    html = inspectorLandmarkHTML(ui.selectedId);
    sig = ui.selectedId + JSON.stringify(state.endings) + JSON.stringify(state.flags) + (state.launch.daysLeft || 0);
  } else { clearSelection(); return; }
  if (!force && sigs.inspector === sig && !panel.classList.contains('hidden')) return;
  sigs.inspector = sig;
  $('#inspTitle').textContent = title;
  $('#inspBody').innerHTML = html;
  panel.classList.remove('hidden');
}
function clearSelection() {
  ui.selectedPawnId = null; ui.selectedKind = null; ui.selectedId = null; ui.selectedTile = null;
  sigs.inspector = '';
  $('#inspector').classList.add('hidden');
  sigs.roster = '';
}
function selectPawn(p, center = false) {
  const isVisitor = !!p.isVisitor;
  const isEnemy = p.faction === 'raider' || p.faction === 'anomaly';
  ui.selectedKind = isEnemy ? 'enemy' : isVisitor ? 'visitor' : 'pawn';
  ui.selectedId = p.id;
  ui.selectedPawnId = (!isVisitor && !isEnemy) ? p.id : null;
  ui.selectedTile = { x: Math.floor(p.x), y: Math.floor(p.y) };
  if (center) centerOn(p.x, p.y, fitZoom());
  sigs.roster = '';
  renderInspector(true);
}

// ------------------------------------------------------------------ research / goals / trade
function renderResearch() {
  const R = state.research;
  const rows = RESEARCH.map(def => {
    const done = R.done.includes(def.id);
    const current = R.current === def.id;
    const reqMet = !def.req || R.done.includes(def.req);
    const prog = current ? (R.progress?.[def.id] || 0) : 0;
    const pct = done ? 100 : clamp(prog / def.cost * 100, 0, 100);
    const reqName = def.req ? RESEARCH.find(r => r.id === def.req)?.name : null;
    let btn;
    if (done) btn = `<button class="res-btn" disabled>✓ Done</button>`;
    else if (current) btn = `<button class="res-btn" disabled>Researching…</button>`;
    else if (!reqMet) btn = `<button class="res-btn" disabled>Needs ${esc(reqName)}</button>`;
    else btn = `<button class="res-btn ready" data-act="research-set" data-id="${def.id}">Research</button>`;
    return `<div class="res-row ${done ? 'done' : ''} ${current ? 'current' : ''}">
      <div class="res-main">
        <div class="res-name">${esc(def.name)} <span style="color:#8fd8ff;font-weight:700;font-size:12px">${def.cost} pts</span></div>
        <div class="res-desc">${esc(def.desc)} <b style="color:#ffd9a0">Unlocks: ${esc(def.unlocks)}</b></div>
        ${current ? `<div class="res-prog"><div style="width:${pct.toFixed(1)}%"></div></div><div class="res-desc">${Math.floor(prog)} / ${def.cost}</div>` : done ? `<div class="res-prog"><div style="width:100%;background:#6fe07f"></div></div>` : ''}
      </div>${btn}</div>`;
  }).join('');
  $('#researchList').innerHTML = rows;
}
function goalRow(id, title, progressHTML, buttonsHTML, extra = '') {
  return `<div class="goal-row" data-goalrow="${id}"><div class="res-main"><div class="res-name">${title}</div>${progressHTML}${extra}</div><div class="goal-actions">${buttonsHTML}</div></div>`;
}
function renderGoals() {
  const E = state.endings;
  const shipParts = SHIP_PARTS.filter(s => E.ship.partsBuilt[s.id]).length;
  const shipBtn = state.launch.active && state.launch.route === 'ship'
    ? `<button class="res-btn" disabled>Launching… ${Math.ceil(state.launch.daysLeft)}d</button><button class="res-btn" data-act="goal" data-goal="cancel-launch">Abort</button>`
    : `<button class="res-btn ready" data-act="goal" data-goal="ship-launch">🚀 Launch ship</button>`;
  const cookieBtn = state.launch.active && state.launch.route === 'cookie'
    ? `<button class="res-btn" disabled>Launching… ${Math.ceil(state.launch.daysLeft)}d</button><button class="res-btn" data-act="goal" data-goal="cancel-launch">Abort</button>`
    : `<button class="res-btn ready" data-act="goal" data-goal="cookie-launch">🚀 Launch Cookie's ship</button>`;
  const stellarchReqs = stellarchRequirements(state).map(r => `<div>${r.ok ? '✅' : '⬜'} ${esc(r.label)}</div>`).join('');
  const stellarchProg = E.stellarch.active
    ? `<div class="goal-progress">Hosting… hospitality ${Math.floor(E.stellarch.score)}/150 · ${Math.ceil(E.stellarch.daysLeft)} day(s) left</div>`
    : `<div class="goal-progress">Requirements:</div><div class="res-desc" style="margin-top:2px">${stellarchReqs}</div>`;
  let lloydBtn = '';
  if (!state.flags.monolithSeen) lloydBtn += '<button class="res-btn" data-act="visit" data-kind="monolith">Scout monolith</button>';
  if (E.lloyd.awakened) lloydBtn += '<button class="res-btn" disabled>Awake ✓</button>';
  else if (E.lloyd.active) lloydBtn += '<button class="res-btn" disabled>Waking…</button>';
  else lloydBtn += '<button class="res-btn ready" data-act="goal" data-goal="lloyd-awaken">Awaken Lloyd</button>';
  const html = [
    goalRow('ship', '🏗 Build a spaceship', `<div class="goal-progress">Assemblies built: ${shipParts}/5 ${SHIP_PARTS.map(s => E.ship.partsBuilt[s.id] ? '✅' : '⬜').join(' ')}</div><div class="res-desc">Research Shipbuilding, place the five assemblies (Ship parts tool), fuel with 40 components, then survive the 15-day startup.</div>`, shipBtn),
    goalRow('cookie', "🍪 Cookie's broken ship", `<div class="goal-progress">${E.cookie.recruited ? `Integrity ${Math.floor(E.cookie.integrity)}% — ` : ''}${E.cookie.recruited ? 'Cookie is helping!' : 'Not yet found…'}</div><div class="res-desc">Investigate the eastern wreck, befriend Cookie, haul components &amp; steel to her ship. Startup: 5 days.</div>`,
      `${!E.cookie.recruited ? `<button class="res-btn" data-act="investigate">🔍 Investigate wreck</button>` : ''}${cookieBtn}`),
    goalRow('stellarch', '👑 The Dunkening visit', stellarchProg, E.stellarch.active ? `<button class="res-btn" disabled>Hosting…</button>` : `<button class="res-btn ready" data-act="goal" data-goal="stellarch-invite">Invite the Stellarch</button>`),
    goalRow('hotfudge', '🍫 The Hotfudge maps', `<div class="goal-progress">Map pieces: ${E.hotfudge.pieces}/3 ${E.hotfudge.active ? `· uploading (${Math.ceil(E.hotfudge.uploadDays)}d)` : ''}</div><div class="res-desc">Buy map pieces from trader caravans (15 comp + 10 meals each). Visit the NW terminal, offer 30 components, defend the 2-day upload.</div>`,
      `${!state.flags.terminalSeen ? `<button class="res-btn" data-act="visit" data-kind="terminal">Visit terminal</button>` : ''}${E.hotfudge.active ? `<button class="res-btn" disabled>Uploading…</button>` : `<button class="res-btn ready" data-act="goal" data-goal="hotfudge-upload">Begin upload (30 comp)</button>`}`),
    goalRow('lloyd', '🗿 Awaken Lloyd', `<div class="goal-progress">${E.lloyd.awakened ? 'Lloyd has awakened!' : E.lloyd.active ? `Waking… ${Math.ceil(E.lloyd.daysLeft)} day(s) — hold the crater!` : state.flags.monolithSeen ? 'Monolith scouted.' : 'Monolith not yet scouted.'}</div><div class="res-desc">Build a Lloyd stabilizer (Machining) by the south-west monolith, offer 25 components, defend the crater for 2 days.</div>`,
      lloydBtn),
  ].join('');
  $('#goalsList').innerHTML = html;
}
function renderTrade() {
  const v = state.visitors.find(x => x.id === tradeVisitorId);
  if (!v || !v.offers?.length) { $('#tradeList').innerHTML = '<p class="modal-sub">No offers right now.</p>'; return; }
  $('#tradeTitle').textContent = `Trading with ${v.name}`;
  $('#tradeSub').textContent = '“Good prices today, friend. The frontier is kind to those who pay.” Tap an offer to execute it.';
  $('#tradeList').innerHTML = v.offers.map(o => {
    const afford = Object.entries(o.give).every(([k, n]) => (state.resources[k] || 0) >= n);
    const giveTxt = Object.entries(o.give).map(([k, n]) => `${n} ${RESOURCE_LABELS[k] || k}`).join(' + ') || '—';
    const takeTxt = o.mapPiece ? '★ Hotfudge map piece' : Object.entries(o.take).map(([k, n]) => `${n} ${RESOURCE_LABELS[k] || k}`).join(' + ') || '—';
    return `<div class="trade-offer-row"><span><b>${esc(o.label)}</b><br><span style="color:#a9c6de;font-size:12.5px">You give: ${esc(giveTxt)} → You get: ${esc(takeTxt)}</span></span>
      <button class="res-btn ${afford ? 'ready' : ''}" data-act="trade" data-offer="${o.id}" ${afford ? '' : 'disabled'}>${afford ? 'Trade' : 'Cannot afford'}</button></div>`;
  }).join('');
}
function renderMenuNote() {
  const mode = state.cfg.saveMode === 'commitment'
    ? 'Commitment mode: the colony autosaves at dawn. Manual saving is disabled, and if the last colonist falls the save is erased forever.'
    : 'Reload-anytime mode: save and load whenever you like. Experiment fearlessly.';
  $('#saveModeNote').textContent = `${state.cfg.colonyName} · Day ${state.time.day} · ${mode}`;
  $('#mSave').style.opacity = state.cfg.saveMode === 'commitment' ? 0.45 : 1;
}

// ------------------------------------------------------------------ tools & build palette
function setTool(tool) {
  ui.tool = tool;
  document.querySelectorAll('.tool-btn[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === tool));
  const isBuild = tool === 'build' || tool === 'ship';
  $('#buildMenu').classList.toggle('hidden', !isBuild);
  if (isBuild) renderBuildMenu();
  ui.dragRect = null;
}
function buildDefForCard(type) {
  return BUILDINGS[type] || SHIP_PARTS.find(s => s.id === type);
}
function isLockedType(type) {
  const def = buildDefForCard(type);
  if (type === 'hull' || SHIP_PARTS.some(s => s.id === type)) return !state.research.done.includes('shipbuilding');
  return def?.requires && !state.research.done.includes(def.requires);
}
function renderBuildMenu() {
  const ship = ui.tool === 'ship';
  const types = ship ? SHIP_PARTS.map(s => s.id) : Object.keys(BUILDINGS);
  const cur = ship ? ui.buildPart : ui.buildType;
  $('#buildMenu').innerHTML = `<div class="build-head">${ship ? 'SHIP' : 'BUILD'}</div>` + types.map(type => {
    const def = buildDefForCard(type);
    const locked = isLockedType(type);
    const cost = Object.entries(def.cost || {}).map(([k, n]) => `${n} ${RESOURCE_LABELS[k] || k}`).join(' · ');
    const req = locked ? (SHIP_PARTS.some(s => s.id === type) ? 'Needs Shipbuilding' : `Needs ${RESEARCH.find(r => r.id === def.requires)?.name || def.requires}`) : '';
    return `<button class="build-card ${locked ? 'locked' : ''} ${cur === type ? 'sel' : ''}" data-act="build-pick" data-type="${type}">
      <div class="bc-name">${esc(def.name)}</div>
      <div class="bc-cost">${esc(cost)}${req ? `<br>🔒 ${esc(req)}` : ''}</div>
      ${def.desc ? `<div class="bc-desc">${esc(def.desc)}</div>` : `<div class="bc-desc">Ship assembly — build all five, then launch.</div>`}
    </button>`;
  }).join('');
}
function placeAt(tool, tx, ty, quietFail) {
  if (!state) return false;
  if (tool === 'build' || tool === 'ship') {
    const res = tool === 'ship' ? placeShipPart(state, ui.buildPart, tx, ty) : placeBuilding(state, ui.buildType, tx, ty);
    if (!res.ok && !quietFail) toast(res.msg, 'bad');
    return res.ok;
  }
  if (tool === 'stockpile' || tool === 'farm') {
    setZoneRect(state, tool, tx, ty, tx, ty, true);
    return true;
  }
  const res = applyOrder(state, tool, tx, ty);
  if (!res.ok && !quietFail) toast(res.msg, 'bad');
  return res.ok;
}

// ------------------------------------------------------------------ goals actions
function goalAction(goal) {
  if (!state) return;
  let res;
  switch (goal) {
    case 'ship-launch': res = startLaunch(state, 'ship'); break;
    case 'cookie-launch': res = startLaunch(state, 'cookie'); break;
    case 'cancel-launch': res = cancelLaunch(state); break;
    case 'stellarch-invite': res = inviteStellarch(state); break;
    case 'hotfudge-upload': res = startHotfudgeUpload(state); break;
    case 'lloyd-awaken': res = awakenLloyd(state); break;
    default: return;
  }
  if (res) toast(res.msg || (res.ok ? 'Done.' : 'Cannot.'), res.ok ? 'good' : 'bad');
  if (!$('#goalsScreen').classList.contains('hidden')) renderGoals();
  renderInspector(true);
}

// ------------------------------------------------------------------ global click delegation
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || !state) return;
  const act = el.dataset.act;
  const id = +el.dataset.id || null;
  const pawn = id ? pawnById(id) : null;
  switch (act) {
    case 'pick-scenario': setup.scenario = el.dataset.id; renderSetupCards(); break;
    case 'pick-storyteller': setup.storyteller = el.dataset.id; renderSetupCards(); break;
    case 'sel-pawn': {
      const p = pawnById(id);
      if (p) { selectPawn(p, true); refreshContinueBtn(); }
      break;
    }
    case 'work': {
      if (ui.selectedKind === 'pawn' && ui.selectedId) {
        setPawnWork(state, ui.selectedId, el.dataset.w, +el.dataset.v);
        renderInspector(true);
      }
      break;
    }
    case 'draft-toggle': {
      if (ui.selectedId) {
        toggleDraft(state, ui.selectedId);
        updateDraftAllLabel();
        renderInspector(true);
        sigs.roster = '';
      }
      break;
    }
    case 'investigate': {
      const pid = (ui.selectedKind === 'pawn') ? ui.selectedId : firstColonistId();
      const res = orderInvestigate(state, pid);
      toast(res.msg, res.ok ? 'good' : 'bad');
      closeModals();
      renderInspector(true);
      break;
    }
    case 'visit': {
      const pid = (ui.selectedKind === 'pawn') ? ui.selectedId : (ui.selectedKind === 'landmark' ? firstColonistId() : firstColonistId());
      const res = orderVisit(state, pid || undefined, el.dataset.kind);
      toast(res.msg, res.ok ? 'good' : 'bad');
      closeModals();
      renderInspector(true);
      break;
    }
    case 'demolish': {
      const res = demolishBuilding(state, id);
      toast(res.msg, res.ok ? 'info' : 'bad');
      if (res.ok) clearSelection();
      break;
    }
    case 'tame-order': {
      const a = state.animals.find(x => x.id === id);
      if (a) {
        const res = applyOrder(state, 'tameOrder', Math.floor(a.x), Math.floor(a.y));
        toast(res.msg, res.ok ? 'info' : 'bad');
      }
      break;
    }
    case 'open-trade': {
      tradeVisitorId = ui.selectedKind === 'visitor' ? ui.selectedId : (pawn?.isVisitor ? pawn.id : tradeVisitorId);
      openModal('tradeScreen');
      break;
    }
    case 'trade': {
      const res = executeTrade(state, tradeVisitorId, el.dataset.offer);
      const out = $('#tradeResult');
      out.textContent = res.msg;
      out.style.color = res.ok ? '#a7f3b8' : '#ffb3ab';
      renderTrade();
      break;
    }
    case 'research-set': {
      const res = setResearch(state, el.dataset.id);
      toast(res.msg, res.ok ? 'good' : 'bad');
      renderResearch();
      break;
    }
    case 'goal': goalAction(el.dataset.goal); break;
    case 'build-pick': {
      const type = el.dataset.type;
      if (ui.tool === 'ship') ui.buildPart = type; else ui.buildType = type;
      if (isLockedType(type)) {
        const def = buildDefForCard(type);
        toast(SHIP_PARTS.some(s => s.id === type) ? 'Requires Shipbuilding research.' : `Requires ${RESEARCH.find(r => r.id === def.requires)?.name || def.requires} research.`, 'bad');
      }
      renderBuildMenu();
      break;
    }
  }
});

// close buttons inside modals
document.querySelectorAll('[data-close]').forEach(btn => {
  btn.addEventListener('click', () => closeModals());
});
$('#btnCloseInsp').addEventListener('click', () => clearSelection());
$('#btnCloseLog').addEventListener('click', () => $('#logPanel').classList.add('hidden'));

// ------------------------------------------------------------------ top bar / toolbar bindings
$('#btnPause').addEventListener('click', (e) => { e.currentTarget.blur(); setSpeed(speed === 0 ? (lastSpeed || 1) : 0); });
$('#btnPlay1').addEventListener('click', (e) => { e.currentTarget.blur(); setSpeed(1); });
$('#btnPlay2').addEventListener('click', (e) => { e.currentTarget.blur(); setSpeed(2); });
$('#btnPlay3').addEventListener('click', (e) => { e.currentTarget.blur(); setSpeed(3); });
$('#btnResearch').addEventListener('click', (e) => { e.currentTarget.blur(); if (gameStarted) openModal('researchScreen'); });
$('#btnGoals').addEventListener('click', (e) => { e.currentTarget.blur(); if (gameStarted) openModal('goalsScreen'); });
$('#btnHelp').addEventListener('click', (e) => { e.currentTarget.blur(); openModal('helpScreen'); });
$('#btnSave').addEventListener('click', (e) => {
  e.currentTarget.blur();
  if (!gameStarted || !state) return;
  if (state.cfg.saveMode === 'commitment') { toast('Commitment mode: no manual saves. The colony autosaves at dawn.', 'bad'); return; }
  doSave(false);
});
$('#btnLoad').addEventListener('click', (e) => { e.currentTarget.blur(); if (doLoad()) closeModals(); });
$('#btnMenu').addEventListener('click', (e) => { e.currentTarget.blur(); if (gameStarted) openModal('menuScreen'); });
$('#btnLog').addEventListener('click', (e) => {
  e.currentTarget.blur();
  const p = $('#logPanel');
  p.classList.toggle('hidden');
  if (!p.classList.contains('hidden')) { sigs.log = ''; hudLog(); }
});
document.querySelectorAll('.tool-btn[data-tool]').forEach(btn => {
  btn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    setTool(btn.dataset.tool);
  });
});
$('#btnDraftAll').addEventListener('click', (e) => {
  e.currentTarget.blur();
  if (!state) return;
  toggleDraft(state, 0, true);
  updateDraftAllLabel();
  sigs.roster = '';
  toast(activeColonists(state).some(p => p.drafted) ? 'All colonists drafted — tap the map to command them.' : 'All colonists undrafted.', 'info');
});
$('#btnCenter').addEventListener('click', (e) => {
  e.currentTarget.blur();
  if (!state) return;
  const L = state.landmarks.landing;
  centerOn(L.x + 1, L.y + 2, fitZoom());
});
// menu modal
$('#mResume').addEventListener('click', () => closeModals());
$('#mResearch').addEventListener('click', () => openModal('researchScreen'));
$('#mGoals').addEventListener('click', () => openModal('goalsScreen'));
$('#mHelp').addEventListener('click', () => openModal('helpScreen'));
$('#mSave').addEventListener('click', () => {
  if (!state) return;
  if (state.cfg.saveMode === 'commitment') { toast('Commitment: autosave at dawn only.', 'bad'); return; }
  doSave(false);
});
$('#mLoad').addEventListener('click', () => { if (doLoad()) closeModals(); });
let abandonArmed = false, abandonTimer = 0;
$('#mNewGame').addEventListener('click', (e) => {
  if (!abandonArmed) {
    abandonArmed = true;
    e.currentTarget.textContent = 'Tap again to abandon this colony!';
    clearTimeout(abandonTimer);
    abandonTimer = setTimeout(() => { abandonArmed = false; e.currentTarget.textContent = 'Abandon & new colony'; }, 3500);
    return;
  }
  abandonArmed = false;
  e.currentTarget.textContent = 'Abandon & new colony';
  store.del(SAVE_KEY);
  abandonToSetup();
});
$('#btnEndNew').addEventListener('click', () => abandonToSetup());
// setup bindings
$('#btnStartGame').addEventListener('click', () => {
  const cfg = setupCfg();
  enterGame(createGame(cfg), true);
});
$('#btnContinue').addEventListener('click', () => { if (doLoad()) closeModals(); });
$('#btnRerollSeed').addEventListener('click', () => {
  setup.seed = (Math.random() * 0xffffffff) >>> 0;
  $('#seedText').textContent = setup.seed.toString(36).toUpperCase();
  fitBackdrop();
});
$('#inColonyName').addEventListener('input', () => {
  if (state && !gameStarted) state.cfg.colonyName = $('#inColonyName').value.trim() || 'New Dice Milk';
});
$('#selDifficulty').addEventListener('change', (e) => { setup.difficulty = e.target.value; updateDifficultyUI(); });
for (const id of ['rngThreat', 'rngFreq', 'rngPositive']) {
  document.getElementById(id)?.addEventListener('input', updateDifficultyUI);
}
document.querySelectorAll('.save-mode-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    setup.saveMode = btn.dataset.savemode;
    document.querySelectorAll('.save-mode-btn').forEach(b => b.classList.toggle('on', b === btn));
  });
});

// ------------------------------------------------------------------ canvas input
const pointers = new Map();
let downInfo = null; // {x,y,tx,ty,moved}
let pinchInfo = null;
let painting = false, paintedTiles = new Set();
function tileFromEvent(e) { return screenToTile(e.clientX, e.clientY); }
function pawnAtTile(tx, ty) {
  const cx = tx + 0.5, cy = ty + 0.5;
  let best = null, bestD = 1.05;
  for (const p of [...state.pawns, ...state.visitors, ...state.raiders]) {
    if (p.dead) continue;
    const d = Math.hypot(p.x - cx, p.y - cy);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}
function buildingAtTile(tx, ty) {
  return Object.values(state.buildings).find(b => tx >= b.x && tx < b.x + b.w && ty >= b.y && ty < b.y + b.h) || null;
}
function animalAtTile(tx, ty) {
  return state.animals.find(a => !a.dead && Math.floor(a.x) === tx && Math.floor(a.y) === ty) || null;
}
function landmarkAtTile(tx, ty) {
  const L = state.landmarks;
  if (L.cookieShip && tx >= L.cookieShip.x && tx < L.cookieShip.x + L.cookieShip.w && ty >= L.cookieShip.y && ty < L.cookieShip.y + L.cookieShip.h) return 'cookieShip';
  if (L.monolith && Math.abs(tx - L.monolith.x) <= 1 && Math.abs(ty - L.monolith.y) <= 1) return 'monolith';
  if (L.terminal && Math.abs(tx - L.terminal.x) <= 1 && Math.abs(ty - L.terminal.y) <= 1) return 'terminal';
  if (L.landing && Math.abs(tx - L.landing.x) <= 2 && Math.abs(ty - L.landing.y) <= 2) return 'landing';
  return null;
}
function handleTap(tx, ty) {
  if (ui.tool !== 'select') { placeAt(ui.tool, tx, ty, false); return; }
  const p = pawnAtTile(tx, ty);
  if (p && !p.isCookie) { selectPawn(p); return; }
  if (p && p.isCookie) {
    // inspect Cookie, but drafted move order still wins if a drafted colonist is selected
    const sel = ui.selectedPawnId ? state.pawns.find(q => q.id === ui.selectedPawnId) : null;
    if (sel?.drafted) { giveMoveOrder(state, sel.id, tx, ty); return; }
    selectPawn(p); return;
  }
  const sel = ui.selectedPawnId != null ? state.pawns.find(q => q.id === ui.selectedPawnId && !q.dead) : null;
  if (sel?.drafted) { giveMoveOrder(state, sel.id, tx, ty); return; }
  const b = buildingAtTile(tx, ty);
  if (b) {
    ui.selectedKind = 'building'; ui.selectedId = b.id; ui.selectedPawnId = null;
    ui.selectedTile = { x: tx, y: ty };
    renderInspector(true); sigs.roster = '';
    return;
  }
  if (p) { selectPawn(p); return; }
  const a = animalAtTile(tx, ty);
  if (a) {
    ui.selectedKind = 'animal'; ui.selectedId = a.id; ui.selectedPawnId = null;
    ui.selectedTile = { x: tx, y: ty };
    renderInspector(true); sigs.roster = '';
    return;
  }
  const lm = landmarkAtTile(tx, ty);
  if (lm) {
    ui.selectedKind = 'landmark'; ui.selectedId = lm; ui.selectedPawnId = null;
    ui.selectedTile = { x: tx, y: ty };
    renderInspector(true); sigs.roster = '';
    return;
  }
  clearSelection();
}
canvas.addEventListener('pointerdown', (e) => {
  if (document.activeElement?.blur) document.activeElement.blur();
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) {
    const t = tileFromEvent(e);
    downInfo = { x: e.clientX, y: e.clientY, tx: t.tx, ty: t.ty, moved: false, lastTx: t.tx, lastTy: t.ty };
    painting = false; paintedTiles = new Set();
    ui.hoverTile = { x: t.tx, y: t.ty };
  } else if (pointers.size === 2) {
    const pts = [...pointers.values()];
    pinchInfo = { dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), mx: (pts[0].x + pts[1].x) / 2, my: (pts[0].y + pts[1].y) / 2 };
    downInfo = null; ui.dragRect = null; painting = false;
  }
  e.preventDefault();
});
canvas.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) {
    if (e.pointerType === 'mouse') { const t = tileFromEvent(e); ui.hoverTile = { x: t.tx, y: t.ty }; }
    return;
  }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinchInfo && pointers.size >= 2) {
    const pts = [...pointers.values()];
    const nd = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    const nmx = (pts[0].x + pts[1].x) / 2, nmy = (pts[0].y + pts[1].y) / 2;
    if (pinchInfo.dist > 0 && nd > 0) {
      const rect = canvas.getBoundingClientRect();
      const cw = canvas.clientWidth, ch = canvas.clientHeight;
      const ox = pinchInfo.mx - rect.left, oy = pinchInfo.my - rect.top;
      const wx = view.cx + (ox - cw / 2) / view.zoom, wy = view.cy + (oy - ch / 2) / view.zoom;
      view.zoom = clamp(view.zoom * (nd / pinchInfo.dist), 13, 110);
      const nx = nmx - rect.left, ny = nmy - rect.top;
      view.cx = wx - (nx - cw / 2) / view.zoom;
      view.cy = wy - (ny - ch / 2) / view.zoom;
      clampView();
    }
    pinchInfo = { dist: nd, mx: nmx, my: nmy };
    return;
  }
  if (!downInfo) return;
  const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
  const totalMoved = Math.hypot(e.clientX - downInfo.x, e.clientY - downInfo.y);
  const t = tileFromEvent(e);
  ui.hoverTile = { x: t.tx, y: t.ty };
  if (totalMoved > 12) downInfo.moved = true;
  if (!downInfo.moved) return;
  if (ui.tool === 'select') {
    view.cx -= dx / view.zoom;
    view.cy -= dy / view.zoom;
    clampView();
  } else if (ui.tool === 'stockpile' || ui.tool === 'farm') {
    ui.dragRect = {
      x0: Math.min(downInfo.tx, t.tx), y0: Math.min(downInfo.ty, t.ty),
      x1: Math.max(downInfo.tx, t.tx), y1: Math.max(downInfo.ty, t.ty),
    };
  } else {
    // paint orders / walls along the drag
    if (!painting) { painting = true; placeAt(ui.tool, downInfo.tx, downInfo.ty, true); paintedTiles.add(downInfo.tx + ',' + downInfo.ty); }
    const k = t.tx + ',' + t.ty;
    if (!paintedTiles.has(k)) { paintedTiles.add(k); placeAt(ui.tool, t.tx, t.ty, true); }
    downInfo.lastTx = t.tx; downInfo.lastTy = t.ty;
  }
});
function endPointer(e) {
  const wasPinch = !!pinchInfo;
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchInfo = null;
  if (e.pointerType !== 'mouse') ui.hoverTile = null;
  if (wasPinch) { downInfo = null; ui.dragRect = null; return; }
  if (!downInfo || pointers.size > 0) return;
  const info = downInfo;
  downInfo = null;
  if (!gameStarted || !state) return;
  if (!info.moved) {
    handleTap(info.tx, info.ty);
  } else if (ui.tool === 'stockpile' || ui.tool === 'farm') {
    if (ui.dragRect) setZoneRect(state, ui.tool, ui.dragRect.x0, ui.dragRect.y0, ui.dragRect.x1, ui.dragRect.y1, true);
  } else if (painting) {
    const t = tileFromEvent(e);
    placeAt(ui.tool, t.tx, t.ty, true);
  }
  ui.dragRect = null;
  painting = false;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const rect = canvas.getBoundingClientRect();
  const x = e.clientX - rect.left, y = e.clientY - rect.top;
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  const wx = view.cx + (x - cw / 2) / view.zoom, wy = view.cy + (y - ch / 2) / view.zoom;
  view.zoom = clamp(view.zoom * Math.exp(-e.deltaY * 0.0013), 13, 110);
  view.cx = wx - (x - cw / 2) / view.zoom;
  view.cy = wy - (y - ch / 2) / view.zoom;
  clampView();
}, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// keyboard
const keys = new Set();
window.addEventListener('keydown', (e) => {
  const tag = (e.target?.tagName || '');
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  if (e.code === 'Space') {
    e.preventDefault();
    if (!typing && gameStarted) setSpeed(speed === 0 ? (lastSpeed || 1) : 0);
    return;
  }
  if (typing) return;
  keys.add(e.code);
  if (e.code === 'Digit1') setSpeed(1);
  else if (e.code === 'Digit2') setSpeed(2);
  else if (e.code === 'Digit3') setSpeed(3);
  else if (e.code === 'Escape') {
    if (anyModalOpen() && $('#endScreen').classList.contains('hidden')) closeModals();
    else if (!$('#logPanel').classList.contains('hidden')) $('#logPanel').classList.add('hidden');
    else if (ui.selectedKind) clearSelection();
    else if (ui.tool !== 'select') setTool('select');
  } else if (e.code === 'KeyL') $('#btnLog').click();
  else if (e.code === 'KeyH' && gameStarted) openModal('helpScreen');
  else if (e.code === 'Minus') { view.zoom = clamp(view.zoom / 1.18, 13, 110); clampView(); }
  else if (e.code === 'Equal') { view.zoom = clamp(view.zoom * 1.18, 13, 110); clampView(); }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
function keyboardPan(dt) {
  if (!gameStarted || typingFocused()) return;
  let dx = 0, dy = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) dx += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) dy -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) dy += 1;
  if (!dx && !dy) return;
  const sp = 26 * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 2.4 : 1) * dt;
  const len = Math.hypot(dx, dy) || 1;
  view.cx += dx / len * sp; view.cy += dy / len * sp;
  clampView();
}
function typingFocused() {
  const t = document.activeElement?.tagName || '';
  return t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT';
}

// ------------------------------------------------------------------ events from sim
function drainUiEvents() {
  if (!state || !state.uiEvents.length) return;
  const evs = state.uiEvents.splice(0, state.uiEvents.length);
  for (const ev of evs) {
    if (ev.kind === 'autosave') { doSave(true); continue; }
    toast(ev.message, ev.kind === 'good' || ev.kind === 'bad' ? ev.kind : 'info');
  }
}
function checkEnded() {
  if (!state?.ended || endShown || !gameStarted) return;
  endShown = true;
  const e = state.ended;
  $('#endTitle').textContent = e.title;
  $('#endText').textContent = e.text;
  const st = e.stats || {};
  $('#endStats').innerHTML = [
    ['Days', st.days ?? state.time.day], ['Colonists standing', st.colonists ?? 0],
    ['Hostiles defeated', st.kills ?? 0], ['Meals cooked', Math.floor(st.meals ?? 0)], ['Animals tamed', Math.floor(st.tamed ?? 0)],
  ].map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
  $('#endEyebrow').textContent = e.won ? '★ THEY MADE IT HOME ★' : '★ THE TALE ENDS ★';
  if (!e.won && state.cfg.saveMode === 'commitment') {
    store.del(SAVE_KEY);
    toast('Commitment mode: the save has been erased. The colony is gone forever.', 'bad');
  }
  MODALS.forEach(m => $('#' + m).classList.toggle('hidden', m !== 'endScreen'));
  modalOpen = true;
}

// ------------------------------------------------------------------ main loop
let lastNow = performance.now();
let hudAcc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dtReal = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
  lastNow = now;
  renderer.resize();
  if (state) {
    if (gameStarted && !state.ended && !modalOpen && speed > 0) {
      let h = dtReal * SPEED_HPS[speed];
      let guard = 0;
      while (h > 0.0001 && guard++ < 60) {
        const step = Math.min(h, 0.08);
        updateGame(state, step);
        h -= step;
        if (state.ended) break;
      }
    }
    if (gameStarted) drainUiEvents();
    keyboardPan(dtReal);
    // gentle camera drift behind the setup screen
    if (!gameStarted) {
      const L = state.landmarks.landing;
      view.cx = L.x + 1 + Math.sin(now * 0.00011) * 7;
      view.cy = L.y + 2 + Math.cos(now * 0.00009) * 4;
    }
    renderer.draw(state, view, ui, now / 1000);
  }
  hudAcc += dtReal;
  if (hudAcc > 0.25) {
    hudAcc = 0;
    if (gameStarted && state) {
      hudClock();
      hudResources();
      hudRoster();
      hudAlerts();
      hudLog();
      renderInspector(false);
      if (!$('#researchScreen').classList.contains('hidden')) renderResearch();
      if (!$('#goalsScreen').classList.contains('hidden')) renderGoals();
      if (!$('#tradeScreen').classList.contains('hidden')) renderTrade();
      updateDraftAllLabel();
    }
    checkEnded();
  }
}

// ------------------------------------------------------------------ init
function init() {
  renderSetupCards();
  updateDifficultyUI();
  fitBackdrop();
  window.addEventListener('resize', () => renderer.resize());
  requestAnimationFrame(frame);
}
init();
