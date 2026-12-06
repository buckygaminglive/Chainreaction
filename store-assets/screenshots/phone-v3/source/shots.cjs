// Real-game captures for the Play Store phone screenshots, at 390x844 CSS x3 (1170x2532).
//   node shots.cjs <scene> [...]   scenes: home ranks daily profile online classic chaos intro victory
const path = require('path'), fs = require('fs');
const T = 'J:/BHAVESH GAIKWAD/DEVLOPER/1 Year - 12 Tools/Buckyislive Vibe coding series/Chain Reaction Remaster/trailer';
const { puppeteer, CHROME } = require(T + '/lib/deps'); const vtShim = require(T + '/lib/vt-shim');
const OUT = path.join(__dirname, 'raw'); fs.mkdirSync(OUT, { recursive: true });
const DT = 1000 / 60, sleep = ms => new Promise(r => setTimeout(r, ms));
const W = 412, H = 915, DPR = 3;


// A believable mid-season player, served to the app's own screens.
const NOW = 1795600000000;
const ME = { id: 'demo-player', name: 'Volt', friendCode: 'VX7K2Q', rating: 1240, wins: 86, losses: 41, matches: 127, bestChain: 38, avatar: 'volt' };
const BOARD = [
  ['ChainKing', 2310, 'shade', 412, 61], ['NovaBlast', 1985, 'neko', 355, 54], ['FissionFox', 1720, 'kit', 301, 47],
  ['Zorp', 1560, 'zorp', 266, 44], ['Volt', 1240, 'volt', 127, 38], ['OrbitAce', 1180, 'astro', 190, 36],
  ['DocReactor', 1050, 'doc', 150, 33], ['BeatDrop', 940, 'beat', 133, 29], ['CapCascade', 720, 'cap', 98, 27],
].map(([name, rating, avatar, matches, bestChain], i) => ({ id: name === 'Volt' ? ME.id : 'p' + i, name, rating, wins: Math.round(matches * 0.62), matches, bestChain, avatar }));
const HISTORY = [
  [true, 'ChainKing', 'shade', 24, 31, 1, 2], [true, 'OrbitAce', 'astro', 18, 22, 1, 4], [false, 'NovaBlast', 'neko', -12, 17, 2, 2],
  [true, 'BeatDrop', 'beat', 15, 26, 1, 2], [true, 'DocReactor', 'doc', 21, 38, 1, 3],
].map(([won, opponent, opponentAvatar, delta, bestChain, place, players], i) => ({ at: NOW - (i + 1) * 3.6e6 * 5, won, opponent, opponentAvatar, delta, rating: ME.rating - i * 15, bestChain, place, players }));
const API = {
  me: { player: ME }, register: { player: ME, secret: 'demo' }, history: { matches: HISTORY },
  leaderboard: { rows: BOARD }, friends: { rows: BOARD.filter(r => ['NovaBlast', 'Zorp', 'Volt', 'OrbitAce', 'BeatDrop'].includes(r.name)) },
  invites: { invites: [] },
};
async function demo(p) {
  await p.setRequestInterception(true);
  p.on('request', req => {
    const m = req.url().match(/\/api\/player\/([a-zA-Z]+)/);
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS' };
    if (m && req.method() === 'OPTIONS') return req.respond({ status: 204, headers: cors });
    if (m && API[m[1]]) return req.respond({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(API[m[1]]) });
    req.continue();
  });
  await p.evaluateOnNewDocument(() => {
    localStorage.setItem('reacton.account.v1', JSON.stringify({ id: 'demo-player', secret: 'demo' }));
    localStorage.setItem('reacton.stats.v1', JSON.stringify({ matches: 128, wins: 79, bestChain: 38, bestCapture: 31 }));
    const today = 329, days = {};
    for (let d = today - 6; d < today; d++) days[d] = { tries: [5, 6, 6], best: 6, done: true };
    localStorage.setItem('fissile.daily.v1', JSON.stringify({ days, streak: 12, lastDone: today - 1, played: 31, perfect: 11 }));
  });
}

async function open(b, prefs) {
  const p = await b.newPage(); await p.setViewport({ width: W, height: H, deviceScaleFactor: DPR, isMobile: true, hasTouch: true });
  await demo(p);
  const errs = []; p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.text().startsWith('[[')) console.log('PAGE', m.text().slice(0, 400)); }); p._errs = errs;
  await p.evaluateOnNewDocument(vtShim, 1795600000000);
  await p.evaluateOnNewDocument((prefs) => {
    let s = 777; Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    localStorage.setItem('fissile.graphics.v1', JSON.stringify({ preset: 'ultra', fps: 0, showFps: false, autoTier: 'ultra', cellColor: true }));
    localStorage.setItem('reacton.prefs.v1', JSON.stringify(Object.assign({ names: ['Volt', 'Shade'], players: 2, mode: 'classic', boardSize: 'small', motion: 'full' }, prefs)));
    localStorage.setItem('fissile.nova.games', '9'); localStorage.setItem('fissile.nova.welcomed', '1');
  }, prefs || {});
  await p.goto('http://localhost:5174/', { waitUntil: 'load' });
  await p.addStyleTag({ content: '.mi-skip{opacity:0!important}' });
  p.run = async ms => { for (let t = 0; t < ms; t += DT) { await p.evaluate(dt => __vt.advance(dt), DT); await sleep(2); } };
  await p.run(3000);
  await p.evaluate(() => [...document.querySelectorAll('button')].filter(b => /Maybe later|Not now|Skip/.test(b.textContent.trim())).forEach(b => b.click()));
  await p.run(600);
  return p;
}
const shot = (p, name) => p.screenshot({ path: path.join(OUT, name + '.png') });

async function startLocal(p, skipIntro = true) {
  await p.evaluate(() => document.querySelector('#play-btn').click()); await p.run(500);
  await p.evaluate(() => document.querySelector('#setup-start-btn').click()); await p.run(1200);
  if (skipIntro) { await p.evaluate(() => document.querySelector('.mi-skip')?.click()); await p.run(2500); }
}

// Plays quiet moves (no explosions) until the board is busy, so the big one has something to burn through.
async function buildUp(p, turns, stack = 0.65) {
  for (let i = 0; i < turns; i++) {
    const before = await p.evaluate(() => JSON.stringify(__debug.engine.getSnapshot().cells || __debug.engine.getSnapshot()));
    const mv = await p.evaluate((stack) => {
      const e = __debug.engine; const me = e.currentPlayer().id;
      const quiet = e.legalMoves().filter(({ row, col }) => { const c = e.getCell(row, col); return c.orbs + 1 < e.criticalMass(row, col); });
      const mine = quiet.filter(({ row, col }) => e.getCell(row, col).owner === me);
      const pool = mine.length && Math.random() < stack ? mine : (quiet.length ? quiet : e.legalMoves());
      return pool[Math.floor(Math.random() * pool.length)];
    }, stack);
    if (!mv) break;
    await p.evaluate(m => { __debug.onCellTapLocal(m.row, m.col); }, mv);
    for (let k = 0; k < 20; k++) { await p.run(150); const after = await p.evaluate(() => JSON.stringify(__debug.engine.getSnapshot().cells || __debug.engine.getSnapshot())); if (after !== before) break; }
    await p.run(350);
  }
}
// The legal move with the longest reaction that does not end the game.
async function bestChain(p) {
  return p.evaluate(() => {
    const e = __debug.engine; let best = null; const dbg = [];
    for (const m of e.legalMoves()) {
      const c = new e.constructor({ rows: e.rows, cols: e.cols, players: e.players.map(x => ({ ...x })), kinds: e.kinds });
      c.loadSnapshot(JSON.parse(JSON.stringify(e.getSnapshot())));
      const r = c.applyMove(m.row, m.col);
      const n = r.chain * 100 + r.captured; if (dbg.length < 3) dbg.push([m, r.chain, r.winner, c.aliveCount(), e.aliveCount(), e.getCell(m.row, m.col).orbs]);
      if (r.winner != null || c.aliveCount() < e.aliveCount()) continue;
      if (!best || n > best.n) best = { ...m, n };
    }
    console.log(JSON.stringify(dbg)); return best;
  });
}


const POS = JSON.parse(fs.readFileSync('J:/BHAVESH GAIKWAD/DEVLOPER/1 Year - 12 Tools/Buckyislive Vibe coding series/Chain Reaction Remaster/trailer/build/positions.json'));
const CREWN = ['Volt', 'Shade', 'Zorp', 'Astro', 'Neko', 'Kit'];
async function playPos(b, key, mode = 'classic', frames = 26, gap = 100) {
  const pos = POS[key]; const n = pos.snap.players.length;
  const p = await open(b, { names: CREWN.slice(0, n), players: n, mode, boardSize: 'medium' });
  await startLocal(p);
  const ok = await p.evaluate((snap, names) => {
    const e = __debug.engine; if (e.rows !== snap.rows && e.rows !== undefined && snap.rows && e.rows !== snap.rows) return 'size ' + e.rows + 'x' + e.cols;
    const s = JSON.parse(JSON.stringify(snap)); s.players.forEach((pl, i) => { pl.name = names[i]; });
    e.loadSnapshot(s); __debug.renderer.syncToEngine(); __debug.renderPills(); return 'ok ' + e.rows + 'x' + e.cols + ' cur ' + e.currentPlayer().name;
  }, pos.snap, CREWN);
  console.log(key, ok); await p.run(800);
  await shot(p, key + '-before');
  await p.evaluate(m => { __debug.onCellTapLocal(m.row, m.col); }, pos.move);
  for (let i = 0; i < frames; i++) { await p.run(gap); await shot(p, key + '-' + String(i).padStart(2, '0')); }
  return p;
}

const SCENES = {
  async chaos2(b) {
    const pos = POS.board;
    const p = await open(b, { names: ['Volt', 'Shade'], players: 2, mode: 'chaos', boardSize: 'medium' });
    await startLocal(p);
    console.log('chaos2', await p.evaluate((snap) => {
      const e = __debug.engine; const s = JSON.parse(JSON.stringify(snap)); s.players.forEach((pl, i) => { pl.name = ['Volt', 'Shade'][i]; });
      const seed = e.powers ? e.powers.seed : 7;
      e.loadSnapshot(s);
      e.powers = { seed, turnNo: 24, held: [[0, ['blackhole', 'freeze']], [1, ['shield', 'surge']]], effects: [], skips: [] };
      __debug.renderer.syncToEngine(); __debug.renderPills(); __debug.renderPowerBar();
      return e.rows + 'x' + e.cols + ' cur ' + e.currentPlayer().name + ' bh ' + e.powerTargets('blackhole').length;
    }, pos.snap));
    await p.run(800); await shot(p, 'chaos2-cards');
    await p.evaluate(() => document.querySelector('.power-card:not(.empty)')?.click()); await p.run(500);
    await shot(p, 'chaos2-aim');
    // Aim where the wipe hurts Shade most: the 3x3 with the most red orbs.
    const t = await p.evaluate(() => {
      const e = __debug.engine; let best = null;
      for (const c of e.powerTargets('blackhole')) { let n = 0; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { if (!e.inBounds(c.row + dr, c.col + dc)) continue; const x = e.getCell(c.row + dr, c.col + dc); if (x.owner === 1) n += x.orbs; else if (x.owner === 0) n -= x.orbs; }
        if (c.row < 2 || c.row > e.rows - 3 || c.col < 1 || c.col > e.cols - 2) continue; if (!best || n > best.n) best = { ...c, n }; }
      return best;
    });
    console.log('target', JSON.stringify(t));
    await p.evaluate(t => { __debug.onCellTapLocal(t.row, t.col); }, t); await p.run(500);
    await shot(p, 'chaos2-preview');
    await p.evaluate(t => { __debug.onCellTapLocal(t.row, t.col); }, t);
    for (let i = 0; i < 16; i++) { await p.run(110); await shot(p, 'chaos2-fire-' + String(i).padStart(2, '0')); }
    return p;
  },
  async hook(b) { return playPos(b, 'hook'); },
  async board(b) { return playPos(b, 'board'); },
  async chainpos(b) { return playPos(b, 'chain'); },
  async final(b) { return playPos(b, 'final', 'classic', 30, 120); },
  async home(b) { const p = await open(b); await shot(p, 'home'); return p; },
  async ranks(b) { const p = await open(b); await p.evaluate(() => document.querySelector('.tab[data-tab="ranks"]').click()); await p.run(900); await shot(p, 'ranks'); return p; },
  async daily(b) { const p = await open(b); await p.evaluate(() => document.querySelector('.tab[data-tab="daily"]').click()); await p.run(900); await shot(p, 'daily'); return p; },
  async profile(b) { const p = await open(b); await p.evaluate(() => document.querySelector('.tab[data-tab="profile"]').click()); await p.run(900); await shot(p, 'profile'); return p; },
  async online(b) { const p = await open(b); await p.evaluate(() => document.querySelector('.tab[data-tab="online"]').click()); await p.run(900); await shot(p, 'online'); return p; },
  async classic(b) {
    const p = await open(b, { names: ['Volt', 'Shade', 'Zorp'], players: 3, mode: 'classic', boardSize: 'small' });
    await startLocal(p); await buildUp(p, 48);
    const m = await bestChain(p); console.log('classic chain', JSON.stringify(m));
    await shot(p, 'classic-before');
    await p.evaluate(m => { __debug.onCellTapLocal(m.row, m.col); }, m);
    for (let i = 0; i < 22; i++) { await p.run(110); await shot(p, 'classic-' + String(i).padStart(2, '0')); }
    return p;
  },
  async chaos(b) {
    const p = await open(b, { names: ['Volt', 'Shade'], players: 2, mode: 'chaos', boardSize: 'small' });
    await startLocal(p); await buildUp(p, 34);
    // Hand the players their cards (they would earn them with chains of 5) and aim one.
    const info = await p.evaluate(() => {
      const e = __debug.engine; if (!e.powers) return 'no powers';
      const me = e.currentPlayer().id, other = e.players.find(x => x.id !== me).id;
      e.powers.held = [[me, ['blackhole', 'freeze']], [other, ['blackhole', 'shield']]];
      return 'me ' + me;
    });
    console.log('chaos', info);
    // One quiet move each way so the bar redraws for the current player.
    await buildUp(p, 1); await p.run(600);
    console.log('after', await p.evaluate(() => { const e = __debug.engine; return JSON.stringify({ cur: e.currentPlayer().id, held: e.powers.held, bh: e.powerTargets('blackhole').length, cards: document.querySelectorAll('.power-card:not(.empty)').length }); }));
    await shot(p, 'chaos-cards');
    await p.evaluate(() => document.querySelector('.power-card:not(.empty)')?.click()); await p.run(500);
    await shot(p, 'chaos-aim');
    const t = await p.evaluate(() => { const e = __debug.engine; const ts = e.powerTargets('blackhole'); return ts[Math.floor(ts.length / 2)]; });
    // Preview tap: the first tap on a target shows the 3x3, the second fires it.
    await p.evaluate(t => { __debug.onCellTapLocal(t.row, t.col); }, t); await p.run(500);
    await shot(p, 'chaos-preview');
    await p.evaluate(t => { __debug.onCellTapLocal(t.row, t.col); }, t);
    for (let i = 0; i < 14; i++) { await p.run(120); await shot(p, 'chaos-fire-' + String(i).padStart(2, '0')); }
    return p;
  },
  async intro(b) {
    const p = await open(b); await startLocal(p, false);
    for (let i = 0; i < 26; i++) { await p.run(250); await shot(p, 'intro-' + String(i).padStart(2, '0')); }
    return p;
  },
  async victory(b) {
    const p = await open(b); await startLocal(p); await p.run(1500);
    await p.evaluate(() => window.__fissileWin(0));
    for (let i = 0; i < 46; i++) { await p.run(500); await shot(p, 'victory-' + String(i).padStart(2, '0')); }
    return p;
  },
};

(async () => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 60000, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--hide-scrollbars'] });
  for (const s of process.argv.slice(2)) {
    const t0 = Date.now(); const p = await SCENES[s](b);
    console.log(s, 'done', ((Date.now() - t0) / 1000).toFixed(0) + 's', p._errs.slice(0, 4).join(' | ').slice(0, 400));
    await p.close();
  }
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
