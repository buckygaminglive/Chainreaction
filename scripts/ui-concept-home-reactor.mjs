// Concept A v2 for the home screen: the menu over a live 3D reactor (src/render3d/HomeReactor.ts,
// the same module the app would mount). Bundles the module with esbuild, lays the menu over it and
// captures it frame by frame (renderAt(t) is pure in t, so every frame is exact).
//   node scripts/ui-concept-home-reactor.mjs [seconds=9] [fps=30]
//   -> store-assets/ui-concepts/home-v2/  home-A2-reactor.mp4, stills, _frames.png
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as L from 'lucide';
import { crewSvg } from '../src/art/crew.ts';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'store-assets', 'ui-concepts', 'home-v2');
fs.mkdirSync(OUT, { recursive: true });
const SECONDS = +(process.argv[2] ?? 9);
const FPS = +(process.argv[3] ?? 30);

// ---- bundle the real module ----
const esbuild = require('esbuild');
const bundle = await esbuild.build({
  stdin: {
    contents: `import { HomeReactor } from './src/render3d/HomeReactor';
      window.__cycle = HomeReactor.firstCycleLength();
      window.__reactor = new HomeReactor({ onReadout: (r) => window.__readout && window.__readout(r) });
      window.__ready = window.__reactor.mount(document.getElementById('stage')).then(() => window.__reactor.setPaused(true));`,
    resolveDir: ROOT,
    loader: 'ts',
  },
  bundle: true,
  format: 'iife',
  write: false,
  minify: true,
  target: 'es2022',
});
fs.writeFileSync(path.join(OUT, 'reactor.js'), bundle.outputFiles[0].text);

// ---- the menu ----
const svgUri = (s) => 'data:image/svg+xml;base64,' + Buffer.from(s).toString('base64');
const ic = (name, extra = '') => {
  const body = L[name].map(([t, a]) => `<${t} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
  return `<svg class="ic" ${extra} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
};

const css = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:412px;height:915px;overflow:hidden;background:#07090c;color:#e8edf4;font-family:Roboto,'Segoe UI',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
#stage{position:absolute;inset:0}
.ui{position:absolute;inset:0;z-index:2;pointer-events:none}
.ic{width:20px;height:20px;flex:none}
.d{font-family:'Bahnschrift Condensed','Bahnschrift','Roboto Condensed',sans-serif;font-weight:700;text-transform:uppercase}
.m{font-family:Consolas,ui-monospace,monospace}
/* legibility: a vignette at the top and a floor of dark under the menu */
.scrim{position:absolute;inset:0;background:
  linear-gradient(180deg,rgba(7,9,12,.92) 0,rgba(7,9,12,.6) 150px,rgba(7,9,12,0) 230px),
  linear-gradient(0deg,#07090c 0,#07090c 300px,rgba(7,9,12,.92) 380px,rgba(7,9,12,0) 520px)}
.status{position:relative;height:30px;padding:0 22px;display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:600;color:#cfd6e0}
.status .r{display:flex;gap:6px;align-items:center}.status .r .ic{width:15px;height:15px}
.top{position:relative;display:flex;align-items:center;gap:10px;padding:8px 16px 0}
.me{display:flex;align-items:center;gap:10px;flex:1;min-width:0}
.me img{width:44px;height:44px;border-radius:50%;box-shadow:0 0 0 2px #3ad9ff}
.me .nm{font-size:15px;font-weight:600}
.me .lv{display:flex;align-items:center;gap:8px;margin-top:4px;font:600 11px Consolas,monospace;color:#3ad9ff;letter-spacing:.12em}
.me .xp{width:72px;height:3px;background:#1a2029;overflow:hidden}.me .xp i{display:block;height:100%;width:62%;background:#3ad9ff}
.ib{width:42px;height:42px;border-radius:13px;border:1px solid #232b36;background:rgba(13,17,22,.7);display:grid;place-items:center;color:#cfd6e0}

/* the reactor readout: it reports what the board is doing, frame by frame */
.hud{position:absolute;left:16px;right:16px;top:104px;display:flex;justify-content:space-between;align-items:flex-start}
.hud .k{font:600 10px Consolas,monospace;letter-spacing:.2em;color:#6f7b8b}
.pips{display:flex;gap:4px;margin-top:7px}
.pips i{width:16px;height:4px;background:#1c2530}
.pips i.on{background:#3ad9ff}
.hud.crit .pips i.on{background:#fff}
.hud .st{margin-top:7px;font:600 11px Consolas,monospace;letter-spacing:.14em;color:#9aa6b6;height:14px}
.hud.crit .st{color:#fff}
.hud.chain .st{color:#3ad9ff}
.chainv{text-align:right}
.chainv b{display:block;font-size:40px;line-height:.9;margin-top:4px;color:#e8edf4;font-variant-numeric:tabular-nums;letter-spacing:.01em}
.chainv b small{font-size:22px;color:#3ad9ff;margin-right:2px}
.hud.idle .chainv b{color:#3b4552}.hud.idle .chainv b small{color:#3b4552}

.brand{position:absolute;left:16px;right:16px;top:486px}
.word{font-size:76px;line-height:.82;letter-spacing:.005em;color:#f2f6fa}
.word span{color:#3ad9ff}
.line{margin-top:10px;font-size:14px;line-height:1.35;color:#9aa6b6;max-width:290px}

.cut{--c:14px;clip-path:polygon(var(--c) 0,100% 0,100% calc(100% - var(--c)),calc(100% - var(--c)) 100%,0 100%,0 var(--c))}
.play{position:absolute;left:16px;right:16px;top:602px;height:76px;background:#3ad9ff;color:#03141a;display:flex;align-items:center;padding:0 10px 0 20px}
.play .t{flex:1}
.play .t b{display:block;font-size:30px;line-height:1;letter-spacing:.01em}
.play .t span{display:flex;align-items:center;gap:7px;margin-top:6px;font:600 11px Consolas,monospace;letter-spacing:.06em;color:#0b4452}
.play .t span i{width:6px;height:6px;border-radius:50%;background:#03141a}
.play .go{width:54px;height:54px;background:#03141a;color:#3ad9ff;display:grid;place-items:center}
.play .go .ic{width:24px;height:24px}

.trio{position:absolute;left:16px;right:16px;top:690px;display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.q{position:relative;height:98px;padding:1px;background:linear-gradient(160deg,#2b3542,#151b23)}
.q.warm{background:linear-gradient(160deg,#6b4a12,#1d1810)}
.q .in{height:100%;background:#0d1117;padding:12px 12px 10px;display:flex;flex-direction:column}
.q .ic{width:18px;height:18px;color:#8fa0b4}
.q.warm .ic{color:#ffb020}
.q .n{margin-top:auto;font-size:17px;line-height:1;letter-spacing:.01em}
.q .s{margin-top:5px;font:500 11px Consolas,monospace;color:#7d8899}
.q.warm .s{color:#d9a24a}

.learn{position:absolute;left:0;right:0;top:806px;display:flex;justify-content:center;align-items:center;gap:8px;font:600 11px Consolas,monospace;letter-spacing:.18em;color:#6f7b8b}
.learn .ic{width:15px;height:15px;color:#3ad9ff}

.dock{position:absolute;left:10px;right:10px;bottom:12px;height:64px;border-radius:24px;background:rgba(13,17,22,.94);border:1px solid #1f2731;display:flex;align-items:center;padding:0 6px;box-shadow:0 14px 40px rgba(0,0,0,.6)}
.tab{flex:1;height:52px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;color:#7d8899;font-size:11px;font-weight:500;position:relative}
.tab.on{color:#fff;font-weight:700;border-radius:18px;background:radial-gradient(120% 100% at 50% 0%,rgba(58,217,255,.32),rgba(58,217,255,.08));box-shadow:inset 0 0 0 1px rgba(58,217,255,.45)}
.tab.on .ic{color:#9ff0ff}
.tab i.dot{position:absolute;top:8px;right:calc(50% - 15px);width:7px;height:7px;border-radius:50%;background:#ffb020}
`;

const html = `<!doctype html><html><head><meta charset="utf-8"><title>FISSILE home - reactor</title><style>${css}</style></head><body>
<div id="stage"></div>
<div class="ui">
  <div class="scrim"></div>
  <div class="status"><span>9:41</span><span class="r">${ic('Signal')}${ic('Wifi')}${ic('BatteryFull')}</span></div>
  <div class="top"><div class="me"><img src="${svgUri(crewSvg('volt', 88))}"><div><div class="nm">Volt</div><div class="lv">LEVEL 7<span class="xp"><i></i></span></div></div></div><div class="ib">${ic('Volume2')}</div><div class="ib">${ic('Settings')}</div></div>
  <div id="hud" class="hud idle">
    <div><div class="k">CORE MASS</div><div class="pips" id="pips"><i></i><i></i><i></i><i></i></div><div class="st" id="st">CHARGING</div></div>
    <div class="chainv"><div class="k">CHAIN</div><b class="d" id="chain"><small>×</small>0</b></div>
  </div>
  <div class="brand"><div class="word d">FISSILE</div><div class="line">Overload a cell. Start the chain. Take the board.</div></div>
  <div class="play d cut"><div class="t"><b>Play online</b><span class="m"><i></i>1,284 ONLINE · RANKED &amp; ROOMS</span></div><div class="go cut" style="--c:9px">${ic('ArrowRight')}</div></div>
  <div class="trio">
    <div class="q cut"><div class="in cut">${ic('Bot')}<div class="n d">Vs computer</div><div class="s">Normal</div></div></div>
    <div class="q cut"><div class="in cut">${ic('Users')}<div class="n d">Pass &amp; play</div><div class="s">2–10 players</div></div></div>
    <div class="q warm cut"><div class="in cut">${ic('Zap')}<div class="n d">Daily #325</div><div class="s">Streak 4</div></div></div>
  </div>
  <div class="learn">${ic('GraduationCap')}LEARN WITH NOVA</div>
  <nav class="dock">${[['House', 'Play'], ['Zap', 'Daily'], ['Globe', 'Online'], ['Trophy', 'Ranks'], ['User', 'Profile']]
    .map(([i, n]) => `<div class="tab${n === 'Play' ? ' on' : ''}">${ic(i)}${n === 'Daily' ? '<i class="dot"></i>' : ''}<span>${n}</span></div>`).join('')}</nav>
</div>
<script>
window.__readout = function (r) {
  var hud = document.getElementById('hud');
  var pips = document.getElementById('pips').children;
  for (var i = 0; i < 4; i++) pips[i].className = i < (r.phase === 'charge' || r.phase === 'critical' ? r.mass : 0) ? 'on' : '';
  hud.className = 'hud ' + (r.phase === 'critical' ? 'crit' : r.phase === 'chain' ? 'chain' : r.chain ? '' : 'idle');
  document.getElementById('st').textContent =
    r.phase === 'charge' ? 'CHARGING' : r.phase === 'critical' ? 'CRITICAL' : r.phase === 'chain' ? 'CHAIN REACTION' : 'BOARD TAKEN';
  document.getElementById('chain').innerHTML = '<small>×</small>' + r.chain;
};
</script>
<script src="reactor.js"></script>
</body></html>`;
const htmlPath = path.join(OUT, 'home-A2-reactor.html');
fs.writeFileSync(htmlPath, html);

// ---- capture ----
const { puppeteer, CHROME, ffmpeg } = require('../trailer/lib/deps');
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'],
});
const p = await browser.newPage();
p.on('pageerror', (e) => console.error('page:', e.message));
p.on('console', (m) => m.type() === 'error' && console.error('console:', m.text()));
await p.setViewport({ width: 412, height: 915, deviceScaleFactor: 2 });
await p.goto('file:///' + htmlPath.replace(/\\/g, '/'));
await p.evaluate(() => window.__ready);

const mp4 = path.join(OUT, 'home-A2-reactor.mp4');
const ff = spawn(ffmpeg, ['-y', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'slow', '-movflags', '+faststart', mp4], { stdio: ['pipe', 'ignore', 'inherit'] });
const STILLS = { 1.6: 'charge', 2.75: 'chain', 3.6: 'peak', 5.5: 'taken' };
const cycle = await p.evaluate(() => window.__cycle);
console.log('cycle', cycle.toFixed(2), 's');
const total = process.argv[2] ? Math.round(SECONDS * FPS) : Math.round(cycle * FPS);
for (let f = 0; f < total; f++) {
  const t = f / FPS;
  await p.evaluate((t) => window.__reactor.renderAt(t), t);
  const buf = await p.screenshot({ type: 'png' });
  if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
  for (const [st, name] of Object.entries(STILLS)) if (Math.abs(+st - t) < 0.5 / FPS) fs.writeFileSync(path.join(OUT, `still-${name}.png`), buf);
}
ff.stdin.end();
await new Promise((r) => ff.on('close', r));

// contact sheet of the stills
const sheet = `<html><body style="margin:0;background:#05070a;display:flex;gap:24px;padding:24px">${Object.values(STILLS)
  .map((n) => `<div style="text-align:center;color:#9aa6b6;font:600 18px Consolas"><img style="width:412px;display:block;margin-bottom:10px;border-radius:24px" src="file:///${path.join(OUT, `still-${n}.png`).replace(/\\/g, '/')}">${n}</div>`)
  .join('')}</body></html>`;
const sheetPath = path.join(OUT, '_sheet.html');
fs.writeFileSync(sheetPath, sheet);
await p.setViewport({ width: 412 * 4 + 24 * 5, height: 915 + 90, deviceScaleFactor: 1 });
await p.goto('file:///' + sheetPath.replace(/\\/g, '/'));
await p.screenshot({ path: path.join(OUT, '_frames.png') });
await browser.close();
console.log('done', OUT);
