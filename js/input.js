// LAUA — unified input: multi-touch twin sticks (dynamic origin), mouse,
// S Pen (hover aim + pressure), keyboard, and gamepad. All via Pointer Events.
import { clamp } from './utils.js';

export class InputManager {
  constructor(layerEl, opts = {}) {
    this.layer = layerEl;
    this.stickMoveEl = opts.stickMoveEl || null;
    this.stickAimEl = opts.stickAimEl || null;
    this.onDash = opts.onDash || (() => {});
    this.onSpecial = opts.onSpecial || (() => {});
    this.onInteract = opts.onInteract || (() => {});
    this.enabled = true;
    this.pointers = new Map(); // id -> {kind, ox, oy, x, y}
    this.moveStick = { id: null, ox: 0, oy: 0, x: 0, y: 0, dx: 0, dy: 0, mag: 0, active: false };
    this.aimStick = { id: null, ox: 0, oy: 0, x: 0, y: 0, dx: 0, dy: 0, mag: 0, active: false };
    this.mouse = { x: 0, y: 0, down: false, seen: false };
    this.pen = { x: 0, y: 0, down: false, pressure: 0, hovering: false, seen: false };
    this.keys = new Set();
    this.gamepad = { moveX: 0, moveY: 0, aimX: 0, aimY: 0, aimActive: false, dashQueued: false, specialQueued: false };
    this.usingTouch = false;
    this._gpPrev = [];
    this.bind();
  }

  bind() {
    const el = this.layer;
    el.addEventListener('pointerdown', e => this.onDown(e), { passive: false });
    el.addEventListener('pointermove', e => this.onMove(e), { passive: false });
    const up = e => this.onUp(e);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('keydown', e => {
      if (e.repeat) { this.keys.add(e.code); return; }
      this.keys.add(e.code); this.onInteract();
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyK') this.onDash();
      if (e.code === 'KeyE' || e.code === 'KeyL') this.onSpecial();
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.resetSticks(); });
  }

  pos(e) {
    const r = this.layer.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
  }

  onDown(e) {
    this.onInteract();
    const p = this.pos(e);
    try { this.layer.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    if (e.pointerType === 'mouse') {
      this.mouse.x = p.x; this.mouse.y = p.y; this.mouse.down = true; this.mouse.seen = true;
      if (e.button === 2) this.onDash();
      return;
    }
    if (e.pointerType === 'pen') {
      this.pen.x = p.x; this.pen.y = p.y; this.pen.down = true; this.pen.seen = true;
      this.pen.pressure = e.pressure > 0 ? e.pressure : 0.7;
      this.pointers.set(e.pointerId, { kind: 'pen' });
      return;
    }
    // touch
    this.usingTouch = true;
    document.body.classList.add('has-touch');
    const leftZone = p.x < p.w * 0.46;
    if (leftZone && this.moveStick.id === null) {
      this.assignStick(this.moveStick, e.pointerId, p, this.stickMoveEl);
    } else if (this.aimStick.id === null) {
      this.assignStick(this.aimStick, e.pointerId, p, this.stickAimEl);
    } else if (this.moveStick.id === null) {
      this.assignStick(this.moveStick, e.pointerId, p, this.stickAimEl === this.stickMoveEl ? this.stickMoveEl : this.stickMoveEl);
    }
    e.preventDefault();
  }

  assignStick(stick, id, p, el) {
    stick.id = id; stick.ox = p.x; stick.oy = p.y; stick.x = p.x; stick.y = p.y;
    stick.dx = 0; stick.dy = 0; stick.mag = 0; stick.active = true;
    if (el) { el.style.transform = `translate(${p.x - 55}px, ${p.y - 55}px)`; el.classList.add('on'); }
  }

  onMove(e) {
    const p = this.pos(e);
    if (e.pointerType === 'mouse') { this.mouse.x = p.x; this.mouse.y = p.y; this.mouse.seen = true; return; }
    if (e.pointerType === 'pen') {
      this.pen.x = p.x; this.pen.y = p.y; this.pen.seen = true;
      this.pen.hovering = !this.pen.down;
      if (e.pressure > 0) this.pen.pressure = e.pressure;
      return;
    }
    const stick = this.moveStick.id === e.pointerId ? this.moveStick : this.aimStick.id === e.pointerId ? this.aimStick : null;
    if (!stick) return;
    const el = stick === this.moveStick ? this.stickMoveEl : this.stickAimEl;
    stick.x = p.x; stick.y = p.y;
    let dx = p.x - stick.ox, dy = p.y - stick.oy;
    const d = Math.hypot(dx, dy), max = 62;
    if (d > max) { dx = dx / d * max; dy = dy / d * max; }
    stick.dx = dx / max; stick.dy = dy / max;
    stick.mag = clamp(Math.hypot(stick.dx, stick.dy), 0, 1);
    if (el) {
      const nub = el.firstElementChild;
      if (nub) nub.style.transform = `translate(${dx}px, ${dy}px)`;
    }
    e.preventDefault();
  }

  onUp(e) {
    if (e.pointerType === 'mouse') { this.mouse.down = false; return; }
    if (e.pointerType === 'pen') { this.pen.down = false; this.pen.pressure = 0; this.pen.hovering = false; this.pointers.delete(e.pointerId); return; }
    if (this.moveStick.id === e.pointerId) this.releaseStick(this.moveStick, this.stickMoveEl);
    if (this.aimStick.id === e.pointerId) this.releaseStick(this.aimStick, this.stickAimEl);
    this.pointers.delete(e.pointerId);
  }
  releaseStick(stick, el) {
    stick.id = null; stick.active = false; stick.dx = 0; stick.dy = 0; stick.mag = 0;
    if (el) {
      el.classList.remove('on');
      const nub = el.firstElementChild;
      if (nub) nub.style.transform = '';
    }
  }
  resetSticks() {
    this.releaseStick(this.moveStick, this.stickMoveEl);
    this.releaseStick(this.aimStick, this.stickAimEl);
    this.mouse.down = false; this.pen.down = false;
  }

  queueDash() { this.gamepad.dashQueued = true; }
  queueSpecial() { this.gamepad.specialQueued = true; }

  pollGamepad() {
    const gp = { moveX: 0, moveY: 0, aimX: 0, aimY: 0, aimActive: false };
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const dz = v => Math.abs(v) < 0.18 ? 0 : v;
      gp.moveX = dz(p.axes[0] || 0); gp.moveY = dz(p.axes[1] || 0);
      gp.aimX = dz(p.axes[2] || 0); gp.aimY = dz(p.axes[3] || 0);
      gp.aimActive = Math.hypot(gp.aimX, gp.aimY) > 0.25;
      const btn = i => !!(p.buttons[i] && p.buttons[i].pressed);
      const prev = this._gpPrev[p.index] || [];
      const edge = i => btn(i) && !prev[i];
      if (edge(0) || edge(5)) this.onDash();       // A / RB dash
      if (edge(2) || edge(4) || edge(3)) this.onSpecial(); // X / LB / Y special
      this._gpPrev[p.index] = p.buttons.map(b => b.pressed);
      if (gp.moveX || gp.moveY || gp.aimActive) this.onInteract();
      break;
    }
    this.gamepad.moveX = gp.moveX; this.gamepad.moveY = gp.moveY;
    this.gamepad.aimX = gp.aimX; this.gamepad.aimY = gp.aimY; this.gamepad.aimActive = gp.aimActive;
  }

  // Returns movement vector in screen space (y down). out = {x,y}
  getMove(out) {
    out.x = 0; out.y = 0;
    if (this.moveStick.active && this.moveStick.mag > 0.12) {
      out.x = this.moveStick.dx; out.y = this.moveStick.dy;
      const m = Math.hypot(out.x, out.y); if (m > 1) { out.x /= m; out.y /= m; }
      return out;
    }
    let x = 0, y = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y += 1;
    if (x || y) { const m = Math.hypot(x, y); out.x = x / m; out.y = y / m; return out; }
    if (this.gamepad.moveX || this.gamepad.moveY) { out.x = this.gamepad.moveX; out.y = this.gamepad.moveY; }
    return out;
  }
  get firing() { return this.mouse.down || this.pen.down || (this.aimStick.active && this.aimStick.mag > 0.35) || this.gamepad.aimActive || this.keys.has('Space'); }
}
