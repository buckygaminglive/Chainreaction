// Renders the game's real sound effects (src/sfx/Sfx.ts) at the times they happen in the edit.
//   node audio/gamesfx.js  -> build/audio/game.wav      (needs the dev server on :5174)
const fs = require('fs');
const path = require('path');
const { puppeteer, CHROME, BUILD } = require('../lib/deps');
const TL = require('../timeline');
const S = require('./synth')(TL.DUR);
const ev = [];
const log = (dir, c) => JSON.parse(fs.readFileSync(path.join(BUILD, 'clips', dir, c, 'sfx.json'))).log;
for (const [clip, from, t0, t1] of TL.SHOTS) for (const l of log('L', clip)) {
    const t = t0 + l[0] / 1000 - from; if (t < t0 - .02 || t >= t1) continue;
    if (l[1] === 'chain') {
        const d = l[2]; if (d < 2) continue;
        const tier = { 5: 1, 8: 2, 12: 3 }[d];
        ev.push(tier ? [t, 'combo', tier] : [t, 'chainTick', d]);
    } else ev.push([t, ...l.slice(1)]);
}
for (const [clip, from, t0, t1] of TL.UI) for (const l of log('UI', clip)) {
    const at = { ten: 44, ranked: 47.45, lobby: 48.45, champ: 49.45 }[clip], t = at + l[0] / 1000 - from;
    if (t >= at && t < t1 && l[1] !== 'turnChange') ev.push([t, ...l.slice(1)]);
}
ev.push([28.2, 'eliminate'], [28.75, 'eliminate'], [29.2, 'eliminate'], [29.45, 'win'], [54.75, 'win'], [3.97, 'buttonTap'], [26.97, 'buttonTap'], [52.57, 'buttonTap'], [57.5, 'buttonTap']);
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
    console.log('game sounds', out.n, 'peak', S.peak(bus).toFixed(3));
    S.normalize(bus, .8); S.writeWav(path.join(BUILD, 'audio', 'game.wav'), bus);
    await b.close();
})();
