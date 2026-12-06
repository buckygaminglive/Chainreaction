// One lively position per game mode, plus a few extras.  -> build/modes.json
import fs from 'node:fs';
import { GameEngine } from '../src/game/GameEngine.ts';
import { layoutForMode } from '../src/game/cells.ts';

let seed = 1;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const COL = [0x3ad9ff, 0xff3355, 0x5df08a, 0xffb020, 0xa878ff, 0x18e0c0, 0xff5cc0, 0xff7a2f, 0x4d7cff, 0xc6f23a];
const LIGHT = [0xc2f2ff, 0xffb3c0, 0xc6ffd8, 0xffe0a3, 0xdccaff, 0xb4fff2, 0xffc2e8, 0xffcaa8, 0xc4d4ff, 0xedffb8];
const TEAM = [0, 1, 5, 7];
const mk = (n, teams) => Array.from({ length: n }, (_, i) => ({ id: i, name: `Player ${i + 1}`, color: COL[teams ? TEAM[i] : i], colorLight: LIGHT[teams ? TEAM[i] : i], isAlive: true, ...(teams ? { team: i % 2 } : {}) }));

function pick(mode, n, want, rows = 11, cols = 6, games = 120, minFill = 0.45) {
  const teams = mode === 'team';
  const kinds = layoutForMode(mode, rows, cols, 4242, 3);
  let best = null;
  for (let g = 0; g < games; g++) {
    seed = g * 977 + mode.length * 101 + n;
    const e = new GameEngine({ rows, cols, players: mk(n, teams), kinds });
    for (let t = 0; t < 300 && !e.gameOver; t++) {
      const cells = e.grid.flat();
      const filled = cells.filter((c) => c.orbs > 0).length / cells.length;
      if (filled > minFill && e.currentPlayer().id === 0) {
        for (const m of e.legalMoves()) {
          const c = e.getCell(m.row, m.col);
          if (c.orbs + 1 < e.criticalMass(m.row, m.col)) continue;
          const snap = JSON.parse(JSON.stringify(e.getSnapshot()));
          const k = new GameEngine({ rows, cols, players: mk(n, teams), kinds });
          k.loadSnapshot(JSON.parse(JSON.stringify(snap)));
          const r = k.applyMove(m.row, m.col);
          const s = -Math.abs(r.chain - want) * 3 + r.captured * 0.5 - (r.gameOver ? 30 : 0);
          if (!best || s > best.s) best = { s, snap, move: m, chain: r.chain, captured: r.captured, rows, cols, n, mode, kinds };
        }
      }
      const moves = e.legalMoves();
      const safe = moves.filter((m) => { const c = e.getCell(m.row, m.col); return c.orbs + 1 < e.criticalMass(m.row, m.col); });
      const pool = safe.length ? safe : moves;
      const m = pool[Math.floor(rnd() * pool.length)];
      e.applyMove(m.row, m.col);
    }
  }
  console.log(mode, n, 'chain', best?.chain, 'captured', best?.captured);
  return best;
}
const out = {
  classic: pick('classic', 2, 6), blitz: pick('blitz', 2, 6), chaos: pick('chaos', 3, 6), power: pick('power', 2, 6),
  team: pick('team', 4, 6), tournament: pick('tournament', 3, 6), survival: pick('survival', 2, 6),
  nova: pick('classic', 2, 9), ten: pick('classic', 10, 8, 14, 8, 150, 0.6), champ: pick('classic', 3, 5, 9, 5),
};
fs.writeFileSync('build/modes.json', JSON.stringify(out));
