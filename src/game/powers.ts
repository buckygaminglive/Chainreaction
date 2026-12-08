/**
 * Powers: earned by setting off a big chain in Chaos, used on a later turn in
 * place of a move. Everything here is data; the rules live in GameEngine so the
 * relay and every client resolve a power identically.
 */
export type PowerKey = 'bomb' | 'surge' | 'steal' | 'blackhole' | 'freeze' | 'shield' | 'timewarp';

/** What a power is aimed at. */
export type PowerTarget = 'own' | 'enemy' | 'any' | 'none';

export interface PowerSpec {
  key: PowerKey;
  name: string;
  /** One line, shown when it is earned and while aiming it. */
  blurb: string;
  /** Shown while choosing where to use it. */
  aim: string;
  target: PowerTarget;
  /** The power's own colour, for its card, title and effects. */
  color: string;
  /** How often it is drawn, relative to the others. */
  weight: number;
}

export const POWERS: Record<PowerKey, PowerSpec> = {
  bomb: { key: 'bomb', name: 'Bomb', blurb: 'Blow one of your cells right now.', aim: 'Tap one of your cells to detonate it', target: 'own', color: '#ff6a2b', weight: 3 },
  surge: { key: 'surge', name: 'Surge', blurb: '+1 orb on every cell of yours in a 3×3 area.', aim: 'Tap the centre of the area to charge', target: 'any', color: '#ffd23a', weight: 3 },
  steal: { key: 'steal', name: 'Steal', blurb: 'Take any enemy cell and every orb on it, even a shielded one.', aim: 'Tap an enemy cell to take it', target: 'enemy', color: '#c46bff', weight: 2 },
  blackhole: { key: 'blackhole', name: 'Black Hole', blurb: 'Wipe every orb in a 3×3 area.', aim: 'Tap the centre of the area to wipe', target: 'any', color: '#8d7bff', weight: 2 },
  freeze: { key: 'freeze', name: 'Freeze', blurb: "Lock a cell for its owner's next 2 turns.", aim: 'Tap an enemy cell to freeze it', target: 'enemy', color: '#9ff0ff', weight: 2 },
  shield: { key: 'shield', name: 'Shield', blurb: 'Your cell shrugs off enemy blasts for 2 full rounds.', aim: 'Tap one of your cells to shield it', target: 'own', color: '#5df08a', weight: 2 },
  timewarp: { key: 'timewarp', name: 'Time Warp', blurb: 'The next player loses their turn.', aim: '', target: 'none', color: '#3ad9ff', weight: 1 },
};

export const POWER_KEYS = Object.keys(POWERS) as PowerKey[];
/** Chain depth that earns a power. */
export const POWER_CHAIN = 5;
/** Most powers a player can hold at once. */
export const POWER_SLOTS = 2;
/** Turns of its owner that a freeze or shield lasts. */
export const EFFECT_TURNS = 2;

export function isPowerKey(v: unknown): v is PowerKey {
  return typeof v === 'string' && (POWER_KEYS as string[]).includes(v);
}

/** Picks a power from a 0–1 roll, by weight. */
export function drawPower(roll: number): PowerKey {
  const total = POWER_KEYS.reduce((s, k) => s + POWERS[k].weight, 0);
  let x = roll * total;
  for (const k of POWER_KEYS) {
    x -= POWERS[k].weight;
    if (x < 0) return k;
  }
  return POWER_KEYS[POWER_KEYS.length - 1];
}
