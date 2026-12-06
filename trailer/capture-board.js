// Records the real game renderer, frame-exact, on a virtual clock.
//   node capture-board.js <L|P> [clip ...]   -> build/clips/<L|P>/<clip>/0000.jpg + sfx.json
// Needs the game's dev server on :5174. The board, rules, orbs and effects are the game's own modules;
// only the camera's crop (setViewOffset) is ours, for close-ups.
const fs = require('fs');
const path = require('path');
const { puppeteer, CHROME, BUILD } = require('./lib/deps');
const vtShim = require('./lib/vt-shim');
const FPS = 60, DT = 1000 / FPS;
const POS = JSON.parse(fs.readFileSync(path.join(BUILD, 'positions.json')));
const MODES = JSON.parse(fs.readFileSync(path.join(BUILD, 'modes.json')));

// camera keyframes: [ms, zoom, row, col] (row/col null = board centre). taps: [ms, row, col, seat?]
const m = p => p.move;
const CLIPS = {
    hook: { pos: POS.hook, dur: 9000, taps: [[4000, m(POS.hook).row, m(POS.hook).col]],
        cam: [[0, 3.3, m(POS.hook).row, m(POS.hook).col], [3900, 4.4, m(POS.hook).row, m(POS.hook).col], [4000, 4.4, m(POS.hook).row, m(POS.hook).col], [4900, 1.0, null, null], [9000, 1.06, null, null]] },
    overload: { build: 'overload', dur: 2400, taps: [[60, 5, 3, 0], [760, 5, 3, 0], [1500, 5, 3, 0]],
        cam: [[0, 3.0, 5, 3], [1450, 3.5, 5, 3], [2400, 2.3, 5, 3]] },
    capture: { pos: POS.capture, dur: 2500, taps: [[250, m(POS.capture).row, m(POS.capture).col]],
        cam: [[0, 2.0, m(POS.capture).row, m(POS.capture).col], [2500, 1.45, m(POS.capture).row, m(POS.capture).col]] },
    chain: { pos: POS.chain, dur: 3000, taps: [[80, m(POS.chain).row, m(POS.chain).col]],
        cam: [[0, 1.45, m(POS.chain).row, m(POS.chain).col], [3000, 1.08, null, null]] },
    board: { pos: POS.board, dur: 4200, taps: [[60, m(POS.board).row, m(POS.board).col]],
        cam: [[0, 1.3, m(POS.board).row, m(POS.board).col], [2400, 1.0, null, null], [4200, 1.05, null, null]] },
    nova: { pos: MODES.nova, dur: 5000, taps: [[600, m(MODES.nova).row, m(MODES.nova).col]],
        cam: [[0, 1.15, null, null], [5000, 1.3, null, null]] },
    final: { pos: POS.final, dur: 5200, taps: [[1600, m(POS.final).row, m(POS.final).col]],
        cam: [[0, 2.6, m(POS.final).row, m(POS.final).col], [1550, 3.4, m(POS.final).row, m(POS.final).col], [2500, 1.0, null, null], [5200, 1.07, null, null]] },
    friends: { pos: MODES.friends, dur: 19600, turnColor: true, taps: [[1400, ...MODES.friends.moves[0]], [2900, ...MODES.friends.moves[1]], [5700, ...MODES.friends.moves[2]], [10000, ...MODES.friends.moves[3]]],
        cam: [[0, 1.0, null, null], [5000, 1.0, null, null], [6400, 2.1, ...MODES.friends.moves[2]], [9950, 2.7, ...MODES.friends.moves[2]], [10850, 1.0, null, null], [19600, 1.0, null, null]] },
    endcard: { pos: POS.hook, dur: 1000, taps: [], cam: [[0, 1, null, null], [1000, 1, null, null]] },
};
for (const k of ['classic', 'blitz', 'chaos', 'power', 'team', 'tournament', 'survival']) {
    const p = MODES[k];
    CLIPS['m_' + k] = { pos: p, dur: 900, pre: 500, taps: [[480, p.move.row, p.move.col]], cam: [[0, 1.5, p.move.row, p.move.col], [900, 1.25, p.move.row, p.move.col]] };
}

(async () => {
    const [ori = 'L', ...only] = process.argv.slice(2);
    const W = ori === 'L' ? 1920 : 1080, H = ori === 'L' ? 1080 : 1920;
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', `--window-size=${W},${H}`] });
    for (const [name, clip] of Object.entries(CLIPS)) {
        if (only.length && !only.includes(name)) continue;
        const t0 = Date.now();
        const page = await browser.newPage();
        await page.setViewport({ width: W, height: H, deviceScaleFactor: 4 / 3 });
        page.on('pageerror', e => console.log(name, 'PAGE ERROR', e.message));
        await page.evaluateOnNewDocument(vtShim, 1795600000000);
        await page.evaluateOnNewDocument(() => {
            let s = 12345;
            Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
            localStorage.setItem('fissile.graphics.v1', JSON.stringify({ preset: 'ultra', fps: 0, showFps: false, autoTier: 'ultra', cellColor: true }));
        });
        await page.goto('http://localhost:5174/privacy.html', { waitUntil: 'load' });
        await page.evaluate(async (clip, W, H, ori) => {
            document.head.innerHTML = ''; document.body.innerHTML = '';
            document.body.style.cssText = 'margin:0;background:#07090c;overflow:hidden';
            const host = document.createElement('div');
            host.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px`;
            document.body.appendChild(host);
            const [{ ThreeRenderer }, { GameEngine }, { PLAYER_THEMES }] = await Promise.all([
                import('/src/render3d/ThreeRenderer.ts'), import('/src/game/GameEngine.ts'), import('/src/render/theme.ts')]);
            const th = i => PLAYER_THEMES[i];
            let e;
            if (clip.build === 'overload') {
                const players = [0, 1].map(i => ({ id: i, name: 'P', color: th(i).base, colorLight: th(i).light, isAlive: true }));
                e = new GameEngine({ rows: 11, cols: 6, players });
                const set = (r, c, o, n) => { const x = e.getCell(r, c); x.owner = o; x.orbs = n; };
                set(5, 3, 0, 1); set(4, 3, 1, 2); set(5, 2, 1, 1); set(6, 3, 1, 3); set(5, 4, 1, 2); set(4, 2, 1, 1); set(6, 4, 0, 1); set(4, 4, 0, 1); set(6, 2, 1, 1);
                e.hasMoved.add(0); e.hasMoved.add(1);
            } else {
                const p = clip.pos;
                e = new GameEngine({ rows: p.rows, cols: p.cols, players: p.snap.players, kinds: p.kinds });
                e.loadSnapshot(p.snap);
            }
            const colorOf = id => { const c = e.players.find(x => x.id === id)?.color; return PLAYER_THEMES.find(t => t.base === c) || th(id); };
            const r = new ThreeRenderer(e, colorOf);
            await r.init(host);
            r.setTurned(ori === 'L');
            r.syncToEngine();
            r.setTurnColor(colorOf(e.currentPlayer().id).base, true);
            const log = [];
            const now = () => performance.now() - (window.__zero || 0);
            window.__tap = (row, col, seat) => {
                if (seat !== undefined) e.currentPlayerIndex = seat;
                const mover = e.currentPlayer().id;
                // the same press the game gives the tile under a finger
                const res = e.applyMove(row, col);
                const done = r.playEvents(res.events,
                    ev => { if (ev.type === 'place' && res.chain === 0) log.push([now(), 'place', ev.orbs / Math.max(1, e.criticalMass(ev.row, ev.col))]); },
                    (depth, _c, cap) => { if (cap > 0) log.push([now(), 'capture']); log.push([now(), 'chain', depth, mover]); },
                    (wave, cells) => log.push([now(), 'explode', 1, wave, cells]));
                if (clip.turnColor) done.then(() => r.setTurnColor(colorOf(e.gameOver ? e.winner : e.currentPlayer().id).base));
                return res.chain;
            };
            window.__log = log; window.__r = r; window.__e = e;
            const V = r.camera.position.constructor;
            window.__cam = (zoom, row, col) => {
                const cam = r.camera;
                cam.clearViewOffset(); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
                let x = .5, y = .5;
                if (row !== null) { const v = new V().copy(r.cellPos(row, col)).project(cam); x = (v.x + 1) / 2; y = (1 - v.y) / 2; }
                const w = W / zoom, h = H / zoom;
                let ox = x * W - w / 2, oy = y * H - h / 2;
                cam.setViewOffset(W, H, ox, oy, w, h);
                return [x, y];
            };
        }, { pos: clip.pos, build: clip.build, turnColor: !!clip.turnColor }, W, H, ori);
        // let textures and the first frames settle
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
            const k = (b[0] - a[0] <= 1000 && a[1] - b[1] > 1) ? out(u) : (clip.turnColor ? ease(u) : u);
            return { a, b, k };
        };
        const n = Math.round(clip.dur / DT);
        const tapped = new Set();
        let focus = [];
        for (let i = 0; i < n; i++) {
            const ms = i * DT;
            const taps = clip.taps.map((x, k) => [x, k]).filter(([x, k]) => !tapped.has(k) && ms >= x[0] - 1e-6);
            const { a, b, k } = camAt(ms);
            const res = await page.evaluate(async (taps, a, b, k, dt, first) => {
                for (const [x] of taps) window.__tap(x[1], x[2], x[3]);
                // blend two framings: geometric zoom, linear centre
                const cam = window.__r.camera;
                const W = innerWidth, H = innerHeight;
                const pa = __cam(a[1], a[2], a[3]), pb = __cam(b[1], b[2], b[3]);
                const z = Math.max(1, a[1] * Math.pow(b[1] / a[1], k));
                const inv = z0 => 1 / z0;
                const q = a[1] === b[1] ? k : (inv(z) - inv(a[1])) / (inv(b[1]) - inv(a[1]));
                const cx = pa[0] + (pb[0] - pa[0]) * q, cy = pa[1] + (pb[1] - pa[1]) * q;
                const w = W / z, h = H / z;
                const cl = (v, hi) => Math.max(0, Math.min(hi, v));
                cam.setViewOffset(W, H, cl(cx * W - w / 2, W - w), cl(cy * H - h / 2, H - h), w, h);
                if (!first) __vt.advance(dt); else __vt.advance(0.0001);
                const url = window.__r.renderer.domElement.toDataURL('image/jpeg', .93);
                await new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
                return { url, f: [(cx), (cy)] };
            }, taps, a, b, k, DT, i === 0);
            taps.forEach(([, k]) => tapped.add(k));
            fs.writeFileSync(path.join(dir, String(i).padStart(4, '0') + '.jpg'), Buffer.from(res.url.slice(23), 'base64'));
        }
        const log = await page.evaluate(() => window.__log);
        fs.writeFileSync(path.join(dir, 'sfx.json'), JSON.stringify({ frames: n, fps: FPS, log }));
        console.log(ori, name, n, 'frames', ((Date.now() - t0) / 1000).toFixed(1) + 's', 'explosions', log.filter(l => l[1] === 'explode').length, 'last event', (log.at(-1)?.[0] || 0).toFixed(0));
        await page.close();
    }
    await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
