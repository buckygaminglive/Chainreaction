/** Device-local record of Daily Challenge play: today's tries, the streak and
 *  its freezes, and the totals the page shows. Validated on read like every
 *  other stored record: a hand-edited or older value must never break the
 *  menu. The global board lives on the relay; this is what works offline. */
import { CHALLENGE_TRIES, weekOf } from './dailyChallenge.ts';

const KEY = 'fissile.daily.v2';
/** Streak freezes are earned one per seven-day run, and at most this many are
 *  banked. A freeze covers one missed day automatically. */
export const MAX_FREEZES = 2;

export interface TryRecord {
  score: number;
  stars: number;
  cleared: boolean;
  metric: number;
  moves: [number, number][];
}

export interface DayRecord {
  /** Tries started (a try counts from its first move). */
  used: number;
  tries: TryRecord[];
  best: number;
  stars: number;
  /** The relay's view of your best, when it answered. */
  rank?: number;
  pct?: number;
  players?: number;
}

export interface DailyState {
  days: Record<string, DayRecord>;
  streak: number;
  bestStreak: number;
  lastDone: number;
  freezes: number;
  played: number;
  cleared: number;
  stars: number;
  threeStars: number;
}

const EMPTY: DailyState = { days: {}, streak: 0, bestStreak: 0, lastDone: 0, freezes: 0, played: 0, cleared: 0, stars: 0, threeStars: 0 };

function n(v: unknown): number {
  const x = Number(v);
  return Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0;
}

function cleanTry(t: Partial<TryRecord>): TryRecord {
  return {
    score: n(t.score),
    stars: Math.min(3, n(t.stars)),
    cleared: t.cleared === true,
    metric: n(t.metric),
    moves: Array.isArray(t.moves) ? t.moves.slice(0, 12).map((m) => [n(m?.[0]), n(m?.[1])] as [number, number]) : [],
  };
}

function read(): DailyState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(EMPTY);
    const p = JSON.parse(raw) as Partial<DailyState>;
    const days: Record<string, DayRecord> = {};
    if (p.days && typeof p.days === 'object') {
      // Three weeks is enough for the calendar and the league week.
      const keys = Object.keys(p.days).sort((a, b) => Number(b) - Number(a)).slice(0, 21);
      for (const k of keys) {
        const d = (p.days as Record<string, Partial<DayRecord>>)[k];
        if (!d) continue;
        const tries = Array.isArray(d.tries) ? d.tries.slice(0, CHALLENGE_TRIES).map(cleanTry) : [];
        days[k] = {
          used: Math.min(CHALLENGE_TRIES, Math.max(n(d.used), tries.length)),
          tries,
          best: n(d.best),
          stars: Math.min(3, n(d.stars)),
          ...(d.rank ? { rank: n(d.rank) } : {}),
          ...(typeof d.pct === 'number' && d.pct >= 0 && d.pct <= 1 ? { pct: d.pct } : {}),
          ...(d.players ? { players: n(d.players) } : {}),
        };
      }
    }
    return {
      days,
      streak: n(p.streak),
      bestStreak: n(p.bestStreak),
      lastDone: n(p.lastDone),
      freezes: Math.min(MAX_FREEZES, n(p.freezes)),
      played: n(p.played),
      cleared: n(p.cleared),
      stars: n(p.stars),
      threeStars: n(p.threeStars),
    };
  } catch {
    return structuredClone(EMPTY);
  }
}

function write(s: DailyState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: the challenge still plays, it just forgets */
  }
}

export const dailyState = {
  get(): DailyState {
    return read();
  },

  day(day: number): DayRecord | null {
    return read().days[String(day)] ?? null;
  },

  triesLeft(day: number): number {
    return CHALLENGE_TRIES - (read().days[String(day)]?.used ?? 0);
  },

  /** The streak as it stands today. A missed day is covered by a banked
   *  freeze; more missed days than freezes and it is gone. */
  liveStreak(today: number): number {
    const s = read();
    if (!s.lastDone) return 0;
    if (s.lastDone >= today - 1) return s.streak;
    return today - 1 - s.lastDone <= s.freezes ? s.streak : 0;
  },

  /** Counts a try as started. Returns tries used. */
  startTry(day: number): number {
    const s = read();
    const key = String(day);
    const rec = s.days[key] ?? { used: 0, tries: [], best: 0, stars: 0 };
    rec.used = Math.min(CHALLENGE_TRIES, rec.used + 1);
    s.days[key] = rec;
    write(s);
    return rec.used;
  },

  /** Records a finished try. The first finished try of a day is what keeps
   *  the streak going, whatever its result. */
  finishTry(day: number, t: TryRecord): DayRecord {
    const s = read();
    const key = String(day);
    const rec = s.days[key] ?? { used: 1, tries: [], best: 0, stars: 0 };
    const first = rec.tries.length === 0;
    rec.tries.push(cleanTry(t));
    rec.used = Math.max(rec.used, rec.tries.length);
    const prevStars = rec.stars;
    const wasCleared = rec.tries.slice(0, -1).some((x) => x.cleared);
    if (t.score > rec.best || first) rec.best = Math.max(rec.best, t.score);
    rec.stars = Math.max(rec.stars, t.stars);
    s.stars += rec.stars - prevStars;
    if (rec.stars === 3 && prevStars < 3) s.threeStars += 1;
    if (t.cleared && !wasCleared) s.cleared += 1;

    if (first) {
      s.played += 1;
      if (s.lastDone !== day) {
        const gap = s.lastDone ? day - s.lastDone - 1 : -1;
        if (gap === 0) s.streak += 1;
        else if (gap > 0 && gap <= s.freezes) {
          s.freezes -= gap;
          s.streak += 1;
        } else s.streak = 1;
        s.lastDone = day;
        if (s.streak % 7 === 0) s.freezes = Math.min(MAX_FREEZES, s.freezes + 1);
        s.bestStreak = Math.max(s.bestStreak, s.streak);
      }
    }
    s.days[key] = rec;
    write(s);
    return rec;
  },

  setStanding(day: number, st: { rank: number; pct: number; players: number }) {
    const s = read();
    const rec = s.days[String(day)];
    if (!rec) return;
    rec.rank = st.rank;
    rec.pct = st.pct;
    rec.players = st.players;
    write(s);
  },

  /** Stars per day of the current league week, Monday first; null where the
   *  day has not been played (or has not happened yet). */
  weekStars(today: number): (number | null)[] {
    const s = read();
    const monday = weekOf(today) * 7 - 2;
    return Array.from({ length: 7 }, (_, i) => {
      const r = s.days[String(monday + i)];
      return r && r.tries.length ? r.stars : null;
    });
  },
};
