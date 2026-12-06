// Renders the game's real sound effects (src/sfx/Sfx.ts) at the times they happen in the edit: the
// gameplay shots' logs, the phones' logs, and the winner's fanfare in the victory film.
//   node audio/gamesfx.js  -> build/audio/game.wav      (needs the dev server on :5174)
const fs = require('fs');
const path = require('path');
const { puppeteer, CHROME, BUILD, MAIN, CHAOS } = require('../lib/deps');
const TL = require('../timeline');
const S = require('./synth')(TL.DUR);
const ROOT = { C: path.join(BUILD, 'clips'), M: path.join(MAIN, 'clips'), X: path.join(CHAOS, 'clips') };
const sfx = (root, dir, c) => JSON.parse(fs.readFileSync(path.join(ROOT[root], dir, c, 'sfx.json')));
const ev = [];
const take = (l, t) => {
    if (l[1] === 'act') return;
    if (l[1] === 'chain') { const d = l[2]; if (d < 2) return; const tier = { 5: 1, 8: 2, 12: 3 }[d]; ev.push(tier ? [t, 'combo', tier] : [t, 'chainTick', d]); return; }
    if (l[1] === 'turnSkipped' || l[1] === 'win') { ev.push([t, l[1]]); return; }
    ev.push([t, ...l.slice(1)]);
};
for (const [root, clip, from, t0, t1] of TL.SHOTS) { if (root === 'C') continue; for (const l of sfx(root, 'L', clip).log) { const t = t0 + l[0] / 1000 - from; if (t >= t0 - .02 && t < t1) take(l, t); } }
for (const [clip, from, t0, t1] of TL.UI) for (const l of sfx('M', 'UI', clip).log) { const t = t0 + l[0] / 1000 - from; if (t >= t0 && t < t1 && l[1] !== 'turnChange') take(l, t); }
// the fanfare lands 0.52 s after the aftermath cue, which follows the shock by 0.65 s (VictoryCinematic.toWinner)
const vs = TL.SHOTS.find(s => s[2] === null);
ev.push([vs[3] + TL.WINNER_LEAD + .65 + .52, 'win']);
ev.sort((a, b) => a[0] - b[0]);
(async () => {
    const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new' });
    const p = await b.newPage(); p.on('pageerror', e => console.log('PAGE ERROR', e.message));
    await p.goto('http://localhost:5174/privacy.html');
    const out = await p.evaluate(async (ev, dur) => {
        const off = new OfflineAudioContext(2, 48000 * dur, 48000); let T = 0;
        Object.defineProperty(off, 'currentTime', { get: () => T }); Object.defineProperty(off, 'state', { get: () => 'running' });
        window.AudioContext = function () { return off; };
        const { Sfx } = await import('/src/sfx/Sfx.ts'); const s = new Sfx(); s.volume = 1; let n = 0;
        s.unlock();
        for (const [t, k, ...a] of ev) { T = Math.max(0.001, t); if (typeof s[k] === 'function') { s[k](...a); n++; } else console.log('no', k); }
        const buf = await off.startRendering();
        const enc = x => { const u = new Uint8Array(x.buffer); let r = ''; for (let i = 0; i < u.length; i += 32768) r += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(r); };
        return { n, l: enc(buf.getChannelData(0)), r: enc(buf.getChannelData(1)) };
    }, ev, TL.DUR);
    const f = x => { const q = Buffer.from(x, 'base64'); return new Float32Array(q.buffer.slice(q.byteOffset, q.byteOffset + q.length)); };
    const bus = S.bus(); bus.L.set(f(out.l).subarray(0, bus.L.length)); bus.R.set(f(out.r).subarray(0, bus.R.length));
    fs.mkdirSync(path.join(BUILD, 'audio'), { recursive: true });
    console.log('game sounds', out.n, 'of', ev.length, 'peak', S.peak(bus).toFixed(3), [...new Set(ev.map(e => e[1]))].join(' '));
    S.normalize(bus, .8); S.writeWav(path.join(BUILD, 'audio', 'game.wav'), bus);
    await b.close();
})();
