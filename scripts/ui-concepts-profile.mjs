// Three design concepts for the Profile tab, drawn with the game's own art (crew, rank emblems) and
// following BRAND-STYLE.md (graphite bench, cut corners, wordmark headline, mono readouts, keys).
// Everything shown exists in the game: name, avatar, friend code, level (local XP), rank and points,
// ranked wins / losses / win rate / best chain, recent ranked matches (opponent, result, points, chain,
// when), the device record (wins, losses, best chain, best capture), settings and links.
// Names and numbers are samples.
//   node scripts/ui-concepts-profile.mjs  -> store-assets/ui-concepts/profile/  (HTML + PNGs + overview)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as L from 'lucide';
import { crewSvg, CREW } from '../src/art/crew.ts';
import { rankEmblemSvg } from '../src/art/rankEmblem.ts';
import { RANKS, rankFor, rankProgress, nextRankAt } from '../src/game/rank.ts';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'store-assets', 'ui-concepts', 'profile');
fs.mkdirSync(OUT, { recursive: true });

const svgUri = (s) => 'data:image/svg+xml;base64,' + Buffer.from(s).toString('base64');
const ic = (name, extra = '', cls = '') => {
  const body = L[name].map(([t, a]) => `<${t} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
  return `<svg class="ic${cls ? ' ' + cls : ''}" ${extra} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
};
const crew = (k, s = 96, cls = 'av') => `<img class="${cls}" src="${svgUri(crewSvg(k, s))}">`;
const emb = (k, s = 160, cls = '') => `<img class="emb ${cls}" src="${svgUri(rankEmblemSvg(k, s))}" width="${s}" height="${s}">`;

// ---- sample player (real rules, sample numbers) ----
const ME = { name: 'RoyalKoala', avatar: 'volt', code: 'AB12C', rating: 742, wins: 18, losses: 11, best: 31, level: 7, xp: 0.62 };
const WR = Math.round((ME.wins / (ME.wins + ME.losses)) * 100);
const R = rankFor(ME.rating);
const NEXT = RANKS[RANKS.indexOf(R) + 1];
const PROG = rankProgress(ME.rating);
const TO_NEXT = nextRankAt(ME.rating) - ME.rating;
const LOCAL = { wins: 42, losses: 17, best: 48, capture: 23 };
const HIST = [
  ['shade', 'Shade_X', true, 35, 14, '18m ago'],
  ['kit', 'kitkat', false, -20, 6, '3h ago'],
  ['beat', 'voltage', true, 15, 31, '1d ago'],
  ['hoot', 'Hoot', true, 35, 9, '3d ago'],
  ['zorp', 'ZorpZorp', false, -5, 12, '4d ago'],
];
const METAL = {
  unranked: ['#e4e9ef', '#8a96a6', '#56606d'],
  bronze: ['#f6c9a2', '#b0784c', '#6e4526'],
  silver: ['#ffffff', '#9fadbd', '#5f6c7a'],
  gold: ['#fff3c4', '#d9b64f', '#8a6a1e'],
  platinum: ['#e6fffb', '#86d6cb', '#3f8a80'],
  diamond: ['#e8f6ff', '#7cc2fa', '#2f6fa6'],
  master: ['#f3eaff', '#c9abff', '#6f4fb0'],
};
const [M0, M1, M2] = METAL[R.key];
const LINKS = [
  ['Settings', 'Settings', 'ChevronRight'],
  ['GraduationCap', 'Lesson with Nova', 'ChevronRight'],
  ['CircleHelp', 'How to play', 'ChevronRight'],
  ['MessageSquare', 'Send feedback', 'ExternalLink'],
  ['Shield', 'Privacy policy', 'ExternalLink'],
  ['FileText', 'Terms', 'ExternalLink'],
];

const BASE = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:412px;background:#07090c;color:#e8edf4;font-family:Roboto,'Segoe UI',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
body{position:relative;padding-bottom:96px}
.ic{width:20px;height:20px;flex:none}
.av{display:block;border-radius:50%}
.emb{display:block}
.d{font-family:'Bahnschrift Condensed','Roboto Condensed','Bahnschrift',sans-serif;font-weight:700;text-transform:uppercase;letter-spacing:.01em}
.m{font-family:Consolas,ui-monospace,monospace}
.up{color:#5df08a}.dn{color:#ff5470}
.cut{clip-path:polygon(14px 0,100% 0,100% calc(100% - 14px),calc(100% - 14px) 100%,0 100%,0 14px)}
.status{position:relative;height:30px;padding:0 22px;display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:600;color:#cfd6e0}
.status .r{display:flex;gap:6px;align-items:center}.status .r .ic{width:15px;height:15px}
.wm{position:relative;display:inline-block;font-family:'Bahnschrift Condensed','Roboto Condensed',sans-serif;font-weight:700;text-transform:uppercase;line-height:.88;color:#5b7083;
  text-shadow:0 .018em 0 #4d6174,0 .036em 0 #3d4f60,0 .054em 0 #2f3e4d,0 .072em 0 #24303c,0 .09em 0 #19222c,0 .11em 0 #10161d,0 .16em .22em rgba(0,0,0,.7),0 .05em .5em rgba(58,217,255,.22)}
.wm::after{content:attr(data-t);position:absolute;inset:0;text-shadow:none;background:linear-gradient(180deg,#fff 0%,#eef4f9 40%,#b9c9d7 49%,#8ea4b7 51%,#c4d3df 74%,#eaf2f8 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}
.wm.metal{color:${M2};text-shadow:0 .018em 0 ${M2},0 .036em 0 ${M2},0 .054em 0 color-mix(in srgb,${M2} 70%,#000),0 .072em 0 color-mix(in srgb,${M2} 50%,#000),0 .09em 0 color-mix(in srgb,${M2} 30%,#000),0 .11em 0 #0c0d10,0 .16em .22em rgba(0,0,0,.7),0 .05em .6em color-mix(in srgb,${M1} 40%,transparent)}
.wm.metal::after{background:linear-gradient(180deg,${M0} 0%,${M0} 38%,${M1} 49%,color-mix(in srgb,${M1} 70%,#000) 51%,${M1} 75%,${M0} 100%);-webkit-background-clip:text;background-clip:text}
.kick{display:flex;align-items:center;gap:8px;font:600 10px/1 Consolas,monospace;letter-spacing:.24em;text-transform:uppercase;color:#6fb9cc;margin-bottom:8px}
.kick i{width:14px;height:3px;background:#3ad9ff;box-shadow:0 0 8px rgba(58,217,255,.7)}
.kick::after{content:'';flex:1;height:1px;background:linear-gradient(90deg,#2b3542,transparent)}
.lbl{font:600 10px/1 Consolas,monospace;letter-spacing:.2em;text-transform:uppercase;color:#4c5665}
.sec{display:flex;align-items:center;gap:8px;margin:26px 0 10px;font:600 10px/1 Consolas,monospace;letter-spacing:.22em;text-transform:uppercase;color:#7d8899}
.sec::after{content:'';flex:1;height:1px;background:linear-gradient(90deg,#222a35,transparent)}
.sec em{font-style:normal;color:#4c5665}
/* dock: rounded rectangle, page-gutter wide (3.0.5) */
.dock{position:absolute;left:18px;right:18px;bottom:14px;height:62px;border-radius:20px;background:rgba(14,18,24,.94);box-shadow:0 0 0 1px #222a35,0 14px 30px rgba(0,0,0,.6);display:flex;align-items:center;padding:0 5px}
.dock .t{flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11px;color:#7d8899;height:52px;justify-content:center;border-radius:15px}
.dock .t.on{color:#fff;background:radial-gradient(90% 80% at 50% 0%,rgba(58,217,255,.3),rgba(58,217,255,.07) 72%);box-shadow:inset 0 0 0 1px rgba(58,217,255,.42)}
.dock .t.on .ic{color:#3ad9ff}
/* small rounded key (box-shadow lip) */
.key{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:34px;padding:0 12px;border-radius:10px;background:linear-gradient(180deg,#1d2530,#141a22);box-shadow:inset 0 1px 0 rgba(255,255,255,.07),0 0 0 1px #262f3b,0 4px 0 #0a0d12;color:#cfd6e0;font:600 11px Consolas,monospace;letter-spacing:.12em;text-transform:uppercase}
.key .ic{width:16px;height:16px}
.key.cy{background:linear-gradient(180deg,#74e8ff,#3ad9ff 50%,#1dbde6);color:#03141a;box-shadow:inset 0 1px 0 rgba(255,255,255,.7),0 4px 0 #0a5f74}
/* rank bar */
.bar{position:relative;height:10px;border-radius:5px;background:#0a0d12;box-shadow:inset 0 2px 4px rgba(0,0,0,.7),0 1px 0 rgba(255,255,255,.04)}
.bar s{position:absolute;inset:0 auto 0 0;border-radius:5px;background:linear-gradient(180deg,${M0},${M1} 60%,${M2});box-shadow:0 0 12px color-mix(in srgb,${M1} 60%,transparent)}
.bar.cy s{background:linear-gradient(180deg,#9df0ff,#3ad9ff 60%,#1aa6cc);box-shadow:0 0 10px rgba(58,217,255,.5)}
/* readout */
.ro .v{font:700 30px/1 'Bahnschrift Condensed',sans-serif;font-variant-numeric:tabular-nums}
.ro .v small{font-size:.55em;color:#3ad9ff;margin-left:1px}
.ro .k{margin-top:7px}
/* match rows */
.mrow{display:flex;align-items:center;gap:10px;height:54px;padding:0 12px;border-bottom:1px solid #151b23}
.mrow:last-child{border-bottom:0}
.mrow .av{width:32px;height:32px}
.mrow .res{width:26px;height:26px;border-radius:7px;display:grid;place-items:center;font:700 13px 'Bahnschrift Condensed',sans-serif}
.mrow .res.w{background:rgba(93,240,138,.14);color:#5df08a;box-shadow:inset 0 0 0 1px rgba(93,240,138,.35)}
.mrow .res.l{background:rgba(255,84,112,.12);color:#ff5470;box-shadow:inset 0 0 0 1px rgba(255,84,112,.32)}
.mrow .tx{flex:1;min-width:0}.mrow .n{font-size:14px;font-weight:600}.mrow .s{font:500 10.5px Consolas,monospace;color:#7d8899;margin-top:3px;letter-spacing:.04em;text-transform:uppercase}
.mrow .dp{font:700 19px 'Bahnschrift Condensed',sans-serif;font-variant-numeric:tabular-nums}
/* link list */
.links{border-radius:14px;background:#0e1319;box-shadow:inset 0 0 0 1px #1a212b}
.link{display:flex;align-items:center;gap:12px;height:52px;padding:0 14px;border-bottom:1px solid #151b23;font-size:14.5px;font-weight:500}
.link:last-child{border-bottom:0}
.link .pill{width:32px;height:32px;border-radius:9px;display:grid;place-items:center;background:#161d26;color:#9aa6b6}
.link .pill .ic{width:17px;height:17px}
.link .go{margin-left:auto;color:#4c5665;width:17px;height:17px}
.ver{text-align:center;margin-top:16px;font:500 10px Consolas,monospace;letter-spacing:.2em;color:#3b4552}
.tile{position:relative;padding:1px;background:linear-gradient(170deg,#3a4656,#1a2029 30%,#141a22)}
.tile>.in{background:linear-gradient(180deg,#121820,#0b0f14)}
`;
const status = `<div class="status"><span>9:41</span><span class="r">${ic('Signal')}${ic('Wifi')}${ic('BatteryFull')}</span></div>`;
const dock = `<nav class="dock">${[['House', 'Play'], ['Zap', 'Daily'], ['Globe', 'Online'], ['Trophy', 'Ranks'], ['User', 'Profile']]
  .map(([i, n]) => `<div class="t${n === 'Profile' ? ' on' : ''}">${ic(i)}<span>${n}</span></div>`).join('')}</nav>`;
const page = (title, css, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>${BASE}${css}</style></head><body>${status}${body}${dock}</body></html>`;
const mrows = (n = 5) => HIST.slice(0, n).map(([k, name, won, d, ch, when]) =>
  `<div class="mrow"><span class="res ${won ? 'w' : 'l'}">${won ? 'W' : 'L'}</span>${crew(k, 64)}<div class="tx"><div class="n">${name}</div><div class="s">Best ×${ch} · ${when}</div></div><span class="dp ${d > 0 ? 'up' : 'dn'}">${d > 0 ? '+' : '−'}${Math.abs(d)}</span></div>`).join('');
const linkList = `<div class="links">${LINKS.map(([i, n, g]) => `<div class="link"><span class="pill">${ic(i)}</span>${n}${ic(g, '', 'go')}</div>`).join('')}</div><p class="ver">FISSILE 3.0.5</p>`;
const head = (title, kicker) => `<header style="display:flex;align-items:flex-end;justify-content:space-between;padding:14px 20px 0"><div style="flex:1"><span class="kick"><i></i>${kicker}</span><h1 class="wm" data-t="${title}" style="font-size:54px">${title}</h1></div><span class="key" style="width:42px;height:42px;padding:0;margin-bottom:6px">${ic('Settings')}</span></header>`;

// ================================================================ A: PLAYER CARD
const A = page('Profile - A Player card', `
.wrap{padding:0 18px}
.card{margin-top:18px}
.card>.in{position:relative;padding:18px 18px 16px;overflow:hidden}
.card>.in::before{content:'';position:absolute;inset:-40% -20% auto auto;width:320px;height:320px;background:radial-gradient(closest-side,rgba(58,217,255,.16),transparent);pointer-events:none}
.idrow{position:relative;display:flex;gap:16px;align-items:center}
.ava{position:relative;width:92px;height:92px;flex:none}
.ava .av{width:92px;height:92px;box-shadow:0 0 0 3px #0b0f14,0 0 0 5px #3ad9ff,0 0 24px rgba(58,217,255,.45)}
.ava .ed{position:absolute;right:-4px;bottom:-2px;width:30px;height:30px;padding:0;border-radius:9px}
.nm{font:700 30px/1 'Bahnschrift Condensed',sans-serif;text-transform:uppercase;display:flex;align-items:center;gap:8px}
.nm .key{width:28px;height:28px;padding:0;border-radius:8px}.nm .key .ic{width:14px;height:14px}
.lvl{display:flex;align-items:center;gap:10px;margin-top:10px}
.lvl b{font:700 13px Consolas,monospace;letter-spacing:.12em;color:#3ad9ff;white-space:nowrap}
.lvl .bar{flex:1;height:6px}
.code{position:relative;display:flex;align-items:center;gap:10px;margin-top:16px;padding:10px 10px 10px 14px;border-radius:12px;background:#080b0f;box-shadow:inset 0 2px 6px rgba(0,0,0,.7),0 1px 0 rgba(255,255,255,.04)}
.code .c{font:700 24px/1 Consolas,monospace;letter-spacing:.32em;color:#e8edf4;flex:1}
.rk{display:flex;align-items:center;gap:14px;margin-top:12px;padding:14px 16px;background:linear-gradient(90deg,color-mix(in srgb,${M1} 14%,transparent),transparent 70%),#0e1319;box-shadow:inset 0 0 0 1px color-mix(in srgb,${M1} 30%,#1a212b)}
.rk .emb{width:64px;height:64px;filter:drop-shadow(0 0 14px color-mix(in srgb,${M1} 50%,transparent))}
.rk .t{flex:1}.rk .wm{font-size:34px}
.rk .p{display:flex;justify-content:space-between;margin:8px 0 7px;font:600 10px Consolas,monospace;letter-spacing:.14em;color:#7d8899;text-transform:uppercase}
.rk .p b{color:#e8edf4;font-weight:700}
.rk .go{color:#4c5665}
.ros{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.ros .ro{padding:14px 12px;background:#0e1319;box-shadow:inset 0 0 0 1px #1a212b}
.panel{background:#0e1319;box-shadow:inset 0 0 0 1px #1a212b;border-radius:14px}
.dev{display:grid;grid-template-columns:repeat(4,1fr);gap:0;padding:14px 4px}
.dev .ro{text-align:center;border-right:1px solid #151b23}.dev .ro:last-child{border-right:0}
.dev .ro .v{font-size:24px}
`, `${head('Profile', 'Your record')}
<div class="wrap">
  <div class="tile card cut"><div class="in cut">
    <div class="idrow">
      <div class="ava">${crew(ME.avatar, 184)}<span class="key ed">${ic('Pencil')}</span></div>
      <div style="flex:1;min-width:0">
        <div class="lbl" style="margin-bottom:8px">Player</div>
        <div class="nm">${ME.name}<span class="key">${ic('Pencil')}</span></div>
        <div class="lvl"><b>LV ${ME.level}</b><div class="bar cy"><s style="width:${ME.xp * 100}%"></s></div></div>
      </div>
    </div>
    <div class="code"><div><div class="lbl" style="margin-bottom:6px">Friend code</div><div class="c">${ME.code}</div></div><span class="key cy">${ic('Copy')}Copy</span></div>
  </div></div>
  <div class="rk cut">${emb(R.key, 128)}<div class="t"><h2 class="wm metal" data-t="${R.name}">${R.name}</h2><div class="p"><span><b>${ME.rating}</b> pts</span><span>${TO_NEXT} to ${NEXT.name}</span></div><div class="bar"><s style="width:${PROG * 100}%"></s></div></div>${ic('ChevronRight', '', 'go')}</div>
  <div class="sec">Ranked record</div>
  <div class="ros">
    <div class="ro cut"><div class="v">${ME.wins}</div><div class="k lbl">Wins</div></div>
    <div class="ro cut"><div class="v">${ME.losses}</div><div class="k lbl">Losses</div></div>
    <div class="ro cut"><div class="v">${WR}<small>%</small></div><div class="k lbl">Win rate</div></div>
    <div class="ro cut"><div class="v"><small>×</small>${ME.best}</div><div class="k lbl">Best</div></div>
  </div>
  <div class="sec">Recent matches <em>ranked</em></div>
  <div class="panel">${mrows(4)}</div>
  <div class="sec">On this device <em>local play</em></div>
  <div class="panel dev">
    <div class="ro"><div class="v">${LOCAL.wins}</div><div class="k lbl">Wins</div></div>
    <div class="ro"><div class="v">${LOCAL.losses}</div><div class="k lbl">Losses</div></div>
    <div class="ro"><div class="v"><small>×</small>${LOCAL.best}</div><div class="k lbl">Chain</div></div>
    <div class="ro"><div class="v">${LOCAL.capture}</div><div class="k lbl">Capture</div></div>
  </div>
  <div class="sec">More</div>
  ${linkList}
</div>`);

// ================================================================ B: CREW STAGE
const pick = CREW.slice(0, 9).map((c) => c.key);
const B = page('Profile - B Crew stage', `
.stage{position:relative;height:300px;margin-top:-6px;display:grid;place-items:center;overflow:hidden;mask-image:linear-gradient(180deg,transparent,#000 14%,#000 86%,transparent)}
.stage::before{content:'';position:absolute;left:50%;top:44%;width:330px;height:330px;transform:translate(-50%,-50%);background:radial-gradient(closest-side,rgba(58,217,255,.22),rgba(58,217,255,.05) 60%,transparent)}
.ring{position:absolute;left:50%;top:44%;border-radius:50%;transform:translate(-50%,-50%);border:1px solid rgba(58,217,255,.22)}
.ring.b{border-style:dashed;border-color:rgba(58,217,255,.16)}
.ped{position:absolute;left:50%;top:76%;width:220px;height:40px;transform:translateX(-50%);border-radius:50%;background:radial-gradient(closest-side,rgba(58,217,255,.35),rgba(58,217,255,.06) 70%,transparent);box-shadow:0 0 0 1px rgba(58,217,255,.25)}
.hero{position:relative;top:-14px}.hero .av{width:168px;height:168px;filter:drop-shadow(0 18px 24px rgba(0,0,0,.6))}
.who{text-align:center;margin-top:-26px;position:relative}
.who .wm{font-size:46px}
.chips{display:flex;justify-content:center;gap:8px;margin-top:12px}
.chip{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 10px;border-radius:9px;background:#0e1319;box-shadow:inset 0 0 0 1px #1f2731;font:600 11px Consolas,monospace;letter-spacing:.14em;color:#cfd6e0}
.chip .emb{width:20px;height:20px}.chip .ic{width:14px;height:14px;color:#3ad9ff}
.chip b{color:${M1}}
.wrap{padding:0 18px}
.picker{display:flex;gap:10px;margin:18px -18px 0;padding:6px 18px 10px;overflow:hidden}
.pk{flex:none;width:56px;height:56px;border-radius:14px;display:grid;place-items:center;background:#0e1319;box-shadow:inset 0 0 0 1px #1a212b,0 3px 0 #090c10}
.pk .av{width:42px;height:42px}
.pk.on{background:radial-gradient(90% 80% at 50% 0%,rgba(58,217,255,.3),rgba(58,217,255,.06));box-shadow:inset 0 0 0 2px #3ad9ff,0 3px 0 #0a5f74,0 0 16px rgba(58,217,255,.35)}
.acts{display:flex;gap:8px;margin-top:14px}.acts .key{flex:1;height:42px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.big{padding:16px;display:flex;align-items:center;gap:12px}
.big .ro .v{font-size:36px}
.big .ic{width:26px;height:26px;color:#3ad9ff;margin-left:auto;opacity:.6}
.form{display:flex;gap:6px;margin-bottom:10px}
.form b{flex:1;height:30px;border-radius:8px;display:grid;place-items:center;font:700 14px 'Bahnschrift Condensed',sans-serif}
.form .w{background:rgba(93,240,138,.14);color:#5df08a;box-shadow:inset 0 0 0 1px rgba(93,240,138,.35)}
.form .l{background:rgba(255,84,112,.12);color:#ff5470;box-shadow:inset 0 0 0 1px rgba(255,84,112,.32)}
.panel{background:#0e1319;box-shadow:inset 0 0 0 1px #1a212b;border-radius:14px}
.dev{display:flex;justify-content:space-between;padding:14px 16px}
.dev .ro .v{font-size:22px}
`, `<header style="display:flex;justify-content:flex-end;padding:8px 18px 0;position:relative;z-index:2"><span class="key" style="width:42px;height:42px;padding:0">${ic('Settings')}</span></header>
<div class="stage"><i class="ring" style="width:236px;height:236px"></i><i class="ring b" style="width:300px;height:300px"></i><i class="ped"></i><div class="hero">${crew(ME.avatar, 336)}</div></div>
<div class="who"><span class="kick" style="justify-content:center;max-width:220px;margin:0 auto 8px"><i></i>Player</span><h1 class="wm" data-t="${ME.name}">${ME.name}</h1>
  <div class="chips"><span class="chip">${emb(R.key, 40)}<b>${R.name.toUpperCase()}</b> ${ME.rating}</span><span class="chip">${ic('Sparkles')}LV ${ME.level}</span><span class="chip">${ic('Hash')}${ME.code}</span></div></div>
<div class="wrap">
  <div class="picker">${pick.map((k) => `<span class="pk${k === ME.avatar ? ' on' : ''}">${crew(k, 84)}</span>`).join('')}</div>
  <div class="acts"><span class="key">${ic('Pencil')}Rename</span><span class="key cy">${ic('Copy')}Copy code</span></div>
  <div class="sec">Ranked record</div>
  <div class="grid">
    <div class="tile cut"><div class="in cut big"><div class="ro"><div class="v">${ME.wins}<small style="color:#7d8899">/${ME.losses}</small></div><div class="k lbl">Wins / losses</div></div>${ic('Swords')}</div></div>
    <div class="tile cut"><div class="in cut big"><div class="ro"><div class="v">${WR}<small>%</small></div><div class="k lbl">Win rate</div></div>${ic('Percent')}</div></div>
    <div class="tile cut"><div class="in cut big"><div class="ro"><div class="v"><small>×</small>${ME.best}</div><div class="k lbl">Best chain</div></div>${ic('Zap')}</div></div>
    <div class="tile cut"><div class="in cut big"><div class="ro"><div class="v">${TO_NEXT}</div><div class="k lbl">To ${NEXT.name}</div></div>${ic('TrendingUp')}</div></div>
  </div>
  <div class="sec">Form <em>last 5 ranked</em></div>
  <div class="form">${HIST.map((h) => `<b class="${h[2] ? 'w' : 'l'}">${h[2] ? 'W' : 'L'}</b>`).join('')}</div>
  <div class="panel">${mrows(3)}</div>
  <div class="sec">On this device <em>local play</em></div>
  <div class="panel dev">
    <div class="ro"><div class="v">${LOCAL.wins}</div><div class="k lbl">Wins</div></div>
    <div class="ro"><div class="v">${LOCAL.losses}</div><div class="k lbl">Losses</div></div>
    <div class="ro"><div class="v"><small>×</small>${LOCAL.best}</div><div class="k lbl">Chain</div></div>
    <div class="ro"><div class="v">${LOCAL.capture}</div><div class="k lbl">Capture</div></div>
  </div>
  <div class="sec">More</div>
  ${linkList}
</div>`);

// ================================================================ C: HUD DOSSIER
const C = page('Profile - C Dossier', `
.wrap{padding:0 18px}
.top{display:flex;gap:14px;align-items:center;margin-top:16px}
.top .av{width:64px;height:64px;box-shadow:0 0 0 2px #0b0f14,0 0 0 4px #3ad9ff}
.top .n{font:700 24px/1 'Bahnschrift Condensed',sans-serif;text-transform:uppercase}
.top .s{display:flex;gap:10px;margin-top:7px;font:600 10.5px Consolas,monospace;letter-spacing:.14em;color:#7d8899}
.top .s b{color:#3ad9ff}
.top .key{margin-left:auto}
.hud{margin-top:16px}
.hud>.in{padding:16px}
.hrow{display:flex;align-items:center;gap:14px}
.hrow .emb{width:84px;height:84px;filter:drop-shadow(0 0 16px color-mix(in srgb,${M1} 50%,transparent))}
.hrow .wm{font-size:44px}
.pips{display:flex;gap:4px;margin:12px 0 8px}
.pips i{flex:1;height:5px;background:#1c2530}
.pips i.on{background:${M1};box-shadow:0 0 6px color-mix(in srgb,${M1} 60%,transparent)}
.pl{display:flex;justify-content:space-between;font:600 10px Consolas,monospace;letter-spacing:.16em;color:#7d8899;text-transform:uppercase}
.pl b{color:#e8edf4}
.seg{display:flex;gap:4px;padding:4px;border-radius:12px;background:#0b0e13;box-shadow:inset 0 2px 5px rgba(0,0,0,.6),0 1px 0 rgba(255,255,255,.04);margin-top:18px}
.seg span{flex:1;height:34px;border-radius:9px;display:grid;place-items:center;font:600 12px Consolas,monospace;letter-spacing:.16em;color:#7d8899}
.seg span.on{color:#03141a;background:linear-gradient(180deg,#74e8ff,#3ad9ff 50%,#1dbde6);box-shadow:inset 0 1px 0 rgba(255,255,255,.7),0 3px 0 #0a5f74}
.read{display:grid;grid-template-columns:1fr 1fr;gap:0;margin-top:12px;background:#0e1319;box-shadow:inset 0 0 0 1px #1a212b;border-radius:14px}
.read .ro{padding:16px;border-bottom:1px solid #151b23}
.read .ro:nth-child(odd){border-right:1px solid #151b23}
.read .ro:nth-last-child(-n+2){border-bottom:0}
.read .ro .v{font-size:38px}
.read .ro .k{display:flex;justify-content:space-between}
.tl{position:relative;padding-left:18px}
.tl::before{content:'';position:absolute;left:5px;top:10px;bottom:10px;width:2px;background:linear-gradient(180deg,#3ad9ff,#1c2530)}
.tl .mrow{position:relative;padding-left:4px;border-bottom:0;height:50px}
.tl .mrow::before{content:'';position:absolute;left:-17px;top:50%;width:10px;height:10px;margin-top:-5px;border-radius:50%;background:#07090c;box-shadow:0 0 0 2px currentColor}
.tl .mrow.w{color:#5df08a}.tl .mrow.l{color:#ff5470}
.tl .mrow .tx{color:#e8edf4}
.keys{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.keys .k2{height:74px;border-radius:14px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;background:linear-gradient(180deg,#1a212b,#121820);box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 0 0 1px #222a35,0 4px 0 #090c10;font-size:12px;color:#cfd6e0}
.keys .k2 .ic{color:#3ad9ff}
`, `${head('Profile', 'Player file')}
<div class="wrap">
  <div class="top">${crew(ME.avatar, 128)}<div><div class="n">${ME.name}</div><div class="s"><span>LV <b>${ME.level}</b></span><span>CODE <b>${ME.code}</b></span></div></div><span class="key">${ic('Pencil')}Edit</span></div>
  <div class="tile hud cut"><div class="in cut">
    <div class="hrow">${emb(R.key, 168)}<div style="flex:1"><div class="lbl" style="margin-bottom:6px">Current rank</div><h2 class="wm metal" data-t="${R.name}">${R.name}</h2></div></div>
    <div class="pips">${Array.from({ length: 10 }, (_, i) => `<i class="${i < Math.round(PROG * 10) ? 'on' : ''}"></i>`).join('')}</div>
    <div class="pl"><span><b>${ME.rating}</b> pts</span><span>${TO_NEXT} to ${NEXT.name}</span></div>
  </div></div>
  <div class="seg"><span class="on">RANKED</span><span>THIS DEVICE</span></div>
  <div class="read">
    <div class="ro"><div class="v">${ME.wins}</div><div class="k lbl"><span>Wins</span></div></div>
    <div class="ro"><div class="v">${ME.losses}</div><div class="k lbl"><span>Losses</span></div></div>
    <div class="ro"><div class="v">${WR}<small>%</small></div><div class="k lbl"><span>Win rate</span></div></div>
    <div class="ro"><div class="v"><small>×</small>${ME.best}</div><div class="k lbl"><span>Best chain</span></div></div>
  </div>
  <div class="sec">Recent matches <em>ranked</em></div>
  <div class="tl">${HIST.slice(0, 4).map(([k, name, won, d, ch, when]) => `<div class="mrow ${won ? 'w' : 'l'}">${crew(k, 64)}<div class="tx"><div class="n">${won ? 'Beat' : 'Lost to'} ${name}</div><div class="s">Best ×${ch} · ${when}</div></div><span class="dp ${d > 0 ? 'up' : 'dn'}">${d > 0 ? '+' : '−'}${Math.abs(d)}</span></div>`).join('')}</div>
  <div class="sec">More</div>
  <div class="keys">${LINKS.map(([i, n]) => `<div class="k2">${ic(i)}<span>${n.replace('Lesson with Nova', 'Nova lesson').replace('Privacy policy', 'Privacy')}</span></div>`).join('')}</div>
  <p class="ver">FISSILE 3.0.5</p>
</div>`);

const SHEETS = [['A-player-card', A], ['B-crew-stage', B], ['C-dossier', C]];
for (const [n, h] of SHEETS) fs.writeFileSync(path.join(OUT, `profile-${n}.html`), h);

const { puppeteer, CHROME } = require('../trailer/lib/deps');
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new' });
const p = await browser.newPage();
await p.setViewport({ width: 412, height: 915, deviceScaleFactor: 3 });
for (const [n, h] of SHEETS) {
  await p.setContent(h, { waitUntil: 'load' });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(OUT, `profile-${n}.png`) }); // first screen
  await p.screenshot({ path: path.join(OUT, `profile-${n}-full.png`), fullPage: true });
}
const shots = SHEETS.map(([n]) => 'data:image/png;base64,' + fs.readFileSync(path.join(OUT, `profile-${n}-full.png`)).toString('base64'));
const labels = [['A', 'Player card', 'An ID card with your code, rank strip, readouts'], ['B', 'Crew stage', 'Your crew member on a stage, pick right there'], ['C', 'Dossier', 'Compact header, rank HUD, ranked/device switch']];
await p.setViewport({ width: 1440, height: 1200, deviceScaleFactor: 2 });
await p.setContent(`<body style="margin:0;background:#05070a;font-family:'Segoe UI',sans-serif;color:#e8edf4;display:flex;gap:48px;justify-content:center;align-items:flex-start;padding:44px 0">${shots.map((s, i) => `<div><div style="font:600 13px Consolas;letter-spacing:.24em;color:#3ad9ff">VERSION ${labels[i][0]}</div><div style="font-size:26px;font-weight:600;margin:4px 0 2px">${labels[i][1]}</div><div style="font-size:14px;color:#7d8899;margin-bottom:16px">${labels[i][2]}</div><img src="${s}" style="width:412px;display:block;border-radius:28px;box-shadow:0 0 0 1px #1f2731,0 30px 80px rgba(0,0,0,.6)"></div>`).join('')}</body>`, { waitUntil: 'load' });
await p.screenshot({ path: path.join(OUT, '_overview.png'), fullPage: true });
await browser.close();
console.log('done', OUT);
