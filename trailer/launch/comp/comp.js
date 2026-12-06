// FISSILE 3.0 launch trailer. window.__render(t) draws frame t; nothing depends on the frame before.
// Built from the main trailer (crew, board, modes, Nova, phones) and the Chaos Powers trailer (cards,
// montage), with the new match intro and victory film captured from the real app.
const ORI = new URLSearchParams(location.search).get('o') || 'L';
const L = ORI === 'L', W = L ? 1920 : 1080, H = L ? 1080 : 1920, CX = W / 2;
const Q = devicePixelRatio;
const $ = id => document.getElementById(id);
const C = { volt: '#3ad9ff', shade: '#ff3355', zorp: '#5df08a', astro: '#ffb020', nova: '#ffb79e' };
const CHARS = ['volt', 'shade', 'zorp', 'astro'];
const { VO, MONTAGE, UI, TAPS, WORDS, DUR, WINNER_LEAD } = TL;
let SHOTS = TL.SHOTS;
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
/** root: C (this folder's captures), M (main trailer), X (chaos trailer); dir: L, P or UI */
async function frameOf(root, dir, clip, sec) {
    const m = meta[root + dir + clip], n = clamp(Math.floor(sec * 60 + .001), 0, m.frames - 1);
    const key = `${root}/${dir}/${clip}/${String(n).padStart(4, '0')}.jpg`;
    if (cache.has(key)) return cache.get(key);
    const bmp = await createImageBitmap(await (await fetch('/' + key)).blob());
    cache.set(key, bmp);
    if (cache.size > 14) { const k = cache.keys().next().value; cache.get(k).close(); cache.delete(k); }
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
/** When things happen inside the gameplay shots, in film time: [t, ...args, clip] */
function events(kind, only) {
    const out = [];
    for (const [root, clip, from, t0, t1] of SHOTS) {
        if (only && clip !== only) continue;
        for (const l of meta[root + ORI + clip].log) { const at = t0 + l[0] / 1000 - from; if (l[1] === kind && at >= t0 - .02 && at < t1) out.push([at, ...l.slice(2), clip]); }
    }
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
function T(t0, t1, text, style, y, size, color = '#fff', cls = '', left = 0) { const e = el('txt ' + cls, text); TEXTS.push({ e, t0, t1, style, y, size, color, left }); return e; }
const Yl = L ? .85 : .73;
// the drop: the hook is on screen in frame 0
T(0, 2.3, 'Every match', 'hold', L ? .63 : .64, L ? 120 : 104);
T(.67, 2.3, 'starts with a', 'whisper', L ? .74 : .70, L ? 52 : 50);
T(WORDS.drop - .02, 2.35, 'Drop', 'slam', L ? .86 : .78, L ? 190 : 170, '#fff', 'grad');
T(WORDS.reactor - .04, 4.2, 'Into the reactor', 'slam', Yl, L ? 118 : 86, C.volt);
// the rules
T(4.5, 5.72, 'Overload', 'slam', Yl, L ? 150 : 132, C.volt);
T(WORDS.bursts - .02, 6.9, 'It bursts', 'slam', Yl, L ? 150 : 132, C.shade);
T(6.95, 8.72, 'Captures everything', 'whisper', Yl, L ? 70 : 58);
T(WORDS.tap - .3, 9.8, 'One tap', 'slam', Yl, L ? 150 : 132, C.astro);
T(9.83, 10.95, 'The whole board', 'slam', Yl, L ? 124 : 96, C.volt);
// chaos
T(21.05, 22.35, 'Chain of 5', 'whisper', Yl, L ? 84 : 80);
// ten players, Nova, online (in landscape the words sit left of the phone)
T(WORDS.ten - .02, 34.7, '10 players', 'slam', L ? .42 : .085, L ? 158 : 116, C.volt, '', L ? -400 : 0);
T(WORDS.phone - .1, 34.7, '1 phone', 'slam', L ? .60 : .155, L ? 158 : 116, '#fff', '', L ? -400 : 0);
T(34.85, 36.95, 'Face Nova', 'slam', L ? .30 : .13, L ? 130 : 120, '#fff', '', L ? 400 : 0);
T(36.05, 39.2, 'She talks back', 'whisper', L ? .46 : .205, L ? 56 : 58, C.volt, '', L ? 400 : 0);
T(39.35, 41.45, 'Go online', 'slam', L ? .42 : .085, L ? 150 : 116, '#fff', '', L ? -400 : 0);
T(WORDS.ranks - .3, 41.45, 'Climb the ranks', 'slam', L ? .60 : .155, L ? 96 : 84, C.astro, '', L ? -400 : 0);
// the win
T(41.62, 43.2, 'And when you win…', 'whisper', Yl, L ? 64 : 58);
T(45.96, 46.9, 'With a bang', 'slam', Yl, L ? 160 : 124, '#fff', 'grad');
const MODES = [['Classic', 'Pure strategy'], ['Blitz', '10 seconds a turn'], ['Chaos', 'Seven powers'], ['Power Cells', 'One engineered board'], ['Team Battle', '2 v 2'], ['Tournament', 'First to three wins'], ['Survival', 'Outlast the system']];
const modeBig = el('txt'), modeSub = el('txt'), modeIdx = el('txt');
function texts(t) {
    for (const x of TEXTS) {
        const on = t >= x.t0 && t < x.t1; show(x.e, on); if (!on) continue;
        const d = t - x.t0, o = lin(t, x.t1 - .16, x.t1), grad = x.e.classList.contains('grad');
        const s = x.e.style; s.fontSize = x.size + 'px'; if (!grad) s.color = x.color; s.top = (x.y * H - x.size * .62) + 'px';
        s.left = x.left + 'px'; s.width = W + 'px';
        if (x.style === 'whisper') {
            const k = outQ(lin(d, 0, .9));
            s.letterSpacing = (.62 - .30 * k) + 'em'; s.textIndent = s.letterSpacing; s.opacity = Math.min(1, d / .35) * (1 - o); s.transform = 'none'; s.filter = `blur(${(1 - k) * 8}px)`;
        } else if (x.style === 'hold') {
            s.letterSpacing = (.12 + .04 * Math.exp(-d * 2)) + 'em'; s.textIndent = s.letterSpacing; s.opacity = 1 - o; s.filter = o ? `blur(${o * 10}px)` : 'none';
            s.transform = `scale(${1 + d * .03})`; s.textShadow = '0 6px 40px rgba(0,0,0,.95), 0 0 70px rgba(0,0,0,.8), 0 0 40px rgba(58,217,255,.7)';
        } else {
            const k = outE(lin(d, 0, .26));
            s.letterSpacing = '.03em'; s.textIndent = '0';
            s.opacity = Math.min(1, d / .05) * (1 - o);
            s.transform = `scale(${(2.1 - 1.1 * k) * (1 + d * .018) * (1 + o * .12)})`; s.filter = `blur(${(1 - k) * 16 + o * 10}px)` + (grad ? ' drop-shadow(0 6px 30px rgba(0,0,0,.9))' : '');
            s.textShadow = grad ? 'none' : `0 6px 40px rgba(0,0,0,.95), 0 0 70px rgba(0,0,0,.8), 0 0 ${26 + 60 * Math.exp(-d * 5)}px ${x.color === '#fff' ? 'rgba(58,217,255,.75)' : x.color}`;
        }
    }
}

// ---------- power cards and names (Chaos trailer) ----------
const card = el('card'), cardTop = el('txt'), cardName = el('txt');
const pName = el('txt'), pBlurb = el('txt'), pIdx = el('txt'), pBadge = el('badge');
function drawCard(t, t0, t1, key, x, y, size) {
    const on = !!key && t >= t0 && t < t1; for (const e of [card, cardTop, cardName]) show(e, on); if (!on) return;
    const sp = PW.specs[key], d = t - t0, k = back(lin(d, 0, .4)), o = inQ(lin(t, t1 - .2, t1)), spin = (1 - outQ(lin(d, 0, .5))) * -180;
    card.innerHTML = PW.icons[key];
    card.style.cssText = `display:flex;position:absolute;left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px;color:${sp.color};background:radial-gradient(circle at 50% 35%, ${sp.color}44, #0a0f16 70%);border:${size * .035}px solid ${sp.color};box-shadow:0 0 ${60 + 80 * Math.exp(-d * 4)}px ${sp.color}, inset 0 0 40px ${sp.color}55;transform:perspective(900px) rotateY(${spin}deg) scale(${k * (1 + .03 * Math.sin(t * 6))}) translateY(${o * -60}px);opacity:${1 - o};z-index:7`;
    card.querySelector('svg').style.filter = `drop-shadow(0 0 ${size * .06}px ${sp.color})`;
    const q = outE(lin(d, .12, .4));
    cardTop.textContent = 'Power earned';
    cardTop.style.cssText = `display:block;position:absolute;left:0;width:100%;top:${y - size * .5 - 110}px;font-size:52px;letter-spacing:${.5 - .2 * q}em;text-indent:.3em;color:#fff;opacity:${q * (1 - o)};z-index:7`;
    cardName.textContent = sp.name;
    cardName.style.cssText = `display:block;position:absolute;left:0;width:100%;top:${y + size * .5 + 26}px;font-size:${L ? 110 : 104}px;color:${sp.color};letter-spacing:.04em;opacity:${q * (1 - o)};transform:scale(${1.5 - .5 * q});text-shadow:0 0 50px ${sp.color},0 6px 30px rgba(0,0,0,.9);z-index:7`;
}
function montage(t) {
    const slot = MONTAGE.find(m => t >= m[1] && t < m[2]);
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
    pIdx.textContent = 'Chaos powers';
    pIdx.style.cssText = `display:block;position:absolute;left:0;width:100%;top:${L ? 40 : 230}px;font-size:${L ? 40 : 44}px;letter-spacing:.3em;text-indent:.3em;color:${sp.color};z-index:6;text-shadow:0 2px 20px rgba(0,0,0,.9)`;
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
    const n = el('char', crew.nova); n.id = 'nova'; ch.nova = { e: n, bub: el('bub') }; ch.nova.bub.style.borderColor = C.volt;
    n.querySelectorAll('.nv-laugh,.nv-lids,.nv-brows,.nv-smirk,.nv-o').forEach(x => { x.style.display = 'none'; });
    ch.nova.q = s => n.querySelector(s);
}
const order = ['volt', 'shade', 'zorp', 'astro'];
const FR = 10.55;   // the friends scene is the main trailer's, 10.55 s earlier: its moods are kept in its own times
function mood(k, t) {
    const m = { hop: [], shake: 0, wide: 1, smug: 0, ko: 0, tears: 0, tilt: 0, happy: 0 };
    if (t >= 52.9) { m.hop = [53.1 + order.indexOf(k) * .12, WORDS.reaction + order.indexOf(k) * .12, 55.6 + (k === 'volt' ? 0 : .3)]; if (k === 'volt' && t > 55.5) m.happy = 1; return m; }
    if (t < 10.9 || t > 21.2) return m;
    const T = t + FR, add = (a, b) => T >= a && T < b;
    m.hop.push(21.55 + order.indexOf(k) * .1);
    if (k === 'shade') { if (add(27.1, 31.4)) { m.wide = 1.3; m.shake = 5; } }
    if (k === 'zorp') { if (add(27.1, 28.5)) m.wide = 1.3; if (add(28.5, 31.8)) { m.hop.push(28.7, 29.1, 29.5, 29.9, 30.3, 30.7, 31.1, 31.5); m.happy = 1; } }
    if (k === 'astro') { if (add(21.9, 27)) { m.shake = T > 25.1 ? 5 : 2.5; m.wide = 1.2; } if (add(27, 31.3)) { m.shake = 9 * Math.exp(-(T - 27) * .25); m.wide = 1.45; m.tears = 1; } if (add(31.3, 40)) { m.ko = 1; m.tilt = 82; } }
    if (k === 'volt') { if (add(25.1, 27)) { m.smug = 1; m.tilt = 5; } m.hop.push(27.0, 29.5); if (add(29.3, 40)) m.happy = 1; }
    return m;
}
function drawChar(k, t, x, y, size, alive = 1, showTag = true) {
    const c = ch[k], m = mood(k, t), i = order.indexOf(k), e = whoEnv(k, t);
    show(c.e, alive > 0); show(c.tag, alive > 0 && showTag); if (alive <= 0) { show(c.bub, false); return; }
    let hop = 0, sq = 0;
    for (const h0 of m.hop) { const h = t < 30 && t > 10 ? h0 - FR : h0, d = t - h; if (d > 0 && d < .4) hop = Math.max(hop, Math.sin(d / .4 * Math.PI)); if (d >= .4 && d < .6) sq = Math.max(sq, 1 - (d - .4) / .2); if (d > -.1 && d <= 0) sq = Math.max(sq, 1 + d / .1); }
    const idle = Math.sin(t * 2 * Math.PI * .85 + i * 1.7);
    const ko = m.ko ? outE(lin(t + FR, 31.3, 31.8)) : 0;
    const sy = 1 + idle * .018 + e * .075 - sq * .13 + hop * .05, sx = 1 - idle * .014 - e * .035 + sq * .11 - hop * .04;
    const shk = m.shake ? Math.sin(t * 70 + i) * m.shake * size / 260 : 0, pop = back(clamp(alive));
    c.e.style.cssText = `display:block;position:absolute;width:${size}px;height:${size}px;left:${x - size / 2 + shk}px;top:${y - size / 2 - hop * size * .3 + (1 - clamp(alive)) * size * .8}px;transform-origin:50% ${m.ko ? 62 : 92}%;transform:scale(${sx * pop},${sy * pop}) rotate(${m.tilt * (m.ko ? ko : 1) + idle * 1.6 + (e ? Math.sin(t * 13) * 2.4 * e : 0)}deg);filter:drop-shadow(0 ${size * .03}px ${size * .06}px rgba(0,0,0,.55)) ${m.ko ? `grayscale(${ko * .45})` : ''};z-index:5`;
    c.shadow.style.opacity = .5 * (1 - hop * .6);
    const blink = (t + i * .83) % 3.1 < .11 ? .1 : 1;
    for (const g of c.eyes) { const ex = g.dataset.x, ey = g.dataset.y; g.style.display = m.ko ? 'none' : ''; g.setAttribute('transform', `translate(${ex} ${ey}) scale(${m.wide} ${blink * m.wide * (m.smug ? .5 : 1) * (m.happy && e < .1 ? .7 : 1)}) translate(${-ex} ${-ey})`); }
    c.ko.style.display = m.ko ? '' : 'none'; c.tears.style.display = m.tears ? '' : 'none';
    if (m.tears) c.tears.setAttribute('transform', `translate(0 ${(t * 26) % 12})`);
    const mouth = Math.max(e, m.wide > 1.25 ? .45 : 0), talking = mouth > .07;
    c.shut.style.display = talking ? 'none' : ''; c.open.style.display = talking ? '' : 'none';
    if (talking) { const my = c.open.dataset.y; c.open.setAttribute('transform', `translate(64 ${my}) scale(${.75 + mouth * .4} ${.12 + mouth * .95}) translate(-64 ${-my})`); }
    c.tag.style.cssText = `display:${showTag ? 'block' : 'none'};position:absolute;left:${x - 150}px;width:300px;top:${y + size * .43}px;font-size:25px;opacity:${clamp(alive)};z-index:5`;
    c.tag.firstChild.style.cssText = `background:${C[k]};padding:3px 18px 4px;opacity:${m.ko ? .5 : 1}`;
}
function bubble(k, t, x, yTop, maxW, size) {
    const c = ch[k]; let cur = null;
    for (const s of VO) if (s[2] === k && s[3] && t >= s[1] - .05 && t < s[1] + takes[s[0]].dur + .35) cur = s;
    show(c.bub, !!cur); if (!cur) return;
    const d = t - (cur[1] - .05), out = lin(t, cur[1] + takes[cur[0]].dur + .2, cur[1] + takes[cur[0]].dur + .35);
    const s = back(lin(d, 0, .28)) * (1 - out * .3);
    c.bub.innerHTML = cur[3] + '<i></i>';
    const loud = /^NO/.test(cur[3]);
    const jitter = loud ? Math.sin(t * 60) * 3 : 0;
    c.bub.style.cssText = `display:block;position:absolute;border-color:${k === 'nova' ? C.volt : C[k]};padding:${size * .42}px ${size * .7}px;max-width:${maxW}px;width:max-content;font-size:${size * (loud ? 1.22 : 1)}px;left:0;top:0;z-index:8;opacity:${1 - out}`;
    const bw = c.bub.offsetWidth, bh = c.bub.offsetHeight, bx = clamp(x - bw / 2, 24, W - bw - 24);
    c.bub.style.left = bx + jitter + 'px'; c.bub.style.top = (yTop - bh) + 'px'; c.bub.style.transform = `scale(${s})`;
    c.bub.querySelector('i').style.left = clamp(x - bx, 40, bw - 40) + 'px';
}
const hideChar = k => { show(ch[k].e, false); show(ch[k].tag, false); show(ch[k].bub, false); };

// ---------- chain counter (the game's own words) ----------
const TIERS = [[2, 'chain'], [3, 'combo!'], [5, 'chain reaction!'], [8, 'meltdown!'], [12, 'supercritical!']];
const chip = el('chip');
let CHAINS = [];
function chain(t, x, y, k = 1, color = C.volt) {
    const shot = SHOTS.find(s => t >= s[3] && t < s[4]);
    let last = null; for (const c of CHAINS) if (c[0] <= t && c[1] >= 2 && shot && c[0] >= shot[3]) last = c;
    const on = last && t - last[0] < 1.1; show(chip, !!on); if (!on) return;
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
function burst(t, t0, x, y, n, power, seed, cols = Object.values(C).slice(0, 4), life = 2.2) {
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
function confetti(t, t0, n, seed) {
    const d = t - t0; if (d < 0 || d > 5) return; fx.save();
    for (let i = 0; i < n; i++) { const x = hash(seed + i) * W, sp = 260 + hash(seed + i * 2.3) * 420, y = -40 - hash(seed + i * 5.1) * 300 + d * sp, c = Object.values(C)[i % 4]; if (y > H) continue; fx.globalAlpha = 1 - lin(d, 3.4, 5); fx.translate(x + Math.sin(d * 3 + i) * 30, y); fx.rotate(d * 4 + i); fx.fillStyle = c; fx.fillRect(-4, -14 * Math.abs(Math.cos(d * 6 + i)), 8, 28 * Math.abs(Math.cos(d * 6 + i)) + 2); fx.setTransform(Q, 0, 0, Q, 0, 0); }
    fx.restore();
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function crown(t, x, y, s, t0) { const k = back(lin(t, t0, t0 + .4)); fx.save(); fx.translate(x, y); fx.rotate(-.12 + Math.sin(t * 3) * .05); fx.scale(k * s / 60, k * s / 60); fx.shadowBlur = 30 * Q; fx.shadowColor = '#ffd23a'; fx.fillStyle = '#ffd23a'; fx.beginPath(); fx.moveTo(-34, 20); fx.lineTo(-40, -18); fx.lineTo(-18, 0); fx.lineTo(0, -30); fx.lineTo(18, 0); fx.lineTo(40, -18); fx.lineTo(34, 20); fx.closePath(); fx.fill(); fx.fillStyle = '#ff3355'; for (const [a, b] of [[-40, -20], [0, -32], [40, -20]]) { fx.beginPath(); fx.arc(a, b, 5, 0, 7); fx.fill(); } fx.restore(); }

// ---------- logo, backdrop ----------
const logo = el('logo', [...'FISSILE'].map(c => `<span>${c}</span>`).join('')), logoSub = el('txt', 'Chain Reactor'), tagline = el('txt'), studio = el('txt', 'Design Dynasty Studios');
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
    const e = t - tSub; if (e >= 0) { const q = outQ(lin(e, 0, .7)); logoSub.style.cssText = `display:block;position:absolute;left:0;width:100%;top:${y + size * .58}px;font-size:${size * .2}px;letter-spacing:${.75 - .25 * q}em;text-indent:.5em;color:#3ad9ff;opacity:${q};z-index:5;font-weight:600`; }
}
function backdrop(t, warm = 0) {
    const g = v.createRadialGradient(CX, H * .46, 0, CX, H * .46, Math.max(W, H) * .7); g.addColorStop(0, warm ? '#16123a' : '#0d2733'); g.addColorStop(.45, warm ? '#0a0d1c' : '#081118'); g.addColorStop(1, '#030507'); v.fillStyle = g; v.fillRect(0, 0, W, H);
    v.save(); v.strokeStyle = 'rgba(58,217,255,.055)'; v.lineWidth = 2; const s = 120, off = (t * 16) % s;
    for (let x = -s + off; x < W + s; x += s) { v.beginPath(); v.moveTo(x, 0); v.lineTo(x, H); v.stroke(); } for (let y = -s + off; y < H + s; y += s) { v.beginPath(); v.moveTo(0, y); v.lineTo(W, y); v.stroke(); } v.restore();
    for (let i = 0; i < 26; i++) { const x = hash(i) * W, y = (hash(i + 50) * H + H * 2 - t * (14 + hash(i + 9) * 30)) % H, r = 2 + hash(i + 3) * 4; v.globalAlpha = .18 + .2 * Math.sin(t * 2 + i); v.fillStyle = Object.values(C)[i % 4]; v.beginPath(); v.arc(x, y, r, 0, 7); v.fill(); } v.globalAlpha = 1;
}

// ---------- phones (main trailer's UI captures) ----------
const phones = {};
for (const [name] of UI) { const p = el('phone'); const c = document.createElement('canvas'); c.width = 975; c.height = 2110; p.appendChild(c); phones[name] = { p, g: c.getContext('2d') }; }
async function phone(name, t, sec, x, y, h, o) {
    const ph = phones[name]; show(ph.p, o.k > 0); if (o.k <= 0) return;
    ph.g.filter = 'brightness(1.22) contrast(1.04)'; ph.g.drawImage(await frameOf('M', 'UI', name, sec), 0, 0, 975, 2110);
    const w = h * 390 / 844;
    ph.p.style.cssText = `display:block;position:absolute;width:${w}px;height:${h}px;left:${x - w / 2}px;top:${y - h / 2}px;border-radius:${h * .052}px;transform:perspective(2200px) translateY(${(1 - o.k) * 420 + (o.exit || 0) * -300}px) rotateY(${o.ry * (1.6 - .6 * o.k)}deg) rotateX(${(1 - o.k) * 24}deg) scale(${.86 + .14 * o.k});opacity:${Math.min(1, o.k * 2) * (1 - (o.exit || 0))};z-index:4`;
}

// ---------- the film ----------
window.__render = async t => {
    v.setTransform(Q, 0, 0, Q, 0, 0); v.globalAlpha = 1; v.fillStyle = '#05070a'; v.fillRect(0, 0, W, H); fx.setTransform(Q, 0, 0, Q, 0, 0); fx.clearRect(0, 0, W, H);
    const pz = punch(t);
    let flash = 0, flashC = '#bff3ff';
    const hit = (at, amp, c) => { const d = t - at; if (d >= 0 && d < .6) { const a = amp * Math.exp(-d * 9); if (a > flash) { flash = a; flashC = c || '#bff3ff'; } } };
    const shot = SHOTS.find(s => t >= s[3] && t < s[4]);
    show(chip, false); show(modeBig, false); show(modeSub, false); show(modeIdx, false);
    const inFriends = t >= 10.9 && t < 21;

    // ----- full-bleed footage (gameplay and the two films)
    if (shot && shot[1] !== 'friends' && shot[1] !== 'nova') {
        const [root, clip, from, t0] = shot, film = root === 'C';
        const img = await frameOf(root, ORI, clip, t - t0 + from);
        const s = film ? 1 + (pz - 1) * .5 : pz;
        footage(img, CX - W * s / 2, H / 2 - H * s / 2, W * s, H * s, { bloom: film ? .08 : .17 });
        if (!film || t < 4.25) { const g = v.createLinearGradient(0, H * (L ? .6 : .56), 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.55, `rgba(0,0,0,${film ? .45 : .6})`); g.addColorStop(1, `rgba(0,0,0,${film ? .6 : .78})`); v.fillStyle = g; v.fillRect(0, H * .5, W, H * .5); }
        // a dark band behind 'With a bang' so the gradient caption reads over the white blast flash
        const bk = Math.min(lin(t, 45.86, 46.0), 1 - lin(t, 46.75, 46.95));
        if (bk > 0) { const y = Yl * H, h = (L ? 160 : 124) * 1.9; v.save(); v.globalAlpha = bk; const g = v.createLinearGradient(0, y - h, 0, y + h); g.addColorStop(0, 'rgba(4,6,12,0)'); g.addColorStop(.5, 'rgba(4,6,12,.82)'); g.addColorStop(1, 'rgba(4,6,12,0)'); v.fillStyle = g; v.fillRect(0, y - h, W, h * 2); v.restore(); }
        if (!film && !clip.startsWith('m_')) chain(t, CX, L ? 56 : 300, L ? 1 : 1.15);
    }
    for (const [at, power] of events('powerUse')) hit(at + .42, .45, PW.specs[power].color);
    for (const [at] of events('explode')) if (at > 21) hit(at, .12);

    // ----- the drop: the cut into gameplay lands on the game's own white flash
    hit(4.25, .8, '#ffffff'); ring(t, 4.25, CX, H / 2, L ? 1300 : 1200, C.volt, 26, 1);
    hit(5.75, .25, C.shade); hit(7.25, .25); hit(8.75, .3); hit(WORDS.board, .2);

    // ----- game night: four players, one board (the main trailer's scene)
    if (inFriends) {
        backdrop(t);
        const size = L ? 268 : 246, cy = L ? 910 : 1440, xs = L ? [390, 770, 1150, 1530] : [150, 410, 670, 930];
        const bw = L ? 1330 : 718, bh = L ? 748 : 1277, by = L ? 22 : 86;
        const inK = outQ(lin(t, 10.95, 11.45)), out = inQ(lin(t, 20.8, 21));
        const img = await frameOf('M', ORI, 'friends', clamp(t - 11 + 4.55, 0, 19.5));
        const sh = t >= TAPS.volt ? 10 * Math.exp(-(t - TAPS.volt) * 2.4) : 0, ox = Math.sin(t * 61) * sh, oy = Math.cos(t * 53) * sh;
        const turn = t < TAPS.astro + .6 ? 'astro' : 'volt';
        v.save(); const s = (.9 + .1 * inK) * pz; v.translate(CX + ox, by + bh / 2 + oy + (1 - inK) * -160); v.scale(s, s); v.globalAlpha = inK * (1 - out);
        v.shadowBlur = 70 * Q; v.shadowColor = C[turn]; v.fillStyle = '#05080c'; rr(v, -bw / 2, -bh / 2, bw, bh, 30); v.fill(); v.shadowBlur = 0;
        v.save(); rr(v, -bw / 2, -bh / 2, bw, bh, 30); v.clip(); footage(img, -bw / 2, -bh / 2, bw, bh, { bloom: .14 }); v.restore();
        v.strokeStyle = C[turn]; v.lineWidth = 5; rr(v, -bw / 2, -bh / 2, bw, bh, 30); v.stroke(); v.restore(); v.globalAlpha = 1;
        const ti = order.indexOf(turn); if (t > 11.3 && t < TAPS.volt + .2) { const g = v.createRadialGradient(xs[ti], cy + size * .42, 0, xs[ti], cy + size * .42, size * .8); g.addColorStop(0, C[turn] + 'aa'); g.addColorStop(1, C[turn] + '00'); v.fillStyle = g; v.save(); v.translate(0, (cy + size * .42) * .72); v.scale(1, .28); v.fillRect(xs[ti] - size, (cy + size * .42) - size, size * 2, size * 2); v.restore(); }
        order.forEach((k, i) => drawChar(k, t, xs[i], cy, size, lin(t, 10.9 + i * .08, 11.3 + i * .08) * (1 - out)));
        order.forEach((k, i) => bubble(k, t, xs[i], cy - size * .5 - 6, L ? 480 : 400, L ? 36 : 38));
        hit(11, .3); hit(TAPS.volt, .7); ring(t, TAPS.volt, CX, by + bh / 2, 1000, C.volt, 24, .9); burst(t, TAPS.volt + .02, CX, by + bh / 2, 40, 1000, 31, [C.volt, '#bff3ff']);
        if (t >= 18.85) { confetti(t, 18.85, 70, 9); crown(t, xs[0], cy - size * .62 - Math.abs(Math.sin(t * 3)) * 8, L ? 74 : 70, 18.95); }
        ring(t, TAPS.astro, xs[3], cy, 190, C.astro, 9, .5); ring(t, TAPS.volt, xs[0], cy, 190, C.volt, 9, .5);
    } else if (t < 52.9) for (const k of CHARS) hideChar(k);

    // ----- chaos: a chain of five earns a card, then four of the seven powers
    const earned = events('powerEarned', 'earn')[0];
    if (earned) {
        const t0 = WORDS.power, cy = L ? 470 : 820;
        drawCard(t, t0, 23.5, earned[1], CX, cy, L ? 260 : 300);
        if (t >= t0 && t < 23.5) { v.fillStyle = `rgba(0,0,0,${.45 * outQ(clamp((t - t0) / .2))})`; v.fillRect(0, 0, W, H); }
        hit(t0, .7, PW.specs[earned[1]].color); ring(t, t0, CX, cy, 900, PW.specs[earned[1]].color, 18, .8); burst(t, t0, CX, cy, 34, L ? 900 : 800, 21, Object.values(PW.specs).map(s => s.color), 1.6);
    } else drawCard(t, 0, 0);
    montage(t);
    for (const [, t0] of MONTAGE) hit(t0, .25, '#ffffff');
    hit(21, .3);

    // ----- seven modes
    if (t >= 29.5 && t < 32.125) {
        const i = Math.min(6, Math.floor((t - 29.5) / .375)), d = (t - 29.5) % .375, q = outE(lin(d, 0, .14)), col = Object.values(C)[i % 4];
        const set = (e, txt, top, size, color, o, sc, ls) => { e.textContent = txt; e.style.cssText = `display:block;position:absolute;left:0;width:100%;top:${top}px;font-size:${size}px;color:${color};opacity:${o};transform:scale(${sc});letter-spacing:${ls}em;z-index:6`; };
        v.fillStyle = 'rgba(0,0,0,.5)'; v.fillRect(0, 0, W, H);
        set(modeBig, MODES[i][0], H * .40, L ? 210 : (MODES[i][0].length > 9 ? 124 : 150), '#fff', 1, 1.5 - .5 * q + d * .04, .02); modeBig.style.textShadow = `0 0 60px ${col}, 0 8px 40px rgba(0,0,0,.95)`;
        set(modeSub, MODES[i][1], H * (L ? .64 : .51), 50, '#fff', q, 1, .1);
        set(modeIdx, `${i + 1} / 7`, H * (L ? .30 : .35), 44, col, 1, 1, .3);
        for (let k = 0; k < 7; k++) hit(29.5 + k * .375, .3, Object.values(C)[k % 4]);
    }

    // ----- ten players, one phone
    if ((t >= 32.125 && t < 34.75) || (t >= 39.25 && t < 41.5)) backdrop(t);
    if (t >= 32.125 && t < 34.75) { await phone('ten', t, t - 32.125 + .1, L ? 1390 : CX, L ? 540 : 1080, L ? 980 : 1390, { k: outQ(lin(t, 32.125, 32.6)), ry: L ? -14 : 0, exit: inQ(lin(t, 34.55, 34.75)) }); hit(32.125, .3); hit(WORDS.ten, .12); hit(WORDS.phone, .12); burst(t, WORDS.ten, L ? 560 : CX, L ? 430 : 200, 22, 620, 15); }
    else await phone('ten', t, 0, 0, 0, 1, { k: 0, ry: 0 });

    // ----- Nova
    const nv = ch.nova;
    if (t >= 34.75 && t < 39.25) {
        const img = await frameOf('M', ORI, 'nova', t - 34.75); footage(img, CX - W * .53 * pz, H / 2 - H * .53 * pz, W * 1.06 * pz, H * 1.06 * pz, { bloom: .2, dim: .5, blur: 7 });
        const g = v.createLinearGradient(0, 0, L ? W : 0, L ? 0 : H); g.addColorStop(0, 'rgba(3,10,16,.88)'); g.addColorStop(1, 'rgba(3,10,16,.5)'); v.fillStyle = g; v.fillRect(0, 0, W, H);
        const e = envAt('novaline', t), nx = L ? 520 : CX, ny = L ? 560 : 1010, s = L ? 720 : 700, k = back(lin(t, 34.75, 35.2)), sp = t > 37.0, ex = inQ(lin(t, 39.05, 39.25));
        nv.e.style.cssText = `display:block;position:absolute;width:${s}px;height:${s}px;left:${nx - s / 2}px;top:${ny - s / 2}px;transform:scale(${k * (1 + e * .03) * (1 - ex * .3)}) rotate(${Math.sin(t * 2) * 1.5 + e * Math.sin(t * 17) * 2}deg);opacity:${1 - ex};filter:drop-shadow(0 0 70px rgba(58,217,255,.45));z-index:3;border-radius:50%`;
        nv.e.querySelector('svg').style.cssText = 'width:100%;height:100%';
        nv.q('.nv-open').style.cssText = `display:${e > .05 ? 'inline' : 'none'};transform-box:fill-box;transform-origin:50% 0;transform:scaleX(${.82 + e * .22}) scaleY(${.16 + e * .95})`;
        nv.q('.nv-smile').style.display = e > .05 || sp ? 'none' : 'inline'; nv.q('.nv-o').style.display = sp && e <= .05 ? 'inline' : 'none';
        nv.q('.nv-eyes').style.cssText = `transform-box:fill-box;transform-origin:center;transform:scale(${sp ? 1.16 : 1},${(t % 2.3) < .1 ? .1 : sp ? 1.16 : 1})`;
        nv.q('.nv-bob').style.cssText = `transform-box:view-box;transform-origin:50% 90%;transform:translateY(${Math.sin(t * 4) * 1.2 - e * 2}px)`;
        bubble('nova', t, L ? 1180 : CX, L ? 830 : 1560, L ? 760 : 860, 54); const tail = nv.bub.querySelector('i'); if (tail) tail.style.display = 'none';
        hit(34.75, .4); ring(t, 34.75, nx, ny, 700, C.volt, 14, .9); hit(WORDS.nova, .2, C.volt);
    } else { show(nv.e, false); show(nv.bub, false); }

    // ----- online, ranked
    if (t >= 39.25 && t < 41.5) { await phone('ranked', t, t - 39.25 + .1, L ? 1390 : CX, L ? 540 : 1080, L ? 980 : 1390, { k: outQ(lin(t, 39.25, 39.7)), ry: L ? -14 : 0, exit: inQ(lin(t, 41.3, 41.5)) }); hit(39.25, .3); hit(WORDS.ranks, .25, C.astro); }
    else await phone('ranked', t, 0, 0, 0, 1, { k: 0, ry: 0 });

    // ----- the win: the victory film (its own flashes do the work)
    hit(44.9, .35, '#ffffff');

    // ----- end card
    if (t >= 53) {
        backdrop(t); const y = H * .30;
        drawLogo(t, 53, 53.4, y, L ? 190 : 140);
        burst(t, 53, CX, y, 44, L ? 1100 : 900, 177); mark(CX, y - (L ? 185 : 215), L ? 2.2 : 2.8, t, 53); ring(t, 53, CX, y, 1100, C.volt, 20, 1); hit(53, .75, '#ffffff');
        const size = L ? 232 : 236, cy = L ? 838 : 1200, xs = L ? [525, 815, 1105, 1395] : [150, 410, 670, 930];
        order.forEach((k, i) => drawChar(k, t, xs[i], cy, size, lin(t, 53.4 + i * .1, 53.8 + i * .1), false));
        order.forEach((k, i) => bubble(k, t, xs[i], cy - size * .48, 420, L ? 40 : 42));
        const q = outE(lin(t, WORDS.chain, WORDS.chain + .3)), on = t >= 53.8; show(tagline, on);
        if (on) { tagline.innerHTML = `Start the <span style="opacity:${t >= WORDS.chain ? 1 : 0};display:inline-block;transform:scale(${1.8 - .8 * q})">chain reaction</span>`; tagline.style.cssText = `display:block;position:absolute;left:0;width:100%;top:${L ? 520 : 860}px;font-size:${L ? 88 : 70}px;color:#fff;letter-spacing:.05em;z-index:5;opacity:${lin(t, 53.8, 53.95)};text-shadow:0 0 50px rgba(58,217,255,.8),0 6px 30px rgba(0,0,0,.9)`; }
        hit(WORDS.chain, .45); ring(t, WORDS.chain, CX, L ? 570 : 900, 900, C.volt, 14, .9);
        show(studio, t > 53.6); studio.style.cssText = `display:${t > 53.6 ? 'block' : 'none'};position:absolute;left:0;width:100%;top:${L ? 1000 : 1420}px;font-size:${L ? 24 : 28}px;letter-spacing:.42em;text-indent:.42em;color:#7f97a6;opacity:${lin(t, 53.6, 54.4)};z-index:5`;
        hit(55.6, .2);
    } else { show(logo, false); show(logoSub, false); show(tagline, false); show(studio, false); }
    texts(t);
    $('flash').style.cssText += `;background:${flashC};opacity:${Math.min(.85, flash)};mix-blend-mode:screen;position:absolute;width:100%;height:100%`;
    grain(t);
};
const gc = $('grain'); gc.width = L ? 960 : 540; gc.height = Math.round(gc.width * H / W); const gg = gc.getContext('2d');
function grain(t) { const n = Math.floor(t * 30), im = gg.createImageData(gc.width, gc.height); let s = n * 7919 + 13; for (let i = 0; i < im.data.length; i += 4) { s = (s * 1664525 + 1013904223) | 0; const q = (s >>> 24); im.data[i] = im.data[i + 1] = im.data[i + 2] = q; im.data[i + 3] = 255; } gg.putImageData(im, 0, 0); }

window.__ready = (async () => {
    takes = await (await fetch('/build/voice/takes.json')).json();
    PW = await (await fetch('powers.json')).json();
    for (const s of SHOTS) { const k = s[0] + ORI + s[1]; if (!meta[k]) meta[k] = await (await fetch(`/${s[0]}/${ORI}/${s[1]}/sfx.json`)).json(); }
    for (const u of UI) meta['MUI' + u[0]] = await (await fetch(`/M/UI/${u[0]}/sfx.json`)).json();
    // the winner shot is lined up on the film's 'shock' cue, which lands at a slightly different time per capture
    const vic = meta['C' + ORI + 'victory'], shock = vic.snd.find(x => Math.abs(x[1] - 4.6) < .1 && !x[2])[0] / 1000;
    SHOTS = SHOTS.map(s => s[2] === null ? [s[0], s[1], shock - WINNER_LEAD, s[3], s[4]] : s);
    CHAINS = events('chain').map(([at, depth]) => [at, depth]);
    CUTS = [...new Set([...SHOTS.map(s => s[3]), ...MONTAGE.map(m => m[1]), 32.125, 39.25, 53, TAPS.volt])].filter(x => x > 0);
    await makeChars(); await document.fonts.ready;
})();
