// The score, transitions and final mix for the Chaos Powers trailer. 120 BPM, C minor.
//   node audio/score.js -> build/audio/{mix,novoice,music,voice}.wav
const fs = require('fs');
const path = require('path');
const { BUILD } = require('../lib/deps');
const TL = require('../timeline');
const DUR = TL.DUR, S = require('./synth')(DUR);
const { SR, N, bus, kick, boom, clap, snare, hat, shaker, crash, revCymbal, riser, whoosh, pad, bell, chime, pop, sub808, bassNote, freeverb, pingpong, mixInto, eq, compress, duckCurve, gainBus, master, normalize, writeWav, readWav, peak, glitter, tick, wood, piano } = S;
const OUT = path.join(BUILD, 'audio');
const drums = bus(), bass = bus(), keys = bus(), pads = bus(), fx = bus(), send = bus();
const B = .5;
const CH = { Cm: [36, 60, 63, 67, 72], Ab: [32, 56, 60, 63, 68], Eb: [39, 58, 63, 67, 70], Bb: [34, 58, 62, 65, 70], Fm: [41, 56, 60, 65, 68], G: [43, 55, 59, 62, 67], Db: [37, 56, 61, 65, 68] };
const W = TL.WORDS;

/** n beats of driving groove from t0: four-on-the-floor, offbeat bass, arpeggio. */
function drive(t0, beats, ch, { v = 1, arp = true, clapOn = true, fill = false } = {}) {
    const c = CH[ch];
    for (let b = 0; b < beats; b++) { kick(drums, t0 + b * B, .95 * v); if (b % 2 && clapOn) { clap(drums, t0 + b * B, .7 * v, send, .4); snare(drums, t0 + b * B, .38 * v); } }
    for (let k = 0; k < beats * 2; k++) hat(drums, t0 + k * .25, (k % 2 ? .3 : .16) * v, k % 4 === 3, .25);
    for (let k = 0; k < beats * 2; k++) if (k % 2) bassNote(bass, t0 + k * .25, .2, c[0] + (k % 8 === 7 ? 12 : 0), .85 * v);
    sub808(bass, t0, beats * B * .8, c[0], .7 * v);
    if (arp) for (let k = 0; k < beats * 2; k++) { const ix = [1, 2, 3, 4, 3, 2, 4, 3][k % 8]; bell(keys, t0 + k * .25, c[ix] + 12, (k % 2 ? .22 : .32) * v, k % 2 ? .5 : -.5); }
    pad(pads, t0, beats * B, c.slice(1), .4 * v, 2100, .05, .25);
    if (fill) for (let k = 0; k < 8; k++) snare(drums, t0 + (beats - 1) * B + k * .0625, .15 + k * .06);
}
const bounce = (t0, ch, v = 1) => { const c = CH[ch]; kick(drums, t0, .7 * v); kick(drums, t0 + .75, .5 * v); kick(drums, t0 + 1, .7 * v); clap(drums, t0 + .5, .4 * v, send, .25); clap(drums, t0 + 1.5, .45 * v, send, .25); for (let k = 0; k < 8; k++) shaker(drums, t0 + k * .25, k % 2 ? .22 : .12, .3); [0, .5, .75, 1.25, 1.5].forEach((d, i) => bassNote(bass, t0 + d, .16, c[0] + (i === 2 ? 12 : i === 4 ? 7 : 0), .75 * v)); [[.25, 1], [.5, 2], [1, 3], [1.25, 2], [1.75, 4]].forEach(([d, ix], i) => { piano(keys, t0 + d, [c[ix] + 12], .32 * v, .16, i % 2 ? .35 : -.35); pop(keys, t0 + d, c[ix] + 24, .1 * v, 0); }); };

// 0-2.5 the hook: a hit on frame 0, a dark pulse, the vortex opening at 1.25
boom(fx, 0, 1.1, 2.4); sub808(bass, 0, 1.2, 36, .9); pad(pads, 0, 2.6, [36, 43, 48, 51, 55], .8, 900, .02, .3);
for (const t of [.5, 1.0, 1.25, 1.5, 1.75, 2.0, 2.125, 2.25, 2.375]) kick(drums, t, t < 1.2 ? .55 : .7, .3);
whoosh(fx, .85, .45, .5, -1); boom(fx, 1.25, .8, 1.6); glitter(fx, 1.25, 1.1, 30, .08);
for (let i = 0; i < 10; i++) tick(fx, 1.25 + i * .125, .05 + i * .01, 2600 + i * 110, i % 2 ? .4 : -.4);
riser(fx, 1.5, 2.48, .45, 280); revCymbal(fx, 2.5, 1, .45);
// 2.5-5.5 a chain of five; the card lands at 4.3
boom(fx, 2.5, 1, 2.4); crash(fx, 2.5, .55, 2.4);
drive(2.5, 4, 'Cm'); drive(4.5, 2, 'Ab', { fill: false });
boom(fx, 4.3, 1, 2); crash(fx, 4.3, .45, 2); glitter(fx, 4.3, 1.4, 44, .1); [72, 75, 79, 84, 87].forEach((m, i) => chime(keys, 4.32 + i * .07, m, .42, i % 2 ? .4 : -.4, 1));
// 5.5-16.5 seven powers: a slot every three beats, each with its own chord and a hit
const SLOT = { bomb: 'Cm', surge: 'Ab', steal: 'Eb', blackhole: 'Bb', freeze: 'Fm', shield: 'Ab', timewarp: 'G' };
for (const [k, t0, t1] of TL.MONTAGE) {
    whoosh(fx, t0 - .2, .42, .5, (t0 * 2) % 2 ? 1 : -1); boom(fx, t0, .75, 1.2); crash(fx, t0, .22, 1.4);
    drive(t0, Math.round((t1 - t0) / B), SLOT[k], { v: k === 'timewarp' ? .8 : 1, fill: k === 'shield' });
}
boom(fx, 10.3, .6, 1.4); // the black hole lands
// 16.5-18 Zorp lost his turn: the band trips over
gainBus(drums, t => t >= 16.45 && t < 18 ? .12 : 1); gainBus(bass, t => t >= 16.45 && t < 18 ? .15 : 1); gainBus(keys, t => t >= 16.45 && t < 18 ? .2 : 1);
pad(pads, 16.5, 1.5, [43, 55, 59, 62], .5, 900, .05, .1); for (let k = 0; k < 6; k++) wood(fx, 16.5 + k * .25, .14 + k * .02, 1500 - k * 80, k % 2 ? .3 : -.3); boom(fx, 16.5, .3, .8);
riser(fx, 17.2, 17.98, .3, 260);
// 18-21.5 hold two: a cheeky groove; every power costs your turn
whoosh(fx, 17.82, .4, .45); boom(fx, 18, .7, 1.4);
['Eb', 'Bb', 'Ab'].forEach((c, i) => bounce(18 + i * 2, c, .9)); boom(fx, W.costs, .6, 1); wood(fx, W.turn, .4, 900);
// 21.5-24.6 pick your moment: drums out, a heartbeat, the fuse
gainBus(drums, t => t >= 21.5 && t < 24.6 ? 0 : 1); gainBus(bass, t => t >= 21.5 && t < 24.6 ? .2 : 1); gainBus(keys, t => t >= 21.5 && t < 24.6 ? .15 : 1);
pad(pads, 21.5, 3.2, [36, 43, 48, 51], .75, 700, .1, .05); boom(fx, 21.5, .5, 1.4); revCymbal(fx, 21.5, .6, .3);
for (const t of [21.6, 21.85, 22.6, 22.85, 23.6, 23.85, 24.1, 24.3, 24.45]) kick(fx, t, .65, .3);
for (let k = 0; k < 20; k++) tick(fx, 22.1 + k * .125, .05 + k * .008, 2400 + k * 90, k % 2 ? .4 : -.4);
riser(fx, 23.4, 24.58, .55, 240); revCymbal(fx, 25.17, 1.6, .55);
// 24.6 the bomb; 25.17 the blast; the board goes red
boom(fx, 24.6, .6, 1); boom(fx, 25.17, 1.35, 3); crash(fx, 25.17, .8, 3);
drive(25.0, 4, 'Cm', { v: .95 }); drive(27.0, 4, 'Ab', { v: .8 });
const win = 26.92; boom(fx, win, 1.1, 2.4); crash(fx, win, .6, 2.6); [67, 72, 75, 79, 84].forEach((m, i) => chime(keys, win + .05 + i * .11, m, .5, i % 2 ? .4 : -.4, 1)); glitter(fx, win, 2.2, 50, .1);
drive(29, 4, 'Bb', { v: .7, clapOn: false });
// 30.9-33.5 friends, the computer, online
whoosh(fx, 30.72, .4, .45); boom(fx, 30.9, .8, 1.6);
drive(31, 2, 'Eb', { v: .85 }); drive(32, 2, 'Bb', { v: .85 }); drive(33, 1, 'Cm', { v: .85, fill: true });
for (const [t, m] of [[W.friends, 75], [W.computer, 79], [W.online, 82]]) { pop(fx, t, m, .55); boom(fx, t, .35, .7); }
// 33.5-37 end card
boom(fx, 33.5, 1.2, 3); crash(fx, 33.5, .7, 3.2); sub808(bass, 33.5, 2.2, 36, .9); pad(pads, 33.5, 3.5, [48, 55, 60, 63, 67, 72], 1, 2400, .02, 1.4);
[72, 75, 79, 84].forEach((m, i) => bell(keys, 33.55 + i * .2, m, .4, i % 2 ? .4 : -.4));
for (let i = 0; i < 7; i++) pop(fx, 34.4 + i * .07, 72 + i * 2, .35, -.6 + i * .2);
boom(fx, W.mode, .8, 2); glitter(fx, W.mode, 2.2, 60, .1); sub808(bass, 35.5, 1.5, 39, .8); pad(pads, 35.5, 1.5, [51, 58, 63, 67, 70], .8, 2600, .02, 1);
[84, 87, 91].forEach((m, i) => bell(keys, 35.55 + i * .09, m, .4));

// ---------- voices
const nar = bus(), cast = bus();
const PAN = { volt: -.28, shade: -.2, zorp: .2, astro: .28 };
const spans = [];
for (const [id, t, who] of TL.VO) {
    const x = readWav(path.join(BUILD, 'voice', id + '.wav')), i0 = Math.round(t * SR);
    const g = who === 'n' ? 1 : id === 'shade1' ? 1.7 : id === 'astro2' ? 1.05 : .92;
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
const LV = [[0, .9], [2.45, .9], [2.5, 1.08], [5.5, 1.1], [16.45, 1], [16.5, .7], [18, .75], [21.5, .6], [24.55, .75], [24.6, 1.15], [27, 1], [30.9, .9], [33.5, 1.05], [37, .9]];
gainBus(music, t => { for (let i = 0; i < LV.length - 1; i++) if (t < LV[i + 1][0]) { const [a, x] = LV[i], [b, y] = LV[i + 1]; return x + (y - x) * (t - a) / (b - a); } return .9; });
const fxOut = bus(); mixInto(fxOut, fx, 1); mixInto(fxOut, freeverb(fx, .82, .35, 1), .4); normalize(fxOut, .7);
const game = bus(); { const x = readStereo(fs.readFileSync(path.join(OUT, 'game.wav'))); game.L.set(x.L.subarray(0, N)); game.R.set(x.R.subarray(0, N)); } mixInto(game, freeverb(game, .7, .4, 1), .18);
function readStereo(b) { let o = 12, f = null; while (o < b.length) { const id = b.toString('ascii', o, o + 4), sz = b.readUInt32LE(o + 4); if (id === 'fmt ') f = { fmt: b.readUInt16LE(o + 8), ch: b.readUInt16LE(o + 10), bits: b.readUInt16LE(o + 22) }; if (id === 'data') { const by = f.bits / 8, n = Math.min(sz, b.length - o - 8) / (by * f.ch) | 0, L = new Float32Array(Math.max(n, N)), R = new Float32Array(Math.max(n, N)); for (let i = 0; i < n; i++) for (let c = 0; c < f.ch; c++) { const q = o + 8 + (i * f.ch + c) * by; const v = f.bits === 16 ? b.readInt16LE(q) / 32768 : f.bits === 24 ? b.readIntLE(q, 3) / 8388608 : b.readFloatLE(q); if (c === 0) L[i] = v; else R[i] = v; } return { L, R }; } o += 8 + sz + (sz & 1); } }
const dM = duckCurve(vox, -11, .015, .28), dS = duckCurve(vox, -8, .015, .2), dG = duckCurve(vox, -8, .015, .18);
const G = { m: .5, f: .6, g: .55, v: 1.15 };
const mix = bus(), nov = bus();
for (let i = 0; i < N; i++) for (const c of ['L', 'R']) { nov[c][i] = music[c][i] * G.m + fxOut[c][i] * G.f + game[c][i] * G.g; mix[c][i] = music[c][i] * G.m * dM[i] + fxOut[c][i] * G.f * dS[i] + game[c][i] * G.g * dG[i] + vox[c][i] * G.v; }
const kw = () => { const h = new S.Biquad().set('hp', 100, .5), s = new S.Biquad().set('hs', 1500, .7, 4); return x => s.p(h.p(x)); };
{ const kv = kw(), kb = kw(); const acc = spans.map(() => [0, 0]);
    for (let i = 0; i < N; i++) { const t = i / SR, vv = kv(vox.L[i] * G.v), b = kb(mix.L[i] - vox.L[i] * G.v); spans.forEach((s, k) => { if (t >= s[0] && t < s[1]) { acc[k][0] += vv * vv; acc[k][1] += b * b; } }); }
    console.log('voice over bed, K-weighted dB:', TL.VO.map((x, k) => x[0] + ' ' + (10 * Math.log10(acc[k][0] / acc[k][1])).toFixed(1)).join('  ')); }
for (const b of [mix, nov]) { const fade = .7 * SR | 0; for (let i = 0; i < fade; i++) { const g = 1 - i / fade; b.L[N - fade + i] *= g; b.R[N - fade + i] *= g; } master(b, 1.05); normalize(b, .95); }
for (const [n, b] of [['mix', mix], ['novoice', nov], ['music', music], ['voice', vox]]) writeWav(path.join(OUT, n + '.wav'), b);
console.log('peaks music', peak(music).toFixed(2), 'game', peak(game).toFixed(2), 'fx', peak(fxOut).toFixed(2));
