// DICE MILK — Canvas2D renderer: pre-rendered terrain cache + y-sorted
// vector-drawn flora, buildings, pawns, animals and landmarks.
import { GRID_W, GRID_H, TILE, BUILDINGS } from './data.js';
import { terrainAt } from './sim.js';

const CACHE_TILE = 40;
const TERRAIN_COLORS = {
  [TILE.WATER]: ['#1d6f9e', '#247fae'],
  [TILE.SAND]: ['#e8d29a', '#dcc084'],
  [TILE.GRASS]: ['#7fae56', '#749c4c'],
  [TILE.SOIL]: ['#7a5c3e', '#6e5236'],
  [TILE.PUMPKIN_SOIL]: ['#8a6a44', '#7d5f3c'],
  [TILE.ROCKY]: ['#9a958c', '#8b867e'],
  [TILE.MOUNTAIN]: ['#6f6a66', '#605b57'],
  [TILE.FLOOR]: ['#b08d5f', '#a37f54'],
};
function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  h = (h ^ (h >> 13)) * 1274126177;
  return (((h ^ (h >> 16)) >>> 0) % 10000) / 10000;
}

export class DiceRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.cache = null;
    this.cacheFor = null;
  }
  resize() {
    const cw = this.canvas.clientWidth, ch = this.canvas.clientHeight;
    if (!cw || !ch) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(cw * this.dpr), h = Math.round(ch * this.dpr);
    if (w !== this.canvas.width || h !== this.canvas.height) { this.canvas.width = w; this.canvas.height = h; }
    this.cw = cw; this.ch = ch;
  }
  buildTerrainCache(state) {
    const cv = document.createElement('canvas');
    cv.width = GRID_W * CACHE_TILE; cv.height = GRID_H * CACHE_TILE;
    const c = cv.getContext('2d');
    for (let y = 0; y < GRID_H; y++) for (let x = 0; x < GRID_W; x++) {
      const t = terrainAt(state, x, y);
      const [c1, c2] = TERRAIN_COLORS[t] || TERRAIN_COLORS[TILE.GRASS];
      const px = x * CACHE_TILE, py = y * CACHE_TILE;
      const grad = c.createLinearGradient(px, py, px + CACHE_TILE, py + CACHE_TILE);
      grad.addColorStop(0, c1); grad.addColorStop(1, c2);
      c.fillStyle = grad;
      c.fillRect(px, py, CACHE_TILE, CACHE_TILE);
      const r = hash2(x, y), r2 = hash2(x * 3 + 7, y * 5 + 1);
      if (t === TILE.WATER) {
        c.strokeStyle = 'rgba(255,255,255,0.13)';
        c.beginPath();
        c.moveTo(px + 4 + r * 14, py + 10 + r2 * 20);
        c.lineTo(px + 16 + r * 14, py + 10 + r2 * 20);
        c.stroke();
      } else if (t === TILE.MOUNTAIN) {
        c.fillStyle = 'rgba(255,255,255,0.20)';
        c.beginPath();
        c.moveTo(px + CACHE_TILE / 2, py + 5); c.lineTo(px + CACHE_TILE - 6, py + CACHE_TILE - 5); c.lineTo(px + 6, py + CACHE_TILE - 5);
        c.closePath(); c.fill();
        c.fillStyle = 'rgba(0,0,0,0.16)';
        c.beginPath();
        c.moveTo(px + CACHE_TILE / 2, py + 5); c.lineTo(px + CACHE_TILE - 6, py + CACHE_TILE - 5); c.lineTo(px + CACHE_TILE / 2, py + CACHE_TILE - 5);
        c.closePath(); c.fill();
      } else if (t === TILE.FLOOR) {
        c.strokeStyle = 'rgba(90,60,30,0.35)';
        c.strokeRect(px + 0.5, py + 0.5, CACHE_TILE - 1, CACHE_TILE - 1);
        c.beginPath(); c.moveTo(px, py + CACHE_TILE / 2); c.lineTo(px + CACHE_TILE, py + CACHE_TILE / 2); c.stroke();
      } else if (t === TILE.PUMPKIN_SOIL) {
        c.strokeStyle = 'rgba(60,40,20,0.4)';
        c.beginPath();
        for (let i = 1; i <= 3; i++) { c.moveTo(px, py + i * 10); c.lineTo(px + CACHE_TILE, py + i * 10); }
        c.stroke();
      } else {
        // speckles
        c.fillStyle = t === TILE.GRASS ? 'rgba(255,255,220,0.10)' : 'rgba(0,0,0,0.08)';
        for (let i = 0; i < 3; i++) {
          c.fillRect(px + ((r * 97 + i * 37) % 36), py + ((r2 * 61 + i * 41) % 36), 3, 2);
        }
        if (t === TILE.GRASS && r2 > 0.6) {
          c.fillStyle = 'rgba(230,255,180,0.5)';
          c.fillRect(px + 8 + r * 20, py + 8 + r2 * 20, 2, 4);
        }
      }
    }
    this.cache = cv;
    this.cacheFor = state;
  }

  draw(state, view, ui, realTime) {
    const ctx = this.ctx;
    if (!this.cw) this.resize();
    if (this.cacheFor !== state) this.buildTerrainCache(state);
    const zoom = view.zoom, cw = this.cw, ch = this.ch;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#123a56';
    ctx.fillRect(0, 0, cw, ch);
    const X = (tx) => (tx - view.cx) * zoom + cw / 2;
    const Y = (ty) => (ty - view.cy) * zoom + ch / 2;
    const PT = CACHE_TILE / 40; // cache texel per world tile unit (cache tile=40px per tile)
    void PT;
    // terrain (visible slice)
    const vx0 = Math.max(0, view.cx - cw / 2 / zoom - 1), vy0 = Math.max(0, view.cy - ch / 2 / zoom - 1);
    const vx1 = Math.min(GRID_W, view.cx + cw / 2 / zoom + 1), vy1 = Math.min(GRID_H, view.cy + ch / 2 / zoom + 1);
    ctx.drawImage(this.cache,
      vx0 * CACHE_TILE, vy0 * CACHE_TILE, (vx1 - vx0) * CACHE_TILE, (vy1 - vy0) * CACHE_TILE,
      X(vx0), Y(vy0), (vx1 - vx0) * zoom, (vy1 - vy0) * zoom);

    const inView = (x, y) => x >= vx0 - 2 && x <= vx1 + 2 && y >= vy0 - 2 && y <= vy1 + 2;

    // zones
    ctx.save();
    for (const k of state.zones.stockpile) {
      const [x, y] = k.split(',').map(Number);
      if (!inView(x, y)) continue;
      ctx.fillStyle = 'rgba(255,205,64,0.16)';
      ctx.fillRect(X(x), Y(y), zoom, zoom);
      ctx.strokeStyle = 'rgba(255,205,64,0.5)';
      ctx.strokeRect(X(x) + 1, Y(y) + 1, zoom - 2, zoom - 2);
    }
    for (const k of state.zones.farm) {
      const [x, y] = k.split(',').map(Number);
      if (!inView(x, y)) continue;
      ctx.fillStyle = 'rgba(120,72,30,0.35)';
      ctx.fillRect(X(x) + zoom * 0.08, Y(y) + zoom * 0.08, zoom * 0.84, zoom * 0.84);
    }
    for (const k of state.designated.chop) {
      const [x, y] = k.split(',').map(Number);
      if (!inView(x, y)) continue;
      ctx.strokeStyle = '#ff5a4d'; ctx.lineWidth = Math.max(2, zoom * 0.08);
      ctx.beginPath();
      ctx.moveTo(X(x) + zoom * 0.2, Y(y) + zoom * 0.2); ctx.lineTo(X(x) + zoom * 0.8, Y(y) + zoom * 0.8);
      ctx.moveTo(X(x) + zoom * 0.8, Y(y) + zoom * 0.2); ctx.lineTo(X(x) + zoom * 0.2, Y(y) + zoom * 0.8);
      ctx.stroke();
    }
    ctx.restore();

    // ground items
    const itemColors = { wood: '#a5713c', rawFood: '#e05a4e', meals: '#f2c14e', components: '#9db7c9', steel: '#b9c2cc', cloth: '#e8e3d5', medicine: '#f2f2f2', garments: '#7db3e8' };
    for (const it of state.items) {
      if (!inView(it.x, it.y)) continue;
      const px = X(it.x + 0.5), py = Y(it.y + 0.72);
      const s = Math.max(4, zoom * 0.34);
      ctx.fillStyle = itemColors[it.kind] || '#fff';
      ctx.beginPath(); ctx.roundRect(px - s / 2, py - s / 2, s, s * 0.8, 2); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(px - s / 2, py - s * 0.1, s, 2);
    }

    // y-sorted drawables
    const draws = [];
    const push = (ySort, fn) => draws.push({ ySort, fn });
    for (const f of Object.values(state.flora)) {
      if (!inView(f.x, f.y)) continue;
      push(f.y + (f.kind === 'flower' ? 0.2 : 0.95), () => this.drawFlora(ctx, f, X, Y, zoom, realTime));
    }
    // landmarks
    const ship = state.landmarks.cookieShip;
    if (ship) push(ship.y + ship.h, () => this.drawCookieShip(ctx, state, X, Y, zoom, realTime));
    const mono = state.landmarks.monolith;
    if (mono && inView(mono.x, mono.y)) push(mono.y + 1, () => this.drawMonolith(ctx, state, X, Y, zoom, realTime));
    const term = state.landmarks.terminal;
    if (term && inView(term.x, term.y)) push(term.y + 1, () => this.drawTerminal(ctx, state, X, Y, zoom, realTime));
    for (const b of Object.values(state.buildings)) {
      if (b.x + b.w < vx0 - 2 || b.y + b.h < vy0 - 2 || b.x > vx1 + 2 || b.y > vy1 + 2) continue;
      push(b.y + b.h, () => this.drawBuilding(ctx, b, X, Y, zoom, realTime));
    }
    for (const a of state.animals) {
      if (a.dead || !inView(a.x, a.y)) continue;
      push(a.y + 0.3, () => this.drawAnimal(ctx, a, X, Y, zoom, realTime));
    }
    for (const p of [...state.visitors, ...state.pawns, ...state.raiders]) {
      if (p.dead || !inView(p.x, p.y)) continue;
      push(p.y + 0.4, () => this.drawPawn(ctx, state, p, X, Y, zoom, realTime, ui));
    }
    draws.sort((a, b) => a.ySort - b.ySort);
    for (const d of draws) d.fn();

    // selected pawn path
    const selPawn = ui.selectedPawnId != null ? state.pawns.find(p => p.id === ui.selectedPawnId) : null;
    if (selPawn && selPawn.path?.length) {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (const n of selPawn.path) {
        ctx.beginPath(); ctx.arc(X(n.x + 0.5), Y(n.y + 0.5), Math.max(1.5, zoom * 0.07), 0, 6.3); ctx.fill();
      }
    }
    // hover tile / drag rect
    if (ui.hoverTile && inView(ui.hoverTile.x, ui.hoverTile.y)) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2;
      ctx.strokeRect(X(ui.hoverTile.x) + 1, Y(ui.hoverTile.y) + 1, zoom - 2, zoom - 2);
    }
    if (ui.dragRect) {
      const r = ui.dragRect;
      ctx.fillStyle = 'rgba(120,220,255,0.18)';
      ctx.fillRect(X(r.x0), Y(r.y0), (r.x1 - r.x0 + 1) * zoom, (r.y1 - r.y0 + 1) * zoom);
      ctx.strokeStyle = 'rgba(120,220,255,0.85)';
      ctx.strokeRect(X(r.x0), Y(r.y0), (r.x1 - r.x0 + 1) * zoom, (r.y1 - r.y0 + 1) * zoom);
    }
    if (ui.selectedTile) {
      ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3;
      ctx.strokeRect(X(ui.selectedTile.x) + 1.5, Y(ui.selectedTile.y) + 1.5, zoom - 3, zoom - 3);
    }

    // tracers
    for (const tr of state.projectiles) {
      ctx.strokeStyle = tr.hostile ? 'rgba(255,90,80,0.95)' : 'rgba(255,230,140,0.95)';
      ctx.lineWidth = Math.max(1.5, zoom * 0.06);
      ctx.beginPath();
      ctx.moveTo(X(tr.x1), Y(tr.y1)); ctx.lineTo(X(tr.x2), Y(tr.y2));
      ctx.stroke();
    }
    // fires
    for (const f of state.fires) {
      if (!inView(f.x, f.y)) continue;
      const px = X(f.x + 0.5), py = Y(f.y + 0.85);
      const fl = 1 + Math.sin(realTime * 11 + f.x * 3.1 + f.y) * 0.25;
      ctx.fillStyle = 'rgba(255,110,30,0.9)';
      ctx.beginPath();
      ctx.moveTo(px, py - zoom * 0.85 * fl);
      ctx.quadraticCurveTo(px + zoom * 0.34, py - zoom * 0.3, px + zoom * 0.22, py);
      ctx.quadraticCurveTo(px, py + zoom * 0.1, px - zoom * 0.22, py);
      ctx.quadraticCurveTo(px - zoom * 0.34, py - zoom * 0.3, px, py - zoom * 0.85 * fl);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,210,90,0.95)';
      ctx.beginPath(); ctx.arc(px, py - zoom * 0.22, zoom * 0.13 * fl, 0, 6.3); ctx.fill();
    }

    // night overlay + lights
    const hour = state.time.hour;
    const darkness = hour < 5.5 || hour > 19.5 ? 0.42 : hour > 17.5 ? (hour - 17.5) * 0.2 : hour > 4.5 ? (5.5 - hour) * 0.4 : 0;
    if (darkness > 0.02) {
      ctx.fillStyle = `rgba(8,12,44,${darkness.toFixed(3)})`;
      ctx.fillRect(0, 0, cw, ch);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const glowAt = (x, y, r, alpha) => {
        const px = X(x), py = Y(y);
        if (px < -r || py < -r || px > cw + r || py > ch + r) return;
        const g = ctx.createRadialGradient(px, py, 0, px, py, r);
        g.addColorStop(0, `rgba(255,180,80,${alpha})`);
        g.addColorStop(1, 'rgba(255,150,50,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(px, py, r, 0, 6.3); ctx.fill();
      };
      for (const b of Object.values(state.buildings)) {
        if (!b.built) continue;
        const def = BUILDINGS[b.type];
        if (def?.light) glowAt(b.x + b.w / 2, b.y + b.h / 2, def.light * zoom, 0.34 * darkness + 0.05);
        if (b.type === 'reactor') glowAt(b.x + 1, b.y + 1, 4 * zoom, 0.3);
      }
      ctx.restore();
    }
    // rain
    if (state.story.weather.type === 'rain') {
      ctx.strokeStyle = 'rgba(180,220,255,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < 70; i++) {
        const rx = ((i * 173 + Math.floor(realTime * 620)) % (cw + 40)) - 20;
        const ry = ((i * 269 + Math.floor(realTime * 880)) % (ch + 40)) - 20;
        ctx.moveTo(rx, ry); ctx.lineTo(rx - 5, ry + 13);
      }
      ctx.stroke();
    }
    this.stats = { draws: draws.length };
  }

  // ---------------------------------------------------------- flora
  drawFlora(ctx, f, X, Y, zoom, t) {
    const px = X(f.x + 0.5), py = Y(f.y + 0.92);
    const u = zoom / 28;
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(px, py, zoom * 0.34, zoom * 0.12, 0, 0, 6.3); ctx.fill();
    if (f.kind === 'pine') {
      ctx.fillStyle = '#6d4a2b';
      ctx.fillRect(px - 2.2 * u, py - 6 * u, 4.4 * u, 7 * u);
      const greens = ['#2e6b34', '#35803c', '#2e6b34'];
      for (let i = 0; i < 3; i++) {
        const w = zoom * (0.52 - i * 0.11), top = py - zoom * (0.32 + i * 0.26);
        ctx.fillStyle = greens[i];
        ctx.beginPath();
        ctx.moveTo(px, top); ctx.lineTo(px + w / 2, top + zoom * 0.34); ctx.lineTo(px - w / 2, top + zoom * 0.34);
        ctx.closePath(); ctx.fill();
      }
    } else if (f.kind === 'oak' || f.kind === 'appleTree') {
      ctx.fillStyle = '#6d4a2b';
      ctx.fillRect(px - 2.6 * u, py - 8 * u, 5.2 * u, 9 * u);
      const sway = Math.sin(t * 1.1 + f.x) * 1.2 * u;
      ctx.fillStyle = '#4d8f43';
      for (const [dx, dy, r] of [[-0.2, -0.52, 0.3], [0.18, -0.58, 0.32], [0, -0.78, 0.36], [-0.3, -0.34, 0.22], [0.3, -0.36, 0.22]]) {
        ctx.beginPath(); ctx.arc(px + dx * zoom + sway, py + dy * zoom, r * zoom, 0, 6.3); ctx.fill();
      }
      ctx.fillStyle = '#5da653';
      ctx.beginPath(); ctx.arc(px - zoom * 0.1 + sway, py - zoom * 0.72, zoom * 0.2, 0, 6.3); ctx.fill();
      if (f.kind === 'appleTree' && (f.apples || 0) > 0) {
        ctx.fillStyle = '#d63c2e';
        const n = Math.min(6, f.apples);
        for (let i = 0; i < n; i++) {
          const a = i * 1.05 + f.x;
          ctx.beginPath();
          ctx.arc(px + Math.cos(a) * zoom * 0.26, py - zoom * 0.55 + Math.sin(a) * zoom * 0.22, Math.max(1.8, zoom * 0.07), 0, 6.3);
          ctx.fill();
        }
      }
    } else if (f.kind === 'berryBush') {
      ctx.fillStyle = '#3f7a34';
      ctx.beginPath(); ctx.arc(px, py - zoom * 0.22, zoom * 0.3, 0, 6.3); ctx.fill();
      ctx.fillStyle = '#4c8c40';
      ctx.beginPath(); ctx.arc(px - zoom * 0.16, py - zoom * 0.3, zoom * 0.18, 0, 6.3); ctx.fill();
      if ((f.berries || 0) > 0) {
        ctx.fillStyle = '#5b7fe8';
        for (let i = 0; i < Math.min(5, f.berries + 1); i++) {
          ctx.beginPath();
          ctx.arc(px + Math.sin(i * 2.4 + f.x) * zoom * 0.2, py - zoom * 0.3 + Math.cos(i * 1.7) * zoom * 0.13, Math.max(1.5, zoom * 0.055), 0, 6.3);
          ctx.fill();
        }
      }
    } else if (f.kind === 'pumpkin') {
      const s = (0.4 + Math.min(0.6, (f.growth || 0)) * 0.8) * zoom * 0.42;
      ctx.fillStyle = '#e07b24';
      ctx.beginPath(); ctx.ellipse(px, py - s * 0.35, s, s * 0.72, 0, 0, 6.3); ctx.fill();
      ctx.strokeStyle = 'rgba(140,60,10,0.55)';
      ctx.beginPath(); ctx.ellipse(px, py - s * 0.35, s * 0.45, s * 0.72, 0, 0, 6.3); ctx.stroke();
      ctx.strokeStyle = '#3f7a34'; ctx.lineWidth = Math.max(1.5, zoom * 0.05);
      ctx.beginPath(); ctx.moveTo(px - zoom * 0.3, py - 1); ctx.quadraticCurveTo(px, py - zoom * 0.2, px + zoom * 0.28, py - 1); ctx.stroke();
    } else if (f.kind === 'crop') {
      const g = Math.min(1, f.growth || 0);
      ctx.strokeStyle = '#69a84f'; ctx.lineWidth = Math.max(1.5, zoom * 0.06);
      for (const off of [-0.25, 0, 0.25]) {
        ctx.beginPath();
        ctx.moveTo(px + off * zoom, py);
        ctx.lineTo(px + off * zoom * 1.4, py - zoom * (0.12 + g * 0.4));
        ctx.stroke();
      }
      if (g >= 1) { ctx.fillStyle = '#e8c85a'; ctx.beginPath(); ctx.arc(px, py - zoom * 0.5, zoom * 0.09, 0, 6.3); ctx.fill(); }
    } else if (f.kind === 'rockDeposit') {
      ctx.fillStyle = '#8d8880';
      ctx.beginPath();
      ctx.moveTo(px - zoom * 0.4, py); ctx.lineTo(px - zoom * 0.22, py - zoom * 0.42); ctx.lineTo(px + zoom * 0.12, py - zoom * 0.52); ctx.lineTo(px + zoom * 0.38, py - zoom * 0.1); ctx.lineTo(px + zoom * 0.3, py);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#a8a29a';
      ctx.beginPath();
      ctx.moveTo(px - zoom * 0.22, py - zoom * 0.42); ctx.lineTo(px + zoom * 0.12, py - zoom * 0.52); ctx.lineTo(px + zoom * 0.05, py - zoom * 0.15);
      ctx.closePath(); ctx.fill();
      if ((f.components || 0) > 0) { ctx.fillStyle = '#9db7c9'; ctx.fillRect(px + zoom * 0.1, py - zoom * 0.34, zoom * 0.12, zoom * 0.12); }
    } else if (f.kind === 'flower') {
      const cols = ['#f28bb4', '#ffd23f', '#ffffff', '#b79ced'];
      ctx.fillStyle = cols[Math.abs(Math.floor(hash2(f.x, f.y) * 4)) % 4];
      for (const [dx, dy] of [[0, -0.3], [-0.18, -0.12], [0.18, -0.16]]) {
        ctx.beginPath(); ctx.arc(px + dx * zoom, py + dy * zoom, Math.max(1.6, zoom * 0.07), 0, 6.3); ctx.fill();
      }
      ctx.strokeStyle = '#4d8f43'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, py - zoom * 0.28); ctx.stroke();
    }
  }

  // ---------------------------------------------------------- buildings
  drawBuilding(ctx, b, X, Y, zoom, t) {
    const px = X(b.x), py = Y(b.y), pw = b.w * zoom, ph = b.h * zoom;
    const cx = px + pw / 2, by = py + ph;
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(cx, by - ph * 0.03, pw * 0.52, ph * 0.14, 0, 0, 6.3); ctx.fill();
    if (!b.built) {
      ctx.strokeStyle = 'rgba(255,220,120,0.9)';
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 2, py + 2, pw - 4, ph - 4);
      ctx.strokeStyle = '#8a6a45';
      ctx.lineWidth = Math.max(1.5, zoom * 0.07);
      for (const [sx, sy] of [[px + 3, py + 3], [px + pw - 3, py + 3], [px + 3, py + ph - 3], [px + pw - 3, py + ph - 3]]) {
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - zoom * 0.3); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(px + 3, py - zoom * 0.45, pw - 6, Math.max(3, zoom * 0.12));
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(px + 3, py - zoom * 0.45, (pw - 6) * Math.min(1, b.progress || 0), Math.max(3, zoom * 0.12));
      return;
    }
    const def = BUILDINGS[b.type];
    switch (b.type) {
      case 'wall': {
        ctx.fillStyle = '#9b8b74';
        ctx.fillRect(px + 1, py + ph * 0.18, pw - 2, ph * 0.82);
        ctx.fillStyle = '#b3a284';
        ctx.fillRect(px + 1, py + ph * 0.18, pw - 2, ph * 0.2);
        ctx.strokeStyle = 'rgba(60,45,25,0.5)';
        ctx.strokeRect(px + 1.5, py + ph * 0.18, pw - 3, ph * 0.82 - 1);
        break;
      }
      case 'sandbag': {
        ctx.fillStyle = '#c9b183';
        for (let r = 0; r < 2; r++) for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.ellipse(px + pw * (0.2 + i * 0.3), py + ph * (0.45 + r * 0.3), pw * 0.17, ph * 0.16, 0, 0, 6.3);
          ctx.fill();
        }
        break;
      }
      case 'bed': case 'hospitalBed': case 'sleepSpot': {
        const isBed = b.type !== 'sleepSpot';
        ctx.fillStyle = '#7a5a38';
        ctx.fillRect(px + 1, py + ph * 0.3, pw - 2, ph * 0.62);
        ctx.fillStyle = b.type === 'hospitalBed' ? '#eef2f2' : b.type === 'bed' ? '#b5523c' : '#8a9a5b';
        ctx.fillRect(px + 3, py + ph * 0.34, pw - 6, ph * 0.52);
        if (isBed) {
          ctx.fillStyle = '#f4efe2';
          ctx.fillRect(px + 4, py + ph * 0.36, pw * 0.24, ph * 0.34);
        }
        if (b.type === 'hospitalBed') {
          ctx.fillStyle = '#d63c2e';
          const mx = px + pw * 0.62, my = py + ph * 0.55;
          ctx.fillRect(mx - 2, my - 6, 4, 12); ctx.fillRect(mx - 6, my - 2, 12, 4);
        }
        break;
      }
      case 'table': {
        ctx.fillStyle = '#8a6238';
        ctx.fillRect(px + 1, py + ph * 0.35, pw - 2, ph * 0.4);
        ctx.fillStyle = '#a57947';
        ctx.fillRect(px + 1, py + ph * 0.35, pw - 2, ph * 0.14);
        ctx.fillStyle = '#e8ddc9';
        ctx.beginPath(); ctx.arc(cx, py + ph * 0.55, zoom * 0.12, 0, 6.3); ctx.fill();
        break;
      }
      case 'stool': {
        ctx.fillStyle = '#8a6238';
        ctx.beginPath(); ctx.ellipse(cx, by - ph * 0.3, pw * 0.3, ph * 0.2, 0, 0, 6.3); ctx.fill();
        break;
      }
      case 'torch': case 'lamp': {
        ctx.strokeStyle = '#5d4126'; ctx.lineWidth = Math.max(2, zoom * 0.09);
        ctx.beginPath(); ctx.moveTo(cx, by); ctx.lineTo(cx, py + ph * 0.3); ctx.stroke();
        if (b.type === 'torch') {
          const fl = 1 + Math.sin(t * 12 + b.x * 2) * 0.25;
          ctx.fillStyle = '#ff9a3c';
          ctx.beginPath(); ctx.arc(cx, py + ph * 0.22, zoom * 0.13 * fl, 0, 6.3); ctx.fill();
          ctx.fillStyle = '#ffd23f';
          ctx.beginPath(); ctx.arc(cx, py + ph * 0.22, zoom * 0.06 * fl, 0, 6.3); ctx.fill();
        } else {
          ctx.fillStyle = '#ffe9a3';
          ctx.beginPath(); ctx.arc(cx, py + ph * 0.22, zoom * 0.13, 0, 6.3); ctx.fill();
          ctx.strokeStyle = '#8a8f96'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(cx, py + ph * 0.22, zoom * 0.17, 0, 6.3); ctx.stroke();
        }
        break;
      }
      case 'campfire': {
        ctx.fillStyle = '#8d8880';
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * 6.28;
          ctx.beginPath(); ctx.arc(cx + Math.cos(a) * pw * 0.3, py + ph * 0.62 + Math.sin(a) * ph * 0.16, zoom * 0.09, 0, 6.3); ctx.fill();
        }
        const fl = 1 + Math.sin(t * 9 + b.x) * 0.2;
        ctx.fillStyle = '#ff8c2e';
        ctx.beginPath();
        ctx.moveTo(cx, py + ph * 0.15 * fl);
        ctx.quadraticCurveTo(cx + pw * 0.22, py + ph * 0.55, cx + pw * 0.14, py + ph * 0.8);
        ctx.quadraticCurveTo(cx, py + ph * 0.92, cx - pw * 0.14, py + ph * 0.8);
        ctx.quadraticCurveTo(cx - pw * 0.22, py + ph * 0.55, cx, py + ph * 0.15 * fl);
        ctx.fill();
        break;
      }
      case 'researchBench': {
        ctx.fillStyle = '#6e5636'; ctx.fillRect(px + 1, py + ph * 0.4, pw - 2, ph * 0.55);
        ctx.fillStyle = '#4a6b8a'; ctx.fillRect(px + pw * 0.3, py + ph * 0.14, pw * 0.42, ph * 0.3);
        ctx.fillStyle = '#bfe8ff'; ctx.fillRect(px + pw * 0.34, py + ph * 0.18, pw * 0.34, ph * 0.2);
        ctx.fillStyle = '#e8ddc9'; ctx.fillRect(px + pw * 0.08, py + ph * 0.42, pw * 0.16, ph * 0.14);
        break;
      }
      case 'tailorBench': {
        ctx.fillStyle = '#6e5636'; ctx.fillRect(px + 1, py + ph * 0.42, pw - 2, ph * 0.52);
        ctx.fillStyle = '#c9853c'; ctx.fillRect(px + pw * 0.12, py + ph * 0.3, pw * 0.5, ph * 0.3);
        ctx.fillStyle = '#7db3e8'; ctx.fillRect(px + pw * 0.4, py + ph * 0.36, pw * 0.3, ph * 0.22);
        break;
      }
      case 'turret': {
        ctx.fillStyle = '#5f6a72';
        ctx.beginPath(); ctx.arc(cx, by - ph * 0.28, pw * 0.3, 0, 6.3); ctx.fill();
        const a = b.aimAngle ?? -0.4;
        ctx.strokeStyle = '#33393f'; ctx.lineWidth = Math.max(2.5, zoom * 0.11);
        ctx.beginPath();
        ctx.moveTo(cx, by - ph * 0.42);
        ctx.lineTo(cx + Math.cos(a) * pw * 0.55, by - ph * 0.42 + Math.sin(a) * pw * 0.55);
        ctx.stroke();
        ctx.fillStyle = '#d63c2e';
        ctx.beginPath(); ctx.arc(cx, by - ph * 0.42, zoom * 0.07, 0, 6.3); ctx.fill();
        break;
      }
      case 'trap': {
        ctx.fillStyle = 'rgba(90,60,30,0.6)';
        ctx.fillRect(px + 2, py + ph * 0.6, pw - 4, ph * 0.3);
        ctx.fillStyle = '#c8ccd0';
        for (let i = 0; i < 4; i++) {
          const sx = px + pw * (0.18 + i * 0.21);
          ctx.beginPath();
          ctx.moveTo(sx, py + ph * 0.68); ctx.lineTo(sx + zoom * 0.06, py + ph * 0.3); ctx.lineTo(sx + zoom * 0.12, py + ph * 0.68);
          ctx.closePath(); ctx.fill();
        }
        break;
      }
      case 'throne': {
        ctx.fillStyle = '#7a3c14'; ctx.fillRect(px + pw * 0.2, py + ph * 0.08, pw * 0.6, ph * 0.85);
        ctx.fillStyle = '#c98a2d'; ctx.fillRect(px + pw * 0.28, py + ph * 0.14, pw * 0.44, ph * 0.55);
        ctx.fillStyle = '#ffd23f';
        ctx.beginPath(); ctx.arc(cx, py + ph * 0.16, zoom * 0.1, 0, 6.3); ctx.fill();
        break;
      }
      case 'stabilizer': {
        ctx.fillStyle = '#4a5560';
        ctx.fillRect(px + pw * 0.32, py + ph * 0.2, pw * 0.36, ph * 0.75);
        const pulse = 0.6 + Math.sin(t * 3 + b.x) * 0.4;
        ctx.fillStyle = `rgba(150,220,255,${pulse})`;
        ctx.beginPath(); ctx.arc(cx, py + ph * 0.34, zoom * 0.13, 0, 6.3); ctx.fill();
        ctx.strokeStyle = 'rgba(150,220,255,0.7)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(cx, py + ph * 0.34, zoom * (0.22 + Math.sin(t * 3) * 0.03), 0, 6.3); ctx.stroke();
        break;
      }
      case 'hull': {
        ctx.fillStyle = '#7d8894';
        ctx.beginPath(); ctx.roundRect(px + 2, py + ph * 0.22, pw - 4, ph * 0.66, zoom * 0.2); ctx.fill();
        ctx.fillStyle = '#98a5b1';
        ctx.beginPath(); ctx.roundRect(px + 2, py + ph * 0.22, pw - 4, ph * 0.24, zoom * 0.12); ctx.fill();
        ctx.fillStyle = '#ff8c42'; ctx.fillRect(px + pw * 0.1, py + ph * 0.52, pw * 0.8, ph * 0.1);
        break;
      }
      case 'reactor': {
        ctx.fillStyle = '#5f6a72';
        ctx.beginPath(); ctx.roundRect(px + pw * 0.18, py + ph * 0.14, pw * 0.64, ph * 0.78, zoom * 0.12); ctx.fill();
        const pulse = 0.75 + Math.sin(t * 4) * 0.25;
        ctx.fillStyle = `rgba(255,160,60,${pulse})`;
        ctx.beginPath(); ctx.arc(cx, py + ph * 0.5, zoom * 0.26, 0, 6.3); ctx.fill();
        ctx.fillStyle = '#ffe1a3';
        ctx.beginPath(); ctx.arc(cx, py + ph * 0.5, zoom * 0.12, 0, 6.3); ctx.fill();
        break;
      }
      case 'engine': {
        ctx.fillStyle = '#6b7680';
        ctx.beginPath(); ctx.roundRect(px + pw * 0.12, py + ph * 0.3, pw * 0.76, ph * 0.5, zoom * 0.1); ctx.fill();
        ctx.fillStyle = '#39424a';
        ctx.beginPath();
        ctx.moveTo(px + pw * 0.3, py + ph * 0.8); ctx.lineTo(px + pw * 0.5, py + ph * 0.97); ctx.lineTo(px + pw * 0.7, py + ph * 0.8);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#7dd3fc';
        ctx.beginPath(); ctx.arc(cx, py + ph * 0.52, zoom * 0.13, 0, 6.3); ctx.fill();
        break;
      }
      case 'computer': {
        ctx.fillStyle = '#39424a';
        ctx.beginPath(); ctx.roundRect(px + pw * 0.2, py + ph * 0.16, pw * 0.6, ph * 0.72, zoom * 0.1); ctx.fill();
        ctx.fillStyle = '#3fae6a';
        ctx.fillRect(px + pw * 0.3, py + ph * 0.28, pw * 0.4, ph * 0.3);
        const blink = Math.sin(t * 5 + b.x) > 0;
        ctx.fillStyle = blink ? '#ffd23f' : '#7a6420';
        for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(px + pw * (0.36 + i * 0.14), py + ph * 0.72, zoom * 0.05, 0, 6.3); ctx.fill(); }
        break;
      }
      case 'pods': {
        ctx.fillStyle = '#5f6a72';
        ctx.beginPath(); ctx.roundRect(px + 2, py + ph * 0.24, pw - 4, ph * 0.6, zoom * 0.12); ctx.fill();
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = '#9fd8e8';
          ctx.beginPath(); ctx.roundRect(px + pw * (0.14 + i * 0.27), py + ph * 0.34, pw * 0.19, ph * 0.4, zoom * 0.08); ctx.fill();
        }
        break;
      }
      default: {
        ctx.fillStyle = def?.blocks ? '#8a7a5f' : '#7fae56';
        ctx.fillRect(px + 2, py + ph * 0.3, pw - 4, ph * 0.66);
      }
    }
    void def;
  }

  // ---------------------------------------------------------- landmarks
  drawCookieShip(ctx, state, X, Y, zoom, t) {
    const s = state.landmarks.cookieShip;
    const px = X(s.x), py = Y(s.y), pw = s.w * zoom, ph = s.h * zoom;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.ellipse(px + pw / 2, py + ph * 0.88, pw * 0.52, ph * 0.14, 0, 0, 6.3); ctx.fill();
    // hull
    ctx.fillStyle = '#8b95a1';
    ctx.beginPath();
    ctx.moveTo(px + pw * 0.05, py + ph * 0.62);
    ctx.quadraticCurveTo(px + pw * 0.2, py + ph * 0.18, px + pw * 0.52, py + ph * 0.16);
    ctx.quadraticCurveTo(px + pw * 0.85, py + ph * 0.2, px + pw * 0.96, py + ph * 0.55);
    ctx.quadraticCurveTo(px + pw * 0.7, py + ph * 0.78, px + pw * 0.3, py + ph * 0.8);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a7b2bd';
    ctx.beginPath();
    ctx.moveTo(px + pw * 0.2, py + ph * 0.3);
    ctx.quadraticCurveTo(px + pw * 0.52, py + ph * 0.16, px + pw * 0.8, py + ph * 0.32);
    ctx.quadraticCurveTo(px + pw * 0.5, py + ph * 0.44, px + pw * 0.2, py + ph * 0.3);
    ctx.closePath(); ctx.fill();
    // broken wing + scorch
    ctx.strokeStyle = '#6d7784'; ctx.lineWidth = Math.max(2, zoom * 0.1);
    ctx.beginPath(); ctx.moveTo(px + pw * 0.15, py + ph * 0.55); ctx.lineTo(px - pw * 0.08, py + ph * 0.85); ctx.stroke();
    ctx.fillStyle = 'rgba(40,32,28,0.55)';
    ctx.beginPath(); ctx.ellipse(px + pw * 0.68, py + ph * 0.6, pw * 0.14, ph * 0.12, 0.5, 0, 6.3); ctx.fill();
    // blinking beacon (alive once Cookie is recruited)
    const recruited = state.endings.cookie.recruited;
    const blink = recruited ? (Math.sin(t * 4) > 0 ? 1 : 0.25) : 0.5;
    ctx.fillStyle = recruited ? `rgba(255,90,80,${blink})` : 'rgba(255,90,80,0.5)';
    ctx.beginPath(); ctx.arc(px + pw * 0.5, py + ph * 0.2, Math.max(2, zoom * 0.09), 0, 6.3); ctx.fill();
    if (recruited && state.endings.cookie.integrity < 100) {
      const bw = pw * 0.5;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(px + pw * 0.25, py - zoom * 0.35, bw, Math.max(3, zoom * 0.14));
      ctx.fillStyle = '#7fe0a8';
      ctx.fillRect(px + pw * 0.25, py - zoom * 0.35, bw * (state.endings.cookie.integrity / 100), Math.max(3, zoom * 0.14));
    }
  }

  drawMonolith(ctx, state, X, Y, zoom, t) {
    const m = state.landmarks.monolith;
    const px = X(m.x + 0.5), py = Y(m.y + 0.95);
    const pulse = state.endings.lloyd.active || state.endings.lloyd.awakened;
    const hgt = zoom * (pulse ? 2.1 : 1.7);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(px, py, zoom * 0.4, zoom * 0.13, 0, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#221a2e';
    ctx.beginPath();
    ctx.moveTo(px - zoom * 0.22, py);
    ctx.lineTo(px - zoom * 0.1, py - hgt * 0.7);
    ctx.lineTo(px + zoom * 0.06, py - hgt);
    ctx.lineTo(px + zoom * 0.24, py - hgt * 0.55);
    ctx.lineTo(px + zoom * 0.2, py);
    ctx.closePath(); ctx.fill();
    const glow = pulse ? 0.55 + Math.sin(t * 5) * 0.35 : 0.22 + Math.sin(t * 1.5) * 0.08;
    ctx.strokeStyle = `rgba(190,120,255,${glow})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px - zoom * 0.05, py - hgt * 0.25);
    ctx.lineTo(px + zoom * 0.02, py - hgt * 0.55);
    ctx.lineTo(px + zoom * 0.1, py - hgt * 0.8);
    ctx.stroke();
  }

  drawTerminal(ctx, state, X, Y, zoom, t) {
    const te = state.landmarks.terminal;
    const px = X(te.x + 0.5), py = Y(te.y + 0.9);
    ctx.fillStyle = '#5a3b32';
    ctx.beginPath(); ctx.roundRect(px - zoom * 0.34, py - zoom * 0.85, zoom * 0.68, zoom * 0.85, 3); ctx.fill();
    const active = state.flags.terminalSeen || state.endings.hotfudge.active;
    const flicker = active ? 0.75 + Math.sin(t * 7) * 0.25 : 0.3;
    ctx.fillStyle = `rgba(255,120,70,${flicker})`;
    ctx.fillRect(px - zoom * 0.24, py - zoom * 0.72, zoom * 0.48, zoom * 0.4);
    ctx.fillStyle = 'rgba(60,20,10,0.8)';
    for (let i = 0; i < 3; i++) ctx.fillRect(px - zoom * 0.18, py - zoom * 0.62 + i * zoom * 0.11, zoom * (0.24 + ((i * 37) % 3) * 0.05), 2);
    ctx.fillStyle = '#8a5a44';
    ctx.fillRect(px - zoom * 0.4, py - zoom * 0.08, zoom * 0.8, zoom * 0.1);
  }

  // ---------------------------------------------------------- creatures
  drawPawn(ctx, state, p, X, Y, zoom, t, ui) {
    const px = X(p.x), py = Y(p.y);
    const u = zoom;
    const selected = ui.selectedPawnId === p.id;
    const moving = (p.path && p.path.length) || p.job?.phase === 'goto';
    const bob = moving ? Math.abs(Math.sin(p.animPhase * 3)) * u * 0.06 : Math.sin(t * 2 + p.id) * u * 0.015;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(px, py + u * 0.1, u * 0.32, u * 0.12, 0, 0, 6.3); ctx.fill();
    if (selected) {
      ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(px, py - u * 0.1, u * 0.62, 0, 6.3); ctx.stroke();
    }
    if (p.downed) {
      // lying down
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(p.facing || 0);
      ctx.fillStyle = p.shirt;
      ctx.beginPath(); ctx.roundRect(-u * 0.55, -u * 0.16, u * 1.0, u * 0.32, u * 0.14); ctx.fill();
      ctx.fillStyle = p.skin;
      ctx.beginPath(); ctx.arc(u * 0.52, 0, u * 0.2, 0, 6.3); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#ff5a4d';
      ctx.font = `900 ${Math.max(9, u * 0.34)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('+', px, py - u * 0.55 + Math.sin(t * 4) * 2);
      return;
    }
    if (p.isCookie) {
      // round cookie bot
      ctx.fillStyle = '#d9a05b';
      ctx.beginPath(); ctx.arc(px, py - u * 0.28 - bob, u * 0.34, 0, 6.3); ctx.fill();
      ctx.fillStyle = '#7a4a21';
      for (const [dx, dy] of [[-0.14, -0.2], [0.1, -0.38], [0.16, -0.12], [-0.05, -0.05]]) {
        ctx.beginPath(); ctx.arc(px + dx * u, py - u * 0.28 + dy * u - bob, u * 0.07, 0, 6.3); ctx.fill();
      }
      // face screen
      ctx.fillStyle = '#2b1d12';
      ctx.beginPath(); ctx.roundRect(px - u * 0.16, py - u * 0.42 - bob, u * 0.32, u * 0.2, u * 0.08); ctx.fill();
      ctx.fillStyle = p.dormant ? '#555f66' : '#7fe0a8';
      ctx.beginPath(); ctx.arc(px - u * 0.07, py - u * 0.32 - bob, u * 0.035, 0, 6.3); ctx.fill();
      ctx.beginPath(); ctx.arc(px + u * 0.07, py - u * 0.32 - bob, u * 0.035, 0, 6.3); ctx.fill();
      // antenna + arms
      ctx.strokeStyle = '#8a6238'; ctx.lineWidth = Math.max(1.5, u * 0.05);
      ctx.beginPath(); ctx.moveTo(px, py - u * 0.6 - bob); ctx.lineTo(px + u * 0.08, py - u * 0.78 - bob); ctx.stroke();
      ctx.fillStyle = '#ff5a4d';
      ctx.beginPath(); ctx.arc(px + u * 0.08, py - u * 0.8 - bob, u * 0.06, 0, 6.3); ctx.fill();
      ctx.strokeStyle = '#b57e3e'; ctx.lineWidth = Math.max(2, u * 0.09);
      const swing = moving ? Math.sin(p.animPhase * 3) * u * 0.14 : 0;
      ctx.beginPath(); ctx.moveTo(px - u * 0.3, py - u * 0.3 - bob); ctx.lineTo(px - u * 0.48, py - u * 0.12 + swing - bob); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(px + u * 0.3, py - u * 0.3 - bob); ctx.lineTo(px + u * 0.48, py - u * 0.12 - swing - bob); ctx.stroke();
      if (p.dormant) {
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.font = `900 ${Math.max(9, u * 0.3)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('Z z', px, py - u * 0.95 - bob);
      }
      if (selected) this.pawnLabel(ctx, p, px, py - u * 0.85, zoom, true);
      return;
    }
    const flip = Math.cos(p.facing) < 0 ? -1 : 1;
    const hostile = p.faction === 'raider' || p.faction === 'anomaly';
    // legs
    ctx.fillStyle = '#4a3b30';
    const legSwing = moving ? Math.sin(p.animPhase * 3) * u * 0.12 : 0;
    ctx.fillRect(px - u * 0.16 + legSwing * 0.4, py - u * 0.28, u * 0.13, u * 0.3);
    ctx.fillRect(px + u * 0.04 - legSwing * 0.4, py - u * 0.28, u * 0.13, u * 0.3);
    // body (shirt)
    ctx.fillStyle = hostile ? (p.faction === 'anomaly' ? '#3a2438' : '#7a2e28') : p.shirt;
    ctx.beginPath(); ctx.roundRect(px - u * 0.24, py - u * 0.62 - bob, u * 0.48, u * 0.44, u * 0.14); ctx.fill();
    if (p.faction === 'stellarch') {
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(px - u * 0.24, py - u * 0.62 - bob, u * 0.48, u * 0.07);
    }
    // arms + weapon
    ctx.strokeStyle = hostile ? '#5c2620' : p.skin;
    ctx.lineWidth = Math.max(2, u * 0.09);
    ctx.beginPath(); ctx.moveTo(px - u * 0.22, py - u * 0.45 - bob); ctx.lineTo(px - u * 0.36, py - u * 0.2 + legSwing * 0.5 - bob); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(px + u * 0.22, py - u * 0.45 - bob); ctx.lineTo(px + u * 0.36, py - u * 0.2 - legSwing * 0.5 - bob); ctx.stroke();
    if (p.drafted || hostile) {
      ctx.strokeStyle = '#2e3236'; ctx.lineWidth = Math.max(2, u * 0.09);
      const a = p.facing || 0;
      const hx = px + Math.cos(a) * u * 0.3, hy = py - u * 0.42 - bob + Math.sin(a) * u * 0.3;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + Math.cos(a) * u * 0.42, hy + Math.sin(a) * u * 0.42); ctx.stroke();
    }
    // head + hair
    ctx.fillStyle = p.skin;
    ctx.beginPath(); ctx.arc(px, py - u * 0.78 - bob, u * 0.21, 0, 6.3); ctx.fill();
    ctx.fillStyle = p.hair;
    ctx.beginPath(); ctx.arc(px - flip * u * 0.03, py - u * 0.84 - bob, u * 0.2, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    if (p.faction === 'stellarch') {
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(px - u * 0.16, py - u * 1.06 - bob, u * 0.32, u * 0.1);
    }
    // carry box
    if (p.carry) {
      const cols = { wood: '#a5713c', rawFood: '#e05a4e', cloth: '#e8e3d5' };
      ctx.fillStyle = cols[p.carry.kind] || '#f2c14e';
      ctx.fillRect(px + flip * u * 0.3 - u * 0.09, py - u * 0.42 - bob, u * 0.18, u * 0.16);
    }
    // drafted marker
    if (p.drafted) {
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath();
      ctx.moveTo(px, py - u * 1.18 - bob);
      ctx.lineTo(px + u * 0.12, py - u * 1.02 - bob);
      ctx.lineTo(px - u * 0.12, py - u * 1.02 - bob);
      ctx.closePath(); ctx.fill();
    }
    // mood dot (colonists)
    if (!hostile && !p.isVisitor) {
      const mood = p.mood ?? 60;
      ctx.fillStyle = mood > 55 ? '#6fe07f' : mood > 30 ? '#ffd23f' : '#ff5a4d';
      ctx.beginPath(); ctx.arc(px + u * 0.3, py - u * 1.02 - bob, Math.max(2, u * 0.07), 0, 6.3); ctx.fill();
    }
    if (p.sleeping) {
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.font = `900 ${Math.max(9, u * 0.3)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('Z', px + u * 0.3, py - u * 1.15 - bob + Math.sin(t * 2.4 + p.id) * 2);
    }
    // hp bar
    if ((hostile || p.drafted || p.hp < p.maxHp) && p.hp < p.maxHp) {
      const w = u * 0.7;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(px - w / 2, py - u * 1.22 - bob, w, Math.max(2.5, u * 0.08));
      ctx.fillStyle = hostile ? '#ff5a4d' : '#6fe07f';
      ctx.fillRect(px - w / 2, py - u * 1.22 - bob, w * Math.max(0, p.hp / p.maxHp), Math.max(2.5, u * 0.08));
    }
    if (selected) this.pawnLabel(ctx, p, px, py - u * 1.3, zoom, false);
    void state;
  }

  pawnLabel(ctx, p, px, py, zoom, isCookie) {
    const name = isCookie ? 'Cookie' : p.name.split(' ')[0];
    ctx.font = `800 ${Math.max(11, zoom * 0.42)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    const w = ctx.measureText(name).width + 12;
    ctx.fillStyle = 'rgba(8,24,40,0.82)';
    ctx.beginPath(); ctx.roundRect(px - w / 2, py - zoom * 0.42, w, zoom * 0.5 + 6, 6); ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.fillText(name, px, py - zoom * 0.05);
  }

  drawAnimal(ctx, a, X, Y, zoom, t) {
    const px = X(a.x), py = Y(a.y);
    const s = a.scale || 1;
    const u = zoom * s;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.ellipse(px, py + u * 0.08, u * 0.3, u * 0.1, 0, 0, 6.3); ctx.fill();
    const flip = Math.cos(a.facing || 0) < 0 ? -1 : 1;
    if (a.kind === 'cat') {
      const gold = (a.name === 'Sonshine');
      const col = gold ? '#e8a33d' : '#4a4a55';
      ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.5, u * 0.07);
      ctx.beginPath();
      ctx.moveTo(px - flip * u * 0.28, py - u * 0.18);
      ctx.quadraticCurveTo(px - flip * u * 0.5, py - u * 0.42 + Math.sin(t * 3 + a.phase) * u * 0.06, px - flip * u * 0.44, py - u * 0.62);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.ellipse(px, py - u * 0.2, u * 0.3, u * 0.2, 0, 0, 6.3); ctx.fill();
      ctx.beginPath(); ctx.arc(px + flip * u * 0.3, py - u * 0.32, u * 0.17, 0, 6.3); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(px + flip * u * 0.22, py - u * 0.44); ctx.lineTo(px + flip * u * 0.2, py - u * 0.62); ctx.lineTo(px + flip * u * 0.34, py - u * 0.48);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(px + flip * u * 0.38, py - u * 0.44); ctx.lineTo(px + flip * u * 0.42, py - u * 0.6); ctx.lineTo(px + flip * u * 0.48, py - u * 0.44);
      ctx.closePath(); ctx.fill();
    } else if (a.kind === 'grazer') {
      ctx.fillStyle = '#e6ddcb';
      ctx.beginPath(); ctx.ellipse(px, py - u * 0.28, u * 0.38, u * 0.26, 0, 0, 6.3); ctx.fill();
      ctx.fillStyle = '#d8cdb4';
      ctx.beginPath(); ctx.arc(px + flip * u * 0.36, py - u * 0.42, u * 0.17, 0, 6.3); ctx.fill();
      ctx.strokeStyle = '#b8a888'; ctx.lineWidth = Math.max(1.5, u * 0.05);
      ctx.beginPath(); ctx.arc(px + flip * u * 0.3, py - u * 0.54, u * 0.08, Math.PI, 0); ctx.stroke();
      ctx.beginPath(); ctx.arc(px + flip * u * 0.44, py - u * 0.54, u * 0.08, Math.PI, 0); ctx.stroke();
    } else { // boar
      ctx.fillStyle = '#6e5138';
      ctx.beginPath(); ctx.ellipse(px, py - u * 0.26, u * 0.38, u * 0.24, 0, 0, 6.3); ctx.fill();
      ctx.fillStyle = '#82644a';
      ctx.beginPath(); ctx.ellipse(px + flip * u * 0.34, py - u * 0.3, u * 0.18, u * 0.15, 0, 0, 6.3); ctx.fill();
      ctx.fillStyle = '#f4ead2';
      ctx.beginPath();
      ctx.moveTo(px + flip * u * 0.42, py - u * 0.26);
      ctx.lineTo(px + flip * u * 0.56, py - u * 0.34);
      ctx.lineTo(px + flip * u * 0.44, py - u * 0.18);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#3a2a1a';
      for (let i = -1; i <= 1; i++) ctx.fillRect(px + i * u * 0.16 - 1, py - u * 0.52, Math.max(2, u * 0.08), u * 0.12);
    }
    if (a.tamed) {
      ctx.fillStyle = '#6fe07f';
      ctx.beginPath(); ctx.arc(px, py - u * 0.72, Math.max(1.8, u * 0.06), 0, 6.3); ctx.fill();
    }
    if (a.hp < a.maxHp) {
      const w = u * 0.6;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(px - w / 2, py - u * 0.85, w, 3);
      ctx.fillStyle = '#ff9a3c';
      ctx.fillRect(px - w / 2, py - u * 0.85, w * Math.max(0, a.hp / a.maxHp), 3);
    }
    if (a.name && zoom > 24) {
      ctx.font = `700 ${Math.max(10, zoom * 0.34)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,243,214,0.95)';
      ctx.fillText(a.name, px, py - u * 0.78);
    }
  }
}
