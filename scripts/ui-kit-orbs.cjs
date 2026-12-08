// The 3D game pieces for the UI kit, taken from the real renderer on a transparent page: every player colour
// with 1, 2 and 3 orbs, on its tile and as orbs alone, plus the empty tile. Needs the dev server (:5173).
//   node scripts/ui-kit-orbs.cjs  -> store-assets/ui-kit/07-game-pieces/
const fs = require('fs');
const path = require('path');
const { puppeteer, CHROME } = require('../trailer/lib/deps');
const OUT = path.join(__dirname, '..', 'store-assets', 'ui-kit', '07-game-pieces');
const URL = process.env.GAME_URL || 'http://localhost:5173/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const THEMES = ['caesium', 'strontium', 'barium', 'sodium', 'potassium', 'copper', 'lithium', 'calcium', 'indium', 'thallium'];

(async () => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 120000,
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--mute-audio'] });
  const p = await browser.newPage();
  await p.setViewport({ width: 540, height: 960, deviceScaleFactor: 4, isMobile: true, hasTouch: true });
  p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await p.evaluateOnNewDocument(() => {
    localStorage.setItem('fissile.graphics.v1', JSON.stringify({ preset: 'ultra', fps: 0, showFps: false, autoTier: 'ultra', autoRev: 2, cellColor: true }));
    localStorage.setItem('reacton.prefs.v1', JSON.stringify({ names: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'], players: 10, mode: 'classic', boardSize: 'large', motion: 'full' }));
    localStorage.setItem('fissile.nova.games', '9'); localStorage.setItem('fissile.nova.welcomed', '1');
  });
  await p.goto(URL, { waitUntil: 'load' });
  await sleep(2500);
  await p.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /Maybe later|Not now|Skip/.test(b.textContent.trim())).forEach((b) => b.click()));
  await sleep(500);
  await p.click('#play-btn'); await sleep(700);
  await p.click('#setup-start-btn'); await sleep(1500);
  await p.evaluate(() => document.querySelector('.mi-skip')?.click());
  for (let i = 0; i < 40 && !(await p.evaluate(() => !!window.__debug?.engine)); i++) await sleep(250);
  await sleep(3000);
  // only the WebGL canvas, on transparency
  await p.addStyleTag({ content: '*{visibility:hidden!important;background:transparent!important;box-shadow:none!important}canvas{visibility:visible!important}html,body{background:transparent!important}' });
  const info = await p.evaluate(() => { const e = window.__debug.engine; return { R: e.rows, C: e.cols, P: e.players.length }; });
  console.log('board', info);
  // checkerboard of interior cells, so no piece's glow spills into a neighbour's crop
  const slots = [];
  for (let r = 1; r < info.R - 1; r++) for (let c = 1; c < info.C - 1; c++) if ((r + c) % 2 === 0) slots.push([r, c]);
  const items = [];
  for (let k = 0; k < Math.min(info.P, THEMES.length); k++) for (const n of [1, 2, 3]) items.push([k, n]);
  fs.mkdirSync(path.join(OUT, 'on-tile'), { recursive: true }); fs.mkdirSync(path.join(OUT, 'orbs-only'), { recursive: true });
  let first = true;
  // on tiles: a checkerboard of pieces per shot. Orbs alone: one piece per shot in the middle of an empty
  // board, so nothing else's glow is in the crop. Last, the empty board for the bare tile.
  const mid = [Math.floor(info.R / 2), Math.floor(info.C / 2)];
  const shots = [];
  for (let b = 0; b < items.length; b += slots.length) shots.push(['on-tile', items.slice(b, b + slots.length).map((it, i) => [...it, ...slots[i]])]);
  for (const it of items) shots.push(['orbs-only', [[...it, ...mid]]]);
  shots.push(['empty', []]);
  for (const [mode, batch] of shots) {
    {
      const rects = await p.evaluate((batch, mode, first, mid) => {
        const { engine: e, renderer: r } = window.__debug;
        for (let y = 0; y < e.rows; y++) for (let x = 0; x < e.cols; x++) { const c = e.getCell(y, x); c.owner = null; c.orbs = 0; }
        for (const [k, n, y, x] of batch) { const c = e.getCell(y, x); c.owner = e.players[k].id; c.orbs = n; }
        r.syncToEngine();
        const keep = new Set();
        for (const row of r.cells) for (const cv of row) cv.orbGroup.traverse((o) => keep.add(o));
        const solo = mode === 'orbs-only';
        r.boardGroup.traverse((o) => { if (o === r.boardGroup || !o.isMesh && !o.isLine && !o.isLineSegments && !o.isPoints) return; if (!keep.has(o)) { if (o.userData.__vis === undefined) o.userData.__vis = o.visible; o.visible = solo ? false : o.userData.__vis; } });
        if (r.lastMove) r.lastMove.visible = false; if (r.hint) r.hint.visible = false; r.fxGroup.visible = false;
        if (solo || mode === 'empty') for (const row of r.cells) for (const cv of row) { cv.halo.visible = false; cv.criticalRing.visible = false; }
        const canvas = r.renderer.domElement.getBoundingClientRect();
        const rect = (y, x) => {
          const tile = r.cells[y][x].tile, pts = [];
          for (const [dx, dz] of [[-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5]]) for (const dy of [0, .5]) {
            const v = tile.position.clone(); v.x += dx; v.z += dz; v.y = dy; tile.parent.localToWorld(v); v.project(r.camera);
            pts.push([canvas.left + (v.x + 1) / 2 * canvas.width, canvas.top + (1 - v.y) / 2 * canvas.height]);
          }
          const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
          return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
        };
        const out = batch.map(([k, n, y, x]) => ({ k, n, ...rect(y, x) }));
        // an empty tile, for the neutral board
        if (mode === 'empty') out.push({ empty: true, ...rect(...mid) });
        return out;
      }, batch, mode, first, mid);
      await sleep(mode === 'on-tile' ? 1600 : mode === 'empty' ? 3000 : 900);
      for (const q of rects) {
        // orbs alone keep their whole glow; neighbours are two cells away on the checkerboard
        const pad = mode === 'orbs-only' ? .6 : .06;
        const clip = { x: q.x - q.w * pad, y: q.y - q.h * pad, width: q.w * (1 + 2 * pad), height: q.h * (1 + 2 * pad) };
        const name = q.empty ? 'empty-tile.png' : `${THEMES[q.k]}-${q.n}-orb${q.n > 1 ? 's' : ''}.png`;
        await p.screenshot({ path: path.join(OUT, q.empty ? '' : mode, name), clip, omitBackground: true });
      }
      if (first && mode === 'on-tile') { await p.screenshot({ path: path.join(OUT, 'board-reference.png'), omitBackground: true }); first = false; }
    }
  }
  // orbs alone: trim to the glow, leaving a little air
  const sharp = require('sharp');
  const dirO = path.join(OUT, 'orbs-only');
  for (const f of fs.readdirSync(dirO)) {
    const file = path.join(dirO, f), buf = await sharp(file).trim({ threshold: 1 }).toBuffer({ resolveWithObject: true });
    const m = Math.round(Math.max(buf.info.width, buf.info.height) * .08);
    await sharp(buf.data).extend({ top: m, bottom: m, left: m, right: m, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toFile(file + '.tmp');
    fs.renameSync(file + '.tmp', file);
  }
  console.log('pieces', items.length);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
