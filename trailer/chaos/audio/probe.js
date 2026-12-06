// Prints the phrases of a take (between silences of 0.28 s at -38 dB).  node audio/probe.js file
const { execFileSync } = require('child_process');
const { ffmpeg } = require('../lib/deps');
const SR = 48000, b = execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', process.argv[2], '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
const src = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
const w = 480, n = src.length / w | 0, on = [];
for (let k = 0; k < n; k++) { let s = 0; for (let j = k * w; j < (k + 1) * w; j++) s += src[j] * src[j]; on.push(Math.sqrt(s / w) > Math.pow(10, -38 / 20)); }
const seg = []; let st = -1, gap = 0;
for (let k = 0; k < n; k++) { if (on[k]) { if (st < 0) st = k; gap = 0; } else if (st >= 0 && ++gap > 28) { seg.push([st, k - gap + 1]); st = -1; gap = 0; } }
if (st >= 0) seg.push([st, n]);
const good = seg.filter(([a, b]) => b - a > 12);
console.log((src.length / SR).toFixed(2) + 's', good.length, 'phrases:', good.map(([a, b]) => (a / 100).toFixed(2) + '-' + (b / 100).toFixed(2) + '(' + ((b - a) / 100).toFixed(2) + ')').join(' '));
