// Cuts the narrator take into phrases, trims character takes, writes 100 Hz loudness envelopes.
//   node audio/cut.js  -> build/voice/<id>.wav + build/voice/takes.json
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { ffmpeg, BUILD } = require('../lib/deps');
const DIR = path.join(BUILD, 'voice'), OLD = path.join(__dirname, '..', '..', 'build', 'voice');
fs.mkdirSync(DIR, { recursive: true });
const SR = 48000;
const decode = f => { const b = execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', f, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const save = (x, id) => {
    const tmp = path.join(DIR, id + '.f32'); fs.writeFileSync(tmp, Buffer.from(x.buffer, x.byteOffset, x.length * 4));
    execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', tmp, '-c:a', 'pcm_s24le', path.join(DIR, id + '.wav')]); fs.unlinkSync(tmp);
};
const env = x => { const w = 480, n = Math.ceil(x.length / w), e = []; let mx = 0; for (let k = 0; k < n; k++) { let s = 0, c = 0; for (let j = k * w; j < Math.min(x.length, (k + 1) * w); j++) { s += x[j] * x[j]; c++; } const r = Math.sqrt(s / Math.max(1, c)); e.push(r); mx = Math.max(mx, r); } return e.map(v => +(v / mx).toFixed(3)); };
function trim(x, pad = .03, thr = .012) {
    let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v));
    let a = 0, b = x.length - 1; const w = 240, loud = i => { let s = 0; for (let j = i; j < Math.min(x.length, i + w); j++) s += x[j] * x[j]; return Math.sqrt(s / w) > pk * thr; };
    while (a < x.length - w && !loud(a)) a += w; while (b > w && !loud(b - w)) b -= w;
    a = Math.max(0, a - pad * SR | 0); b = Math.min(x.length, b + pad * SR * 2 | 0);
    const y = x.slice(a, b); const f = .012 * SR | 0; for (let i = 0; i < f; i++) { y[i] *= i / f; y[y.length - 1 - i] *= i / f; }
    const g = .89 / Math.max(pk, 1e-6); for (let i = 0; i < y.length; i++) y[i] *= g; return y;
}
const takes = {};
// narrator (Julian, take A): 16 phrases between silences
const N = ['powers', 'chain5', 'earn', 'bomb', 'surge', 'steal', 'blackhole', 'freeze', 'shield', 'timewarp', 'hold2', 'costs', 'moment', 'play', 'fissile', 'chaosmode'];
const src = decode(path.join(BUILD, 'takes', 'A.mp3'));
{
    const w = 480, n = src.length / w | 0;
    const on = []; for (let k = 0; k < n; k++) { let s = 0; for (let j = k * w; j < (k + 1) * w; j++) s += src[j] * src[j]; on.push(Math.sqrt(s / w) > Math.pow(10, -38 / 20)); }
    const seg = []; let st = -1, gap = 0;
    for (let k = 0; k < n; k++) { if (on[k]) { if (st < 0) st = k; gap = 0; } else if (st >= 0 && ++gap > 28) { seg.push([st, k - gap + 1]); st = -1; gap = 0; } }
    if (st >= 0) seg.push([st, n]);
    const good = seg.filter(([a, b]) => b - a > 12);
    if (good.length !== N.length) { console.log('phrases', good.length, 'expected', N.length); process.exit(1); }
    good.forEach(([a, b], i) => { const y = trim(src.slice(Math.max(0, (a - 12) * w), Math.min(src.length, (b + 22) * w)), .02, .01); save(y, N[i]); takes[N[i]] = { dur: y.length / SR, env: env(y) }; });
}
// the crew: three lines from the main trailer, one new
for (const id of ['shade1', 'astro2', 'volt3']) { const y = decode(path.join(OLD, id + '.wav')); save(y, id); takes[id] = { dur: y.length / SR, env: env(y) }; }
{ const y = trim(decode(path.join(BUILD, 'takes', 'zorp_turn.mp3'))); save(y, 'zorp1'); takes.zorp1 = { dur: y.length / SR, env: env(y) }; }
fs.writeFileSync(path.join(DIR, 'takes.json'), JSON.stringify(takes));
console.log(Object.entries(takes).map(([k, v]) => k + ' ' + v.dur.toFixed(2)).join('  '));
