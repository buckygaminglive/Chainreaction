import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_TIER_REV, DEFAULT_GRAPHICS, resolveDetail, sanitizeGraphics } from './graphics.ts';
import { PRESETS } from './quality.ts';

test('a missing or broken record falls back to Auto at the screen’s own rate', () => {
  for (const raw of [null, undefined, 'junk', 42, []]) {
    const s = sanitizeGraphics(raw);
    assert.equal(s.preset, 'auto');
    assert.equal(s.fps, 0);
    assert.equal(s.showFps, false);
    assert.equal(s.autoTier, null);
    assert.deepEqual(s.custom, DEFAULT_GRAPHICS.custom);
  }
});

test('unknown values are replaced one field at a time, valid ones kept', () => {
  const s = sanitizeGraphics({
    preset: 'cinematic',
    fps: 144,
    showFps: true,
    autoTier: 'medium',
    autoRev: AUTO_TIER_REV,
    custom: { resolution: 0.75, antialias: 'yes', shadows: 'raytraced', glow: false, particles: 'low', orbDetail: 'ultra' },
  });
  assert.equal(s.preset, 'auto');
  assert.equal(s.fps, 0);
  assert.equal(s.showFps, true);
  assert.equal(s.autoTier, 'medium');
  assert.equal(s.custom.resolution, 0.75);
  assert.equal(s.custom.antialias, DEFAULT_GRAPHICS.custom.antialias);
  assert.equal(s.custom.shadows, DEFAULT_GRAPHICS.custom.shadows);
  assert.equal(s.custom.glow, false);
  assert.equal(s.custom.particles, 'low');
  assert.equal(s.custom.orbDetail, 'ultra');
});

test('every frame-rate choice survives a round trip', () => {
  for (const fps of [0, 30, 60, 120]) assert.equal(sanitizeGraphics({ fps, autoRev: AUTO_TIER_REV }).fps, fps);
});

test('the old 60fps default moves to the screen’s own rate once', () => {
  // Saved by 3.0.1 or older, where 60 was the default.
  assert.equal(sanitizeGraphics({ fps: 60 }).fps, 0);
  assert.equal(sanitizeGraphics({ fps: 30 }).fps, 30);
  // Saved since: 60 is a choice, and stays.
  assert.equal(sanitizeGraphics(sanitizeGraphics({ fps: 60 })).fps, 0);
  assert.equal(sanitizeGraphics({ fps: 60, autoRev: AUTO_TIER_REV }).fps, 60);
});

test('presets resolve to their table, custom to its own controls', () => {
  const base = sanitizeGraphics(null);
  assert.deepEqual(resolveDetail({ ...base, preset: 'ultra' }), PRESETS.ultra);
  assert.deepEqual(resolveDetail({ ...base, preset: 'low' }), PRESETS.low);
  const custom = { ...PRESETS.low, glow: true };
  assert.deepEqual(resolveDetail({ ...base, preset: 'custom', custom }), custom);
});

test('Auto uses the measured tier once there is one, the guess before that', () => {
  const base = sanitizeGraphics(null);
  assert.deepEqual(resolveDetail({ ...base, preset: 'auto', autoTier: null }, 'high'), PRESETS.high);
  assert.deepEqual(resolveDetail({ ...base, preset: 'auto', autoTier: 'medium' }, 'high'), PRESETS.medium);
});

test('resolved detail is a copy, never the shared preset object', () => {
  const d = resolveDetail({ ...sanitizeGraphics(null), preset: 'high' });
  d.glow = false;
  assert.equal(PRESETS.high.glow, true);
});

test('a tier Auto measured on an older renderer is measured again', () => {
  // Auto never climbs back up on its own, so a phone demoted by a heavier
  // renderer would otherwise keep the lower tier after the update.
  assert.equal(sanitizeGraphics({ autoTier: 'low' }).autoTier, null);
  assert.equal(sanitizeGraphics({ autoTier: 'low', autoRev: AUTO_TIER_REV - 1 }).autoTier, null);
  assert.equal(sanitizeGraphics({ autoTier: 'low', autoRev: AUTO_TIER_REV }).autoTier, 'low');
  // The player's own choices are not touched.
  assert.equal(sanitizeGraphics({ preset: 'low', fps: 30 }).preset, 'low');
  assert.equal(sanitizeGraphics({ preset: 'low', fps: 30 }).fps, 30);
});
