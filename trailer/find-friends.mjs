// A four-player match moment: Shade, Zorp and Astro each move, then Volt lights the whole board.
import fs from 'node:fs';
import { GameEngine } from '../src/game/GameEngine.ts';
let seed = 1;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const COL = [0x3ad9ff, 0xff3355, 0x5df08a, 0xffb020], LIGHT = [0xc2f2ff, 0xffb3c0, 0xc6ffd8, 0xffe0a3];
const mk = () => [0, 1, 2, 3].map((i) => ({ id: i, name: ['Volt', 'Shade', 'Zorp', 'Astro'][i], color: COL[i], colorLight: LIGHT[i], isAlive: true }));
let best = null;
for (let g = 0; g < 1600; g++) {
  seed = g * 104729 + 99;
  const e = new GameEngine({ rows: 11, cols: 6, players: mk() });
  const hist = [];
  for (let t = 0; t < 260 && !e.gameOver; t++) {
    const filled = e.grid.flat().filter((c) => c.orbs > 0).length / 66;
    if (filled > 0.6 && e.currentPlayer().id === 0 && hist.length > 3) {
      const h = hist.slice(-3);
      // the three before it must be quiet, and Astro's must leave a primed cell
      const ok = h.every((x) => x.chain === 0) && h.map((x) => x.player).join() === '1,2,3';
      const owners = [0, 1, 2, 3].map((p) => e.grid.flat().filter((c) => c.owner === p && c.orbs > 0).length);
      if (ok && Math.min(...owners) >= 8) {
        const a = h[2]; const ac = e.getCell(a.row, a.col);
        const primed = ac.owner === 3 && ac.orbs === e.criticalMass(a.row, a.col) - 1 && e.criticalMass(a.row, a.col) === 4;
        for (const m of e.legalMoves()) {
          const c = e.getCell(m.row, m.col);
          if (c.orbs + 1 < e.criticalMass(m.row, m.col)) continue;
          const snap = JSON.parse(JSON.stringify(e.getSnapshot()));
          const k = new GameEngine({ rows: 11, cols: 6, players: mk() });
          k.loadSnapshot(JSON.parse(JSON.stringify(snap)));
          const r = k.applyMove(m.row, m.col);
          const near = Math.abs(m.row - a.row) + Math.abs(m.col - a.col);
          const s = (primed ? 30 : 0) + (r.gameOver ? 25 : 0) + r.captured * 0.7 - Math.abs(r.chain - 11) * 1.5 - near * 3 + Math.min(...owners);
          if (!best || s > best.s) best = { s, snap: h[0].before, moves: [...h.map((x) => [x.row, x.col]), [m.row, m.col]], chain: r.chain, captured: r.captured, over: r.gameOver, primed, near, owners, rows: 11, cols: 6, n: 4 };
        }
      }
    }
    const ms = e.legalMoves();
    const safe = ms.filter((m) => { const c = e.getCell(m.row, m.col); return c.orbs + 1 < e.criticalMass(m.row, m.col); });
    const p = safe.length ? safe : ms;
    const m = p[Math.floor(rnd() * p.length)];
    const before = JSON.parse(JSON.stringify(e.getSnapshot()));
    const player = e.currentPlayer().id;
    const r = e.applyMove(m.row, m.col);
    hist.push({ ...m, player, before, chain: r.chain });
  }
}
console.log(best.chain, best.captured, best.over, best.primed, best.near, best.owners, JSON.stringify(best.moves));
const M = JSON.parse(fs.readFileSync('build/modes.json')); M.friends = best; fs.writeFileSync('build/modes.json', JSON.stringify(M));
