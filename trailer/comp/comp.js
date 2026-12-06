// FISSILE trailer. window.__render(t) draws frame t; nothing depends on the frame before.
const ORI = new URLSearchParams(location.search).get('o') || 'L';
const L = ORI === 'L', W = L ? 1920 : 1080, H = L ? 1080 : 1920, CX = W / 2;
const Q = devicePixelRatio;   // everything is laid out at 1080p and drawn at this density
const $ = id => document.getElementById(id);
const C = { volt: '#3ad9ff', shade: '#ff3355', zorp: '#5df08a', astro: '#ffb020', nova: '#ffb79e' };
const CHARS = ['volt', 'shade', 'zorp', 'astro'];
const { VO, SHOTS, UI, TAPS } = TL;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lin = (t, a, b) => clamp((t - a) / (b - a));
const outQ = k => 1 - Math.pow(1 - k, 4), outE = k => k >= 1 ? 1 : 1 - Math.pow(2, -10 * k), inQ = k => k * k * k;
const back = k => { const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

for (const id of ['v', 'fxc']) { $(id).width = Math.round(W * Q); $(id).height = Math.round(H * Q); $(id).style.width = W + 'px'; $(id).style.height = H + 'px'; }
$('frame').style.cssText += `;width:${W}px;height:${H}px`;
const v = $('v').getContext('2d'), fx = $('fxc').getContext('2d');
const dom = $('dom');
const el = (cls, html = '') => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; dom.appendChild(e); return e; };
const show = (e, on) => { e.style.display = on ? 'block' : 'none'; };

// ---------- footage ----------
const meta = {}, cache = new Map();
async function frameOf(dir, clip, sec) {
    const m = meta[dir + clip], n = clamp(Math.floor(sec * 60 + .001), 0, m.frames - 1);
    const key = `${dir}/${clip}/${String(n).padStart(4, '0')}.jpg`;
    if (cache.has(key)) return cache.get(key);
    const bmp = await createImageBitmap(await (await fetch('/build/clips/' + key)).blob());
    cache.set(key, bmp);
    if (cache.size > 12) { const k = cache.keys().next().value; cache.get(k).close(); cache.delete(k); }
    return bmp;
}
const tmp = document.createElement('canvas'); tmp.width = W / 4; tmp.height = H / 4; const tc = tmp.getContext('2d');
/** Draws footage with a soft bloom, the glow a lens would add to lit orbs. */
function footage(img, x, y, w, h, { bloom = .17, dim = 1, blur = 0 } = {}) {
    v.save();
    if (blur) v.filter = `blur(${blur * Q}px)`;
    v.globalAlpha = dim; v.drawImage(img, x, y, w, h); v.filter = 'none';
    if (bloom) {
        tc.filter = 'blur(8px) saturate(1.5)'; tc.clearRect(0, 0, tmp.width, tmp.height); tc.drawImage(img, 0, 0, tmp.width, tmp.height); tc.filter = 'none';
        v.globalCompositeOperation = 'lighter'; v.globalAlpha = bloom * dim; v.drawImage(tmp, x, y, w, h);
    }
    v.restore();
}
const CUTS = [4, 7, 8.5, 10, 11.5, 14, 16.5, 27, 36.5, 37, 37.5, 38, 38.5, 39, 39.5, 40, 44, 46.5, 51, 52.6, 55.5];
/** A quick push after every cut and hit, so each one lands with weight. */
function punch(t) { let s = 1; for (const c of CUTS) { const d = t - c; if (d >= 0 && d < .4) s += .05 * Math.exp(-d * 11); } return s; }

// ---------- voices ----------
let takes = {};
const voById = {}; VO.forEach(x => { voById[x[0]] = x; });
const envAt = (id, t) => { const x = voById[id], k = takes[id]; if (!x || !k) return 0; const i = Math.floor((t - x[1]) * 100); return i < 0 || i >= k.env.length ? 0 : Math.min(1, Math.max(k.env[i], k.env[i - 1] || 0, k.env[i + 1] || 0)); };
const whoEnv = (who, t) => Math.max(0, ...VO.filter(x => x[2] === who).map(x => envAt(x[0], t)));

// ---------- text ----------
const TEXTS = [];
/** style: whisper (tracking in), slam (from big), and where it sits (0..1 of the height) */
function T(t0, t1, text, style, y, size, color = '#fff') { const e = el('txt', text); TEXTS.push({ e, t0, t1, style, y, size, color }); }
const Yl = L ? .86 : .735;       // lower third, inside the vertical safe zone
T(.25, 2.35, 'It starts with one orb', 'whisper', Yl, L ? 58 : 54);
T(2.62, 3.9, 'One tap', 'whisper', Yl, L ? 74 : 74);
T(4.12, 6.7, 'Everything changes', 'slam', Yl, L ? 120 : 84);
T(7.1, 8.45, 'Overload', 'slam', Yl, L ? 150 : 132, C.volt);
T(8.6, 9.95, 'Capture', 'slam', Yl, L ? 150 : 132, C.shade);
T(10.1, 11.45, 'Chain it', 'slam', Yl, L ? 150 : 132, C.astro);
T(12.2, 13.9, 'Take the whole board', 'slam', Yl, L ? 124 : 80, C.volt);
T(40.15, 41.95, 'Face Nova', 'slam', L ? .30 : .13, L ? 130 : 120);
T(41.05, 43.95, 'She talks back', 'whisper', L ? .46 : .205, L ? 56 : 58, C.volt);
T(44.28, 46.45, '10 players', 'slam', L ? .42 : .085, L ? 158 : 116, C.volt);
T(45.22, 46.45, '1 phone', 'slam', L ? .60 : .155, L ? 158 : 116);
T(46.58, 47.44, 'Or go online', 'slam', L ? .26 : .30, L ? 140 : 124);
T(51.3, 52.5, 'One board', 'whisper', Yl, L ? 86 : 84);
T(54.38, 55.48, 'One winner', 'slam', Yl, L ? 150 : 124, C.volt);
const MODES = [['Classic', 'Pure strategy'], ['Blitz', '10 seconds a turn'], ['Chaos', 'A new board every match'], ['Power Cells', 'The board fights back'], ['Team Battle', '2 v 2'], ['Tournament', 'First to three wins'], ['Survival', 'How long can you last?']];
MODES[3][1] = 'One engineered board'; MODES[6][1] = 'Outlast the system';
const modeBig = el('txt'), modeSub = el('txt'), modeIdx = el('txt');

function texts(t) {
    for (const x of TEXTS) {
        const on = t >= x.t0 && t < x.t1; show(x.e, on); if (!on) continue;
        const d = t - x.t0, o = lin(t, x.t1 - .16, x.t1);
        const s = x.e.style; s.fontSize = x.size + 'px'; s.color = x.color; s.top = (x.y * H - x.size * .62) + 'px';
        if (x.style === 'whisper') {
            const k = outQ(lin(d, 0, .9));
            s.letterSpacing = (.62 - .30 * k) + 'em'; s.textIndent = s.letterSpacing; s.opacity = Math.min(1, d / .35) * (1 - o); s.transform = 'none'; s.filter = `blur(${(1 - k) * 8}px)`;
            fit(x, .9);
        } else {
            const k = outE(lin(d, 0, .26));
            s.letterSpacing = '.03em'; s.textIndent = '0';
            s.opacity = Math.min(1, d / .05) * (1 - o);
            s.transform = `scale(${(2.1 - 1.1 * k) * (1 + d * .018) * (1 + o * .12)})`; s.filter = `blur(${(1 - k) * 16 + o * 10}px)`;
            s.textShadow = `0 6px 40px rgba(0,0,0,.95), 0 0 70px rgba(0,0,0,.8), 0 0 ${26 + 60 * Math.exp(-d * 5)}px ${x.color === '#fff' ? 'rgba(58,217,255,.75)' : x.color}`;
        }
        if (L && t >= 40 && t < 46.5) { s.left = '0'; s.width = (t < 44 ? W * 1.36 : W) + 'px'; s.left = t < 44 ? '0' : '-400px'; }
        else if (L) { s.left = '0'; s.width = '100%'; }
    }
}
function fit() {}

// ---------- characters ----------
const ch = {};
async function makeChars() {
    const crew = await (await fetch('crew.json')).json();
    for (const k of CHARS) {
        const e = el('char', crew[k]);
        const q = s => [...e.querySelectorAll(s)];
        ch[k] = { e, root: q('.root')[0], eyes: q('.eye'), shut: q('.shut')[0], open: q('.open')[0], ko: q('.ko')[0], tears: q('.tears')[0], shadow: q('.shadow')[0], tag: el('tag', `<b>${k}</b>`) };
        ch[k].bub = el('bub'); ch[k].bub.style.borderColor = C[k];
    }
    const n = el('char', crew.nova); n.id = 'nova'; ch.nova = { e: n, bub: el('bub') }; ch.nova.bub.style.borderColor = C.volt;
    const hide = s => n.querySelectorAll(s).forEach(x => { x.style.display = 'none'; });
    hide('.nv-laugh,.nv-lids,.nv-brows,.nv-smirk,.nv-o');
    ch.nova.q = s => n.querySelector(s);
}
const order = ['volt', 'shade', 'zorp', 'astro'];
/** How each player feels at time t. */
function mood(k, t) {
    const m = { hop: [], shake: 0, wide: 1, smug: 0, ko: 0, tears: 0, tilt: 0, drop: 0, happy: 0 };
    if (t < 16.5 || t > 55) { m.hop = [56.75 + order.indexOf(k) * .12, 57.5 + order.indexOf(k) * .12, 58.75 + (k === 'volt' ? 0 : .3)]; return m; }
    const add = (a, b) => t >= a && t < b;
    m.hop.push(17.5 - .5 + order.indexOf(k) * .12);
    if (k === 'shade') { m.hop.push(18.3); if (add(17.5, 19.3)) m.smug = 1; if (add(31.4, 33.9)) { m.wide = 1.35; m.shake = 3; } if (add(27.1, 31.4)) { m.wide = 1.3; m.shake = 5; } if (add(33.9, 36.5)) m.tilt = -6; }
    if (k === 'zorp') { m.hop.push(19.4, 19.9, 20.5, 21.0); if (add(27.1, 28.5)) m.wide = 1.3; if (add(28.5, 31.6)) { m.hop.push(28.7, 29.1, 29.5, 29.9, 30.3, 30.7); m.happy = 1; } m.hop.push(34.7, 35.1, 35.5, 35.9, 36.2); }
    if (k === 'astro') { if (add(21.9, 27)) { m.shake = t > 25.1 ? 5 : 2.5; m.wide = 1.2; } if (add(27, 31.3)) { m.shake = 9 * Math.exp(-(t - 27) * .25); m.wide = 1.45; m.tears = 1; } if (add(31.3, 36.5)) { m.ko = 1; m.tilt = 82; m.drop = 1; } }
    if (k === 'volt') { if (add(25.1, 27)) { m.smug = 1; m.tilt = 5; } m.hop.push(27.0, 29.5, 33.9); if (add(27, 36.5)) m.smug = t > 33.8 && t < 34.8 ? 1 : 0; if (add(29.3, 36.5)) m.happy = 1; }
    return m;
}
function drawChar(k, t, x, y, size, alive = 1, showTag = true) {
    const c = ch[k], m = mood(k, t), i = order.indexOf(k), e = whoEnv(k, t);
    show(c.e, alive > 0); show(c.tag, alive > 0 && showTag); if (alive <= 0) { show(c.bub, false); return; }
    let hop = 0, sq = 0;
    for (const h of m.hop) { const d = t - h; if (d > 0 && d < .4) { hop = Math.max(hop, Math.sin(d / .4 * Math.PI)); } if (d >= .4 && d < .6) sq = Math.max(sq, (1 - (d - .4) / .2)); if (d > -.1 && d <= 0) sq = Math.max(sq, 1 + d / .1); }
    const idle = Math.sin(t * 2 * Math.PI * .85 + i * 1.7);
    const ko = m.ko ? outE(lin(t, 31.3, 31.8)) : 0;
    const sy = 1 + idle * .018 + e * .075 - sq * .13 + hop * .05, sx = 1 - idle * .014 - e * .035 + sq * .11 - hop * .04;
    const shk = m.shake ? Math.sin(t * 70 + i) * m.shake * size / 260 : 0;
    const pop = back(clamp(alive));
    c.e.style.cssText = `display:block;position:absolute;width:${size}px;height:${size}px;left:${x - size / 2 + shk}px;top:${y - size / 2 - hop * size * .3 + (1 - clamp(alive)) * size * .8}px;transform-origin:50% ${m.ko ? 62 : 92}%;transform:scale(${sx * pop},${sy * pop}) rotate(${m.tilt * (m.ko ? ko : 1) + idle * 1.6 + (e ? Math.sin(t * 13) * 2.4 * e : 0)}deg);filter:drop-shadow(0 ${size * .03}px ${size * .06}px rgba(0,0,0,.55)) ${m.ko ? `grayscale(${ko * .45})` : ''};z-index:3`;
    c.shadow.style.opacity = .5 * (1 - hop * .6);
    const blink = (t + i * .83) % 3.1 < .11 ? .1 : 1;
    for (const g of c.eyes) { const ex = g.dataset.x, ey = g.dataset.y; const s = m.ko ? 0 : 1; g.style.display = s ? '' : 'none'; g.setAttribute('transform', `translate(${ex} ${ey}) scale(${m.wide} ${blink * m.wide * (m.smug ? .5 : 1) * (m.happy && e < .1 ? .7 : 1)}) translate(${-ex} ${-ey})`); }
    c.ko.style.display = m.ko ? '' : 'none'; c.tears.style.display = m.tears ? '' : 'none';
    if (m.tears) c.tears.setAttribute('transform', `translate(0 ${(t * 26) % 12})`);
    const mouth = Math.max(e, m.wide > 1.25 ? .45 : 0);
    const talking = mouth > .07; c.shut.style.display = talking ? 'none' : ''; c.open.style.display = talking ? '' : 'none';
    if (talking) { const my = c.open.dataset.y; c.open.setAttribute('transform', `translate(64 ${my}) scale(${.75 + mouth * .4} ${.12 + mouth * .95}) translate(-64 ${-my})`); }
    c.tag.style.cssText = `display:${showTag ? 'block' : 'none'};position:absolute;left:${x - 150}px;width:300px;top:${y + size * .43}px;font-size:${L ? 25 : 25}px;opacity:${clamp(alive)};z-index:4`;
    const b = c.tag.firstChild; b.style.cssText = `background:${C[k]};padding:3px 18px 4px;opacity:${m.ko ? .5 : 1}`;
}
function bubble(k, t, x, yTop, maxW, size) {
    const c = ch[k]; let cur = null;
    for (const s of VO) if (s[2] === k && s[3] && t >= s[1] - .05 && t < s[1] + takes[s[0]].dur + .35) cur = s;
    show(c.bub, !!cur); if (!cur) return;
    const d = t - (cur[1] - .05), out = lin(t, cur[1] + takes[cur[0]].dur + .2, cur[1] + takes[cur[0]].dur + .35);
    const s = back(lin(d, 0, .28)) * (1 - out * .3);
    c.bub.innerHTML = cur[3] + '<i></i>';
    const loud = /!/.test(cur[3]) && cur[3] === cur[3].toUpperCase() || /^NO/.test(cur[3]);
    const jitter = loud ? Math.sin(t * 60) * 3 : 0;
    c.bub.style.cssText = `display:block;position:absolute;border-color:${k === 'nova' ? C.volt : C[k]};padding:${size * .42}px ${size * .7}px;max-width:${maxW}px;width:max-content;font-size:${size * (loud ? 1.22 : 1)}px;left:0;top:0;z-index:8;opacity:${1 - out}`;
    const bw = c.bub.offsetWidth, bh = c.bub.offsetHeight;
    const bx = clamp(x - bw / 2, 24, W - bw - 24);
    c.bub.style.left = bx + jitter + 'px'; c.bub.style.top = (yTop - bh) + 'px'; c.bub.style.transform = `scale(${s})`;
    c.bub.querySelector('i').style.left = clamp(x - bx, 40, bw - 40) + 'px';
}

// ---------- chain counter (the game's own words) ----------
const TIERS = [[2, 'chain', 0], [3, 'combo!', 0], [5, 'chain reaction!', 1], [8, 'meltdown!', 2], [12, 'supercritical!', 3]];
const chip = el('chip');
function chain(t, x, y, k = 1, color = C.volt) {
    let last = null;
    for (const [clip, from, t0, t1] of SHOTS) {
        if (t < t0 || t >= t1 || clip.startsWith('m_')) continue;
        for (const l of meta[ORI + clip].log) if (l[1] === 'chain') { const at = t0 + l[0] / 1000 - from; if (at <= t && at >= t0 && l[2] >= 2) last = [l[2], at]; }
    }
    const on = last && t - last[1] < 1.1; show(chip, !!on); if (!on) return;
    let word = 'chain'; for (const [n, w] of TIERS) if (last[0] >= n) word = w;
    const d = t - last[1], s = (1 + .38 * Math.exp(-d * 14)) * k, o = 1 - lin(d, .8, 1.1);
    chip.innerHTML = `<span style="--c:${color};padding:${14 * k}px ${34 * k}px ${12 * k}px"><em style="font-size:${84 * k}px">×${last[0]}</em><small style="font-size:${22 * k}px">${word}</small></span>`;
    chip.style.cssText = `display:block;position:absolute;left:${x - CX}px;width:${W}px;top:${y}px;opacity:${o};transform:scale(${s / k});transform-origin:50% 40%;z-index:6`;
}

// ---------- particles ----------
const SPH = {};
function sphere(c, r) {
    const key = c + r; if (SPH[key]) return SPH[key];
    const s = document.createElement('canvas'); s.width = s.height = Math.ceil((r * 2 + 4) * Q); const g = s.getContext('2d'); g.scale(Q, Q);
    const gr = g.createRadialGradient(r * .72, r * .66, r * .06, r, r, r); gr.addColorStop(0, '#fff'); gr.addColorStop(.18, mixc(c, '#ffffff', .55)); gr.addColorStop(.6, c); gr.addColorStop(1, mixc(c, '#000000', .55));
    g.fillStyle = gr; g.beginPath(); g.arc(r + 2, r + 2, r, 0, 7); g.fill(); return SPH[key] = s;
}
function mixc(a, b, k) { const h = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)); const x = h(a), y = h(b); return `rgb(${x.map((p, i) => Math.round(p + (y[i] - p) * k)).join(',')})`; }
/** Orbs flung out of a point, with glow trails. */
function burst(t, t0, x, y, n, power, seed, cols = Object.values(C).slice(0, 4), life = 2.2) {
    const d = t - t0; if (d < 0 || d > life) return;
    fx.save();
    for (let i = 0; i < n; i++) {
        const a = hash(seed + i) * Math.PI * 2, sp = power * (.35 + hash(seed + i * 3.1) * .9), r = Math.round((8 + hash(seed + i * 7.7) * 26) * (L ? 1 : 1.05));
        const k = 1 - Math.exp(-d * 2.6), px = x + Math.cos(a) * sp * k, py = y + Math.sin(a) * sp * k * (L ? .75 : 1.1) + d * d * 120;
        const o = 1 - lin(d, life * .55, life); const c = cols[i % cols.length];
        fx.globalAlpha = o; fx.globalCompositeOperation = 'lighter'; const g = fx.createRadialGradient(px, py, 0, px, py, r * 3); g.addColorStop(0, c + '88'); g.addColorStop(1, c + '00'); fx.fillStyle = g; fx.fillRect(px - r * 3, py - r * 3, r * 6, r * 6);
        fx.globalCompositeOperation = 'source-over'; fx.drawImage(sphere(c, r), px - r, py - r, r * 2 + 4, r * 2 + 4);
    }
    fx.restore();
}
function ring(t, t0, x, y, r1, c, w = 10, dur = .8) { const d = t - t0; if (d < 0 || d > dur) return; const k = outQ(d / dur); fx.save(); fx.globalAlpha = 1 - k; fx.strokeStyle = c; fx.lineWidth = w * (1 - k * .8); fx.shadowBlur = 40 * Q; fx.shadowColor = c; fx.beginPath(); fx.arc(x, y, r1 * k, 0, 7); fx.stroke(); fx.restore(); }
function confetti(t, t0, n, seed) {
    const d = t - t0; if (d < 0 || d > 5) return; fx.save();
    for (let i = 0; i < n; i++) { const x = hash(seed + i) * W, sp = 260 + hash(seed + i * 2.3) * 420, y = -40 - hash(seed + i * 5.1) * 300 + d * sp, c = Object.values(C)[i % 4]; if (y > H) continue; fx.globalAlpha = 1 - lin(d, 3.4, 5); fx.translate(x + Math.sin(d * 3 + i) * 30, y); fx.rotate(d * 4 + i); fx.fillStyle = c; fx.fillRect(-4, -14 * Math.abs(Math.cos(d * 6 + i)), 8, 28 * Math.abs(Math.cos(d * 6 + i)) + 2); fx.setTransform(Q, 0, 0, Q, 0, 0); }
    fx.restore();
}

// ---------- logo ----------
const logo = el('logo', [...'FISSILE'].map(c => `<span>${c}</span>`).join('')), logoSub = el('txt', 'Chain Reactor'), tagline = el('txt', 'Start the reaction'), studio = el('txt', 'Design Dynasty Studios');
function mark(x, y, s, t, t0) {
    const d = t - t0; if (d < 0) return; const k = back(lin(d, 0, .5)); fx.save(); fx.translate(x, y); fx.scale(s * k, s * k); fx.globalCompositeOperation = 'lighter';
    const pulse = .5 + .5 * Math.sin(t * 5);
    const g = fx.createRadialGradient(0, 0, 0, 0, 0, 70); g.addColorStop(0, 'rgba(58,217,255,.55)'); g.addColorStop(1, 'rgba(58,217,255,0)'); fx.fillStyle = g; fx.fillRect(-70, -70, 140, 140);
    fx.strokeStyle = 'rgba(58,217,255,.6)'; fx.lineWidth = 2; fx.beginPath(); fx.arc(0, 0, 19, 0, 7); fx.stroke();
    fx.globalCompositeOperation = 'source-over'; fx.strokeStyle = '#3ad9ff'; fx.lineWidth = 2.4;
    for (let i = 0; i < 4; i++) { fx.save(); fx.rotate(i * Math.PI / 2); fx.beginPath(); fx.moveTo(0, -9); fx.lineTo(0, -17); fx.stroke(); fx.fillStyle = '#3ad9ff'; fx.beginPath(); fx.arc(0, -20 - pulse * 1.5, 3.6, 0, 7); fx.fill(); fx.restore(); }
    fx.fillStyle = '#c9f5ff'; fx.shadowBlur = 24 * Q; fx.shadowColor = '#3ad9ff'; fx.beginPath(); fx.arc(0, 0, 9.5 + pulse, 0, 7); fx.fill(); fx.restore();
}
function drawLogo(t, t0, tSub, y, size, t1) {
    const on = t >= t0 && t < t1; show(logo, on); show(logoSub, on && t >= tSub); if (!on) return;
    const d = t - t0, sp = .26 + .1 * Math.exp(-d * 3);
    logo.style.cssText = `display:block;position:absolute;top:${y - size * .68}px;font-size:${size}px;letter-spacing:${sp}em;text-indent:${sp}em;color:#f4fbff;z-index:5;text-shadow:0 0 ${18 + 90 * Math.exp(-d * 3)}px rgba(58,217,255,.9),0 0 8px rgba(255,255,255,.35)`;
    [...logo.children].forEach((c, i) => { const q = outE(lin(d, i * .018, i * .018 + .3)); c.style.opacity = q; c.style.transform = `translateY(${(1 - q) * -60}px) scale(${1.6 - .6 * q})`; });
    const e = t - tSub; if (e >= 0) { const q = outQ(lin(e, 0, .7)); logoSub.style.cssText = `display:block;position:absolute;left:0;width:100%;top:${y + size * .58}px;font-size:${size * .2}px;letter-spacing:${.75 - .25 * q}em;text-indent:.5em;color:#3ad9ff;opacity:${q};z-index:5;font-weight:600`; }
}
function backdrop(t, hue = 1) {
    const g = v.createRadialGradient(CX, H * .46, 0, CX, H * .46, Math.max(W, H) * .7); g.addColorStop(0, '#0d2733'); g.addColorStop(.45, '#081118'); g.addColorStop(1, '#030507'); v.fillStyle = g; v.fillRect(0, 0, W, H);
    // the game's lattice, drifting
    v.save(); v.strokeStyle = 'rgba(58,217,255,.055)'; v.lineWidth = 2; const s = 120, off = (t * 16) % s;
    for (let x = -s + off; x < W + s; x += s) { v.beginPath(); v.moveTo(x, 0); v.lineTo(x, H); v.stroke(); } for (let y = -s + off; y < H + s; y += s) { v.beginPath(); v.moveTo(0, y); v.lineTo(W, y); v.stroke(); } v.restore();
    for (let i = 0; i < 26; i++) { const x = hash(i) * W, y = (hash(i + 50) * H + H * 2 - t * (14 + hash(i + 9) * 30)) % H, r = 2 + hash(i + 3) * 4; v.globalAlpha = .18 + .2 * Math.sin(t * 2 + i); v.fillStyle = Object.values(C)[i % 4]; v.beginPath(); v.arc(x, y, r, 0, 7); v.fill(); } v.globalAlpha = 1;
}

// ---------- phones ----------
const phones = {};
for (const [name] of UI) { const p = el('phone'); const c = document.createElement('canvas'); c.width = 975; c.height = 2110; p.appendChild(c); const label = el('txt'); phones[name] = { p, g: c.getContext('2d'), label }; }
async function phone(name, t, sec, x, y, h, o) {
    const ph = phones[name]; show(ph.p, o.k > 0); show(ph.label, !!o.label && o.k > 0); if (o.k <= 0) return;
    ph.g.filter = 'brightness(1.22) contrast(1.04)'; ph.g.drawImage(await frameOf('UI', name, sec), 0, 0, 975, 2110);
    const w = h * 390 / 844;
    ph.p.style.cssText = `display:block;position:absolute;width:${w}px;height:${h}px;left:${x - w / 2}px;top:${y - h / 2}px;border-radius:${h * .052}px;transform:perspective(2200px) translateY(${(1 - o.k) * 420 + (o.exit || 0) * -300}px) rotateY(${o.ry * (1.6 - .6 * o.k)}deg) rotateX(${(1 - o.k) * 24}deg) scale(${.86 + .14 * o.k});opacity:${Math.min(1, o.k * 2) * (1 - (o.exit || 0))};z-index:4`;
    if (o.label) { const d = t - o.at; const q = outE(lin(d, 0, .28)); ph.label.textContent = o.label; ph.label.style.cssText = `display:block;position:absolute;left:${o.lx - 600}px;width:1200px;top:${o.ly}px;font-size:${o.ls}px;color:${o.lc};letter-spacing:.06em;opacity:${q * (1 - (o.exit || 0))};transform:scale(${1.7 - .7 * q});z-index:6`; }
}

// ---------- the film ----------
window.__render = async t => {
    v.setTransform(Q, 0, 0, Q, 0, 0); v.globalAlpha = 1; v.fillStyle = '#05070a'; v.fillRect(0, 0, W, H); fx.setTransform(Q, 0, 0, Q, 0, 0); fx.clearRect(0, 0, W, H);
    const pz = punch(t);
    let flash = 0, flashC = '#bff3ff';
    const hit = (at, amp, c) => { const d = t - at; if (d >= 0 && d < .6) { const a = amp * Math.exp(-d * 9); if (a > flash) { flash = a; flashC = c || '#bff3ff'; } } };
    const shot = SHOTS.find(s => t >= s[2] && t < s[3]);
    const inFriends = t >= 16.5 && t < 36.5;
    show(chip, false); show(modeBig, false); show(modeSub, false); show(modeIdx, false);
    show(tagline, false); show(studio, false);

    // ----- full-bleed gameplay
    if (shot && !inFriends && shot[0] !== 'nova') {
        const img = await frameOf(ORI, shot[0], t - shot[2] + shot[1]);
        const s = pz; footage(img, CX - W * s / 2, H / 2 - H * s / 2, W * s, H * s);
        // a dark floor behind the lower type
        const g = v.createLinearGradient(0, H * (L ? .62 : .58), 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.55, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,.75)'); v.fillStyle = g; v.fillRect(0, H * .5, W, H * .5);
        if (!shot[0].startsWith('m_')) chain(t, CX, L ? 56 : 230, L ? 1 : 1.15);
    }
    if (t < 4) {   // the hook: slow dark, one finger-tap ring
        v.fillStyle = `rgba(0,0,0,${.1 + .2 * lin(t, 2.4, 3.8)})`; v.fillRect(0, 0, W, H);
        for (const a of [2.6, 3.1, 3.5]) ring(t, a, CX, H / 2, 170, '#ffffff', 7, .6);
        ring(t, 3.8, CX, H / 2, 260, C.volt, 10, .3);
    }
    hit(4, .75); ring(t, 4, CX, H / 2, L ? 1300 : 1200, C.volt, 26, 1); if (t >= 4 && t < 7) burst(t, 4.02, CX, H / 2, 46, L ? 1150 : 1150, 5, [C.volt, '#bff3ff', C.volt]);
    hit(8.48, .25); hit(8.73, .25, C.shade); hit(10.08, .25); hit(11.56, .3); hit(13.2, .2);

    // ----- title
    if (t >= 14 && t < 16.5) {
        backdrop(t); const y = H * (L ? .52 : .47);
        drawLogo(t, 14, 14.78, y, L ? 250 : 148, 16.5);
        burst(t, 14.0, CX, y, 60, L ? 1300 : 1000, 77); mark(CX, y - (L ? 250 : 250), 3.2, t, 14.0); ring(t, 14, CX, y, 1200, C.volt, 22, 1); ring(t, 14.78, CX, y + 130, 900, C.shade, 12, .8); hit(14, .85); hit(14.78, .25);
    } else if (t < 55.5) { show(logo, false); show(logoSub, false); }

    // ----- game night: four players, one board
    if (inFriends) {
        backdrop(t);
        const size = L ? 268 : 246, cy = L ? 910 : 1440, xs = L ? [390, 770, 1150, 1530] : [150, 410, 670, 930];
        const bw = L ? 1330 : 718, bh = L ? 748 : 1277, bx = CX - bw / 2, by = L ? 22 : 86;
        const inK = outQ(lin(t, 16.95, 17.5));
        if (t >= 16.95) {
            const sec = clamp(t - 17, 0, 19.55), img = await frameOf(ORI, 'friends', sec);
            const sh = 10 * Math.exp(-Math.max(0, t - 27) * 2.4) * (t >= 27 ? 1 : 0), ox = Math.sin(t * 61) * sh, oy = Math.cos(t * 53) * sh;
            const turn = t < TAPS.shade + .3 ? 'shade' : t < TAPS.zorp + .3 ? 'zorp' : t < TAPS.astro + .6 ? 'astro' : 'volt';
            v.save(); const s = (.9 + .1 * inK) * pz; v.translate(CX + ox, by + bh / 2 + oy + (1 - inK) * -160); v.scale(s, s); v.globalAlpha = inK;
            v.shadowBlur = 70 * Q; v.shadowColor = C[turn]; v.fillStyle = '#05080c'; rr(v, -bw / 2, -bh / 2, bw, bh, 30); v.fill(); v.shadowBlur = 0 * Q;
            v.save(); rr(v, -bw / 2, -bh / 2, bw, bh, 30); v.clip(); footage(img, -bw / 2, -bh / 2, bw, bh, { bloom: .14 }); v.restore();
            v.strokeStyle = C[turn]; v.lineWidth = 5; rr(v, -bw / 2, -bh / 2, bw, bh, 30); v.stroke(); v.restore(); v.globalAlpha = 1;
            chain(t, CX, by + (L ? 26 : 40), L ? .86 : .95);
            // whose turn it is: a spotlight under them
            const ti = order.indexOf(turn); if (t > 17.4 && t < 27.2) { const g = v.createRadialGradient(xs[ti], cy + size * .42, 0, xs[ti], cy + size * .42, size * .8); g.addColorStop(0, C[turn] + 'aa'); g.addColorStop(1, C[turn] + '00'); v.fillStyle = g; v.save(); v.translate(0, (cy + size * .42) * .72); v.scale(1, .28); v.fillRect(xs[ti] - size, (cy + size * .42) - size, size * 2, size * 2); v.restore(); }
        }
        order.forEach((k, i) => drawChar(k, t, xs[i], cy, size, lin(t, 16.55 + i * .12, 16.95 + i * .12)));
        order.forEach((k, i) => bubble(k, t, xs[i], cy - size * .5 - 6 - (k === 'zorp' && t > 28 && t < 32 ? (L ? 118 : 165) : 0), L ? 480 : 400, L ? 36 : 38));
        hit(16.5, .3); hit(27, .7); ring(t, 27, CX, by + bh / 2, 1000, C.volt, 24, .9); burst(t, 27.02, CX, by + bh / 2, 40, 1000, 31, [C.volt, '#bff3ff']);
        if (t >= 29.4) { confetti(t, 29.4, 70, 9); crown(t, xs[0], cy - size * .62 - Math.abs(Math.sin(t * 3)) * 8, L ? 74 : 70, 29.5); }
        order.forEach((k, i) => { const at = { shade: TAPS.shade, zorp: TAPS.zorp, astro: TAPS.astro, volt: TAPS.volt }[k]; ring(t, at, xs[i], cy, 190, C[k], 9, .5); });
    } else if (t >= 46.5 && t < 47.45) {
        const size = L ? 250 : 230, pos = L ? [[330, 640], [750, 760], [1170, 760], [1590, 640]] : [[200, 960], [400, 1300], [680, 1300], [880, 960]], out = inQ(lin(t, 47.3, 47.45));
        backdrop(t); fx.save(); fx.globalCompositeOperation = 'lighter'; fx.globalAlpha = 1 - out;
        for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) { const q = outQ(lin(t, 46.6 + (a + b) * .04, 47)); const [x1, y1] = pos[a], [x2, y2] = pos[b]; fx.strokeStyle = 'rgba(58,217,255,.4)'; fx.lineWidth = 4; fx.shadowBlur = 20 * Q; fx.shadowColor = C.volt; fx.beginPath(); fx.moveTo(x1, y1); fx.lineTo(x1 + (x2 - x1) * q, y1 + (y2 - y1) * q); fx.stroke(); const u = (t * 1.9 + a * .3 + b * .17) % 1; if (q >= 1) { fx.fillStyle = '#eaffff'; fx.beginPath(); fx.arc(x1 + (x2 - x1) * u, y1 + (y2 - y1) * u, 9, 0, 7); fx.fill(); } }
        fx.restore(); order.forEach((k, i) => { drawChar(k, t, pos[i][0], pos[i][1], size, lin(t, 46.5 + i * .06, 46.85 + i * .06) * (1 - out)); show(ch[k].bub, false); });
    } else if (t < 55.5) for (const k of CHARS) { show(ch[k].e, false); show(ch[k].tag, false); show(ch[k].bub, false); }

    // ----- seven modes
    if (t >= 36.5 && t < 40) {
        const i = Math.floor((t - 36.5) / .5), d = (t - 36.5) % .5, q = outE(lin(d, 0, .16)); const col = Object.values(C)[i % 4];
        const set = (e, txt, top, size, color, o, sc, ls) => { e.textContent = txt; e.style.cssText = `display:block;position:absolute;left:0;width:100%;top:${top}px;font-size:${size}px;color:${color};opacity:${o};transform:scale(${sc});letter-spacing:${ls}em;z-index:6`; };
        v.fillStyle = 'rgba(0,0,0,.5)'; v.fillRect(0, 0, W, H);
        set(modeBig, MODES[i][0], H * (L ? .40 : .40), L ? 210 : (MODES[i][0].length > 9 ? 124 : 150), '#fff', 1, 1.5 - .5 * q + d * .04, .02); modeBig.style.textShadow = `0 0 60px ${col}, 0 8px 40px rgba(0,0,0,.95)`;
        set(modeSub, MODES[i][1], H * (L ? .64 : .51), L ? 50 : 50, '#fff', q, 1, .1);
        set(modeIdx, `${i + 1} / 7`, H * (L ? .30 : .35), L ? 44 : 44, col, 1, 1, .3);
        for (let k = 0; k < 7; k++) hit(36.5 + k * .5, .3, Object.values(C)[k % 4]);
    }

    // ----- Nova
    const nv = ch.nova;
    if (t >= 40 && t < 44) {
        const img = await frameOf(ORI, 'nova', t - 40); footage(img, CX - W * .53 * pz, H / 2 - H * .53 * pz, W * 1.06 * pz, H * 1.06 * pz, { bloom: .2, dim: .5, blur: 7 });
        const g = v.createLinearGradient(0, 0, L ? W : 0, L ? 0 : H); g.addColorStop(0, 'rgba(3,10,16,.88)'); g.addColorStop(1, 'rgba(3,10,16,.5)'); v.fillStyle = g; v.fillRect(0, 0, W, H);
        const e = envAt('novaline', t), nx = L ? 520 : CX, ny = L ? 560 : 1010, s = L ? 720 : 700, k = back(lin(t, 40, 40.45)), sp = t > 41.95;
        nv.e.style.cssText = `display:block;position:absolute;width:${s}px;height:${s}px;left:${nx - s / 2}px;top:${ny - s / 2}px;transform:scale(${k * (1 + e * .03)}) rotate(${Math.sin(t * 2) * 1.5 + e * Math.sin(t * 17) * 2}deg);filter:drop-shadow(0 0 70px rgba(58,217,255,.45));z-index:3;border-radius:50%`;
        const svg = nv.e.querySelector('svg'); svg.style.cssText = 'width:100%;height:100%';
        nv.q('.nv-open').style.cssText = `display:${e > .05 ? 'inline' : 'none'};transform-box:fill-box;transform-origin:50% 0;transform:scaleX(${.82 + e * .22}) scaleY(${.16 + e * .95})`;
        nv.q('.nv-smile').style.display = e > .05 || sp ? 'none' : 'inline'; nv.q('.nv-o').style.display = sp && e <= .05 ? 'inline' : 'none';
        nv.q('.nv-eyes').style.cssText = `transform-box:fill-box;transform-origin:center;transform:scale(${sp ? 1.16 : 1},${(t % 2.3) < .1 ? .1 : sp ? 1.16 : 1})`;
        nv.q('.nv-bob').style.cssText = `transform-box:view-box;transform-origin:50% 90%;transform:translateY(${Math.sin(t * 4) * 1.2 - e * 2}px)`;
        bubble('nova', t, L ? 1180 : CX, L ? 830 : 1560, L ? 760 : 860, L ? 54 : 54); nv.bub.querySelector('i') && (nv.bub.querySelector('i').style.display = 'none');
        hit(40, .4); ring(t, 40, nx, ny, 700, C.volt, 14, .9);
    } else { show(nv.e, false); show(nv.bub, false); }

    // ----- phones
    const exitTen = inQ(lin(t, 46.3, 46.5));
    if ((t >= 44 && t < 46.5) || (t >= 47.45 && t < 51)) backdrop(t);
    if (t >= 44 && t < 46.5) { await phone('ten', t, t - 44 + .1, L ? 1390 : CX, L ? 540 : 1080, L ? 980 : 1390, { k: outQ(lin(t, 44, 44.5)), ry: L ? -14 : 0, exit: exitTen }); hit(44, .3); hit(44.28, .12); hit(45.22, .12); burst(t, 44.28, L ? 560 : CX, L ? 430 : 200, 22, 620, 15); } else await phone('ten', t, 0, 0, 0, 1, { k: 0, ry: 0 });
    if (t >= 46.5 && t < 51) {
        const spec = [['ranked', 47.45, 'Ranked', C.astro, 12], ['lobby', 48.45, 'Private rooms', C.zorp, 0], ['champ', 49.45, 'Tournaments', C.volt, -12]];
        for (let i = 0; i < 3; i++) {
            const [n, at, label, lc, ry] = spec[i], ui = UI.find(u => u[0] === n), sec = Math.max(0, t - at) + ui[1];
            if (L) await phone(n, t, sec, 420 + i * 540, 600, 830, { k: outQ(lin(t, at, at + .45)), ry, label, at, lx: 420 + i * 540, ly: 72, ls: 62, lc });
            else await phone(n, t, sec, CX, 1060, 1370, { k: outQ(lin(t, at, at + .4)), ry: 0, label, at, lx: CX, ly: 190, ls: 100, lc, exit: i < 2 ? inQ(lin(t, spec[i + 1][1] - .12, spec[i + 1][1] + .06)) : 0 });
            hit(at, .22, lc);
        }
        hit(46.5, .3);
    } else for (const n of ['ranked', 'lobby', 'champ']) await phone(n, t, 0, 0, 0, 1, { k: 0, ry: 0 });

    // ----- the last reaction
    if (t >= 51 && t < 52.6) { v.fillStyle = `rgba(0,0,0,${.25 + .2 * lin(t, 51.6, 52.5)})`; v.fillRect(0, 0, W, H); ring(t, 52.2, CX, H / 2, 220, '#fff', 8, .4); }
    hit(52.6, .8); ring(t, 52.6, CX, H / 2, 1400, C.volt, 28, 1); if (t < 55.5) burst(t, 52.62, CX, H / 2, 50, 1250, 91, [C.volt, '#bff3ff', C.volt]); hit(54.38, .4);

    // ----- end card
    if (t >= 55.5) {
        backdrop(t); const y = H * (L ? .30 : .30);
        drawLogo(t, 55.5, 55.9, y, L ? 190 : 140, 99);
        burst(t, 55.5, CX, y, 44, L ? 1100 : 900, 177); mark(CX, y - (L ? 185 : 215), L ? 2.2 : 2.8, t, 55.5); ring(t, 55.5, CX, y, 1100, C.volt, 20, 1); hit(55.5, .7);
        const size = L ? 232 : 236, cy = L ? 838 : 1200, xs = L ? [525, 815, 1105, 1395] : [150, 410, 670, 930];
        order.forEach((k, i) => drawChar(k, t, xs[i], cy, size, lin(t, 55.9 + i * .1, 56.3 + i * .1), false));
        order.forEach((k, i) => bubble(k, t, xs[i], cy - size * .48, 420, L ? 40 : 42));
        const q = outE(lin(t, 57.5, 57.8)), on = t >= 56.75; show(tagline, on);
        if (on) { tagline.innerHTML = `Start <span style="opacity:${t >= 57.5 ? 1 : 0};display:inline-block;transform:scale(${1.8 - .8 * q})">the reaction</span>`; tagline.style.cssText = `display:block;position:absolute;left:0;width:100%;top:${L ? 520 : 860}px;font-size:${L ? 92 : 82}px;color:#fff;letter-spacing:.05em;z-index:5;opacity:${lin(t, 56.75, 56.9)};text-shadow:0 0 50px rgba(58,217,255,.8),0 6px 30px rgba(0,0,0,.9)`; }
        hit(57.5, .45); ring(t, 57.5, CX, L ? 570 : 900, 900, C.volt, 14, .9);
        show(studio, t > 56.2); studio.style.cssText = `display:${t > 56.2 ? 'block' : 'none'};position:absolute;left:0;width:100%;top:${L ? 1000 : 1420}px;font-size:${L ? 24 : 28}px;letter-spacing:.42em;text-indent:.42em;color:#7f97a6;opacity:${lin(t, 56.2, 57)};z-index:5`;
    }
    texts(t);
    $('flash').style.cssText += `;background:${flashC};opacity:${Math.min(.85, flash)};mix-blend-mode:screen;position:absolute;width:100%;height:100%`;
    grain(t);
};
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function crown(t, x, y, s, t0) { const k = back(lin(t, t0, t0 + .4)); fx.save(); fx.translate(x, y); fx.rotate(-.12 + Math.sin(t * 3) * .05); fx.scale(k * s / 60, k * s / 60); fx.shadowBlur = 30 * Q; fx.shadowColor = '#ffd23a'; fx.fillStyle = '#ffd23a'; fx.beginPath(); fx.moveTo(-34, 20); fx.lineTo(-40, -18); fx.lineTo(-18, 0); fx.lineTo(0, -30); fx.lineTo(18, 0); fx.lineTo(40, -18); fx.lineTo(34, 20); fx.closePath(); fx.fill(); fx.fillStyle = '#ff3355'; for (const [a, b] of [[-40, -20], [0, -32], [40, -20]]) { fx.beginPath(); fx.arc(a, b, 5, 0, 7); fx.fill(); } fx.restore(); }
const gc = $('grain'); gc.width = L ? 960 : 540; gc.height = Math.round(gc.width * H / W); const gg = gc.getContext('2d');
function grain(t) { const n = Math.floor(t * 30), im = gg.createImageData(gc.width, gc.height); let s = n * 7919 + 13; for (let i = 0; i < im.data.length; i += 4) { s = (s * 1664525 + 1013904223) | 0; const q = (s >>> 24); im.data[i] = im.data[i + 1] = im.data[i + 2] = q; im.data[i + 3] = 255; } gg.putImageData(im, 0, 0); }

window.__ready = (async () => {
    takes = await (await fetch('/build/voice/takes.json')).json();
    for (const s of SHOTS) meta[ORI + s[0]] = await (await fetch(`/build/clips/${ORI}/${s[0]}/sfx.json`)).json();
    for (const u of UI) meta['UI' + u[0]] = await (await fetch(`/build/clips/UI/${u[0]}/sfx.json`)).json();
    await makeChars(); await document.fonts.ready;
})();
