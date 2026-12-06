// Records the real app on a phone-sized page: a pass-and-play Chaos game where Shade holds two
// powers, arms the Bomb, aims it, and the turn passes.  node capture-ui.js  (needs :5174)
//   -> build/clips/UI/bar/0000.jpg + sfx.json
const fs = require('fs');
const path = require('path');
const { puppeteer, CHROME, BUILD } = require('./lib/deps');
const vtShim = require('./lib/vt-shim');
const FPS = 60, DT = 1000 / FPS, W = 390, H = 844, DSF = 2.5;
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
    const page = await browser.newPage();
    await page.setViewport({ width: W, height: H, deviceScaleFactor: DSF, isMobile: true, hasTouch: true });
    page.on('pageerror', e => console.log('PAGE ERROR', e.message));
    await page.evaluateOnNewDocument(vtShim, 1795600000000);
    await page.evaluateOnNewDocument(() => {
        let s = 777;
        Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
        localStorage.setItem('fissile.graphics.v1', JSON.stringify({ preset: 'ultra', fps: 0, showFps: false, autoTier: 'ultra', cellColor: true }));
        localStorage.setItem('reacton.prefs.v1', JSON.stringify({ names: ['Volt', 'Shade'], players: 2, mode: 'chaos', boardSize: 'small', customBoard: false }));
        localStorage.setItem('fissile.nova.games', '9');
    });
    await page.goto('http://localhost:5174/', { waitUntil: 'load' });
    const run = async ms => { for (let t = 0; t < ms; t += DT) { await page.evaluate(dt => __vt.advance(dt), DT); await sleep(6); } };
    await run(4000);
    await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.textContent.trim() === 'Maybe later').forEach(b => b.click()));
    await run(900);
    await page.evaluate(() => document.querySelector('#play-btn').click()); await run(600);
    await page.evaluate(() => document.querySelector('#setup-start-btn').click()); await run(1600); await sleep(800); await run(800);
    const info = await page.evaluate(() => {
        const d = __debug, e = d.engine;
        if (!e.powers) return ['no powers', e.rows, e.cols];
        const R = e.rows, C = e.cols, set = (r, c, o, n) => { const x = e.getCell(r, c); x.owner = o; x.orbs = n; };
        // a game a few turns in: Volt (0) spread out, Shade (1) building a cluster
        const v = [[1, 1, 1], [1, 3, 2], [3, 4, 1], [5, 1, 1], [6, 3, 2], [R - 2, 2, 1], [R - 2, 4, 1], [2, 3, 1], [4, 2, 1]];
        const s = [[3, 2, 1], [3, 1, 3], [2, 2, 3], [4, 1, 2], [3, 3, 2], [5, 3, 1], [R - 3, 1, 2]];
        v.forEach(([r, c, n]) => set(r, c, 0, n)); s.forEach(([r, c, n]) => set(r, c, 1, n));
        e.hasMoved.add(0); e.hasMoved.add(1); e.currentPlayerIndex = 0;
        e.powers.held = [[1, ['bomb', 'freeze']]];
        d.renderer.syncToEngine();
        void d.onCellTapLocal(R - 2, 2);   // Volt's move hands the turn to Shade
        return ['ok', R, C, e.heldBy(1)];
    });
    console.log('setup', JSON.stringify(info));
    await run(1800);
    await page.evaluate(() => {
        window.__zero = performance.now(); window.__log = [];
        const sfx = __debug.sfx;
        for (const k of ['place', 'explode', 'capture', 'chainTick', 'combo', 'buttonTap', 'turnChange', 'powerArm', 'powerUse', 'powerEarned']) {
            const f = sfx[k].bind(sfx);
            sfx[k] = (...a) => { window.__log.push([performance.now() - window.__zero, k, ...a]); return f(...a); };
        }
    });
    const dir = path.join(BUILD, 'clips', 'UI', 'bar');
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    const acts = [
        [1250, () => page.evaluate(() => document.querySelector('#power-slots .power-card:not(.empty)').click())],
        [1950, () => page.evaluate(() => __debug.onCellTapLocal(3, 2))],
        [2450, () => page.evaluate(() => __debug.onCellTapLocal(3, 2))],
    ];
    const n = Math.round(4200 / DT), done = new Set();
    for (let i = 0; i < n; i++) {
        for (const [k, [t, fn]] of acts.entries()) if (!done.has(k) && i * DT >= t - 1e-6) { done.add(k); await fn(); }
        await page.evaluate(dt => __vt.advance(dt), DT);
        fs.writeFileSync(path.join(dir, String(i).padStart(4, '0') + '.jpg'), await page.screenshot({ type: 'jpeg', quality: 92 }));
    }
    const log = await page.evaluate(() => window.__log);
    fs.writeFileSync(path.join(dir, 'sfx.json'), JSON.stringify({ frames: n, fps: FPS, log }));
    console.log('UI bar', n, 'frames', JSON.stringify(log.map(l => [Math.round(l[0]), l[1]])));
    await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
