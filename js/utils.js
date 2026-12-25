// LAUA — shared math / pooling helpers (zero-allocation friendly hot paths)
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist2 = (ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay; return dx * dx + dy * dy; };
export const len = (x, y) => Math.hypot(x, y);
export const angleTo = (ax, ay, bx, by) => Math.atan2(by - ay, bx - ax);
export function angleLerp(a, b, t) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
  return a + d * clamp(t, 0, 1);
}
export const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = arr => arr[(Math.random() * arr.length) | 0];
export function mulberry32(seed) {
  let s = seed >>> 0;
  return function () {
    s |= 0; s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Smooth exponential approach (frame-rate independent-ish damping)
export const damp = (cur, target, lambda, dt) => lerp(cur, target, 1 - Math.exp(-lambda * dt));

/** Freelist pool: obtain()/release() with swap-remove alive list maintained by owner loops. */
export class Pool {
  constructor(factory, prealloc = 0) {
    this.factory = factory; this.free = []; this.alive = [];
    for (let i = 0; i < prealloc; i++) this.free.push(factory());
  }
  obtain() { const o = this.free.length ? this.free.pop() : this.factory(); this.alive.push(o); return o; }
  releaseAt(i) { const o = this.alive[i]; const last = this.alive.length - 1; if (i !== last) this.alive[i] = this.alive[last]; this.alive.pop(); this.free.push(o); return o; }
  clear() { while (this.alive.length) this.free.push(this.alive.pop()); }
  get count() { return this.alive.length; }
}

export function formatScore(n) { return Math.round(n).toLocaleString('en-US'); }
export function formatTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  const m = (sec / 60) | 0, s = sec % 60;
  return m + ':' + String(s).padStart(2, '0');
}
// CSS var percent helper
export const pct = v => (clamp(v, 0, 1) * 100).toFixed(1) + '%';
