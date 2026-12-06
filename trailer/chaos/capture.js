// Records the real game renderer playing each power, frame-exact, on a virtual clock.
//   node capture.js <L|P> [clip ...]   -> build/clips/<L|P>/<clip>/0000.jpg + sfx.json
// Needs the game's dev server on :5174. Board, rules, powers, orbs and effects are the game's own
// modules (setups.js only places orbs); the camera crop (setViewOffset) is ours, for close-ups.
const fs = require('fs');
const path = require('path');
const { puppeteer, CHROME, BUILD } = require('./lib/deps');
const vtShim = require('./lib/vt-shim');
const SET = require('./setups');
const FPS = 60, DT = 1000 / FPS;

(async () => {
    const [ori = 'L', ...only] = process.argv.slice(2);
    const W = ori === 'L' ? 1920 : 1080, H = ori === 'L' ? 1080 : 1920;
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', `--window-size=${W},${H}`] });
    for (const [name, clip] of Object.entries(SET.S)) {
        if (only.length && !only.includes(name)) continue;
        const t0 = Date.now();
        const page = await browser.newPage();
        await page.setViewport({ width: W, height: H, deviceScaleFactor: 4 / 3 });
        page.on('pageerror', e => console.log(name, 'PAGE ERROR', e.message));
        page.on('console', m => { if (m.type() === 'error') console.log(name, 'CONSOLE', m.text()); });
        await page.evaluateOnNewDocument(vtShim, 1795600000000);
        await page.evaluateOnNewDocument(() => {
            let s = 12345;
            Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
            localStorage.setItem('fissile.graphics.v1', JSON.stringify({ preset: 'ultra', fps: 0, showFps: false, autoTier: 'ultra', cellColor: true }));
        });
        await page.goto('http://localhost:5174/privacy.html', { waitUntil: 'load' });
        await page.addScriptTag({ content: fs.readFileSync(path.join(__dirname, 'setups.js'), 'utf8') });
        await page.evaluate(async (name, W, H, ori) => {
            document.head.innerHTML = ''; document.body.innerHTML = '';
            document.body.style.cssText = 'margin:0;background:#07090c;overflow:hidden';
            const host = document.createElement('div');
            host.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px`;
            document.body.appendChild(host);
            const [{ ThreeRenderer }, { GameEngine }, { PLAYER_THEMES }] = await Promise.all([
                import('/src/render3d/ThreeRenderer.ts'), import('/src/game/GameEngine.ts'), import('/src/render/theme.ts')]);
            const b = SETUPS.build(name, PLAYER_THEMES);
            const e = new GameEngine({ rows: b.rows, cols: b.cols, players: b.players, powers: { seed: b.powers.seed } });
            for (const [r, c, o, n] of b.cells) { const x = e.getCell(r, c); x.owner = o; x.orbs = n; }
            e.powers = b.powers; b.players.forEach(p => e.hasMoved.add(p.id)); e.currentPlayerIndex = 0;
            const colorOf = id => { const c = e.players.find(x => x.id === id)?.color; return PLAYER_THEMES.find(t => t.base === c) || PLAYER_THEMES[id]; };
            const r = new ThreeRenderer(e, colorOf);
            await r.init(host);
            r.setTurned(ori === 'L');
            r.syncToEngine();
            r.setTurnColor(colorOf(e.currentPlayer().id).base, true);
            const log = [];
            const now = () => performance.now() - (window.__zero || 0);
            const play = (res, mover, quiet) => r.playEvents(res.events,
                ev => {
                    if (ev.type === 'place' && res.chain === 0) log.push([now(), 'place', ev.orbs / Math.max(1, e.criticalMass(ev.row, ev.col))]);
                    if (ev.type === 'usePower') log.push([now(), 'powerUse', ev.power]);
                    if (ev.type === 'power') log.push([now(), 'powerEarned', ev.power]);
                    if (ev.type === 'skip') log.push([now(), 'turnSkipped', ev.player]);
                    if (ev.type === 'eliminate') log.push([now(), 'eliminate']);
                    if (ev.type === 'win') log.push([now(), 'win', ev.player]);
                },
                quiet ? undefined : (depth, _c, cap) => { if (cap > 0) log.push([now(), 'capture']); log.push([now(), 'chain', depth, mover]); },
                (wave, cells) => log.push([now(), 'explode', quiet ? Math.max(.2, .8 - (wave - quiet) * .05) : 1, wave, cells]));
            window.__act = a => {
                if (a[1] === 'tap' && a[4] !== undefined) e.currentPlayerIndex = a[4];
                const mover = e.currentPlayer().id;
                const res = a[1] === 'tap' ? e.applyMove(a[2], a[3]) : a.length > 3 ? e.usePower(a[2], a[3], a[4]) : e.usePower(a[2]);
                log.push([now(), 'act', a[1], a[2], res.chain]);
                play(res, mover).then(() => {
                    r.setTurnColor(colorOf(e.gameOver ? e.winner : e.currentPlayer().id).base);
                    // the game lets a winning reaction roll on (startAfterglow in main.ts)
                    if (res.gameOver && res.winner !== null) {
                        const g = new GameEngine({ rows: b.rows, cols: b.cols, players: e.players });
                        g.loadSnapshot(e.getSnapshot());
                        play({ events: g.continueReaction(mover, res.chain, 8), chain: 1 }, mover, res.chain);
                    }
                });
                return res.chain;
            };
            window.__log = log; window.__r = r; window.__e = e;
            const V = r.camera.position.constructor;
            window.__cam = (zoom, row, col) => {
                const cam = r.camera;
                cam.clearViewOffset(); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
                let x = .5, y = .5;
                if (row !== null) { const v = new V().copy(r.cellPos(row, col)).project(cam); x = (v.x + 1) / 2; y = (1 - v.y) / 2; }
                return [x, y];
            };
        }, name, W, H, ori);
        for (let i = 0; i < 20; i++) { await page.evaluate(dt => __vt.advance(dt), DT); await new Promise(r => setTimeout(r, 15)); }
        await page.evaluate(() => { window.__zero = performance.now(); });
        const dir = path.join(BUILD, 'clips', ori, name);
        fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
        const ease = k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        const out = k => 1 - Math.pow(1 - k, 4);
        const camAt = ms => {
            const K = clip.cam; let a = K[0], b = K[K.length - 1];
            for (let i = 0; i < K.length - 1; i++) if (ms >= K[i][0] && ms <= K[i + 1][0]) { a = K[i]; b = K[i + 1]; break; }
            const u = Math.max(0, Math.min(1, (ms - a[0]) / Math.max(1, b[0] - a[0])));
            const k = (b[0] - a[0] <= 1600 && a[1] - b[1] > 1) ? out(u) : ease(u);
            return { a, b, k };
        };
        const n = Math.round(clip.dur / DT);
        const done = new Set();
        for (let i = 0; i < n; i++) {
            const ms = i * DT;
            const acts = clip.acts.map((x, k) => [x, k]).filter(([x, k]) => !done.has(k) && ms >= x[0] - 1e-6);
            const { a, b, k } = camAt(ms);
            const url = await page.evaluate(async (acts, a, b, k, dt, first) => {
                for (const [x] of acts) window.__act(x);
                const cam = window.__r.camera, W = innerWidth, H = innerHeight;
                const pa = __cam(a[1], a[2], a[3]), pb = __cam(b[1], b[2], b[3]);
                const z = Math.max(1, a[1] * Math.pow(b[1] / a[1], k));
                const q = a[1] === b[1] ? k : (1 / z - 1 / a[1]) / (1 / b[1] - 1 / a[1]);
                const cx = pa[0] + (pb[0] - pa[0]) * q, cy = pa[1] + (pb[1] - pa[1]) * q;
                const w = W / z, h = H / z, cl = (v, hi) => Math.max(0, Math.min(hi, v));
                cam.setViewOffset(W, H, cl(cx * W - w / 2, W - w), cl(cy * H - h / 2, H - h), w, h);
                __vt.advance(first ? 0.0001 : dt);
                const url = window.__r.renderer.domElement.toDataURL('image/jpeg', .93);
                await new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
                return url;
            }, acts, a, b, k, DT, i === 0);
            acts.forEach(([, k]) => done.add(k));
            fs.writeFileSync(path.join(dir, String(i).padStart(4, '0') + '.jpg'), Buffer.from(url.slice(23), 'base64'));
        }
        const log = await page.evaluate(() => window.__log);
        fs.writeFileSync(path.join(dir, 'sfx.json'), JSON.stringify({ frames: n, fps: FPS, log }));
        const kinds = {}; for (const l of log) kinds[l[1]] = (kinds[l[1]] || 0) + 1;
        console.log(ori, name, n, 'frames', ((Date.now() - t0) / 1000).toFixed(1) + 's', JSON.stringify(kinds), 'last', (log.at(-1)?.[0] || 0).toFixed(0));
        await page.close();
    }
    await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
