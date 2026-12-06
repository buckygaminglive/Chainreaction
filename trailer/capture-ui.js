// Records the real app's screens on a phone-sized page, frame-exact, on a virtual clock.
//   node capture-ui.js [clip ...]   -> build/clips/UI/<clip>/0000.jpg + sfx.json   (needs :5174 and :8787)
const fs = require('fs');
const path = require('path');
const { puppeteer, CHROME, BUILD } = require('./lib/deps');
const vtShim = require('./lib/vt-shim');
const FPS = 60, DT = 1000 / FPS, W = 390, H = 844, DSF = 2.5;
const MODES = JSON.parse(fs.readFileSync(path.join(BUILD, 'modes.json')));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const NAMES = ['Maya', 'Leo', 'Zoe', 'Kai', 'Ivy', 'Max', 'Ava', 'Finn', 'Luna', 'Rex'];
const GUESTS = ['NeonFox', 'LavaLlama', 'OrbitOtter', 'PixelPanda', 'TurboTiger', 'CosmicKoala'];

async function open(browser) {
    const page = await browser.newPage();
    await page.setViewport({ width: W, height: H, deviceScaleFactor: DSF, isMobile: true, hasTouch: true });
    page.on('pageerror', e => console.log('PAGE ERROR', e.message));
    await page.evaluateOnNewDocument(vtShim, 1795600000000);
    await page.evaluateOnNewDocument(names => {
        let s = 777;
        Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
        localStorage.setItem('fissile.graphics.v1', JSON.stringify({ preset: 'ultra', fps: 0, showFps: false, autoTier: 'ultra', cellColor: true }));
        localStorage.setItem('reacton.prefs.v1', JSON.stringify({ names, callsign: 'HyperGolem', players: 10, customBoard: true, customAuto: true, mode: 'classic' }));
        localStorage.setItem('fissile.nova.games', '9');
    }, NAMES);
    await page.goto('http://localhost:5174/', { waitUntil: 'load' });
    page.run = async ms => { for (let t = 0; t < ms; t += DT) { await page.evaluate(dt => __vt.advance(dt), DT); await sleep(6); } };
    await page.run(4000);
    await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.textContent.trim() === 'Maybe later').forEach(b => b.click()));
    await page.run(900);
    await page.evaluate(() => {
        window.__zero = performance.now(); window.__log = [];
        const sfx = __debug.sfx;
        for (const k of ['place', 'explode', 'capture', 'chainTick', 'combo', 'eliminate', 'win', 'buttonTap', 'turnChange']) {
            const f = sfx[k].bind(sfx);
            sfx[k] = (...a) => { window.__log.push([performance.now() - window.__zero, k, ...a]); return f(...a); };
        }
    });
    return page;
}
async function record(page, name, ms, actions = []) {
    const dir = path.join(BUILD, 'clips', 'UI', name);
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    await page.evaluate(() => { window.__zero = performance.now(); window.__log.length = 0; });
    const n = Math.round(ms / DT), done = new Set();
    for (let i = 0; i < n; i++) {
        for (const [k, [t, fn]] of actions.entries()) if (!done.has(k) && i * DT >= t - 1e-6) { done.add(k); await fn(); }
        await page.evaluate(dt => __vt.advance(dt), DT);
        const buf = await page.screenshot({ type: 'jpeg', quality: 92 });
        fs.writeFileSync(path.join(dir, String(i).padStart(4, '0') + '.jpg'), buf);
    }
    const log = await page.evaluate(() => window.__log);
    fs.writeFileSync(path.join(dir, 'sfx.json'), JSON.stringify({ frames: n, fps: FPS, log }));
    console.log('UI', name, n, 'frames');
}
const click = (page, sel) => page.evaluate(s => document.querySelector(s).click(), sel);
const guest = (code, name) => new Promise(res => { const ws = new WebSocket(`ws://localhost:8787/api/room/${code}?v=2&name=${name}`); ws.onmessage = e => { if (JSON.parse(e.data).type === 'welcome') res(ws); }; });

const CLIPS = {
    async ten(browser) {
        const page = await open(browser);
        await click(page, '#play-btn'); await page.run(600);
        await click(page, '#setup-start-btn'); await page.run(1600); await sleep(800); await page.run(800);
        const info = await page.evaluate(p => {
            const d = __debug, e = d.engine;
            if (e.rows !== p.rows || e.cols !== p.cols) return ['size', e.rows, e.cols];
            const players = e.players.map(x => ({ ...x }));
            e.loadSnapshot({ ...p.snap, players: p.snap.players.map((x, i) => ({ ...x, name: players[i].name })) });
            e.currentPlayerIndex = 9;
            d.renderer.syncToEngine();
            const q = e.legalMoves().find(m => { const c = e.getCell(m.row, m.col); return c.orbs + 1 < e.criticalMass(m.row, m.col); });
            void d.renderer.onCellTap(q.row, q.col);
            return ['ok', q];
        }, MODES.ten);
        console.log('ten', JSON.stringify(info));
        await page.run(1400);
        await record(page, 'ten', 3400, [[500, () => page.evaluate(m => { __debug.renderer.onCellTap(m.row, m.col); }, MODES.ten.move)]]);
    },
    async ranked(browser) {
        const page = await open(browser);
        await click(page, '#play-online-btn'); await page.run(900); await sleep(600); await page.run(400);
        await record(page, 'ranked', 2400, [[150, () => click(page, '#open-ranked-btn')], [1000, () => page.evaluate(() => document.querySelector('#quick-players-group [data-players="4"]').click())]]);
    },
    async lobby(browser) {
        const page = await open(browser);
        await click(page, '#play-online-btn'); await page.run(800); await sleep(800);
        await click(page, '#create-room-btn'); for (let i = 0; i < 20; i++) { await page.run(120); await sleep(60); }
        await page.evaluate(() => { __debug.net.setLobby({ mode: 'tournament', maxPlayers: 8, custom: { rows: 12, cols: 8 }, turnSeconds: 20, winsNeeded: 3 }); });
        await sleep(400); await page.run(400);
        const code = await page.evaluate(() => document.getElementById('room-code-btn').textContent);
        console.log('lobby code', code);
        const join = k => async () => { await guest(code, GUESTS[k]); await sleep(120); };
        await record(page, 'lobby', 2600, [[200, join(0)], [500, join(1)], [800, join(2)], [1100, join(3)], [1400, join(4)]]);
    },
    async champ(browser) {
        const page = await open(browser);
        await click(page, '#play-online-btn'); await page.run(800); await sleep(800);
        await click(page, '#create-room-btn'); for (let i = 0; i < 20; i++) { await page.run(120); await sleep(60); }
        await page.evaluate(() => { __debug.net.setLobby({ mode: 'tournament', boardSize: 'small', custom: null, winsNeeded: 3 }); });
        await sleep(300);
        const code = await page.evaluate(() => document.getElementById('room-code-btn').textContent);
        await guest(code, 'NeonFox'); await guest(code, 'LavaLlama'); await sleep(400); await page.run(400);
        await click(page, '#lobby-start-btn'); await sleep(600); await page.run(1500); await sleep(600); await page.run(800);
        const info = await page.evaluate(p => {
            const d = __debug, e = d.engine;
            const players = e.players.map(x => ({ ...x }));
            e.loadSnapshot({ ...p.snap, players });
            d.renderer.syncToEngine();
            d.net.onSeries({ score: [[0, 2], [1, 2], [2, 1]], game: 6, winsNeeded: 3, champion: null, nextInMs: null });
            return [e.rows, e.cols, e.players.map(x => x.id + x.name)];
        }, MODES.champWin);
        console.log('champ', JSON.stringify(info));
        await page.run(600);
        await page.evaluate(() => __debug.net.onPlayers(__debug.net.players, __debug.net.hostId));
        await page.run(200);
        await record(page, 'champ', 4200, [[200, () => page.evaluate(m => {
            __debug.net.onMove(m.row, m.col);
            __debug.net.onSeries({ score: [[0, 3], [1, 2], [2, 1]], game: 6, winsNeeded: 3, champion: 0, nextInMs: null });
        }, MODES.champWin.move)]]);
    },
};
(async () => {
    const only = process.argv.slice(2);
    for (const [k, f] of Object.entries(CLIPS)) {
        if (only.length && !only.includes(k)) continue;
        const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
        await f(browser);
        await browser.close();
    }
    process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
