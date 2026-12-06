// Cuts Julian's take into its 19 phrases, copies the crew lines from the main trailer, writes 100 Hz
// loudness envelopes.   node audio/cut.js  -> build/voice/<id>.wav + build/voice/takes.json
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
function trim(x, pad = .03, thr = .012, gain = .89) {
    let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v));
    let a = 0, b = x.length - 1; const w = 240, loud = i => { let s = 0; for (let j = i; j < Math.min(x.length, i + w); j++) s += x[j] * x[j]; return Math.sqrt(s / w) > pk * thr; };
    while (a < x.length - w && !loud(a)) a += w; while (b > w && !loud(b - w)) b -= w;
    a = Math.max(0, a - pad * SR | 0); b = Math.min(x.length, b + pad * SR * 2 | 0);
    const y = x.slice(a, b); const f = .012 * SR | 0; for (let i = 0; i < f; i++) { y[i] *= i / f; y[y.length - 1 - i] *= i / f; }
    const g = gain / Math.max(pk, 1e-6); for (let i = 0; i < y.length; i++) y[i] *= g; return y;
}
const takes = {};
// Julian, take A. Cut points sit in the pauses found with silencedetect (-38 dB / 0.28 s, then
// -36 dB / 0.12 s for the three pairs he ran together).
const N = ['drop', 'reactor', 'overload', 'burst', 'board', 'earn', 'bomb', 'freeze', 'steal', 'blackhole', 'modes', 'ten', 'nova', 'talks', 'online', 'win', 'bang', 'fissile', 'start'];
const CUT = [0, 2.6, 5.5, 7.3, 10.7, 14.0, 17.3, 19.5, 21.8, 24.1, 26.6, 28.31, 30.9, 32.63, 34.2, 37.15, 38.63, 40.5, 41.8, 99];
const src = decode(path.join(BUILD, 'takes', 'A.mp3'));
N.forEach((id, i) => {
    const y = trim(src.slice(Math.round(CUT[i] * SR), Math.min(src.length, Math.round(CUT[i + 1] * SR))), .02, .01, id === 'win' ? .7 : .89);
    save(y, id); takes[id] = { dur: y.length / SR, env: env(y) };
});
// the crew, from the main trailer
for (const id of ['astro1', 'volt1', 'astro2', 'zorp2a', 'novaline', 'volt3']) { const y = decode(path.join(OLD, id + '.wav')); save(y, id); takes[id] = { dur: y.length / SR, env: env(y) }; }
fs.writeFileSync(path.join(DIR, 'takes.json'), JSON.stringify(takes));
console.log(Object.entries(takes).map(([k, v]) => k + ' ' + v.dur.toFixed(2)).join('  '));
