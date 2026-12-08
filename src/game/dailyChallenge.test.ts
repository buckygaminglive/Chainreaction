import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHALLENGE_TRIES,
  RIVAL,
  YOU,
  buildChallenge,
  challengeDay,
  engineFor,
  judge,
  leagueFor,
  machineSolution,
  missionFor,
  msUntilNextChallenge,
  replayChallenge,
  rivalMove,
  starText,
  weekOf,
  weekdayOf,
} from './dailyChallenge.ts';

test('days roll over at UTC midnight and start at 1', () => {
  assert.equal(challengeDay(Date.UTC(2026, 0, 1, 0, 0, 1)), 1);
  assert.equal(challengeDay(Date.UTC(2026, 0, 1, 23, 59)), 1);
  assert.equal(challengeDay(Date.UTC(2026, 0, 2)), 2);
  assert.equal(msUntilNextChallenge(Date.UTC(2026, 4, 10, 23, 0)), 3_600_000);
});

test('weekdays and league weeks line up with the calendar', () => {
  // 1 Jan 2026 was a Thursday; 5 Jan a Monday.
  assert.equal(weekdayOf(1), 4);
  assert.equal(weekdayOf(5), 1);
  assert.equal(weekOf(4), weekOf(1));
  assert.equal(weekOf(5), weekOf(4) + 1);
  assert.equal(weekOf(11), weekOf(5));
});

test('the week has a shape: Monday warm-up, Sunday boss', () => {
  assert.equal(missionFor(5).kind, 'demolition');
  assert.equal(missionFor(11).kind, 'wipeout');
  assert.equal(missionFor(11).difficulty, 5);
  assert.equal(missionFor(5).difficulty, 1);
});

test('the same day always builds the same challenge', () => {
  const a = buildChallenge(342);
  const b = buildChallenge(342);
  assert.deepEqual(a, b);
});

test('every mission of a fortnight is live, fair and cleared by the machine', () => {
  for (let day = 340; day < 354; day++) {
    const ch = buildChallenge(day);
    // A day that cannot make its mission falls back to a Land Grab.
    assert.ok(ch.kind === missionFor(day).kind || ch.kind === 'takeover', `day ${day} changed mission`);
    const e = engineFor(ch);
    assert.equal(e.gameOver, false, `day ${day} already over`);
    assert.equal(e.currentPlayer().id, YOU, `day ${day}: not your move`);
    assert.ok(ch.moves >= 1 && ch.moves <= 8);
    if (ch.kind === 'core') assert.equal(ch.targets.length, 2);
    if (ch.kind === 'cleanse') assert.ok(ch.targets.length >= 4);
    // The machine's own line is a valid run that clears the day.
    const line = machineSolution(ch);
    const r = replayChallenge(ch, line);
    assert.equal(r.valid, true, `day ${day}: machine line invalid (${r.error})`);
    assert.equal(r.cleared, true, `day ${day} (${ch.kind}): machine did not clear`);
    assert.ok(r.stars >= 1 && r.stars <= 3);
    assert.ok(r.score >= 1000, `day ${day}: cleared score ${r.score}`);
  }
});

test('replays reject illegal, unfinished and overlong runs', () => {
  const ch = buildChallenge(343);
  assert.equal(replayChallenge(ch, []).valid, false);
  const e = engineFor(ch);
  let rivalCell: { row: number; col: number } | null = null;
  for (let r = 0; r < e.rows && !rivalCell; r++)
    for (let c = 0; c < e.cols; c++) if (e.getCell(r, c).owner === RIVAL) { rivalCell = { row: r, col: c }; break; }
  assert.ok(rivalCell);
  assert.equal(replayChallenge(ch, [rivalCell!]).error, 'illegal move');
  const line = machineSolution(ch);
  assert.equal(replayChallenge(ch, [...line, ...line]).valid, false);
});

test('the rival is deterministic', () => {
  const ch = buildChallenge(344);
  const a = engineFor(ch);
  const b = engineFor(ch);
  const m = a.legalMoves()[0];
  a.applyMove(m.row, m.col);
  b.applyMove(m.row, m.col);
  assert.deepEqual(rivalMove(a), rivalMove(b));
});

test('mid-run status never awards stars', () => {
  const ch = buildChallenge(342);
  const s = judge(ch, engineFor(ch), 0, 0);
  assert.equal(s.over, false);
  assert.equal(s.stars, 0);
  assert.equal(s.score, 0);
  assert.equal(CHALLENGE_TRIES, 3);
});

test('stars and leagues read correctly', () => {
  assert.equal(starText(2), '★★☆');
  assert.equal(leagueFor(0).key, 'ember');
  assert.equal(leagueFor(0.95).key, 'fusion');
  assert.equal(leagueFor(0.99).key, 'supernova');
});
