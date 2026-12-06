// The score, transitions and final mix. 120 BPM, C minor.  node audio/score.js -> build/audio/{mix,novoice,music,voice}.wav
const fs = require('fs');
const path = require('path');
const { BUILD } = require('../lib/deps');
const TL = require('../timeline');
const DUR = TL.DUR, S = require('./synth')(DUR);
const { SR, N, bus, put, kick, boom, clap, snare, hat, shaker, crash, revCymbal, riser, whoosh, pad, bell, chime, pop, sub808, bassNote, freeverb, pingpong, mixInto, eq, compress, duckCurve, gainBus, filterBus, master, normalize, writeWav, readWav, peak, db, glitter, tick, wood, piano } = S;
const OUT = path.join(BUILD, 'audio');
const drums = bus(), bass = bus(), keys = bus(), pads = bus(), fx = bus(), send = bus();
const B = .5;
const CH = { Cm: [36, 60, 63, 67, 72], Ab: [32, 56, 60, 63, 68], Eb: [39, 58, 63, 67, 70], Bb: [34, 58, 62, 65, 70], Fm: [41, 56, 60, 65, 68], G: [43, 55, 59, 62, 67] };

// 0-4 the fuse: heartbeat, drone, rising tension
pad(pads, 0, 4.1, [36, 43, 48, 55], .8, 700, .05, .2); pad(pads, 2, 2.1, [51, 55, 60], .4, 900, .8, .1);
for (const t of [.1, .4, 1.1, 1.4, 2.1, 2.35, 2.8, 3.05, 3.3, 3.55]) kick(drums, t, t < 2 ? .5 : .65, .3);
for (let i = 0; i < 16; i++) tick(fx, i * .25, .05 + i * .006, 2600 + i * 90, i % 2 ? .4 : -.4);
riser(fx, 1.6, 3.95, .5, 260); revCymbal(fx, 4, 1.8, .5); boom(fx, 0, .55, 1.8);

/** A driving bar: four-on-the-floor, sidechained bass, arpeggio. */
function drive(t0, ch, { v = 1, arp = true, fill = false, clapOn = true } = {}) {
    const c = CH[ch];
    for (let b = 0; b < 4; b++) { kick(drums, t0 + b * B, .95 * v); if (b % 2 && clapOn) { clap(drums, t0 + b * B, .75 * v, send, .4); snare(drums, t0 + b * B, .4 * v); } }
    for (let k = 0; k < 8; k++) hat(drums, t0 + k * .25, (k % 2 ? .3 : .16) * v, k === 3 || k === 7, .25);
    for (let k = 0; k < 8; k++) if (k % 2 || k === 6) bassNote(bass, t0 + k * .25, .2, c[0] + (k === 7 ? 12 : 0), .85 * v);
    sub808(bass, t0, 1.6, c[0], .7 * v);
    if (arp) [1, 2, 3, 4, 3, 2, 4, 3].forEach((ix, k) => bell(keys, t0 + k * .25, c[ix] + 12, (k % 2 ? .24 : .34) * v, k % 2 ? .5 : -.5));
    pad(pads, t0, 2, c.slice(1), .42 * v, 2100, .05, .25);
    if (fill) for (let k = 0; k < 8; k++) snare(drums, t0 + 1 + k * .125, .2 + k * .06);
}
// 4-14 the reaction
boom(fx, 4, 1.25, 3); crash(fx, 4, .7, 3);
['Cm', 'Ab', 'Eb', 'Bb', 'Cm'].forEach((c, i) => drive(4 + i * 2, c, { fill: i === 4 }));
for (const t of [7, 8.5, 10, 11.5]) { whoosh(fx, t - .18, .4, .5, t % 2 ? 1 : -1); boom(fx, t + .05, .5, 1); }
riser(fx, 12.2, 13.95, .45, 300); revCymbal(fx, 14, 1.4, .5);
// 14-16.5 title
boom(fx, 14, 1.35, 3.2); crash(fx, 14, .8, 3.2); sub808(bass, 14, 2.4, 36, 1.1); pad(pads, 14, 2.6, [48, 55, 60, 63, 67, 72], 1, 2600, .02, .6);
boom(fx, 14.78, .7, 1.6); glitter(fx, 14.1, 2, 46, .1); [72, 75, 79, 84].forEach((m, i) => bell(keys, 14.1 + i * .16, m, .5, i % 2 ? .4 : -.4));
// 16.5-27 game night: bouncy and cheeky
const bounce = (t0, ch, v = 1) => { const c = CH[ch]; kick(drums, t0, .7 * v); kick(drums, t0 + .75, .5 * v); kick(drums, t0 + 1, .7 * v); clap(drums, t0 + .5, .4 * v, send, .25); clap(drums, t0 + 1.5, .45 * v, send, .25); for (let k = 0; k < 8; k++) shaker(drums, t0 + k * .25, k % 2 ? .22 : .12, .3); [0, .5, .75, 1.25, 1.5].forEach((d, i) => bassNote(bass, t0 + d, .16, c[0] + (i === 2 ? 12 : i === 4 ? 7 : 0), .75 * v)); [[.25, 1], [.5, 2], [1, 3], [1.25, 2], [1.75, 4]].forEach(([d, ix], i) => { piano(keys, t0 + d, [c[ix] + 12], .34 * v, .16, i % 2 ? .35 : -.35); pop(keys, t0 + d, c[ix] + 24, .1 * v, 0); }); };
for (let i = 0; i < 4; i++) { pop(fx, 16.6 + i * .12, 72 + i * 4, .5, -.5 + i * .33); }
['Eb', 'Ab', 'Bb', 'Eb'].forEach((c, i) => bounce(17 + i * 2, c));
// 25-27 "this one?" everything stops
pad(pads, 25, 2, [36, 48, 51, 54], .7, 900, .1, .05); for (let k = 0; k < 8; k++) wood(fx, 25 + k * .25, .12 + k * .03, 1500, k % 2 ? .3 : -.3); riser(fx, 25.6, 26.95, .45, 280); revCymbal(fx, 27, 1.3, .5); whoosh(fx, 16.4, .45, .5);
boom(fx, 27, 1.3, 3); crash(fx, 27, .75, 3);
drive(27, 'Cm', { v: .9 }); drive(29, 'Eb', { v: .75 });
// winner sting, then cheeky again
[67, 72, 75, 79, 84].forEach((m, i) => chime(keys, 29.5 + i * .11, m, .5, i % 2 ? .4 : -.4, 1));
glitter(fx, 29.5, 2.4, 50, .1); ['Ab', 'Bb'].forEach((c, i) => bounce(31 + i * 2, c, .8)); bounce(35, 'Eb', .7); boom(fx, 31.45, .35, .8);
// 33.9 "Skill." : a hole, one hit
gainBus(drums, t => t > 33.85 && t < 34.7 ? .15 : 1); gainBus(bass, t => t > 33.85 && t < 34.7 ? .15 : 1); gainBus(keys, t => t > 33.85 && t < 34.65 ? .25 : 1); wood(fx, 33.9, .5, 900); boom(fx, 34.5, .3, .7);
riser(fx, 35.2, 36.45, .4, 320);
// 36.5-40 seven modes: a hit on every half second
boom(fx, 36.5, .9, 2);
for (let i = 0; i < 7; i++) { const t = 36.5 + i * .5, c = CH[['Cm', 'Cm', 'Ab', 'Ab', 'Fm', 'G', 'G'][i]]; whoosh(fx, t - .12, .28, .42, i % 2 ? 1 : -1); boom(fx, t, .55, .7); kick(drums, t, 1); clap(drums, t, .5, send, .4); sub808(bass, t, .42, c[0], .9); for (let k = 0; k < 4; k++) hat(drums, t + k * .125, .28, false, .25); [1, 2, 3, 4].forEach((ix, k) => bell(keys, t + k * .125, c[ix] + 12, .34, k % 2 ? .5 : -.5)); pad(pads, t, .55, c.slice(1), .5, 2400, .01, .1); }
revCymbal(fx, 40, .9, .4);
// 40-44 Nova
boom(fx, 40, .7, 2); pad(pads, 40, 4, CH.Ab.slice(1), .55, 1500, .1, .4); for (let k = 0; k < 8; k++) { kick(drums, 40 + k * .5, .5); hat(drums, 40.25 + k * .5, .2, false, .2); } [68, 72, 75, 79, 80, 75, 72, 68].forEach((m, i) => bell(keys, 40 + i * .25, m, .3, i % 2 ? .4 : -.4)); sub808(bass, 40, 1.8, 32, .7); sub808(bass, 42, 1.6, 34, .7); riser(fx, 43, 43.95, .3, 300);
// 44-51 ten players, online
boom(fx, 44, .8, 2); ['Eb', 'Bb', 'Cm'].forEach((c, i) => drive(44 + i * 2, c, { v: .85 }));
drive(50, 'Ab', { v: .8, clapOn: false }); for (const t of [46.5, 47.45, 48.45, 49.45]) { whoosh(fx, t - .15, .35, .45, t * 2 % 2 ? 1 : -1); pop(fx, t + .05, 72 + (t - 46) * 3, .5); }
boom(fx, 46.55, .5, 1);
// 51-52.6 hold the breath
gainBus(drums, t => t >= 51 && t < 52.6 ? 0 : 1); gainBus(bass, t => t >= 51 && t < 52.6 ? .12 : 1); gainBus(keys, t => t >= 51 && t < 52.6 ? .2 : 1);
pad(pads, 51, 1.6, [36, 43, 48, 51], .7, 700, .1, .05); for (const t of [51.1, 51.35, 51.85, 52.1]) kick(fx, t, .7, .3); riser(fx, 51, 52.58, .55, 240); revCymbal(fx, 52.6, 1.3, .55); for (let k = 0; k < 13; k++) tick(fx, 51 + k * .125, .08 + k * .01, 2400 + k * 120, k % 2 ? .4 : -.4);
// 52.6-55.5 the last reaction
boom(fx, 52.6, 1.35, 3); crash(fx, 52.6, .8, 3); for (let k = 0; k < 6; k++) { const t = 52.6 + k * .5; kick(drums, t, 1); if (k % 2) clap(drums, t, .8, send, .4); for (let j = 0; j < 4; j++) hat(drums, t + j * .125, .28, false, .25); const c = CH[['Cm', 'Cm', 'Ab', 'Ab', 'Bb', 'Bb'][k]]; sub808(bass, t, .45, c[0], 1); pad(pads, t, .55, c.slice(1), .6, 2800, .01, .1);[1, 3, 4, 3].forEach((ix, j) => bell(keys, t + j * .125, c[ix] + 12, .36, j % 2 ? .5 : -.5)); }
boom(fx, 54.4, .8, 1.6); revCymbal(fx, 55.5, .9, .45);
// 55.5-60 end card
boom(fx, 55.5, 1.2, 3); crash(fx, 55.5, .7, 3.2); pad(pads, 55.5, 4.3, [39, 51, 58, 63, 67, 70], 1, 2400, .02, 1.4); sub808(bass, 55.5, 2, 39, .9); [63, 67, 70, 75, 79, 82].forEach((m, i) => bell(keys, 55.6 + i * .25, m + 12, .42, i % 2 ? .45 : -.45)); boom(fx, 57.5, 1.1, 2.6); crash(fx, 57.5, .5, 2.6); sub808(bass, 57.5, 2, 36, .9); pad(pads, 57.5, 2.4, [48, 55, 60, 63, 67, 72], .8, 2600, .02, 1.2); glitter(fx, 57.5, 2.2, 60, .1); [84, 87, 91].forEach((m, i) => bell(keys, 58.75 + i * .09, m, .4));

// ---------- voices
const nar = bus(), cast = bus(), cast2 = bus();
const PAN = { volt: -.28, shade: -.1, zorp: .12, astro: .28, nova: 0 };
const spans = [];
for (const [id, t, who] of TL.VO) {
    const x = readWav(path.join(BUILD, 'voice', id + '.wav')), i0 = Math.round(t * SR);
    const g = who === 'n' ? 1 : id === 'shade1' ? 1.25 : id === 'zorp2a' ? .72 : id === 'astro2' ? .8 : id === 'novaline' ? .95 : .92;
    const p = PAN[who] || 0, gl = Math.cos((p + 1) * Math.PI / 4) * Math.SQRT2, gr = Math.sin((p + 1) * Math.PI / 4) * Math.SQRT2;
    const b = who === 'n' ? nar : cast;
    for (let i = 0; i < x.length && i0 + i < N; i++) { b.L[i0 + i] += x[i] * g * (who === 'n' ? 1 : gl); b.R[i0 + i] += x[i] * g * (who === 'n' ? 1 : gr); }
    spans.push([t, t + x.length / SR, who]);
}
eq(nar, 'hp', 110, .7); eq(nar, 'peak', 220, 1, -2.5); eq(nar, 'peak', 3400, .9, 2); eq(nar, 'hs', 9000, .7, 2.5); compress(nar, -20, 2.5, .006, .14, 3);
eq(cast, 'hp', 110, .7); eq(cast, 'peak', 3200, .9, 2.5); eq(cast, 'hs', 9000, .7, 1.5); compress(cast, -20, 3, .004, .12, 4);
const vox = bus(); mixInto(vox, nar, 1.12); mixInto(vox, freeverb(nar, .5, .45, .8), .28); mixInto(vox, cast, .95); mixInto(vox, freeverb(cast, .5, .45, .7), .35); normalize(vox, .9);

// ---------- mix
const music = bus(); mixInto(music, drums, 1); mixInto(music, bass, .55); mixInto(music, keys, .55); mixInto(music, pingpong(keys, .375, .35, 3200), .25); mixInto(music, pads, .5); mixInto(music, freeverb(send, .8, .3, 1), .5); mixInto(music, freeverb(keys, .84, .35, 1), .3);
eq(music, 'peak', 3000, .8, -2.5); master(music, 1.15); normalize(music, .62);
const LV = [[0, .55], [3.95, .8], [4, 1.12], [14, 1.12], [16.5, .8], [17, .62], [25, .5], [26.95, .6], [27, 1.1], [29.5, .85], [31, .6], [36.4, .7], [36.5, 1.1], [40, .75], [44, .85], [51, .6], [52.55, .75], [52.6, 1.18], [55.5, 1.05], [60, .9]];
gainBus(music, t => { for (let i = 0; i < LV.length - 1; i++) if (t < LV[i + 1][0]) { const [a, x] = LV[i], [b, y] = LV[i + 1]; return x + (y - x) * (t - a) / (b - a); } return .9; });
const fxOut = bus(); mixInto(fxOut, fx, 1); mixInto(fxOut, freeverb(fx, .82, .35, 1), .4); normalize(fxOut, .7);
const game = bus(); { const raw = fs.readFileSync(path.join(OUT, 'game.wav')); const x = readStereo(raw); game.L.set(x.L.subarray(0, N)); game.R.set(x.R.subarray(0, N)); } mixInto(game, freeverb(game, .7, .4, 1), .18);
function readStereo(b) { let o = 12, f = null; while (o < b.length) { const id = b.toString('ascii', o, o + 4), sz = b.readUInt32LE(o + 4); if (id === 'fmt ') f = { fmt: b.readUInt16LE(o + 8), ch: b.readUInt16LE(o + 10), bits: b.readUInt16LE(o + 22) }; if (id === 'data') { const by = f.bits / 8, n = Math.min(sz, b.length - o - 8) / (by * f.ch) | 0, L = new Float32Array(Math.max(n, N)), R = new Float32Array(Math.max(n, N)); for (let i = 0; i < n; i++) for (let c = 0; c < f.ch; c++) { const q = o + 8 + (i * f.ch + c) * by; const v = f.bits === 16 ? b.readInt16LE(q) / 32768 : f.bits === 24 ? b.readIntLE(q, 3) / 8388608 : b.readFloatLE(q); if (c === 0) L[i] = v; else R[i] = v; } return { L, R }; } o += 8 + sz + (sz & 1); } }
const dM = duckCurve(vox, -11, .015, .28), dS = duckCurve(vox, -8, .015, .2), dG = duckCurve(vox, -8, .015, .18);
const G = { m: .5, f: .6, g: .5, v: 1.15 };
const mix = bus(), nov = bus();
for (let i = 0; i < N; i++) for (const c of ['L', 'R']) { nov[c][i] = music[c][i] * G.m + fxOut[c][i] * G.f + game[c][i] * G.g; mix[c][i] = music[c][i] * G.m * dM[i] + fxOut[c][i] * G.f * dS[i] + game[c][i] * G.g * dG[i] + vox[c][i] * G.v; }
const kw = () => { const h = new S.Biquad().set('hp', 100, .5), s = new S.Biquad().set('hs', 1500, .7, 4); return x => s.p(h.p(x)); };
{ const kv = kw(), kb = kw(), kg = kw(); const acc = spans.map(() => [0, 0]); let gv = 0, mv = 0;
    for (let i = 0; i < N; i++) { const t = i / SR, v = kv(vox.L[i] * G.v), b = kb(mix.L[i] - vox.L[i] * G.v); spans.forEach((s, k) => { if (t >= s[0] && t < s[1]) { acc[k][0] += v * v; acc[k][1] += b * b; } }); }
    console.log('voice over bed, K-weighted dB:', TL.VO.map((x, k) => x[0] + ' ' + (10 * Math.log10(acc[k][0] / acc[k][1])).toFixed(1)).join('  ')); }
for (const b of [mix, nov]) { const fade = .7 * SR | 0; for (let i = 0; i < fade; i++) { const g = 1 - i / fade; b.L[N - fade + i] *= g; b.R[N - fade + i] *= g; } master(b, 1.05); normalize(b, .95); }
for (const [n, b] of [['mix', mix], ['novoice', nov], ['music', music], ['voice', vox]]) writeWav(path.join(OUT, n + '.wav'), b);
console.log('peaks music', peak(music).toFixed(2), 'game', peak(game).toFixed(2), 'fx', peak(fxOut).toFixed(2));
