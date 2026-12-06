// Plays many seeded games with the real engine and keeps the most spectacular positions.
//   node find.mjs   -> build/positions.json
import fs from 'node:fs';
import { GameEngine } from '../src/game/GameEngine.ts';

let seed = 1;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const COL = [0x3ad9ff, 0xff3355, 0x5df08a, 0xffb020, 0xa878ff, 0x18e0c0, 0xff5cc0, 0xff7a2f, 0x4d7cff, 0xc6f23a];
const LIGHT = [0xc2f2ff, 0xffb3c0, 0xc6ffd8, 0xffe0a3, 0xdccaff, 0xb4fff2, 0xffc2e8, 0xffcaa8, 0xc4d4ff, 0xedffb8];
const mk = (n) => Array.from({ length: n }, (_, i) => ({ id: i, name: `Player ${i + 1}`, color: COL[i], colorLight: LIGHT[i], isAlive: true }));
const clone = (e, n) => { const c = new GameEngine({ rows: e.rows, cols: e.cols, players: mk(n) }); c.loadSnapshot(JSON.parse(JSON.stringify(e.getSnapshot()))); return c; };

/** Quiet play: avoid setting anything off, so the board charges up before someone lights it. */
function quiet(e) {
  const p = e.currentPlayer().id;
  const moves = e.legalMoves();
  const safe = moves.filter((m) => { const c = e.getCell(m.row, m.col); return c.orbs + 1 < e.criticalMass(m.row, m.col); });
  const pool = safe.length ? safe : moves;
  return pool[Math.floor(rnd() * pool.length)];
}

function search(rows, cols, n, games, score) {
  let best = null;
  for (let g = 0; g < games; g++) {
    seed = g * 7919 + rows * 31 + n;
    const e = new GameEngine({ rows, cols, players: mk(n) });
    for (let t = 0; t < 400 && !e.gameOver; t++) {
      const pl = e.currentPlayer().id;
      const filled = e.grid.flat().filter((c) => c.orbs > 0).length / (rows * cols);
      if (filled > 0.55) {
        for (const m of e.legalMoves()) {
          const c = e.getCell(m.row, m.col);
          if (c.orbs + 1 < e.criticalMass(m.row, m.col)) continue;
          const snap = JSON.parse(JSON.stringify(e.getSnapshot()));
          const r = clone(e, n).applyMove(m.row, m.col);
          const cells = r.events.filter((x) => x.type === 'explode').length;
          const s = score({ r, cells, filled, player: pl, snap, m });
          if (!best || s > best.s) best = { s, snap, move: m, chain: r.chain, captured: r.captured, cells, over: r.gameOver, winner: r.winner, player: pl, rows, cols, n };
        }
      }
      const m = quiet(e);
      e.applyMove(m.row, m.col);
    }
  }
  console.log(rows, cols, n, 'chain', best.chain, 'captured', best.captured, 'explosions', best.cells, 'over', best.over, 'player', best.player);
  return best;
}

const share = (snap, n) => { const c = Array(n).fill(0); let t = 0; for (const x of snap.grid.flat()) if (x.orbs > 0) { c[x.owner]++; t++; } return Math.min(...c) / t * n; };
const inner = (m, r, c) => (m.row > 1 && m.row < r - 2 && m.col > 0 && m.col < c - 1 ? 1 : 0);
const out = JSON.parse(fs.readFileSync('build/positions.json'));
out.hook = search(11, 6, 4, 1500, ({ r, player, snap, m }) => (r.gameOver ? 60 : 0) + r.captured * 0.8 + share(snap, 4) * 45 + inner(m, 11, 6) * 10 - Math.abs(r.chain - 12) * 2 + (player === 0 ? 14 : 0));
out.final = search(11, 6, 6, 1200, ({ r, player, snap, m }) => (r.gameOver ? 60 : 0) + r.captured * 0.8 + share(snap, 6) * 40 + inner(m, 11, 6) * 8 - Math.abs(r.chain - 10) * 2 + (player === 0 ? 14 : 0));
fs.writeFileSync('build/positions.json', JSON.stringify(out));
