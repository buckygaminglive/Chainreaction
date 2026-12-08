/**
 * The Daily Challenge leaderboard, kept inside the PlayerHub object.
 *
 * A score is never taken from the client. The client sends the moves it
 * played; this rebuilds the day from the shared generator, replays the moves
 * with the same deterministic rival, and scores the result itself. A forged
 * score is therefore impossible, and a forged *run* has to be a real run.
 *
 * Storage is bounded: one record per player (today's tries and this week's
 * bests), and per day a top list, a score histogram and the cached challenge.
 * Days older than a week are deleted the first time a later day is written.
 */
import { CHALLENGE_TRIES, buildChallenge, challengeDay, replayChallenge, weekOf, type DailyChallenge } from '../src/game/dailyChallenge.ts';
import type { DailyBoardResponse, DailyRow, DailyStanding, DailySubmitResponse } from '../src/net/dailyProtocol.ts';

const TOP_SIZE = 100;
const DAY_BUCKET = 50;
const WEEK_BUCKET = 100;
const MAX_MOVES = 12;

interface PlayerDaily {
  day: number;
  tries: number;
  best: number;
  stars: number;
  /** A valid run has been scored today. */
  scored?: boolean;
  week: number;
  /** Best score per day this week, keyed by day number. */
  weekDays: Record<string, number>;
}

interface Histogram {
  n: number;
  b: number[];
}

export interface DailyIdentity {
  id: string;
  name: string;
  avatar: string;
}

function emptyMe(day: number): PlayerDaily {
  return { day, tries: 0, best: 0, stars: 0, week: weekOf(day), weekDays: {} };
}

function weekTotal(me: PlayerDaily): number {
  return Object.values(me.weekDays).reduce((a, b) => a + b, 0);
}

function sortRows(rows: DailyRow[]) {
  rows.sort((a, b) => b.score - a.score || a.at - b.at);
}

function histAdd(h: Histogram, score: number, size: number, delta: 1 | -1) {
  const i = Math.max(0, Math.floor(score / size));
  while (h.b.length <= i) h.b.push(0);
  h.b[i] = Math.max(0, h.b[i] + delta);
}

/** Rank and percentile for `score`: exact from the top list when it is on
 *  it, otherwise estimated from the histogram (half the own bucket counts as
 *  ahead, half behind). */
function standing(id: string, score: number, rows: DailyRow[], h: Histogram, size: number): { rank: number; pct: number } {
  const idx = rows.findIndex((r) => r.id === id);
  const bucket = Math.floor(score / size);
  let above = 0;
  let below = 0;
  for (let i = 0; i < h.b.length; i++) {
    if (i > bucket) above += h.b[i];
    else if (i < bucket) below += h.b[i];
  }
  const same = Math.max(0, (h.b[bucket] ?? 0) - 1);
  below += same / 2;
  const others = Math.max(1, h.n - 1);
  const pct = h.n <= 1 ? 1 : Math.min(1, below / others);
  const rank = idx !== -1 ? idx + 1 : Math.max(rows.length + 1, above + Math.ceil(same / 2) + 1);
  return { rank, pct };
}

export class DailyBoard {
  private storage: DurableObjectStorage;
  constructor(storage: DurableObjectStorage) {
    this.storage = storage;
  }

  private async challenge(day: number): Promise<DailyChallenge> {
    const key = `dch:${day}`;
    const cached = await this.storage.get<DailyChallenge>(key);
    if (cached) return cached;
    const ch = buildChallenge(day);
    await this.storage.put(key, ch);
    return ch;
  }

  private async me(id: string, day: number): Promise<PlayerDaily> {
    const me = (await this.storage.get<PlayerDaily>(`dme:${id}`)) ?? emptyMe(day);
    if (me.week !== weekOf(day)) {
      me.week = weekOf(day);
      me.weekDays = {};
    }
    if (me.day !== day) {
      me.day = day;
      me.tries = 0;
      me.best = 0;
      me.stars = 0;
      me.scored = false;
    }
    return me;
  }

  private async hist(key: string): Promise<Histogram> {
    return (await this.storage.get<Histogram>(key)) ?? { n: 0, b: [] };
  }

  /** Drops days and weeks that have scrolled out of view. Runs once per day. */
  private async sweep(day: number) {
    const flag = `dswept:${day}`;
    if (await this.storage.get(flag)) return;
    const old = day - 8;
    const oldWeek = weekOf(day) - 3;
    await this.storage.delete([`dch:${old}`, `dboard:${old}`, `dhist:${old}`, `dswept:${old}`, `dwboard:${oldWeek}`, `dwhist:${oldWeek}`]);
    await this.storage.put(flag, 1);
  }

  async submit(who: DailyIdentity, body: Record<string, unknown>): Promise<DailySubmitResponse> {
    const fail = (error: string): DailySubmitResponse => ({
      ok: false,
      error,
      score: 0,
      stars: 0,
      improved: false,
      tries: 0,
      me: null,
      players: 0,
      weekMe: null,
      weekPlayers: 0,
    });
    const today = challengeDay();
    const day = Math.floor(Number(body.day));
    // Yesterday stays open so a run started before midnight UTC still counts.
    if (day !== today && day !== today - 1) return fail('That challenge has closed.');
    if (!Array.isArray(body.moves) || body.moves.length === 0 || body.moves.length > MAX_MOVES) return fail('bad run');
    const moves: { row: number; col: number }[] = [];
    for (const m of body.moves as unknown[]) {
      const pair = Array.isArray(m) ? m : [];
      const row = Number(pair[0]);
      const col = Number(pair[1]);
      if (!Number.isInteger(row) || !Number.isInteger(col) || row < 0 || col < 0 || row > 20 || col > 20) return fail('bad run');
      moves.push({ row, col });
    }

    await this.sweep(today);
    const me = await this.me(who.id, day);
    if (me.tries >= CHALLENGE_TRIES) return fail('No tries left today.');
    me.tries += 1;

    const ch = await this.challenge(day);
    const result = replayChallenge(ch, moves);
    if (!result.valid) {
      await this.storage.put(`dme:${who.id}`, me);
      return fail(result.error ?? 'bad run');
    }

    const dayRowsKey = `dboard:${day}`;
    const dayHistKey = `dhist:${day}`;
    const weekRowsKey = `dwboard:${me.week}`;
    const weekHistKey = `dwhist:${me.week}`;
    const [rows, h, wrows, wh] = await Promise.all([
      this.storage.get<DailyRow[]>(dayRowsKey).then((r) => r ?? []),
      this.hist(dayHistKey),
      this.storage.get<DailyRow[]>(weekRowsKey).then((r) => r ?? []),
      this.hist(weekHistKey),
    ]);

    const hadScore = me.scored === true;
    const improved = !hadScore || result.score > me.best;
    const now = Date.now();
    if (improved) {
      // Day: move this player's histogram entry and top-list row.
      if (hadScore) histAdd(h, me.best, DAY_BUCKET, -1);
      else h.n += 1;
      histAdd(h, result.score, DAY_BUCKET, 1);
      me.best = result.score;
      me.stars = result.stars;
      me.scored = true;
      const row: DailyRow = { id: who.id, name: who.name, avatar: who.avatar, score: result.score, stars: result.stars, at: now };
      const kept = rows.filter((r) => r.id !== who.id);
      kept.push(row);
      sortRows(kept);
      rows.length = 0;
      rows.push(...kept.slice(0, TOP_SIZE));

      // Week: the total is the sum of each day's best.
      const before = weekTotal(me);
      const wasInWeek = Object.keys(me.weekDays).length > 0;
      me.weekDays[String(day)] = result.score;
      const after = weekTotal(me);
      if (wasInWeek) histAdd(wh, before, WEEK_BUCKET, -1);
      else wh.n += 1;
      histAdd(wh, after, WEEK_BUCKET, 1);
      const wrow: DailyRow = {
        id: who.id,
        name: who.name,
        avatar: who.avatar,
        score: after,
        stars: 0,
        at: now,
        days: Object.keys(me.weekDays).length,
      };
      const wkept = wrows.filter((r) => r.id !== who.id);
      wkept.push(wrow);
      sortRows(wkept);
      wrows.length = 0;
      wrows.push(...wkept.slice(0, TOP_SIZE));

      await this.storage.put({ [dayRowsKey]: rows, [dayHistKey]: h, [weekRowsKey]: wrows, [weekHistKey]: wh });
    }
    await this.storage.put(`dme:${who.id}`, me);

    const ds = standing(who.id, me.best, rows, h, DAY_BUCKET);
    const ws = standing(who.id, weekTotal(me), wrows, wh, WEEK_BUCKET);
    return {
      ok: true,
      score: result.score,
      stars: result.stars,
      improved,
      tries: me.tries,
      me: { score: me.best, stars: me.stars, rank: ds.rank, pct: ds.pct, tries: me.tries },
      players: h.n,
      weekMe: { score: weekTotal(me), stars: 0, rank: ws.rank, pct: ws.pct, days: Object.keys(me.weekDays).length },
      weekPlayers: wh.n,
    };
  }

  /** Today's and this week's boards, plus the caller's place if they are
   *  signed in. Readable by anyone: names and scores are public by design. */
  async board(who: DailyIdentity | null, body: Record<string, unknown>): Promise<DailyBoardResponse> {
    const today = challengeDay();
    const asked = Math.floor(Number(body.day));
    const day = asked === today - 1 ? asked : today;
    const week = weekOf(day);
    const [rows, h, wrows, wh] = await Promise.all([
      this.storage.get<DailyRow[]>(`dboard:${day}`).then((r) => r ?? []),
      this.hist(`dhist:${day}`),
      this.storage.get<DailyRow[]>(`dwboard:${week}`).then((r) => r ?? []),
      this.hist(`dwhist:${week}`),
    ]);
    let me: DailyStanding | null = null;
    let weekMe: DailyStanding | null = null;
    if (who) {
      const rec = await this.storage.get<PlayerDaily>(`dme:${who.id}`);
      if (rec && rec.day === day && rec.scored) {
        const s = standing(who.id, rec.best, rows, h, DAY_BUCKET);
        me = { score: rec.best, stars: rec.stars, rank: s.rank, pct: s.pct, tries: rec.tries };
      }
      if (rec && rec.week === week && Object.keys(rec.weekDays).length) {
        const total = weekTotal(rec);
        const s = standing(who.id, total, wrows, wh, WEEK_BUCKET);
        weekMe = { score: total, stars: 0, rank: s.rank, pct: s.pct, days: Object.keys(rec.weekDays).length };
      }
    }
    return {
      ok: true,
      day,
      week,
      players: h.n,
      top: rows.slice(0, 50),
      me,
      weekPlayers: wh.n,
      weekTop: wrows.slice(0, 50),
      weekMe,
    };
  }
}
