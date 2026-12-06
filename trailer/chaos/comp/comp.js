// FISSILE: Chaos Powers trailer. window.__render(t) draws frame t; nothing depends on the frame before.
const ORI = new URLSearchParams(location.search).get('o') || 'L';
const L = ORI === 'L', W = L ? 1920 : 1080, H = L ? 1080 : 1920, CX = W / 2;
const Q = devicePixelRatio;
const $ = id => document.getElementById(id);
const C = { volt: '#3ad9ff', shade: '#ff3355', zorp: '#5df08a', astro: '#ffb020' };
const CHARS = ['volt', 'shade', 'zorp', 'astro'];
const { VO, SHOTS, MONTAGE, UI, WORDS, DUR } = TL;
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
let PW = { icons: {}, specs: {} };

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
/** When things happen inside a shot, in film time: [t, kind, ...args] */
function events(kind) {
    const out = [];
    for (const [clip, from, t0, t1] of SHOTS) for (const l of meta[ORI + clip].log) { const at = t0 + l[0] / 1000 - from; if (l[1] === kind && at >= t0 - .02 && at < t1) out.push([at, ...l.slice(2), clip]); }
    return out;
}
let CUTS = [];
function punch(t) { let s = 1; for (const c of CUTS) { const d = t - c; if (d >= 0 && d < .4) s += .05 * Math.exp(-d * 11); } return s; }

// ---------- voices ----------
let takes = {};
const voById = {}; VO.forEach(x => { voById[x[0]] = x; });
const envAt = (id, t) => { const x = voById[id], k = takes[id]; if (!x || !k) return 0; const i = Math.floor((t - x[1]) * 100); return i < 0 || i >= k.env.length ? 0 : Math.min(1, Math.max(k.env[i], k.env[i - 1] || 0, k.env[i + 1] || 0)); };
const whoEnv = (who, t) => Math.max(0, ...VO.filter(x => x[2] === who).map(x => envAt(x[0], t)));

// ---------- text ----------
const TEXTS = [];
/** style: whisper (tracking in), slam (from big), hold (already there: frame 0) */
function T(t0, t1, text, style, y, size, color = '#fff', cls = '') { const e = el('txt ' + cls, text); TEXTS.push({ e, t0, t1, style, y, size, color }); return e; }
const Yl = L ? .85 : .73;
T(0, 2.35, 'Chaos', 'hold', L ? .56 : .58, L ? 190 : 170);
T(.49, 2.35, 'just got', 'whisper', L ? .70 : .665, L ? 62 : 62);
T(.92, 2.35, 'Powers', 'slam', L ? .83 : .745, L ? 170 : 160, '#fff', 'grad');
T(2.55, 4.2, 'Chain of 5', 'whisper', Yl, L ? 84 : 80);
T(18.05, 21.4, 'Hold two', 'slam', L ? .30 : .085, L ? 150 : 112, '#fff');
T(19.4, 21.4, 'Every power', 'whisper', L ? .47 : .135, L ? 58 : 50, '#cfe9f5');
T(20.12, 21.4, 'Costs your turn', 'slam', L ? .60 : .185, L ? 104 : 84, '#ff6a2b');
T(21.55, 22.5, 'Pick your moment', 'whisper', Yl, L ? 76 : 70);
function texts(t) {
    for (const x of TEXTS) {
        const on = t >= x.t0 && t < x.t1; show(x.e, on); if (!on) continue;
        const d = t - x.t0, o = lin(t, x.t1 - .16, x.t1);
        const s = x.e.style; s.fontSize = x.size + 'px'; if (!x.e.classList.contains('grad')) s.color = x.color; s.top = (x.y * H - x.size * .62) + 'px';
        if (L && x.y < .7 && t >= 18 && t < 21.5) { s.left = '60px'; s.width = '900px'; } else { s.left = '0'; s.width = '100%'; }
        if (x.style === 'whisper') {
            const k = outQ(lin(d, 0, .9));
            s.letterSpacing = (.62 - .30 * k) + 'em'; s.textIndent = s.letterSpacing; s.opacity = Math.min(1, d / .35) * (1 - o); s.transform = 'none'; s.filter = `blur(${(1 - k) * 8}px)`;
        } else if (x.style === 'hold') {
            s.letterSpacing = (.16 + .04 * Math.exp(-d * 2)) + 'em'; s.textIndent = s.letterSpacing; s.opacity = 1 - o; s.filter = o ? `blur(${o * 10}px)` : 'none';
            s.transform = `scale(${1 + d * .03})`; s.textShadow = '0 6px 40px rgba(0,0,0,.95), 0 0 70px rgba(0,0,0,.8), 0 0 40px rgba(141,123,255,.8)';
        } else {
            const k = outE(lin(d, 0, .26));
            s.letterSpacing = '.03em'; s.textIndent = '0';
            s.opacity = Math.min(1, d / .05) * (1 - o);
            s.transform = `scale(${(2.1 - 1.1 * k) * (1 + d * .018) * (1 + o * .12)})`; s.filter = `blur(${(1 - k) * 16 + o * 10}px)` + (x.e.classList.contains('grad') ? ' drop-shadow(0 6px 30px rgba(0,0,0,.9))' : '');
            s.textShadow = x.e.classList.contains('grad') ? 'none' : `0 6px 40px rgba(0,0,0,.95), 0 0 70px rgba(0,0,0,.8), 0 0 ${26 + 60 * Math.exp(-d * 5)}px ${x.color === '#fff' ? 'rgba(58,217,255,.75)' : x.color}`;
        }
    }
}

// ---------- power cards and names ----------
const card = el('card'), cardTop = el('txt'), cardName = el('txt'), cardSub = el('txt');
const pName = el('txt'), pBlurb = el('txt'), pIdx = el('txt'), pBadge = el('badge');
/** The card the game gives you, slammed onto the screen. */
function drawCard(t, t0, t1, key, x, y, size) {
    const on = t >= t0 && t < t1; for (const e of [card, cardTop, cardName, cardSub]) show(e, on); if (!on) return;
    const sp = PW.specs[key], d = t - t0, k = back(lin(d, 0, .4)), o = inQ(lin(t, t1 - .2, t1)), spin = (1 - outQ(lin(d, 0, .5))) * -180;
    card.innerHTML = PW.icons[key];
    card.style.cssText = `display:flex;position:absolute;left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px;color:${sp.color};background:radial-gradient(circle at 50% 35%, ${sp.color}44, #0a0f16 70%);border:${size * .035}px solid ${sp.color};box-shadow:0 0 ${60 + 80 * Math.exp(-d * 4)}px ${sp.color}, inset 0 0 40px ${sp.color}55;transform:perspective(900px) rotateY(${spin}deg) scale(${k * (1 + .03 * Math.sin(t * 6))}) translateY(${o * -60}px);opacity:${1 - o};z-index:7`;
    card.querySelector('svg').style.filter = `drop-shadow(0 0 ${size * .06}px ${sp.color})`;
    const q = outE(lin(d, .12, .4));
    cardTop.textContent = 'Power earned';
    cardTop.style.cssText = `display:block;position:absolute;left:0;width:100%;top:${y - size * .5 - (L ? 100 : 110)}px;font-size:${L ? 52 : 52}px;letter-spacing:${.5 - .2 * q}em;text-indent:.3em;color:#fff;opacity:${q * (1 - o)};z-index:7`;
    cardName.textContent = sp.name;
    cardName.style.cssText = `display:block;position:absolute;left:0;width:100%;top:${y + size * .5 + 26}px;font-size:${L ? 110 : 104}px;color:${sp.color};letter-spacing:.04em;opacity:${q * (1 - o)};transform:scale(${1.5 - .5 * q});text-shadow:0 0 50px ${sp.color},0 6px 30px rgba(0,0,0,.9);z-index:7`;
    show(cardSub, false);
}
function montage(t) {
    const slot = MONTAGE.find(m => t >= m[1] && t < m[2]); const i = slot ? MONTAGE.indexOf(slot) : -1;
    for (const e of [pName, pBlurb, pIdx, pBadge]) show(e, !!slot); if (!slot) return;
    const [key, t0, t1] = slot, sp = PW.specs[key], d = t - t0, o = lin(t, t1 - .14, t1);
    const k = outE(lin(d, .06, .3)), y = Yl * H;
    pName.textContent = sp.name;
    const ns = L ? 150 : 128;
    pName.style.cssText = `display:block;position:absolute;left:0;width:100%;top:${y - ns * .62}px;font-size:${ns}px;color:#fff;letter-spacing:.03em;opacity:${Math.min(1, d / .05) * (1 - o)};transform:scale(${(2.1 - 1.1 * k) * (1 + d * .02)});filter:blur(${(1 - k) * 16 + o * 10}px);text-shadow:0 6px 40px rgba(0,0,0,.95),0 0 70px rgba(0,0,0,.8),0 0 ${30 + 60 * Math.exp(-d * 5)}px ${sp.color};z-index:6`;
    const q = outQ(lin(d, .25, .6)), bs = L ? 40 : 38;
    pBlurb.textContent = sp.blurb;
    pBlurb.style.cssText = `display:block;position:absolute;left:0;width:100%;top:${y + ns * .55}px;font-size:${bs}px;text-transform:none;font-weight:500;color:#e6f4fb;letter-spacing:.02em;opacity:${q * (1 - o)};transform:translateY(${(1 - q) * 20}px);z-index:6`;
    const zs = L ? 120 : 132, bk = back(lin(d, 0, .35));
    pBadge.innerHTML = PW.icons[key];
    pBadge.style.cssText = `display:flex;position:absolute;left:${CX - zs / 2}px;top:${y - ns * .62 - zs - (L ? 22 : 30)}px;width:${zs}px;height:${zs}px;color:${sp.color};background:radial-gradient(circle at 50% 35%, ${sp.color}55, #0a0f16cc 72%);border:4px solid ${sp.color};box-shadow:0 0 ${40 + 60 * Math.exp(-d * 5)}px ${sp.color};transform:scale(${bk}) rotate(${(1 - outQ(lin(d, 0, .4))) * -90}deg);opacity:${1 - o};z-index:6`;
    pIdx.textContent = `${i + 1} / 7`;
    pIdx.style.cssText = `display:block;position:absolute;left:0;width:100%;top:${L ? 40 : 230}px;font-size:${L ? 40 : 44}px;letter-spacing:.3em;text-indent:.3em;color:${sp.color};opacity:${1 - o};z-index:6;text-shadow:0 2px 20px rgba(0,0,0,.9)`;
}

// ---------- characters ----------
const ch = {};
async function makeChars() {
    const crew = await (await fetch('/crew/crew.json')).json();
    for (const k of CHARS) {
        const e = el('char', crew[k]);
        const q = s => [...e.querySelectorAll(s)];
        ch[k] = { e, root: q('.root')[0], eyes: q('.eye'), shut: q('.shut')[0], open: q('.open')[0], ko: q('.ko')[0], tears: q('.tears')[0], shadow: q('.shadow')[0], tag: el('tag', `<b>${k}</b>`) };
        ch[k].bub = el('bub'); ch[k].bub.style.borderColor = C[k];
    }
    const n = el('char', crew.nova); n.id = 'nova'; ch.nova = { e: n };
    n.querySelectorAll('.nv-laugh,.nv-lids,.nv-brows,.nv-smirk,.nv-o').forEach(x => { x.style.display = 'none'; });
    ch.nova.q = s => n.querySelector(s);
}
const order = ['volt', 'shade', 'zorp', 'astro'];
function mood(k, t) {
    const m = { hop: [], shake: 0, wide: 1, smug: 0, ko: 0, tears: 0, tilt: 0, happy: 0 };
    const add = (a, b) => t >= a && t < b;
    if (k === 'zorp' && add(16, 18.2)) { m.wide = 1.35; m.shake = 4; m.hop.push(16.05); }
    if (k === 'shade' && add(22.3, 24.9)) { m.smug = t > 23.4 ? 1 : 0; m.tilt = -5; m.hop.push(22.45); }
    if (k === 'astro' && add(26.8, 31)) { m.wide = 1.45; m.shake = 9 * Math.exp(-(t - 27) * .3); m.tears = t > 27.4 ? 1 : 0; m.hop.push(26.95); }
    if (t > 31) m.hop.push(31.3 + order.indexOf(k) * .1, 34.75 + order.indexOf(k) * .1, k === 'volt' ? 35.5 : 99);
    if (k === 'volt' && t > 35.4) m.happy = 1;
    return m;
}
function drawChar(k, t, x, y, size, alive = 1, showTag = true) {
    const c = ch[k], m = mood(k, t), i = order.indexOf(k), e = whoEnv(k, t);
    show(c.e, alive > 0); show(c.tag, alive > 0 && showTag); if (alive <= 0) { show(c.bub, false); return; }
    let hop = 0, sq = 0;
    for (const h of m.hop) { const d = t - h; if (d > 0 && d < .4) hop = Math.max(hop, Math.sin(d / .4 * Math.PI)); if (d >= .4 && d < .6) sq = Math.max(sq, 1 - (d - .4) / .2); if (d > -.1 && d <= 0) sq = Math.max(sq, 1 + d / .1); }
    const idle = Math.sin(t * 2 * Math.PI * .85 + i * 1.7);
    const sy = 1 + idle * .018 + e * .075 - sq * .13 + hop * .05, sx = 1 - idle * .014 - e * .035 + sq * .11 - hop * .04;
    const shk = m.shake ? Math.sin(t * 70 + i) * m.shake * size / 260 : 0, pop = back(clamp(alive));
    c.e.style.cssText = `display:block;position:absolute;width:${size}px;height:${size}px;left:${x - size / 2 + shk}px;top:${y - size / 2 - hop * size * .3 + (1 - clamp(alive)) * size * .8}px;transform-origin:50% 92%;transform:scale(${sx * pop},${sy * pop}) rotate(${m.tilt + idle * 1.6 + (e ? Math.sin(t * 13) * 2.4 * e : 0)}deg);filter:drop-shadow(0 ${size * .03}px ${size * .06}px rgba(0,0,0,.55));z-index:5`;
    c.shadow.style.opacity = .5 * (1 - hop * .6);
    const blink = (t + i * .83) % 3.1 < .11 ? .1 : 1;
    for (const g of c.eyes) { const ex = g.dataset.x, ey = g.dataset.y; g.style.display = ''; g.setAttribute('transform', `translate(${ex} ${ey}) scale(${m.wide} ${blink * m.wide * (m.smug ? .5 : 1) * (m.happy && e < .1 ? .7 : 1)}) translate(${-ex} ${-ey})`); }
    c.ko.style.display = 'none'; c.tears.style.display = m.tears ? '' : 'none';
    if (m.tears) c.tears.setAttribute('transform', `translate(0 ${(t * 26) % 12})`);
    const mouth = Math.max(e, m.wide > 1.25 ? .45 : 0), talking = mouth > .07;
    c.shut.style.display = talking ? 'none' : ''; c.open.style.display = talking ? '' : 'none';
    if (talking) { const my = c.open.dataset.y; c.open.setAttribute('transform', `translate(64 ${my}) scale(${.75 + mouth * .4} ${.12 + mouth * .95}) translate(-64 ${-my})`); }
    c.tag.style.cssText = `display:${showTag ? 'block' : 'none'};position:absolute;left:${x - 150}px;width:300px;top:${y + size * .43}px;font-size:25px;opacity:${clamp(alive)};z-index:5`;
    c.tag.firstChild.style.cssText = `background:${C[k]};padding:3px 18px 4px`;
}
function bubble(k, t, x, yTop, maxW, size) {
    const c = ch[k]; let cur = null;
    for (const s of VO) if (s[2] === k && s[3] && t >= s[1] - .05 && t < s[1] + takes[s[0]].dur + .35) cur = s;
    show(c.bub, !!cur); if (!cur) return;
    const d = t - (cur[1] - .05), out = lin(t, cur[1] + takes[cur[0]].dur + .2, cur[1] + takes[cur[0]].dur + .35);
    const s = back(lin(d, 0, .28)) * (1 - out * .3);
    c.bub.innerHTML = cur[3] + '<i></i>';
    const loud = /^NO/.test(cur[3]) || /\?!/.test(cur[3]);
    const jitter = loud ? Math.sin(t * 60) * 3 : 0;
    c.bub.style.cssText = `display:block;position:absolute;border-color:${C[k]};padding:${size * .42}px ${size * .7}px;max-width:${maxW}px;width:max-content;font-size:${size * (loud ? 1.15 : 1)}px;left:0;top:0;z-index:8;opacity:${1 - out}`;
    const bw = c.bub.offsetWidth, bh = c.bub.offsetHeight, bx = clamp(x - bw / 2, 24, W - bw - 24);
    c.bub.style.left = bx + jitter + 'px'; c.bub.style.top = (yTop - bh) + 'px'; c.bub.style.transform = `scale(${s})`;
    c.bub.querySelector('i').style.left = clamp(x - bx, 40, bw - 40) + 'px';
}
/** One of the crew popping into a gameplay shot, with a pool of light under them. */
function cameo(k, t, t0, t1, x, y, size, bx, by) {
    const a = lin(t, t0, t0 + .35) * (1 - lin(t, t1 - .25, t1));
    if (a > 0) { const g = v.createRadialGradient(x, y + size * .3, 0, x, y + size * .3, size * 1.1); g.addColorStop(0, 'rgba(0,0,0,.75)'); g.addColorStop(1, 'rgba(0,0,0,0)'); v.globalAlpha = a; v.fillStyle = g; v.fillRect(x - size * 1.2, y - size, size * 2.4, size * 2.4); v.globalAlpha = 1; }
    drawChar(k, t, x, y, size, a, true);
    if (a > 0) bubble(k, t, bx ?? x, by ?? y - size * .5, L ? 560 : 640, L ? 42 : 46); else show(ch[k].bub, false);
}

// ---------- chain counter (the game's own words) ----------
const TIERS = [[2, 'chain'], [3, 'combo!'], [5, 'chain reaction!'], [8, 'meltdown!'], [12, 'supercritical!']];
const chip = el('chip');
let CHAINS = [];
function chain(t, x, y, k = 1, color = C.volt) {
    let last = null; for (const c of CHAINS) if (c[0] <= t && c[1] >= 2) last = c;
    const on = last && t - last[0] < 1.1 && SHOTS.some(s => t >= s[2] && t < s[3] && last[0] >= s[2]); show(chip, !!on); if (!on) return;
    let word = 'chain'; for (const [n, w] of TIERS) if (last[1] >= n) word = w;
    const d = t - last[0], s = (1 + .38 * Math.exp(-d * 14)) * k, o = 1 - lin(d, .8, 1.1);
    chip.innerHTML = `<span style="--c:${color};padding:${14 * k}px ${34 * k}px ${12 * k}px"><em style="font-size:${84 * k}px">×${last[1]}</em><small style="font-size:${22 * k}px">${word}</small></span>`;
    chip.style.cssText = `display:block;position:absolute;left:${x - CX}px;width:${W}px;top:${y}px;opacity:${o};transform:scale(${s / k});transform-origin:50% 40%;z-index:6`;
}

// ---------- particles ----------
const SPH = {};
function mixc(a, b, k) { const h = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)); const x = h(a), y = h(b); return `rgb(${x.map((p, i) => Math.round(p + (y[i] - p) * k)).join(',')})`; }
function sphere(c, r) {
    const key = c + r; if (SPH[key]) return SPH[key];
    const s = document.createElement('canvas'); s.width = s.height = Math.ceil((r * 2 + 4) * Q); const g = s.getContext('2d'); g.scale(Q, Q);
    const gr = g.createRadialGradient(r * .72, r * .66, r * .06, r, r, r); gr.addColorStop(0, '#fff'); gr.addColorStop(.18, mixc(c, '#ffffff', .55)); gr.addColorStop(.6, c); gr.addColorStop(1, mixc(c, '#000000', .55));
    g.fillStyle = gr; g.beginPath(); g.arc(r + 2, r + 2, r, 0, 7); g.fill(); return SPH[key] = s;
}
function burst(t, t0, x, y, n, power, seed, cols, life = 2.2) {
    const d = t - t0; if (d < 0 || d > life) return;
    fx.save();
    for (let i = 0; i < n; i++) {
        const a = hash(seed + i) * Math.PI * 2, sp = power * (.35 + hash(seed + i * 3.1) * .9), r = Math.round(8 + hash(seed + i * 7.7) * 26);
        const k = 1 - Math.exp(-d * 2.6), px = x + Math.cos(a) * sp * k, py = y + Math.sin(a) * sp * k * (L ? .75 : 1.1) + d * d * 120;
        const o = 1 - lin(d, life * .55, life), c = cols[i % cols.length];
        fx.globalAlpha = o; fx.globalCompositeOperation = 'lighter'; const g = fx.createRadialGradient(px, py, 0, px, py, r * 3); g.addColorStop(0, c + '88'); g.addColorStop(1, c + '00'); fx.fillStyle = g; fx.fillRect(px - r * 3, py - r * 3, r * 6, r * 6);
        fx.globalCompositeOperation = 'source-over'; fx.drawImage(sphere(c, r), px - r, py - r, r * 2 + 4, r * 2 + 4);
    }
    fx.restore();
}
function ring(t, t0, x, y, r1, c, w = 10, dur = .8) { const d = t - t0; if (d < 0 || d > dur) return; const k = outQ(d / dur); fx.save(); fx.globalAlpha = 1 - k; fx.strokeStyle = c; fx.lineWidth = w * (1 - k * .8); fx.shadowBlur = 40 * Q; fx.shadowColor = c; fx.beginPath(); fx.arc(x, y, r1 * k, 0, 7); fx.stroke(); fx.restore(); }

// ---------- logo, backdrop ----------
const logo = el('logo', [...'FISSILE'].map(c => `<span>${c}</span>`).join('')), logoSub = el('txt'), studio = el('txt', 'Design Dynasty Studios'), earnLine = el('txt');
const endBadges = Object.keys({ bomb: 1, surge: 1, steal: 1, blackhole: 1, freeze: 1, shield: 1, timewarp: 1 }).map(() => el('badge'));
function mark(x, y, s, t, t0) {
    const d = t - t0; if (d < 0) return; const k = back(lin(d, 0, .5)); fx.save(); fx.translate(x, y); fx.scale(s * k, s * k); fx.globalCompositeOperation = 'lighter';
    const pulse = .5 + .5 * Math.sin(t * 5);
    const g = fx.createRadialGradient(0, 0, 0, 0, 0, 70); g.addColorStop(0, 'rgba(58,217,255,.55)'); g.addColorStop(1, 'rgba(58,217,255,0)'); fx.fillStyle = g; fx.fillRect(-70, -70, 140, 140);
    fx.strokeStyle = 'rgba(58,217,255,.6)'; fx.lineWidth = 2; fx.beginPath(); fx.arc(0, 0, 19, 0, 7); fx.stroke();
    fx.globalCompositeOperation = 'source-over'; fx.strokeStyle = '#3ad9ff'; fx.lineWidth = 2.4;
    for (let i = 0; i < 4; i++) { fx.save(); fx.rotate(i * Math.PI / 2); fx.beginPath(); fx.moveTo(0, -9); fx.lineTo(0, -17); fx.stroke(); fx.fillStyle = '#3ad9ff'; fx.beginPath(); fx.arc(0, -20 - pulse * 1.5, 3.6, 0, 7); fx.fill(); fx.restore(); }
    fx.fillStyle = '#c9f5ff'; fx.shadowBlur = 24 * Q; fx.shadowColor = '#3ad9ff'; fx.beginPath(); fx.arc(0, 0, 9.5 + pulse, 0, 7); fx.fill(); fx.restore();
}
function drawLogo(t, t0, tSub, y, size) {
    const on = t >= t0; show(logo, on); show(logoSub, on && t >= tSub); if (!on) return;
    const d = t - t0, sp = .26 + .1 * Math.exp(-d * 3);
    logo.style.cssText = `display:block;position:absolute;top:${y - size * .68}px;font-size:${size}px;letter-spacing:${sp}em;text-indent:${sp}em;color:#f4fbff;z-index:5;text-shadow:0 0 ${18 + 90 * Math.exp(-d * 3)}px rgba(58,217,255,.9),0 0 8px rgba(255,255,255,.35)`;
    [...logo.children].forEach((c, i) => { const q = outE(lin(d, i * .018, i * .018 + .3)); c.style.opacity = q; c.style.transform = `translateY(${(1 - q) * -60}px) scale(${1.6 - .6 * q})`; });
    const e = t - tSub; if (e >= 0) {
        const q = outE(lin(e, 0, .3)), w2 = outE(lin(t, WORDS.mode, WORDS.mode + .3));
        logoSub.innerHTML = `<span class="grad">Chaos</span> <span style="display:inline-block;opacity:${w2};transform:scale(${1.6 - .6 * w2})">mode</span>`;
        logoSub.style.cssText = `display:block;position:absolute;left:0;width:100%;top:${y + size * .5}px;font-size:${size * .42}px;letter-spacing:.12em;text-indent:.12em;color:#fff;opacity:${q};transform:scale(${1.5 - .5 * q});z-index:5;filter:drop-shadow(0 4px 24px rgba(0,0,0,.9))`;
    }
}
function backdrop(t) {
    const g = v.createRadialGradient(CX, H * .46, 0, CX, H * .46, Math.max(W, H) * .7); g.addColorStop(0, '#16123a'); g.addColorStop(.45, '#0a0d1c'); g.addColorStop(1, '#030507'); v.fillStyle = g; v.fillRect(0, 0, W, H);
    v.save(); v.strokeStyle = 'rgba(141,123,255,.06)'; v.lineWidth = 2; const s = 120, off = (t * 16) % s;
    for (let x = -s + off; x < W + s; x += s) { v.beginPath(); v.moveTo(x, 0); v.lineTo(x, H); v.stroke(); } for (let y = -s + off; y < H + s; y += s) { v.beginPath(); v.moveTo(0, y); v.lineTo(W, y); v.stroke(); } v.restore();
    const cols = Object.values(PW.specs).map(s => s.color);
    for (let i = 0; i < 26; i++) { const x = hash(i) * W, y = (hash(i + 50) * H + H * 2 - t * (14 + hash(i + 9) * 30)) % H, r = 2 + hash(i + 3) * 4; v.globalAlpha = .18 + .2 * Math.sin(t * 2 + i); v.fillStyle = cols[i % 7]; v.beginPath(); v.arc(x, y, r, 0, 7); v.fill(); } v.globalAlpha = 1;
}

// ---------- the phone ----------
const ph = el('phone'), phc = document.createElement('canvas'); phc.width = 975; phc.height = 2110; ph.appendChild(phc); const phg = phc.getContext('2d');
const call = el('callout'), cc = document.createElement('canvas'); cc.width = 975; cc.height = 170; call.appendChild(cc); const ccg = cc.getContext('2d');
async function phone(t) {
    const on = t >= 18 && t < 21.5; show(ph, on); show(call, on); if (!on) return;
    const img = await frameOf('UI', 'bar', t - 18 + UI[0][1]);
    phg.filter = 'brightness(1.22) contrast(1.04)'; phg.drawImage(img, 0, 0, 975, 2110);
    const k = outQ(lin(t, 18, 18.5)), ex = inQ(lin(t, 21.3, 21.5));
    const h = L ? 960 : 1180, w = h * 390 / 844, x = L ? 1390 : CX, y = L ? 540 : 1090;
    ph.style.cssText = `display:block;position:absolute;width:${w}px;height:${h}px;left:${x - w / 2}px;top:${y - h / 2}px;border-radius:${h * .052}px;transform:perspective(2200px) translateY(${(1 - k) * 420 - ex * 300}px) rotateY(${(L ? -12 : 0) * (1.6 - .6 * k)}deg) rotateX(${(1 - k) * 24}deg) scale(${.86 + .14 * k});opacity:${Math.min(1, k * 2) * (1 - ex)};z-index:4`;
    // the power bar, lifted out of the phone and enlarged
    ccg.drawImage(img, 0, 1940, 975, 170, 0, 0, 975, 170);
    const ck = back(lin(t, 18.35, 18.75)), cw = L ? 820 : 900, chh = cw * 170 / 975, cx = L ? 520 : CX, cy = L ? 830 : 1650;
    call.style.cssText = `display:block;position:absolute;width:${cw}px;height:${chh}px;left:${cx - cw / 2}px;top:${cy - chh / 2}px;transform:scale(${ck}) translateY(${ex * -200}px);opacity:${clamp(ck) * (1 - ex)};z-index:6;background:#05070a`;
}

// ---------- the film ----------
window.__render = async t => {
    v.setTransform(Q, 0, 0, Q, 0, 0); v.globalAlpha = 1; v.fillStyle = '#05070a'; v.fillRect(0, 0, W, H); fx.setTransform(Q, 0, 0, Q, 0, 0); fx.clearRect(0, 0, W, H);
    const pz = punch(t);
    let flash = 0, flashC = '#bff3ff';
    const hit = (at, amp, c) => { const d = t - at; if (d >= 0 && d < .6) { const a = amp * Math.exp(-d * 9); if (a > flash) { flash = a; flashC = c || '#bff3ff'; } } };
    const shot = SHOTS.find(s => t >= s[2] && t < s[3]);
    show(chip, false);
    for (const k of CHARS) { show(ch[k].e, false); show(ch[k].tag, false); show(ch[k].bub, false); } show(ch.nova.e, false);

    // ----- full-bleed gameplay
    if (shot) {
        const img = await frameOf(ORI, shot[0], t - shot[2] + shot[1]);
        const fin = shot[0] === 'finale', tense = fin ? lin(t, 21.6, 24.5) * (1 - lin(t, 24.55, 24.7)) : 0;
        footage(img, CX - W * pz / 2, H / 2 - H * pz / 2, W * pz, H * pz, { bloom: .17 + (fin && t > 25 ? .1 : 0), dim: 1 - tense * .35 });
        const g = v.createLinearGradient(0, H * (L ? .6 : .56), 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.55, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,.78)'); v.fillStyle = g; v.fillRect(0, H * .5, W, H * .5);
        chain(t, CX, L ? 56 : 300, L ? 1 : 1.15, shot[0] === 'finale' ? C.shade : C.volt);
    }
    for (const [at, power] of events('powerUse')) { const c = PW.specs[power].color; hit(at + .42, .45, c); }
    for (const [at] of events('explode')) hit(at, .12);

    // ----- the hook: the vortex, and the words
    if (t < 2.5) { hit(1.25, .5, '#8d7bff'); ring(t, 1.25, CX, H / 2, L ? 900 : 800, '#8d7bff', 16, .9); }
    // ----- a chain of five earns a card
    const earned = events('powerEarned')[0];
    if (earned) {
        const t0 = Math.max(earned[0], 4.3), cy = L ? 470 : 820;
        drawCard(t, t0, 5.5, earned[1], CX, cy, L ? 260 : 300);
        if (t >= t0 && t < 5.5) { const d = t - t0; v.fillStyle = `rgba(0,0,0,${.45 * outQ(clamp(d / .2))})`; v.fillRect(0, 0, W, H); }
        hit(t0, .7, PW.specs[earned[1]].color); ring(t, t0, CX, cy, 900, PW.specs[earned[1]].color, 18, .8); burst(t, t0, CX, cy, 34, L ? 900 : 800, 21, Object.values(PW.specs).map(s => s.color), 1.6);
    } else drawCard(t, 0, 0);
    // ----- seven powers
    montage(t);
    for (const [, t0] of MONTAGE) hit(t0, .25, '#ffffff');
    // ----- time warp: Zorp loses a turn
    if (t >= 15.9 && t < 18.2) cameo('zorp', t, 16, 18.1, L ? 1560 : 300, L ? 790 : 1500, L ? 280 : 300, L ? 1380 : 560, L ? 600 : 1300);
    else if (t < 22) { show(ch.zorp.e, false); show(ch.zorp.tag, false); show(ch.zorp.bub, false); }

    // ----- hold two: the real power bar
    if (t >= 18 && t < 21.5) backdrop(t);
    await phone(t);
    hit(18, .3); hit(20.12, .35, '#ff6a2b');

    // ----- the finale: Shade waits, the bomb, the board
    if (t >= 22.2 && t < 25) cameo('shade', t, 22.3, 24.9, L ? 330 : 270, L ? 790 : 1480, L ? 300 : 320, L ? 520 : 600, L ? 590 : 1270);
    else if (t >= 21.5 && t < 31) { show(ch.shade.e, false); show(ch.shade.tag, false); show(ch.shade.bub, false); }
    const win = events('win')[0];
    if (win) { hit(win[0], .8, C.shade); ring(t, win[0], CX, H / 2, L ? 1300 : 1200, C.shade, 26, 1); burst(t, win[0] + .02, CX, H / 2, 50, L ? 1200 : 1100, 91, [C.shade, '#ffd0d8', C.shade]); }
    if (t >= 26.7 && t < 31) cameo('astro', t, 26.9, 30.95, L ? 1560 : 780, L ? 790 : 1480, L ? 300 : 320, L ? 1300 : 540, L ? 590 : 1270);
    else if (t < 31) { show(ch.astro.e, false); show(ch.astro.tag, false); show(ch.astro.bub, false); }

    // ----- friends, the computer, online
    if (t >= 30.9 && t < 33.5) {
        backdrop(t);
        const out = inQ(lin(t, 33.3, 33.5));
        const P = L ? [[400, 520], [960, 520], [1520, 520]] : [[CX, 430], [CX, 900], [CX, 1370]];
        const lab = (e, txt, at, x, y, c) => { const q = outE(lin(t, at, at + .26)); e.textContent = txt; e.style.cssText = `display:${t >= at ? 'block' : 'none'};position:absolute;left:${x - 500}px;width:1000px;top:${y}px;font-size:${L ? 88 : 84}px;color:#fff;opacity:${q * (1 - out)};transform:scale(${2 - q});letter-spacing:.05em;z-index:6;text-shadow:0 0 50px ${c},0 6px 30px rgba(0,0,0,.9)`; };
        // friends: the crew, one phone
        const cs = L ? 210 : 200;
        order.forEach((k, i) => drawChar(k, t, P[0][0] + (i - 1.5) * cs * (L ? .8 : .92), P[0][1] - (L ? 60 : 80), cs, lin(t, WORDS.friends - .25 + i * .06, WORDS.friends + .1 + i * .06) * (1 - out), false));
        order.forEach(k => show(ch[k].bub, false));
        lab(labs[0], 'Friends', WORDS.friends, P[0][0], P[0][1] + (L ? 80 : 50), C.zorp); hit(WORDS.friends, .25, C.zorp);
        // the computer: Nova
        const nv = ch.nova, na = back(lin(t, WORDS.computer - .1, WORDS.computer + .3)) * (1 - out), ns = L ? 250 : 230;
        nv.e.style.cssText = `display:${t >= WORDS.computer - .1 ? 'block' : 'none'};position:absolute;width:${ns}px;height:${ns}px;left:${P[1][0] - ns / 2}px;top:${P[1][1] - ns / 2 - (L ? 60 : 80)}px;transform:scale(${na});filter:drop-shadow(0 0 50px rgba(58,217,255,.5));z-index:5`;
        nv.e.querySelector('svg').style.cssText = 'width:100%;height:100%';
        lab(labs[1], 'Computer', WORDS.computer, P[1][0], P[1][1] + (L ? 80 : 50), C.volt); hit(WORDS.computer, .25, C.volt);
        // online: four players, linked
        if (t >= WORDS.online - .1) {
            const q = outQ(lin(t, WORDS.online - .1, WORDS.online + .35)), R = L ? 110 : 100, cxo = P[2][0], cyo = P[2][1] - (L ? 60 : 80);
            const pts = [0, 1, 2, 3].map(i => [cxo + Math.cos(i * Math.PI / 2 + t * .6) * R, cyo + Math.sin(i * Math.PI / 2 + t * .6) * R * .8]);
            fx.save(); fx.globalAlpha = 1 - out; fx.globalCompositeOperation = 'lighter';
            for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) { const [x1, y1] = pts[a], [x2, y2] = pts[b]; fx.strokeStyle = 'rgba(58,217,255,.45)'; fx.lineWidth = 4; fx.shadowBlur = 20 * Q; fx.shadowColor = C.volt; fx.beginPath(); fx.moveTo(x1, y1); fx.lineTo(x1 + (x2 - x1) * q, y1 + (y2 - y1) * q); fx.stroke(); const u = (t * 1.9 + a * .3 + b * .17) % 1; if (q >= 1) { fx.fillStyle = '#eaffff'; fx.beginPath(); fx.arc(x1 + (x2 - x1) * u, y1 + (y2 - y1) * u, 7, 0, 7); fx.fill(); } }
            fx.globalCompositeOperation = 'source-over'; pts.forEach(([x, y], i) => { const r = 26 * q; fx.drawImage(sphere(Object.values(C)[i], 26), x - r, y - r, r * 2, r * 2); }); fx.restore();
        }
        lab(labs[2], 'Online', WORDS.online, P[2][0], P[2][1] + (L ? 80 : 50), C.astro); hit(WORDS.online, .25, C.astro);
        hit(30.9, .3);
    } else { labs.forEach(e => show(e, false)); show(ch.nova.e, false); }

    // ----- end card
    if (t >= 33.5) {
        backdrop(t); const y = H * (L ? .27 : .25);
        drawLogo(t, 33.5, 34.3, y, L ? 190 : 150);
        burst(t, 33.5, CX, y, 44, L ? 1100 : 900, 177, Object.values(PW.specs).map(s => s.color)); mark(CX, y - (L ? 185 : 200), L ? 2.2 : 2.6, t, 33.5); ring(t, 33.5, CX, y, 1100, '#8d7bff', 20, 1); hit(33.5, .7, '#c9b8ff');
        const keys = Object.keys(PW.specs), bs = L ? 96 : 104, gap = L ? 128 : 136, by = L ? 560 : 900;
        keys.forEach((k, i) => {
            const e = endBadges[i], a = back(lin(t, 34.4 + i * .07, 34.75 + i * .07)), sp = PW.specs[k];
            e.innerHTML = PW.icons[k];
            const x = L ? CX + (i - 3) * gap : CX + ((i < 4 ? i - 1.5 : i - 5)) * gap, yy = L ? by : by + (i < 4 ? 0 : gap);
            e.style.cssText = `display:${t >= 34.4 + i * .07 ? 'flex' : 'none'};position:absolute;left:${x - bs / 2}px;top:${yy - bs / 2 + Math.sin(t * 3 + i) * 4}px;width:${bs}px;height:${bs}px;color:${sp.color};background:radial-gradient(circle at 50% 35%, ${sp.color}44, #0a0f16 72%);border:3px solid ${sp.color};box-shadow:0 0 30px ${sp.color}88;transform:scale(${a});z-index:5`;
            hit(34.4 + i * .07, .06, sp.color);
        });
        const q = outQ(lin(t, 34.9, 35.4));
        earnLine.textContent = 'Chains of 5 earn powers';
        earnLine.style.cssText = `display:block;position:absolute;left:0;width:100%;top:${L ? 636 : 1130}px;font-size:${L ? 34 : 36}px;letter-spacing:.24em;text-indent:.24em;color:#cfe0ea;opacity:${q};z-index:5`;
        const size = L ? 200 : 210, cy = L ? 905 : 1400, xs = L ? [600, 840, 1080, 1320] : [165, 405, 675, 915];
        order.forEach((k, i) => drawChar(k, t, xs[i], cy, size, lin(t, 33.9 + i * .1, 34.3 + i * .1), false));
        order.forEach((k, i) => bubble(k, t, xs[i], cy - size * .48, 420, L ? 40 : 44));
        show(studio, t > 34.2); studio.style.cssText = `display:${t > 34.2 ? 'block' : 'none'};position:absolute;left:0;width:100%;top:${L ? 1020 : 1560}px;font-size:${L ? 22 : 26}px;letter-spacing:.42em;text-indent:.42em;color:#7f97a6;opacity:${lin(t, 34.2, 35)};z-index:5`;
        hit(35.55, .2);
    } else {
        show(logo, false); show(logoSub, false); show(studio, false); show(earnLine, false); endBadges.forEach(e => show(e, false));
        if (t < 30.9) for (const k of ['volt']) { show(ch[k].e, false); show(ch[k].tag, false); show(ch[k].bub, false); }
        if (t < 30.9 || t >= 33.5) { /* crew placement handled by the sections */ }
    }
    texts(t);
    $('flash').style.cssText += `;background:${flashC};opacity:${Math.min(.85, flash)};mix-blend-mode:screen;position:absolute;width:100%;height:100%`;
    grain(t);
};
const labs = [el('txt'), el('txt'), el('txt')];
const gc = $('grain'); gc.width = L ? 960 : 540; gc.height = Math.round(gc.width * H / W); const gg = gc.getContext('2d');
function grain(t) { const n = Math.floor(t * 30), im = gg.createImageData(gc.width, gc.height); let s = n * 7919 + 13; for (let i = 0; i < im.data.length; i += 4) { s = (s * 1664525 + 1013904223) | 0; const q = (s >>> 24); im.data[i] = im.data[i + 1] = im.data[i + 2] = q; im.data[i + 3] = 255; } gg.putImageData(im, 0, 0); }

window.__ready = (async () => {
    takes = await (await fetch('/build/voice/takes.json')).json();
    PW = await (await fetch('powers.json')).json();
    for (const s of SHOTS) meta[ORI + s[0]] = await (await fetch(`/build/clips/${ORI}/${s[0]}/sfx.json`)).json();
    for (const u of UI) meta['UI' + u[0]] = await (await fetch(`/build/clips/UI/${u[0]}/sfx.json`)).json();
    CHAINS = events('chain').map(([at, depth]) => [at, depth]);
    CUTS = [...new Set([...SHOTS.map(s => s[2]), ...MONTAGE.map(m => m[1]), 18, 30.9, 33.5, 25.17])].filter(x => x > 0);
    await makeChars(); await document.fonts.ready;
})();
