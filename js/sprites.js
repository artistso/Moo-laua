// LAUA — all artwork is generated procedurally into a texture atlas at boot.
// Flat-vector style drawn with Canvas2D paths, then uploaded as ONE texture
// and batched by the WebGL renderer (single draw call for the whole world).
import { mulberry32 } from './utils.js';

function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function ell(c, x, y, rx, ry) { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); }
function circ(c, x, y, r) { ell(c, x, y, r, r); }
function flower(c, x, y, s, petal, center) {
  c.fillStyle = petal;
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; circ(c, x + Math.cos(a) * s * 0.62, y + Math.sin(a) * s * 0.62, s * 0.52); c.fill(); }
  c.fillStyle = center; circ(c, x, y, s * 0.42); c.fill();
}

// Each painter draws inside a box of (w,h) with origin at top-left.
const PAINTERS = {
  glow(c, w, h) {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  },
  softdot(c, w, h) {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.6, 'rgba(255,255,255,0.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  },
  shadow(c, w, h) {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(20,10,0,0.55)'); g.addColorStop(0.7, 'rgba(20,10,0,0.28)'); g.addColorStop(1, 'rgba(20,10,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  },
  ring(c, w, h) {
    c.strokeStyle = 'rgba(255,255,255,0.95)'; c.lineWidth = w * 0.045;
    c.beginPath(); c.arc(w / 2, h / 2, w * 0.44, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = w * 0.11;
    c.beginPath(); c.arc(w / 2, h / 2, w * 0.44, 0, Math.PI * 2); c.stroke();
  },
  // ---- Moo, the luau cow. Upright billboard, facing viewer, flips horizontally. ----
  cow(c, w, h) {
    const cx = w / 2;
    // tail
    c.strokeStyle = '#b07a4e'; c.lineWidth = w * 0.035; c.lineCap = 'round';
    c.beginPath(); c.moveTo(cx - w * 0.30, h * 0.52); c.quadraticCurveTo(cx - w * 0.42, h * 0.66, cx - w * 0.36, h * 0.80); c.stroke();
    circ(c, cx - w * 0.36, h * 0.82, w * 0.045); c.fillStyle = '#8a5a34'; c.fill();
    // legs + hooves
    c.fillStyle = '#f3ead9';
    rr(c, cx - w * 0.24, h * 0.74, w * 0.13, h * 0.16, w * 0.05); c.fill();
    rr(c, cx + w * 0.11, h * 0.74, w * 0.13, h * 0.16, w * 0.05); c.fill();
    c.fillStyle = '#6e4a2f';
    rr(c, cx - w * 0.25, h * 0.87, w * 0.15, h * 0.055, w * 0.02); c.fill();
    rr(c, cx + w * 0.10, h * 0.87, w * 0.15, h * 0.055, w * 0.02); c.fill();
    // arms
    c.strokeStyle = '#f3ead9'; c.lineWidth = w * 0.09;
    c.beginPath(); c.moveTo(cx - w * 0.28, h * 0.50); c.lineTo(cx - w * 0.38, h * 0.68); c.stroke();
    c.beginPath(); c.moveTo(cx + w * 0.28, h * 0.50); c.lineTo(cx + w * 0.38, h * 0.68); c.stroke();
    // torso in teal aloha shirt with flowers
    c.fillStyle = '#0e9594'; rr(c, cx - w * 0.29, h * 0.44, w * 0.58, h * 0.36, w * 0.10); c.fill();
    c.fillStyle = '#0b7a7d'; rr(c, cx - w * 0.29, h * 0.44, w * 0.58, h * 0.09, w * 0.045); c.fill();
    flower(c, cx - w * 0.16, h * 0.58, w * 0.05, '#ff8fab', '#ffd23f');
    flower(c, cx + w * 0.15, h * 0.66, w * 0.045, '#ffd23f', '#ff6b35');
    flower(c, cx + w * 0.03, h * 0.52, w * 0.04, '#ffffff', '#ff8fab');
    flower(c, cx - w * 0.20, h * 0.72, w * 0.04, '#ff6b35', '#ffffff');
    flower(c, cx + w * 0.20, h * 0.54, w * 0.038, '#ff8fab', '#ffd23f');
    // lei necklace
    const lei = ['#ff5d8f', '#ffb703', '#8ecae6', '#ffffff', '#90be6d'];
    for (let i = 0; i < 9; i++) {
      const a = 0.25 + (i / 8) * (Math.PI - 0.5);
      circ(c, cx + Math.cos(a) * w * 0.20, h * 0.40 + Math.sin(a) * h * 0.14, w * 0.032);
      c.fillStyle = lei[i % lei.length]; c.fill();
    }
    // ears
    c.fillStyle = '#f3ead9';
    ell(c, cx - w * 0.33, h * 0.26, w * 0.11, w * 0.07); c.fill();
    ell(c, cx + w * 0.33, h * 0.26, w * 0.11, w * 0.07); c.fill();
    c.fillStyle = '#f7b2c4';
    ell(c, cx - w * 0.33, h * 0.26, w * 0.06, w * 0.038); c.fill();
    ell(c, cx + w * 0.33, h * 0.26, w * 0.06, w * 0.038); c.fill();
    // horns
    c.strokeStyle = '#e8cf9f'; c.lineWidth = w * 0.045;
    c.beginPath(); c.moveTo(cx - w * 0.20, h * 0.16); c.quadraticCurveTo(cx - w * 0.34, h * 0.06, cx - w * 0.30, h * 0.16); c.stroke();
    c.beginPath(); c.moveTo(cx + w * 0.20, h * 0.16); c.quadraticCurveTo(cx + w * 0.34, h * 0.06, cx + w * 0.30, h * 0.16); c.stroke();
    // head
    c.fillStyle = '#faf3e3'; ell(c, cx, h * 0.26, w * 0.27, h * 0.21); c.fill();
    // spot patch
    c.fillStyle = '#e8d5b5'; ell(c, cx - w * 0.14, h * 0.18, w * 0.10, h * 0.07); c.fill();
    // muzzle
    c.fillStyle = '#f7b2c4'; ell(c, cx, h * 0.37, w * 0.17, h * 0.09); c.fill();
    c.fillStyle = '#a4133c';
    ell(c, cx - w * 0.065, h * 0.37, w * 0.028, h * 0.018); c.fill();
    ell(c, cx + w * 0.065, h * 0.37, w * 0.028, h * 0.018); c.fill();
    // eyes (determined!)
    c.fillStyle = '#2b1d12';
    circ(c, cx - w * 0.11, h * 0.27, w * 0.032); c.fill();
    circ(c, cx + w * 0.11, h * 0.27, w * 0.032); c.fill();
    c.fillStyle = '#ffffff';
    circ(c, cx - w * 0.10, h * 0.26, w * 0.011); c.fill();
    circ(c, cx + w * 0.12, h * 0.26, w * 0.011); c.fill();
    c.strokeStyle = '#2b1d12'; c.lineWidth = w * 0.022;
    c.beginPath(); c.moveTo(cx - w * 0.16, h * 0.21); c.lineTo(cx - w * 0.06, h * 0.23); c.stroke();
    c.beginPath(); c.moveTo(cx + w * 0.16, h * 0.21); c.lineTo(cx + w * 0.06, h * 0.23); c.stroke();
    // flower behind ear
    flower(c, cx + w * 0.27, h * 0.16, w * 0.075, '#ff5d8f', '#ffffff');
  },
  crab(c, w, h) {
    const cx = w / 2, cy = h * 0.52;
    // legs
    c.strokeStyle = '#c2410c'; c.lineWidth = w * 0.035; c.lineCap = 'round';
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const y0 = cy + h * (0.02 + i * 0.09);
      c.beginPath(); c.moveTo(cx + s * w * 0.28, y0); c.lineTo(cx + s * w * 0.44, y0 + h * (0.05 + i * 0.04)); c.lineTo(cx + s * w * 0.47, y0 + h * 0.13); c.stroke();
    }
    // big claw (left, raised)
    c.fillStyle = '#ea580c';
    ell(c, cx - w * 0.38, h * 0.30, w * 0.15, h * 0.17); c.fill();
    c.fillStyle = '#f97316';
    c.beginPath(); c.moveTo(cx - w * 0.38, h * 0.20); c.lineTo(cx - w * 0.50, h * 0.04); c.lineTo(cx - w * 0.26, h * 0.10); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(cx - w * 0.36, h * 0.20); c.lineTo(cx - w * 0.20, h * 0.05); c.lineTo(cx - w * 0.18, h * 0.18); c.closePath(); c.fill();
    // small claw right
    c.fillStyle = '#ea580c'; ell(c, cx + w * 0.38, h * 0.38, w * 0.11, h * 0.12); c.fill();
    c.fillStyle = '#f97316';
    c.beginPath(); c.moveTo(cx + w * 0.38, h * 0.30); c.lineTo(cx + w * 0.30, h * 0.18); c.lineTo(cx + w * 0.46, h * 0.22); c.closePath(); c.fill();
    // body
    const g = c.createLinearGradient(0, cy - h * 0.2, 0, cy + h * 0.25);
    g.addColorStop(0, '#fb923c'); g.addColorStop(1, '#c2410c');
    c.fillStyle = g; ell(c, cx, cy, w * 0.34, h * 0.27); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.25)';
    ell(c, cx - w * 0.10, cy - h * 0.08, w * 0.06, h * 0.045); c.fill();
    ell(c, cx + w * 0.14, cy + h * 0.06, w * 0.05, h * 0.038); c.fill();
    // eye stalks
    c.strokeStyle = '#c2410c'; c.lineWidth = w * 0.03;
    c.beginPath(); c.moveTo(cx - w * 0.08, cy - h * 0.22); c.lineTo(cx - w * 0.10, cy - h * 0.34); c.stroke();
    c.beginPath(); c.moveTo(cx + w * 0.08, cy - h * 0.22); c.lineTo(cx + w * 0.10, cy - h * 0.34); c.stroke();
    c.fillStyle = '#ffffff';
    circ(c, cx - w * 0.10, cy - h * 0.37, w * 0.055); c.fill();
    circ(c, cx + w * 0.10, cy - h * 0.37, w * 0.055); c.fill();
    c.fillStyle = '#1c0a00';
    circ(c, cx - w * 0.10, cy - h * 0.37, w * 0.026); c.fill();
    circ(c, cx + w * 0.10, cy - h * 0.37, w * 0.026); c.fill();
    // grumpy mouth
    c.strokeStyle = '#431407'; c.lineWidth = w * 0.025;
    c.beginPath(); c.arc(cx, cy + h * 0.16, w * 0.10, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
  },
  boss(c, w, h) {
    const cx = w / 2, cy = h * 0.56;
    c.strokeStyle = '#7c2d12'; c.lineWidth = w * 0.03; c.lineCap = 'round';
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
      const y0 = cy + h * (0.0 + i * 0.07);
      c.beginPath(); c.moveTo(cx + s * w * 0.30, y0); c.lineTo(cx + s * w * 0.46, y0 + h * 0.05); c.lineTo(cx + s * w * 0.49, y0 + h * 0.11); c.stroke();
    }
    // massive claws
    c.fillStyle = '#9a3412';
    ell(c, cx - w * 0.40, h * 0.34, w * 0.15, h * 0.19); c.fill();
    ell(c, cx + w * 0.40, h * 0.34, w * 0.15, h * 0.19); c.fill();
    c.fillStyle = '#ea580c';
    c.beginPath(); c.moveTo(cx - w * 0.40, h * 0.22); c.lineTo(cx - w * 0.54, h * 0.02); c.lineTo(cx - w * 0.26, h * 0.08); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(cx + w * 0.40, h * 0.22); c.lineTo(cx + w * 0.54, h * 0.02); c.lineTo(cx + w * 0.26, h * 0.08); c.closePath(); c.fill();
    // shell with pattern
    const g = c.createLinearGradient(0, cy - h * 0.26, 0, cy + h * 0.3);
    g.addColorStop(0, '#f97316'); g.addColorStop(0.6, '#c2410c'); g.addColorStop(1, '#7c2d12');
    c.fillStyle = g; ell(c, cx, cy, w * 0.36, h * 0.30); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = w * 0.014;
    for (let i = -2; i <= 2; i++) { c.beginPath(); c.arc(cx + i * w * 0.11, cy - h * 0.02, w * 0.07, 0, Math.PI * 2); c.stroke(); }
    // golden crown
    c.fillStyle = '#fbbf24';
    c.beginPath();
    c.moveTo(cx - w * 0.20, cy - h * 0.24); c.lineTo(cx - w * 0.20, cy - h * 0.38); c.lineTo(cx - w * 0.10, cy - h * 0.28);
    c.lineTo(cx, cy - h * 0.42); c.lineTo(cx + w * 0.10, cy - h * 0.28); c.lineTo(cx + w * 0.20, cy - h * 0.38); c.lineTo(cx + w * 0.20, cy - h * 0.24);
    c.closePath(); c.fill();
    c.fillStyle = '#ef4444'; circ(c, cx, cy - h * 0.30, w * 0.03); c.fill();
    c.fillStyle = '#38bdf8'; circ(c, cx - w * 0.13, cy - h * 0.285, w * 0.022); c.fill();
    circ(c, cx + w * 0.13, cy - h * 0.285, w * 0.022); c.fill();
    // eyes + brows
    c.fillStyle = '#ffffff';
    circ(c, cx - w * 0.12, cy - h * 0.10, w * 0.06); c.fill();
    circ(c, cx + w * 0.12, cy - h * 0.10, w * 0.06); c.fill();
    c.fillStyle = '#1c0a00';
    circ(c, cx - w * 0.12, cy - h * 0.10, w * 0.03); c.fill();
    circ(c, cx + w * 0.12, cy - h * 0.10, w * 0.03); c.fill();
    c.strokeStyle = '#431407'; c.lineWidth = w * 0.022;
    c.beginPath(); c.moveTo(cx - w * 0.19, cy - h * 0.19); c.lineTo(cx - w * 0.05, cy - h * 0.15); c.stroke();
    c.beginPath(); c.moveTo(cx + w * 0.19, cy - h * 0.19); c.lineTo(cx + w * 0.05, cy - h * 0.15); c.stroke();
    c.beginPath(); c.arc(cx, cy + h * 0.20, w * 0.13, Math.PI * 1.2, Math.PI * 1.8); c.stroke();
  },
  spirit(c, w, h) {
    const cx = w / 2;
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(186,240,255,0.98)'); g.addColorStop(0.55, 'rgba(56,189,248,0.92)'); g.addColorStop(1, 'rgba(37,99,235,0.75)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(cx, h * 0.03);
    c.bezierCurveTo(cx + w * 0.42, h * 0.25, cx + w * 0.36, h * 0.62, cx + w * 0.30, h * 0.88);
    c.quadraticCurveTo(cx + w * 0.18, h * 0.74, cx + w * 0.08, h * 0.92);
    c.quadraticCurveTo(cx - w * 0.02, h * 0.76, cx - w * 0.10, h * 0.94);
    c.quadraticCurveTo(cx - w * 0.20, h * 0.74, cx - w * 0.30, h * 0.88);
    c.bezierCurveTo(cx - w * 0.36, h * 0.62, cx - w * 0.42, h * 0.25, cx, h * 0.03);
    c.fill();
    // inner glow core
    const ig = c.createRadialGradient(cx, h * 0.45, 0, cx, h * 0.45, w * 0.28);
    ig.addColorStop(0, 'rgba(255,255,255,0.85)'); ig.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = ig; ell(c, cx, h * 0.45, w * 0.28, h * 0.30); c.fill();
    // hollow eyes + mouth
    c.fillStyle = '#082f49';
    ell(c, cx - w * 0.14, h * 0.38, w * 0.055, h * 0.085); c.fill();
    ell(c, cx + w * 0.14, h * 0.38, w * 0.055, h * 0.085); c.fill();
    ell(c, cx, h * 0.56, w * 0.05, h * 0.06); c.fill();
  },
  roller(c, w, h) { // spiky pineapple roller
    const cx = w / 2, cy = h * 0.58;
    // crown leaves
    c.fillStyle = '#16a34a';
    for (const [dx, dy, rot] of [[-0.16, -0.30, -0.5], [0, -0.38, 0], [0.16, -0.30, 0.5], [-0.26, -0.20, -0.9], [0.26, -0.20, 0.9]]) {
      c.save(); c.translate(cx + dx * w, cy + dy * h); c.rotate(rot);
      c.beginPath(); c.moveTo(-w * 0.06, 0); c.quadraticCurveTo(0, -h * 0.22, w * 0.06, 0); c.closePath(); c.fill(); c.restore();
    }
    const g = c.createLinearGradient(0, cy - h * 0.3, 0, cy + h * 0.34);
    g.addColorStop(0, '#fde047'); g.addColorStop(1, '#eab308');
    c.fillStyle = g; ell(c, cx, cy, w * 0.30, h * 0.33); c.fill();
    c.strokeStyle = 'rgba(146,64,14,0.55)'; c.lineWidth = w * 0.018;
    for (let i = -2; i <= 2; i++) {
      c.beginPath(); c.moveTo(cx + i * w * 0.13 - w * 0.20, cy - h * 0.25); c.lineTo(cx + i * w * 0.13 + w * 0.20, cy + h * 0.25); c.stroke();
      c.beginPath(); c.moveTo(cx + i * w * 0.13 + w * 0.20, cy - h * 0.25); c.lineTo(cx + i * w * 0.13 - w * 0.20, cy + h * 0.25); c.stroke();
    }
    c.fillStyle = '#422006';
    circ(c, cx - w * 0.10, cy - h * 0.04, w * 0.032); c.fill();
    circ(c, cx + w * 0.10, cy - h * 0.04, w * 0.032); c.fill();
    c.strokeStyle = '#422006'; c.lineWidth = w * 0.024;
    c.beginPath(); c.arc(cx, cy + h * 0.16, w * 0.09, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
  },
  palm(c, w, h) {
    const bx = w * 0.42, by = h * 0.99;
    // curved trunk
    const grad = c.createLinearGradient(bx, by, bx + w * 0.14, h * 0.18);
    grad.addColorStop(0, '#8a5a34'); grad.addColorStop(1, '#b07a4e');
    c.strokeStyle = grad; c.lineCap = 'round'; c.lineWidth = w * 0.085;
    c.beginPath(); c.moveTo(bx, by); c.quadraticCurveTo(bx - w * 0.02, h * 0.55, bx + w * 0.18, h * 0.20); c.stroke();
    c.strokeStyle = 'rgba(60,35,15,0.35)'; c.lineWidth = w * 0.02;
    for (let i = 1; i < 6; i++) {
      const t = i / 6, x = bx + (1 - t) * (1 - t) * -w * 0.02 + 2 * (1 - t) * t * -w * 0.02 * 0 + t * t * w * 0.18 + (bx - bx);
      const y = by + (1 - t) * (1 - t) * 0 + 2 * (1 - t) * t * (h * 0.55 - by) + t * t * (h * 0.20 - by);
      c.beginPath(); c.moveTo(bx + t * t * w * 0.18 - w * 0.045, by + y * 0 + (h * (0.99 - t * 0.79))); c.lineTo(bx + t * t * w * 0.18 + w * 0.045, h * (0.99 - t * 0.79)); c.stroke();
      void x;
    }
    // coconuts
    c.fillStyle = '#6d4c2f';
    circ(c, bx + w * 0.16, h * 0.22, w * 0.045); c.fill();
    circ(c, bx + w * 0.24, h * 0.24, w * 0.04); c.fill();
    circ(c, bx + w * 0.20, h * 0.27, w * 0.038); c.fill();
    // fronds
    const tx = bx + w * 0.18, ty = h * 0.19;
    const frond = (ang, len, bend) => {
      c.save(); c.translate(tx, ty); c.rotate(ang);
      c.fillStyle = '#15803d';
      c.beginPath(); c.moveTo(0, 0);
      c.quadraticCurveTo(len * 0.5, -h * 0.07, len, bend);
      c.quadraticCurveTo(len * 0.5, h * 0.015, 0, 0); c.fill();
      c.restore();
    };
    frond(-2.85, w * 0.52, h * 0.16); frond(-2.25, w * 0.56, h * 0.12); frond(-1.6, w * 0.52, h * 0.10);
    frond(-0.9, w * 0.58, h * 0.12); frond(-0.28, w * 0.54, h * 0.17); frond(0.35, w * 0.44, h * 0.20);
    c.fillStyle = '#166534'; circ(c, tx, ty, w * 0.035); c.fill();
  },
  torch(c, w, h) {
    c.strokeStyle = '#6d4c2f'; c.lineWidth = w * 0.16; c.lineCap = 'round';
    c.beginPath(); c.moveTo(w / 2, h * 0.98); c.lineTo(w / 2, h * 0.30); c.stroke();
    c.fillStyle = '#92400e';
    c.beginPath(); c.moveTo(w * 0.16, h * 0.30); c.lineTo(w * 0.84, h * 0.30); c.lineTo(w * 0.66, h * 0.14); c.lineTo(w * 0.34, h * 0.14); c.closePath(); c.fill();
    c.fillStyle = '#451a03'; ell(c, w / 2, h * 0.15, w * 0.30, h * 0.045); c.fill();
  },
  flame(c, w, h) {
    const cx = w / 2;
    const layer = (s, col, y0) => {
      c.fillStyle = col;
      c.beginPath(); c.moveTo(cx, h * (1 - y0 - s));
      c.bezierCurveTo(cx + w * 0.30 * s, h * (1 - y0 - s * 0.45), cx + w * 0.22 * s, h * (1 - y0), cx + w * 0.12 * s, h * (1 - y0));
      c.quadraticCurveTo(cx, h * (1.02 - y0), cx - w * 0.12 * s, h * (1 - y0));
      c.bezierCurveTo(cx - w * 0.22 * s, h * (1 - y0), cx - w * 0.30 * s, h * (1 - y0 - s * 0.45), cx, h * (1 - y0 - s));
      c.fill();
    };
    layer(0.95, '#f97316', 0.06); layer(0.65, '#fbbf24', 0.08); layer(0.35, '#fef9c3', 0.10);
  },
  rock(c, w, h) {
    const cx = w / 2, cy = h * 0.66;
    c.fillStyle = '#9aa3ab';
    c.beginPath();
    c.moveTo(cx - w * 0.42, cy + h * 0.22); c.lineTo(cx - w * 0.34, cy - h * 0.12); c.lineTo(cx - w * 0.10, cy - h * 0.26);
    c.lineTo(cx + w * 0.22, cy - h * 0.18); c.lineTo(cx + w * 0.40, cy + h * 0.06); c.lineTo(cx + w * 0.34, cy + h * 0.22);
    c.closePath(); c.fill();
    c.fillStyle = '#c3ccd3';
    c.beginPath(); c.moveTo(cx - w * 0.34, cy - h * 0.12); c.lineTo(cx - w * 0.10, cy - h * 0.26); c.lineTo(cx + w * 0.08, cy - h * 0.05); c.lineTo(cx - w * 0.16, cy + h * 0.08); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.12)';
    c.beginPath(); c.moveTo(cx + w * 0.08, cy - h * 0.05); c.lineTo(cx + w * 0.22, cy - h * 0.18); c.lineTo(cx + w * 0.40, cy + h * 0.06); c.lineTo(cx + w * 0.20, cy + h * 0.10); c.closePath(); c.fill();
  },
  tuft(c, w, h) {
    c.strokeStyle = '#4d7c0f'; c.lineWidth = w * 0.05; c.lineCap = 'round';
    for (const [x0, dx, curl] of [[0.3, -0.16, -0.3], [0.42, -0.06, -0.5], [0.54, 0.05, -0.55], [0.66, 0.16, -0.35], [0.78, 0.24, -0.2]]) {
      c.beginPath(); c.moveTo(w * x0, h * 0.98);
      c.quadraticCurveTo(w * (x0 + dx * 0.4), h * 0.5, w * (x0 + dx), h * (0.55 + curl * -0.4)); c.stroke();
    }
  },
  flowerpot(c, w, h) {
    flower(c, w * 0.5, h * 0.42, w * 0.17, '#ff5d8f', '#ffd23f');
    flower(c, w * 0.28, h * 0.55, w * 0.11, '#ffffff', '#ff8fab');
    flower(c, w * 0.72, h * 0.55, w * 0.11, '#ffb703', '#ff6b35');
    c.strokeStyle = '#4d7c0f'; c.lineWidth = w * 0.04;
    c.beginPath(); c.moveTo(w * 0.5, h * 0.55); c.lineTo(w * 0.5, h * 0.85); c.stroke();
    c.beginPath(); c.moveTo(w * 0.38, h * 0.62); c.lineTo(w * 0.5, h * 0.85); c.stroke();
    c.beginPath(); c.moveTo(w * 0.62, h * 0.62); c.lineTo(w * 0.5, h * 0.85); c.stroke();
  },
  pickup_coconut(c, w, h) {
    const cx = w / 2, cy = h * 0.56;
    c.fillStyle = '#7c4a21'; circ(c, cx, cy, w * 0.34); c.fill();
    c.fillStyle = '#93592a'; circ(c, cx - w * 0.08, cy - w * 0.08, w * 0.22); c.fill();
    c.fillStyle = '#5b3413';
    circ(c, cx - w * 0.09, cy - w * 0.05, w * 0.045); c.fill();
    circ(c, cx + w * 0.09, cy - w * 0.05, w * 0.045); c.fill();
    circ(c, cx, cy + w * 0.05, w * 0.045); c.fill();
    c.fillStyle = '#16a34a';
    c.save(); c.translate(cx, cy - w * 0.32); c.rotate(-0.4);
    c.beginPath(); c.ellipse(0, 0, w * 0.16, w * 0.07, 0, 0, Math.PI * 2); c.fill(); c.restore();
  },
  pickup_pineapple(c, w, h) {
    const cx = w / 2, cy = h * 0.58;
    c.fillStyle = '#16a34a';
    for (const rot of [-0.55, -0.2, 0.2, 0.55]) {
      c.save(); c.translate(cx, cy - h * 0.26); c.rotate(rot);
      c.beginPath(); c.moveTo(-w * 0.07, 0); c.quadraticCurveTo(0, -h * 0.24, w * 0.07, 0); c.closePath(); c.fill(); c.restore();
    }
    const g = c.createLinearGradient(0, cy - h * 0.3, 0, cy + h * 0.34);
    g.addColorStop(0, '#fde047'); g.addColorStop(1, '#f59e0b');
    c.fillStyle = g; ell(c, cx, cy, w * 0.27, h * 0.32); c.fill();
    c.strokeStyle = 'rgba(146,64,14,0.5)'; c.lineWidth = w * 0.03;
    for (let i = -1; i <= 1; i++) {
      c.beginPath(); c.moveTo(cx + i * w * 0.18 - w * 0.18, cy - h * 0.22); c.lineTo(cx + i * w * 0.18 + w * 0.18, cy + h * 0.22); c.stroke();
      c.beginPath(); c.moveTo(cx + i * w * 0.18 + w * 0.18, cy - h * 0.22); c.lineTo(cx + i * w * 0.18 - w * 0.18, cy + h * 0.22); c.stroke();
    }
  },
  pickup_heart(c, w, h) { // bowl of poi with a heart — the luau feast heal
    const cx = w / 2;
    c.fillStyle = '#f9a8d4';
    c.beginPath();
    c.moveTo(cx, h * 0.16);
    c.bezierCurveTo(cx + w * 0.08, h * 0.02, cx + w * 0.24, h * 0.02, cx + w * 0.24, h * 0.14);
    c.bezierCurveTo(cx + w * 0.24, h * 0.27, cx + w * 0.10, h * 0.34, cx, h * 0.44);
    c.bezierCurveTo(cx - w * 0.10, h * 0.34, cx - w * 0.24, h * 0.27, cx - w * 0.24, h * 0.14);
    c.bezierCurveTo(cx - w * 0.24, h * 0.02, cx - w * 0.08, h * 0.02, cx, h * 0.16);
    c.fill();
    c.fillStyle = '#be185d'; // bowl
    c.beginPath(); c.arc(cx, h * 0.52, w * 0.36, 0, Math.PI); c.closePath(); c.fill();
    c.fillStyle = '#f472b6'; rr(c, cx - w * 0.38, h * 0.48, w * 0.76, h * 0.10, h * 0.05); c.fill();
    c.fillStyle = '#fdf2f8'; ell(c, cx - w * 0.15, h * 0.54, w * 0.10, h * 0.035); c.fill();
  },
  star(c, w, h) {
    c.fillStyle = '#ffd23f';
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? w * 0.20 : w * 0.44, a = -Math.PI / 2 + i * Math.PI / 5;
      const x = w / 2 + Math.cos(a) * r, y = h / 2 + Math.sin(a) * r;
      i ? c.lineTo(x, y) : c.moveTo(x, y);
    }
    c.closePath(); c.fill();
    c.strokeStyle = '#b45309'; c.lineWidth = w * 0.045; c.lineJoin = 'round'; c.stroke();
  },
  orb(c, w, h) { // glowing poi projectile
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, '#fef9c3'); g.addColorStop(0.55, '#facc15'); g.addColorStop(1, 'rgba(234,179,8,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = w * 0.06;
    c.beginPath(); c.arc(w / 2, h / 2, w * 0.24, 0.4, 4.2); c.stroke();
  },
  eorb(c, w, h) {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.3, '#e9d5ff'); g.addColorStop(0.6, '#a855f7'); g.addColorStop(1, 'rgba(147,51,234,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  },
  shell(c, w, h) {
    c.fillStyle = '#fbcfe8';
    c.beginPath(); c.arc(w / 2, h * 0.62, w * 0.36, Math.PI, 0); c.closePath(); c.fill();
    c.strokeStyle = '#db2777'; c.lineWidth = w * 0.045;
    for (const dx of [-0.18, 0, 0.18]) { c.beginPath(); c.moveTo(w / 2 + dx * w, h * 0.62); c.lineTo(w / 2 + dx * w * 1.6, h * 0.30); c.stroke(); }
  },
};

// [name, w, h] — atlas entries (digits added programmatically)
const ENTRIES = [
  ['glow', 128, 128], ['softdot', 64, 64], ['shadow', 128, 128], ['ring', 256, 256],
  ['cow', 192, 192], ['crab', 176, 160], ['boss', 320, 288], ['spirit', 128, 160],
  ['roller', 144, 160], ['palm', 280, 340], ['torch', 72, 144], ['flame', 80, 96],
  ['rock', 144, 112], ['tuft', 112, 80], ['flowerpot', 96, 96], ['shell', 80, 64],
  ['pickup_coconut', 96, 96], ['pickup_pineapple', 96, 96], ['pickup_heart', 96, 96],
  ['star', 80, 80], ['orb', 64, 64], ['eorb', 64, 64],
];
for (let d = 0; d <= 9; d++) ENTRIES.push(['d' + d, 44, 56]);
ENTRIES.push(['dplus', 44, 56]);

export function buildAtlas() {
  const W = 2048, H = 2048;
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const rnd = mulberry32(20261225);
  // shelf packer (entries pre-sorted roughly by height desc via a stable sort copy)
  const sorted = [...ENTRIES].sort((a, b) => b[2] - a[2]);
  const slots = {};
  let x = 4, y = 4, shelfH = 0;
  for (const [name, w, h] of sorted) {
    const pad = 6;
    if (x + w + pad > W) { x = 4; y += shelfH + pad; shelfH = 0; }
    if (name[0] === 'd' && name[1] >= '0' && name[1] <= '9' || name === 'dplus') {
      const label = name === 'dplus' ? '+' : name[1];
      ctx.save(); ctx.translate(x, y);
      ctx.font = `900 ${h * 0.78}px system-ui, 'Segoe UI', Roboto, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 9; ctx.strokeStyle = 'rgba(69,26,3,0.9)'; ctx.lineJoin = 'round';
      ctx.strokeText(label, w / 2, h / 2 + 2);
      const g = ctx.createLinearGradient(0, 4, 0, h);
      g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#fde68a');
      ctx.fillStyle = g; ctx.fillText(label, w / 2, h / 2 + 2);
      ctx.restore();
    } else {
      ctx.save(); ctx.translate(x, y);
      PAINTERS[name](ctx, w, h);
      ctx.restore();
    }
    void rnd;
    slots[name] = { u0: x / W, u1: (x + w) / W, vTop: 1 - y / H, vBot: 1 - (y + h) / H, w, h };
    x += w + pad; shelfH = Math.max(shelfH, h);
  }
  return { canvas, slots, W, H };
}

/** Island sand texture (separate from atlas; drawn as one big quad per frame). */
export function makeGroundCanvas() {
  const W = 1024, H = 640;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  const rnd = mulberry32(777);
  const rx = 42, ry = 30, rw = W - rx * 2, rh = H - ry * 2;
  // soft outer foam halo (in the transparent margin)
  c.save();
  rr(c, rx - 16, ry - 14, rw + 32, rh + 28, 74); c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 7; c.setLineDash([22, 14]); c.stroke();
  rr(c, rx - 7, ry - 6, rw + 14, rh + 12, 64); c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 5; c.setLineDash([]); c.stroke();
  c.restore();
  // wet sand band
  rr(c, rx - 5, ry - 4, rw + 10, rh + 8, 62); c.fillStyle = '#d9a960'; c.fill();
  // dry sand body
  const g = c.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, W * 0.55);
  g.addColorStop(0, '#fbe7ae'); g.addColorStop(0.65, '#f4d48a'); g.addColorStop(1, '#eec27a');
  rr(c, rx, ry, rw, rh, 54); c.fillStyle = g; c.fill();
  // clip for details
  c.save(); rr(c, rx, ry, rw, rh, 54); c.clip();
  // soft patches
  for (let i = 0; i < 42; i++) {
    c.fillStyle = rnd() < 0.5 ? 'rgba(222,184,110,0.20)' : 'rgba(255,240,195,0.22)';
    ell(c, rx + rnd() * rw, ry + rnd() * rh, 30 + rnd() * 90, 16 + rnd() * 44); c.fill();
  }
  // speckles
  for (let i = 0; i < 2600; i++) {
    c.fillStyle = rnd() < 0.6 ? 'rgba(180,130,60,0.25)' : 'rgba(255,250,230,0.35)';
    circ(c, rx + rnd() * rw, ry + rnd() * rh, 0.8 + rnd() * 1.8); c.fill();
  }
  // tiny shells/pebbles
  for (let i = 0; i < 26; i++) {
    c.fillStyle = rnd() < 0.5 ? '#f9c5d5' : '#d6c7a8';
    ell(c, rx + rnd() * rw, ry + rnd() * rh, 3 + rnd() * 4, 2 + rnd() * 3); c.fill();
  }
  // subtle trample rings near center (the luau dance floor!)
  c.strokeStyle = 'rgba(190,140,70,0.25)'; c.lineWidth = 5;
  c.beginPath(); c.arc(W / 2, H / 2, 150, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.20)';
  c.beginPath(); c.arc(W / 2, H / 2, 172, 0, Math.PI * 2); c.stroke();
  c.restore();
  return cv;
}
