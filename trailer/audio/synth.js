// Synth and mixing library for the Bucky video kits: every instrument, effect and sound used in
// the trailers and shorts, synthesized from scratch (no samples), on 48 kHz stereo float buses.
// Taken out of the Bucky Housing short's score.js so each video only writes its arrangement.
//   const S = require('./synth')(30);      // a 30 s timeline
//   const drums = S.bus(); S.kick(drums, 0.5); ... S.writeWav('mix.wav', S.master(...))
// All times are seconds; m = MIDI note; v = level; p = pan (-1..1).
module.exports = function synth(DUR, SR = 48000) {
const fs = require('fs');
const N = Math.ceil(DUR * SR);
// ---------------- utilities ----------------
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
let seed = 31337;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const noise = () => rnd() * 2 - 1;
const bus = () => ({ L: new Float32Array(N), R: new Float32Array(N) });
const put = (b, i, l, r = l) => { if (i >= 0 && i < N) { b.L[i] += l; b.R[i] += r; } };
const pan = (x, p) => [x * Math.cos((p + 1) * Math.PI / 4), x * Math.sin((p + 1) * Math.PI / 4)];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
function blep(t, dt) { if (t < dt) { t /= dt; return t + t - t * t - 1; } if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; } return 0; }
function osc(type, ph, dt) {
    if (type === 'saw') return 2 * ph - 1 - blep(ph, dt);
    if (type === 'sq') return (ph < .5 ? 1 : -1) + blep(ph, dt) - blep((ph + .5) % 1, dt);
    return Math.sin(2 * Math.PI * ph);
}
class Biquad {
    constructor() { this.x1 = this.x2 = this.y1 = this.y2 = 0; this.set('lp', 1000, .707); }
    set(type, f, q = .707, gainDb = 0) {
        f = Math.min(Math.max(f, 10), SR * .45);
        const w = 2 * Math.PI * f / SR, c = Math.cos(w), s = Math.sin(w), a = s / (2 * q);
        let b0, b1, b2, a0, a1, a2;
        if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a; }
        else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a; }
        else if (type === 'bp') { b0 = a; b1 = 0; b2 = -a; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a; }
        else if (type === 'peak') { const A = Math.pow(10, gainDb / 40); b0 = 1 + a * A; b1 = -2 * c; b2 = 1 - a * A; a0 = 1 + a / A; a1 = -2 * c; a2 = 1 - a / A; }
        else if (type === 'hs') {
            const A = Math.pow(10, gainDb / 40), sq = 2 * Math.sqrt(A) * a;
            b0 = A * ((A + 1) + (A - 1) * c + sq); b1 = -2 * A * ((A - 1) + (A + 1) * c); b2 = A * ((A + 1) + (A - 1) * c - sq);
            a0 = (A + 1) - (A - 1) * c + sq; a1 = 2 * ((A - 1) - (A + 1) * c); a2 = (A + 1) - (A - 1) * c - sq;
        }
        this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
        return this;
    }
    p(x) {
        const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
        this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
        return y;
    }
}
function sine(b, t, f, len, v = .3, p = 0, att = .004, decay = 0) {
    const i0 = Math.round(t * SR), n = Math.round(len * SR);
    let ph = 0;
    for (let i = 0; i < n; i++) {
        const tt = i / SR;
        ph += 2 * Math.PI * (typeof f === 'function' ? f(tt) : f) / SR;
        const env = Math.min(1, tt / att) * (decay ? Math.exp(-tt * decay) : (tt > len - .02 ? (len - tt) / .02 : 1));
        const [l, r] = pan(Math.sin(ph) * env * v, p);
        put(b, i0 + i, l, r);
    }
}
function noiseBurst(b, t, len, v, type, f, q, decay, p = 0, att = .001) {
    const i0 = Math.round(t * SR), n = Math.round(len * SR), fl = new Biquad().set(type, f, q);
    for (let i = 0; i < n; i++) {
        const tt = i / SR, env = Math.min(1, tt / att) * Math.exp(-tt * decay);
        const [l, r] = pan(fl.p(noise()) * env * v, p);
        put(b, i0 + i, l, r);
    }
}

// ---------------- drums ----------------
function kick(b, t, v = 1, len = .42) {
    const i0 = Math.round(t * SR), n = Math.round(len * SR);
    let ph = 0;
    const hp = new Biquad().set('hp', 3000, .7);
    for (let i = 0; i < n; i++) {
        const tt = i / SR;
        const f = 46 + 120 * Math.exp(-tt * 30) + 24 * Math.exp(-tt * 8);
        ph += 2 * Math.PI * f / SR;
        const env = tt < .003 ? tt / .003 : Math.exp(-(tt - .003) * 7);
        let s = Math.sin(ph) * env + hp.p(noise()) * Math.exp(-tt * 300) * .3;
        s = Math.tanh(s * 1.6) / Math.tanh(1.6);
        put(b, i0 + i, s * v);
    }
}
function boom(b, t, v = 1, len = 2.2) {
    const i0 = Math.round(t * SR), n = Math.round(len * SR);
    let ph = 0;
    const lp = new Biquad().set('lp', 380, .8), lp2 = new Biquad().set('lp', 2600, .6);
    for (let i = 0; i < n; i++) {
        const tt = i / SR;
        ph += 2 * Math.PI * (32 + 64 * Math.exp(-tt * 9)) / SR;
        const sub = Math.sin(ph) * Math.exp(-tt * 2.6) * (tt < .006 ? tt / .006 : 1);
        const th = lp.p(noise()) * Math.exp(-tt * 3.4) * 1.5;
        const crack = lp2.p(noise()) * Math.exp(-tt * 40) * .7;
        const s = Math.tanh((sub * 1.1 + th + crack) * 1.3) * v;
        put(b, i0 + i, s * (1 + .08 * Math.sin(tt * 31)), s * (1 - .08 * Math.sin(tt * 31)));
    }
}
function clap(b, t, v = 1, send = null, sendAmt = .5, len = .34) {
    const i0 = Math.round(t * SR), n = Math.round(len * SR);
    const bp = new Biquad().set('bp', 1500, .8), hp = new Biquad().set('hp', 650, .7);
    for (let i = 0; i < n; i++) {
        const tt = i / SR;
        const bursts = [0, .009, .019, .028].reduce((a, o) => a + (tt >= o ? Math.exp(-(tt - o) * 170) : 0), 0);
        const tail = Math.exp(-tt * 15);
        const s = hp.p(bp.p(noise())) * (bursts * .6 + tail * .85) * v * 1.7;
        const [l, r] = pan(s, (rnd() - .5) * .2);
        put(b, i0 + i, l, r);
        if (send) put(send, i0 + i, s * sendAmt);
    }
}
function snare(b, t, v = 1, len = .2) {
    const i0 = Math.round(t * SR), n = Math.round(len * SR);
    const bp = new Biquad().set('bp', 2200, .7);
    let ph = 0;
    for (let i = 0; i < n; i++) {
        const tt = i / SR;
        ph += 2 * Math.PI * (200 + 50 * Math.exp(-tt * 40)) / SR;
        const s = (bp.p(noise()) * Math.exp(-tt * 22) * 1.3 + Math.sin(ph) * Math.exp(-tt * 30) * .5) * v;
        put(b, i0 + i, s);
    }
}
function hat(b, t, v = .5, open = false, p = 0) {
    const i0 = Math.round(t * SR), len = open ? .34 : .06, n = Math.round(len * SR);
    const hp = new Biquad().set('hp', open ? 6800 : 8200, .8), pk = new Biquad().set('peak', 10500, 1.5, 4);
    for (let i = 0; i < n; i++) {
        const tt = i / SR;
        const env = Math.exp(-tt * (open ? 10 : 60)) * (tt < .001 ? tt / .001 : 1);
        const [l, r] = pan(pk.p(hp.p(noise())) * env * v, p);
        put(b, i0 + i, l, r);
    }
}
function shaker(b, t, v = .2, p = .3) {
    const i0 = Math.round(t * SR), n = Math.round(.07 * SR), bp = new Biquad().set('bp', 7000, 1.2);
    for (let i = 0; i < n; i++) { const tt = i / SR, env = Math.sin(Math.PI * Math.min(1, tt / .07)) ** 2; const [l, r] = pan(bp.p(noise()) * env * v, p); put(b, i0 + i, l, r); }
}
function crash(b, t, v = .6, len = 2.4) {
    const i0 = Math.round(t * SR), n = Math.round(len * SR);
    const hpL = new Biquad().set('hp', 4200, .6), hpR = new Biquad().set('hp', 4200, .6);
    for (let i = 0; i < n; i++) {
        const tt = i / SR, env = Math.exp(-tt * 1.8) * (tt < .003 ? tt / .003 : 1);
        put(b, i0 + i, hpL.p(noise()) * env * v * .9, hpR.p(noise()) * env * v * .9);
    }
}
function revCymbal(b, tEnd, len = 1.2, v = .5) {
    const i0 = Math.round((tEnd - len) * SR), n = Math.round(len * SR), hp = new Biquad().set('hp', 3500, .6);
    for (let i = 0; i < n; i++) { const k = i / n, s = hp.p(noise()) * Math.pow(k, 3) * v; put(b, i0 + i, s * (1 - k * .3), s * (.7 + k * .3)); }
}
function riser(b, t0, t1, v = .5, f0 = 300) {
    const i0 = Math.round(t0 * SR), n = Math.round((t1 - t0) * SR), bp = new Biquad();
    let ph = 0;
    for (let i = 0; i < n; i++) {
        const k = i / n;
        if (i % 32 === 0) bp.set('bp', f0 * Math.pow(25, k), 1.6);
        ph += 2 * Math.PI * (160 * Math.pow(8, k)) / SR;
        const s = (bp.p(noise()) * 1.2 + Math.sin(ph) * .1) * Math.pow(k, 2) * v;
        put(b, i0 + i, s * (.8 + .2 * Math.sin(k * 40)), s * (.8 + .2 * Math.cos(k * 40)));
    }
}
function whoosh(b, t, len = .4, v = .5, dir = 1, fLo = 400, fHi = 3600) {
    const i0 = Math.round((t - len * .6) * SR), n = Math.round(len * SR), bp = new Biquad();
    for (let i = 0; i < n; i++) {
        const k = i / n;
        if (i % 32 === 0) bp.set('bp', fLo + (fHi - fLo) * Math.sin(k * Math.PI), 1.1);
        const env = Math.pow(Math.sin(k * Math.PI), 1.6);
        const [l, r] = pan(bp.p(noise()) * env * v * 1.6, clamp((k * 2 - 1) * dir, -1, 1));
        put(b, i0 + i, l, r);
    }
}

// ---------------- tonal instruments ----------------
// House piano (Korg M1-ish): stretched partials, fast bright attack, bell-like body, two detuned voices
function piano(b, t, notes, v = .5, len = .5, p = 0, bright = 1) {
    for (const m of notes) {
        const f0 = hz(m), i0 = Math.round(t * SR), n = Math.round((len + .35) * SR);
        const parts = [];
        for (let k = 1; k <= 10; k++) parts.push({ f: f0 * k * (1 + .00035 * k * k), a: Math.pow(k, -1.15) * (k === 2 ? 1.25 : 1) * (k === 4 ? .8 : 1), d: 2.2 + k * 1.6 / bright, ph: rnd() * 6.28 });
        const det = [1, 1.0035];
        for (let i = 0; i < n; i++) {
            const tt = i / SR;
            const rel = tt > len ? Math.exp(-(tt - len) * 14) : 1;
            let s = 0;
            for (const q of parts) {
                if (q.f > 15000) continue;
                const e = Math.exp(-tt * q.d);
                if (e < 1e-4) continue;
                for (const d of det) s += Math.sin(q.ph + 2 * Math.PI * q.f * d * tt) * q.a * e * .5;
            }
            const att = tt < .002 ? tt / .002 : 1;
            const [l, r] = pan(s * v * att * rel * .32, p + (m % 12 - 6) * .02);
            put(b, i0 + i, l, r);
        }
        // hammer click
        noiseBurst(b, t, .02, v * .12, 'bp', 2600, 1.2, 260, p);
    }
}
function bassNote(b, t, len, m, v = 1) {
    const i0 = Math.round(t * SR), n = Math.round((len + .02) * SR);
    const f = hz(m), dt = f / SR, lp = new Biquad();
    let p1 = rnd(), p2 = 0;
    for (let i = 0; i < n; i++) {
        const tt = i / SR;
        if (i % 16 === 0) lp.set('lp', 140 + 900 * Math.exp(-tt * 18), 1.3);
        p1 = (p1 + dt) % 1; p2 = (p2 + dt) % 1;
        const env = (tt < .003 ? tt / .003 : 1) * (tt > len ? Math.exp(-(tt - len) * 120) : 1) * (.8 + .2 * Math.exp(-tt * 10));
        const s = (Math.tanh(lp.p(osc('saw', p1, dt)) * 1.6) * .45 + Math.sin(2 * Math.PI * p2) * .75) * env * v;
        put(b, i0 + i, s);
    }
}
function pad(b, t, len, notes, v = 1, cutoff = 1800, att = .3, rel = .5) {
    const i0 = Math.round(t * SR), n = Math.round((len + rel) * SR);
    const voices = [];
    notes.forEach((m, k) => { for (let d = 0; d < 4; d++) voices.push({ f: hz(m) * Math.pow(2, (d - 1.5) * 7 / 1200), ph: rnd(), p: ((d + k) % 2 ? 1 : -1) * (.25 + .2 * d) }); });
    const lpL = new Biquad().set('lp', cutoff, .6), lpR = new Biquad().set('lp', cutoff, .6);
    for (let i = 0; i < n; i++) {
        const tt = i / SR;
        const env = Math.min(1, tt / att) * (tt > len ? Math.exp(-(tt - len) / rel * 4) : 1);
        let l = 0, r = 0;
        for (const q of voices) { const dt = q.f / SR; q.ph = (q.ph + dt) % 1; const s = osc('saw', q.ph, dt); l += s * (1 - q.p) * .5; r += s * (1 + q.p) * .5; }
        put(b, i0 + i, lpL.p(l) * env * v / voices.length * 2, lpR.p(r) * env * v / voices.length * 2);
    }
}
// a doorbell tone bar: free-bar partials, solenoid knock
function chime(b, t, m, v = .6, p = 0, decay = 1.2) {
    const f = hz(m);
    for (const [r, a, d] of [[1, 1, decay], [2.76, .42, decay * 2.3], [5.40, .2, decay * 4.5], [8.93, .08, decay * 8]]) {
        const i0 = Math.round(t * SR), n = Math.round(Math.min(3, 6 / d) * SR);
        let ph = rnd() * 6;
        for (let i = 0; i < n; i++) {
            const tt = i / SR;
            ph += 2 * Math.PI * f * r / SR;
            const env = Math.min(1, tt / .0015) * Math.exp(-tt * d);
            const [l, rr] = pan(Math.sin(ph) * env * a * v * .5, p);
            put(b, i0 + i, l, rr);
        }
    }
    noiseBurst(b, t, .03, v * .25, 'bp', 1800, 1.5, 180, p);   // the striker
    sine(b, t, 140, .08, v * .25, p, .001, 50);                  // the solenoid thunk
}
function laser(b, t, m, v = .4, p = 0) {
    const f = hz(m);
    sine(b, t, tt => f * (1 + 1.6 * Math.exp(-tt * 45)), .26, v * .55, p, .002, 9);
    sine(b, t + .004, tt => f * 2.005 * (1 + 1.6 * Math.exp(-tt * 45)), .18, v * .14, -p, .002, 14);
    sine(b, t, tt => 900 * Math.exp(-tt * 30) + 120, .1, v * .35, 0, .001, 40);    // the pin hitting the ground
}
function tick(b, t, v = .2, f = 3200, p = 0) {
    const i0 = Math.round(t * SR), bp = new Biquad().set('bp', f, 3);
    for (let i = 0; i < SR * .025; i++) { const [l, r] = pan(bp.p(noise()) * Math.exp(-i / SR * 260) * v * 2.4, p); put(b, i0 + i, l, r); }
}
function uiClick(b, t, v = .5, f = 2300) {
    sine(b, t, f, .03, v * .5, 0, .0005, 160);
    noiseBurst(b, t, .012, v * .6, 'hp', 3000, .7, 400);
}
function wood(b, t, v = .3, f = 1800, p = 0) {                 // ticking clock / woodblock
    sine(b, t, tt => f * (1 + .2 * Math.exp(-tt * 200)), .07, v, p, .0008, 70);
    noiseBurst(b, t, .015, v * .4, 'bp', f * 1.5, 2, 300, p);
}
function cashRegister(b, t, v = .6) {
    for (const [f, d, o] of [[2093, 3.2, 0], [2637, 3.6, .06], [3136, 4.2, .12]]) {
        const i0 = Math.round((t + o) * SR), n = Math.round(1.1 * SR);
        let ph = 0, mp = 0;
        for (let i = 0; i < n; i++) {
            const tt = i / SR;
            mp += 2 * Math.PI * f * 1.41 / SR;
            ph += 2 * Math.PI * f / SR;
            const s = Math.sin(ph + Math.sin(mp) * 1.3 * Math.exp(-tt * 6)) * Math.exp(-tt * d) * v * .32;
            put(b, i0 + i, s * (o ? .8 : 1), s * (o ? 1 : .8));
        }
    }
    noiseBurst(b, t - .03, .09, v * .5, 'bp', 900, 1.4, 40);       // the drawer
    for (let k = 0; k < 14; k++) sine(b, t + .03 + k * .02 + rnd() * .02, 4200 + rnd() * 3000, .09, v * .06, rnd() * 2 - 1, .001, 45);
}
function coins(b, t0, t1, n, v = .2) {
    for (let k = 0; k < n; k++) {
        const t = t0 + (t1 - t0) * Math.pow(k / n, .8) + rnd() * .02, f = 3800 + rnd() * 2600, p = rnd() * 1.6 - .8;
        sine(b, t, f, .14, v, p, .0006, 28); sine(b, t, f * 1.47, .1, v * .5, p, .0006, 40);
    }
}
function scribble(b, t0, t1, v = .3) {
    const i0 = Math.round(t0 * SR), n = Math.round((t1 - t0) * SR), bp = new Biquad(), lp = new Biquad().set('lp', 900, .7);
    for (let i = 0; i < n; i++) {
        const tt = i / SR, k = i / n;
        const stroke = Math.pow(Math.abs(Math.sin(tt * Math.PI * 7.3 + Math.sin(tt * 19) * .6)), .7);
        if (i % 32 === 0) bp.set('bp', 2600 + 1600 * Math.sin(tt * 47) + 800 * Math.sin(tt * 13), 3);
        const env = Math.min(1, k / .06) * Math.min(1, (1 - k) / .1);
        const s = (bp.p(noise()) * .9 + lp.p(noise()) * .3) * stroke * env * v;
        put(b, i0 + i, s * .9, s);
    }
}
function stampHit(b, t, v = 1) {
    sine(b, t, tt => 95 * Math.exp(-tt * 6) + 38, .7, v * 1.1, 0, .001, 5.5);
    noiseBurst(b, t, .3, v * 1.1, 'lp', 1500, .7, 20);
    noiseBurst(b, t, .06, v * .7, 'bp', 320, 1.2, 60);                   // the wooden handle
    noiseBurst(b, t + .002, .02, v * .5, 'hp', 2500, .7, 300);           // paper slap
}
function keys(b, t, v = .25) {
    for (let k = 0; k < 9; k++) {
        const tt = t + k * .028 + rnd() * .02, p = rnd() * 1.2 - .6;
        for (const f of [3100 + rnd() * 2200, 5200 + rnd() * 2600]) sine(b, tt, f, .16, v * (.5 + rnd() * .5), p, .0005, 26);
    }
}
function lockClack(b, t, v = .6) {
    noiseBurst(b, t, .03, v * .7, 'bp', 2200, 3, 180);
    sine(b, t, 2210, .05, v * .25, 0, .0005, 90);
    noiseBurst(b, t + .055, .05, v, 'bp', 1400, 2, 120);
    sine(b, t + .055, tt => 180 * Math.exp(-tt * 30) + 70, .12, v * .6, 0, .001, 30);
    sine(b, t + .055, 3400, .06, v * .2, 0, .0005, 80);
}
function pop(b, t, m, v = .35, p = 0) {
    const f = hz(m);
    sine(b, t, tt => f * (.55 + .45 * Math.min(1, tt / .018)) * (1 - .06 * Math.exp(-tt * 20)), .22, v, p, .001, 13);
    sine(b, t, tt => f * 2 * (.55 + .45 * Math.min(1, tt / .018)), .12, v * .25, -p, .001, 22);
}
function bell(b, t, m, v = .3, p = 0) {
    const f = hz(m);
    sine(b, t, f, 1.1, v * .4, p, .002, 4.2); sine(b, t + .003, f * 2.01, .7, v * .14, -p, .002, 7); sine(b, t, f * 3.02, .4, v * .06, p, .002, 11);
}
function engine(b, t0, t1, v, rpm) {                  // diesel: firing pulses + rattle; rpm(k) in Hz of firing
    const i0 = Math.round(t0 * SR), n = Math.round((t1 - t0) * SR);
    const lp = new Biquad().set('lp', 380, .9), lp2 = new Biquad().set('lp', 1400, .8), bp = new Biquad();
    let ph = 0;
    for (let i = 0; i < n; i++) {
        const k = i / n, f = rpm(k);
        ph += f / SR;
        const fire = Math.pow(Math.max(0, Math.sin(ph * 2 * Math.PI)), 6);
        if (i % 64 === 0) bp.set('bp', 90 + f * 2.2, 2);
        const s = lp.p(fire * 2 - .4 + noise() * .3) * .9 + lp2.p(noise()) * .12 * (1 + fire) + bp.p(noise()) * .5;
        const env = Math.min(1, k / .05) * Math.min(1, (1 - k) / .08);
        put(b, i0 + i, s * env * v(k) * .9, s * env * v(k));
    }
}
function airBrake(b, t, v = .5) {
    const i0 = Math.round(t * SR), n = Math.round(.55 * SR), hp = new Biquad().set('hp', 2400, .7), bp = new Biquad().set('bp', 5200, 1.4);
    for (let i = 0; i < n; i++) { const tt = i / SR, env = Math.min(1, tt / .01) * Math.exp(-tt * 6); const s = (hp.p(noise()) * .7 + bp.p(noise()) * .6) * env * v; put(b, i0 + i, s * .8, s); }
}
function beeper(b, t, f = 880, v = .3) {
    const i0 = Math.round(t * SR), n = Math.round(.11 * SR), lp = new Biquad().set('lp', 3200, .7);
    let ph = 0;
    for (let i = 0; i < n; i++) {
        const tt = i / SR; ph = (ph + f / SR) % 1;
        const env = Math.min(1, tt / .004) * Math.min(1, (.11 - tt) / .006);
        const s = lp.p(osc('sq', ph, f / SR)) * env * v * .5;
        put(b, i0 + i, s * .85, s);
    }
}
function shutter(b, t, v = .5) {                      // the truck's roller door
    const i0 = Math.round(t * SR), n = Math.round(.26 * SR), bp = new Biquad();
    for (let i = 0; i < n; i++) {
        const k = i / n;
        if (i % 32 === 0) bp.set('bp', 700 + 1800 * k, 2);
        const rat = Math.abs(Math.sin(k * Math.PI * 26));
        put(b, i0 + i, bp.p(noise()) * rat * Math.sin(k * Math.PI) * v);
    }
}
function boxThud(b, t, v = .7, p = 0) {
    sine(b, t, tt => 120 * Math.exp(-tt * 25) + 62, .18, v * .9, p, .001, 22);
    noiseBurst(b, t, .09, v * .55, 'bp', 1700, 1.1, 45, p);
    noiseBurst(b, t + .012, .05, v * .25, 'bp', 3400, 2, 70, -p);
}
function glitter(b, t, len, n, v = .12) {
    for (let k = 0; k < n; k++) { const tt = t + Math.pow(rnd(), 1.4) * len; sine(b, tt, 3000 + rnd() * 5000, .12, v * (.4 + rnd() * .6), rnd() * 2 - 1, .001, 26); }
}
function gravel(b, t, v = .6) {
    const i0 = Math.round(t * SR), n = Math.round(.5 * SR), lp = new Biquad().set('lp', 2400, .7), bp = new Biquad().set('bp', 600, .9);
    for (let i = 0; i < n; i++) {
        const tt = i / SR, env = Math.exp(-tt * 7);
        const grain = rnd() < .03 ? (rnd() * 2 - 1) * 3 : 0;
        const s = (lp.p(noise() * .4 + grain) + bp.p(noise()) * .8) * env * v;
        put(b, i0 + i, s * (1 + .2 * Math.sin(tt * 40)), s);
    }
}

// ---------------- reverb / delay / helpers ----------------
function freeverb(src, room = .86, damp = .3, width = 1) {
    const combL = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map(x => Math.round(x * SR / 44100));
    const apL = [556, 441, 341, 225].map(x => Math.round(x * SR / 44100));
    const mk = sp => ({ c: combL.map(l => ({ b: new Float32Array(l + sp), i: 0, f: 0 })), a: apL.map(l => ({ b: new Float32Array(l + sp), i: 0 })) });
    const L = mk(0), R = mk(23), fb = room * .28 + .7, d1 = damp * .4, out = bus();
    const run = (st, x) => {
        let y = 0;
        for (const c of st.c) { const o = c.b[c.i]; c.f = o * (1 - d1) + c.f * d1; c.b[c.i] = x + c.f * fb; if (++c.i >= c.b.length) c.i = 0; y += o; }
        for (const a of st.a) { const bo = a.b[a.i]; const o = -y + bo; a.b[a.i] = y + bo * .5; if (++a.i >= a.b.length) a.i = 0; y = o; }
        return y;
    };
    for (let i = 0; i < N; i++) {
        const x = (src.L[i] + src.R[i]) * .015, yl = run(L, x), yr = run(R, x);
        out.L[i] = yl * (.5 + width / 2) + yr * (.5 - width / 2); out.R[i] = yr * (.5 + width / 2) + yl * (.5 - width / 2);
    }
    return out;
}
function pingpong(src, time, fb = .35, lpHz = 3000) {
    const d = Math.round(time * SR), out = bus();
    const lp1 = new Biquad().set('lp', lpHz, .7), lp2 = new Biquad().set('lp', lpHz, .7);
    const bl = new Float32Array(N), br = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        const x = (src.L[i] + src.R[i]) * .5, fromR = i >= d ? br[i - d] : 0, fromL = i >= d ? bl[i - d] : 0;
        bl[i] = x + lp1.p(fromR) * fb; br[i] = lp2.p(fromL) * .98;
        out.L[i] = i >= d ? bl[i - d] : 0; out.R[i] = br[i];
    }
    return out;
}
function mixInto(dst, src, g = 1) { for (let i = 0; i < N; i++) { dst.L[i] += src.L[i] * g; dst.R[i] += src.R[i] * g; } }
function filterBus(b, fnCutoff, type = 'lp', q = .707) {
    const fl = new Biquad(), fr = new Biquad();
    for (let i = 0; i < N; i++) {
        if (i % 64 === 0) { const f = fnCutoff(i / SR); fl.set(type, f, q); fr.set(type, f, q); }
        b.L[i] = fl.p(b.L[i]); b.R[i] = fr.p(b.R[i]);
    }
}
function gainBus(b, fn) { for (let i = 0; i < N; i++) { const g = fn(i / SR); b.L[i] *= g; b.R[i] *= g; } }
const peak = b => { let p = 0; for (let i = 0; i < N; i++) p = Math.max(p, Math.abs(b.L[i]), Math.abs(b.R[i])); return p; };
const rms = b => { let s = 0; for (let i = 0; i < N; i++) s += b.L[i] * b.L[i] + b.R[i] * b.R[i]; return Math.sqrt(s / (2 * N)); };
const db = x => (20 * Math.log10(x)).toFixed(1);


// ---------------- mastering + file output ----------------
function master(b, drive = 1.15, fadeIn = 0) {
    const h1 = new Biquad().set('hp', 30, .7), h2 = new Biquad().set('hp', 30, .7);
    const g = 1 / (peak(b) || 1), norm = Math.tanh(drive);
    for (let i = 0; i < N; i++) {
        const t = i / SR, fade = Math.min(1, t / .004) * Math.min(1, (DUR - t) / .006);
        b.L[i] = Math.tanh(h1.p(b.L[i]) * g * drive) / norm * fade;
        b.R[i] = Math.tanh(h2.p(b.R[i]) * g * drive) / norm * fade;
    }
}
const normalize = (b, target) => { const g = target / (peak(b) || 1); for (let i = 0; i < N; i++) { b.L[i] *= g; b.R[i] *= g; } };
function writeWav(file, b) {
    const buf = Buffer.alloc(44 + N * 6);
    buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 6, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
    buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24);
    buf.writeUInt32LE(SR * 6, 28); buf.writeUInt16LE(6, 32); buf.writeUInt16LE(24, 34); buf.write('data', 36); buf.writeUInt32LE(N * 6, 40);
    let o = 44;
    for (let i = 0; i < N; i++) for (const ch of [b.L, b.R]) { buf.writeIntLE(Math.round(clamp(ch[i], -1, 1) * 8388607), o, 3); o += 3; }
    fs.writeFileSync(file, buf);
}
// ---------------- added for the Bucky Reserve short ----------------
// 808: a sine sub with a pitch drop, optional glide from another note, soft clipping
function sub808(b, t, len, m, v = 1, from = null, glide = .06) {
    const i0 = Math.round(t * SR), n = Math.round((len + .05) * SR), f1 = hz(m), f0 = from === null ? f1 : hz(from);
    let ph = 0;
    for (let i = 0; i < n; i++) {
        const tt = i / SR;
        const f = (tt < glide ? f0 + (f1 - f0) * (tt / glide) : f1) * (1 + 1.2 * Math.exp(-tt * 38));
        ph += 2 * Math.PI * f / SR;
        const env = Math.min(1, tt / .002) * Math.exp(-tt * .9) * (tt > len ? Math.exp(-(tt - len) * 60) : 1);
        const s = Math.tanh(Math.sin(ph) * 1.8) / Math.tanh(1.8) * env * v;
        put(b, i0 + i, s);
    }
}
// paper bills fluttering past (a burst of bandpassed crackle)
function flutter(b, t, len = .5, v = .25, p = 0) {
    const i0 = Math.round(t * SR), n = Math.round(len * SR), bp = new Biquad();
    for (let i = 0; i < n; i++) {
        const k = i / n;
        if (i % 48 === 0) bp.set('bp', 1800 + 2400 * rnd(), 1.4);
        const flap = Math.pow(Math.abs(Math.sin(k * Math.PI * (9 + 5 * rnd()))), 3);
        const [l, r] = pan(bp.p(noise()) * flap * Math.sin(k * Math.PI) * v, p + (k - .5) * .8);
        put(b, i0 + i, l, r);
    }
}
// heart monitor: beeps at the given times, then a flatline tone
function monitor(b, beeps, flatAt, flatLen, v = .25, f = 1000) {
    for (const t of beeps) sine(b, t, f, .12, v, 0, .003, 0);
    const i0 = Math.round(flatAt * SR), n = Math.round(flatLen * SR);
    for (let i = 0; i < n; i++) { const tt = i / SR, env = Math.min(1, tt / .005) * Math.min(1, (flatLen - tt) / .08); put(b, i0 + i, Math.sin(2 * Math.PI * f * tt) * env * v); }
}
// heavy metal door: low ring + clank + bolt rattle
function vaultClank(b, t, v = 1) {
    for (const [f, d, a] of [[92, 2.2, 1], [138, 3, .5], [231, 4.5, .3], [417, 7, .2], [733, 10, .12]]) sine(b, t, f, 1.4, v * a * .5, 0, .001, d);
    noiseBurst(b, t, .25, v * .9, 'bp', 600, .9, 18);
    noiseBurst(b, t, .05, v * .7, 'hp', 3000, .7, 120);
    for (let k = 0; k < 6; k++) noiseBurst(b, t + .32 + k * .045, .04, v * .35 * (1 - k / 7), 'bp', 2400 + k * 300, 2.5, 140, (k % 2 ? .4 : -.4));
}
// keyboard typing between t0 and t1, `cps` keys per second
function typing(b, t0, t1, cps = 14, v = .3) {
    for (let t = t0; t < t1; t += 1 / cps * (.7 + rnd() * .6)) {
        const p = rnd() * .6 - .3;
        noiseBurst(b, t, .03, v * (.6 + rnd() * .4), 'bp', 2500 + rnd() * 1500, 2.2, 260, p);
        sine(b, t, 180 + rnd() * 60, .04, v * .35, p, .0008, 90);
    }
}
// chat notification: two quick rising tones
function ping(b, t, v = .35) { bell(b, t, 88, v * .9, .2); bell(b, t + .09, 95, v, -.2); }
// tape stop on a bus: pitch and speed fall to zero between t0 and t1, silence after
function tapeStop(bs, t0, t1) {
    const i0 = Math.round(t0 * SR), i1 = Math.round(t1 * SR);
    for (const ch of [bs.L, bs.R]) {
        const src = ch.slice(i0, Math.min(N, i0 + (i1 - i0)));
        let pos = 0;
        for (let i = i0; i < N; i++) {
            if (i < i1) {
                const k = (i - i0) / (i1 - i0), speed = Math.pow(1 - k, 1.6);
                pos += speed;
                const j = Math.floor(pos), fr = pos - j;
                ch[i] = j + 1 < src.length ? (src[j] * (1 - fr) + src[j + 1] * fr) * (1 - k * .3) : 0;
            } else ch[i] = 0;
        }
    }
}
// mono or stereo WAV (16/24-bit PCM or 32-bit float) -> Float32Array mono at SR (no resampling)
function readWav(file) {
    const buf = fs.readFileSync(file);
    let o = 12, fmt = null, data = null;
    while (o < buf.length - 8) {
        const id = buf.toString('ascii', o, o + 4), len = buf.readUInt32LE(o + 4);
        if (id === 'fmt ') fmt = { tag: buf.readUInt16LE(o + 8), ch: buf.readUInt16LE(o + 10), sr: buf.readUInt32LE(o + 12), bits: buf.readUInt16LE(o + 22) };
        if (id === 'data') data = { o: o + 8, len };
        o += 8 + len + (len % 2);
    }
    if (!fmt || !data) throw new Error('bad wav ' + file);
    const bps = fmt.bits / 8, frames = Math.floor(data.len / (bps * fmt.ch)), out = new Float32Array(frames);
    for (let i = 0; i < frames; i++) {
        let s = 0;
        for (let c = 0; c < fmt.ch; c++) {
            const p = data.o + (i * fmt.ch + c) * bps;
            s += fmt.tag === 3 ? buf.readFloatLE(p) : bps === 3 ? buf.readIntLE(p, 3) / 8388608 : buf.readInt16LE(p) / 32768;
        }
        out[i] = s / fmt.ch;
    }
    if (fmt.sr !== SR) console.warn(`[synth] ${file} is ${fmt.sr} Hz, expected ${SR}`);
    return out;
}
// one EQ band over a whole bus
function eq(b, type, f, q = .707, g = 0) { const l = new Biquad().set(type, f, q, g), r = new Biquad().set(type, f, q, g); for (let i = 0; i < N; i++) { b.L[i] = l.p(b.L[i]); b.R[i] = r.p(b.R[i]); } }
// feed-forward compressor (peak detector, dB domain), for the voice
function compress(b, threshDb = -18, ratio = 3, att = .004, rel = .12, makeupDb = 0) {
    const a = Math.exp(-1 / (att * SR)), r = Math.exp(-1 / (rel * SR)), mk = Math.pow(10, makeupDb / 20);
    let env = 0;
    for (let i = 0; i < N; i++) {
        const x = Math.max(Math.abs(b.L[i]), Math.abs(b.R[i]));
        env = x > env ? a * env + (1 - a) * x : r * env + (1 - r) * x;
        const lv = 20 * Math.log10(env + 1e-9), over = lv - threshDb;
        const g = over > 0 ? Math.pow(10, -over * (1 - 1 / ratio) / 20) : 1;
        b.L[i] *= g * mk; b.R[i] *= g * mk;
    }
}
// gain curve (0..1) that dips other buses while `key` (the voice) is sounding
function duckCurve(key, depthDb = -7, att = .012, rel = .25) {
    const a = Math.exp(-1 / (att * SR)), r = Math.exp(-1 / (rel * SR)), out = new Float32Array(N), floor = Math.pow(10, depthDb / 20);
    let pk = 0; for (let i = 0; i < N; i++) pk = Math.max(pk, Math.abs(key.L[i]));
    let e = 0;
    for (let i = 0; i < N; i++) {
        const x = Math.min(1, Math.abs(key.L[i]) / (pk * .25 || 1));
        e = x > e ? a * e + (1 - a) * x : r * e + (1 - r) * x;
        out[i] = 1 - (1 - floor) * Math.min(1, e);
    }
    return out;
}

return { SR, N, DUR, hz, rnd, noise, bus, put, pan, clamp, blep, osc, Biquad, sine, noiseBurst, kick, boom, clap, snare, hat, shaker, crash, revCymbal, riser, whoosh, piano, bassNote, pad, chime, laser, tick, uiClick, wood, cashRegister, coins, scribble, stampHit, keys, lockClack, pop, bell, engine, airBrake, beeper, shutter, boxThud, glitter, gravel, freeverb, pingpong, mixInto, filterBus, gainBus, peak, rms, db, master, normalize, writeWav, sub808, flutter, monitor, vaultClank, typing, ping, tapeStop, readWav, eq, compress, duckCurve, fs };
};
