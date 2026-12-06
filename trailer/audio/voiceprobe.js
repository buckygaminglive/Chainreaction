// Measures voice previews (or takes) without listening: pitch (median F0), how much the pitch
// moves (expressiveness, in semitones), pace (syllable-like energy peaks per second of speech)
// and loudness range. Used to pick a narrator voice and to check takes.
//   node audio/voiceprobe.js <file|dir> ...
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { ffmpeg } = require('../lib/deps');

const SR = 16000;
function decode(file) {
    const buf = execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', file, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
    return new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
}
// YIN pitch for one frame; returns Hz or 0 when unvoiced
function yin(x, i0, W, fMin = 60, fMax = 320, thr = 0.12) {
    const tMin = Math.floor(SR / fMax), tMax = Math.ceil(SR / fMin);
    const d = new Float32Array(tMax + 1);
    for (let tau = 1; tau <= tMax; tau++) {
        let s = 0;
        for (let j = 0; j < W; j++) { const v = x[i0 + j] - x[i0 + j + tau]; s += v * v; }
        d[tau] = s;
    }
    let run = 0;
    for (let tau = 1; tau <= tMax; tau++) {
        run += d[tau];
        const c = run ? d[tau] * tau / run : 1;
        if (tau >= tMin && c < thr) {
            while (tau + 1 <= tMax && d[tau + 1] * (tau + 1) / (run + d[tau + 1]) < c) tau++;
            return SR / tau;
        }
    }
    return 0;
}
function probe(file) {
    const x = decode(file);
    const W = 640, HOP = 160; // 40 ms window, 10 ms hop
    const rms = [], f0 = [];
    for (let i = 0; i + W + 400 < x.length; i += HOP) {
        let s = 0; for (let j = 0; j < W; j++) s += x[i + j] * x[i + j];
        rms.push(Math.sqrt(s / W));
    }
    const peak = Math.max(...rms);
    const gate = peak * 0.08;
    for (let k = 0; k < rms.length; k++) if (rms[k] > gate) { const f = yin(x, k * HOP, W); if (f) f0.push(f); }
    f0.sort((a, b) => a - b);
    const med = f0[Math.floor(f0.length / 2)] || 0;
    const st = f0.map(f => 12 * Math.log2(f / med));
    const mean = st.reduce((a, b) => a + b, 0) / (st.length || 1);
    const sd = Math.sqrt(st.reduce((a, b) => a + (b - mean) ** 2, 0) / (st.length || 1));
    // pace: peaks of the smoothed envelope, at least 120 ms apart
    const env = rms.map((_, k) => { let s = 0, n = 0; for (let j = k - 3; j <= k + 3; j++) if (rms[j] !== undefined) { s += rms[j]; n++; } return s / n; });
    let peaks = 0, last = -99;
    for (let k = 1; k < env.length - 1; k++) if (env[k] > gate * 1.5 && env[k] >= env[k - 1] && env[k] > env[k + 1] && k - last >= 12) { peaks++; last = k; }
    const speech = rms.filter(r => r > gate).length * HOP / SR;
    const db = rms.filter(r => r > gate).map(r => 20 * Math.log10(r / peak)).sort((a, b) => a - b);
    const lr = db.length ? db[Math.floor(db.length * .95)] - db[Math.floor(db.length * .1)] : 0;
    return { name: path.basename(file).replace(/\.[^.]+$/, ''), dur: x.length / SR, speech, f0: med, sd, pace: speech ? peaks / speech : 0, lr };
}
const files = [];
for (const a of process.argv.slice(2)) {
    if (fs.statSync(a).isDirectory()) fs.readdirSync(a).filter(f => /\.(mp3|wav|m4a|ogg)$/i.test(f)).forEach(f => files.push(path.join(a, f)));
    else files.push(a);
}
const rows = files.map(probe).sort((a, b) => a.f0 - b.f0);
console.log('name'.padEnd(12), 'dur', ' speech', '  F0 Hz', ' move st', ' pace/s', ' range dB');
for (const r of rows) console.log(r.name.padEnd(12), r.dur.toFixed(1).padStart(4), r.speech.toFixed(1).padStart(6), r.f0.toFixed(0).padStart(7), r.sd.toFixed(2).padStart(8), r.pace.toFixed(2).padStart(7), r.lr.toFixed(1).padStart(8));
module.exports = { probe };
