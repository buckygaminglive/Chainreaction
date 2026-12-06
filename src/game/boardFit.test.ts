import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestFit, cellPx, framedSize, maxDims, roomBoardOk, shouldTurn, suggestRoomBoard } from './boardFit.ts';

const spaces = [
  { w: 360, h: 440 },
  { w: 390, h: 560 },
  { w: 640, h: 980 },
  { w: 1180, h: 600 },
];

test('a board turns to suit the screen, or as the player chose', () => {
  const tall = { w: 390, h: 640 };
  const wide = { w: 844, h: 300 };
  const long = { rows: 7, cols: 16 };
  assert.equal(shouldTurn(long, tall, 'auto'), true);
  assert.equal(shouldTurn(long, wide, 'auto'), false);
  assert.equal(shouldTurn(long, tall, 'landscape'), false);
  assert.equal(shouldTurn(long, wide, 'portrait'), true);
  assert.equal(shouldTurn({ rows: 8, cols: 8 }, tall, 'landscape'), false);
});

test('a chosen direction shapes the fitted board', () => {
  for (const s of spaces) {
    const max = maxDims(s, 30, 4, 24);
    const tall = bestFit(s, 80, max, 4, 'portrait');
    const wide = bestFit(s, 80, max, 4, 'landscape');
    assert.ok(tall.rows > tall.cols, JSON.stringify({ s, tall }));
    assert.ok(wide.cols > wide.rows, JSON.stringify({ s, wide }));
  }
});

test('room boards: every suggestion is allowed, silly sizes are not', () => {
  for (let n = 2; n <= 10; n++) {
    const d = suggestRoomBoard(n);
    assert.ok(roomBoardOk(d), JSON.stringify(d));
    assert.ok(roomBoardOk({ rows: d.cols, cols: d.rows }));
    assert.ok(d.rows * d.cols >= Math.max(60, n * 8), JSON.stringify(d));
  }
  for (const bad of [{ rows: 3, cols: 8 }, { rows: 24, cols: 24 }, { rows: 8.5, cols: 8 }, { rows: NaN, cols: 8 }, { rows: 1e9, cols: 1e9 }]) {
    assert.equal(roomBoardOk(bad), false, JSON.stringify(bad));
  }
});

test('limits keep cells tappable', () => {
  for (const s of spaces) {
    const m = maxDims(s, 30, 4, 24);
    assert.ok(cellPx(m, s) >= 30, JSON.stringify({ s, m }));
  }
});

test('a fitted board fills most of its space and holds enough cells', () => {
  for (const s of spaces) {
    for (const players of [2, 5, 10]) {
      const target = Math.max(60, players * 8);
      const d = bestFit(s, target, maxDims(s, 30, 4, 24), 4);
      const f = framedSize(d);
      const k = Math.min(s.w / f.w, s.h / f.h);
      assert.ok((f.w * k * f.h * k) / (s.w * s.h) > 0.85, JSON.stringify({ s, d }));
      assert.ok(d.rows * d.cols >= target, JSON.stringify({ s, d, target }));
    }
  }
});
