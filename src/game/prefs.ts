/** The menu choices a player made last time, kept device-local next to
 *  `stats`. Separate from stats on purpose: these are settings the player
 *  chose, not a record of what happened, and the two want different
 *  treatment when they go bad — a lost statistic is a shrug, a lost setting
 *  is the menu forgetting who you are on every visit.
 *
 *  Everything is validated on read rather than trusted. The stored values are
 *  the same vocabularies the mode table and the protocol use, and a record
 *  written by an older build can name a mode or a board size this one no
 *  longer has. */
import { GAME_MODES, DEFAULT_MODE, type GameModeKey } from './modes.ts';
import type { BoardSizeKey, OrbStyleKey } from '../net/protocol.ts';

/** 'auto' follows the operating system. The two explicit values exist because
 *  a system-wide motion setting is a blunt instrument — someone may want the
 *  cascade animations here and nowhere else, or the reverse. */
export type MotionPref = 'auto' | 'full' | 'reduced';

/** Which way up the lattice is played. 'auto' takes it from the shape of the
 *  screen, which is right almost always and wrong exactly when somebody wants
 *  a tall board on a monitor. */
export type OrientationPref = 'auto' | 'portrait' | 'landscape';

export interface Prefs {
  mode: GameModeKey;
  boardSize: BoardSizeKey;
  /** Pass and play on a board the players sized themselves, instead of one
   *  of the three presets. The dimensions are kept even while it is off, so
   *  switching back restores the last custom board. */
  customBoard: boolean;
  customRows: number;
  customCols: number;
  /** The custom board follows the screen and player count until a player
   *  sizes it by hand. */
  customAuto: boolean;
  players: number;
  orbStyle: OrbStyleKey;
  muted: boolean;
  /** Master level, 0–1. */
  volume: number;
  /** Ambient bed level relative to master, 0–1. */
  music: number;
  haptics: boolean;
  motion: MotionPref;
  /** The bomb-drop cutscene before a match. */
  intro: boolean;
  orientation: OrientationPref;
  /** Names for local seats, indexed by seat. Sparse and short by design — an
   *  empty entry means "no name given", which falls back to Player N rather
   *  than storing the fallback and pretending it was a choice. */
  names: string[];
  /** Orb colour chosen for each local seat, as a palette index; -1 (or a
   *  missing entry) means the seat's usual colour. */
  colors: number[];
  /** The name this device plays online under. Kept here as well as on the
   *  relay so it survives before an account exists, and so a returning player
   *  is not handed a fresh random name on every visit. */
  callsign: string;
}

/** Long enough for a real name, short enough to fit a pill on the HUD. */
export const MAX_NAME_LENGTH = 12;
/** Online names get a little more room than local seats: they sit on a
 *  leaderboard rather than in a HUD pill. */
export const MAX_CALLSIGN_LENGTH = 16;
/** Pass and play takes up to ten people round one phone or tablet. */
export const MAX_SEATS = 10;
/** Bounds on a custom board. The screen sets the real upper limit (see
 *  customLimits in main.ts); these only keep a stored value sane. */
export const CUSTOM_MIN = 4;
export const CUSTOM_MAX = 24;

const STORAGE_KEY = 'reacton.prefs.v1';

const DEFAULTS: Prefs = {
  mode: DEFAULT_MODE,
  boardSize: 'medium',
  customBoard: false,
  customRows: 11,
  customCols: 6,
  customAuto: true,
  players: 2,
  orbStyle: 'dots',
  muted: false,
  volume: 0.8,
  // Deliberately well under the effects out of the box (20%). A bed the player
  // notices on the first visit is not restrained, whatever §6 calls it.
  music: 0.2,
  haptics: true,
  motion: 'auto',
  intro: true,
  orientation: 'auto',
  names: [],
  colors: [],
  callsign: '',
};

const BOARD_SIZE_KEYS: BoardSizeKey[] = ['small', 'medium', 'large'];
const ORB_STYLE_KEYS: OrbStyleKey[] = ['dots', 'emoji'];
const MOTION_KEYS: MotionPref[] = ['auto', 'full', 'reduced'];
const ORIENTATION_KEYS: OrientationPref[] = ['auto', 'portrait', 'landscape'];

function level(value: unknown, fallback: number) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback;
}

/** Names come back from storage as whatever was there last time, which on a
 *  shared device is whatever somebody typed — so they are length-capped and
 *  stripped of control characters here rather than trusted. */
function readNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, MAX_SEATS)
    .map((entry) =>
      typeof entry === 'string'
        ? entry.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_NAME_LENGTH)
        : ''
    );
}

function dim(value: unknown, fallback: number): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(CUSTOM_MAX, Math.max(CUSTOM_MIN, n)) : fallback;
}

function pick<T extends string>(value: unknown, allowed: T[], fallback: T): T {
  return typeof value === 'string' && (allowed as string[]).includes(value) ? (value as T) : fallback;
}

/** The old out-of-the-box music level. A saved 0.45 from before 3.0.7 is
 *  almost always the untouched default, so it moves to the new 20% once;
 *  any level the player set themselves is kept. */
const OLD_MUSIC_DEFAULT = 0.45;
const MUSIC_MIGRATED_KEY = 'fissile.music.default20';

function musicLevel(value: unknown): number {
  const v = level(value, DEFAULTS.music);
  let migrated = true;
  try {
    migrated = localStorage.getItem(MUSIC_MIGRATED_KEY) === '1';
    if (!migrated) localStorage.setItem(MUSIC_MIGRATED_KEY, '1');
  } catch {
    /* storage unavailable */
  }
  return !migrated && Math.abs(v - OLD_MUSIC_DEFAULT) < 1e-6 ? DEFAULTS.music : v;
}

function read(): Prefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<Record<keyof Prefs, unknown>>;
    const players = Number(parsed.players);
    return {
      mode: pick(parsed.mode, Object.keys(GAME_MODES) as GameModeKey[], DEFAULTS.mode),
      boardSize: pick(parsed.boardSize, BOARD_SIZE_KEYS, DEFAULTS.boardSize),
      customBoard: parsed.customBoard === true,
      customRows: dim(parsed.customRows, DEFAULTS.customRows),
      customCols: dim(parsed.customCols, DEFAULTS.customCols),
      customAuto: parsed.customAuto !== false,
      players: Number.isFinite(players) ? Math.min(MAX_SEATS, Math.max(2, Math.round(players))) : DEFAULTS.players,
      orbStyle: pick(parsed.orbStyle, ORB_STYLE_KEYS, DEFAULTS.orbStyle),
      muted: parsed.muted === true,
      volume: level(parsed.volume, DEFAULTS.volume),
      music: musicLevel(parsed.music),
      haptics: parsed.haptics !== false,
      motion: pick(parsed.motion, MOTION_KEYS, DEFAULTS.motion),
      intro: parsed.intro !== false,
      orientation: pick(parsed.orientation, ORIENTATION_KEYS, DEFAULTS.orientation),
      names: readNames(parsed.names),
      colors: Array.isArray(parsed.colors)
        ? parsed.colors.slice(0, MAX_SEATS).map((c: unknown) => (Number.isInteger(c) && (c as number) >= 0 && (c as number) < 32 ? (c as number) : -1))
        : [],
      callsign:
        typeof parsed.callsign === 'string'
          ? parsed.callsign.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_CALLSIGN_LENGTH)
          : '',
    };
  } catch {
    // Private-browsing modes and disabled storage both throw here. Defaults
    // are always a playable menu, so nothing about this is worth surfacing.
    return { ...DEFAULTS };
  }
}

export const prefs = {
  get(): Prefs {
    return read();
  },

  /** Writes the whole record. Callers hold the live menu state anyway, so a
   *  merge would only add a way for the two to disagree. */
  save(next: Prefs) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable — the menu still works, it just forgets */
    }
  },
};
