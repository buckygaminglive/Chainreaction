/**
 * The player's graphics settings: a preset (Auto, Low … Ultra) or a custom
 * mix of the individual controls, plus the frame-rate cap and the FPS meter.
 *
 * Stored on the device under its own key, and broadcast to every live
 * renderer when it changes, so a setting takes effect on the board you are
 * looking at — not on the next match.
 */
import {
  PRESETS,
  TIER_ORDER,
  initialTier,
  type GraphicsDetail,
  type OrbDetail,
  type ParticleLevel,
  type QualityTier,
  type ShadowLevel,
} from './quality.ts';

export type GraphicsPreset = 'auto' | QualityTier | 'custom';
/** 0 = no cap: draw at whatever rate the screen refreshes (90/120/144Hz
 *  panels), the default. The renderer's RefreshPacer drops to a steady 60 on
 *  a device that can't keep up with the screen. */
export type FpsCap = 30 | 60 | 120 | 0;

export interface GraphicsSettings {
  preset: GraphicsPreset;
  /** The individual controls, used when `preset` is 'custom'. */
  custom: GraphicsDetail;
  fps: FpsCap;
  showFps: boolean;
  /** The tier Auto settled on for this device, once measured. */
  autoTier: QualityTier | null;
  /** Which renderer `autoTier` was measured on (AUTO_TIER_REV). */
  autoRev: number;
  /** Tint a held cell (and the glow under it) in its owner's colour. Off
   *  leaves every cell graphite and the colour only in the orbs. A look
   *  preference rather than a quality control, so no preset changes it. */
  cellColor: boolean;
}

const KEY = 'fissile.graphics.v1';

/**
 * Bumped when the renderer gets much cheaper. Auto only ever steps down, and
 * remembers where it settled, so without this a phone demoted by an older,
 * heavier renderer would stay on the blurrier tier for good. A tier measured
 * on an older revision is forgotten and Auto measures the device again.
 *   2: the board drawn in instanced batches (3.0.2).
 */
export const AUTO_TIER_REV = 2;

export const DEFAULT_GRAPHICS: GraphicsSettings = {
  preset: 'auto',
  custom: { ...PRESETS.high },
  fps: 0,
  showFps: false,
  autoTier: null,
  autoRev: AUTO_TIER_REV,
  cellColor: true,
};

const RESOLUTIONS = [0.5, 0.75, 1];
const SHADOWS: ShadowLevel[] = ['off', 'soft', 'sharp'];
const PARTICLES: ParticleLevel[] = ['low', 'medium', 'high'];
const ORBS: OrbDetail[] = ['standard', 'high', 'ultra'];
const PRESET_KEYS: GraphicsPreset[] = ['auto', ...TIER_ORDER, 'custom'];

function pick<T>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Validates a stored record field by field. Anything unrecognised falls
 *  back to the default, so an older or hand-edited record never breaks the
 *  renderer. */
export function sanitizeGraphics(raw: unknown): GraphicsSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const c = (r.custom && typeof r.custom === 'object' ? r.custom : {}) as Record<string, unknown>;
  const d = DEFAULT_GRAPHICS.custom;
  const res = Number(c.resolution);
  return {
    preset: pick(r.preset, PRESET_KEYS, DEFAULT_GRAPHICS.preset),
    custom: {
      resolution: RESOLUTIONS.includes(res) ? res : d.resolution,
      antialias: typeof c.antialias === 'boolean' ? c.antialias : d.antialias,
      shadows: pick(c.shadows, SHADOWS, d.shadows),
      glow: typeof c.glow === 'boolean' ? c.glow : d.glow,
      particles: pick(c.particles, PARTICLES, d.particles),
      orbDetail: pick(c.orbDetail, ORBS, d.orbDetail),
    },
    // Up to 3.0.1 the default was a 60 cap, so a 60 saved by one of those
    // builds is almost always the old default rather than a choice: it moves
    // to the new default (the screen's own rate) once.
    fps:
      r.autoRev !== AUTO_TIER_REV && Number(r.fps) === 60
        ? DEFAULT_GRAPHICS.fps
        : pick(Number(r.fps) as FpsCap, [30, 60, 120, 0] as const, DEFAULT_GRAPHICS.fps),
    showFps: r.showFps === true,
    cellColor: r.cellColor !== false,
    autoTier:
      r.autoRev !== AUTO_TIER_REV || r.autoTier === null
        ? null
        : pick(r.autoTier, TIER_ORDER, null as unknown as QualityTier) ?? null,
    autoRev: AUTO_TIER_REV,
  };
}

/** The detail actually drawn for these settings. */
export function resolveDetail(s: GraphicsSettings, detected: QualityTier = initialTier()): GraphicsDetail {
  if (s.preset === 'custom') return { ...s.custom };
  if (s.preset === 'auto') return { ...PRESETS[s.autoTier ?? detected] };
  return { ...PRESETS[s.preset] };
}

// ---------- device-local store ----------

let cached: GraphicsSettings | null = null;
const listeners = new Set<() => void>();

function storage(): Storage | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

export function getGraphics(): GraphicsSettings {
  if (cached) return cached;
  let raw: unknown = null;
  try {
    raw = JSON.parse(storage()?.getItem(KEY) ?? 'null');
  } catch {
    raw = null;
  }
  cached = sanitizeGraphics(raw);
  return cached;
}

export function setGraphics(patch: Partial<GraphicsSettings>) {
  const next = sanitizeGraphics({ ...getGraphics(), ...patch });
  cached = next;
  try {
    storage()?.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable — the setting still applies for this session */
  }
  for (const fn of listeners) fn();
}

/** Subscribes to changes; returns the unsubscribe. */
export function onGraphicsChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The tier Auto is using on this device right now. */
export function currentAutoTier(): QualityTier {
  return getGraphics().autoTier ?? initialTier();
}

/** What the board is being drawn with right now. */
export function currentDetail(): GraphicsDetail {
  return resolveDetail(getGraphics());
}
