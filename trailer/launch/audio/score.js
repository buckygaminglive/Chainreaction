// The score, transitions and final mix for the FISSILE 3.0 launch trailer. 120 BPM, C minor.
// The two films keep their own sound: the game's intro and victory clips are placed at the cue times
// logged during capture, with the gains and pitch glides the game uses (src/main.ts).
//   node audio/score.js -> build/audio/{mix,novoice,music,voice}.wav
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { BUILD, ffmpeg } = require('../lib/deps');
const TL = require('../timeline');
const DUR = TL.DUR, S = require('./synth')(DUR);
const { SR, N, bus, kick, boom, clap, snare, hat, shaker, crash, revCymbal, riser, whoosh, pad, bell, chime, pop, sub808, bassNote, freeverb, pingpong, mixInto, eq, compress, duckCurve, gainBus, master, normalize, writeWav, readWav, peak, glitter, tick, wood, piano } = S;
const OUT = path.join(BUILD, 'audio');
const drums = bus(), bass = bus(), keys = bus(), pads = bus(), fx = bus(), send = bus(), cine = bus();
const B = .5, W = TL.WORDS;
const CH = { Cm: [36, 60, 63, 67, 72], Ab: [32, 56, 60, 63, 68], Eb: [39, 58, 63, 67, 70], Bb: [34, 58, 62, 65, 70], Fm: [41, 56, 60, 65, 68], G: [43, 55, 59, 62, 67] };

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

// ---------- the game's film sounds ----------
const clipCache = {};
function decode(f) {
    if (clipCache[f]) return clipCache[f];
    const b = execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', f, '-ac', '2', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
    const x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), n = x.length / 2, L = new Float32Array(n), R = new Float32Array(n);
    for (let i = 0; i < n; i++) { L[i] = x[2 * i]; R[i] = x[2 * i + 1]; }
    return clipCache[f] = { L, R, n };
}
const AUD = path.join(__dirname, '..', '..', '..', 'public', 'audio');
/** Plays a clip that started at film time `at` (it may have started before a cut: only what is after `from` sounds),
 *  stopping at `until` with a fade. rate/rateTo/rateTime: the game's pitch glide. loop + fadeIn as the game. */
function film(name, at, { gain = 1, from = -1e9, until = DUR, fadeOut = .08, rate = 1, rateTo, rateTime = 1, loop = false, fadeIn = 0 } = {}) {
    const c = decode(path.join(AUD, name)); let p = 0;
    const i0 = Math.max(0, Math.round(Math.max(at, from) * SR)), i1 = Math.min(N, Math.round((until + fadeOut) * SR));
    for (let i = Math.round(at * SR); i < i1; i++) {
        const t = i / SR, el = t - at, r = rateTo === undefined ? rate : rate + (rateTo - rate) * Math.min(1, el / rateTime);
        if (p >= c.n - 1) { if (loop) p -= c.n - 1; else break; }
        if (i >= i0) {
            const k = p | 0, f = p - k, g = gain * (fadeIn ? Math.min(1, el / fadeIn) : 1) * (t > until ? Math.max(0, 1 - (t - until) / fadeOut) : 1) * (t - Math.max(at, from) < .01 ? (t - Math.max(at, from)) / .01 : 1);
            cine.L[i] += (c.L[k] + (c.L[k + 1] - c.L[k]) * f) * g; cine.R[i] += (c.R[k] + (c.R[k + 1] - c.R[k]) * f) * g;
        }
        p += r;
    }
}
// the intro, from .45 s into the capture: cue times are the log's minus .45
const iSh = TL.SHOTS[0], iAt = ms => iSh[3] + ms / 1000 - iSh[2], iEnd = iSh[4];
film('intro/plane.mp3', iAt(16.7), { gain: .55, from: 0, until: iEnd + .3, fadeOut: .5 });
film('intro/release.mp3', iAt(183), { gain: .8, from: 0 });
film('intro/whistle.mp3', iAt(1150), { gain: .42, rate: 1.12, rateTo: .7, rateTime: 2.2 });
film('intro/wind.wav', iAt(1400), { gain: .5, loop: true, fadeIn: .9, until: iAt(3150), fadeOut: .6 });
film('intro/dive.mp3', iAt(3150), { gain: .9 });
film('intro/boom.mp3', iAt(4417), { gain: 1 });
// the victory film: three shots of it
const vic = JSON.parse(fs.readFileSync(path.join(BUILD, 'clips', 'P', 'victory', 'sfx.json'))).snd.map(x => x[0] / 1000);
const [v1, v2, v3] = TL.SHOTS.filter(s => s[1] === 'victory');
const shock = vic[4], v3from = shock - TL.WINNER_LEAD;
const at1 = s => v1[3] + s - v1[2], at2 = s => v2[3] + s - v2[2], at3 = s => v3[3] + s - v3from;
film('victory/critical.mp3', at1(vic[0]), { gain: .5, from: v1[3], until: v1[4] });
film('victory/exit.mp3', at1(vic[1]), { gain: .8, until: v1[4] + .2, fadeOut: .3 });
film('intro/whistle.mp3', at1(vic[2]), { gain: .4, rate: 1.15, rateTo: .62, rateTime: 3.4, until: v1[4], fadeOut: .25 });
film('victory/blast.mp3', at2(vic[3]), { gain: 1, until: v3[3] + .6, fadeOut: 1.2 });
film('victory/shock.mp3', at3(vic[4]), { gain: .95 });
film('victory/aftermath.wav', at3(vic[5]), { gain: .3, loop: true, fadeIn: 1.5, until: v3[4], fadeOut: .5 });

// ---------- the score ----------
// 0-4.25 the drop: the film carries it; a low hit on frame 0, a pulse under the plane, a riser into the reactor
boom(fx, 0, .9, 2.4); sub808(bass, 0, 1.4, 36, .7); pad(pads, 0, 4.4, [36, 43, 48, 51, 55], .55, 800, .3, .4);
for (const t of [.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.25, 3.5, 3.625, 3.75, 3.875]) kick(drums, t, t < 2.4 ? .35 : .55, .3);
riser(fx, 2.7, 4.22, .4, 260); revCymbal(fx, 4.25, 1.2, .45);
// 4.25-11 the rules
boom(fx, 4.25, 1.15, 2.6); crash(fx, 4.25, .6, 2.4);
drive(4.25, 3, 'Cm'); drive(5.75, 3, 'Ab'); drive(7.25, 3, 'Eb'); drive(8.75, 4, 'Bb', { fill: true }); drive(10.75, 1, 'Bb', { v: .6, arp: false });
for (const t of [5.75, 7.25, 8.75]) { whoosh(fx, t - .2, .38, .45, t % 1 ? 1 : -1); boom(fx, t, .6, 1); }
boom(fx, W.board, .6, 1.2);
// 11-21 game night: a cheeky bounce, the tap, Astro's loss
whoosh(fx, 10.8, .4, .45); boom(fx, 11, .7, 1.4);
['Cm', 'Ab', 'Eb', 'Bb', 'Cm'].forEach((c, i) => { if (11 + i * 2 < TL.TAPS.volt - .3) bounce(11 + i * 2, c, .75); });
gainBus(drums, t => t >= 15.6 && t < 16.45 ? .2 : 1); riser(fx, 15.4, 16.42, .4, 240);
boom(fx, TL.TAPS.volt, 1.3, 3); crash(fx, TL.TAPS.volt, .7, 2.6); glitter(fx, TL.TAPS.volt, 1.6, 44, .1);
drive(16.5, 4, 'Cm', { v: .75 }); drive(18.5, 4, 'Ab', { v: .7 }); [67, 72, 75, 79, 84].forEach((m, i) => chime(keys, 18.9 + i * .11, m, .45, i % 2 ? .4 : -.4, 1));
riser(fx, 20.2, 20.98, .35, 260);
// 21-29.5 chaos powers: the card at "power", then a slot every three beats
whoosh(fx, 20.82, .4, .45); boom(fx, 21, .9, 2); crash(fx, 21, .45, 2);
drive(21, 3, 'Cm'); drive(22.5, 2, 'Ab');
boom(fx, W.power, 1, 2); crash(fx, W.power, .45, 2); glitter(fx, W.power, 1.4, 44, .1); [72, 75, 79, 84, 87].forEach((m, i) => chime(keys, W.power + .02 + i * .07, m, .42, i % 2 ? .4 : -.4, 1));
const SLOT = { bomb: 'Cm', freeze: 'Fm', steal: 'Eb', blackhole: 'G' };
for (const [k, t0, t1] of TL.MONTAGE) { whoosh(fx, t0 - .2, .42, .5, (t0 * 2) % 2 ? 1 : -1); boom(fx, t0, .75, 1.2); crash(fx, t0, .22, 1.4); drive(t0, Math.round((t1 - t0) / B), SLOT[k], { fill: k === 'blackhole' }); }
// 29.5-32.125 seven modes, a hit on every dotted eighth
for (let k = 0; k < 7; k++) { const t = 29.5 + k * .375; boom(fx, t, .5, .6); pop(fx, t, 72 + k * 2, .3, -.6 + k * .2); kick(drums, t, .9); }
drive(29.5, 5, 'Ab', { v: .7, arp: false, clapOn: false }); hat(drums, 32, .3, true, .25);
// 32.125-41.5 ten players, Nova, online
whoosh(fx, 31.95, .4, .45); boom(fx, 32.125, .8, 1.6);
drive(32.125, 5, 'Eb', { v: .85 }); drive(34.625, 1, 'Eb', { v: .5, arp: false });
for (const t of [W.ten, W.phone]) { pop(fx, t, 79, .5); boom(fx, t, .3, .6); }
boom(fx, 34.75, .8, 1.8); crash(fx, 34.75, .35, 2);
drive(34.75, 4, 'Ab', { v: .7 }); drive(36.75, 5, 'Fm', { v: .6, clapOn: false }); pad(pads, 37, 2.2, [53, 56, 60, 65], .5, 2600, .1, .5);
whoosh(fx, 39.05, .4, .45); boom(fx, 39.25, .8, 1.6); drive(39.25, 4, 'Bb', { v: .85 }); boom(fx, W.ranks, .5, 1); riser(fx, 40.4, 41.48, .4, 260);
// 41.5-53 the win: the band drops out under the film, a heartbeat, then the fanfare lands with the winner
pad(pads, 41.5, 4.8, [36, 43, 48, 51], .7, 700, .2, .2);
for (const t of [42.6, 42.85, 43.6, 43.85, 44.35, 44.6]) kick(fx, t, .5, .3);
riser(fx, 45.0, 46.3, .35, 220);
sub808(bass, at2(vic[3]), 2.6, 31, .9);
const win = at3(vic[5]) + .52;
pad(pads, at3(vic[4]), 3.6, [48, 55, 60, 63, 67], .8, 2600, .3, 1);
[67, 72, 75, 79, 84].forEach((m, i) => chime(keys, win + i * .11, m, .5, i % 2 ? .4 : -.4, 1)); glitter(fx, win, 2.2, 50, .1);
drive(51, 4, 'Ab', { v: .55, clapOn: false }); riser(fx, 51.8, 52.98, .5, 260);
// 53-57 end card
boom(fx, 53, 1.2, 3); crash(fx, 53, .7, 3.2); sub808(bass, 53, 2.2, 36, .9); pad(pads, 53, 4, [48, 55, 60, 63, 67, 72], 1, 2400, .02, 1.4);
[72, 75, 79, 84].forEach((m, i) => bell(keys, 53.05 + i * .2, m, .4, i % 2 ? .4 : -.4));
boom(fx, W.chain, .8, 2); glitter(fx, W.chain, 2.2, 60, .1); sub808(bass, 55.5, 1.5, 39, .8); pad(pads, 55.5, 1.5, [51, 58, 63, 67, 70], .8, 2600, .02, 1);
[84, 87, 91].forEach((m, i) => bell(keys, 55.6 + i * .09, m, .4));

// ---------- voices
const nar = bus(), cast = bus();
const PAN = { volt: -.28, shade: -.2, zorp: .2, astro: .28, nova: .12 };
const spans = [];
for (const [id, t, who] of TL.VO) {
    const x = readWav(path.join(BUILD, 'voice', id + '.wav')), i0 = Math.round(t * SR);
    const g = who === 'n' ? (id === 'win' ? 1.9 : 1) : id === 'astro2' ? 1.05 : .92;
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
// the band under the films: low under the drop, out under the victory until the winner
const LV = [[0, .7], [4.2, .7], [4.25, 1.08], [11, .9], [16.45, 1.1], [21, .9], [23.4, .95], [23.5, 1.08], [29.5, 1], [41.3, 1], [41.5, .5], [46.2, .35], [46.4, .2], [49.4, .25], [50.5, .9], [53, 1.05], [57, .9]];
gainBus(music, t => { for (let i = 0; i < LV.length - 1; i++) if (t < LV[i + 1][0]) { const [a, x] = LV[i], [b, y] = LV[i + 1]; return x + (y - x) * (t - a) / (b - a); } return .9; });
const fxOut = bus(); mixInto(fxOut, fx, 1); mixInto(fxOut, freeverb(fx, .82, .35, 1), .4); normalize(fxOut, .7);
normalize(cine, .95);
const game = bus(); { const x = readStereo(fs.readFileSync(path.join(OUT, 'game.wav'))); game.L.set(x.L.subarray(0, N)); game.R.set(x.R.subarray(0, N)); } mixInto(game, freeverb(game, .7, .4, 1), .18);
// the game sounds sit lower under the busiest lines
const GL = [[8.7, 10.8, .7], [16.9, 20.8, .55], [21, 22.8, .7], [32.1, 34.3, .7], [34.75, 39.25, .7]];
gainBus(game, t => { for (const [a, b, g] of GL) if (t >= a && t < b) return g; return 1; });
function readStereo(b) { let o = 12, f = null; while (o < b.length) { const id = b.toString('ascii', o, o + 4), sz = b.readUInt32LE(o + 4); if (id === 'fmt ') f = { fmt: b.readUInt16LE(o + 8), ch: b.readUInt16LE(o + 10), bits: b.readUInt16LE(o + 22) }; if (id === 'data') { const by = f.bits / 8, n = Math.min(sz, b.length - o - 8) / (by * f.ch) | 0, L = new Float32Array(Math.max(n, N)), R = new Float32Array(Math.max(n, N)); for (let i = 0; i < n; i++) for (let c = 0; c < f.ch; c++) { const q = o + 8 + (i * f.ch + c) * by; const v = f.bits === 16 ? b.readInt16LE(q) / 32768 : f.bits === 24 ? b.readIntLE(q, 3) / 8388608 : b.readFloatLE(q); if (c === 0) L[i] = v; else R[i] = v; } return { L, R }; } o += 8 + sz + (sz & 1); } }
const dM = duckCurve(vox, -14, .015, .28), dS = duckCurve(vox, -13, .015, .2), dG = duckCurve(vox, -15, .015, .18), dC = duckCurve(vox, -14, .015, .2);
// the blast keeps most of its punch under the tail of "bang"
for (let i = Math.round(46.28 * SR); i < Math.round(47.2 * SR); i++) dC[i] = Math.sqrt(dC[i]) * .3 + .7;
const G = { m: .5, f: .6, g: .55, c: .62, v: 1.3 };
const mix = bus(), nov = bus();
for (let i = 0; i < N; i++) for (const c of ['L', 'R']) { nov[c][i] = music[c][i] * G.m + fxOut[c][i] * G.f + game[c][i] * G.g + cine[c][i] * G.c; mix[c][i] = music[c][i] * G.m * dM[i] + fxOut[c][i] * G.f * dS[i] + game[c][i] * G.g * dG[i] + cine[c][i] * G.c * dC[i] + vox[c][i] * G.v; }
const kw = () => { const h = new S.Biquad().set('hp', 100, .5), s = new S.Biquad().set('hs', 1500, .7, 4); return x => s.p(h.p(x)); };
{ const kv = kw(), kb = kw(); const acc = spans.map(() => [0, 0]);
    for (let i = 0; i < N; i++) { const t = i / SR, vv = kv(vox.L[i] * G.v), b = kb(mix.L[i] - vox.L[i] * G.v); spans.forEach((s, k) => { if (t >= s[0] && t < s[1]) { acc[k][0] += vv * vv; acc[k][1] += b * b; } }); }
    console.log('voice over bed, K-weighted dB:', TL.VO.map((x, k) => x[0] + ' ' + (10 * Math.log10(acc[k][0] / acc[k][1])).toFixed(1)).join('  ')); }
for (const b of [mix, nov]) { const fade = .7 * SR | 0; for (let i = 0; i < fade; i++) { const g = 1 - i / fade; b.L[N - fade + i] *= g; b.R[N - fade + i] *= g; } master(b, 1.05); normalize(b, .95); }
for (const [n, b] of [['mix', mix], ['novoice', nov], ['music', music], ['voice', vox], ['cine', cine]]) writeWav(path.join(OUT, n + '.wav'), b);
console.log('peaks music', peak(music).toFixed(2), 'game', peak(game).toFixed(2), 'fx', peak(fxOut).toFixed(2), 'cine', peak(cine).toFixed(2));
// which bed is in the way, for any line under 10 dB
{ const parts = { music: (c, i) => music[c][i] * G.m * dM[i], fx: (c, i) => fxOut[c][i] * G.f * dS[i], game: (c, i) => game[c][i] * G.g * dG[i], cine: (c, i) => cine[c][i] * G.c * dC[i] };
    const rows = [];
    TL.VO.forEach((x, k) => { const [a, b] = spans[k]; const kv = kw(), e = { voice: 0 }, f = {}; for (const p in parts) { f[p] = kw(); e[p] = 0; }
        for (let i = Math.round(a * SR); i < Math.min(N, Math.round(b * SR)); i++) { const q = kv(vox.L[i] * G.v); e.voice += q * q; for (const p in parts) { const y = f[p](parts[p]('L', i)); e[p] += y * y; } }
        const r = p => (10 * Math.log10(e.voice / e[p])).toFixed(1); if (Object.keys(parts).some(p => e.voice / e[p] < 10)) rows.push(x[0] + ': ' + Object.keys(parts).map(p => p + ' ' + r(p)).join(' ')); });
    console.log(rows.join('\n')); }
