// Renders the Ranked tile's orb loop: one cell of the board doing what a cell does. It takes its
// first, second and third orb, spins up and shakes at critical mass, takes the fourth and bursts
// into its four neighbours, then the loop starts over. Same orb material, layouts and tint as the
// game (src/render3d/HomeReactor.ts, src/render/orbLayout.ts), rendered offline on a transparent
// background so the tile shows through, and played as an animated WebP: no WebGL and no script on
// the Online screen.
//   node scripts/render-ranked-orbs.mjs
//   -> public/ui/ranked-orbs-loop.webp   the loop (420x396, 30 fps, alpha)
//      public/ui/ranked-orbs.webp        one still at critical mass, for reduced motion
//      store-assets/ui-concepts/online-live/orbs-sheet.png  frames for review
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public', 'ui');
const REVIEW = path.join(ROOT, 'store-assets', 'ui-concepts', 'online-live');
const TMP = path.join(REVIEW, 'orbs-tmp');
fs.mkdirSync(TMP, { recursive: true });
const FPS = 30;
const W = 210; // CSS px; captured at 2x
const H = 198;

const scene = String.raw`
import {
  WebGLRenderer, Scene, PerspectiveCamera, SphereGeometry, PlaneGeometry, RingGeometry, Mesh,
  MeshPhysicalMaterial, MeshBasicMaterial, DirectionalLight, Color, CanvasTexture, Group,
  PMREMGenerator, SRGBColorSpace, ACESFilmicToneMapping, NormalBlending, AdditiveBlending, DoubleSide,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { orbSurfaceTexture } from './src/render3d/orbSurfaceTexture';
import { ORB_LAYOUTS } from './src/render/orbLayout';

// One deterministic marbling, so a re-render gives the same film.
let seed = 7;
Math.random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

const BASE = 0x3ad9ff, LIGHT = 0xc2f2ff;
const R = 0.49;            // ORB_R 0.245 of a cell, in units of the cell's half-size
const PERIOD = 3.0;
const POPS = [0.12, 0.5, 0.88];   // first, second, third orb
const FOURTH = 1.72;               // the orb that tips it over
const BURST = 1.9;                 // the cell goes
const FLY = 0.46;                  // orbs reach the neighbours

const clamp = (x) => Math.max(0, Math.min(1, x));
const outBack = (x) => { const c = 1.9; const k = x - 1; return 1 + (c + 1) * k * k * k + c * k * k; };
const outCubic = (x) => 1 - Math.pow(1 - x, 3);
const inCubic = (x) => x * x * x;
const lerp = (a, b, k) => a + (b - a) * k;

function radial(stops, size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, a]) => g.addColorStop(o, 'rgba(255,255,255,' + a + ')'));
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  return new CanvasTexture(c);
}

// The cell itself: a faint rounded square that lights up as the cell fills.
function cellTexture() {
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
  const x = c.getContext('2d');
  x.strokeStyle = 'rgba(255,255,255,1)'; x.lineWidth = 3;
  x.shadowColor = 'rgba(255,255,255,0.9)'; x.shadowBlur = 14;
  const p = 22, r = 30;
  x.beginPath(); x.roundRect(p, p, s - 2 * p, s - 2 * p, r); x.stroke();
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}

const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(2);
renderer.setSize(${W}, ${H});
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
document.getElementById('stage').appendChild(renderer.domElement);

const sc = new Scene();
const pmrem = new PMREMGenerator(renderer);
sc.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
sc.environmentIntensity = 0.32;
const key = new DirectionalLight(0xffffff, 1.5); key.position.set(2.5, 3.5, 6); sc.add(key);
const rim = new DirectionalLight(BASE, 0.9); rim.position.set(-3, -2.5, -2); sc.add(rim);

const cam = new PerspectiveCamera(30, ${W} / ${H}, 0.1, 50);
cam.position.set(0, -0.75, 7.1);
cam.lookAt(0, 0, 0);

const cell = new Mesh(new PlaneGeometry(2.3, 2.3), new MeshBasicMaterial({ map: cellTexture(), color: BASE, transparent: true, opacity: 0, depthWrite: false }));
cell.position.z = -0.6; sc.add(cell);

const haloTex = radial([[0, 0.55], [0.35, 0.24], [0.7, 0.06], [1, 0]]);
const dotTex = radial([[0, 1], [0.4, 0.5], [1, 0]], 32);
const surf = orbSurfaceTexture();
const geo = new SphereGeometry(R, 56, 36);
const group = new Group(); sc.add(group);
const orbs = [0, 1, 2, 3].map((i) => {
  const mat = new MeshPhysicalMaterial({ color: BASE, map: surf, emissive: BASE, emissiveIntensity: 0.34, metalness: 0.1,
    roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.12, transparent: true });
  const m = new Mesh(geo, mat); m.rotation.set(i * 1.3, i * 2.1, i * 0.7);
  const halo = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: haloTex, color: BASE, transparent: true, opacity: 0.5, depthWrite: false, blending: NormalBlending }));
  halo.renderOrder = -1;
  sc.add(m); sc.add(halo);
  return { m, mat, halo };
});

// Burst dressing: a flash at the centre, a shock ring and a spray of sparks.
const flash = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: haloTex, color: BASE, transparent: true, opacity: 0, depthWrite: false }));
flash.position.z = 0.8; sc.add(flash);
const ring = new Mesh(new RingGeometry(0.95, 1, 96), new MeshBasicMaterial({ color: BASE, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide }));
ring.position.z = 0.2; sc.add(ring);
const sparks = Array.from({ length: 18 }, (_, i) => {
  const s = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: dotTex, color: i % 3 ? BASE : LIGHT, transparent: true, opacity: 0, depthWrite: false }));
  s.position.z = 0.5; sc.add(s);
  return { s, a: (i / 18) * Math.PI * 2 + (Math.random() - 0.5) * 0.3, d: 0.95 + Math.random() * 0.55, z: 0.05 + Math.random() * 0.06 };
});

// How many orbs the cell holds at t, and when that last changed.
function held(t) {
  let n = 0, since = 0;
  POPS.forEach((p) => { if (t >= p) { n++; since = p; } });
  if (t >= FOURTH) { n = 4; since = FOURTH; }
  return { n, since };
}
// Spin speed by fill, as on the board: the fuller the cell, the faster it turns.
const SPEED = [0, 0.7, 1.3, 2.9, 5.5];
function angle(t) {
  let a = 0; const dt = 1 / 480;
  for (let u = 0; u < Math.min(t, BURST); u += dt) a += SPEED[held(u).n] * dt;
  return a;
}
const pos = (n, i) => { const l = ORB_LAYOUTS[n][i]; return [l[0] * 1, -l[1] * 1]; };

window.renderAt = (t) => {
  t = ((t % PERIOD) + PERIOD) % PERIOD;
  const { n, since } = held(t);
  const k = outCubic(clamp((t - since) / 0.22));
  // how far into critical mass: 0 until the third orb, 1 when the fourth lands
  const crit = t >= POPS[2] ? clamp((t - POPS[2]) / (FOURTH - POPS[2])) : 0;
  const a = angle(t);
  const ca = Math.cos(a), sa = Math.sin(a);
  const pulse = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * (3 + 5 * crit));
  const bt = t - BURST;                 // time since the burst
  const bk = clamp(bt / FLY);

  // the cell plate: dim, brighter with each orb, a hard flash on the burst, then gone
  let co = n ? 0.1 + 0.07 * n + 0.12 * crit * pulse : 0.06;
  if (bt >= 0) co = lerp(0.85, 0.06, outCubic(clamp(bt / 0.7)));
  cell.material.opacity = co;
  cell.scale.setScalar(1 + (bt >= 0 ? 0.04 * (1 - clamp(bt / 0.3)) : 0.012 * crit * pulse));

  // where each orb flies to: the nearest free neighbour (up, right, down, left)
  const dirs = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  const target = [];
  if (bt >= 0) {
    const free = [0, 1, 2, 3];
    for (let i = 0; i < 4; i++) {
      const [x, y] = pos(4, i); const rx = x * ca - y * sa, ry = x * sa + y * ca;
      let best = 0, bd = -9;
      free.forEach((d, j) => { const dot = rx * dirs[d][0] + ry * dirs[d][1]; if (dot > bd) { bd = dot; best = j; } });
      target[i] = dirs[free.splice(best, 1)[0]];
    }
  }

  orbs.forEach((o, i) => {
    const born = i < 3 ? POPS[i] : FOURTH;
    const alive = t >= born && (bt < FLY + 0.05);
    o.m.visible = o.halo.visible = alive;
    if (!alive) return;
    let s = outBack(clamp((t - born) / 0.3));
    let x, y, z = 0, op = 1;
    if (bt < 0) {
      const to = pos(n, i);
      const from = i < n - 1 || n === 1 ? (n > 1 ? pos(n - 1, i) : to) : to;
      const lx = lerp(from[0], to[0], k), ly = lerp(from[1], to[1], k);
      x = lx * ca - ly * sa; y = lx * sa + ly * ca;
      // shake at critical mass, harder as it nears the burst
      const j = 0.035 * crit + 0.06 * inCubic(crit);
      x += j * Math.sin(t * 61 + i * 2.1); y += j * Math.sin(t * 53 + i * 1.7 + 1);
      if (i === 3) z = lerp(1.6, 0, outCubic(clamp((t - FOURTH) / 0.16))); // dropped in from above
    } else {
      const [x0, y0] = pos(4, i);
      const sx = x0 * ca - y0 * sa, sy = x0 * sa + y0 * ca;
      const e = outCubic(bk);
      x = lerp(sx, target[i][0] * 1.42, e); y = lerp(sy, target[i][1] * 1.42, e);
      s = lerp(1.08, 0.62, e);
      op = 1 - clamp((bt - FLY * 0.4) / (FLY * 0.5));
    }
    o.m.position.set(x, y, z);
    o.m.scale.setScalar(Math.max(0.001, s));
    o.m.rotation.x = i * 1.3 + t * (1.1 + i * 0.2) * (1 + crit);
    o.m.rotation.y = i * 2.1 + t * (0.8 + i * 0.25) * (1 + crit);
    o.mat.opacity = op;
    o.mat.emissiveIntensity = 0.34 + 0.3 * crit * pulse + (bt >= 0 ? 0.6 * (1 - bk) : 0);
    o.halo.position.set(x, y, z - 0.55);
    o.halo.scale.setScalar(R * 3.4 * Math.max(0.001, s) * (1 + 0.15 * crit * pulse));
    o.halo.material.opacity = 0.75 * op;
  });

  // flash, ring and sparks on the burst
  const fk = clamp(bt / 0.28);
  flash.visible = bt >= 0 && fk < 1;
  flash.scale.setScalar(lerp(0.8, 4.2, outCubic(fk)));
  flash.material.opacity = bt >= 0 ? 0.95 * (1 - fk) : 0;
  const rk = clamp(bt / 0.5);
  ring.visible = bt >= 0 && rk < 1;
  ring.scale.setScalar(lerp(0.35, 1.55, outCubic(rk)));
  ring.material.opacity = bt >= 0 ? 0.85 * (1 - rk) * (1 - rk) : 0;
  sparks.forEach((p) => {
    const sk = clamp(bt / 0.6);
    p.s.visible = bt >= 0 && sk < 1;
    const d = p.d * outCubic(sk);
    p.s.position.set(Math.cos(p.a) * d, Math.sin(p.a) * d, 0.5);
    p.s.scale.setScalar(p.z * 4 * (1 - sk * 0.6));
    p.s.material.opacity = bt >= 0 ? 1 - sk : 0;
  });

  renderer.render(sc, cam);
};
window.__orbs = { PERIOD, frames: Math.round(PERIOD * ${FPS}), still: 1.5, burst: BURST };
`;

const esbuild = require('esbuild');
const js = (
  await esbuild.build({
    stdin: { contents: scene, resolveDir: ROOT, loader: 'ts' },
    bundle: true,
    format: 'iife',
    write: false,
    minify: true,
    target: 'es2022',
  })
).outputFiles[0].text;
fs.writeFileSync(path.join(TMP, 'orbs.js'), js);
fs.writeFileSync(
  path.join(TMP, 'orbs.html'),
  `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:transparent}#stage{position:absolute;inset:0}</style></head><body><div id="stage"></div><script src="orbs.js"></script></body></html>`
);

const { puppeteer, CHROME, ffmpeg } = require('../trailer/lib/deps');
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'],
});
const p = await browser.newPage();
p.on('pageerror', (e) => console.error('page:', e.message));
p.on('console', (m) => m.type() === 'error' && console.error('console:', m.text()));
await p.setViewport({ width: W, height: H, deviceScaleFactor: 2 });
await p.goto('file:///' + path.join(TMP, 'orbs.html').replace(/\\/g, '/'));
await p.waitForFunction(() => window.__orbs);
const info = await p.evaluate(() => window.__orbs);
console.log(`loop ${info.PERIOD} s, ${info.frames} frames`);

const shot = () => p.screenshot({ type: 'png', omitBackground: true });
for (let f = 0; f < info.frames; f++) {
  await p.evaluate((t) => window.renderAt(t), f / FPS);
  fs.writeFileSync(path.join(TMP, `f${String(f).padStart(3, '0')}.png`), await shot());
}
await p.evaluate((t) => window.renderAt(t), info.still);
await p.screenshot({ path: path.join(PUB, 'ranked-orbs.webp'), type: 'webp', quality: 86, omitBackground: true });

const out = path.join(PUB, 'ranked-orbs-loop.webp');
const ff = spawn(
  ffmpeg,
  ['-y', '-framerate', String(FPS), '-i', path.join(TMP, 'f%03d.png'), '-c:v', 'libwebp_anim', '-lossless', '0', '-quality', '66',
    '-compression_level', '6', '-loop', '0', '-pix_fmt', 'yuva420p', '-an', out],
  { stdio: ['ignore', 'ignore', 'pipe'] }
);
let fferr = '';
ff.stderr.on('data', (d) => (fferr += d));
const code = await new Promise((r) => ff.on('close', r));
if (code !== 0) throw new Error('ffmpeg failed\n' + fferr.slice(-2000));

// Review sheet: frames across the loop, over the tile's own graphite.
const pick = [0.3, 0.7, 1.05, 1.5, 1.8, 1.95, 2.05, 2.2, 2.4, 2.9];
const img = (f) => `file:///${path.join(TMP, f).replace(/\\/g, '/')}`;
const cells = pick
  .map((t) => `<figure><img src="${img(`f${String(Math.round(t * FPS)).padStart(3, '0')}.png`)}"><figcaption>${t.toFixed(2)} s</figcaption></figure>`)
  .join('');
fs.writeFileSync(
  path.join(TMP, 'sheet.html'),
  `<html><body style="margin:0;background:#05070a;padding:16px;font:600 14px Consolas;color:#9aa6b6"><style>figure{display:inline-block;margin:0 10px 10px 0;text-align:center}img{width:210px;display:block;margin-bottom:4px;background:linear-gradient(160deg,#141b24,#0b0f14)}</style>${cells}</body></html>`
);
await p.setViewport({ width: 5 * 222 + 40, height: 2 * 240 + 40, deviceScaleFactor: 1 });
await p.goto(img('sheet.html'));
await p.screenshot({ path: path.join(REVIEW, 'orbs-sheet.png'), fullPage: true });
await browser.close();
const kb = (f) => (fs.statSync(path.join(PUB, f)).size / 1024).toFixed(0) + ' KB';
console.log('loop', kb('ranked-orbs-loop.webp'), '| still', kb('ranked-orbs.webp'));
