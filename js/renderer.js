// LAUA — WebGL sprite-batch renderer (WebGL2 preferred, WebGL1 fallback,
// Canvas2D last-resort fallback). One atlas texture, dynamic vertex batches,
// a fullscreen animated-water shader pass, and per-sprite tint/flash control.
// Built to hold 120 fps at native 2960×1848 on Tab S10/S12 Ultra class GPUs.

const MAX_SPRITES = 8192;
const STRIDE = 9; // pos2 uv2 color4 flash1

const VS_BATCH = `
attribute vec2 a_pos; attribute vec2 a_uv; attribute vec4 a_color; attribute float a_flash;
uniform vec2 u_center; uniform vec2 u_halfView; uniform vec3 u_light;
varying vec2 v_uv; varying vec4 v_color; varying float v_flash;
void main(){
  v_uv = a_uv; v_color = vec4(a_color.rgb * u_light, a_color.a); v_flash = a_flash;
  vec2 ndc = (a_pos - u_center) / u_halfView;
  ndc.y = -ndc.y;
  gl_Position = vec4(ndc, 0.0, 1.0);
}`;
const FS_BATCH = `
precision mediump float;
uniform sampler2D u_tex;
varying vec2 v_uv; varying vec4 v_color; varying float v_flash;
void main(){
  vec4 tex = texture2D(u_tex, v_uv);
  vec3 col = tex.rgb * v_color.rgb;
  col = mix(col, vec3(1.0), v_flash * tex.a);
  gl_FragColor = vec4(col, tex.a * v_color.a);
}`;
const VS_BG = `
attribute vec2 a_pos; varying vec2 v_pos;
void main(){ v_pos = a_pos; gl_Position = vec4(a_pos, 0.0, 1.0); }`;
const FS_BG = `
precision mediump float;
uniform float u_time; uniform vec2 u_res; uniform vec3 u_deep; uniform vec3 u_shallow; uniform vec3 u_glint;
varying vec2 v_pos;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec2 uv = v_pos * 0.5 + 0.5;
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = vec2(uv.x * aspect, uv.y);
  float d = distance(p, vec2(aspect * 0.5, 0.5));
  vec3 col = mix(u_shallow, u_deep, smoothstep(0.18, 0.95, d));
  // slow diagonal swell bands
  float swell = sin((p.x + p.y) * 14.0 - u_time * 0.7) * sin((p.x - p.y) * 9.0 + u_time * 0.45);
  col += u_shallow * swell * 0.05;
  // sun-path sparkle near the top-center glint
  vec2 g = p - vec2(aspect * 0.5, 1.05);
  float lane = exp(-g.x * g.x * 14.0) * smoothstep(0.4, 1.0, uv.y);
  vec2 cell = floor(p * vec2(90.0, 46.0));
  float tw = hash(cell + floor(u_time * 2.0));
  float sparkle = step(0.985, tw) * lane;
  col += u_glint * sparkle * 1.6;
  float lap = sin(p.x * 40.0 + u_time * 1.4) * sin(p.y * 34.0 - u_time * 1.1);
  col += vec3(1.0) * smoothstep(0.92, 1.0, lap) * 0.05;
  gl_FragColor = vec4(col, 1.0);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(s)); }
  return s;
}
function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  return p;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderScale = 1;
    this.dprCap = 2;
    this.view = { cx: 0, cy: 0, halfW: 720, halfH: 450 }; // world units
    this.light = [1, 1, 1];
    this.time = 0;
    this.water = { deep: [0.015, 0.35, 0.55], shallow: [0.1, 0.72, 0.8], glint: [1, 0.85, 0.55] };
    this.stats = { sprites: 0, drawCalls: 0 };
    this.ok = false; this.gl = null; this.is2d = false;
    this.backW = 0; this.backH = 0;
  }

  init(atlasCanvas, groundCanvas) {
    const canvas = this.canvas;
    let gl = null;
    try { gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' }); } catch (e) { /* noop */ }
    if (!gl) { try { gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' }); } catch (e) { /* noop */ } }
    this.atlasCanvas = atlasCanvas; this.groundCanvas = groundCanvas;
    if (!gl) { this.is2d = true; this.c2d = canvas.getContext('2d'); this.ok = !!this.c2d; return this.ok; }
    this.gl = gl; this.webgl2 = !!canvas.getContext; // context type detection below via ext
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    this.gpuName = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'WebGL';
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

    this.progBatch = program(gl, VS_BATCH, FS_BATCH);
    this.loc = {
      pos: gl.getAttribLocation(this.progBatch, 'a_pos'), uv: gl.getAttribLocation(this.progBatch, 'a_uv'),
      col: gl.getAttribLocation(this.progBatch, 'a_color'), flash: gl.getAttribLocation(this.progBatch, 'a_flash'),
      center: gl.getUniformLocation(this.progBatch, 'u_center'), half: gl.getUniformLocation(this.progBatch, 'u_halfView'),
      light: gl.getUniformLocation(this.progBatch, 'u_light'), tex: gl.getUniformLocation(this.progBatch, 'u_tex'),
    };
    this.progBg = program(gl, VS_BG, FS_BG);
    this.bgLoc = {
      pos: gl.getAttribLocation(this.progBg, 'a_pos'), time: gl.getUniformLocation(this.progBg, 'u_time'),
      res: gl.getUniformLocation(this.progBg, 'u_res'), deep: gl.getUniformLocation(this.progBg, 'u_deep'),
      shallow: gl.getUniformLocation(this.progBg, 'u_shallow'), glint: gl.getUniformLocation(this.progBg, 'u_glint'),
    };
    // buffers
    this.vbo = gl.createBuffer();
    this.vdata = new Float32Array(MAX_SPRITES * 6 * STRIDE);
    const idx = new Uint32Array(MAX_SPRITES * 6);
    let k = 0;
    for (let i = 0; i < MAX_SPRITES; i++) {
      const v = i * 4;
      idx[k++] = v; idx[k++] = v + 1; idx[k++] = v + 2; idx[k++] = v; idx[k++] = v + 2; idx[k++] = v + 3;
    }
    this.ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    const isGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    this.isGL2 = isGL2;
    if (isGL2) gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    else { // WebGL1 needs Uint16 + <=65536 verts: cap sprites via smaller index path
      const idx16 = new Uint16Array(MAX_SPRITES * 6);
      for (let i = 0; i < idx16.length; i++) idx16[i] = idx[i];
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx16, gl.STATIC_DRAW);
      this.maxSpritesWebGL1 = 16000; // 16000*4=64000 < 65536
    }
    const bgVerts = new Float32Array([-1, -1, 3, -1, -1, 3]);
    this.bgVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bgVbo);
    gl.bufferData(gl.ARRAY_BUFFER, bgVerts, gl.STATIC_DRAW);

    this.texAtlas = this.upload(atlasCanvas, false);
    this.texGround = this.upload(groundCanvas, false);
    this.curTex = null; this.curAdd = false; this.batchCount = 0;
    this.ok = true;
    return true;
  }

  upload(cv, repeat) {
    const gl = this.gl, tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    // mipmaps only where POT (atlas 2048²); ground 1024×640 is NPOT but WebGL2 accepts mips
    if (this.isGL2) gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  }

  setRenderScale(s) { this.renderScale = s; this.backW = 0; /* force resize next frame */ }
  setView(cx, cy, vw, vh) { this.view.cx = cx; this.view.cy = cy; this.view.halfW = vw / 2; this.view.halfH = vh / 2; this.viewW = vw; this.viewH = vh; }
  setLight(r, g, b) { this.light[0] = r; this.light[1] = g; this.light[2] = b; }
  setWater(deep, shallow, glint) { this.water.deep = deep; this.water.shallow = shallow; this.water.glint = glint; }

  resize() {
    const cw = this.canvas.clientWidth, ch = this.canvas.clientHeight;
    if (!cw || !ch) return false;
    const dpr = Math.min(window.devicePixelRatio || 1, this.dprCap);
    let bw = Math.max(2, Math.round(cw * dpr * this.renderScale));
    let bh = Math.max(2, Math.round(ch * dpr * this.renderScale));
    if (bw === this.backW && bh === this.backH) return false;
    this.backW = bw; this.backH = bh;
    this.canvas.width = bw; this.canvas.height = bh;
    return true;
  }
  get aspect() { return this.backW / Math.max(1, this.backH); }

  // screen (CSS px) -> world
  screenToWorld(sx, sy) {
    const cw = this.canvas.clientWidth || 1, ch = this.canvas.clientHeight || 1;
    const nx = sx / cw - 0.5, ny = sy / ch - 0.5;
    return { x: this.view.cx + nx * this.view.halfW * 2, y: this.view.cy + ny * this.view.halfH * 2 };
  }

  beginFrame(time) {
    if (!this.ok) return;
    this.time = time;
    this.stats.sprites = 0; this.stats.drawCalls = 0;
    if (this.is2d) { this.c2d.setTransform(1, 0, 0, 1, 0, 0); return; }
    const gl = this.gl;
    gl.viewport(0, 0, this.backW, this.backH);
    this.batchCount = 0; this.curTex = null; this.curAdd = false;
  }

  drawBackground() {
    if (this.is2d) {
      const c = this.c2d, W = this.backW, H = this.backH;
      const g = c.createLinearGradient(0, 0, 0, H);
      const d = this.water.deep, s = this.water.shallow;
      g.addColorStop(0, `rgb(${s[0] * 255 | 0},${s[1] * 255 | 0},${s[2] * 255 | 0})`);
      g.addColorStop(1, `rgb(${d[0] * 255 | 0},${d[1] * 255 | 0},${d[2] * 255 | 0})`);
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      return;
    }
    const gl = this.gl;
    this.flush();
    gl.disable(gl.BLEND);
    gl.useProgram(this.progBg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bgVbo);
    gl.enableVertexAttribArray(this.bgLoc.pos);
    gl.vertexAttribPointer(this.bgLoc.pos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1f(this.bgLoc.time, this.time);
    gl.uniform2f(this.bgLoc.res, this.backW, this.backH);
    gl.uniform3fv(this.bgLoc.deep, this.water.deep);
    gl.uniform3fv(this.bgLoc.shallow, this.water.shallow);
    gl.uniform3fv(this.bgLoc.glint, this.water.glint);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(this.bgLoc.pos);
    gl.enable(gl.BLEND);
    this.stats.drawCalls++;
  }

  flush() {
    if (this.is2d || !this.gl || this.batchCount === 0) { this.batchCount = 0; return; }
    const gl = this.gl, n = this.batchCount;
    gl.useProgram(this.progBatch);
    gl.uniform2f(this.loc.center, this.view.cx, this.view.cy);
    gl.uniform2f(this.loc.half, this.view.halfW, this.view.halfH);
    gl.uniform3f(this.loc.light, this.light[0], this.light[1], this.light[2]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.curTex || this.texAtlas);
    gl.uniform1i(this.loc.tex, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.vdata.subarray(0, n * 6 * STRIDE), gl.DYNAMIC_DRAW);
    const S = STRIDE * 4;
    gl.enableVertexAttribArray(this.loc.pos); gl.vertexAttribPointer(this.loc.pos, 2, gl.FLOAT, false, S, 0);
    gl.enableVertexAttribArray(this.loc.uv); gl.vertexAttribPointer(this.loc.uv, 2, gl.FLOAT, false, S, 8);
    gl.enableVertexAttribArray(this.loc.col); gl.vertexAttribPointer(this.loc.col, 4, gl.FLOAT, false, S, 16);
    gl.enableVertexAttribArray(this.loc.flash); gl.vertexAttribPointer(this.loc.flash, 1, gl.FLOAT, false, S, 32);
    if (this.curAdd) gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, n * 6); // verts are duplicated per-quad (no index buffer needed)
    gl.disableVertexAttribArray(this.loc.pos); gl.disableVertexAttribArray(this.loc.uv);
    gl.disableVertexAttribArray(this.loc.col); gl.disableVertexAttribArray(this.loc.flash);
    this.stats.drawCalls++; this.stats.sprites += n;
    this.batchCount = 0;
  }

  /**
   * Queue a textured quad.
   * slot: {u0,u1,vTop,vBot} · (x,y) is quad CENTER in world coords · rot radians (screen-space, y-down)
   * tint: [r,g,b,a] multipliers · flash 0..1 (mix to white) · add = additive blending
   */
  quad(tex, slot, x, y, w, h, rot = 0, flipX = false, tint = null, flash = 0, add = false) {
    const tr = tint ? tint[0] : 1, tg = tint ? tint[1] : 1, tb = tint ? tint[2] : 1, ta = tint ? tint[3] : 1;
    if (this.is2d) { this.quad2d(tex === this.texGround ? this.groundCanvas : this.atlasCanvas, slot, x, y, w, h, rot, flipX, tint, add); return; }
    const maxN = MAX_SPRITES;
    if (this.batchCount >= maxN || this.curTex !== tex || this.curAdd !== add) this.flush();
    this.curTex = tex; this.curAdd = add;
    const d = this.vdata;
    let o = this.batchCount * 6 * STRIDE;
    const hw = w / 2, hh = h / 2;
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const u0 = flipX ? slot.u1 : slot.u0, u1 = flipX ? slot.u0 : slot.u1;
    const vT = slot.vTop, vB = slot.vBot;
    // corners: TL, TR, BR, BL (y-down world)
    const corners = [[-hw, -hh, u0, vT], [hw, -hh, u1, vT], [hw, hh, u1, vB], [-hw, hh, u0, vB]];
    const order = [0, 1, 2, 0, 2, 3];
    for (let i = 0; i < 6; i++) {
      const cn = corners[order[i]];
      const lx = cn[0], ly = cn[1];
      d[o++] = x + lx * cos - ly * sin;
      d[o++] = y + lx * sin + ly * cos;
      d[o++] = cn[2]; d[o++] = cn[3];
      d[o++] = tr; d[o++] = tg; d[o++] = tb; d[o++] = ta;
      d[o++] = flash;
    }
    this.batchCount++;
  }

  quad2d(img, slot, x, y, w, h, rot, flipX, tint, add) {
    const c = this.c2d; if (!c) return;
    const sx = slot.u0 * img.width, sw = (slot.u1 - slot.u0) * img.width;
    const sy = (1 - slot.vTop) * img.height, sh = (slot.vTop - slot.vBot) * img.height;
    const scaleX = this.backW / Math.max(1, this.canvas.clientWidth || 1);
    const toPxX = v => (v - this.view.cx) / (this.view.halfW * 2) * this.backW + this.backW / 2;
    const toPxY = v => (v - this.view.cy) / (this.view.halfH * 2) * this.backH + this.backH / 2;
    const pxPerUnit = this.backW / (this.view.halfW * 2);
    c.save();
    c.globalCompositeOperation = add ? 'lighter' : 'source-over';
    c.globalAlpha = tint ? tint[3] : 1;
    c.translate(toPxX(x), toPxY(y)); c.rotate(rot);
    if (flipX) c.scale(-1, 1);
    c.drawImage(img, sx, sy, sw, sh, -w * pxPerUnit / 2, -h * pxPerUnit / 2, w * pxPerUnit, h * pxPerUnit);
    c.restore();
    void scaleX;
  }
}
