// Records the game's own match intro and winning cinematic, frame-exact, on a virtual clock.
//   node capture-cine.js <L|P> [intro|victory ...]  -> build/clips/<L|P>/<name>/0000.jpg + sfx.json
// Runs the real app (dev server on :5174); every sound the cinematic starts is logged with its
// buffer length, so the score can play the same sounds at the same moments.
const fs = require('fs');
const path = require('path');
const { puppeteer, CHROME, BUILD } = require('./lib/deps');
const vtShim = require('../lib/vt-shim');
const FPS = 60, DT = 1000 / FPS, sleep = ms => new Promise(r => setTimeout(r, ms));

const JOBS = { intro: { secs: 6.2 }, victory: { secs: 21 } };

(async () => {
    const [ori = 'P', ...only] = process.argv.slice(2);
    const W = ori === 'L' ? 960 : 540, H = ori === 'L' ? 540 : 960, DPR = 8 / 3; // 2560x1440 / 1440x2560
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 120000,
        args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
    for (const [name, job] of Object.entries(JOBS)) {
        if (only.length && !only.includes(name)) continue;
        const t0 = Date.now();
        const p = await browser.newPage();
        await p.setViewport({ width: W, height: H, deviceScaleFactor: DPR, isMobile: ori === 'P', hasTouch: ori === 'P' });
        p.on('pageerror', e => console.log(name, 'PAGE ERROR', e.message));
        await p.evaluateOnNewDocument(vtShim, 1795600000000);
        await p.evaluateOnNewDocument(() => {
            let s = 777; Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
            localStorage.setItem('fissile.graphics.v1', JSON.stringify({ preset: 'ultra', fps: 0, showFps: false, autoTier: 'ultra', cellColor: true }));
            localStorage.setItem('reacton.prefs.v1', JSON.stringify({ names: ['Volt', 'Shade'], players: 2, mode: 'classic', boardSize: 'small', motion: 'full' }));
            localStorage.setItem('fissile.nova.games', '9'); localStorage.setItem('fissile.nova.welcomed', '1');
            // log every sound the page starts: [ms, buffer seconds, looped]
            window.__snd = [];
            const st = AudioBufferSourceNode.prototype.start;
            AudioBufferSourceNode.prototype.start = function (...a) { if (this.buffer) window.__snd.push([performance.now() - (window.__zero || 0), +this.buffer.duration.toFixed(3), this.loop]); return st.apply(this, a); };
        });
        await p.goto('http://localhost:5174/', { waitUntil: 'load' });
        await p.addStyleTag({ content: '.mi-skip,.mi-caption{opacity:0!important;visibility:hidden!important}' });
        const run = async ms => { for (let t = 0; t < ms; t += DT) { await p.evaluate(dt => __vt.advance(dt), DT); await sleep(2); } };
        await run(3000);
        await p.evaluate(() => [...document.querySelectorAll('button')].filter(b => /Maybe later|Not now|Skip/.test(b.textContent.trim())).forEach(b => b.click()));
        await run(600);
        await p.click('#play-btn'); await run(500);
        const capture = async (secs) => {
            const dir = path.join(BUILD, 'clips', ori, name);
            fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
            await p.evaluate(() => { window.__zero = performance.now(); window.__snd = []; });
            const n = Math.round(secs * FPS);
            for (let i = 0; i < n; i++) {
                if (i) await p.evaluate(dt => __vt.advance(dt), DT);
                await p.screenshot({ path: path.join(dir, String(i).padStart(4, '0') + '.jpg'), type: 'jpeg', quality: 92 });
            }
            const snd = await p.evaluate(() => window.__snd);
            fs.writeFileSync(path.join(dir, 'sfx.json'), JSON.stringify({ frames: n, fps: FPS, log: [], snd }));
            console.log(ori, name, n, 'frames', ((Date.now() - t0) / 1000).toFixed(0) + 's', 'sounds', JSON.stringify(snd));
        };
        if (name === 'intro') {
            await p.click('#setup-start-btn');
            await capture(job.secs);
        } else {
            await p.click('#setup-start-btn'); await run(400);
            await p.evaluate(() => document.querySelector('.mi-skip')?.click()); await run(3500);
            await p.evaluate(() => window.__fissileWin(0));
            await capture(job.secs);
        }
        await p.close();
    }
    await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
