// Renders the home screen's reactor film: src/render3d/HomeReactor.ts in its offline cinematic mode
// (bloom, dense geometry, every motion snapped to one period), captured frame by frame and encoded
// as a seamless looping MP4. The app plays the file instead of running WebGL on the home screen.
//   node scripts/render-home-film.mjs
//   FILM=wide node scripts/render-home-film.mjs   -> the landscape cut for tablets
//      (home-reactor-wide.mp4 1280x800, -wide poster and still; same loop and beats)
//   -> public/ui/home-reactor.mp4         the loop (720x1060, 30 fps, no audio)
//      public/ui/home-reactor-poster.webp frame 0, shown until the video can play
//      public/ui/home-reactor-still.webp  the chain at its peak, for reduced motion
//      src/ui/homeFilm.ts                 the film's beats, so the readout can follow it
//      store-assets/ui-concepts/home-v2/film-sheet.png  frames for review
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public', 'ui');
const REVIEW = path.join(ROOT, 'store-assets', 'ui-concepts', 'home-v2');
const TMP = path.join(REVIEW, 'film-tmp');
fs.mkdirSync(TMP, { recursive: true });
const FPS = 30;
const WIDE = process.env.FILM === 'wide';
const W = WIDE ? 640 : 360; // CSS px; captured at 2x
const H = WIDE ? 400 : 530;
const SUFFIX = WIDE ? '-wide' : '';

const esbuild = require('esbuild');
const js = (
  await esbuild.build({
    stdin: {
      contents: `import { HomeReactor } from './src/render3d/HomeReactor';
        const L = HomeReactor.firstCycleLength();
        const frames = Math.floor(L * ${FPS});
        window.__film = { frames, period: frames / ${FPS}, timeline: HomeReactor.timeline() };
        window.__reactor = new HomeReactor({ cinematic: true, period: frames / ${FPS}, lift: 0.03 });
        window.__ready = window.__reactor.mount(document.getElementById('stage')).then(() => window.__reactor.setPaused(true));`,
      resolveDir: ROOT,
      loader: 'ts',
    },
    bundle: true,
    format: 'iife',
    write: false,
    minify: true,
    target: 'es2022',
  })
).outputFiles[0].text;
fs.writeFileSync(path.join(TMP, 'film.js'), js);
fs.writeFileSync(
  path.join(TMP, 'film.html'),
  `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:#07090c}#stage{position:absolute;inset:0}</style></head><body><div id="stage"></div><script src="film.js"></script></body></html>`
);

const { puppeteer, CHROME, ffmpeg } = require('../trailer/lib/deps');
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'],
});
const p = await browser.newPage();
p.on('pageerror', (e) => console.error('page:', e.message));
await p.setViewport({ width: W, height: H, deviceScaleFactor: 2 });
await p.goto('file:///' + path.join(TMP, 'film.html').replace(/\\/g, '/'));
await p.evaluate(() => window.__ready);
const film = await p.evaluate(() => window.__film);
console.log(`loop ${film.period.toFixed(3)} s, ${film.frames} frames`);

const mp4 = path.join(PUB, `home-reactor${SUFFIX}.mp4`);
const ff = spawn(
  ffmpeg,
  ['-y', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-profile:v', 'high', '-level', '4.0',
    '-pix_fmt', 'yuv420p', '-crf', '22', '-preset', 'veryslow', '-tune', 'film', '-g', String(FPS * 2), '-movflags', '+faststart', '-an', mp4],
  { stdio: ['pipe', 'ignore', 'pipe'] }
);
let fferr = '';
ff.stderr.on('data', (d) => (fferr += d));
const peakT = film.timeline.waves[Math.min(film.timeline.waves.length - 1, 3)].start + 0.18;
const sheetTimes = [0.6, 1.6, 2.3, peakT, film.timeline.end + 0.4, film.period - 0.4];
for (let f = 0; f < film.frames; f++) {
  const t = f / FPS;
  await p.evaluate((t) => window.__reactor.renderAt(t), t);
  const buf = await p.screenshot({ type: 'png' });
  if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
  if (f === 0) await p.screenshot({ path: path.join(PUB, `home-reactor-poster${SUFFIX}.webp`), type: 'webp', quality: 82 });
  sheetTimes.forEach((st, i) => {
    if (Math.abs(st - t) < 0.5 / FPS) fs.writeFileSync(path.join(TMP, `s${i}.png`), buf);
  });
}
// Reduced motion gets one still at the height of the chain.
await p.evaluate((t) => window.__reactor.renderAt(t), peakT);
await p.screenshot({ path: path.join(PUB, `home-reactor-still${SUFFIX}.webp`), type: 'webp', quality: 82 });
// Seam check: the frame after the last should be frame 0 again.
await p.evaluate((t) => window.__reactor.renderAt(t), film.period);
fs.writeFileSync(path.join(TMP, 'seam.png'), await p.screenshot({ type: 'png' }));
ff.stdin.end();
const code = await new Promise((r) => ff.on('close', r));
if (code !== 0) throw new Error('ffmpeg failed\n' + fferr.slice(-2000));

if (WIDE) {
  // Same scene and timeline as the portrait film, so the beats file stands.
  await browser.close();
  console.log('wide film written');
  process.exit(0);
}
// The beats, for the readout over the film.
const tl = film.timeline;
fs.writeFileSync(
  path.join(ROOT, 'src', 'ui', 'homeFilm.ts'),
  `// Generated by scripts/render-home-film.mjs — do not edit. The beats of public/ui/home-reactor.mp4,
// so the home screen's readout can follow the film without rendering anything.
export const HOME_FILM = {
  /** Seconds in one loop of the video. */
  period: ${film.period.toFixed(4)},
  /** The core gains its first, second and third orb. */
  charge: [${tl.charge.join(', ')}] as const,
  /** The fourth orb lands and the core goes. */
  tap: ${tl.tap},
  /** Each wave of bursts, with the running chain count once it has gone. */
  waves: [
${tl.waves.map((w) => `    { start: ${w.start}, chain: ${w.chain} },`).join('\n')}
  ] as const,
  /** The last orb has landed: the board is taken. */
  end: ${tl.end},
};
`
);

// Review sheet: the beats side by side, then frame 0 against the seam frame.
const img = (f) => `file:///${path.join(TMP, f).replace(/\\/g, '/')}`;
const cells = sheetTimes.map((t, i) => `<figure><img src="${img(`s${i}.png`)}"><figcaption>${t.toFixed(2)} s</figcaption></figure>`).join('');
fs.writeFileSync(
  path.join(TMP, 'sheet.html'),
  `<html><body style="margin:0;background:#05070a;padding:20px;font:600 16px Consolas;color:#9aa6b6"><style>figure{display:inline-block;margin:0 12px 12px 0;text-align:center}img{width:300px;display:block;margin-bottom:6px}</style>${cells}<br><figure><img src="${img('../../../../public/ui/home-reactor-poster.webp')}"><figcaption>frame 0</figcaption></figure><figure><img src="${img('seam.png')}"><figcaption>t = period (seam)</figcaption></figure></body></html>`
);
await p.setViewport({ width: 6 * 312 + 40, height: 2 * 500 + 80, deviceScaleFactor: 1 });
await p.goto(img('sheet.html'));
await p.screenshot({ path: path.join(REVIEW, 'film-sheet.png'), fullPage: true });
await browser.close();
const kb = (f) => (fs.statSync(path.join(PUB, f)).size / 1024).toFixed(0) + ' KB';
console.log('mp4', kb('home-reactor.mp4'), '| poster', kb('home-reactor-poster.webp'), '| still', kb('home-reactor-still.webp'));
