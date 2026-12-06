// FISSILE store screenshot editor: every element of the 8 compositions is a layer you can move,
// scale, rotate, restyle, reorder, hide, duplicate or delete; the phone is a live three.js render.
import { renderPhone } from './phone.js';
import * as D from './defaults.js';

const ART = './assets/art/', CAP = './assets/captures/';
const KEY = 'fissile.shots-editor.v1';
// Each panel has its own canvas size; store screenshots are 1080x1920 exported at 1440x2560.
const dims = (p) => ({ W: p.w || 1080, H: p.h || 1920, EW: p.exportW || 1440, EH: p.exportH || 2560 });

const $ = (s) => document.querySelector(s);
const cv = $('#stage'), ctx = cv.getContext('2d');
const mctx = document.createElement('canvas').getContext('2d');
function measure(text, font, ls = 0) { mctx.font = font; mctx.letterSpacing = `${ls}px`; return mctx.measureText(text).width; }

const POW = await (await fetch(ART + 'powers.json')).json();

// ---------- colour helpers ----------
function hexRgb(h) {
  h = (h || '#000').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgba = (h, a) => { const [r, g, b] = hexRgb(h); return `rgba(${r},${g},${b},${a})`; };
function mix(h1, t, h2) { // like color-mix(in srgb, h1 t, h2)
  const a = hexRgb(h1), b = hexRgb(h2);
  return `rgb(${a.map((v, i) => Math.round(v * t + b[i] * (1 - t))).join(',')})`;
}

// ---------- images ----------
const imgs = new Map();
function getImg(url) {
  let e = imgs.get(url);
  if (!e) {
    e = new Image(); e.src = url; imgs.set(url, e);
    e.onload = () => { requestRender(); refreshLayerThumbs(); };
  }
  return e.complete && e.naturalWidth ? e : null;
}
async function loadImg(url) {
  getImg(url);
  const e = imgs.get(url);
  if (!(e.complete && e.naturalWidth)) await e.decode().catch(() => {});
  return e;
}
const iconUrl = (k, color) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent((POW[k] || '').replace(/currentColor/g, color));
const layerUrls = (L) => L.type === 'image' ? [ART + L.src] : L.type === 'phone' ? [CAP + L.screen + '.png'] : L.type === 'chip' ? [iconUrl(L.icon, L.color)] : [];

// ---------- 3D phone cache ----------
const phoneCache = new Map();
function phoneCanvas(L, q) {
  const key = [L.screen, L.rx, L.ry, L.rz, L.frame, L.statusBar, L.camera, L.sheen, q].join('|');
  let c = phoneCache.get(key);
  if (c) { phoneCache.delete(key); phoneCache.set(key, c); return c; }
  const im = getImg(CAP + L.screen + '.png');
  if (!im) return null;
  c = renderPhone(im, { rx: L.rx, ry: L.ry, rz: L.rz, frame: L.frame, statusBar: L.statusBar, camera: L.camera, sheen: L.sheen, quality: q });
  phoneCache.set(key, c);
  while (phoneCache.size > 24) phoneCache.delete(phoneCache.keys().next().value);
  return c;
}

// ---------- document + history ----------
let defaults = D.buildDefaults(measure);
let doc, cur = 0, sel = null;
try { doc = JSON.parse(localStorage.getItem(KEY)); } catch { doc = null; }
if (!doc || !Array.isArray(doc.panels) || doc.panels.length < 8) doc = { v: 3, panels: structuredClone(defaults) };
// v2: phones have no status bar or camera hole by default.
if ((doc.v | 0) < 2) { for (const p of doc.panels) for (const l of p.layers) if (l.type === 'phone') { l.statusBar = false; l.camera = false; } doc.v = 2; }
// v3: adds the Play feature graphic as panel 9.
if ((doc.v | 0) < 3) { if (doc.panels.length === 8) doc.panels.push(structuredClone(defaults[8])); doc.v = 3; }
cur = Math.min(doc.panels.length - 1, Math.max(0, doc.cur | 0));
let last = JSON.stringify(doc), undoStack = [], redoStack = [];
const P = () => doc.panels[cur];
const selLayer = () => P().layers.find((l) => l.id === sel) || null;

function commit() {
  doc.cur = cur;
  const now = JSON.stringify(doc);
  if (now === last) return;
  undoStack.push(last); if (undoStack.length > 150) undoStack.shift();
  redoStack = []; last = now;
  try { localStorage.setItem(KEY, now); } catch (e) { toast('Could not autosave: ' + e.message); }
  updateButtons();
}
function restore(s) {
  doc = JSON.parse(s); last = s; cur = Math.min(doc.panels.length - 1, doc.cur | 0);
  if (!selLayer()) sel = null;
  localStorage.setItem(KEY, s);
  refreshAll();
}
function undo() { if (!undoStack.length) return; redoStack.push(last); restore(undoStack.pop()); }
function redo() { if (!redoStack.length) return; undoStack.push(last); restore(redoStack.pop()); }
function updateButtons() { $('#undo').disabled = !undoStack.length; $('#redo').disabled = !redoStack.length; }

// ---------- drawing ----------
const bounds = new Map(); // layer id -> {w, h} (unrotated box centred on x, y)
const bgCache = { key: '', canvas: null };

function radial(g, cx, cy, rx, ry, color, a, stop = 0.7) {
  g.save(); g.translate(cx, cy); g.scale(1, ry / rx);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  gr.addColorStop(0, rgba(color, a)); gr.addColorStop(stop, rgba(color, 0));
  g.fillStyle = gr; g.fillRect(-rx, -rx, 2 * rx, 2 * rx);
  g.restore();
}

function background(p, S) {
  const { W, H } = dims(p), k = W / 1080; // layouts scale with the canvas width
  const key = JSON.stringify([p.accent, p.accent2, p.grid, p.orbs, p.seed, S, W, H]);
  if (bgCache.key === key) return bgCache.canvas;
  const c = document.createElement('canvas'); c.width = Math.round(W * S); c.height = Math.round(H * S);
  const g = c.getContext('2d'); g.scale(S, S);
  g.fillStyle = '#07090c'; g.fillRect(0, 0, W, H);
  radial(g, W / 2, H * 0.62, 900 * k, 700 * k, p.accent, 0x2e / 255);
  if (p.accent2) radial(g, W * 0.85, H * 0.95, 700 * k, 600 * k, p.accent2, 0x26 / 255);
  else radial(g, W / 2, H * 1.1, 700 * k, 600 * k, p.accent, 0x26 / 255);
  radial(g, W / 2, -H * 0.1, 1200 * k, 500 * k, p.accent, 0x1c / 255);
  if (p.grid > 0) {
    const gc = document.createElement('canvas'); gc.width = c.width; gc.height = c.height;
    const gg = gc.getContext('2d'); gg.scale(S, S); gg.fillStyle = rgba(p.accent, 0x12 / 255);
    for (let x = -6; x < W; x += 96) gg.fillRect(x, 0, 2, H);
    for (let y = 40 - 96; y < H; y += 96) gg.fillRect(0, y, W, 2);
    gg.globalCompositeOperation = 'destination-in';
    gg.save(); gg.translate(W / 2, H * 0.55); gg.scale(1, Math.min(1200, H * 0.625) / 900);
    const m = gg.createRadialGradient(0, 0, 0, 0, 0, Math.max(900 * k, W * 0.6));
    m.addColorStop(0.3, '#000'); m.addColorStop(0.75, 'rgba(0,0,0,0)');
    gg.fillStyle = m; gg.fillRect(-900, -900, 1800, 1800); gg.restore();
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = p.grid; g.drawImage(gc, 0, 0); g.restore();
  }
  let s = p.seed | 0 || 1;
  const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const cols = [p.accent, p.accent2 || p.accent, '#ffffff'];
  for (let i = 0; i < p.orbs; i++) {
    const r = 6 + R() * 22, x = R() * W, y = (520 + R() * 1400) / 1920 * H, col = cols[Math.floor(R() * cols.length)];
    const cx = x + r / 2, cy = y + r / 2;
    g.save(); g.globalAlpha = 0.55; g.filter = `blur(${2 * S}px)`;
    g.shadowColor = col; g.shadowBlur = r * 1.6 * S; g.shadowOffsetX = 10000 * S;
    g.fillStyle = col; g.beginPath(); g.arc(cx - 10000, cy, r / 2, 0, Math.PI * 2); g.fill();
    g.shadowColor = 'transparent';
    const gr = g.createRadialGradient(x + r * 0.35, y + r * 0.3, 0, x + r * 0.35, y + r * 0.3, r * 0.955);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.45, col); gr.addColorStop(0.72, rgba(col, 0));
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, r / 2, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  bgCache.key = key; bgCache.canvas = c;
  return c;
}

// CSS-style drop shadows. Canvas filter lengths are in canvas pixels, so they are scaled by S.
function shadowFilter(L, p, S, k = 1) {
  const f = [];
  if (L.shadowAlpha > 0) f.push(`drop-shadow(0px ${L.shadowY * S * k}px ${L.shadowBlur * S * k}px rgba(0,0,0,${L.shadowAlpha}))`);
  if (L.glowAlpha > 0) f.push(`drop-shadow(0px 0px ${L.glowBlur * S * k}px ${rgba(L.glowColor || p.accent, L.glowAlpha)})`);
  return f.length ? f.join(' ') : 'none';
}

function parseRich(s) {
  return String(s).split('\n').map((line) => {
    const segs = []; let acc = false, buf = '';
    for (const ch of line) {
      if ((ch === '{' && !acc) || (ch === '}' && acc)) { if (buf) segs.push({ t: buf, acc }); buf = ''; acc = !acc; }
      else buf += ch;
    }
    if (buf) segs.push({ t: buf, acc });
    return segs;
  });
}

function textLayout(L) {
  const fBase = `${L.weight} ${L.size}px "${L.font}"`;
  const fAcc = `${L.accentWeight || L.weight} ${L.size}px "${L.accentFont || L.font}"`;
  const segW = (sg) => measure(sg.t, sg.acc ? fAcc : fBase, L.letterSpacing);
  let lines = parseRich(L.text);
  if (L.maxWidth > 0) {
    const out = [];
    for (const line of lines) {
      const toks = line.flatMap((sg) => sg.t.split(/(\s+)/).filter(Boolean).map((t) => ({ t, acc: sg.acc })));
      let curL = [], w = 0;
      for (const tk of toks) {
        const tw = segW(tk), space = /^\s+$/.test(tk.t);
        if (!space && curL.length && w + tw > L.maxWidth) {
          while (curL.length && /^\s+$/.test(curL[curL.length - 1].t)) curL.pop();
          out.push(curL); curL = []; w = 0;
        }
        if (space && !curL.length) continue;
        curL.push(tk); w += tw;
      }
      out.push(curL);
    }
    lines = out;
  }
  const lw = lines.map((ln) => ln.reduce((a, sg) => a + segW(sg), 0) - (ln.length ? L.letterSpacing : 0));
  const lh = L.size * L.lineHeight;
  mctx.font = fBase; const tm = mctx.measureText('Hg');
  return { lines, lw, lh, blockW: Math.max(1, ...lw), blockH: lines.length * lh, asc: tm.fontBoundingBoxAscent, desc: tm.fontBoundingBoxDescent, fBase, fAcc, segW };
}

function drawText(g, L, p, S) {
  const T = textLayout(L);
  let bw = T.blockW, bh = T.blockH;
  if (L.box) {
    bw += 2 * L.boxPadX; bh += 2 * L.boxPadY;
    g.save();
    if (L.boxShadow) { g.shadowColor = 'rgba(0,0,0,.67)'; g.shadowBlur = 50 * S; g.shadowOffsetY = 20 * S; }
    g.fillStyle = L.boxFill;
    g.beginPath(); g.roundRect(-bw / 2, -bh / 2, bw, bh, L.boxRadius);
    if (L.boxTail) { const tx = -bw / 2 + 90 * (L.size / 40), ty = bh / 2 - 1; g.moveTo(tx, ty); g.lineTo(tx + 32 * (L.size / 40), ty); g.lineTo(tx, ty + 30 * (L.size / 40)); g.closePath(); }
    g.fill(); g.restore();
  }
  const accCol = L.accentColor || p.accent;
  T.lines.forEach((ln, i) => {
    const top = -T.blockH / 2 + i * T.lh;
    const base = top + T.lh / 2 + (T.asc - T.desc) / 2;
    let x = L.align === 'left' ? -T.blockW / 2 : L.align === 'right' ? T.blockW / 2 - T.lw[i] : -T.lw[i] / 2;
    for (const sg of ln) {
      g.save();
      g.font = sg.acc ? T.fAcc : T.fBase; g.letterSpacing = `${L.letterSpacing}px`;
      g.fillStyle = sg.acc ? accCol : L.color; g.textBaseline = 'alphabetic';
      if (sg.acc && L.accentGlow > 0) { g.shadowColor = rgba(accCol, 0x88 / 255); g.shadowBlur = L.accentGlow * S; }
      g.fillText(sg.t, x, base);
      g.restore();
      x += T.segW(sg);
    }
  });
  return { w: bw, h: bh };
}

function drawChip(g, L, S) {
  const s = L.scale, c = L.color;
  g.scale(s, s);
  const tw = measure(L.label, '700 36px "Segoe UI"'), w = 2 + 18 + 70 + 20 + tw + 30 + 2, h = 110;
  const pill = () => { g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, h / 2); };
  g.save(); g.shadowColor = rgba(c, 0.3); g.shadowBlur = 30 * S * s; g.fillStyle = '#0d1116'; pill(); g.fill(); g.restore();
  g.save(); g.shadowColor = 'rgba(0,0,0,.53)'; g.shadowBlur = 30 * S * s; g.shadowOffsetY = 14 * S * s; g.fillStyle = '#0d1116'; pill(); g.fill(); g.restore();
  const gr = g.createLinearGradient(-w / 2, 0, w / 2, 0);
  gr.addColorStop(0, mix(c, 0.22, '#0d1116')); gr.addColorStop(1, 'rgba(13,17,22,.9)');
  g.fillStyle = gr; pill(); g.fill();
  g.strokeStyle = rgba(c, 0.55); g.lineWidth = 2; g.beginPath(); g.roundRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2, h / 2 - 1); g.stroke();
  const icx = -w / 2 + 2 + 18 + 35;
  g.fillStyle = mix(c, 0.26, '#07090c'); g.beginPath(); g.arc(icx, 0, 35, 0, Math.PI * 2); g.fill();
  g.strokeStyle = rgba(c, 0.6); g.lineWidth = 2; g.beginPath(); g.arc(icx, 0, 34, 0, Math.PI * 2); g.stroke();
  const ic = getImg(iconUrl(L.icon, c));
  if (ic) g.drawImage(ic, icx - 20, -20, 40, 40);
  g.fillStyle = '#e8edf4'; g.font = '700 36px "Segoe UI"'; g.textBaseline = 'middle';
  g.fillText(L.label, -w / 2 + 2 + 18 + 70 + 20, 2);
  return { w: w * s, h: h * s };
}

function drawLayer(g, L, p, o) {
  g.save();
  g.globalAlpha = L.opacity ?? 1;
  g.translate(L.x, L.y);
  g.rotate((L.rot || 0) * Math.PI / 180);
  let b = { w: 100, h: 100 };
  if (L.type === 'image') {
    const im = getImg(ART + L.src);
    const w = L.w, h = im ? w * im.naturalHeight / im.naturalWidth : w;
    if (im) {
      if (L.flip) g.scale(-1, 1);
      g.filter = shadowFilter(L, p, o.S);
      if (L.radius > 0) {
        // Draw the rounded image to its own canvas first so the clip does not cut the shadow.
        const t = document.createElement('canvas'); t.width = Math.ceil(w * o.S); t.height = Math.ceil(h * o.S);
        const tg = t.getContext('2d'); tg.scale(o.S, o.S); tg.beginPath(); tg.roundRect(0, 0, w, h, L.radius * w); tg.clip(); tg.drawImage(im, 0, 0, w, h);
        g.drawImage(t, -w / 2, -h / 2, w, h);
      } else g.drawImage(im, -w / 2, -h / 2, w, h);
    }
    b = { w, h };
  } else if (L.type === 'phone') {
    // While a phone slider is being dragged, draw a half-resolution draft so it keeps up.
    const pc = phoneCanvas(L, o.q === 1 && L.id === draft.id && performance.now() < draft.until ? 0.5 : o.q);
    const h = L.size, w = pc ? h * pc.width / pc.height : h * 0.5;
    if (pc) { g.filter = shadowFilter(L, p, o.S); g.imageSmoothingQuality = 'high'; g.drawImage(pc, -w / 2, -h / 2, w, h); }
    else { g.fillStyle = '#1a212d'; g.fillRect(-w / 2, -h / 2, w, h); }
    b = { w, h };
  } else if (L.type === 'text') {
    b = drawText(g, L, p, o.S);
  } else if (L.type === 'chip') {
    b = drawChip(g, L, o.S);
  }
  g.restore();
  bounds.set(L.id, b);
}

function drawPanel(g, p, o) {
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(background(p, o.S), 0, 0);
  g.restore();
  for (const L of p.layers) if (!L.hidden) drawLayer(g, L, p, o);
}

const draft = { id: null, until: 0, t: 0 };
const PHONE_LIVE = new Set(['rx', 'ry', 'rz', 'frame']);
function phoneDraft(L, key) {
  if (L.type !== 'phone' || !PHONE_LIVE.has(key)) return;
  draft.id = L.id; draft.until = performance.now() + 300;
  clearTimeout(draft.t); draft.t = setTimeout(() => { draft.until = 0; requestRender(); }, 320);
}

// ---------- view ----------
let view = 1, guide = null, hover = null;
function fit() {
  const r = $('#stageWrap').getBoundingClientRect();
  const { W, H, EW, EH } = dims(P());
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  view = Math.max(0.05, Math.min((r.width - 32) / W, (r.height - 32) / H, 1.5));
  cv.style.width = `${W * view}px`; cv.style.height = `${H * view}px`;
  $('#zoomInfo').textContent = `Panel ${cur + 1} · ${P().name} · ${Math.round(view * 100)}% · exports ${EW}×${EH}`;
}
addEventListener('resize', () => { fit(); });

let raf = 0;
function requestRender() { if (!raf) raf = requestAnimationFrame(render); }
function render() {
  raf = 0;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const { W, H } = dims(P());
  ctx.clearRect(0, 0, W, H);
  drawPanel(ctx, P(), { S: 1, q: 1 });
  // overlay
  const hs = 1 / view; // one screen pixel in canvas units
  if (guide) {
    ctx.save(); ctx.strokeStyle = '#ff3ad9'; ctx.lineWidth = hs; ctx.setLineDash([6 * hs, 4 * hs]);
    ctx.beginPath();
    if (guide.x != null) { ctx.moveTo(guide.x, 0); ctx.lineTo(guide.x, H); }
    if (guide.y != null) { ctx.moveTo(0, guide.y); ctx.lineTo(W, guide.y); }
    ctx.stroke(); ctx.restore();
  }
  const hl = P().layers.find((l) => l.id === hover);
  if (hl && hl.id !== sel && !hl.hidden) outline(hl, 'rgba(255,255,255,.45)', hs, false);
  const L = selLayer();
  if (L && !L.hidden) outline(L, '#3ad9ff', hs, true);
}
function outline(L, col, hs, handles) {
  const b = bounds.get(L.id); if (!b) return;
  ctx.save(); ctx.translate(L.x, L.y); ctx.rotate((L.rot || 0) * Math.PI / 180);
  ctx.strokeStyle = col; ctx.lineWidth = 1.5 * hs; ctx.setLineDash(handles ? [] : [5 * hs, 4 * hs]);
  ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
  if (handles) {
    const r = 8 * hs, top = -b.h / 2 - 34 * hs;
    ctx.beginPath(); ctx.moveTo(0, -b.h / 2); ctx.lineTo(0, top); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.lineWidth = 2 * hs;
    ctx.beginPath(); ctx.arc(0, top, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      ctx.fillRect(x * b.w / 2 - r, y * b.h / 2 - r, 2 * r, 2 * r); ctx.strokeRect(x * b.w / 2 - r, y * b.h / 2 - r, 2 * r, 2 * r);
    }
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, 3 * hs, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ---------- interaction ----------
function toLocal(L, px, py) {
  const a = -(L.rot || 0) * Math.PI / 180, dx = px - L.x, dy = py - L.y;
  return [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)];
}
function hitLayer(px, py) {
  const ls = P().layers;
  for (let i = ls.length - 1; i >= 0; i--) {
    const L = ls[i], b = bounds.get(L.id);
    if (L.hidden || L.locked || !b) continue;
    const [lx, ly] = toLocal(L, px, py);
    if (Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2) return L;
  }
  return null;
}
function hitHandle(L, px, py) {
  const b = bounds.get(L.id); if (!b) return null;
  const [lx, ly] = toLocal(L, px, py), r = 14 / view;
  if (Math.hypot(lx, ly - (-b.h / 2 - 34 / view)) <= r) return 'rotate';
  for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) if (Math.abs(lx - x * b.w / 2) <= r && Math.abs(ly - y * b.h / 2) <= r) return 'scale';
  return null;
}
const SCALE_KEYS = { image: ['w'], phone: ['size'], text: ['size', 'maxWidth', 'letterSpacing', 'boxRadius', 'boxPadX', 'boxPadY', 'accentGlow'], chip: ['scale'] };
function scaleLayer(L, base, f) {
  for (const k of SCALE_KEYS[L.type] || []) L[k] = Math.round(base[k] * f * (k === 'scale' ? 1000 : 10)) / (k === 'scale' ? 1000 : 10);
}
const pt = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };

let drag = null;
cv.addEventListener('pointerdown', (e) => {
  const [px, py] = pt(e);
  const S = selLayer();
  const h = S && !S.hidden ? hitHandle(S, px, py) : null;
  if (h) {
    const base = structuredClone(S);
    drag = { mode: h, L: S, base, d0: Math.hypot(px - S.x, py - S.y) || 1 };
  } else {
    const L = hitLayer(px, py);
    sel = L ? L.id : null;
    if (L) drag = { mode: 'move', L, ox: px - L.x, oy: py - L.y, sx: L.x, sy: L.y };
    refreshLayers(); buildProps();
  }
  if (drag) cv.setPointerCapture(e.pointerId);
  requestRender();
});
cv.addEventListener('pointermove', (e) => {
  const [px, py] = pt(e);
  if (!drag) {
    const S = selLayer(), h = S && !S.hidden ? hitHandle(S, px, py) : null;
    const L = hitLayer(px, py);
    cv.style.cursor = h === 'rotate' ? 'grab' : h === 'scale' ? 'nwse-resize' : L ? 'move' : 'default';
    const id = L ? L.id : null;
    if (id !== hover) { hover = id; requestRender(); }
    return;
  }
  const L = drag.L;
  if (drag.mode === 'move') {
    let nx = px - drag.ox, ny = py - drag.oy;
    guide = null;
    if (!e.altKey) {
      const t = 8 / view, { W, H } = dims(P());
      if (Math.abs(nx - W / 2) < t) { nx = W / 2; guide = { x: W / 2 }; }
      if (Math.abs(ny - H / 2) < t) { ny = H / 2; guide = { ...(guide || {}), y: H / 2 }; }
    }
    L.x = Math.round(nx * 10) / 10; L.y = Math.round(ny * 10) / 10;
  } else if (drag.mode === 'scale') {
    scaleLayer(L, drag.base, Math.max(0.05, Math.hypot(px - L.x, py - L.y) / drag.d0));
  } else if (drag.mode === 'rotate') {
    let a = Math.atan2(py - L.y, px - L.x) * 180 / Math.PI + 90;
    if (a > 180) a -= 360;
    if (e.shiftKey) a = Math.round(a / 15) * 15;
    L.rot = Math.round(a * 10) / 10;
  }
  syncProps(); requestRender();
});
function endDrag() { if (!drag) return; drag = null; guide = null; commit(); buildProps(); requestRender(); }
cv.addEventListener('pointerup', endDrag);
cv.addEventListener('pointercancel', endDrag);
cv.addEventListener('pointerleave', () => { if (!drag && hover) { hover = null; requestRender(); } });
let wheelT = 0;
cv.addEventListener('wheel', (e) => {
  const [px, py] = pt(e);
  const S = selLayer();
  const L = S && hitLayer(px, py) === S ? S : hitLayer(px, py);
  if (!L) return;
  e.preventDefault();
  if (sel !== L.id) { sel = L.id; refreshLayers(); buildProps(); }
  scaleLayer(L, structuredClone(L), Math.pow(1.0015, -e.deltaY));
  syncProps(); requestRender();
  clearTimeout(wheelT); wheelT = setTimeout(commit, 300);
}, { passive: false });

addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
  if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); return; }
  const L = selLayer();
  if (e.key === 'Escape') { sel = null; refreshAll(); return; }
  if (!L) return;
  if (mod && k === 'd') { e.preventDefault(); duplicate(); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSel(); return; }
  if (e.key === '[') { reorder(-1); return; }
  if (e.key === ']') { reorder(1); return; }
  const n = e.shiftKey ? 10 : 1;
  const mv = { ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n] }[e.key];
  if (mv) { e.preventDefault(); L.x += mv[0]; L.y += mv[1]; syncProps(); requestRender(); clearTimeout(wheelT); wheelT = setTimeout(commit, 250); }
});

// ---------- layer operations ----------
function addLayer(L) { P().layers.push(L); sel = L.id; commit(); refreshAll(); }
function duplicate() {
  const L = selLayer(); if (!L) return;
  const c = structuredClone(L); c.id = D.newId(); c.x += 30; c.y += 30; c.name = L.name + ' copy';
  const ls = P().layers; ls.splice(ls.indexOf(L) + 1, 0, c); sel = c.id; commit(); refreshAll();
}
function removeSel() {
  const ls = P().layers, i = ls.findIndex((l) => l.id === sel); if (i < 0) return;
  ls.splice(i, 1); sel = null; commit(); refreshAll();
}
function reorder(dir) {
  const ls = P().layers, i = ls.findIndex((l) => l.id === sel), j = i + dir;
  if (i < 0 || j < 0 || j >= ls.length) return;
  [ls[i], ls[j]] = [ls[j], ls[i]]; commit(); refreshLayers(); requestRender();
}

// ---------- layers panel ----------
const TYPE_ICON = { image: '◩', phone: '▯', text: 'T', chip: '◉' };
function refreshLayers() {
  const box = $('#layers'); box.innerHTML = '';
  const ls = P().layers;
  [...ls].reverse().forEach((L) => {
    const r = document.createElement('div');
    r.className = 'lrow' + (L.id === sel ? ' sel' : '') + (L.hidden ? ' hid' : '');
    r.draggable = true; r.dataset.id = L.id;
    const thumb = L.type === 'image' ? `<img class="thumb" src="${ART + L.src}">` : L.type === 'phone' ? `<img class="thumb" src="${CAP + L.screen}.png">` :
      L.type === 'chip' ? `<span class="thumb" style="display:grid;place-items:center;color:${L.color}">●</span>` : `<span class="thumb" style="display:grid;place-items:center;font-weight:700">T</span>`;
    r.innerHTML = `${thumb}<span class="nm" title="Double-click to rename">${escapeHtml(L.name || L.type)}</span><span class="ty">${L.type}</span>
      <button class="ic" data-a="lock" title="${L.locked ? 'Unlock' : 'Lock (canvas clicks pass through)'}">${L.locked ? '🔒' : '🔓'}</button>
      <button class="ic" data-a="eye" title="${L.hidden ? 'Show' : 'Hide'}">${L.hidden ? '◌' : '◉'}</button>`;
    r.addEventListener('click', (e) => {
      const a = e.target.closest('button')?.dataset.a;
      if (a === 'eye') { L.hidden = !L.hidden; commit(); refreshLayers(); requestRender(); return; }
      if (a === 'lock') { L.locked = !L.locked; commit(); refreshLayers(); return; }
      sel = L.id; refreshLayers(); buildProps(); requestRender();
    });
    r.querySelector('.nm').addEventListener('dblclick', () => {
      const n = prompt('Layer name', L.name); if (n != null) { L.name = n; commit(); refreshLayers(); buildProps(); }
    });
    r.addEventListener('mouseenter', () => { hover = L.id; requestRender(); });
    r.addEventListener('mouseleave', () => { hover = null; requestRender(); });
    r.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', L.id); e.dataTransfer.effectAllowed = 'move'; });
    r.addEventListener('dragover', (e) => { e.preventDefault(); r.classList.add('dragover'); });
    r.addEventListener('dragleave', () => r.classList.remove('dragover'));
    r.addEventListener('drop', (e) => {
      e.preventDefault(); r.classList.remove('dragover');
      const id = e.dataTransfer.getData('text/plain'); if (id === L.id) return;
      const from = ls.findIndex((l) => l.id === id); if (from < 0) return;
      const [m] = ls.splice(from, 1);
      // Dropping on a row puts the dragged layer just in front of it.
      ls.splice(ls.indexOf(L) + 1, 0, m);
      commit(); refreshLayers(); requestRender();
    });
    box.appendChild(r);
  });
}
function refreshLayerThumbs() { /* thumbs are plain <img>s, nothing to do */ }
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- properties panel ----------
const fields = new Map(); // key -> {set(v)}
function field(box, label, key, obj, kind, opt = {}) {
  const f = document.createElement('div'); f.className = 'f';
  f.innerHTML = `<label>${label}</label><div class="ctl"></div>`;
  const ctl = f.querySelector('.ctl');
  const live = (v) => { obj[key] = v; phoneDraft(obj, key); if (opt.onLive) opt.onLive(v); requestRender(); };
  const done = () => { if (obj.type === 'phone') { draft.until = 0; requestRender(); } commit(); if (opt.onDone) opt.onDone(); };
  let setter;
  if (kind === 'num') {
    const { min = 0, max = 100, step = 1 } = opt;
    const r = document.createElement('input'); r.type = 'range'; r.min = min; r.max = max; r.step = step;
    const n = document.createElement('input'); n.type = 'number'; n.step = step;
    setter = (v) => { r.value = v; n.value = Math.round(v * 1000) / 1000; };
    r.oninput = () => { n.value = r.value; live(+r.value); };
    n.oninput = () => { if (n.value !== '' && !isNaN(+n.value)) { r.value = n.value; live(+n.value); } };
    r.onchange = n.onchange = done;
    ctl.append(r, n);
  } else if (kind === 'color') {
    const c = document.createElement('input'); c.type = 'color';
    let chk;
    if (opt.empty) {
      chk = document.createElement('label'); chk.style.cssText = 'display:flex;gap:4px;align-items:center;color:var(--dim);font-size:11px';
      chk.innerHTML = `<input type="checkbox"> ${opt.empty}`;
    }
    setter = (v) => { c.value = v || P().accent; if (chk) { chk.querySelector('input').checked = !v; c.disabled = !v; } };
    c.oninput = () => live(c.value); c.onchange = done;
    if (chk) chk.querySelector('input').onchange = (e) => { const on = e.target.checked; c.disabled = on; live(on ? '' : c.value); done(); };
    ctl.append(c); if (chk) ctl.append(chk);
  } else if (kind === 'text' || kind === 'area') {
    const t = document.createElement(kind === 'area' ? 'textarea' : 'input'); if (kind === 'text') t.type = 'text';
    setter = (v) => { t.value = v ?? ''; };
    t.oninput = () => live(t.value); t.onchange = done;
    ctl.append(t);
  } else if (kind === 'select') {
    const s = document.createElement('select');
    for (const o of opt.options) { const e = document.createElement('option'); [e.value, e.textContent] = Array.isArray(o) ? o : [o, o]; s.append(e); }
    setter = (v) => { s.value = v; };
    s.onchange = () => { live(opt.number ? +s.value : s.value); done(); };
    ctl.append(s);
  } else if (kind === 'bool') {
    const c = document.createElement('input'); c.type = 'checkbox';
    setter = (v) => { c.checked = !!v; };
    c.onchange = () => { live(c.checked); done(); };
    ctl.append(c);
  }
  setter(obj[key]);
  fields.set(key, { set: setter, obj });
  box.append(f);
}
const h2 = (box, t) => { const e = document.createElement('h2'); e.textContent = t; box.append(e); };
const hint = (box, t) => { const e = document.createElement('div'); e.className = 'hint'; e.innerHTML = t; box.append(e); };
function syncProps() { const L = selLayer(); if (!L) return; for (const k of ['x', 'y', 'rot', ...(SCALE_KEYS[L.type] || [])]) fields.get(k)?.set(L[k]); }

function shadowFields(box, L) {
  h2(box, 'Shadow and glow');
  field(box, 'Shadow', 'shadowAlpha', L, 'num', { min: 0, max: 1, step: 0.01 });
  field(box, 'Shadow drop', 'shadowY', L, 'num', { min: 0, max: 120 });
  field(box, 'Shadow blur', 'shadowBlur', L, 'num', { min: 0, max: 150 });
  field(box, 'Glow', 'glowAlpha', L, 'num', { min: 0, max: 1, step: 0.01 });
  field(box, 'Glow size', 'glowBlur', L, 'num', { min: 0, max: 150 });
  field(box, 'Glow colour', 'glowColor', L, 'color', { empty: 'accent' });
}

function buildProps() {
  const box = $('#props'); box.innerHTML = ''; fields.clear();
  const L = selLayer(), p = P();
  if (!L) {
    h2(box, `Panel ${cur + 1}`);
    field(box, 'File name', 'name', p, 'text', { onDone: () => { buildTabs(); fit(); } });
    field(box, 'Accent', 'accent', p, 'color');
    field(box, 'Accent 2', 'accent2', p, 'color', { empty: 'none' });
    field(box, 'Grid', 'grid', p, 'num', { min: 0, max: 1, step: 0.01 });
    field(box, 'Sparkles', 'orbs', p, 'num', { min: 0, max: 60 });
    field(box, 'Sparkle seed', 'seed', p, 'num', { min: 1, max: 99999 });
    hint(box, 'Click a layer on the canvas or in the list to edit it. The accent colours the headline highlight, the background light and the glows set to "accent".');
    return;
  }
  h2(box, `${L.type} · ${L.name}`);
  const { W, H } = dims(p);
  field(box, 'Name', 'name', L, 'text', { onDone: refreshLayers });
  field(box, 'X', 'x', L, 'num', { min: -300, max: W + 300 });
  field(box, 'Y', 'y', L, 'num', { min: -300, max: H + 300 });
  field(box, 'Rotation', 'rot', L, 'num', { min: -180, max: 180, step: 0.5 });
  field(box, 'Opacity', 'opacity', L, 'num', { min: 0, max: 1, step: 0.01 });
  const row = document.createElement('div'); row.className = 'row'; row.style.margin = '8px 0';
  for (const [t, fn] of [['Centre H', () => { L.x = W / 2; }], ['Centre V', () => { L.y = H / 2; }], ['Reset rotation', () => { L.rot = 0; }]]) {
    const b = document.createElement('button'); b.textContent = t; b.onclick = () => { fn(); commit(); syncProps(); requestRender(); }; row.append(b);
  }
  box.append(row);

  if (L.type === 'image') {
    h2(box, 'Image');
    field(box, 'Picture', 'src', L, 'select', { options: D.IMAGES, onDone: () => { refreshLayers(); } });
    field(box, 'Width', 'w', L, 'num', { min: 20, max: 1400 });
    field(box, 'Mirror', 'flip', L, 'bool');
    field(box, 'Round corners', 'radius', L, 'num', { min: 0, max: 0.5, step: 0.005 });
    shadowFields(box, L);
  } else if (L.type === 'phone') {
    h2(box, '3D phone');
    field(box, 'Screen', 'screen', L, 'select', { options: D.CAPTURES, onDone: refreshLayers });
    field(box, 'Height', 'size', L, 'num', { min: 200, max: 2400 });
    field(box, 'Tilt (X)', 'rx', L, 'num', { min: -60, max: 60, step: 0.5 });
    field(box, 'Turn (Y)', 'ry', L, 'num', { min: -70, max: 70, step: 0.5 });
    field(box, 'Roll (Z)', 'rz', L, 'num', { min: -45, max: 45, step: 0.5 });
    field(box, 'Frame colour', 'frame', L, 'color');
    const presets = document.createElement('div'); presets.className = 'row'; presets.style.margin = '4px 0 8px';
    for (const [n, c] of [['Titanium', '#7d8794'], ['Graphite', '#2c3036'], ['Silver', '#c9ced6'], ['Gold', '#c9a66b'], ['Blue', '#3d5a80']]) {
      const b = document.createElement('button'); b.textContent = n; b.style.padding = '4px 6px';
      b.onclick = () => { L.frame = c; fields.get('frame').set(c); commit(); requestRender(); }; presets.append(b);
    }
    box.append(presets);
    field(box, 'Status bar', 'statusBar', L, 'bool');
    field(box, 'Camera hole', 'camera', L, 'bool');
    field(box, 'Glass sheen', 'sheen', L, 'bool');
    hint(box, 'Tilt leans the top away, Turn swings it left or right, Roll spins it in the screen plane. The canvas Rotation above turns the whole render flat.');
    shadowFields(box, L);
  } else if (L.type === 'text') {
    h2(box, 'Text');
    field(box, 'Text', 'text', L, 'area');
    hint(box, 'New line = new line. Wrap words in <b>{curly braces}</b> to colour them with the accent.');
    field(box, 'Size', 'size', L, 'num', { min: 10, max: 260 });
    field(box, 'Font', 'font', L, 'select', { options: D.FONTS });
    field(box, 'Weight', 'weight', L, 'select', { options: [200, 300, 400, 500, 600, 700, 800, 900].map(String), number: true });
    field(box, 'Colour', 'color', L, 'color');
    field(box, 'Align', 'align', L, 'select', { options: ['center', 'left', 'right'] });
    field(box, 'Letter spacing', 'letterSpacing', L, 'num', { min: -10, max: 60, step: 0.1 });
    field(box, 'Line height', 'lineHeight', L, 'num', { min: 0.7, max: 2, step: 0.01 });
    field(box, 'Wrap width', 'maxWidth', L, 'num', { min: 0, max: 1080 });
    hint(box, 'Wrap width 0 = only break at your own new lines.');
    h2(box, 'Highlighted words');
    field(box, 'Colour', 'accentColor', L, 'color', { empty: 'accent' });
    field(box, 'Font', 'accentFont', L, 'select', { options: [['', '(same)'], ...D.FONTS] });
    field(box, 'Weight', 'accentWeight', L, 'select', { options: [['0', '(same)'], ...[400, 600, 700, 900].map(String)], number: true });
    field(box, 'Glow', 'accentGlow', L, 'num', { min: 0, max: 120 });
    h2(box, 'Box (speech bubble)');
    field(box, 'Box', 'box', L, 'bool');
    field(box, 'Fill', 'boxFill', L, 'color');
    field(box, 'Corner radius', 'boxRadius', L, 'num', { min: 0, max: 100 });
    field(box, 'Padding X', 'boxPadX', L, 'num', { min: 0, max: 120 });
    field(box, 'Padding Y', 'boxPadY', L, 'num', { min: 0, max: 120 });
    field(box, 'Tail', 'boxTail', L, 'bool');
    field(box, 'Shadow', 'boxShadow', L, 'bool');
  } else if (L.type === 'chip') {
    h2(box, 'Power chip');
    field(box, 'Label', 'label', L, 'text');
    field(box, 'Icon', 'icon', L, 'select', { options: Object.keys(POW) });
    field(box, 'Colour', 'color', L, 'color');
    field(box, 'Scale', 'scale', L, 'num', { min: 0.2, max: 3, step: 0.01 });
  }
  const sep = document.createElement('div'); sep.className = 'sep'; box.append(sep);
  const r2 = document.createElement('div'); r2.className = 'row';
  for (const [t, fn] of [['Duplicate', duplicate], ['Delete', removeSel]]) { const b = document.createElement('button'); b.textContent = t; b.onclick = fn; r2.append(b); }
  box.append(r2);
}

// ---------- tabs, palettes, buttons ----------
function buildTabs() {
  const t = $('#tabs'); t.innerHTML = '';
  doc.panels.forEach((p, i) => {
    const b = document.createElement('button'); b.textContent = p.label || i + 1; b.title = p.name;
    b.className = i === cur ? 'on' : '';
    b.style.borderBottom = `3px solid ${p.accent}`;
    b.onclick = () => { cur = i; sel = null; hover = null; doc.cur = cur; try { localStorage.setItem(KEY, JSON.stringify(doc)); } catch {} last = JSON.stringify(doc); refreshAll(); };
    t.append(b);
  });
}
function buildPalettes() {
  const crew = $('#palCrew');
  for (const c of [...D.CREW, 'nova']) {
    const b = document.createElement('button'); b.title = c;
    const src = c === 'nova' ? 'nova.svg' : `${c}-bare.svg`;
    b.innerHTML = `<img src="${ART + src}">`;
    b.onclick = (e) => addLayer(D.imageLayer(e.shiftKey && c !== 'nova' ? `${c}.svg` : src, 540, 1150, 280));
    crew.append(b);
  }
  const rk = $('#palRank');
  for (const r of D.RANKS) {
    const b = document.createElement('button'); b.title = r; b.innerHTML = `<img src="${ART}rank-${r}.svg">`;
    b.onclick = () => addLayer(D.imageLayer(`rank-${r}.svg`, 540, 1150, 200)); rk.append(b);
  }
  const pw = $('#palPow');
  for (const [k, label, c] of D.POWERS) {
    const b = document.createElement('button'); b.title = label; b.innerHTML = `<img src="${iconUrl(k, c)}" style="width:70%;height:70%">`;
    b.onclick = () => addLayer(D.chipLayer(k, label, c, 540, 1150)); pw.append(b);
  }
  $('#addText').onclick = () => addLayer(D.textLayer('Text', 'New {text}', 540, 960, { size: 90 }));
  $('#addBubble').onclick = () => addLayer(D.textLayer('Speech bubble', 'Hello…\n{boom!}', 540, 960, {
    size: 40, weight: 600, font: 'Segoe UI', color: '#0b0e13', accentColor: '#e0203f', accentFont: 'Segoe UI Black', accentWeight: 900,
    lineHeight: 1.15, align: 'left', accentGlow: 0, box: true,
  }));
  $('#addPhone').onclick = () => addLayer(D.phoneLayer('home', 540, 1240, 1380, 6, -26, -4));
  $('#addLogo').onclick = () => addLayer(D.imageLayer('icon.png', 540, 960, 150, 0, { name: 'Logo', radius: 0.227, shadowAlpha: 0, glowAlpha: 0 }));
}

$('#undo').onclick = undo; $('#redo').onclick = redo;
$('#lUp').onclick = () => reorder(1); $('#lDown').onclick = () => reorder(-1);
$('#lDup').onclick = duplicate; $('#lDel').onclick = removeSel;
$('#reset').onclick = () => {
  if (!confirm(`Put panel ${cur + 1} back to the original layout? (Undo can bring your version back.)`)) return;
  defaults = D.buildDefaults(measure);
  doc.panels[cur] = structuredClone(defaults[cur]); sel = null; commit(); refreshAll();
};
$('#saveJson').onclick = () => download(new Blob([JSON.stringify(doc, null, 1)], { type: 'application/json' }), 'fissile-screenshots.json');
$('#loadJson').onclick = () => $('#jsonFile').click();
$('#jsonFile').onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!Array.isArray(d.panels) || !d.panels.length) throw new Error('no panels in this file');
    doc = d; cur = Math.min(d.panels.length - 1, d.cur | 0); sel = null; commit(); refreshAll(); toast('Loaded ' + f.name);
  } catch (err) { toast('Could not load: ' + err.message); }
  e.target.value = '';
};

// ---------- export ----------
async function preload(p) {
  await Promise.all(p.layers.filter((l) => !l.hidden).flatMap(layerUrls).map(loadImg));
}
async function renderExport(i) {
  const p = doc.panels[i];
  await preload(p);
  const { W, EW, EH } = dims(p), ES = EW / W;
  const c = document.createElement('canvas'); c.width = EW; c.height = EH;
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
  g.scale(ES, ES);
  drawPanel(g, p, { S: ES, q: 2 });
  bgCache.key = ''; // the export background was a different size
  return c;
}

// Opaque 24-bit PNG (no alpha channel), which is what Google Play asks for.
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(bufs) { let c = 0xffffffff; for (const b of bufs) for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = new Uint8Array(4), t = new TextEncoder().encode(type), crc = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, data.length);
  new DataView(crc.buffer).setUint32(0, crc32([t, data]));
  return [len, t, data, crc];
}
async function pngRGB(canvas) {
  const w = canvas.width, h = canvas.height, d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const stride = w * 3, raw = new Uint8Array((stride + 1) * h);
  let prev = new Uint8Array(stride), row = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    for (let x = 0, s = y * w * 4; x < w; x++, s += 4) { row[x * 3] = d[s]; row[x * 3 + 1] = d[s + 1]; row[x * 3 + 2] = d[s + 2]; }
    const o = y * (stride + 1); raw[o] = 4; // Paeth filter
    for (let i = 0; i < stride; i++) {
      const a = i >= 3 ? row[i - 3] : 0, b = prev[i], c = i >= 3 ? prev[i - 3] : 0;
      const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
      raw[o + 1 + i] = (row[i] - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
    }
    [prev, row] = [row, prev];
  }
  const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w); dv.setUint32(4, h); ihdr[8] = 8; ihdr[9] = 2;
  return new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), ...chunk('IHDR', ihdr), ...chunk('IDAT', z), ...chunk('IEND', new Uint8Array(0))], { type: 'image/png' });
}
const fileName = (i) => doc.panels[i].file || `${String(i + 1).padStart(2, '0')}-${(doc.panels[i].name || 'panel').replace(/[^\w.-]+/g, '-')}.png`;
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function busy(fn) {
  $('#busy').classList.add('on'); await new Promise((r) => setTimeout(r, 30));
  try { return await fn(); } catch (e) { console.error(e); toast('Export failed: ' + e.message); } finally { $('#busy').classList.remove('on'); requestRender(); }
}
// Exposed for scripted checks: returns the PNG blob for panel i.
window.__shots = { exportPanel: async (i) => pngRGB(await renderExport(i)), doc: () => doc };

$('#exportOne').onclick = () => busy(async () => {
  const b = await pngRGB(await renderExport(cur));
  download(b, fileName(cur)); toast(`Saved ${fileName(cur)} (${(b.size / 1e6).toFixed(1)} MB)`);
});
$('#exportAll').onclick = () => busy(async () => {
  let dir = null;
  if (window.showDirectoryPicker) { try { dir = await showDirectoryPicker({ mode: 'readwrite' }); } catch { return; } }
  for (let i = 0; i < doc.panels.length; i++) {
    $('#busy').textContent = `Rendering ${i + 1} / ${doc.panels.length}…`;
    const b = await pngRGB(await renderExport(i));
    if (dir) { const fh = await dir.getFileHandle(fileName(i), { create: true }); const ws = await fh.createWritable(); await ws.write(b); await ws.close(); }
    else { download(b, fileName(i)); await new Promise((r) => setTimeout(r, 400)); }
  }
  $('#busy').textContent = 'Rendering…';
  toast(dir ? `Saved ${doc.panels.length} PNGs to "${dir.name}"` : `Downloaded ${doc.panels.length} PNGs`);
});

let toastT = 0;
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 3200); }

function refreshAll() { buildTabs(); refreshLayers(); buildProps(); fit(); updateButtons(); requestRender(); }

buildPalettes();
refreshAll();
// Warm every picture so the first drags are smooth.
for (const p of doc.panels) p.layers.flatMap(layerUrls).forEach(getImg);
