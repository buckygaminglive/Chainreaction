/** Named competitive tiers over ranked points (roadmap §9).
 *
 *  The rating was always there and always invisible: "1043" tells a player
 *  nothing about whether they are doing well. A tier is the same number with a
 *  meaning attached, and it costs no new server state — this is a pure
 *  function of a rating that already exists.
 *
 *  Bands are pinned to the scale in `server/PlayerHub.ts` (accounts start at
 *  1000) and `game/bots.ts` (the roster spans 780–1500), so every tier is
 *  reachable and a new account starts inside Bronze with room to climb rather
 *  than on a boundary it can fall off after one loss. */
export interface Rank {
  key: string;
  /** Shown in the UI. */
  name: string;
  /** Lowest rating in this tier. */
  min: number;
  /** A material, not a hue: §18 rules out a rainbow, and metals read as a
   *  progression on their own without introducing six accent colours. */
  css: string;
}

/** Ordered low to high, by ranked points. Every account starts at 0 points,
 *  Unranked, and climbs by finishing well in ranked matches (see
 *  src/net/rankPoints.ts for what each finish is worth). */
export const RANKS: Rank[] = [
  { key: 'unranked', name: 'Unranked', min: 0, css: '#8a96a6' },
  { key: 'bronze', name: 'Bronze', min: 100, css: '#b0784c' },
  { key: 'silver', name: 'Silver', min: 300, css: '#9fadbd' },
  { key: 'gold', name: 'Gold', min: 600, css: '#d9b64f' },
  { key: 'platinum', name: 'Platinum', min: 1000, css: '#86d6cb' },
  { key: 'diamond', name: 'Diamond', min: 1500, css: '#7cc2fa' },
  { key: 'master', name: 'Master', min: 2200, css: '#c9abff' },
];

export function rankFor(rating: number): Rank {
  let found = RANKS[0];
  for (const rank of RANKS) {
    if (rating >= rank.min) found = rank;
  }
  return found;
}

/** How far through the current tier a rating sits, 0–1. Master has no ceiling,
 *  so it reports full rather than inventing one. */
export function rankProgress(rating: number): number {
  const index = RANKS.indexOf(rankFor(rating));
  const next = RANKS[index + 1];
  if (!next) return 1;
  const floor = RANKS[index].min;
  return Math.min(1, Math.max(0, (rating - floor) / (next.min - floor)));
}

/** Rating needed for the next tier, or null at the top. */
export function nextRankAt(rating: number): number | null {
  const next = RANKS[RANKS.indexOf(rankFor(rating)) + 1];
  return next ? next.min : null;
}

/** Each tier's metal as light / mid / dark, for the Ranks page's tier name,
 *  progress bar and glow. The mid tone is the tier's `css` colour. */
export const RANK_METAL: Record<string, [string, string, string]> = {
  unranked: ['#e4e9ef', '#8a96a6', '#56606d'],
  bronze: ['#f6c9a2', '#b0784c', '#6e4526'],
  silver: ['#ffffff', '#9fadbd', '#5f6c7a'],
  gold: ['#fff3c4', '#d9b64f', '#8a6a1e'],
  platinum: ['#e6fffb', '#86d6cb', '#3f8a80'],
  diamond: ['#e8f6ff', '#7cc2fa', '#2f6fa6'],
  master: ['#f3eaff', '#c9abff', '#6f4fb0'],
};

/** Tiers split into three divisions (III, II, I), so a climb is a run of
 *  small promotions instead of one long bar. Unranked and Master are whole. */
const DIVIDED = new Set(['bronze', 'silver', 'gold', 'platinum', 'diamond']);
const DIVISION_NAMES = ['III', 'II', 'I'];

export interface RankStep {
  rank: Rank;
  /** 'III' | 'II' | 'I', or '' for a tier without divisions. */
  division: string;
  /** e.g. "Gold II". */
  label: string;
  /** Lowest rating of this step. */
  min: number;
  /** Rating where the next step starts, or null at the top. */
  nextAt: number | null;
  /** Name of the next step, or null at the top. */
  nextLabel: string | null;
  /** How far through this step, 0 to 1. */
  progress: number;
}

/** The rank, division and progress for a rating. */
export function rankStep(rating: number): RankStep {
  const r = Math.max(0, Number(rating) || 0);
  const rank = rankFor(r);
  const idx = RANKS.indexOf(rank);
  const next = RANKS[idx + 1] ?? null;
  if (!DIVIDED.has(rank.key) || !next) {
    const nextLabel = next ? (DIVIDED.has(next.key) ? `${next.name} III` : next.name) : null;
    return { rank, division: '', label: rank.name, min: rank.min, nextAt: next ? next.min : null, nextLabel, progress: next ? rankProgress(r) : 1 };
  }
  const span = (next.min - rank.min) / 3;
  const d = Math.min(2, Math.floor((r - rank.min) / span));
  const min = Math.round(rank.min + span * d);
  const nextAt = d === 2 ? next.min : Math.round(rank.min + span * (d + 1));
  const nextLabel = d === 2 ? (DIVIDED.has(next.key) ? `${next.name} III` : next.name) : `${rank.name} ${DIVISION_NAMES[d + 1]}`;
  return {
    rank,
    division: DIVISION_NAMES[d],
    label: `${rank.name} ${DIVISION_NAMES[d]}`,
    min,
    nextAt,
    nextLabel,
    progress: Math.min(1, Math.max(0, (r - min) / (nextAt - min))),
  };
}
