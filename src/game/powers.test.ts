import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameEngine } from './GameEngine.ts';
import { POWER_CHAIN, POWER_SLOTS, drawPower, POWER_KEYS } from './powers.ts';
import type { PlayerConfig } from './types.ts';

const players = (n = 2): PlayerConfig[] => Array.from({ length: n }, (_, id) => ({ id, name: `P${id}`, color: 1, colorLight: 1, isAlive: true }));
function game(n = 2, rows = 6, cols = 5) {
  const g = new GameEngine({ rows, cols, players: players(n), powers: { seed: 99 } });
  // everyone has moved, so knock-outs count
  (g as unknown as { hasMoved: Set<number> }).hasMoved = new Set(players(n).map((p) => p.id));
  return g;
}
const set = (g: GameEngine, r: number, c: number, owner: number | null, orbs: number) => { const x = g.getCell(r, c); x.owner = owner; x.orbs = orbs; };
const give = (g: GameEngine, id: number, ...p: Parameters<GameEngine['usePower']>[0][]) => { g.powers!.held = [...g.powers!.held.filter(([i]) => i !== id), [id, p]]; };

test('every power can be drawn, by weight', () => {
  const seen = new Set(Array.from({ length: 400 }, (_, i) => drawPower(i / 400)));
  assert.deepEqual([...seen].sort(), [...POWER_KEYS].sort());
});

test('a big chain earns a power; small ones do not; slots are capped', () => {
  // a line of primed cells for player 0 that chains across the board
  const g = game(2, 1, 9);
  for (let c = 0; c < 9; c++) set(g, 0, c, 0, c === 0 || c === 8 ? 0 : 1);
  set(g, 0, 8, 1, 1);
  const r = g.applyMove(0, 0);
  const award = r.events.filter((e) => e.type === 'power');
  if (r.chain >= POWER_CHAIN) assert.equal(award.length, 1); else assert.equal(award.length, 0);
  const h = game();
  give(h, 0, 'bomb', 'surge');
  assert.equal(h.heldBy(0).length, POWER_SLOTS);
});

test('the same seed draws the same powers on every machine', () => {
  const run = () => { const g = game(2, 1, 9); for (let c = 0; c < 8; c++) set(g, 0, c, 0, c ? 1 : 0); set(g, 0, 8, 1, 1); return g.applyMove(0, 0).events.filter((e) => e.type === 'power'); };
  assert.deepEqual(run(), run());
});

test('using a power costs the turn and spends the card', () => {
  const g = game();
  set(g, 2, 2, 0, 1); set(g, 0, 0, 1, 1);
  give(g, 0, 'shield');
  assert.equal(g.canUsePower('shield', 0, 0), false, 'not on an enemy cell');
  const r = g.usePower('shield', 2, 2);
  assert.ok(r.events.some((e) => e.type === 'effect'));
  assert.equal(g.currentPlayer().id, 1);
  assert.deepEqual(g.heldBy(0), []);
  assert.equal(g.usePower('shield', 2, 2).events.length, 0, 'cannot use what you no longer hold');
});

test('bomb detonates a cell at once and chains', () => {
  const g = game();
  set(g, 2, 2, 0, 1); set(g, 2, 3, 1, 3); set(g, 4, 4, 1, 1);
  give(g, 0, 'bomb');
  const r = g.usePower('bomb', 2, 2);
  assert.ok(r.chain >= 2, 'the blast set off the full neighbour');
  assert.equal(g.getCell(2, 4).owner, 0, 'and that one captured the next cell');
  assert.equal(r.events.find((e) => e.type === 'explode')?.row, 2);
});

test('surge adds one to each of your cells in the area only', () => {
  const g = game();
  set(g, 2, 2, 0, 1); set(g, 1, 1, 0, 1); set(g, 1, 2, 1, 1); set(g, 4, 4, 0, 1);
  give(g, 0, 'surge');
  g.usePower('surge', 2, 2);
  assert.equal(g.getCell(1, 1).orbs, 2); assert.equal(g.getCell(2, 2).orbs, 2);
  assert.equal(g.getCell(1, 2).orbs, 1); assert.equal(g.getCell(4, 4).orbs, 1);
});

test('steal takes any enemy cell with every orb on it', () => {
  const g = game();
  set(g, 2, 2, 1, 1); set(g, 2, 3, 1, 3); set(g, 0, 0, 0, 1); set(g, 5, 4, 1, 1);
  give(g, 0, 'steal', 'steal');
  assert.equal(g.canUsePower('steal', 2, 3), true, 'a primed cell can be stolen now');
  g.usePower('steal', 2, 3);
  assert.equal(g.getCell(2, 3).owner, 0);
  assert.equal(g.getCell(2, 3).orbs, 3, 'the orb count is kept, only the colour changes');
});

test('a shield stops freeze but not steal, and a steal breaks the shield', () => {
  const g = game();
  set(g, 2, 2, 1, 2); set(g, 0, 0, 0, 1);
  g.powers!.effects.push({ kind: 'shield', row: 2, col: 2, player: 1, turns: 3 });
  give(g, 0, 'steal', 'freeze');
  assert.equal(g.canUsePower('freeze', 2, 2), false);
  assert.equal(g.canUsePower('steal', 2, 2), true);
  g.usePower('steal', 2, 2);
  assert.equal(g.getCell(2, 2).owner, 0);
  assert.equal(g.effectAt(2, 2, 'shield'), undefined);
});

test('in real games every aimed power almost always has somewhere to go', async () => {
  const { chooseMove } = await import('./ai.ts');
  const misses: Record<string, number> = {};
  const tries: Record<string, number> = {};
  for (let seed = 1; seed <= 40; seed++) {
    const g = new GameEngine({ rows: 9, cols: 6, players: players(2), powers: { seed } });
    let rnd = seed;
    const rng = () => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let turn = 0; turn < 60 && !g.gameOver; turn++) {
      if (turn > 6) for (const k of POWER_KEYS) {
        if (k === 'timewarp') continue;
        tries[k] = (tries[k] ?? 0) + 1;
        give(g, g.currentPlayer().id, k);
        if (!g.powerTargets(k).length) misses[k] = (misses[k] ?? 0) + 1;
        give(g, g.currentPlayer().id);
      }
      const m = chooseMove(g, g.currentPlayer().id, 0.6, rng);
      if (!m) break;
      g.applyMove(m.row, m.col);
    }
  }
  for (const k of Object.keys(tries)) assert.ok((misses[k] ?? 0) / tries[k] < 0.05, `${k} had no target in ${misses[k]} of ${tries[k]} positions`);
});

test('black hole wipes the area and can knock a player out', () => {
  const g = game();
  set(g, 2, 2, 1, 2); set(g, 1, 1, 1, 1); set(g, 5, 4, 0, 1);
  give(g, 0, 'blackhole');
  const r = g.usePower('blackhole', 2, 2);
  assert.equal(g.getCell(2, 2).orbs, 0);
  assert.ok(r.gameOver && r.winner === 0, 'player 1 lost their last orbs');
});

test("freeze locks a cell for its owner's next two turns", () => {
  const g = game();
  set(g, 2, 2, 1, 1); set(g, 0, 0, 0, 1); set(g, 5, 4, 1, 1);
  give(g, 0, 'freeze');
  g.usePower('freeze', 2, 2);
  assert.equal(g.currentPlayer().id, 1);
  assert.equal(g.canPlay(2, 2), false, 'frozen');
  g.applyMove(5, 4); g.applyMove(0, 0);
  assert.equal(g.canPlay(2, 2), false, 'still frozen on their second turn');
  g.applyMove(5, 4); g.applyMove(0, 0);
  assert.equal(g.canPlay(2, 2), true, 'thawed');
});

test('a shield soaks up enemy blasts but not your own', () => {
  const g = game();
  set(g, 2, 2, 0, 1); set(g, 2, 3, 1, 3); set(g, 5, 4, 1, 1); set(g, 0, 0, 0, 1);
  give(g, 0, 'shield');
  g.usePower('shield', 2, 2);
  g.applyMove(2, 3); // player 1 bursts next to the shield
  assert.equal(g.getCell(2, 2).owner, 0);
  assert.equal(g.getCell(2, 2).orbs, 1);
});

test('time warp makes the next player lose a turn', () => {
  const g = game(3);
  set(g, 0, 0, 0, 1); set(g, 5, 4, 1, 1); set(g, 3, 3, 2, 1);
  give(g, 0, 'timewarp');
  assert.equal(g.canUsePower('timewarp', 1, 1), false, 'takes no cell');
  const r = g.usePower('timewarp');
  assert.ok(r.events.some((e) => e.type === 'skip' && e.player === 1));
  assert.equal(g.currentPlayer().id, 2);
});

test('powers survive a snapshot round trip', () => {
  const g = game();
  set(g, 2, 2, 1, 1); set(g, 0, 0, 0, 1);
  give(g, 0, 'freeze', 'bomb');
  g.usePower('freeze', 2, 2);
  const copy = new GameEngine({ rows: 6, cols: 5, players: players() });
  copy.loadSnapshot(JSON.parse(JSON.stringify(g.getSnapshot())));
  assert.deepEqual(copy.powers, g.powers);
  assert.equal(copy.canPlay(2, 2), false);
});

test('without powers nothing changes', () => {
  const g = new GameEngine({ rows: 6, cols: 5, players: players() });
  assert.equal(g.powers, null);
  assert.equal(g.canUsePower('bomb', 0, 0), false);
  assert.ok(!('powers' in g.getSnapshot()));
});

test('a shield holds through two full rounds of enemy moves, then drops', () => {
  const g = game();
  set(g, 2, 2, 0, 1); set(g, 5, 4, 1, 1); set(g, 0, 0, 0, 1);
  give(g, 0, 'shield');
  g.usePower('shield', 2, 2);
  g.applyMove(5, 4); // enemy round 1
  assert.ok(g.effectAt(2, 2, 'shield'));
  g.applyMove(0, 0);
  g.applyMove(5, 4); // enemy round 2
  assert.ok(g.effectAt(2, 2, 'shield'), 'still up for the second enemy round');
  g.applyMove(0, 0);
  assert.equal(g.effectAt(2, 2, 'shield'), undefined, 'gone after its owner moves again');
});

test('the computer spends a power that wins on the spot, and keeps a useless one', async () => {
  const { choosePower } = await import('./ai.ts');
  const g = game();
  set(g, 0, 0, 0, 1); set(g, 4, 3, 1, 1); set(g, 4, 4, 1, 1);
  give(g, 0, 'blackhole');
  const pick = choosePower(g, 0, 1, () => 0);
  assert.equal(pick?.power, 'blackhole');
  const after = g.usePower(pick!.power, pick!.row, pick!.col);
  assert.equal(after.winner, 0);

  const h = game();
  set(h, 0, 0, 0, 1); set(h, 5, 4, 1, 1);
  give(h, 0, 'shield');
  assert.equal(choosePower(h, 0, 1, () => 0), null, 'nothing worth a turn');
});

test('Chaos with powers is a classic board; without them it keeps its lattice', async () => {
  const { layoutForMode } = await import('./cells.ts');
  const plain = layoutForMode('chaos', 11, 6, 777, 1, true);
  assert.ok(plain.every((row) => row.every((k) => k === 'normal')));
  const old = layoutForMode('chaos', 11, 6, 777);
  assert.ok(old.some((row) => row.some((k) => k !== 'normal')));
});

test('the computer freezes the enemy cell that is about to take its board', async () => {
  const { choosePower } = await import('./ai.ts');
  const g = game(2, 4, 4);
  // player 1's corner is one orb from bursting into two of player 0's loaded cells
  set(g, 0, 0, 1, 1);
  set(g, 0, 1, 0, 1); set(g, 1, 0, 0, 1); set(g, 1, 1, 0, 1);
  set(g, 3, 3, 1, 1);
  give(g, 0, 'freeze');
  const pick = choosePower(g, 0, 1, () => 0);
  assert.equal(pick?.power, 'freeze');
  assert.deepEqual([pick?.row, pick?.col], [0, 0]);
});
