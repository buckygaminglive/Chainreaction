// Fetches the Higgsfield voice takes listed in voice.json and prepares them:
//   build/voice/src/lNN.wav   the take as delivered
//   build/voice/lNN.wav       silences tightened (see tighten), tempo applied, 48 kHz mono 24-bit
//   build/voice/sapi/lNN.wav  16 kHz mono 16-bit copy at the original speed, for alignment (audio/align.ps1)
//   build/voice/takes.json    durations per line
//   node audio/voice.js
const fs = require('fs');
const path = require('path');
const https = require('https');
const { execFileSync } = require('child_process');
const { ffmpeg, BUILD } = require('../lib/deps');

const V = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'voice.json'), 'utf8'));
const DIR = path.join(BUILD, 'voice');
for (const d of ['src', 'sapi']) fs.mkdirSync(path.join(DIR, d), { recursive: true });

const get = (url, file) => new Promise((resolve, reject) => {
    https.get(url, res => {
        if (res.statusCode !== 200) return reject(new Error(`${res.statusCode} ${url}`));
        const out = fs.createWriteStream(file);
        res.pipe(out);
        out.on('finish', () => out.close(resolve));
    }).on('error', reject);
});
const SR = 48000;
function decode(file) {
    const buf = execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', file, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
    return new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
}
function encode(x, file, args) {
    const tmp = file + '.f32';
    fs.writeFileSync(tmp, Buffer.from(x.buffer, x.byteOffset, x.length * 4));
    execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', tmp, ...args, file]);
    fs.unlinkSync(tmp);
}

// Seed Audio takes carry long digital silences (about -90 dB) inside and around the words, plus
// the odd click at the very start. Speech, even a weak "s" or "f", sits above -50 dB, so -60 dB
// on a 10 ms window separates the two safely.
//  - leading/trailing bits shorter than 80 ms that sit alone before/after a long silence: clicks, dropped
//  - head and tail silence: cut to 40 ms
//  - inside the line: a silence keeps its first and last half of the cap, crossfaded (10 ms), so the
//    phonemes on either side are untouched. Caps scale with the pause the engine chose: under 300 ms
//    (a comma) -> 140 ms, 300-600 ms -> 200 ms, longer (a full stop) -> 260 ms. voice.json can set
//    "pauses": { "short": s, "mid": s, "long": s } per line to keep a dramatic beat.
function tighten(x, caps) {
    const W = 480, thr = Math.pow(10, -60 / 20);
    let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
    const n = Math.floor(x.length / W), loud = new Uint8Array(n);
    for (let k = 0; k < n; k++) { let s = 0; for (let j = k * W; j < (k + 1) * W; j++) s += x[j] * x[j]; loud[k] = Math.sqrt(s / W) > peak * thr ? 1 : 0; }
    // runs of loud windows
    const runs = [];
    for (let k = 0; k < n;) { if (!loud[k]) { k++; continue; } let e = k; while (e < n && loud[e]) e++; runs.push([k, e]); k = e; }
    const isClick = (r, gap) => (r[1] - r[0]) * W / SR < .08 && gap * W / SR > .2;
    while (runs.length > 1 && isClick(runs[0], runs[1][0] - runs[0][1])) runs.shift();
    while (runs.length > 1 && isClick(runs[runs.length - 1], runs[runs.length - 1][0] - runs[runs.length - 2][1])) runs.pop();
    const cap = g => g < .3 ? (caps.short ?? .14) : g < .6 ? (caps.mid ?? .2) : (caps.long ?? .26);
    const pieces = [];
    const head = Math.round(.04 * SR);
    let pos = Math.max(0, runs[0][0] * W - head);
    for (let i = 0; i < runs.length; i++) {
        const segEnd = runs[i][1] * W;
        if (i === runs.length - 1) { pieces.push(x.slice(pos, Math.min(x.length, segEnd + head))); break; }
        const gapStart = segEnd, gapEnd = runs[i + 1][0] * W, gap = (gapEnd - gapStart) / SR, c = cap(gap);
        if (gap <= c) continue;                          // short enough: keep as is
        const half = Math.round(c / 2 * SR);
        pieces.push(x.slice(pos, gapStart + half));
        pos = gapEnd - half;
    }
    // join with 10 ms crossfades
    const xf = Math.round(.01 * SR);
    let len = pieces.reduce((s, p) => s + p.length, 0) - xf * (pieces.length - 1);
    const y = new Float32Array(len);
    let o = 0;
    pieces.forEach((p, i) => {
        for (let j = 0; j < p.length; j++) {
            const k = o + j;
            if (i > 0 && j < xf) y[k] = y[k] * (1 - j / xf) + p[j] * (j / xf);
            else y[k] = p[j];
        }
        o += p.length - xf;
    });
    const f = Math.round(.005 * SR);                     // 5 ms fades at the ends
    for (let i = 0; i < f; i++) { y[i] *= i / f; y[y.length - 1 - i] *= i / f; }
    return y;
}

(async () => {
    const takes = {};
    for (const l of V.lines) {
        const src = path.join(DIR, 'src', l.id + '.wav');
        if (!fs.existsSync(src)) { await get(l.url, src); console.log('downloaded', l.id); }
        const x = decode(src);
        const y = tighten(x, l.pauses || {});
        // Optional speed-up (voice.json settings.tempo), pitch kept: ffmpeg atempo
        const tempo = V.settings.tempo || 1;
        const af = tempo !== 1 ? ['-af', `atempo=${tempo}`] : [];
        encode(y, path.join(DIR, l.id + '.wav'), [...af, '-c:a', 'pcm_s24le']);
        // The alignment copy stays at the original speed (atempo confuses the recognizer); plan.js
        // divides those word times by the tempo.
        encode(y, path.join(DIR, 'sapi', l.id + '.wav'), ['-ar', '16000', '-c:a', 'pcm_s16le']);
        const dur = decode(path.join(DIR, l.id + '.wav')).length / SR;
        takes[l.id] = { text: l.text, dur: +dur.toFixed(3), raw: +(x.length / SR).toFixed(3) };
        console.log(l.id, takes[l.id].dur.toFixed(2), 's  (raw', takes[l.id].raw.toFixed(2) + ')', l.text);
    }
    fs.writeFileSync(path.join(DIR, 'takes.json'), JSON.stringify(takes, null, 2));
    const total = Object.values(takes).reduce((s, t) => s + t.dur, 0);
    console.log('total speech', total.toFixed(2), 's');
})().catch(e => { console.error(e); process.exit(1); });
