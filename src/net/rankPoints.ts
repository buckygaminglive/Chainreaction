/**
 * Ranked points: what a finished ranked match is worth, by how many players
 * were in it, which mode it was, where you finished, and your win streak.
 *
 * Shared by the relay (which applies it) and the app (which shows the tables on
 * the ranked screen), so what a player is promised is exactly what they get.
 * Every account starts at 0 points, Unranked; points never go below 0.
 */

/** Ranked lobbies run from a duel up to a ten-player free-for-all. */
export const RANKED_PLAYER_COUNTS = [2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export type RankedPlayers = (typeof RANKED_PLAYER_COUNTS)[number];
export const RANKED_MIN_PLAYERS = 2;
export const RANKED_MAX_PLAYERS = 10;

/** Points by finishing place (index 0 = winner). Bigger lobbies are harder to
 *  win, so they pay more at the top; the bottom costs a little more too. */
export const PLACE_POINTS: Record<RankedPlayers, number[]> = {
  2: [25, -15],
  3: [30, 10, -15],
  4: [35, 15, -5, -20],
  5: [40, 20, 5, -10, -20],
  6: [45, 25, 10, 0, -10, -25],
  7: [50, 30, 15, 5, -5, -15, -25],
  8: [55, 35, 20, 10, 0, -10, -20, -30],
  9: [60, 40, 25, 15, 5, -5, -15, -25, -30],
  10: [65, 45, 30, 20, 10, 0, -10, -20, -25, -35],
};

/** The modes ranked is played in, and how much each multiplies what you gain.
 *  Losses are never multiplied, so a harder mode is all upside to try. */
export const RANKED_MODES = ['classic', 'power', 'blitz', 'chaos'] as const;
export type RankedMode = (typeof RANKED_MODES)[number];
export const MODE_MULTIPLIER: Record<RankedMode, number> = {
  classic: 1,
  power: 1.2,
  blitz: 1.3,
  chaos: 1.5,
};

/** Each finish in a row that earns points adds this much more to the next
 *  one, up to STREAK_MAX_BONUS. Any finish that loses points ends the streak. */
export const STREAK_STEP = 5;
export const STREAK_MAX_BONUS = 25;

/** Leaving a ranked match, or being removed for missing three turns, costs
 *  more than finishing last — otherwise quitting a lost game would pay. */
export const LEAVE_PENALTY = -30;

export function isRankedPlayers(n: unknown): n is RankedPlayers {
  return typeof n === 'number' && Number.isInteger(n) && n >= RANKED_MIN_PLAYERS && n <= RANKED_MAX_PLAYERS;
}

export function isRankedMode(m: unknown): m is RankedMode {
  return typeof m === 'string' && (RANKED_MODES as readonly string[]).includes(m);
}

export function modeMultiplier(mode: unknown): number {
  return isRankedMode(mode) ? MODE_MULTIPLIER[mode] : 1;
}

/** What leaving costs in a lobby of this size: always worse than last place. */
export function leavePenalty(players: number): number {
  const table = PLACE_POINTS[(isRankedPlayers(players) ? players : 2) as RankedPlayers];
  return Math.min(LEAVE_PENALTY, table[table.length - 1] - 10);
}

/** The bonus a streak of this many point-earning finishes adds to the next. */
export function streakBonus(streak: number): number {
  return Math.min(STREAK_MAX_BONUS, Math.max(0, Math.floor(Number(streak) || 0)) * STREAK_STEP);
}

/** Place points before any mode or streak bonus. `place` is 1-based. */
export function basePoints(players: number, place: number): number {
  const table = PLACE_POINTS[(isRankedPlayers(players) ? players : 2) as RankedPlayers];
  return table[Math.min(Math.max(place, 1), table.length) - 1];
}

/**
 * Points change for one seat. `place` is 1-based; `streak` is how many
 * point-earning finishes the player had in a row before this match.
 */
export function pointsFor(players: number, place: number, left: boolean, mode: unknown = 'classic', streak = 0): number {
  if (left) return leavePenalty(players);
  const base = basePoints(players, place);
  if (base <= 0) return base;
  return Math.round(base * modeMultiplier(mode)) + streakBonus(streak);
}

/** The streak after a finish worth `delta` points. */
export function nextStreak(streak: number, delta: number): number {
  return delta > 0 ? Math.max(0, Math.floor(Number(streak) || 0)) + 1 : 0;
}

/** Applies a change without letting the total drop below zero. */
export function applyPoints(current: number, delta: number): number {
  return Math.max(0, Math.round((Number(current) || 0) + delta));
}

export function ordinal(n: number): string {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}
