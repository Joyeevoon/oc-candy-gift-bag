import { removeBackground, aiMattingSupported } from './matting.js';
// Upload → automatic cut-out (AI model, or flat-background flood fill) → manual touch-up.
// Tools: AI / 纯色 auto, magic wand, erase / restore brush, edge shrink, feather, undo, white sticker rim.
const $ = (s, r = document) => r.querySelector(s);

/* ---------- pure helpers ---------- */
function median3(rgba, w, h) {
  const out = new Uint8ClampedArray(w * h * 3), win = new Int16Array(9);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
    let k = 0;
    for (let j = -1; j <= 1; j++) { const yy = Math.min(h - 1, Math.max(0, y + j)); for (let i = -1; i <= 1; i++) { const xx = Math.min(w - 1, Math.max(0, x + i)); win[k++] = rgba[(yy * w + xx) * 4 + c]; } }
    for (let a = 1; a < 9; a++) { const v = win[a]; let b = a - 1; while (b >= 0 && win[b] > v) { win[b + 1] = win[b]; b--; } win[b + 1] = v; }
    out[(y * w + x) * 3 + c] = win[4];
  }
  return out;
}
function flood(sm, w, h, seeds, tol, into) {
  const q = new Int32Array(w * h); let qh = 0, qt = 0;
  for (const s of seeds) if (!into[s]) { into[s] = 1; q[qt++] = s; }
  while (qh < qt) {
    const p = q[qh++], x = p % w;
    const r = sm[p * 3], g = sm[p * 3 + 1], b = sm[p * 3 + 2];
    const tryq = (n) => { if (into[n]) return; if (Math.abs(sm[n * 3] - r) <= tol && Math.abs(sm[n * 3 + 1] - g) <= tol && Math.abs(sm[n * 3 + 2] - b) <= tol) { into[n] = 1; q[qt++] = n; } };
    if (x > 0) tryq(p - 1); if (x < w - 1) tryq(p + 1); if (p >= w) tryq(p - w); if (p < w * (h - 1)) tryq(p + w);
  }
  return into;
}
function largestBlob(fg, w, h) {
  const n = w * h, lab = new Int32Array(n), q = new Int32Array(n);
  let best = 0, bestSize = 0, cur = 0;
  for (let s = 0; s < n; s++) {
    if (!fg[s] || lab[s]) continue;
    cur++; let size = 0, qh = 0, qt = 0; q[qt++] = s; lab[s] = cur;
    while (qh < qt) { const p = q[qh++]; size++; const x = p % w; for (const t of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (t >= 0 && t < n && fg[t] && !lab[t]) { lab[t] = cur; q[qt++] = t; } }
    if (size > bestSize) { bestSize = size; best = cur; }
  }
  // fill holes inside the subject: background = whatever is reachable from the border without crossing it
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = lab[i] === best ? 1 : 0;
  return out;
}
function boxBlur(src, w, h, r) {
  if (r < 1) return src;
  const tmp = new Float32Array(w * h), out = new Uint8ClampedArray(w * h), k = 2 * r + 1;
  for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += src[y * w + Math.min(w - 1, Math.max(0, x))]; for (let x = 0; x < w; x++) { tmp[y * w + x] = s / k; s += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)]; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x]; for (let y = 0; y < h; y++) { out[y * w + x] = s / k; s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; } }
  return out;
}
function erode(src, w, h, r) {
  if (r < 1) return src;
  const a = new Uint8ClampedArray(w * h), b = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 255; for (let k = -r; k <= r; k++) { const xx = x + k; m = Math.min(m, xx < 0 || xx >= w ? 0 : src[y * w + xx]); } a[y * w + x] = m; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 255; for (let k = -r; k <= r; k++) { const yy = y + k; m = Math.min(m, yy < 0 || yy >= h ? 0 : a[yy * w + x]); } b[y * w + x] = m; }
  return b;
}

/* ---------- dominant colours (used for smart bag matching) ---------- */
export function paletteOf(canvas) {
  const s = 96, c = document.createElement('canvas');
  const k = s / Math.max(canvas.width, canvas.height);
  c.width = Math.max(1, Math.round(canvas.width * k)); c.height = Math.max(1, Math.round(canvas.height * k));
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(canvas, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  const bins = Array.from({ length: 24 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 200) continue;
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, ch = mx - mn;
    if (ch < 0.08 || l > 0.95 || l < 0.12) continue;
    let h = mx === r ? ((g - b) / ch) % 6 : mx === g ? (b - r) / ch + 2 : (r - g) / ch + 4;
    h = (h * 60 + 360) % 360;
    const sat = ch / (1 - Math.abs(2 * l - 1) + 1e-6);
    const w = sat * (1 - Math.abs(2 * l - 1) * 0.6);
    const bin = bins[Math.floor(h / 15) % 24];
    bin.w += w; bin.r += d[i] * w; bin.g += d[i + 1] * w; bin.b += d[i + 2] * w;
  }
  const top = bins.map((b, i) => ({ ...b, i })).filter((b) => b.w > 0).sort((a, b) => b.w - a.w);
  const picks = [];
  for (const b of top) { if (picks.every((p) => Math.min(Math.abs(p.i - b.i), 24 - Math.abs(p.i - b.i)) > 2)) picks.push(b); if (picks.length === 3) break; }
  return picks.map((b) => rgbHex(b.r / b.w, b.g / b.w, b.b / b.w));
}
export function rgbHex(r, g, b) { return '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join(''); }
export function hexHsl(hex) {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, ch = mx - mn;
  let h = 0; if (ch) h = mx === r ? ((g - b) / ch) % 6 : mx === g ? (b - r) / ch + 2 : (r - g) / ch + 4;
  return [(h * 60 + 360) % 360, ch ? ch / (1 - Math.abs(2 * l - 1)) : 0, l];
}
export function hslHex(h, s, l) {
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbHex(f(0) * 255, f(8) * 255, f(4) * 255);
}
// '#rrggbb' + alpha → rgba() (8-digit hex colours are newer than the oldest supported WebView)
export function hexA(hex, a) {
  const n = parseInt(hex.slice(1, 7), 16);
  return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
}
export const pastel = (hex, l = 0.87, smax = 0.85) => { const [h, s] = hexHsl(hex); return hslHex(h, Math.min(smax, Math.max(0.45, s)), l); };

/* ---------- the editor ---------- */
export class Cutout {
  constructor(root) {
    this.root = root;
    this.view = $('#coView', root);
    this.vx = this.view.getContext('2d');
    this.tool = 'erase';
    this.brush = 26; this.tol = 26; this.shrink = 1; this.feather = 1; this.rim = true;
    this.undo = [];
    this._bind();
  }

  open(file) {
    return new Promise(async (resolve) => {
      this.resolve = resolve;
      const img = await loadFile(file);
      const s = Math.min(1, 1024 / Math.max(img.width, img.height));
      const w = Math.max(8, Math.round(img.width * s)), h = Math.max(8, Math.round(img.height * s));
      this.w = w; this.h = h;
      this.src = document.createElement('canvas'); this.src.width = w; this.src.height = h;
      const sx = this.src.getContext('2d', { willReadFrequently: true });
      sx.drawImage(img, 0, 0, w, h);
      this.rgba = sx.getImageData(0, 0, w, h).data;
      this.sm = null;
      this.mask = new Uint8ClampedArray(w * h).fill(255);
      this.undo = [];
      this.root.classList.add('on');
      this._fit();
      this._status('正在自动抠图…');
      // if the photo already has transparency, just use it
      let hasAlpha = false; for (let i = 3; i < this.rgba.length; i += 4 * 7) if (this.rgba[i] < 250) { hasAlpha = true; break; }
      if (hasAlpha) { for (let i = 0; i < w * h; i++) this.mask[i] = this.rgba[i * 4 + 3]; this._status('已读取透明底图片，可继续微调'); }
      else this.autoFlat(true);
      this._render();
    });
  }

  _smooth() { return (this.sm ||= median3(this.rgba, this.w, this.h)); }
  _push() { this.undo.push(this.mask.slice()); if (this.undo.length > 20) this.undo.shift(); }

  autoFlat(silent) {
    this._push();
    const { w, h } = this, sm = this._smooth();
    const seeds = [];
    for (let x = 0; x < w; x++) seeds.push(x, (h - 1) * w + x);
    for (let y = 0; y < h; y++) seeds.push(y * w, y * w + w - 1);
    const bg = flood(sm, w, h, seeds, Math.max(3, this.tol * 0.35), new Uint8Array(w * h));
    const fg = new Uint8Array(w * h); for (let i = 0; i < fg.length; i++) fg[i] = bg[i] ? 0 : 1;
    const keep = largestBlob(fg, w, h);
    let cnt = 0; for (let i = 0; i < keep.length; i++) { this.mask[i] = keep[i] ? 255 : 0; cnt += keep[i]; }
    const ratio = cnt / (w * h);
    if (ratio < 0.03 || ratio > 0.97) {
      this.mask.fill(255);
      this._status(aiMattingSupported ? (silent ? '背景比较复杂，试试「AI 智能抠图」，或用魔棒 / 橡皮擦手动处理' : '没找到纯色背景，试试「AI 智能抠图」') : '背景比较复杂，用魔棒点掉背景色块，再用橡皮擦 / 恢复笔修一修');
    } else this._status('已按纯色背景抠好～ 可用魔棒、橡皮擦、恢复笔继续微调');
    this._render();
  }

  async autoAI() {
    this._status('AI 模型加载中（首次约 20–40 秒）…');
    this.root.classList.add('busy');
    try {
      const blob = await new Promise((r) => this.src.toBlob(r, 'image/png'));
      const out = await removeBackground(blob, (f) => this._status(`AI 模型加载中 ${Math.round(f * 100)}%`));
      const im = await loadFile(out);
      const c = document.createElement('canvas'); c.width = this.w; c.height = this.h;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, this.w, this.h);
      const d = x.getImageData(0, 0, this.w, this.h).data;
      this._push();
      for (let i = 0; i < this.w * this.h; i++) this.mask[i] = d[i * 4 + 3];
      this._status('AI 抠图完成～ 可继续微调边缘');
    } catch (e) {
      console.warn(e);
      this._status('AI 模型暂时连不上，已改用纯色背景抠图');
      this.autoFlat(true);
    }
    this.root.classList.remove('busy');
    this._render();
  }

  wand(px, py) {
    this._push();
    const { w, h } = this, sm = this._smooth();
    const reg = flood(sm, w, h, [py * w + px], Math.max(3, this.tol * 0.5), new Uint8Array(w * h));
    for (let i = 0; i < reg.length; i++) if (reg[i]) this.mask[i] = 0;
    this._render();
  }

  paint(px, py, val) {
    const r = this.brush / this.scale, r2 = r * r, { w, h } = this;
    for (let y = Math.max(0, Math.floor(py - r)); y <= Math.min(h - 1, Math.ceil(py + r)); y++)
      for (let x = Math.max(0, Math.floor(px - r)); x <= Math.min(w - 1, Math.ceil(px + r)); x++) {
        const d2 = (x - px) ** 2 + (y - py) ** 2;
        if (d2 > r2) continue;
        const soft = Math.min(1, (1 - Math.sqrt(d2) / r) * 3);
        const i = y * w + x;
        this.mask[i] = val ? Math.max(this.mask[i], 255 * soft) : Math.min(this.mask[i], 255 * (1 - soft));
      }
  }

  _alpha() {
    let m = erode(this.mask, this.w, this.h, this.shrink);
    m = boxBlur(m, this.w, this.h, this.feather);
    return m;
  }

  result() {
    const { w, h } = this, a = this._alpha();
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); const id = x.createImageData(w, h);
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let i = 0; i < w * h; i++) {
      id.data[i * 4] = this.rgba[i * 4]; id.data[i * 4 + 1] = this.rgba[i * 4 + 1]; id.data[i * 4 + 2] = this.rgba[i * 4 + 2]; id.data[i * 4 + 3] = a[i];
      if (a[i] > 24) { const px = i % w, py = (i / w) | 0; if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; }
    }
    if (x1 <= x0 || y1 <= y0) return null;
    x.putImageData(id, 0, 0);
    const pad = this.rim ? 10 : 4;
    const tw = x1 - x0 + 1 + pad * 2, th = y1 - y0 + 1 + pad * 2;
    const o = document.createElement('canvas'); o.width = tw; o.height = th;
    const ox = o.getContext('2d');
    if (this.rim) {
      // white sticker outline: stamp the silhouette in white around itself
      const sil = document.createElement('canvas'); sil.width = tw; sil.height = th;
      const sx = sil.getContext('2d');
      sx.drawImage(c, x0 - pad, y0 - pad, tw, th, 0, 0, tw, th);
      sx.globalCompositeOperation = 'source-in'; sx.fillStyle = '#fff'; sx.fillRect(0, 0, tw, th);
      const R = 5;
      for (let k = 0; k < 16; k++) { const an = (k / 16) * Math.PI * 2; ox.drawImage(sil, Math.cos(an) * R, Math.sin(an) * R); }
    }
    ox.drawImage(c, x0 - pad, y0 - pad, tw, th, 0, 0, tw, th);
    return o;
  }

  /* ---------- view ---------- */
  _fit() {
    const box = this.view.parentElement.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio, 2);
    this.view.width = box.width * dpr; this.view.height = box.height * dpr;
    this.scale = Math.min(this.view.width / this.w, this.view.height / this.h) * 0.94;
    this.ox = (this.view.width - this.w * this.scale) / 2; this.oy = (this.view.height - this.h * this.scale) / 2;
    this.dpr = dpr;
  }
  _render() {
    if (!this.src) return;
    const { vx, w, h } = this, a = this._alpha();
    const c = this._tmp ||= document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d'); const id = x.createImageData(w, h);
    const ghost = this.root.classList.contains('ghost');
    for (let i = 0; i < w * h; i++) {
      const al = a[i];
      id.data[i * 4] = this.rgba[i * 4]; id.data[i * 4 + 1] = this.rgba[i * 4 + 1]; id.data[i * 4 + 2] = this.rgba[i * 4 + 2];
      id.data[i * 4 + 3] = ghost ? Math.max(al, 70) : al;
      if (ghost && al < 128) { id.data[i * 4] = id.data[i * 4] * 0.5 + 120; id.data[i * 4 + 1] *= 0.5; id.data[i * 4 + 2] = id.data[i * 4 + 2] * 0.5 + 60; }
    }
    x.putImageData(id, 0, 0);
    vx.clearRect(0, 0, this.view.width, this.view.height);
    vx.imageSmoothingQuality = 'high';
    vx.drawImage(c, this.ox, this.oy, w * this.scale, h * this.scale);
  }
  _status(t) { $('#coStatus', this.root).textContent = t; }
  _toImg(e) {
    const rc = this.view.getBoundingClientRect();
    const x = ((e.clientX - rc.left) * this.dpr - this.ox) / this.scale, y = ((e.clientY - rc.top) * this.dpr - this.oy) / this.scale;
    return [x, y];
  }

  _bind() {
    const R = this.root;
    let down = false, last = null;
    this.view.addEventListener('pointerdown', (e) => {
      const [x, y] = this._toImg(e);
      if (this.tool === 'wand') { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.wand(x | 0, y | 0); return; }
      this._push(); down = true; last = [x, y]; try { this.view.setPointerCapture(e.pointerId); } catch {}
      this.paint(x, y, this.tool === 'restore'); this._render();
    });
    this.view.addEventListener('pointermove', (e) => {
      const cur = $('#coCursor', R); const rc = this.view.getBoundingClientRect();
      cur.style.transform = `translate(${e.clientX - rc.left}px, ${e.clientY - rc.top}px) translate(-50%, -50%)`;
      cur.style.width = cur.style.height = (this.tool === 'wand' ? 18 : this.brush * 2 / this.dpr) + 'px';
      if (!down) return;
      const [x, y] = this._toImg(e);
      const steps = Math.ceil(Math.hypot(x - last[0], y - last[1]) / Math.max(1, this.brush / this.scale / 3));
      for (let k = 1; k <= steps; k++) this.paint(last[0] + (x - last[0]) * k / steps, last[1] + (y - last[1]) * k / steps, this.tool === 'restore');
      last = [x, y];
      cancelAnimationFrame(this._raf); this._raf = requestAnimationFrame(() => this._render());
    });
    const end = () => { down = false; };
    this.view.addEventListener('pointerup', end); this.view.addEventListener('pointercancel', end);

    R.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => {
      this.tool = b.dataset.tool; R.querySelectorAll('[data-tool]').forEach((o) => o.classList.toggle('on', o === b));
    }));
    $('#coAI', R).onclick = () => this.autoAI();
    $('#coFlat', R).onclick = () => this.autoFlat(false);
    // no AI model offline: the colour-based automatic cut-out takes its place
    if (!aiMattingSupported) { $('#coAI', R).hidden = true; $('#coFlat', R).textContent = '✦ 自动抠图'; }
    $('#coUndo', R).onclick = () => { if (this.undo.length) { this.mask = this.undo.pop(); this._render(); } };
    $('#coReset', R).onclick = () => { this._push(); this.mask.fill(255); this._render(); this._status('已恢复原图'); };
    $('#coGhost', R).onclick = (e) => { R.classList.toggle('ghost'); e.currentTarget.classList.toggle('on'); this._render(); };
    const slider = (id, key, after) => { const el = $(id, R); el.oninput = () => { this[key] = +el.value; after && after(); }; };
    slider('#coBrush', 'brush');
    slider('#coTol', 'tol');
    slider('#coShrink', 'shrink', () => this._render());
    slider('#coFeather', 'feather', () => this._render());
    $('#coRim', R).onchange = (e) => { this.rim = e.target.checked; };
    $('#coCancel', R).onclick = () => this._close(null);
    $('#coOk', R).onclick = () => {
      const out = this.result();
      if (!out) { this._status('画面里好像没有保留下任何内容～'); return; }
      this._close(out);
    };
    addEventListener('resize', () => { if (R.classList.contains('on')) { this._fit(); this._render(); } });
  }
  _close(v) { this.root.classList.remove('on'); this.resolve && this.resolve(v); this.resolve = null; }
}

export function loadFile(file) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => res(im);
    im.onerror = rej;
    im.src = u;
  });
}
