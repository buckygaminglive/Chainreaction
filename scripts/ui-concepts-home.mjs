// Three design concepts for the home (Play) screen, drawn with the game's own art: the crew and Nova,
// rank emblems, mode art and the 3D orbs from the UI kit. Every feature shown exists in the game
// (play online, pass and play for 2-10, vs computer at four levels, Daily Blast and its streak, Learn
// with Nova, your level); the names, numbers and Nova's line on screen are sample data.
//   node scripts/ui-concepts-home.mjs  -> store-assets/ui-concepts/home/  (HTML + 1236x2745 PNGs + overview)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as L from 'lucide';
import { crewSvg } from '../src/art/crew.ts';
import { rankEmblemSvg } from '../src/art/rankEmblem.ts';
import { modeArtSvg } from '../src/art/modeArt.ts';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const KIT = path.join(ROOT, 'store-assets', 'ui-kit');
const OUT = path.join(ROOT, 'store-assets', 'ui-concepts', 'home');
fs.mkdirSync(OUT, { recursive: true });

const svgUri = (s) => 'data:image/svg+xml;base64,' + Buffer.from(s).toString('base64');
const pngUri = (f) => 'data:image/png;base64,' + fs.readFileSync(path.join(KIT, f)).toString('base64');
const ic = (name, extra = '') => {
  const body = L[name].map(([t, a]) => `<${t} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
  return `<svg class="ic" ${extra} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
};
const crew = (k, s = 96, bare = false, cls = 'av') => `<img class="${cls}" src="${svgUri(crewSvg(k, s, bare))}">`;
const emblem = (k, s = 160) => svgUri(rankEmblemSvg(k, s));
const art = (k, w = 320) => svgUri(modeArtSvg(k, w));
const orb = (theme, n) => pngUri(`07-game-pieces/orbs-only/${theme}-${n}-orb${n > 1 ? 's' : ''}.png`);
const BG = pngUri('09-backgrounds/app-background-1236x2745.png');

const BASE = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:412px;height:915px;overflow:hidden;background:#07090c;color:#e8edf4;font-family:Roboto,'Segoe UI',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
body{position:relative}
.bg{position:absolute;inset:0;background:url(${BG}) center/412px 915px;opacity:.4}
.ic{width:20px;height:20px;flex:none}
.av{display:block;border-radius:50%}
.d{font-family:'Bahnschrift Condensed','Bahnschrift','Roboto Condensed',sans-serif;font-weight:700;text-transform:uppercase;letter-spacing:.03em}
.m{font-family:Consolas,ui-monospace,monospace}
.status{position:relative;height:30px;padding:0 22px;display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:600;color:#cfd6e0;z-index:3}
.status .r{display:flex;gap:6px;align-items:center}.status .r .ic{width:15px;height:15px}
.top{position:relative;z-index:3;display:flex;align-items:center;gap:10px;padding:8px 16px 0}
.me{display:flex;align-items:center;gap:10px;flex:1;min-width:0}
.me .av{width:44px;height:44px;box-shadow:0 0 0 2px #3ad9ff,0 0 14px rgba(58,217,255,.4)}
.me .nm{font-size:15px;font-weight:600}
.me .lv{display:flex;align-items:center;gap:8px;margin-top:4px;font:600 11px Consolas,monospace;color:#3ad9ff;letter-spacing:.12em}
.me .xp{width:72px;height:4px;border-radius:2px;background:#1a2029;overflow:hidden}.me .xp i{display:block;height:100%;width:62%;background:#3ad9ff;box-shadow:0 0 8px #3ad9ff}
.ib{width:42px;height:42px;border-radius:13px;border:1px solid #232b36;background:rgba(13,17,22,.8);display:grid;place-items:center;color:#cfd6e0}
.dock{position:absolute;left:10px;right:10px;bottom:12px;height:64px;border-radius:24px;background:rgba(13,17,22,.94);border:1px solid #1f2731;display:flex;align-items:center;padding:0 6px;z-index:5;box-shadow:0 14px 40px rgba(0,0,0,.6)}
.tab{flex:1;height:52px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;color:#7d8899;font-size:11px;font-weight:500;position:relative}
.tab .ic{width:20px;height:20px}
.tab.on{color:#fff;font-weight:700;border-radius:18px;background:radial-gradient(120% 100% at 50% 0%,rgba(58,217,255,.32),rgba(58,217,255,.08));box-shadow:inset 0 0 0 1px rgba(58,217,255,.45),0 0 18px rgba(58,217,255,.18)}
.tab.on .ic{color:#9ff0ff}
.tab i.dot{position:absolute;top:8px;right:calc(50% - 15px);width:7px;height:7px;border-radius:50%;background:#ffb020}
.live{display:inline-flex;align-items:center;gap:6px;font:500 11px Consolas,monospace;color:#9aa6b6}.live i{width:6px;height:6px;border-radius:50%;background:#5df08a;box-shadow:0 0 8px #5df08a}.live b{color:#e8edf4;font-weight:600}
`;
const status = `<div class="status"><span>9:41</span><span class="r">${ic('Signal')}${ic('Wifi')}${ic('BatteryFull')}</span></div>`;
const top = `<div class="top"><div class="me">${crew('volt', 88)}<div><div class="nm">Volt</div><div class="lv">LEVEL 7<span class="xp"><i></i></span></div></div></div><div class="ib">${ic('Volume2')}</div><div class="ib">${ic('Settings')}</div></div>`;
const dock = `<nav class="dock">${[['House', 'Play'], ['Zap', 'Daily'], ['Globe', 'Online'], ['Trophy', 'Ranks'], ['User', 'Profile']]
  .map(([i, n]) => `<div class="tab${n === 'Play' ? ' on' : ''}">${ic(i)}${n === 'Daily' ? '<i class="dot"></i>' : ''}<span>${n}</span></div>`).join('')}</nav>`;
const page = (title, css, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>${BASE}${css}</style></head><body><div class="bg"></div>${status}${top}${body}${dock}</body></html>`;

// ---------------------------------------------------------------- A: REACTOR CORE (the orbs are the hero)
const A = page('Home - A Reactor core', `
.core{position:absolute;left:0;right:0;top:104px;height:340px}
.core .ring{position:absolute;left:50%;top:50%;border-radius:50%;border:1px solid rgba(58,217,255,.22);transform:translate(-50%,-50%) rotateX(68deg)}
.core .r1{width:300px;height:300px}.core .r2{width:220px;height:220px;border-color:rgba(255,92,192,.25);transform:translate(-50%,-50%) rotateX(68deg) rotateZ(40deg)}.core .r3{width:360px;height:360px;border-style:dashed;border-color:rgba(255,176,32,.16)}
.core .glow{position:absolute;left:50%;top:50%;width:300px;height:300px;transform:translate(-50%,-50%);background:radial-gradient(closest-side,rgba(58,217,255,.35),rgba(58,217,255,.08) 60%,transparent)}
.core img{position:absolute;filter:drop-shadow(0 0 18px rgba(255,255,255,.18))}
.word{position:absolute;left:0;right:0;top:428px;text-align:center}
.word .w{font-size:46px;font-weight:200;letter-spacing:.38em;padding-left:.38em;line-height:1}
.word .s{font:500 11px Consolas,monospace;letter-spacing:.3em;color:#4c8fa3;margin-top:10px}
.cta{position:absolute;left:16px;right:16px;top:516px;height:78px;border-radius:22px;background:linear-gradient(100deg,#3ad9ff,#18e0c0);display:flex;align-items:center;gap:14px;padding:0 18px;color:#06121a;box-shadow:0 14px 40px rgba(58,217,255,.4),inset 0 1px 0 rgba(255,255,255,.6);overflow:hidden}
.cta::after{content:'';position:absolute;inset:0;background:repeating-linear-gradient(115deg,transparent 0 22px,rgba(255,255,255,.13) 22px 30px);mix-blend-mode:overlay}
.cta .gi{width:46px;height:46px;border-radius:14px;background:rgba(6,18,26,.14);display:grid;place-items:center}.cta .gi .ic{width:26px;height:26px}
.cta .t{flex:1}.cta .t b{display:block;font-size:26px;line-height:1}.cta .t span{display:block;font:600 11px Consolas,monospace;letter-spacing:.12em;margin-top:5px;opacity:.75}
.cta .go{width:40px;height:40px;border-radius:12px;background:#06121a;color:#3ad9ff;display:grid;place-items:center}
.trio{position:absolute;left:16px;right:16px;top:610px;display:grid;grid-template-columns:repeat(3,1fr);gap:9px}
.q{position:relative;height:150px;border-radius:18px;background:rgba(13,17,22,.92);border:1px solid #1f2731;padding:12px;overflow:hidden}
.q .k{font:600 9.5px Consolas,monospace;letter-spacing:.16em;color:var(--c)}
.q .n{font-size:17px;line-height:1.02;margin-top:6px}
.q .s{font-size:11px;color:#7d8899;margin-top:4px}
.q .pic{position:absolute;right:-6px;bottom:-6px;width:66px;height:66px}
.q .badge{position:absolute;right:10px;top:10px;font:700 10px Consolas,monospace;padding:3px 6px;border-radius:7px;background:color-mix(in srgb,var(--c) 18%,transparent);color:var(--c)}
.learn{position:absolute;left:0;right:0;top:784px;display:flex;justify-content:center;align-items:center;gap:8px;font:600 11px Consolas,monospace;letter-spacing:.24em;color:#7d8899}
.learn .ic{width:16px;height:16px;color:#3ad9ff}
`, `
<div class="core"><div class="glow"></div><div class="ring r3"></div><div class="ring r1"></div><div class="ring r2"></div>
  <img src="${orb('caesium', 3)}" style="left:136px;top:96px;width:140px">
  <img src="${orb('strontium', 2)}" style="left:58px;top:58px;width:78px;opacity:.9">
  <img src="${orb('sodium', 2)}" style="left:282px;top:72px;width:72px;opacity:.9">
  <img src="${orb('barium', 1)}" style="left:76px;top:212px;width:52px;opacity:.85">
  <img src="${orb('potassium', 1)}" style="left:290px;top:214px;width:48px;opacity:.85">
</div>
<div class="word"><div class="w">FISSILE</div><div class="s">CRITICAL MASS · CHAIN REACTION</div></div>
<div class="cta"><div class="gi">${ic('Globe')}</div><div class="t"><b class="d">Play online</b><span><i style="display:inline-block;width:6px;height:6px;border-radius:50%;background:#06121a;margin-right:6px;vertical-align:1px"></i>1,284 ONLINE · RANKED & ROOMS</span></div><div class="go">${ic('ChevronRight')}</div></div>
<div class="trio">
  <div class="q" style="--c:#ffb79e"><div class="k">VS NOVA</div><div class="d n">Vs<br>computer</div><div class="s">Normal</div>${crew('nova', 144, true, 'pic')}</div>
  <div class="q" style="--c:#5df08a"><div class="k">ONE PHONE</div><div class="d n">Pass &<br>play</div><div class="s">2–10 players</div><img class="pic" src="${orb('barium', 3)}" style="width:50px;height:auto;right:8px;bottom:8px"></div>
  <div class="q" style="--c:#ffb020"><div class="badge">🔥 4</div><div class="k">#325</div><div class="d n">Daily<br>blast</div><div class="s">Today's max chain</div><img class="pic" src="${orb('sodium', 3)}" style="width:50px;height:auto;right:8px;bottom:8px"></div>
</div>
<div class="learn">${ic('GraduationCap')}LEARN WITH NOVA</div>
`);

// ---------------------------------------------------------------- B: NOVA LOBBY (the guide greets you)
const B = page('Home - B Nova lobby', `
.bg{opacity:.28}
body::before{content:'';position:absolute;left:-80px;top:120px;width:420px;height:520px;background:radial-gradient(closest-side,rgba(255,183,158,.24),transparent);z-index:0}
.daily{position:relative;z-index:2;margin:14px 16px 0;height:66px;border-radius:18px;padding:0 14px;display:flex;align-items:center;gap:12px;background:linear-gradient(100deg,rgba(255,176,32,.18),rgba(13,17,22,.9) 60%);border:1px solid rgba(255,176,32,.35)}
.daily .z{width:40px;height:40px;border-radius:12px;background:rgba(255,176,32,.16);color:#ffb020;display:grid;place-items:center}
.daily .t{flex:1}.daily .t b{display:block;font-size:17px}.daily .t span{display:block;font:500 11px Consolas,monospace;color:#b99a5a;margin-top:3px;letter-spacing:.06em}
.daily .st{text-align:right;font:700 18px Consolas,monospace;color:#ffb020}.daily .st small{display:block;font-size:9px;letter-spacing:.16em;color:#7d8899;font-weight:600}
.nova{position:absolute;left:-34px;top:206px;width:290px;z-index:1;filter:drop-shadow(0 20px 40px rgba(0,0,0,.6))}
.bubble{position:absolute;right:16px;top:178px;width:196px;z-index:2;padding:14px 16px;border-radius:18px 18px 18px 4px;background:rgba(13,17,22,.95);border:1px solid #2b3542;box-shadow:0 16px 40px rgba(0,0,0,.5)}
.bubble .n{font:700 10px Consolas,monospace;letter-spacing:.2em;color:#ffb79e}
.bubble p{font-size:14px;line-height:1.4;margin-top:6px}
.bubble .lv{display:flex;gap:5px;margin-top:12px}.bubble .lv span{flex:1;height:26px;border-radius:8px;display:grid;place-items:center;font:700 9.5px Consolas,monospace;letter-spacing:.06em;color:#7d8899;border:1px solid #232b36}
.bubble .lv .on{color:#ffb79e;border-color:rgba(255,183,158,.6);background:rgba(255,183,158,.1)}
.side{position:absolute;right:16px;top:404px;width:176px;z-index:2;display:flex;flex-direction:column;gap:9px}
.sb{height:62px;border-radius:16px;background:rgba(13,17,22,.92);border:1px solid #1f2731;display:flex;align-items:center;gap:10px;padding:0 12px}
.sb .i{width:36px;height:36px;border-radius:11px;display:grid;place-items:center;background:color-mix(in srgb,var(--c) 15%,transparent);color:var(--c)}
.sb .i .ic{width:18px;height:18px}.sb b{display:block;font-size:15px}.sb span{display:block;font-size:11px;color:#7d8899;margin-top:2px}
.play{position:absolute;left:16px;right:16px;top:660px;z-index:3;height:84px;border-radius:24px;padding:1.5px;background:linear-gradient(100deg,#ffb79e,#ff5cc0 45%,#3ad9ff)}
.play .in{height:100%;border-radius:23px;background:linear-gradient(100deg,rgba(40,18,30,.96),rgba(10,16,24,.96));display:flex;align-items:center;padding:0 10px 0 20px;gap:14px}
.play .t{flex:1}.play .t b{display:block;font-size:30px;line-height:1;background:linear-gradient(90deg,#fff,#ffd7ca);-webkit-background-clip:text;color:transparent}
.play .t span{display:flex;align-items:center;gap:8px;margin-top:6px}
.play .t .live b{display:inline;font-size:11px;line-height:1;background:none;-webkit-background-clip:border-box;color:#e8edf4}
.play .chip{font:700 10px Consolas,monospace;letter-spacing:.14em;padding:4px 8px;border-radius:7px;background:rgba(58,217,255,.12);color:#3ad9ff;border:1px solid rgba(58,217,255,.4);display:inline-flex;align-items:center;gap:4px}.play .chip .ic{width:12px;height:12px}
.play .go{width:62px;height:62px;border-radius:18px;background:linear-gradient(135deg,#ff5cc0,#a878ff);display:grid;place-items:center;color:#fff;box-shadow:0 0 30px rgba(255,92,192,.5)}.play .go .ic{width:28px;height:28px}
.learn{position:absolute;left:0;right:0;top:706px;text-align:center;font:600 11px Consolas,monospace;letter-spacing:.24em;color:#7d8899}
.learn b{color:#ffb79e;font-weight:600}
`, `
<div class="daily"><div class="z">${ic('Zap')}</div><div class="t"><b class="d">Daily Blast #325</b><span>NEW PUZZLE IN 06:12:44</span></div><div class="st">🔥4<small>STREAK</small></div></div>
<img class="nova" src="${svgUri(crewSvg('nova', 600, true))}">
<div class="bubble"><div class="n">NOVA</div><p>Back for more? I've been practising my corners.</p><div class="lv"><span>EASY</span><span class="on">NORMAL</span><span>HARD</span><span>INSANE</span></div></div>
<div class="side">
  <div class="sb" style="--c:#ffb79e"><div class="i">${ic('Bot')}</div><div><b class="d">Vs Nova</b><span>Normal difficulty</span></div></div>
  <div class="sb" style="--c:#5df08a"><div class="i">${ic('Users')}</div><div><b class="d">Pass & play</b><span>2–10 on one phone</span></div></div>
  <div class="sb" style="--c:#3ad9ff"><div class="i">${ic('GraduationCap')}</div><div><b class="d">Lessons</b><span>Learn with Nova</span></div></div>
</div>
<div class="play"><div class="in"><div class="t"><b class="d">Play online</b><span><span class="chip">${ic('Trophy')}RANKED</span><span class="live"><i></i><b>1,284</b> online</span></span></div><div class="go">${ic('Play')}</div></div></div>
`);

// ---------------------------------------------------------------- C: MODE DECK (big swipeable cards)
const C = page('Home - C Mode deck', `
.bg{opacity:.3}
.brand{position:relative;z-index:2;display:flex;align-items:center;justify-content:space-between;padding:20px 20px 0}
.brand .w{font-size:24px;font-weight:200;letter-spacing:.42em}
.stats{position:relative;z-index:2;display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:14px 16px 0}
.st{height:58px;border-radius:14px;background:rgba(13,17,22,.9);border:1px solid #1f2731;display:flex;align-items:center;gap:9px;padding:0 10px}
.st img{width:30px;height:30px}.st .e{font-size:20px;width:30px;text-align:center}
.st b{display:block;font:700 15px Consolas,monospace}.st span{display:block;font:600 9px Consolas,monospace;letter-spacing:.14em;color:#7d8899;margin-top:2px}
.stage{position:relative;height:500px;margin-top:18px;z-index:2}
.card{position:absolute;top:0;width:290px;height:500px;border-radius:28px;overflow:hidden;background:#0d1116;border:1px solid #232b36}
.card.l{left:-252px;transform:scale(.9);opacity:.4}.card.r{left:374px;transform:scale(.9);opacity:.4}
.card.c{left:61px;border:1.5px solid rgba(58,217,255,.7);box-shadow:0 24px 60px rgba(58,217,255,.22),0 0 0 6px rgba(58,217,255,.06)}
.card .art{display:block;width:290px;height:220px;object-fit:cover}
.card .fade{position:absolute;left:0;right:0;top:150px;height:80px;background:linear-gradient(transparent,#0d1116)}
.card .tag{position:absolute;top:16px;left:16px;font:700 10px Consolas,monospace;letter-spacing:.16em;padding:5px 9px;border-radius:8px;background:rgba(7,9,12,.8);border:1px solid rgba(58,217,255,.5);color:#3ad9ff;display:flex;align-items:center;gap:6px}
.card .tag i{width:6px;height:6px;border-radius:50%;background:#5df08a;box-shadow:0 0 8px #5df08a}
.card .body{position:absolute;left:0;right:0;top:206px;padding:0 22px}
.card .n{font-size:46px;line-height:.92}
.card .b{font-size:13.5px;line-height:1.45;color:#9aa6b6;margin-top:10px}
.card .sub{display:flex;gap:7px;margin-top:16px}.card .sub span{font:600 10px Consolas,monospace;letter-spacing:.1em;padding:6px 9px;border-radius:8px;border:1px solid #232b36;color:#9aa6b6}
.card .sub span:first-child{color:#3ad9ff;border-color:rgba(58,217,255,.45);background:rgba(58,217,255,.08)}
.card .go{position:absolute;left:22px;right:22px;bottom:20px;height:54px;border-radius:16px;background:linear-gradient(100deg,#3ad9ff,#18e0c0);color:#06121a;display:flex;align-items:center;justify-content:center;gap:10px;font-size:21px;box-shadow:0 10px 30px rgba(58,217,255,.4)}
.card .go .ic{width:22px;height:22px;stroke-width:2.6}
.card.side .n{font-size:38px}
.dots{position:relative;z-index:2;display:flex;justify-content:center;gap:16px;margin-top:16px;font:600 10px Consolas,monospace;letter-spacing:.16em;color:#4c5665}
.dots span.on{color:#3ad9ff}
`, `
<div class="stats">
  <div class="st"><img src="${emblem('gold', 60)}"><div><b>742</b><span>GOLD</span></div></div>
  <div class="st"><div class="e">🔥</div><div><b>4</b><span>STREAK</span></div></div>
  <div class="st"><div class="e" style="color:#3ad9ff">${ic('Zap')}</div><div><b>×9</b><span>BEST CHAIN</span></div></div>
</div>
<div class="stage" style="margin-top:20px">
  <div class="card side l"><img class="art" src="${art('tournament', 290)}"><div class="fade"></div><div class="body"><div class="d n">Daily blast</div></div></div>
  <div class="card c"><img class="art" src="${art('classic', 290)}"><div class="fade"></div><div class="tag"><i></i>1,284 ONLINE</div>
    <div class="body"><div class="d n">Play online</div><div class="b">Ranked by mode and player count, private rooms with friends, or any open room.</div>
    <div class="sub"><span>RANKED</span><span>ROOMS</span><span>FRIENDS</span></div></div>
    <div class="go d">${ic('Swords')}Play</div></div>
  <div class="card side r"><img class="art" src="${art('team', 290)}"><div class="fade"></div><div class="body"><div class="d n">Pass & play</div></div></div>
</div>
<div class="dots"><span>DAILY</span><span class="on">ONLINE</span><span>PASS & PLAY</span><span>VS NOVA</span></div>
`);

const SHEETS = [['A-reactor-core', A], ['B-nova-lobby', B], ['C-mode-deck', C]];
for (const [n, h] of SHEETS) fs.writeFileSync(path.join(OUT, `home-${n}.html`), h);

const { puppeteer, CHROME } = require('../trailer/lib/deps');
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new' });
const p = await browser.newPage();
await p.setViewport({ width: 412, height: 915, deviceScaleFactor: 3 });
for (const [n, h] of SHEETS) {
  await p.setContent(h, { waitUntil: 'load' });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(OUT, `home-${n}.png`) });
}
const shots = SHEETS.map(([n]) => 'data:image/png;base64,' + fs.readFileSync(path.join(OUT, `home-${n}.png`)).toString('base64'));
const labels = [['A', 'Reactor core', 'The 3D orbs are the hero, one big Play'], ['B', 'Nova lobby', 'Your guide greets you, modes beside her'], ['C', 'Mode deck', 'Swipe big mode cards, stats on top']];
await p.setViewport({ width: 1440, height: 1110, deviceScaleFactor: 2 });
await p.setContent(`<body style="margin:0;background:#05070a;font-family:'Segoe UI',sans-serif;color:#e8edf4;display:flex;gap:48px;justify-content:center;padding:44px 0 0">${shots.map((s, i) => `<div><div style="font:600 13px Consolas;letter-spacing:.24em;color:#3ad9ff">CONCEPT ${labels[i][0]}</div><div style="font-size:26px;font-weight:600;margin:4px 0 2px">${labels[i][1]}</div><div style="font-size:14px;color:#7d8899;margin-bottom:16px">${labels[i][2]}</div><img src="${s}" style="width:412px;height:915px;border-radius:28px;box-shadow:0 0 0 1px #1f2731,0 30px 80px rgba(0,0,0,.6)"></div>`).join('')}</body>`, { waitUntil: 'load' });
await p.screenshot({ path: path.join(OUT, '_overview.png') });
await browser.close();
console.log('done', OUT);
