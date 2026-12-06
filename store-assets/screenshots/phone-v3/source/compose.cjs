// Composes the Play Store phone screenshots: headline + real game capture in a phone + in-game vector crew.
//   node compose.cjs [n ...]   -> out/NN-name.png (1440x2560)
const path = require('path'), fs = require('fs');
const T = 'J:/BHAVESH GAIKWAD/DEVLOPER/1 Year - 12 Tools/Buckyislive Vibe coding series/Chain Reaction Remaster/trailer';
const { puppeteer, CHROME } = require(T + '/lib/deps');
const D = __dirname.replace(/\\/g, '/');
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const POW = JSON.parse(fs.readFileSync(path.join(__dirname, 'art/powers.json')));
const shot = n => `file:///${D}/raw/${n}.png`;
const art = n => `file:///${D}/art/${n}`;

// m: [file, x, y, width, rotateDeg, flip?]
const mascot = ([f, x, y, w, r = 0, flip = false]) =>
  `<img class="mascot" src="${art(f)}" style="left:${x}px;top:${y}px;width:${w}px;transform:rotate(${r}deg)${flip ? ' scaleX(-1)' : ''}">`;
const P3 = { 'hook-16': 'p1', 'hook-20': 'p2', 'chaos2-fire-05': 'p3', 'intro-05': 'p4', 'victory-34': 'p5', ranks: 'p6', home: 'p7', daily: 'p8' };
// The 3D phone renders (phone3d.cjs), placed by their centre x and top y; h is the drawn height.
const phone = (img, { x = 540, y = 560, w = 600 } = {}) => {
  const h = Math.round(w * 2.3);
  return `<img class="phone3d" src="file:///${D}/phones/${P3[img]}.png" style="left:${x}px;top:${y - 10}px;height:${h}px">`;
};

const POWERS = [
  ['blackhole', 'Black Hole', '#8d7bff'], ['freeze', 'Freeze', '#9ff0ff'], ['steal', 'Steal', '#c46bff'], ['bomb', 'Bomb', '#ff6a2b'],
  ['surge', 'Surge', '#ffd23a'], ['shield', 'Shield', '#5df08a'], ['timewarp', 'Time Warp', '#3ad9ff'],
];
const RANKS = ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'master'];

const PANELS = [
  { n: 1, name: 'chain-reaction', accent: '#3ad9ff', hero: true,
    h1: 'Start the <em>chain reaction.</em>', sub: 'Overload a cell. Watch it cascade.<br>Take the whole board.',
    body: phone('hook-16', { y: 640, w: 580, rot: -3 }) +
      [['volt-bare.svg', -20, 1380, 330, -8], ['shade-bare.svg', 780, 1460, 310, 8], ['zorp-bare.svg', 40, 980, 210, -12], ['neko-bare.svg', 850, 880, 200, 10]].map(mascot).join('') },
  { n: 2, name: 'takeover', accent: '#3ad9ff', accent2: '#ff3355',
    h1: 'One tap. <em>Total takeover.</em>', sub: 'Fill a cell past critical mass and it bursts, capturing every cell it hits.',
    body: phone('hook-20', { x: 600, rot: 3 }) + mascot(['nova.svg', 10, 1450, 330, -6]) +
      `<div class="bubble" style="left:60px;top:1250px">Fill it up…<br><b>then boom!</b></div>` },
  { n: 3, name: 'chaos-powers', accent: '#8d7bff',
    h1: '<em>Chaos</em> powers.', sub: 'Chain 5 to earn a power. Wipe, freeze, steal, shield and more.',
    body: phone('chaos2-fire-05', { x: 690, y: 560, w: 580, rot: 2 }) +
      `<div class="chips">${POWERS.map(([k, name, c]) => `<div class="chip" style="--c:${c}"><span class="ic">${POW[k]}</span>${name}</div>`).join('')}</div>` +
      mascot(['beat-bare.svg', 800, 1560, 290, 10]) },
  { n: 4, name: 'drop-in', accent: '#9ff0ff',
    h1: 'Every match <em>drops in.</em>', sub: 'A bomber drops the bomb, and you dive straight into the reactor.',
    body: phone('intro-05', { rot: -2 }) + [['astro-bare.svg', -10, 1450, 320, -10], ['kit-bare.svg', 800, 1500, 290, 9]].map(mascot).join('') },
  { n: 5, name: 'win-big', accent: '#ffb020', accent2: '#ff6a2b',
    h1: 'Win with <em>a bang.</em>', sub: 'Your winning chain sets off a full nuclear finale over the city.',
    body: phone('victory-34', { rot: 2 }) + [['hoot-bare.svg', -10, 1480, 300, -9], ['bit-bare.svg', 800, 1420, 290, 8]].map(mascot).join('') },
  { n: 6, name: 'ranks', accent: '#6fe3c8',
    h1: 'Climb <em>the ranks.</em>', sub: 'Ranked online matches take you from Bronze all the way to Master.',
    body: phone('ranks', { x: 420, w: 580, rot: -2 }) +
      `<div class="ranks">${RANKS.map((k, i) => `<img src="${art('rank-' + k + '.svg')}" style="--i:${i}">`).join('')}</div>` +
      mascot(['cap-bare.svg', -20, 1560, 280, -8]) },
  { n: 7, name: 'play-your-way', accent: '#5df08a',
    h1: 'Play <em>your way.</em>', sub: 'Online with friends, pass and play for up to 10, or take on the computer.',
    body: phone('home', { rot: 0 }) +
      [['volt-bare.svg', -40, 760, 250, -10], ['neko-bare.svg', 20, 1040, 230, 6], ['zorp-bare.svg', -30, 1320, 240, -6], ['doc-bare.svg', 30, 1600, 240, 8],
       ['shade-bare.svg', 830, 740, 250, 10], ['pan-bare.svg', 800, 1020, 240, -6], ['astro-bare.svg', 840, 1300, 230, 8], ['beat-bare.svg', 800, 1590, 250, -8]].map(mascot).join('') },
  { n: 8, name: 'daily-blast', accent: '#ffd23a',
    h1: 'A new puzzle <em>every day.</em>', sub: 'Daily Blast: one board for everyone. Can you find the deepest chain?',
    body: phone('daily', { rot: -2 }) + [['doc-bare.svg', 790, 1480, 300, 9], ['kit-bare.svg', -20, 1520, 280, -9]].map(mascot).join('') },
];

const CSS = (p) => `
*{box-sizing:border-box}
html,body{margin:0;width:1080px;height:1920px;overflow:hidden;background:#07090c;color:#e8edf4;font-family:'Segoe UI',system-ui,sans-serif}
.bg{position:absolute;inset:0;
  background:
    radial-gradient(900px 700px at 50% 62%, ${p.accent}2e, transparent 70%),
    radial-gradient(700px 600px at ${p.accent2 ? '85% 95%' : '50% 110%'}, ${(p.accent2 || p.accent)}26, transparent 70%),
    radial-gradient(1200px 500px at 50% -10%, ${p.accent}1c, transparent 70%),
    #07090c}
.grid{position:absolute;inset:0;opacity:.55;
  background-image:linear-gradient(${p.accent}12 2px,transparent 2px),linear-gradient(90deg,${p.accent}12 2px,transparent 2px);
  background-size:96px 96px;background-position:-6px 40px;
  -webkit-mask-image:radial-gradient(900px 1200px at 50% 55%,#000 30%,transparent 75%)}
.orb{position:absolute;border-radius:50%;filter:blur(2px);opacity:.55}
.brand{position:absolute;top:58px;left:0;right:0;display:flex;align-items:center;justify-content:center;gap:16px;
  font-weight:300;font-size:30px;letter-spacing:.46em;padding-left:.46em;color:#dfe7f1}
.brand img{width:54px;height:54px;border-radius:13px}
h1{position:absolute;top:142px;left:50px;right:50px;margin:0;text-align:center;
  font-family:'Segoe UI Black','Segoe UI',sans-serif;font-weight:900;font-size:116px;line-height:1.0;letter-spacing:-3px;text-wrap:balance}
h1 em{font-style:normal;color:${p.accent};text-shadow:0 0 38px ${p.accent}88;display:block}
.sub{position:absolute;top:392px;left:110px;right:110px;margin:0;text-align:center;font-size:38px;line-height:1.3;font-weight:500;color:#a3afbf;text-wrap:balance}
.phone{position:absolute;padding:15px;border-radius:84px;
  background:linear-gradient(145deg,#4a525d 0%,#1a1f26 18%,#0b0e12 50%,#1d232b 82%,#3c444f 100%);
  box-shadow:0 0 0 2px #05070a, 0 0 90px ${p.accent}50, 0 60px 120px #000c, inset 0 0 0 1.5px #ffffff22}
.screen{position:relative;border-radius:70px;overflow:hidden;background:#07090c}
.status{height:62px;display:flex;align-items:center;justify-content:space-between;padding:8px 52px 0 58px;font-size:25px;font-weight:600;color:#e8edf4;background:#07090c;position:relative}
.si{display:flex;gap:8px;align-items:center}.si svg{height:20px;width:auto}
.screen img{display:block;width:100%;aspect-ratio:412/915}
.screen::after{content:'';position:absolute;inset:0;border-radius:70px;background:linear-gradient(115deg,#ffffff14 0%,transparent 28%,transparent 70%,#ffffff08 100%);pointer-events:none}
.cam{position:absolute;top:18px;left:50%;width:30px;height:30px;margin-left:-15px;border-radius:50%;background:#000;box-shadow:inset 0 0 0 3px #1b2027,0 0 0 2px #000}
.btn{position:absolute;right:-6px;width:7px;border-radius:4px;background:linear-gradient(90deg,#2a3038,#58616d)}
.b1{top:300px;height:110px}.b2{top:450px;height:180px}
.phone3d{position:absolute;transform:translateX(-50%);filter:drop-shadow(0 50px 60px #000d) drop-shadow(0 0 70px ${p.accent}55)}
.mascot{position:absolute;filter:drop-shadow(0 26px 30px #000b) drop-shadow(0 0 30px ${p.accent}40);transform-origin:50% 60%}
.bubble{position:absolute;padding:24px 34px;border-radius:34px;background:#f4f7fb;color:#0b0e13;font-size:40px;line-height:1.15;font-weight:600;box-shadow:0 20px 50px #000a}
.bubble b{font-family:'Segoe UI Black';font-weight:900;color:#e0203f}
.bubble::after{content:'';position:absolute;left:90px;bottom:-26px;border:16px solid transparent;border-top:20px solid #f4f7fb;border-left:14px solid #f4f7fb}
.chips{position:absolute;left:52px;top:600px;display:flex;flex-direction:column;gap:22px}
.chip{display:flex;align-items:center;gap:20px;padding:18px 30px 18px 18px;border-radius:999px;background:linear-gradient(90deg,color-mix(in srgb,var(--c) 22%,#0d1116),#0d1116e6);
  border:2px solid color-mix(in srgb,var(--c) 55%,transparent);font-size:36px;font-weight:700;box-shadow:0 0 30px color-mix(in srgb,var(--c) 30%,transparent),0 14px 30px #0008;width:max-content}
.chip .ic{width:70px;height:70px;border-radius:50%;display:grid;place-items:center;background:color-mix(in srgb,var(--c) 26%,#07090c);color:var(--c);box-shadow:inset 0 0 0 2px color-mix(in srgb,var(--c) 60%,transparent)}
.chip .ic svg{width:40px;height:40px}
.chip:nth-child(even){margin-left:34px}
.ranks{position:absolute;right:40px;top:560px;width:300px;height:1300px}
.ranks img{position:absolute;width:calc(150px + var(--i) * 26px);left:calc(150px - (150px + var(--i) * 26px) / 2 + 20px + sin(calc(var(--i) * 32deg)) * 50px);top:calc(var(--i) * 200px);
  filter:drop-shadow(0 18px 24px #000b) drop-shadow(0 0 22px #ffffff22)}
/* hero */
.hero .brand{display:none}
.hero .mark{position:absolute;top:70px;left:50%;width:150px;margin-left:-75px;border-radius:34px}
.hero .word{position:absolute;top:244px;left:0;right:0;text-align:center;font-weight:200;font-size:92px;letter-spacing:.42em;padding-left:.42em;color:#f2f6fb}
.hero h1{top:372px;font-size:84px;letter-spacing:-2px}
.hero h1 em{display:inline}
.hero .sub{top:478px;font-size:36px;left:60px;right:60px}
`;

function orbs(p, seed) {
  let s = seed; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const cols = [p.accent, p.accent2 || p.accent, '#ffffff'];
  let o = '';
  for (let i = 0; i < 14; i++) {
    const r = 6 + R() * 22, x = R() * 1080, y = 520 + R() * 1400, c = cols[Math.floor(R() * cols.length)];
    o += `<i class="orb" style="left:${x}px;top:${y}px;width:${r}px;height:${r}px;background:radial-gradient(circle at 35% 30%,#fff,${c} 45%,transparent 72%);box-shadow:0 0 ${r * 1.6}px ${c}"></i>`;
  }
  return o;
}

function html(p) {
  const head = p.hero
    ? `<img class="mark" src="${art('icon.png')}"><div class="word">FISSILE</div>`
    : `<div class="brand"><img src="${art('icon.png')}">FISSILE</div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${CSS(p)}</style></head>
<body class="${p.hero ? 'hero' : ''}"><div class="bg"></div><div class="grid"></div>${orbs(p, p.n * 7919)}
${head}<h1>${p.h1}</h1><p class="sub">${p.sub}</p>${p.body}</body></html>`;
}

(async () => {
  const only = process.argv.slice(2).map(Number);
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--allow-file-access-from-files'] });
  const pg = await b.newPage(); await pg.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 4 / 3 });
  for (const p of PANELS) {
    if (only.length && !only.includes(p.n)) continue;
    const f = path.join(__dirname, `panel-${p.n}.html`); fs.writeFileSync(f, html(p));
    await pg.goto('file:///' + f.replace(/\\/g, '/'), { waitUntil: 'load' });
    await pg.evaluate(() => Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))));
    const bad = await pg.evaluate(() => [...document.images].filter(i => !i.naturalWidth).map(i => i.src));
    const out = path.join(OUT, `${String(p.n).padStart(2, '0')}-${p.name}.png`);
    await pg.screenshot({ path: out, type: 'png' });
    console.log(p.n, p.name, (fs.statSync(out).size / 1e6).toFixed(1) + 'MB', bad.length ? 'MISSING ' + bad.join(',') : '');
  }
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
