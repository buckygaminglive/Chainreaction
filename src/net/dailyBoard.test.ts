import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DailyBoard } from '../../server/dailyBoard.ts';
import { buildChallenge, challengeDay, machineSolution } from '../game/dailyChallenge.ts';

function memoryStorage() {
  const m = new Map<string, unknown>();
  return {
    async get(k: string) {
      return structuredClone(m.get(k));
    },
    async put(k: string | Record<string, unknown>, v?: unknown) {
      if (typeof k === 'string') m.set(k, structuredClone(v));
      else for (const [kk, vv] of Object.entries(k)) m.set(kk, structuredClone(vv));
    },
    async delete(keys: string[]) {
      for (const k of keys) m.delete(k);
    },
  } as unknown as DurableObjectStorage;
}

const who = (id: string) => ({ id, name: id.toUpperCase(), avatar: 'a1' });

test('the relay scores a run itself, ranks it and caps tries at three', async () => {
  const board = new DailyBoard(memoryStorage());
  const day = challengeDay();
  const line = machineSolution(buildChallenge(day)).map((m) => [m.row, m.col]);

  const a = await board.submit(who('alice'), { day, moves: line, score: 999999 });
  assert.equal(a.ok, true, a.error);
  assert.ok(a.score >= 1000 && a.score < 4000, 'score comes from the replay, not the client');
  assert.equal(a.me?.rank, 1);
  assert.equal(a.players, 1);

  // A bad run spends a try and changes nothing.
  const bad = await board.submit(who('alice'), { day, moves: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]] });
  assert.equal(bad.ok, false);
  const again = await board.submit(who('alice'), { day, moves: line });
  assert.equal(again.ok, true);
  assert.equal(again.improved, false);
  assert.equal(again.tries, 3);
  const fourth = await board.submit(who('alice'), { day, moves: line });
  assert.equal(fourth.ok, false);
  assert.match(fourth.error ?? '', /tries/);

  const b = await board.submit(who('bob'), { day, moves: line });
  assert.equal(b.ok, true);
  assert.equal(b.players, 2);
  // Same score: the earlier run keeps first place.
  assert.equal(b.me?.rank, 2);

  const view = await board.board(who('bob'), { day });
  assert.equal(view.top.length, 2);
  assert.equal(view.top[0].id, 'alice');
  assert.equal(view.weekPlayers, 2);
  assert.equal(view.weekMe?.score, b.score);
});

test('closed days and junk input are refused', async () => {
  const board = new DailyBoard(memoryStorage());
  const day = challengeDay();
  assert.equal((await board.submit(who('x'), { day: day - 2, moves: [[0, 0]] })).ok, false);
  assert.equal((await board.submit(who('x'), { day, moves: 'nope' })).ok, false);
  assert.equal((await board.submit(who('x'), { day, moves: [[-1, 99]] })).ok, false);
});
