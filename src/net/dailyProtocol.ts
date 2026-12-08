/** Wire shapes for the Daily Challenge leaderboard, shared by the relay and
 *  the client. */

export interface DailyRow {
  id: string;
  name: string;
  avatar: string;
  score: number;
  stars: number;
  /** When the score was set; earlier wins a tie. */
  at: number;
  /** Weekly rows only: days played this week. */
  days?: number;
}

export interface DailyStanding {
  score: number;
  stars: number;
  /** 1-based. Exact inside the top list, estimated outside it. */
  rank: number;
  /** Share of the field this score is ahead of, 0..1. */
  pct: number;
  tries?: number;
  days?: number;
}

export interface DailyBoardResponse {
  ok: boolean;
  error?: string;
  day: number;
  week: number;
  players: number;
  top: DailyRow[];
  me: DailyStanding | null;
  weekPlayers: number;
  weekTop: DailyRow[];
  weekMe: DailyStanding | null;
}

export interface DailySubmitResponse {
  ok: boolean;
  error?: string;
  /** This run, as the relay scored it from the replayed moves. */
  score: number;
  stars: number;
  /** Did it beat your previous best today? */
  improved: boolean;
  tries: number;
  me: DailyStanding | null;
  players: number;
  weekMe: DailyStanding | null;
  weekPlayers: number;
}
