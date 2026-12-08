/**
 * Daily Challenge: a new situation every day, the same for everyone.
 *
 * Each day the generator sets up a mid-game position and gives you a job to
 * do in it: take the board, hold two reactor cores, clear a zone, survive
 * while outnumbered, wipe the rival out. The rival answers every move you
 * make, and it always plays the same way (the computer's best one-ply move),
 * so the day is a fair puzzle with one solution space for the whole world.
 *
 * The week has a shape, like a crossword's: Monday is a one-move warm-up and
 * Sunday is the boss. Knowing tomorrow's mission is part of the pull.
 *
 * Before a day is published the generator plays it itself with an objective-
 * aware machine player. Only positions the machine can clear are kept, and
 * the machine's result becomes the "par" you are scored against. So every
 * mission is solvable, and beating the machine is the three-star goal.
 *
 * Everything is a pure function of the day number. The relay imports this
 * same file to rebuild the day and replay a submitted run, which is what makes
 * the global leaderboard trustworthy: the server never takes a score on faith.
 */
import { GameEngine } from './GameEngine.ts';
import { chooseMove, exposure } from './ai.ts';
import type { CellKind, EngineSnapshot, PlayerConfig } from './types.ts';

export type MissionKind = 'demolition' | 'takeover' | 'core' | 'cleanse' | 'survive' | 'wipeout';

export const CHALLENGE_TRIES = 3;
export const YOU = 0;
export const RIVAL = 1;

/** Day #1 is 1 January 2026. Days roll over at 00:00 UTC, the same instant
 *  everywhere, because the leaderboard is one race for the whole world. */
const EPOCH_UTC = Date.UTC(2026, 0, 1);
const DAY_MS = 86_400_000;

export function challengeDay(now: number = Date.now()): number {
  return Math.floor((now - EPOCH_UTC) / DAY_MS) + 1;
}

export function msUntilNextChallenge(now: number = Date.now()): number {
  const next = EPOCH_UTC + challengeDay(now) * DAY_MS;
  return Math.max(0, next - now);
}

/** League weeks start on Monday (UTC). Day 1 was a Thursday. */
export function weekOf(day: number): number {
  return Math.floor((day + 2) / 7);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(day: number): number {
  return (day + 3) % 7;
}

export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(n: number): number {
  let h = n | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export interface MissionInfo {
  kind: MissionKind;
  name: string;
  /** One-word verb tag for chips and the share line. */
  tag: string;
  /** Lucide-free tiny glyph key the UI draws. */
  glyph: 'blast' | 'grab' | 'core' | 'zone' | 'shield' | 'skull';
}

export const MISSIONS: Record<MissionKind, MissionInfo> = {
  demolition: { kind: 'demolition', name: 'Demolition', tag: 'One shot', glyph: 'blast' },
  takeover: { kind: 'takeover', name: 'Land Grab', tag: 'Takeover', glyph: 'grab' },
  core: { kind: 'core', name: 'Hold the Cores', tag: 'Defend', glyph: 'core' },
  cleanse: { kind: 'cleanse', name: 'Clear the Zone', tag: 'Purge', glyph: 'zone' },
  survive: { kind: 'survive', name: 'Last Stand', tag: 'Survive', glyph: 'shield' },
  wipeout: { kind: 'wipeout', name: 'Boss: Wipeout', tag: 'Boss', glyph: 'skull' },
};

/** The week's shape, indexed by weekday (0 = Sunday). Saturday is a hard
 *  repeat of a midweek mission, picked by the day. */
const SCHEDULE: (MissionKind | 'saturday')[] = ['wipeout', 'demolition', 'takeover', 'core', 'cleanse', 'survive', 'saturday'];
const DIFFICULTY = [5, 1, 2, 3, 3, 4, 4];

export function missionFor(day: number): { kind: MissionKind; difficulty: number } {
  const wd = weekdayOf(day);
  const slot = SCHEDULE[wd];
  const kind: MissionKind = slot === 'saturday' ? (['takeover', 'core', 'cleanse'] as const)[hash(day) % 3] : slot;
  return { kind, difficulty: DIFFICULTY[wd] };
}

export interface DailyChallenge {
  day: number;
  kind: MissionKind;
  difficulty: number;
  rows: number;
  cols: number;
  snapshot: EngineSnapshot;
  /** Your moves. The rival answers each one (not after the last in
   *  Demolition, which is a single shot). */
  moves: number;
  /** Marked cells: the cores, or the zone. Empty for other missions. */
  targets: { row: number; col: number }[];
  /** Mission number: cells to own (takeover), cells to capture (demolition). */
  goal: number;
  /** The machine's result on its own run: cells held at the end, or moves to
   *  win for the boss. Two stars matches it, three beats it. */
  par: number;
  /** How far past par three stars needs (cells). */
  margin: number;
}

/** Plain two-seat roster. The client recolours it; ids are what matter. */
export function challengePlayers(): PlayerConfig[] {
  return [
    { id: YOU, name: 'You', color: 0x3ad9ff, colorLight: 0xc2f2ff, isAlive: true },
    { id: RIVAL, name: 'Rival', color: 0xff3355, colorLight: 0xffb3c0, isAlive: true },
  ];
}

export function engineFor(ch: DailyChallenge, players: PlayerConfig[] = challengePlayers()): GameEngine {
  const e = new GameEngine({ rows: ch.rows, cols: ch.cols, players, kinds: ch.snapshot.kinds });
  const snap = structuredClone(ch.snapshot);
  snap.players = snap.players.map((p) => ({ ...p, ...players.find((q) => q.id === p.id), isAlive: p.isAlive }));
  e.loadSnapshot(snap);
  return e;
}

function clone(engine: GameEngine): GameEngine {
  const c = new GameEngine({ rows: engine.rows, cols: engine.cols, players: engine.players, kinds: engine.kinds });
  c.loadSnapshot(engine.getSnapshot());
  return c;
}

/** The rival's reply. Fixed: the computer's best one-ply move, ties broken
 *  by board order. Identical on every phone and on the relay. */
export function rivalMove(engine: GameEngine): { row: number; col: number } | null {
  if (engine.gameOver || engine.currentPlayer().id !== RIVAL) return null;
  return chooseMove(engine, RIVAL, 1, () => 0);
}

function cellsOf(engine: GameEngine, id: number): number {
  let n = 0;
  for (const row of engine.grid) for (const c of row) if (c.owner === id && c.orbs > 0) n++;
  return n;
}

function orbsOf(engine: GameEngine, id: number): number {
  let n = 0;
  for (const row of engine.grid) for (const c of row) if (c.owner === id) n += c.orbs;
  return n;
}

function coresHeld(ch: { targets: { row: number; col: number }[] }, engine: GameEngine): number {
  return ch.targets.filter((t) => {
    const c = engine.getCell(t.row, t.col);
    return c.owner === YOU && c.orbs > 0;
  }).length;
}

function rivalInZone(ch: { targets: { row: number; col: number }[] }, engine: GameEngine): number {
  return ch.targets.filter((t) => {
    const c = engine.getCell(t.row, t.col);
    return c.owner === RIVAL && c.orbs > 0;
  }).length;
}

// ---------------------------------------------------------------------------
// Judging a run
// ---------------------------------------------------------------------------

export interface RunStatus {
  /** The run is over: out of moves, won, or knocked out. */
  over: boolean;
  /** The mission's objective is met (or, mid-run, currently met). */
  cleared: boolean;
  stars: 0 | 1 | 2 | 3;
  score: number;
  /** The secondary readout: cells held, or captures for Demolition. */
  metric: number;
  movesUsed: number;
  movesLeft: number;
  /** Short live progress line for the HUD. */
  progress: string;
}

/**
 * Where a run stands. `movesUsed` is your moves so far; `bestCapture` is the
 * most cells a single move of yours took (Demolition's measure). Call it after
 * each full round: your move plus the rival's reply.
 */
export function judge(ch: DailyChallenge, engine: GameEngine, movesUsed: number, bestCapture: number): RunStatus {
  const left = Math.max(0, ch.moves - movesUsed);
  const youAlive = engine.players.find((p) => p.id === YOU)?.isAlive !== false;
  const won = engine.gameOver && engine.winner === YOU;
  const lost = engine.gameOver && engine.winner !== YOU;
  const outOfMoves = movesUsed >= ch.moves;
  const over = won || lost || !youAlive || outOfMoves;
  const cells = cellsOf(engine, YOU);

  let cleared = false;
  let stars: 0 | 1 | 2 | 3 = 0;
  let metric = cells;
  let perf = 0;
  let progress = '';

  switch (ch.kind) {
    case 'demolition': {
      metric = bestCapture;
      const g = ch.goal;
      cleared = bestCapture >= Math.ceil(g * 0.6);
      stars = bestCapture >= g ? 3 : bestCapture >= Math.ceil(g * 0.85) ? 2 : cleared ? 1 : 0;
      perf = bestCapture * 20;
      progress = `Captured ${bestCapture} / ${g}`;
      break;
    }
    case 'takeover': {
      cleared = !lost && cells >= ch.goal;
      progress = `Cells ${cells} / ${ch.goal}`;
      break;
    }
    case 'core': {
      const held = coresHeld(ch, engine);
      cleared = !lost && (won || held === ch.targets.length);
      progress = `Cores ${won ? ch.targets.length : held} / ${ch.targets.length}`;
      break;
    }
    case 'cleanse': {
      const inZone = rivalInZone(ch, engine);
      cleared = !lost && inZone === 0;
      progress = inZone === 0 ? 'Zone clear' : `Rival cells in zone: ${inZone}`;
      break;
    }
    case 'survive': {
      cleared = !lost && youAlive && (won || outOfMoves);
      progress = `Alive · ${cells} cells`;
      break;
    }
    case 'wipeout': {
      cleared = won;
      metric = won ? movesUsed : cells;
      progress = won ? `Wiped out in ${movesUsed}` : `Rival orbs ${orbsOf(engine, RIVAL)}`;
      break;
    }
  }

  if (ch.kind === 'wipeout') {
    if (won) {
      stars = movesUsed < ch.par ? 3 : movesUsed <= ch.par ? 2 : 1;
      perf = 400 + (ch.moves - movesUsed) * 150 + cells;
    } else {
      perf = Math.max(0, 200 - orbsOf(engine, RIVAL) * 5);
    }
  } else if (ch.kind !== 'demolition') {
    // A win ends the run early; it counts as holding the whole board.
    const held = won ? Math.max(cells, ch.par + ch.margin) : cells;
    metric = held;
    if (cleared && over) stars = held >= ch.par + ch.margin ? 3 : held >= ch.par ? 2 : 1;
    perf = held * 10 + (won ? (ch.moves - movesUsed) * 60 : 0);
  }

  // Mid-run the objective may be met but nothing is final yet.
  if (!over) stars = 0;
  const score = over ? stars * 1000 + Math.min(999, Math.max(0, Math.round(perf))) : 0;
  return { over, cleared: cleared && over ? true : cleared, stars, score, metric, movesUsed, movesLeft: left, progress };
}

export interface ReplayResult extends RunStatus {
  valid: boolean;
  error?: string;
}

/**
 * Plays a submitted list of your moves from the published position, with the
 * rival answering each one. The relay runs exactly this to score a run.
 */
export function replayChallenge(ch: DailyChallenge, moves: { row: number; col: number }[]): ReplayResult {
  const engine = engineFor(ch);
  let used = 0;
  let bestCapture = 0;
  for (const m of moves) {
    if (used >= ch.moves || engine.gameOver) return { ...judge(ch, engine, used, bestCapture), valid: false, error: 'too many moves' };
    if (engine.currentPlayer().id !== YOU || !engine.canPlay(m.row, m.col)) {
      return { ...judge(ch, engine, used, bestCapture), valid: false, error: 'illegal move' };
    }
    const r = engine.applyMove(m.row, m.col);
    used++;
    bestCapture = Math.max(bestCapture, r.captured);
    if (ch.kind === 'demolition') break;
    const reply = rivalMove(engine);
    if (reply) engine.applyMove(reply.row, reply.col);
  }
  const status = judge(ch, engine, used, bestCapture);
  if (!status.over) return { ...status, valid: false, error: 'run not finished' };
  return { ...status, valid: true };
}

// ---------------------------------------------------------------------------
// Building a day
// ---------------------------------------------------------------------------

/** Plays a seeded half-game that loads cells without tipping them: the dense,
 *  one-orb-short boards where chains live. */
function setUp(engine: GameEngine, rng: () => number, plies: number, bias: number, youBias = 0) {
  for (let i = 0; i < plies && !engine.gameOver; i++) {
    const moves = engine.legalMoves();
    if (!moves.length) return;
    const mover = engine.currentPlayer().id;
    const quiet = moves.filter((m) => engine.getCell(m.row, m.col).orbs + 1 < engine.criticalMass(m.row, m.col));
    // `bias` > 0 lets the rival play its real best move now and then, which
    // is how an outnumbered position is made.
    const lean = mover === RIVAL ? bias : youBias;
    if (lean > 0 && rng() < lean) {
      const m = chooseMove(engine, mover, 0.7, rng);
      if (m) {
        engine.applyMove(m.row, m.col);
        continue;
      }
    }
    let pick: { row: number; col: number };
    if (quiet.length && rng() < 0.95) {
      const weighted = quiet.flatMap((m) => {
        const w = 1 + engine.getCell(m.row, m.col).orbs * 2;
        return Array.from({ length: w }, () => m);
      });
      pick = weighted[Math.floor(rng() * weighted.length)];
    } else {
      pick = moves[Math.floor(rng() * moves.length)];
    }
    engine.applyMove(pick.row, pick.col);
  }
}

/** A few mirrored holes in the lattice, on some days, so boards differ in
 *  shape as well as in position. */
function latticeFor(rows: number, cols: number, rng: () => number): CellKind[][] {
  const kinds: CellKind[][] = Array.from({ length: rows }, () => Array.from({ length: cols }, () => 'normal' as CellKind));
  if (rng() < 0.55) return kinds;
  const pairs = 1 + Math.floor(rng() * 2);
  for (let i = 0; i < pairs; i++) {
    const r = 1 + Math.floor(rng() * (rows - 2));
    const c = Math.floor(rng() * Math.floor(cols / 2));
    kinds[r][c] = 'void';
    kinds[rows - 1 - r][cols - 1 - c] = 'void';
  }
  return kinds;
}

/** The objective-aware machine. It looks one move ahead with the rival's
 *  reply played out, and scores the position for the mission at hand. */
function missionValue(ch: Pick<DailyChallenge, 'kind' | 'targets'>, e: GameEngine): number {
  if (e.gameOver) return e.winner === YOU ? 1e6 : -1e6;
  const mine = cellsOf(e, YOU);
  const theirs = cellsOf(e, RIVAL);
  const base = (orbsOf(e, YOU) - orbsOf(e, RIVAL)) * 2 + (mine - theirs) * 3 - exposure(e, YOU) * 3;
  switch (ch.kind) {
    case 'core':
      return base + coresHeld(ch, e) * 120;
    case 'cleanse':
      return base - rivalInZone(ch, e) * 90;
    case 'survive':
      return mine * 12 - exposure(e, YOU) * 8 + base * 0.3;
    case 'wipeout':
      return base - orbsOf(e, RIVAL) * 6;
    default:
      return base + mine * 6;
  }
}

function machineMove(ch: Pick<DailyChallenge, 'kind' | 'targets'>, engine: GameEngine): { row: number; col: number } | null {
  let best: { row: number; col: number } | null = null;
  let bestScore = -Infinity;
  // One-ply first, then the rival's reply played out for the strongest few:
  // cheap enough to build a day on a phone or the relay.
  const first = engine
    .legalMoves()
    .map((m) => {
      const e = clone(engine);
      e.applyMove(m.row, m.col);
      return { m, e, s: missionValue(ch, e) };
    })
    .sort((a, b) => b.s - a.s)
    .slice(0, ch.kind === 'wipeout' ? 12 : 6);
  for (const { m, e } of first) {
    const reply = rivalMove(e);
    if (reply) e.applyMove(reply.row, reply.col);
    const s = missionValue(ch, e);
    if (s > bestScore) {
      bestScore = s;
      best = m;
    }
  }
  return best;
}

/** Plays the machine through the mission. Returns its moves and status. */
function machineRun(ch: DailyChallenge, maxMoves: number): { moves: { row: number; col: number }[]; status: RunStatus } {
  const engine = engineFor(ch);
  const moves: { row: number; col: number }[] = [];
  const probe = { ...ch, moves: maxMoves };
  for (let i = 0; i < maxMoves && !engine.gameOver; i++) {
    const m = machineMove(ch, engine);
    if (!m) break;
    moves.push(m);
    engine.applyMove(m.row, m.col);
    const reply = rivalMove(engine);
    if (reply) engine.applyMove(reply.row, reply.col);
    if (engine.gameOver) break;
  }
  return { moves, status: judge(probe, engine, moves.length, 0) };
}

function cornerRival(engine: GameEngine, rng: () => number) {
  const rival: { row: number; col: number }[] = [];
  for (let r = 0; r < engine.rows; r++) {
    for (let c = 0; c < engine.cols; c++) {
      const cell = engine.getCell(r, c);
      if (cell.owner === RIVAL && cell.orbs > 0) rival.push({ row: r, col: c });
    }
  }
  if (!rival.length) return;
  const anchor = rival[Math.floor(rng() * rival.length)];
  const keep = rival
    .map((p) => ({ p, d: Math.abs(p.row - anchor.row) + Math.abs(p.col - anchor.col) }))
    .filter((x) => x.d <= 2)
    .sort((a, b) => a.d - b.d)
    .slice(0, 4)
    .map((x) => x.p);
  const snap = engine.getSnapshot();
  for (const p of rival) {
    if (keep.some((k) => k.row === p.row && k.col === p.col)) continue;
    snap.grid[p.row][p.col].owner = null;
    snap.grid[p.row][p.col].orbs = 0;
  }
  engine.loadSnapshot(snap);
}

function sizeFor(kind: MissionKind): { rows: number; cols: number } {
  if (kind === 'wipeout') return { rows: 6, cols: 5 };
  if (kind === 'demolition') return { rows: 8, cols: 6 };
  return { rows: 8, cols: 6 };
}

function pickCores(engine: GameEngine, rng: () => number): { row: number; col: number }[] | null {
  const pool: { row: number; col: number }[] = [];
  for (let r = 0; r < engine.rows; r++) {
    for (let c = 0; c < engine.cols; c++) {
      if (engine.isVoid(r, c)) continue;
      const cell = engine.getCell(r, c);
      if (cell.owner === RIVAL && cell.orbs > 0) pool.push({ row: r, col: c });
    }
  }
  if (pool.length < 2) return null;
  const a = pool[Math.floor(rng() * pool.length)];
  const far = pool.filter((p) => Math.abs(p.row - a.row) + Math.abs(p.col - a.col) >= 3);
  if (!far.length) return null;
  const b = far[Math.floor(rng() * far.length)];
  return [a, b];
}

function pickZone(engine: GameEngine, rng: () => number): { row: number; col: number }[] | null {
  // A 2×3 or 3×2 block holding at least three rival cells.
  const tries: { row: number; col: number }[][] = [];
  for (const [h, w] of [
    [2, 3],
    [3, 2],
  ]) {
    for (let r = 0; r + h <= engine.rows; r++) {
      for (let c = 0; c + w <= engine.cols; c++) {
        const cells: { row: number; col: number }[] = [];
        let rival = 0;
        for (let y = r; y < r + h; y++) {
          for (let x = c; x < c + w; x++) {
            if (engine.isVoid(y, x)) continue;
            cells.push({ row: y, col: x });
            const cell = engine.getCell(y, x);
            if (cell.owner === RIVAL && cell.orbs > 0) rival++;
          }
        }
        if (rival >= 3 && rival <= 5) tries.push(cells);
      }
    }
  }
  if (!tries.length) return null;
  return tries[Math.floor(rng() * tries.length)];
}

/**
 * Builds day `day`'s challenge. Tries seeded set-ups until one makes a good
 * mission the machine can clear, and keeps the machine's result as par.
 */
export function buildChallenge(day: number): DailyChallenge {
  const { kind, difficulty } = missionFor(day);
  const { rows, cols } = sizeFor(kind);
  let fallback: DailyChallenge | null = null;
  let lastBase: DailyChallenge | null = null;

  for (let attempt = 0; attempt < (kind === 'wipeout' ? 140 : kind === 'demolition' ? 40 : 80); attempt++) {
    const rng = mulberry(hash(day * 7919 + attempt * 104729 + 17));
    const kinds = latticeFor(rows, cols, rng);
    const engine = new GameEngine({ rows, cols, players: challengePlayers(), kinds });
    const bias = kind === 'survive' ? 0.75 : kind === 'core' || kind === 'cleanse' ? 0.3 : 0;
    const youBias = kind === 'wipeout' ? 0.5 : 0;
    const plies = 2 * (kind === 'wipeout' ? 11 + Math.floor(rng() * 4) : kind === 'demolition' ? 18 + Math.floor(rng() * 8) : 14 + Math.floor(rng() * 6));
    setUp(engine, rng, plies, bias, youBias);
    // The boss is cornered: the rival keeps one small pocket of cells and
    // you have to finish it before it breaks out.
    if (kind === 'wipeout' && !engine.gameOver) cornerRival(engine, rng);
    if (engine.gameOver || engine.currentPlayer().id !== YOU) continue;
    if (engine.players.some((p) => !p.isAlive)) continue;

    const mine = cellsOf(engine, YOU);
    const theirs = cellsOf(engine, RIVAL);
    if (mine < 2 || theirs < 2) continue;

    const base: DailyChallenge = {
      day,
      kind,
      difficulty,
      rows,
      cols,
      snapshot: engine.getSnapshot(),
      moves: 3,
      targets: [],
      goal: 0,
      par: 0,
      margin: 2,
    };

    if (kind === 'demolition') {
      let best = 0;
      let atBest = 0;
      for (const m of engine.legalMoves()) {
        const e = clone(engine);
        const r = e.applyMove(m.row, m.col);
        if (r.captured > best) {
          best = r.captured;
          atBest = 1;
        } else if (r.captured === best) atBest++;
      }
      const ch = { ...base, moves: 1, goal: best, par: best, margin: 0 };
      if (!fallback || best > fallback.goal) fallback = ch;
      if (best >= 5 && atBest <= 2) return ch;
      continue;
    }

    lastBase = { ...base, kind: 'takeover', moves: 3, targets: [] };
    if (kind === 'survive') {
      if (theirs < mine * 1.6 || mine < 3) continue;
      base.moves = 4;
    }
    if (kind === 'takeover') base.moves = difficulty >= 4 ? 4 : 3;
    if (kind === 'core') {
      const cores = pickCores(engine, rng);
      if (!cores) continue;
      base.targets = cores;
      base.moves = 3;
    }
    if (kind === 'cleanse') {
      const zone = pickZone(engine, rng);
      if (!zone) continue;
      base.targets = zone;
      base.moves = 3;
    }

    if (kind === 'wipeout') {
      if (theirs > 5) continue;
      const run = machineRun({ ...base, moves: 7 }, 7);
      const won = run.status.over && run.status.cleared;
      if (!won || run.moves.length < 3) continue;
      const ch = { ...base, moves: run.moves.length + 1, par: run.moves.length, margin: 0 };
      return ch;
    }

    const run = machineRun(base, base.moves);
    const held = run.status.metric;
    if (kind === 'takeover') {
      // The machine sets par; clearing asks for a little less.
      const ch = { ...base, par: held, goal: Math.max(mine + 2, held - 2), margin: Math.max(2, Math.round(held * 0.15)) };
      if (held <= mine + 1) continue;
      return ch;
    }
    if (!run.status.cleared) continue;
    return { ...base, par: held, margin: Math.max(2, Math.round(held * 0.15)) };
  }

  // Rare: no position made the mission. Demolition keeps its best near-miss;
  // anything else becomes a Land Grab the machine is known to clear.
  if (fallback) return fallback;
  if (lastBase) {
    const start = cellsOf(engineFor(lastBase), YOU);
    const run = machineRun(lastBase, lastBase.moves);
    const held = run.status.metric;
    return { ...lastBase, par: held, goal: Math.min(held, Math.max(start + 1, held - 2)), margin: Math.max(2, Math.round(held * 0.15)) };
  }
  const engine = new GameEngine({ rows, cols, players: challengePlayers() });
  return {
    day,
    kind: 'takeover',
    difficulty: 1,
    rows,
    cols,
    snapshot: engine.getSnapshot(),
    moves: 3,
    targets: [],
    goal: 3,
    par: 4,
    margin: 2,
  };
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

export function missionBrief(ch: DailyChallenge): { title: string; brief: string; objective: string } {
  const n = ch.moves;
  const mv = (k: number) => `${k} move${k === 1 ? '' : 's'}`;
  switch (ch.kind) {
    case 'demolition':
      return {
        title: 'Demolition',
        brief: 'The rival has packed the board. You get one shot to tear it down.',
        objective: `Capture ${Math.ceil(ch.goal * 0.6)}+ cells in a single move. The perfect shot takes ${ch.goal}.`,
      };
    case 'takeover':
      return {
        title: 'Land Grab',
        brief: `Even fight, open board. The rival answers every move you make.`,
        objective: `Own ${ch.goal}+ cells after ${mv(n)}. The machine held ${ch.par}.`,
      };
    case 'core':
      return {
        title: 'Hold the Cores',
        brief: 'Two reactor cores sit in rival hands. Take them and keep them.',
        objective: `Own both marked cores after ${mv(n)}, once the rival has answered.`,
      };
    case 'cleanse':
      return {
        title: 'Clear the Zone',
        brief: 'The rival has dug into the marked zone. Burn it out.',
        objective: `Leave no rival orbs in the zone after ${mv(n)}.`,
      };
    case 'survive':
      return {
        title: 'Last Stand',
        brief: "You're badly outnumbered and the rival smells blood.",
        objective: `Stay alive through ${mv(n)}. Hold as many cells as you can; the machine kept ${ch.par}.`,
      };
    case 'wipeout':
      return {
        title: 'Boss: Wipeout',
        brief: 'Sunday boss. Finish the rival off before it regroups.',
        objective: `Eliminate the rival within ${mv(n)}. The machine needed ${ch.par}.`,
      };
  }
}

/** Star string for share text and HUD, e.g. ★★☆. */
export function starText(stars: number): string {
  return '★★★'.slice(0, stars) + '☆☆☆'.slice(0, 3 - stars);
}

export function challengeShareText(
  ch: DailyChallenge,
  result: { stars: number; score: number },
  extra: { rank?: number; pct?: number; streak: number },
  link: string
): string {
  const lines = [`FISSILE Daily #${ch.day} · ${MISSIONS[ch.kind].name}`, `${starText(result.stars)}  ${result.score.toLocaleString('en-US')} pts`];
  if (extra.rank) lines.push(`🌍 #${extra.rank}${extra.pct !== undefined ? ` · top ${Math.max(1, Math.round(100 - extra.pct * 100))}%` : ''}`);
  if (extra.streak > 1) lines.push(`🔥 ${extra.streak}-day streak`);
  lines.push(link);
  return lines.join('\n');
}

/** League tier from the share of the week's players you are ahead of. */
export const LEAGUES = [
  { key: 'ember', name: 'Ember', min: 0 },
  { key: 'flare', name: 'Flare', min: 0.4 },
  { key: 'plasma', name: 'Plasma', min: 0.7 },
  { key: 'fusion', name: 'Fusion', min: 0.9 },
  { key: 'supernova', name: 'Supernova', min: 0.98 },
] as const;

export function leagueFor(pct: number): (typeof LEAGUES)[number] {
  let out: (typeof LEAGUES)[number] = LEAGUES[0];
  for (const l of LEAGUES) if (pct >= l.min) out = l;
  return out;
}

/** The machine's own line through a day: what par was set by. */
export function machineSolution(ch: DailyChallenge): { row: number; col: number }[] {
  if (ch.kind === 'demolition') {
    const engine = engineFor(ch);
    let best: { row: number; col: number } | null = null;
    let top = -1;
    for (const m of engine.legalMoves()) {
      const e = clone(engine);
      const r = e.applyMove(m.row, m.col);
      if (r.captured > top) {
        top = r.captured;
        best = m;
      }
    }
    return best ? [best] : [];
  }
  return machineRun(ch, ch.moves).moves;
}
