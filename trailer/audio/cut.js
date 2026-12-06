// Cuts the narrator take into phrases, trims character takes, and writes 100 Hz loudness envelopes.
//   node audio/cut.js  -> build/voice/<id>.wav + build/voice/takes.json
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { ffmpeg, BUILD } = require('../lib/deps');
const DIR = path.join(BUILD, 'voice');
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
    const g = .89 / Math.max(...[pk, 1e-6]); for (let i = 0; i < y.length; i++) y[i] *= g; return y;
}
const takes = {};
// narrator: one take, 25 phrases between silences
const N = ['one_orb', 'one_tap', 'changes', 'overload', 'capture', 'setoff', 'and_take', 'board', 'fissile1', 'reactor', 'modes', 'mercy', 'nova', 'talks', 'ten', 'phone', 'online', 'ranked', 'rooms', 'tourn', 'oneboard', 'winner', 'fissile2', 'start', 'reaction'];
const src = decode(path.join(BUILD, 'takes2', 'Julian.mp3'));
{
    const w = 480, n = src.length / w | 0; let pk = 0; for (const v of src) pk = Math.max(pk, Math.abs(v));
    const on = []; for (let k = 0; k < n; k++) { let s = 0; for (let j = k * w; j < (k + 1) * w; j++) s += src[j] * src[j]; on.push(Math.sqrt(s / w) > Math.pow(10, -38 / 20)); }
    const seg = []; let st = -1, gap = 0;
    for (let k = 0; k < n; k++) { if (on[k]) { if (st < 0) st = k; gap = 0; } else if (st >= 0 && ++gap > 28) { seg.push([st, k - gap + 1]); st = -1; gap = 0; } }
    if (st >= 0) seg.push([st, n]);
    const good = seg.filter(([a, b]) => b - a > 12);
    console.log('narrator phrases', good.length, 'expected', N.length);
    if (good.length !== N.length) { console.log(good.map(([a, b]) => (a / 100).toFixed(2) + '-' + (b / 100).toFixed(2)).join(' ')); process.exit(1); }
    good.forEach(([a, b], i) => { const y = trim(src.slice(Math.max(0, (a - 12) * w), Math.min(src.length, (b + 22) * w)), .02, .01); save(y, N[i]); takes[N[i]] = { dur: y.length / SR, env: env(y) }; });
}
const U = 'https://d8j0ntlcm91z4.cloudfront.net/user_38UfOV3rvGyEQlOgyT0tpvCoEgI/';
const C = {
    shade1: 'hf_20261125_090646_32071c60-5d40-40f1-b275-e4eac5776464', zorp1: 'hf_20261125_090646_3f33febf-997b-41c0-b098-6e1abb63955a',
    astro1: 'hf_20261125_090645_027f1d52-9eab-4c56-82a0-e13355a11cfa', volt1: 'hf_20261125_090647_a0464a2b-46bd-4497-80e6-8cd264146df7',
    astro2: 'hf_20261125_090748_9266a053-dce5-4a72-942d-1a0a53576f0c', zorp2: 'hf_20261125_090744_a2921d62-de08-46a7-a4fa-d9127d885318',
    shade2: 'hf_20261125_090743_f226c117-f005-402d-85dc-ef6e511b54b8', volt2: 'hf_20261125_090744_119efc58-1791-44db-bb86-76b4a12a3050',
    zorp3: 'hf_20261125_090751_4dcb3255-a4b4-430b-84a1-bdc080b93c04', volt3: 'hf_20261125_090751_ff5cfc10-4d07-46c6-b7ac-4ae0a378c89e',
};
for (const [id, f] of Object.entries(C)) {
    const file = path.join(DIR, id + '.mp3');
    if (!fs.existsSync(file)) execFileSync('curl', ['-sfo', file, U + f + '.mp3']);
    const y = trim(decode(file)); save(y, id); takes[id] = { dur: y.length / SR, env: env(y) };
}
{ const z = decode(path.join(DIR, 'zorp2.wav')); const y = trim(z.slice(0, 3.2 * SR | 0)); save(y, 'zorp2a'); takes.zorp2a = { dur: y.length / SR, env: env(y) }; }
{ const y = trim(decode(path.join(__dirname, '../../public/audio/nova/player_huge-07.mp3'))); save(y, 'novaline'); takes.novaline = { dur: y.length / SR, env: env(y) }; }
fs.writeFileSync(path.join(DIR, 'takes.json'), JSON.stringify(takes));
console.log(Object.entries(takes).map(([k, v]) => k + ' ' + v.dur.toFixed(2)).join('  '));
