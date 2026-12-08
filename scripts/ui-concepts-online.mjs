// Three design concepts for the Play Online screen (the hub you reach from the home screen's Online card),
// drawn with the game's own art: crew, rank emblems, mode art, power icons and the 3D orbs from the UI kit.
// Every feature shown exists in the game (ranked by mode and player count with the real points table,
// private rooms, join by code, open rooms); the names, counts and rank on screen are sample data.
//   node scripts/ui-concepts-online.mjs  -> store-assets/ui-concepts/play-online/  (HTML + 1236x2745 PNGs)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as L from 'lucide';
import { crewSvg } from '../src/art/crew.ts';
import { rankEmblemSvg } from '../src/art/rankEmblem.ts';
import { modeArtSvg, MODE_ACCENTS } from '../src/art/modeArt.ts';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const KIT = path.join(ROOT, 'store-assets', 'ui-kit');
const OUT = path.join(ROOT, 'store-assets', 'ui-concepts', 'play-online');
fs.mkdirSync(OUT, { recursive: true });

const svgUri = (s) => 'data:image/svg+xml;base64,' + Buffer.from(s).toString('base64');
const pngUri = (f) => 'data:image/png;base64,' + fs.readFileSync(path.join(KIT, f)).toString('base64');
const ic = (name, extra = '') => {
  const body = L[name].map(([t, a]) => `<${t} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
  return `<svg class="ic" ${extra} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
};
const crew = (k, s = 96) => `<img class="av" src="${svgUri(crewSvg(k, s))}">`;
const emblem = (k, s = 160) => svgUri(rankEmblemSvg(k, s));
const art = (k, w = 320) => svgUri(modeArtSvg(k, w));
const BG = pngUri('09-backgrounds/app-background-1236x2745.png');

const MODES = [
  ['classic', 'Classic', 'Untimed'],
  ['blitz', 'Blitz', '10 s turns'],
  ['chaos', 'Chaos', 'Powers · fun'],
  ['power', 'Power Cells', 'Engineered lattice'],
  ['team', 'Team Battle', '2 v 2'],
  ['tournament', 'Tournament', 'First to 3'],
];
const POWERS = [['Bomb', '#ff6a2b'], ['Zap', '#ffd23a'], ['HandGrab', '#c46bff'], ['Orbit', '#8d7bff'], ['Snowflake', '#9ff0ff'], ['Shield', '#5df08a'], ['Hourglass', '#3ad9ff']];
const ORB = ['#3ad9ff', '#ff3355', '#5df08a', '#ffb020'];

const BASE = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:412px;height:915px;overflow:hidden;background:#07090c;color:#e8edf4;font-family:Roboto,'Segoe UI',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
body{position:relative}
.bg{position:absolute;inset:0;background:url(${BG}) center/412px 915px;opacity:.5}
.ic{width:20px;height:20px;flex:none}
.av{display:block;border-radius:50%}
.d{font-family:'Bahnschrift Condensed','Bahnschrift','Roboto Condensed',sans-serif;font-weight:700;text-transform:uppercase;letter-spacing:.03em}
.m{font-family:Consolas,ui-monospace,monospace}
.up{color:#5df08a}.dn{color:#ff5470}
.status{position:relative;height:30px;padding:0 22px;display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:600;color:#cfd6e0}
.status .r{display:flex;gap:6px;align-items:center}.status .r .ic{width:15px;height:15px}
.hd{position:relative;display:flex;align-items:center;gap:12px;padding:8px 16px 0}
.ib{width:42px;height:42px;border-radius:13px;border:1px solid #232b36;background:rgba(13,17,22,.8);display:grid;place-items:center;color:#cfd6e0}
.ht{flex:1}.t1{font-size:26px;line-height:1}.t2{font-size:11px;color:#7d8899;letter-spacing:.14em;margin-top:5px;text-transform:uppercase}
.live{display:flex;align-items:center;gap:7px;height:30px;padding:0 12px;border-radius:15px;border:1px solid rgba(93,240,138,.25);background:rgba(93,240,138,.07);font:500 12px Consolas,monospace;color:#9aa6b6}
.live i{width:7px;height:7px;border-radius:50%;background:#5df08a;box-shadow:0 0 8px #5df08a}.live b{color:#e8edf4;font-weight:600}
.tabbar{position:absolute;left:0;right:0;bottom:0;height:70px;border-top:1px solid #161c24;background:rgba(7,9,12,.94);display:flex;padding-bottom:6px}
.tab{position:relative;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;color:#4c5665;font:500 10px Consolas,monospace;letter-spacing:.2em}
.tab .ic{width:22px;height:22px}.tab.on{color:#e8edf4}.tab.on .ic{color:#3ad9ff}
.tab.on::before{content:'';position:absolute;top:-4px;width:7px;height:7px;border-radius:50%;background:#3ad9ff;box-shadow:0 0 10px #3ad9ff}
.lbl{display:flex;align-items:center;justify-content:space-between;padding:0 18px;font:600 11px Consolas,monospace;letter-spacing:.2em;color:#7d8899;text-transform:uppercase}
.lbl b{color:#e8edf4;font-weight:600}
`;
const status = `<div class="status"><span>9:41</span><span class="r">${ic('Signal')}${ic('Wifi')}${ic('BatteryFull')}</span></div>`;
const tabbar = `<nav class="tabbar">${[['LayoutGrid', 'Play'], ['Sun', 'Daily'], ['Globe', 'Online'], ['ChartColumn', 'Ranks'], ['User', 'Profile']]
  .map(([i, n]) => `<div class="tab${n === 'Online' ? ' on' : ''}">${ic(i)}<span>${n.toUpperCase()}</span></div>`).join('')}</nav>`;
const live = `<div class="live"><i></i><b>1,284</b> online</div>`;
const page = (title, css, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>${BASE}${css}</style></head><body><div class="bg"></div>${status}${body}${tabbar}</body></html>`;

// ---------------------------------------------------------------- A: ARENA (your rank first, modes as a shelf)
const A = page('Play Online - A Arena', `
.bg{opacity:.35}
.hero{position:relative;margin:16px 16px 0;height:132px;border-radius:20px;padding:1px;background:linear-gradient(120deg,rgba(217,182,79,.7),rgba(217,182,79,.12) 45%,rgba(134,214,203,.35))}
.hero .in{position:relative;height:100%;border-radius:19px;overflow:hidden;background:radial-gradient(120% 140% at 0% 50%,rgba(217,182,79,.22),rgba(13,17,22,.96) 55%);display:flex;align-items:center;gap:6px;padding:0 18px 0 6px}
.hero img{width:124px;height:124px;filter:drop-shadow(0 6px 18px rgba(217,182,79,.45))}
.hero .k{font:600 10px Consolas,monospace;letter-spacing:.22em;color:#b9a46a}
.hero .tier{font-size:40px;line-height:.95;background:linear-gradient(180deg,#fff3c4,#d9b64f 60%,#9a7a2a);-webkit-background-clip:text;color:transparent;margin-top:4px}
.hero .rp{font:600 14px Consolas,monospace;color:#e8edf4;margin-top:2px}.hero .rp span{color:#7d8899}
.bar{height:7px;border-radius:4px;background:#1a2029;margin-top:10px;overflow:hidden}.bar i{display:block;height:100%;width:35.5%;border-radius:4px;background:linear-gradient(90deg,#d9b64f,#f3dc8a);box-shadow:0 0 12px rgba(217,182,79,.8)}
.ends{display:flex;justify-content:space-between;font:500 10px Consolas,monospace;color:#7d8899;margin-top:6px;letter-spacing:.06em}.ends b{color:#86d6cb;font-weight:600}
.lbl{margin-top:20px}
.shelf{display:flex;gap:10px;padding:12px 0 0 16px;overflow:hidden}
.card{flex:none;width:146px;height:178px;border-radius:16px;background:#0d1116;border:1px solid #1f2731;overflow:hidden;position:relative}
.card img{display:block;width:146px;height:92px;object-fit:cover}
.card .n{font-size:20px;line-height:1;padding:12px 12px 0}.card .s{font:500 11px Consolas,monospace;color:#7d8899;padding:6px 12px 0}
.card.on{border:1.5px solid var(--a);box-shadow:0 0 0 4px color-mix(in srgb,var(--a) 14%,transparent),0 10px 30px color-mix(in srgb,var(--a) 30%,transparent)}
.card .ok{position:absolute;top:8px;right:8px;width:22px;height:22px;border-radius:50%;background:var(--a);color:#07090c;display:grid;place-items:center}.card .ok .ic{width:14px;height:14px;stroke-width:3}
.card .fun{position:absolute;top:8px;left:8px;font:700 9px Consolas,monospace;letter-spacing:.14em;padding:3px 6px;border-radius:6px;background:rgba(255,92,192,.18);color:#ff8ad2;border:1px solid rgba(255,92,192,.35)}
.seg{display:flex;margin:16px 16px 0;padding:4px;border-radius:14px;background:#0d1116;border:1px solid #1f2731}
.seg div{flex:1;height:38px;border-radius:10px;display:grid;place-items:center;font-size:16px;color:#7d8899}
.seg .on{background:linear-gradient(180deg,#1b2a36,#13202a);color:#e8edf4;box-shadow:inset 0 0 0 1px rgba(58,217,255,.45)}
.pts{display:flex;gap:8px;padding:10px 16px 0}
.pts span{font:600 11px Consolas,monospace;padding:6px 10px;border-radius:8px;background:#0d1116;border:1px solid #1f2731;color:#9aa6b6}
.pts b{margin-left:6px}
.cta{position:relative;margin:16px 16px 0;height:64px;border-radius:18px;background:linear-gradient(100deg,#3ad9ff,#18e0c0);display:flex;align-items:center;justify-content:center;gap:12px;color:#06121a;font-size:25px;box-shadow:0 12px 34px rgba(58,217,255,.4),inset 0 1px 0 rgba(255,255,255,.6);overflow:hidden}
.cta .ic{width:26px;height:26px;stroke-width:2.4}
.cta::after{content:'';position:absolute;inset:0;background:repeating-linear-gradient(115deg,transparent 0 22px,rgba(255,255,255,.12) 22px 30px);mix-blend-mode:overlay}
.cta-sub{text-align:center;font:500 11px Consolas,monospace;color:#7d8899;margin-top:8px;letter-spacing:.08em}
.duo{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:16px 16px 0}
.tile{height:112px;border-radius:16px;background:rgba(13,17,22,.92);border:1px solid #1f2731;padding:14px}
.tile .n{font-size:18px;line-height:1}.tile .s{font:500 10.5px Consolas,monospace;color:#7d8899;margin-top:5px}
.stack{display:flex;margin-top:14px;align-items:center}.stack .av{width:34px;height:34px;margin-right:-10px;box-shadow:0 0 0 2px #0d1116}
.stack .plus{margin-left:16px;width:34px;height:34px;border-radius:50%;border:1.5px dashed #3ad9ff;color:#3ad9ff;display:grid;place-items:center}
.code{display:flex;gap:5px;margin-top:14px}.code span{width:26px;height:34px;border-radius:8px;background:#07090c;border:1px solid #2b3542;display:grid;place-items:center;font:700 16px Consolas,monospace;color:#e8edf4}
.code .cur{border-color:#3ad9ff;box-shadow:0 0 10px rgba(58,217,255,.35)}.code .cur::after{content:'';width:2px;height:16px;background:#3ad9ff}
`, `
<header class="hd"><div class="ib">${ic('ChevronLeft')}</div><div class="ht"><div class="d t1">Online</div><div class="t2 m">ranked · friends · rooms</div></div>${live}</header>
<div class="hero"><div class="in"><img src="${emblem('gold', 248)}"><div style="flex:1">
  <div class="k">YOUR RANK</div><div class="d tier">Gold</div><div class="rp">742 <span>RP</span></div>
  <div class="bar"><i></i></div><div class="ends"><span>600</span><span><b>258 RP</b> TO PLATINUM</span></div>
</div></div></div>
<div class="lbl"><span>Ranked match</span><span><b>6</b> modes</span></div>
<div class="shelf">${MODES.map(([k, n, s], i) => `<div class="card${i === 0 ? ' on' : ''}" style="--a:${MODE_ACCENTS[k]}"><img src="${art(k, 292)}">${i === 0 ? `<div class="ok">${ic('Check')}</div>` : ''}<div class="d n">${n}</div><div class="s">${s}</div></div>`).join('')}</div>
<div class="seg d"><div class="on">1 v 1</div><div>3 players</div><div>4 players</div></div>
<div class="pts"><span>1ST<b class="up">+25</b></span><span>2ND<b class="dn">−15</b></span><span>LEAVE<b class="dn">−30</b></span></div>
<div class="cta d">${ic('Swords')}Find match</div>
<div class="cta-sub">CLASSIC · 1V1 · AUTO BOARD</div>
<div class="duo">
  <div class="tile"><div class="d n">Private room</div><div class="s">Invite friends · no rank</div><div class="stack">${crew('volt')}${crew('neko')}${crew('astro')}<div class="plus">${ic('Plus')}</div></div></div>
  <div class="tile"><div class="d n">Join with code</div><div class="s">From an invite link</div><div class="code"><span>K</span><span>7</span><span>Q</span><span class="cur"></span><span></span></div></div>
</div>
`);

// ---------------------------------------------------------------- B: SHOWCASE (one big mode at a time)
const B = page('Play Online - B Showcase', `
.bg{opacity:.3}
body::after{content:'';position:absolute;left:-60px;right:-60px;top:150px;height:420px;background:radial-gradient(closest-side,rgba(255,92,192,.22),transparent);pointer-events:none}
.tabs{position:relative;display:flex;margin:14px 16px 0;padding:4px;border-radius:15px;background:rgba(13,17,22,.9);border:1px solid #1f2731}
.tabs div{flex:1;height:38px;border-radius:11px;display:flex;align-items:center;justify-content:center;gap:7px;font-size:15px;color:#7d8899}
.tabs .ic{width:16px;height:16px}
.tabs .on{background:#e8edf4;color:#07090c}
.tabs em{font-style:normal;font:700 10px Consolas,monospace;padding:2px 6px;border-radius:7px;background:#5df08a;color:#07090c}
.stage{position:relative;height:376px;margin-top:16px}
.mc{position:absolute;top:0;width:300px;height:376px;border-radius:24px;overflow:hidden;background:#0d1116;border:1px solid #232b36}
.mc.side{transform:scale(.88);opacity:.38;filter:saturate(.6)}
.mc.l{left:-262px}.mc.r{left:374px}
.mc.c{left:56px;border:1.5px solid rgba(255,92,192,.75);box-shadow:0 20px 60px rgba(255,92,192,.28),0 0 0 5px rgba(255,92,192,.08)}
.mc img{display:block;width:300px;height:188px;object-fit:cover}
.mc .fade{position:absolute;left:0;right:0;top:110px;height:80px;background:linear-gradient(transparent,#0d1116)}
.mc .chip{position:absolute;top:14px;left:14px;font:700 10px Consolas,monospace;letter-spacing:.14em;padding:5px 9px;border-radius:8px;background:rgba(7,9,12,.75);border:1px solid rgba(255,92,192,.5);color:#ff8ad2}
.mc .num{position:absolute;top:14px;right:16px;font:600 11px Consolas,monospace;color:#7d8899;letter-spacing:.1em}
.mc .body{position:absolute;left:0;right:0;top:170px;padding:0 20px}
.mc .n{font-size:52px;line-height:.9;letter-spacing:.06em;color:#fff;text-shadow:0 0 24px rgba(255,92,192,.7)}
.mc .b{font-size:13.5px;line-height:1.45;color:#9aa6b6;margin-top:10px}
.pw{display:flex;gap:7px;margin-top:16px}.pw span{width:31px;height:31px;border-radius:9px;display:grid;place-items:center;background:color-mix(in srgb,var(--c) 14%,#0d1116);border:1px solid color-mix(in srgb,var(--c) 45%,transparent);color:var(--c)}
.pw .ic{width:16px;height:16px}
.mc.side .n{font-size:40px;text-shadow:none}
.dots{display:flex;justify-content:center;align-items:center;gap:7px;margin-top:16px}
.dots i{width:6px;height:6px;border-radius:3px;background:#2b3542}.dots i.on{width:26px;background:#ff5cc0;box-shadow:0 0 10px #ff5cc0}
.pl{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;margin:18px 16px 0}
.pl div{height:72px;border-radius:15px;background:rgba(13,17,22,.92);border:1px solid #1f2731;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:9px}
.pl .d{font-size:18px;color:#9aa6b6}.pl .on{border:1.5px solid #ff5cc0;background:linear-gradient(180deg,rgba(255,92,192,.14),rgba(13,17,22,.92))}.pl .on .d{color:#fff}
.pl .o{display:flex;gap:4px}.pl .o b{width:9px;height:9px;border-radius:50%;box-shadow:0 0 6px currentColor}
.note{text-align:center;font:500 11px Consolas,monospace;color:#7d8899;margin-top:12px;letter-spacing:.06em}.note b{color:#ff8ad2;font-weight:600}
.pg{font:600 10px Consolas,monospace;letter-spacing:.16em;color:#7d8899;margin-left:8px}
.bs{display:flex;align-items:center;gap:7px;margin:12px 16px 0}.bs .k{font:600 10px Consolas,monospace;letter-spacing:.2em;color:#4c5665;margin-right:4px}.bs span:not(.k){flex:1;height:34px;border-radius:10px;display:grid;place-items:center;font:600 12px Consolas,monospace;color:#7d8899;background:rgba(13,17,22,.92);border:1px solid #1f2731}.bs .on{color:#ff8ad2!important;border-color:rgba(255,92,192,.55)!important}
.cta{position:relative;margin:14px 16px 0;height:64px;border-radius:20px;background:linear-gradient(100deg,#ff5cc0,#a878ff 55%,#4d7cff);display:flex;align-items:center;justify-content:center;gap:12px;color:#fff;font-size:25px;box-shadow:0 14px 38px rgba(255,92,192,.38),inset 0 1px 0 rgba(255,255,255,.45)}
.cta .ic{width:26px;height:26px}
.cta .go{position:absolute;right:10px;width:44px;height:44px;border-radius:14px;background:rgba(255,255,255,.18);display:grid;place-items:center}
`, `
<header class="hd"><div class="ib">${ic('ChevronLeft')}</div><div class="ht"><div class="d t1">Play online</div></div>${live}</header>
<div class="tabs d"><div class="on">${ic('Trophy')}Ranked</div><div>${ic('Users')}Friends</div><div>${ic('Radio')}Rooms <em>3</em></div></div>
<div class="stage">
  <div class="mc side l"><img src="${art('blitz', 300)}"><div class="fade"></div><div class="body"><div class="d n">Blitz</div></div></div>
  <div class="mc c"><img src="${art('chaos', 300)}"><div class="fade"></div><div class="chip">FUN MODE · NO POINTS</div>
    <div class="body"><div class="d n">Chaos</div><div class="b">The classic board with powers. A chain of 5 earns one: bombs, freezes, black holes and more.</div>
    <div class="pw">${POWERS.map(([i, c]) => `<span style="--c:${c}">${ic(i)}</span>`).join('')}</div></div></div>
  <div class="mc side r"><img src="${art('power', 300)}"><div class="fade"></div><div class="body"><div class="d n">Power Cells</div></div></div>
</div>
<div class="dots">${MODES.map((_, i) => `<i class="${i === 2 ? 'on' : ''}"></i>`).join('')}<span class="pg">CHAOS · 3 / 6</span></div>
<div class="pl">${[2, 3, 4].map((n, i) => `<div class="${i === 0 ? 'on' : ''}"><span class="d">${n === 2 ? '1 v 1' : n + ' players'}</span><span class="o">${ORB.slice(0, n).map((c) => `<b style="background:${c};color:${c}"></b>`).join('')}</span></div>`).join('')}</div>
<div class="bs"><span class="k">BOARD</span>${['Auto','9×5','11×6','13×7'].map((b,i)=>`<span class="${i===0?'on':''}">${b}</span>`).join('')}</div><div class="note">Chaos is a <b>fun mode</b> · your rank is safe</div>
<div class="cta d">${ic('Swords')}Find match<span class="go">${ic('ChevronRight')}</span></div>
`);

// ---------------------------------------------------------------- C: COMMAND DECK (bento grid, HUD corners)
const C = page('Play Online - C Command deck', `
.bg{opacity:.45}
.me{position:relative;display:flex;align-items:center;gap:12px;padding:8px 16px 0}
.me .av{width:46px;height:46px;box-shadow:0 0 0 2px #3ad9ff,0 0 16px rgba(58,217,255,.45)}
.me .nm{font-size:16px;font-weight:600}.me .rk{display:flex;align-items:center;gap:6px;font:600 11px Consolas,monospace;color:#d9b64f;letter-spacing:.1em;margin-top:3px}.me .rk img{width:18px;height:18px}
.me .sp{flex:1}
.title{position:relative;text-align:center;margin-top:22px}
.title .w{font-size:40px;font-weight:200;letter-spacing:.42em;padding-left:.42em;line-height:1}
.title .s{font:500 11px Consolas,monospace;letter-spacing:.32em;color:#4c8fa3;margin-top:10px}
.grid{position:relative;display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:22px 16px 0}
.grid::before,.grid::after{content:'';position:absolute;width:16px;height:16px;border:1px solid #2b3542}
.grid::before{left:-8px;top:-8px;border-right:0;border-bottom:0}.grid::after{right:-8px;bottom:-8px;border-left:0;border-top:0}
.t{--c:16px;position:relative;padding:1px;clip-path:polygon(var(--c) 0,100% 0,100% calc(100% - var(--c)),calc(100% - var(--c)) 100%,0 100%,0 var(--c));background:linear-gradient(160deg,var(--e,#2b3542),#1a2029 45%,#151a22)}
.t .in{position:relative;height:100%;padding:14px 16px;clip-path:inherit;background:linear-gradient(180deg,rgba(16,21,28,.97),rgba(10,13,18,.97));overflow:hidden}
.t.w2{grid-column:span 2}
.no{font:600 10px Consolas,monospace;letter-spacing:.22em;color:#4c5665}.no b{color:var(--e,#7d8899);font-weight:600}
.t .n{font-size:28px;line-height:1;margin-top:8px}.t .s{font-size:12.5px;color:#7d8899;margin-top:6px}
.rk1{height:200px;--e:#3ad9ff}
.rk1 .orbs{position:absolute;right:-18px;top:6px;width:200px;filter:drop-shadow(0 0 30px rgba(58,217,255,.5))}
.rk1 .ladder{display:flex;gap:6px;margin-top:14px}.rk1 .ladder span{font:700 12px Consolas,monospace;padding:5px 8px;border-radius:7px;background:rgba(7,9,12,.8);border:1px solid #232b36}
.rk1 .modes{display:flex;gap:6px;margin-top:10px}.rk1 .modes span{font:600 10px Consolas,monospace;letter-spacing:.1em;padding:4px 8px;border-radius:6px;color:#9aa6b6;border:1px solid #232b36}
.rk1 .modes span:first-child{color:#3ad9ff;border-color:rgba(58,217,255,.5);background:rgba(58,217,255,.08)}
.play{position:absolute;right:14px;bottom:14px;height:42px;padding:0 18px 0 20px;border-radius:12px;background:#3ad9ff;color:#06121a;display:flex;align-items:center;gap:6px;font-size:18px;box-shadow:0 0 24px rgba(58,217,255,.55)}
.play .ic{width:18px;height:18px;stroke-width:3}
.h{height:172px}
.fr{--e:#ff5cc0}.cd{--e:#ffb020}
.stack{display:flex;margin-top:16px}.stack .av{width:36px;height:36px;margin-right:-11px;box-shadow:0 0 0 2px #10151c}
.stack .more{margin-left:14px;height:36px;padding:0 10px;border-radius:18px;background:#161b23;display:grid;place-items:center;font:600 11px Consolas,monospace;color:#9aa6b6}
.btn{position:absolute;left:16px;right:16px;bottom:14px;height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;gap:6px;font-size:15px;border:1px solid var(--e);color:var(--e);background:color-mix(in srgb,var(--e) 10%,transparent)}
.btn .ic{width:16px;height:16px}
.code{display:flex;gap:5px;margin-top:16px}.code span{flex:1;height:36px;border-radius:8px;background:#07090c;border:1px solid #2b3542;display:grid;place-items:center;font:700 17px Consolas,monospace}
.code .cur{border-color:#ffb020;box-shadow:0 0 10px rgba(255,176,32,.3)}.code .cur::after{content:'';width:2px;height:17px;background:#ffb020}
.rooms{--e:#5df08a}
.rooms .top{display:flex;align-items:center;justify-content:space-between}
.rooms .lv{display:flex;align-items:center;gap:6px;font:600 10px Consolas,monospace;color:#5df08a;letter-spacing:.16em}.rooms .lv i{width:6px;height:6px;border-radius:50%;background:#5df08a;box-shadow:0 0 8px #5df08a}
.rooms .lv .ic{width:15px;height:15px;color:#7d8899;margin-left:10px}
.row{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid #161c24}.row:first-of-type{margin-top:8px}
.row .av{width:34px;height:34px}.row .tx{flex:1}.row .a{font-size:14px;font-weight:600}.row .b{font:500 11px Consolas,monospace;color:#7d8899;margin-top:2px}
.row .seats{display:flex;gap:3px}.row .seats b{width:7px;height:14px;border-radius:2px;background:#232b36}.row .seats b.f{background:#5df08a}
.row .j{font:700 11px Consolas,monospace;letter-spacing:.14em;padding:7px 11px;border-radius:8px;background:rgba(93,240,138,.1);border:1px solid rgba(93,240,138,.45);color:#5df08a}
`, `
<div class="me">${crew('volt', 92)}<div><div class="nm">Volt</div><div class="rk"><img src="${emblem('gold', 36)}">GOLD · 742 RP</div></div><div class="sp"></div>${live}</div>
<div class="title"><div class="w">ONLINE</div><div class="s">CHOOSE YOUR REACTION</div></div>
<div class="grid">
  <div class="t w2 rk1"><div class="in"><img class="orbs" src="${pngUri('07-game-pieces/orbs-only/caesium-3-orbs.png')}">
    <div class="no"><b>01</b> · RANKED</div><div class="d n">Ranked match</div><div class="s">Finish higher, earn more points</div>
    <div class="ladder"><span class="up">+35</span><span class="up">+15</span><span class="dn">−5</span><span class="dn">−20</span></div>
    <div class="modes"><span>CLASSIC</span><span>BLITZ</span><span>CHAOS</span><span>+3</span></div>
    <div class="play d">Play${ic('ChevronRight')}</div></div></div>
  <div class="t h fr"><div class="in"><div class="no"><b>02</b> · FRIENDS</div><div class="d n" style="font-size:22px">Private room</div>
    <div class="stack">${crew('neko')}${crew('astro')}${crew('doc')}<span class="more">+2</span></div><div class="btn d">${ic('Plus')}Create</div></div></div>
  <div class="t h cd"><div class="in"><div class="no"><b>03</b> · CODE</div><div class="d n" style="font-size:22px">Join room</div>
    <div class="code"><span>K</span><span>7</span><span>Q</span><span class="cur"></span><span></span></div><div class="btn d">${ic('KeyRound')}Join</div></div></div>
  <div class="t w2 rooms"><div class="in">
    <div class="top"><div class="no"><b>04</b> · OPEN ROOMS</div><div class="lv"><i></i>3 LIVE${ic('RefreshCw')}</div></div>
    ${[['shade', "Shade's room", 'Blitz · 11×6', 3, 4], ['beat', "Beat's room", 'Classic · 9×5', 1, 2], ['zorp', "Zorp's room", 'Chaos · 13×7', 4, 6]]
      .map(([k, a, b, f, n]) => `<div class="row">${crew(k, 68)}<div class="tx"><div class="a">${a}</div><div class="b">${b}</div></div><div class="seats">${Array.from({ length: n }, (_, i) => `<b class="${i < f ? 'f' : ''}"></b>`).join('')}</div><div class="j">JOIN</div></div>`).join('')}
  </div></div>
</div>
`);

const SHEETS = [['A-arena', A], ['B-showcase', B], ['C-command-deck', C]];
for (const [n, h] of SHEETS) fs.writeFileSync(path.join(OUT, `play-online-${n}.html`), h);

const { puppeteer, CHROME } = require('../trailer/lib/deps');
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new' });
const p = await browser.newPage();
await p.setViewport({ width: 412, height: 915, deviceScaleFactor: 3 });
for (const [n, h] of SHEETS) {
  await p.setContent(h, { waitUntil: 'load' });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(OUT, `play-online-${n}.png`) });
}
// side-by-side overview
const shots = SHEETS.map(([n]) => 'data:image/png;base64,' + fs.readFileSync(path.join(OUT, `play-online-${n}.png`)).toString('base64'));
const labels = [['A', 'Arena', 'Your rank first, modes on a shelf'], ['B', 'Showcase', 'One big mode card at a time'], ['C', 'Command deck', 'Bento grid with HUD corners']];
await p.setViewport({ width: 1440, height: 1080, deviceScaleFactor: 2 });
await p.setContent(`<body style="margin:0;background:#05070a;font-family:'Segoe UI',sans-serif;color:#e8edf4;display:flex;gap:48px;justify-content:center;padding:44px 0 0">${shots.map((s, i) => `<div><div style="font:600 13px Consolas;letter-spacing:.24em;color:#3ad9ff">CONCEPT ${labels[i][0]}</div><div style="font-size:26px;font-weight:600;margin:4px 0 2px">${labels[i][1]}</div><div style="font-size:14px;color:#7d8899;margin-bottom:16px">${labels[i][2]}</div><img src="${s}" style="width:412px;height:915px;border-radius:28px;box-shadow:0 0 0 1px #1f2731,0 30px 80px rgba(0,0,0,.6)"></div>`).join('')}</body>`, { waitUntil: 'load' });
await p.setViewport({ width: 1440, height: 1110, deviceScaleFactor: 2 });
await p.screenshot({ path: path.join(OUT, '_overview.png') });
await browser.close();
console.log('done', OUT);
