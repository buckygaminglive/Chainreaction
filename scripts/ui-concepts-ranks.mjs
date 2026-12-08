// Three design concepts for the Ranks tab, drawn with the game's own art (rank emblems, crew) and
// following BRAND-STYLE.md (graphite bench, cut corners, wordmark headline, mono readouts, keys).
// Everything shown exists in the game: the seven tiers and their thresholds (src/game/rank.ts), points,
// wins/losses, best chain, recent ranked results, world and friends boards. Names and numbers are samples.
//   node scripts/ui-concepts-ranks.mjs  -> store-assets/ui-concepts/ranks/  (HTML + 1236x2745 PNGs)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as L from 'lucide';
import { crewSvg } from '../src/art/crew.ts';
import { rankEmblemSvg } from '../src/art/rankEmblem.ts';
import { RANKS, rankFor, rankProgress, nextRankAt } from '../src/game/rank.ts';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'store-assets', 'ui-concepts', 'ranks');
fs.mkdirSync(OUT, { recursive: true });

const svgUri = (s) => 'data:image/svg+xml;base64,' + Buffer.from(s).toString('base64');
const ic = (name, extra = '') => {
  const body = L[name].map(([t, a]) => `<${t} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
  return `<svg class="ic" ${extra} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
};
const crew = (k, s = 96, cls = 'av') => `<img class="${cls}" src="${svgUri(crewSvg(k, s))}">`;
const emb = (k, s = 160, cls = '') => `<img class="emb ${cls}" src="${svgUri(rankEmblemSvg(k, s))}" width="${s}" height="${s}">`;

// ---- sample player (real rules, sample numbers) ----
const ME = { name: 'RoyalKoala', avatar: 'volt', rating: 742, wins: 18, losses: 11, best: 31, world: 48 };
const R = rankFor(ME.rating);
const NEXT = RANKS[RANKS.indexOf(R) + 1];
const PROG = rankProgress(ME.rating);
const TO_NEXT = nextRankAt(ME.rating) - ME.rating;
const FORM = [35, 15, -5, 35, -20, 15]; // newest first; values from the 4-player points table
const BOARD = [
  ['shade', 'Shade_X', 2410, 96, 58],
  ['neko', 'nekomata', 1980, 81, 44],
  ['beat', 'BeatDrop', 1712, 70, 47],
  ['astro', 'astro.k', 1460, 61, 39],
  ['zorp', 'ZorpZorp', 1288, 55, 36],
  ['doc', 'Doc Ion', 1103, 49, 33],
];
const tierOf = (pts) => rankFor(pts);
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

const BASE = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:412px;height:915px;overflow:hidden;background:#07090c;color:#e8edf4;font-family:Roboto,'Segoe UI',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
body{position:relative}
.ic{width:20px;height:20px;flex:none}
.av{display:block;border-radius:50%}
.emb{display:block}
.d{font-family:'Bahnschrift Condensed','Roboto Condensed','Bahnschrift',sans-serif;font-weight:700;text-transform:uppercase;letter-spacing:.01em}
.m{font-family:Consolas,ui-monospace,monospace}
.up{color:#5df08a}.dn{color:#ff5470}
.cut{clip-path:polygon(14px 0,100% 0,100% calc(100% - 14px),calc(100% - 14px) 100%,0 100%,0 14px)}
.status{position:relative;height:30px;padding:0 22px;display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:600;color:#cfd6e0}
.status .r{display:flex;gap:6px;align-items:center}.status .r .ic{width:15px;height:15px}
/* wordmark: chrome face, extruded side, glow (as shipped in 3.0.5) */
.wm{position:relative;display:inline-block;font-family:'Bahnschrift Condensed','Roboto Condensed',sans-serif;font-weight:700;text-transform:uppercase;line-height:.88;color:#5b7083;
  text-shadow:0 .018em 0 #4d6174,0 .036em 0 #3d4f60,0 .054em 0 #2f3e4d,0 .072em 0 #24303c,0 .09em 0 #19222c,0 .11em 0 #10161d,0 .16em .22em rgba(0,0,0,.7),0 .05em .5em rgba(58,217,255,.22)}
.wm::after{content:attr(data-t);position:absolute;inset:0;text-shadow:none;background:linear-gradient(180deg,#fff 0%,#eef4f9 40%,#b9c9d7 49%,#8ea4b7 51%,#c4d3df 74%,#eaf2f8 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}
/* the same wordmark in the tier's metal */
.wm.metal{color:${M2};text-shadow:0 .018em 0 ${M2},0 .036em 0 ${M2},0 .054em 0 color-mix(in srgb,${M2} 70%,#000),0 .072em 0 color-mix(in srgb,${M2} 50%,#000),0 .09em 0 color-mix(in srgb,${M2} 30%,#000),0 .11em 0 #0c0d10,0 .16em .22em rgba(0,0,0,.7),0 .05em .6em color-mix(in srgb,${M1} 40%,transparent)}
.wm.metal::after{background:linear-gradient(180deg,${M0} 0%,${M0} 38%,${M1} 49%,color-mix(in srgb,${M1} 70%,#000) 51%,${M1} 75%,${M0} 100%);-webkit-background-clip:text;background-clip:text}
.kick{display:flex;align-items:center;gap:8px;font:600 10px/1 Consolas,monospace;letter-spacing:.24em;text-transform:uppercase;color:#6fb9cc;margin-bottom:8px}
.kick i{width:14px;height:3px;background:#3ad9ff;box-shadow:0 0 8px rgba(58,217,255,.7)}
.kick::after{content:'';flex:1;height:1px;background:linear-gradient(90deg,#2b3542,transparent)}
.lbl{font:600 10px/1 Consolas,monospace;letter-spacing:.2em;text-transform:uppercase;color:#4c5665}
/* floating dock, as in the app */
.dock{position:absolute;left:16px;right:16px;bottom:14px;height:62px;border-radius:31px;background:rgba(14,18,24,.94);box-shadow:0 0 0 1px #222a35,0 14px 30px rgba(0,0,0,.6);display:flex;align-items:center;padding:0 6px}
.dock .t{flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11px;color:#7d8899;height:52px;justify-content:center;border-radius:26px}
.dock .t .ic{width:20px;height:20px}
.dock .t.on{color:#fff;background:radial-gradient(90% 80% at 50% 0%,rgba(58,217,255,.28),rgba(58,217,255,.06));box-shadow:inset 0 0 0 1px rgba(58,217,255,.45)}
.dock .t.on .ic{color:#3ad9ff}
/* tabs */
.seg{display:flex;gap:4px;padding:4px;border-radius:12px;background:#0b0e13;box-shadow:inset 0 2px 5px rgba(0,0,0,.6),0 1px 0 rgba(255,255,255,.04)}
.seg span{flex:1;height:32px;border-radius:9px;display:grid;place-items:center;font:600 12px Consolas,monospace;letter-spacing:.14em;color:#7d8899}
.seg span.on{color:#03141a;background:linear-gradient(180deg,#74e8ff,#3ad9ff 50%,#1dbde6);box-shadow:inset 0 1px 0 rgba(255,255,255,.7),0 3px 0 #0a5f74}
/* board rows */
.row{display:flex;align-items:center;gap:10px;height:52px;padding:0 12px;border-bottom:1px solid #151b23}
.row .pos{width:22px;font:700 16px 'Bahnschrift Condensed',sans-serif;color:#7d8899;text-align:center}
.row .av{width:34px;height:34px}
.row .tx{flex:1;min-width:0}.row .n{font-size:14px;font-weight:600}.row .s{font:500 10.5px Consolas,monospace;color:#7d8899;margin-top:3px;letter-spacing:.04em}
.row .pts{font:700 20px 'Bahnschrift Condensed',sans-serif;font-variant-numeric:tabular-nums}
.row .emb{width:28px;height:28px}
.row.me{background:linear-gradient(90deg,rgba(58,217,255,.14),rgba(58,217,255,.03));box-shadow:inset 3px 0 0 #3ad9ff}
.row.me .pos{color:#3ad9ff}
.you{font:600 9px Consolas,monospace;letter-spacing:.14em;color:#03141a;background:#3ad9ff;padding:2px 5px;border-radius:4px;margin-left:6px;vertical-align:2px}
`;
const status = `<div class="status"><span>9:41</span><span class="r">${ic('Signal')}${ic('Wifi')}${ic('BatteryFull')}</span></div>`;
const dock = `<nav class="dock">${[['House', 'Play'], ['Zap', 'Daily'], ['Globe', 'Online'], ['Trophy', 'Ranks'], ['User', 'Profile']]
  .map(([i, n]) => `<div class="t${n === 'Ranks' ? ' on' : ''}">${ic(i)}<span>${n}</span></div>`).join('')}</nav>`;
const page = (title, css, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>${BASE}${css}</style></head><body>${status}${body}${dock}</body></html>`;
const rowHtml = ([k, n, pts, w, best], i, me = false) => {
  const t = tierOf(pts);
  return `<div class="row${me ? ' me' : ''}"><span class="pos">${i}</span>${crew(k, 68)}<div class="tx"><div class="n">${n}${me ? '<span class="you">YOU</span>' : ''}</div><div class="s"><span style="color:${t.css}">${t.name.toUpperCase()}</span> · ${w}W · ×${best}</div></div>${emb(t.key, 56)}<span class="pts">${pts}</span></div>`;
};
const meRow = rowHtml([ME.avatar, ME.name, ME.rating, ME.wins, ME.best], ME.world, true);
const formChips = FORM.map((v) => `<b class="${v > 0 ? 'p' : 'n'}">${v > 0 ? '+' : '−'}${Math.abs(v)}</b>`).join('');

// ================================================================ A: EMBLEM STAGE
const A = page('Ranks - A Emblem stage', `
.top{display:flex;align-items:flex-end;justify-content:space-between;padding:10px 18px 0}
.top .wm{font-size:40px}
.top .wr{text-align:right}.top .wr b{display:block;font:700 26px/1 'Bahnschrift Condensed',sans-serif;margin-top:5px}.top .wr b em{font-style:normal;color:#3ad9ff;font-size:.6em;margin-right:2px}
.stage{position:relative;height:338px;margin-top:4px;display:flex;flex-direction:column;align-items:center}
.stage::before{content:'';position:absolute;left:50%;top:22px;width:330px;height:330px;transform:translateX(-50%);border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,${M1} 34%,transparent),transparent 62%)}
.rings{position:absolute;left:50%;top:40px;transform:translateX(-50%);width:230px;height:230px}
.rings i{position:absolute;inset:0;border-radius:50%;border:1px solid color-mix(in srgb,${M1} 30%,transparent)}
.rings i:nth-child(2){inset:-26px;border-style:dashed;opacity:.6}
.rings i:nth-child(3){inset:-54px;opacity:.25}
.stage .big{position:relative;width:206px;height:206px;margin-top:22px;filter:drop-shadow(0 18px 26px rgba(0,0,0,.7)) drop-shadow(0 0 30px color-mix(in srgb,${M1} 45%,transparent))}
.stage .wm{font-size:64px;margin-top:-6px}
.stage .pts{margin-top:8px;font:600 12px Consolas,monospace;letter-spacing:.2em;color:#9aa6b6}.stage .pts b{font:700 22px 'Bahnschrift Condensed',sans-serif;color:#fff;letter-spacing:0;margin-right:4px}
.prog{margin:2px 22px 0;display:flex;align-items:center;gap:10px}
.prog .emb{width:34px;height:34px}
.prog .bar{flex:1;position:relative;height:12px;border-radius:6px;background:#0b0e13;box-shadow:inset 0 2px 4px rgba(0,0,0,.7),0 1px 0 rgba(255,255,255,.05)}
.prog .bar s{position:absolute;left:0;top:0;bottom:0;width:${(PROG * 100).toFixed(1)}%;border-radius:6px;background:linear-gradient(180deg,${M0},${M1} 55%,${M2});box-shadow:0 0 12px color-mix(in srgb,${M1} 60%,transparent)}
.prog .bar s::after{content:'';position:absolute;right:-3px;top:-4px;width:6px;height:20px;border-radius:3px;background:#fff;box-shadow:0 0 10px #fff}
.prog .bar u{position:absolute;top:3px;bottom:3px;width:1px;background:rgba(255,255,255,.12)}
.nx{display:flex;justify-content:space-between;margin:8px 22px 0;font:600 10px Consolas,monospace;letter-spacing:.16em;color:#4c5665}
.nx b{color:${NEXT ? NEXT.css : '#fff'}}
.track{position:relative;display:flex;justify-content:space-between;align-items:center;margin:22px 18px 0;padding:0 4px}
.track::before{content:'';position:absolute;left:20px;right:20px;top:50%;height:2px;background:#1c2530}
.track::after{content:'';position:absolute;left:20px;width:${(RANKS.indexOf(R) / (RANKS.length - 1)) * 92}%;top:50%;height:2px;background:linear-gradient(90deg,#3ad9ff,${M1});box-shadow:0 0 8px ${M1}}
.track .tk{position:relative;z-index:1;width:40px;height:40px;display:grid;place-items:center;border-radius:12px;background:#0d1116;box-shadow:0 0 0 1px #1f2731}
.track .tk .emb{width:32px;height:32px}
.track .tk.lock .emb{filter:grayscale(1) brightness(.45)}
.track .tk.now{width:50px;height:50px;box-shadow:0 0 0 2px ${M1},0 0 18px color-mix(in srgb,${M1} 50%,transparent)}
.track .tk.now .emb{width:42px;height:42px}
.board{position:relative;margin:20px 16px 0;padding:1px;background:linear-gradient(170deg,#3a4656,#1a2029 30%,#141a22)}
.board .in{background:linear-gradient(180deg,#121820,#0b0f14)}
.board .hd{display:flex;align-items:center;gap:10px;padding:12px}
.board .hd .seg{flex:1}
`, `
<div class="top"><div><div class="kick"><i></i>Ranked ladder</div><span class="wm" data-t="Ranks">Ranks</span></div>
  <div class="wr"><span class="lbl">World</span><b><em>#</em>${ME.world}</b></div></div>
<div class="stage">
  <div class="rings"><i></i><i></i><i></i></div>
  ${emb(R.key, 206, 'big')}
  <span class="wm metal" data-t="${R.name}">${R.name}</span>
  <div class="pts"><b>${ME.rating}</b>PTS · ${ME.wins}W ${ME.losses}L</div>
</div>
<div class="prog">${emb(R.key, 68)}<div class="bar"><s></s><u style="left:25%"></u><u style="left:50%"></u><u style="left:75%"></u></div>${emb(NEXT.key, 68)}</div>
<div class="nx"><span>${R.min} PTS</span><span><b>${TO_NEXT}</b> TO ${NEXT.name.toUpperCase()}</span><span>${NEXT.min} PTS</span></div>
<div class="track">${RANKS.map((r, i) => `<span class="tk ${r === R ? 'now' : i > RANKS.indexOf(R) ? 'lock' : ''}">${emb(r.key, 84)}</span>`).join('')}</div>
<div class="board cut"><div class="in cut">
  <div class="hd"><div class="seg"><span class="on">WORLD</span><span>FRIENDS</span></div></div>
  ${BOARD.slice(0, 3).map((b, i) => rowHtml(b, i + 1)).join('')}
  ${meRow}
</div></div>
`);

// ================================================================ B: THE CLIMB
const span = (r, i) => (RANKS[i + 1] ? RANKS[i + 1].min - r.min : 600);
const B = page('Ranks - B The climb', `
.top{padding:10px 18px 0}
.top .wm{font-size:48px}
.top p{margin-top:8px;font-size:14px;color:#7d8899}
.climb{position:relative;margin:16px 16px 0;padding:1px;background:linear-gradient(170deg,${M1},color-mix(in srgb,${M1} 30%,#1a2029) 16%,#1a2029 40%,#141a22)}
.climb .in{position:relative;padding:14px 14px 14px 64px;background:radial-gradient(100% 50% at 0% 62%,color-mix(in srgb,${M1} 14%,transparent),transparent 70%),linear-gradient(180deg,#131922,#0b0f14)}
.rail{position:absolute;left:32px;top:30px;bottom:30px;width:4px;border-radius:2px;background:#1a222c}
.rail s{position:absolute;left:0;right:0;bottom:0;border-radius:2px;background:linear-gradient(0deg,#8a96a6,#b0784c 22%,#9fadbd 40%,${M1});box-shadow:0 0 10px color-mix(in srgb,${M1} 70%,transparent)}
.tier{position:relative;display:flex;align-items:center;gap:12px;height:56px}
.tier .emb{width:44px;height:44px}
.tier .nm{flex:1;font:700 20px/1 'Bahnschrift Condensed',sans-serif;text-transform:uppercase;letter-spacing:.01em}
.tier .mn{font:600 11px Consolas,monospace;letter-spacing:.12em;color:#4c5665}
.tier.lock .emb{filter:grayscale(1) brightness(.4)}.tier.lock .nm{color:#3b4552}
.tier.done .nm{color:#7d8899}.tier.done .emb{opacity:.85}
.tier::before{content:'';position:absolute;left:-36px;top:50%;width:12px;height:12px;margin-top:-6px;border-radius:50%;background:#0b0f14;box-shadow:0 0 0 2px #2b3542}
.tier.done::before{background:#9fadbd;box-shadow:0 0 0 2px #0b0f14}
.tier.now{height:92px;margin:4px -6px;padding:0 10px;border-radius:12px;background:linear-gradient(90deg,color-mix(in srgb,${M1} 22%,transparent),color-mix(in srgb,${M1} 4%,transparent));box-shadow:inset 0 0 0 1px color-mix(in srgb,${M1} 45%,transparent)}
.tier.now::before{left:-30px;background:${M1};box-shadow:0 0 0 3px #0b0f14,0 0 14px ${M1}}
.tier.now .emb{width:70px;height:70px;filter:drop-shadow(0 0 14px color-mix(in srgb,${M1} 60%,transparent))}
.tier.now .nm{font-size:0}
.tier.now .wm{font-size:40px}
.tier.now .nm small{display:block;margin-top:6px;font:600 11px Consolas,monospace;letter-spacing:.14em;color:#9aa6b6}
.tier.now .nm small b{color:#fff;font:700 18px 'Bahnschrift Condensed',sans-serif;letter-spacing:0;margin-right:3px}
.mk{position:absolute;left:-50px;width:44px;height:44px;border-radius:50%;box-shadow:0 0 0 2px #0b0f14,0 0 0 4px #3ad9ff,0 0 18px rgba(58,217,255,.6)}
.next{position:absolute;left:-46px;font:600 9px Consolas,monospace;letter-spacing:.1em;color:${NEXT.css};white-space:nowrap}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:14px 16px 0}
.stats div{padding:10px 10px 9px;background:#0d1116;box-shadow:inset 0 0 0 1px #1c232d}
.stats b{display:block;margin-top:6px;font:700 24px/1 'Bahnschrift Condensed',sans-serif}
.stats b em{font-style:normal;color:#3ad9ff;font-size:.6em}
.peek{margin:14px 16px 0;display:flex;align-items:center;justify-content:space-between}
`, `
<div class="top"><div class="kick"><i></i>Ranked ladder</div><span class="wm" data-t="Ranks">Ranks</span><p>Finish well in ranked matches to climb.</p></div>
<div class="climb cut"><div class="in cut">
  <div class="rail"><s style="height:${(((RANKS.indexOf(R) + PROG) / (RANKS.length - 1)) * 100 + 4).toFixed(1)}%"></s></div>
  ${[...RANKS].reverse().map((r) => {
    const i = RANKS.indexOf(r);
    const cur = RANKS.indexOf(R);
    const st = i === cur ? 'now' : i < cur ? 'done' : 'lock';
    if (st === 'now') {
      return `<div class="tier now">${crew(ME.avatar, 88, 'mk')}<span class="next" style="top:-16px">▲ ${TO_NEXT} TO ${NEXT.name.toUpperCase()}</span>${emb(r.key, 140)}<div class="nm"><span class="wm metal" data-t="${r.name}">${r.name}</span><small><b>${ME.rating}</b>PTS · ${Math.round(PROG * 100)}% THROUGH</small></div><span class="mn">${r.min}+</span></div>`;
    }
    return `<div class="tier ${st}">${emb(r.key, 88)}<span class="nm">${r.name}</span><span class="mn">${r.min}+</span></div>`;
  }).join('')}
</div></div>
<div class="stats">
  <div><span class="lbl">Wins</span><b>${ME.wins}</b></div>
  <div><span class="lbl">Win %</span><b>${Math.round((ME.wins / (ME.wins + ME.losses)) * 100)}<em>%</em></b></div>
  <div><span class="lbl">Best</span><b><em>×</em>${ME.best}</b></div>
  <div><span class="lbl">World</span><b><em>#</em>${ME.world}</b></div>
</div>
<div class="peek"><span class="lbl" style="color:#7d8899">Standings</span><div class="seg" style="width:190px"><span class="on">WORLD</span><span>FRIENDS</span></div></div><div style="margin:10px 16px 0;background:#0b0f14;box-shadow:inset 0 0 0 1px #1a212b">${rowHtml(BOARD[0],1)}${meRow}</div>
`);

// ================================================================ C: RANK CARD + PODIUM
const pod = [BOARD[1], BOARD[0], BOARD[2]];
const C = page('Ranks - C Rank card', `
.top{display:flex;align-items:flex-end;justify-content:space-between;padding:10px 18px 0}
.top .wm{font-size:44px}
.card{position:relative;margin:14px 16px 0;padding:1px;background:linear-gradient(150deg,${M0},${M1} 18%,color-mix(in srgb,${M1} 25%,#1a2029) 45%,#1a2029 70%,color-mix(in srgb,${M1} 40%,#1a2029))}
.card .in{position:relative;overflow:hidden;padding:14px 16px 14px;background:radial-gradient(90% 90% at 0% 0%,color-mix(in srgb,${M1} 26%,transparent),transparent 60%),linear-gradient(180deg,#141a23,#0b0f14)}
.card .in::after{content:'';position:absolute;right:-40px;top:-60px;width:220px;height:220px;background:repeating-linear-gradient(135deg,rgba(255,255,255,.035) 0 2px,transparent 2px 9px);transform:rotate(8deg)}
.card .who{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;color:#cfd6e0}
.card .who .av{width:26px;height:26px;box-shadow:0 0 0 2px #3ad9ff}
.card .main{display:flex;align-items:center;gap:6px;margin-top:6px}
.card .big{width:132px;height:132px;margin-left:-14px;filter:drop-shadow(0 12px 18px rgba(0,0,0,.7)) drop-shadow(0 0 22px color-mix(in srgb,${M1} 45%,transparent))}
.card .wm{font-size:58px}
.card .pts{margin-top:8px;font:600 11px Consolas,monospace;letter-spacing:.18em;color:#9aa6b6}.card .pts b{font:700 24px 'Bahnschrift Condensed',sans-serif;color:#fff;letter-spacing:0;margin-right:4px}
.card .bar{position:relative;height:8px;margin-top:6px;border-radius:4px;background:#0b0e13;box-shadow:inset 0 2px 4px rgba(0,0,0,.7)}
.card .bar s{position:absolute;left:0;top:0;bottom:0;width:${(PROG * 100).toFixed(1)}%;border-radius:4px;background:linear-gradient(90deg,${M2},${M1},${M0});box-shadow:0 0 10px ${M1}}
.card .nx{display:flex;align-items:center;justify-content:space-between;margin-top:7px;font:600 10px Consolas,monospace;letter-spacing:.14em;color:#4c5665}
.card .nx span{display:flex;align-items:center;gap:6px}.card .nx .emb{width:20px;height:20px}.card .nx b{color:${NEXT.css}}
.card .foot{display:grid;grid-template-columns:auto auto 1fr;gap:18px;margin-top:12px;padding-top:12px;border-top:1px solid rgba(255,255,255,.06)}
.card .foot b{display:block;margin-top:5px;font:700 20px/1 'Bahnschrift Condensed',sans-serif}.card .foot b em{font-style:normal;color:#3ad9ff;font-size:.62em}
.form{display:flex;gap:4px;margin-top:5px}
.form b{flex:1;height:20px;display:grid!important;place-items:center;border-radius:5px;font:700 11px Consolas,monospace!important;margin:0!important}
.form b.p{color:#5df08a;background:rgba(93,240,138,.12);box-shadow:inset 0 0 0 1px rgba(93,240,138,.3)}
.form b.n{color:#ff5470;background:rgba(255,84,112,.1);box-shadow:inset 0 0 0 1px rgba(255,84,112,.28)}
.podium{display:grid;grid-template-columns:1fr 1.12fr 1fr;align-items:end;gap:8px;margin:12px 16px 0}
.pd{display:flex;flex-direction:column;align-items:center;text-align:center}
.pd .av{width:52px;height:52px;box-shadow:0 0 0 2px #0b0f14,0 0 0 3.5px var(--c)}
.pd.first .av{width:66px;height:66px}
.pd .nm{margin-top:6px;font-size:12.5px;font-weight:600;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pd .st{position:relative;width:100%;margin-top:8px;padding:0 0 5px}
.pd .st::before{content:'';position:absolute;inset:5px 0 0;background:linear-gradient(180deg,color-mix(in srgb,var(--c) 45%,#10151c),#080a0d);clip-path:polygon(10px 0,100% 0,100% 100%,0 100%,0 10px)}
.pd .st .f{position:relative;height:var(--h);display:flex;flex-direction:column;align-items:center;justify-content:flex-start;padding-top:8px;background:radial-gradient(100% 70% at 50% 0%,color-mix(in srgb,var(--c) 30%,transparent),transparent 70%),linear-gradient(180deg,#1a212b,#10151c);box-shadow:inset 0 1px 0 rgba(255,255,255,.08),inset 0 0 0 1px color-mix(in srgb,var(--c) 40%,transparent);clip-path:polygon(10px 0,100% 0,100% 100%,0 100%,0 10px)}
.pd .st .no{font:700 28px/1 'Bahnschrift Condensed',sans-serif;color:var(--c)}
.pd .st .emb{width:30px;height:30px;margin-top:4px}
.pd .st .p{margin-top:3px;font:600 11px Consolas,monospace;color:#cfd6e0}
.list{margin:12px 16px 0;background:#0b0f14;box-shadow:inset 0 0 0 1px #1a212b}
.tabs{display:flex;align-items:center;justify-content:space-between;margin:16px 16px 0}
.tabs .seg{width:200px}
`, `
<div class="top"><div><div class="kick"><i></i>Ranked ladder</div><span class="wm" data-t="Ranks">Ranks</span></div></div>
<div class="card cut"><div class="in cut">
  <div class="who">${crew(ME.avatar, 52)}${ME.name}<span style="margin-left:auto" class="lbl">World <b style="color:#e8edf4;font:700 16px 'Bahnschrift Condensed',sans-serif;letter-spacing:0">#${ME.world}</b></span></div>
  <div class="main">${emb(R.key, 132, 'big')}<div style="flex:1;min-width:0"><span class="wm metal" data-t="${R.name}">${R.name}</span><div class="pts"><b>${ME.rating}</b>PTS</div></div></div>
  <div class="bar"><s></s></div>
  <div class="nx"><span>${R.min}</span><span><b>${TO_NEXT}</b>&nbsp;TO ${emb(NEXT.key, 40)}${NEXT.name.toUpperCase()}</span></div>
  <div class="foot">
    <div><span class="lbl">Record</span><b>${ME.wins}<em>W</em> ${ME.losses}<em>L</em></b></div>
    <div><span class="lbl">Best</span><b><em>×</em>${ME.best}</b></div>
    <div><span class="lbl">Last 6</span><div class="form">${formChips}</div></div>
  </div>
</div></div>
<div class="tabs"><span class="lbl" style="color:#7d8899">Top of the world</span><div class="seg"><span class="on">WORLD</span><span>FRIENDS</span></div></div>
<div class="podium">${pod.map((b, i) => {
  const place = [2, 1, 3][i];
  const c = ['#c9d3de', '#ffd23a', '#d08b52'][i];
  const t = tierOf(b[2]);
  return `<div class="pd${place === 1 ? ' first' : ''}" style="--c:${c};--h:${[100, 122, 88][i]}px">${crew(b[0], 132)}<div class="nm">${b[1]}</div><div class="st"><div class="f"><span class="no">${place}</span>${emb(t.key, 60)}<span class="p">${b[2]}</span></div></div></div>`;
}).join('')}</div>
<div class="list">${BOARD.slice(3, 4).map((b, i) => rowHtml(b, i + 4)).join('')}${meRow}</div>
`);

const SHEETS = [['A-emblem-stage', A], ['B-the-climb', B], ['C-rank-card', C]];
for (const [n, h] of SHEETS) fs.writeFileSync(path.join(OUT, `ranks-${n}.html`), h);

const { puppeteer, CHROME } = require('../trailer/lib/deps');
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new' });
const p = await browser.newPage();
await p.setViewport({ width: 412, height: 915, deviceScaleFactor: 3 });
for (const [n, h] of SHEETS) {
  await p.setContent(h, { waitUntil: 'load' });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(OUT, `ranks-${n}.png`) });
}
const shots = SHEETS.map(([n]) => 'data:image/png;base64,' + fs.readFileSync(path.join(OUT, `ranks-${n}.png`)).toString('base64'));
const labels = [['A', 'Emblem stage', 'Your emblem is the hero, tiers on a track'], ['B', 'The climb', 'The whole ladder, you placed on it'], ['C', 'Rank card + podium', 'A collectible card, then the top three']];
await p.setViewport({ width: 1440, height: 1110, deviceScaleFactor: 2 });
await p.setContent(`<body style="margin:0;background:#05070a;font-family:'Segoe UI',sans-serif;color:#e8edf4;display:flex;gap:48px;justify-content:center;padding:44px 0 0">${shots.map((s, i) => `<div><div style="font:600 13px Consolas;letter-spacing:.24em;color:#3ad9ff">VERSION ${labels[i][0]}</div><div style="font-size:26px;font-weight:600;margin:4px 0 2px">${labels[i][1]}</div><div style="font-size:14px;color:#7d8899;margin-bottom:16px">${labels[i][2]}</div><img src="${s}" style="width:412px;height:915px;border-radius:28px;box-shadow:0 0 0 1px #1f2731,0 30px 80px rgba(0,0,0,.6)"></div>`).join('')}</body>`, { waitUntil: 'load' });
await p.screenshot({ path: path.join(OUT, '_overview.png') });
await browser.close();
console.log('done', OUT);
