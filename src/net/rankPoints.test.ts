import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PLACE_POINTS,
  RANKED_PLAYER_COUNTS,
  applyPoints,
  leavePenalty,
  nextStreak,
  pointsFor,
  streakBonus,
  STREAK_MAX_BONUS,
} from './rankPoints.ts';

test('points by place, leavers lose the most, totals never go negative', () => {
  assert.equal(pointsFor(2, 1, false), 25);
  assert.equal(pointsFor(2, 2, false), -15);
  assert.equal(pointsFor(4, 1, false), 35);
  assert.equal(pointsFor(4, 4, false), -20);
  assert.equal(pointsFor(3, 1, true), leavePenalty(3));
  for (const n of RANKED_PLAYER_COUNTS) {
    const table = PLACE_POINTS[n];
    assert.equal(table.length, n);
    assert.ok(Math.min(...table) > leavePenalty(n), 'quitting must never beat finishing last');
    for (let i = 1; i < table.length; i++) assert.ok(table[i] < table[i - 1], 'higher places pay more');
  }
  assert.equal(applyPoints(10, -30), 0);
  assert.equal(applyPoints(0, 25), 25);
});

test('bigger lobbies pay more for winning', () => {
  for (let i = 1; i < RANKED_PLAYER_COUNTS.length; i++) {
    assert.ok(pointsFor(RANKED_PLAYER_COUNTS[i], 1, false) > pointsFor(RANKED_PLAYER_COUNTS[i - 1], 1, false));
  }
  assert.equal(pointsFor(10, 1, false), 65);
});

test('chaos pays more than classic; losses are never multiplied', () => {
  assert.ok(pointsFor(2, 1, false, 'chaos') > pointsFor(2, 1, false, 'blitz'));
  assert.ok(pointsFor(2, 1, false, 'blitz') > pointsFor(2, 1, false, 'power'));
  assert.ok(pointsFor(2, 1, false, 'power') > pointsFor(2, 1, false, 'classic'));
  assert.equal(pointsFor(2, 1, false, 'chaos'), 38);
  assert.equal(pointsFor(2, 2, false, 'chaos'), -15);
  assert.equal(pointsFor(2, 1, false, 'nonsense'), 25);
});

test('a streak adds to point-earning finishes, capped, and a loss ends it', () => {
  assert.equal(pointsFor(2, 1, false, 'classic', 2), 25 + streakBonus(2));
  assert.equal(streakBonus(100), STREAK_MAX_BONUS);
  assert.equal(pointsFor(2, 2, false, 'classic', 5), -15, 'no streak bonus on a loss');
  assert.equal(nextStreak(3, 25), 4);
  assert.equal(nextStreak(3, -15), 0);
});
