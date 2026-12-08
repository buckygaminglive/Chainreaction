import type { CellKind, CellKindGrid } from './cells.ts';
import type { Cell, CellEffect, EngineSnapshot, GameConfig, MoveEvent, MoveResult, PlayerConfig, PowersState } from './types.ts';
import { makeRng } from './cells.ts';
import { EFFECT_TURNS, POWERS, POWER_CHAIN, POWER_SLOTS, drawPower, type PowerKey } from './powers.ts';

const MAX_WAVES = 400;
/** The burn-out always ends well inside this; it is only a backstop. */
const MAX_AFTERGLOW_WAVES = 40;

export class GameEngine {
  rows: number;
  cols: number;
  players: PlayerConfig[];
  grid: Cell[][];
  kinds: CellKindGrid;
  currentPlayerIndex = 0;
  gameOver = false;
  winner: number | null = null;
  /** Set in Team Battle: the side that took the match, rather than a player. */
  winningTeam: number | null = null;
  private hasMoved = new Set<number>();
  /** Powers (Chaos). Null when they are off. */
  powers: PowersState | null = null;

  constructor(config: GameConfig) {
    this.rows = config.rows;
    this.cols = config.cols;
    this.players = config.players.map((p) => ({ ...p, isAlive: true }));
    this.kinds =
      config.kinds ??
      Array.from({ length: config.rows }, () =>
        Array.from({ length: config.cols }, () => 'normal' as CellKind)
      );
    this.grid = this.buildGrid();
    if (config.powers) this.powers = { seed: config.powers.seed >>> 0, turnNo: 0, held: [], effects: [], skips: [] };
  }

  // ---------- powers ----------
  /** The powers a player is holding. */
  heldBy(playerId: number): PowerKey[] {
    return this.powers?.held.find(([id]) => id === playerId)?.[1] ?? [];
  }

  effectAt(r: number, c: number, kind: CellEffect['kind']): CellEffect | undefined {
    return this.powers?.effects.find((e) => e.kind === kind && e.row === r && e.col === c);
  }

  private isEnemy(owner: number | null, playerId: number): boolean {
    if (owner === null || owner === playerId) return false;
    if (this.isTeamGame && this.teamOf(owner) === this.teamOf(playerId)) return false;
    return true;
  }

  private area(r: number, c: number): { row: number; col: number }[] {
    const out: { row: number; col: number }[] = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const nr = r + dr, nc = c + dc;
      if (this.inBounds(nr, nc) && !this.isVoid(nr, nc)) out.push({ row: nr, col: nc });
    }
    return out;
  }

  /** Whether the player to move may use this power on this cell (or with no
   *  cell, for a power that takes none). */
  canUsePower(power: PowerKey, r?: number, c?: number): boolean {
    if (!this.powers || this.gameOver) return false;
    const me = this.currentPlayer();
    if (!me.isAlive || !this.heldBy(me.id).includes(power)) return false;
    const spec = POWERS[power];
    if (spec.target === 'none') return r === undefined && c === undefined;
    if (r === undefined || c === undefined || !this.inBounds(r, c) || this.isVoid(r, c)) return false;
    const cell = this.getCell(r, c);
    switch (power) {
      case 'bomb':
      case 'shield':
        return cell.owner === me.id && cell.orbs > 0 && !(power === 'shield' && this.effectAt(r, c, 'shield'));
      // Any enemy cell with orbs on it, shielded or frozen or not: taking it
      // wipes whatever effect was on it. (It used to refuse primed cells and
      // shielded ones, so Steal often said there was nowhere to use it.)
      case 'steal':
        return this.isEnemy(cell.owner, me.id) && cell.orbs > 0;
      case 'freeze':
        return this.isEnemy(cell.owner, me.id) && cell.orbs > 0 && !this.effectAt(r, c, 'freeze') && !this.effectAt(r, c, 'shield');
      case 'surge':
        return this.area(r, c).some((p) => this.getCell(p.row, p.col).owner === me.id && this.getCell(p.row, p.col).orbs > 0);
      case 'blackhole':
        return this.area(r, c).some((p) => this.getCell(p.row, p.col).orbs > 0);
      default:
        return false;
    }
  }

  /** Every cell the player to move could aim this power at. */
  powerTargets(power: PowerKey): { row: number; col: number }[] {
    const out: { row: number; col: number }[] = [];
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) if (this.canUsePower(power, r, c)) out.push({ row: r, col: c });
    return out;
  }

  /** A big enough chain earns the mover a power, if they have room for one. */
  private maybeAward(playerId: number, chain: number, events: MoveEvent[]) {
    const pw = this.powers;
    if (!pw || this.gameOver || chain < POWER_CHAIN) return;
    const held = this.heldBy(playerId);
    if (held.length >= POWER_SLOTS) return;
    const roll = makeRng((pw.seed ^ Math.imul(pw.turnNo + 1, 2654435761)) >>> 0)();
    const power = drawPower(roll);
    const next = [...held, power];
    pw.held = [...pw.held.filter(([id]) => id !== playerId), [playerId, next]];
    events.push({ type: 'power', player: playerId, power });
  }

  /** The player who just moved has finished a turn: their freezes and shields
   *  count down. */
  private endTurnOf(playerId: number) {
    const pw = this.powers;
    if (!pw) return;
    for (const e of pw.effects) if (e.player === playerId) e.turns--;
    pw.effects = pw.effects.filter((e) => e.turns > 0);
  }

  /** Hands the turn on, passing over anyone a Time Warp skipped. */
  private nextTurn(events: MoveEvent[]) {
    this.advanceTurn();
    const pw = this.powers;
    for (let guard = 0; pw && guard < this.players.length; guard++) {
      const id = this.currentPlayer().id;
      if (!pw.skips.includes(id) || this.aliveCount() < 2) break;
      pw.skips = pw.skips.filter((s) => s !== id);
      events.push({ type: 'skip', player: id });
      this.endTurnOf(id);
      this.advanceTurn();
    }
    events.push({ type: 'turnChange', player: this.currentPlayer().id });
  }

  /** Ends a power or a move: knock-outs, the win, or the next turn. */
  private finish(player: PlayerConfig, events: MoveEvent[]) {
    this.checkEliminations(events);
    const decided = this.isTeamGame ? this.aliveTeams().length <= 1 : this.aliveCount() <= 1;
    if (decided && this.hasMoved.size > 1) {
      this.gameOver = true;
      const survivor = this.players.find((p) => p.isAlive);
      this.winner = survivor ? survivor.id : player.id;
      this.winningTeam = this.isTeamGame ? this.teamOf(this.winner) ?? null : null;
      events.push({ type: 'win', player: this.winner });
    } else {
      this.endTurnOf(player.id);
      this.nextTurn(events);
    }
  }

  /**
   * Uses a power in place of a move. Returns the same kind of result as a move,
   * so it is shown, scored and sent online the same way. Illegal uses do
   * nothing and return no events.
   */
  usePower(power: PowerKey, r?: number, c?: number): MoveResult {
    const events: MoveEvent[] = [];
    const none = { events, gameOver: this.gameOver, winner: this.winner, chain: 0, captured: 0 };
    if (!this.canUsePower(power, r, c) || !this.powers) return none;
    const pw = this.powers;
    const player = this.currentPlayer();
    const held = [...this.heldBy(player.id)];
    held.splice(held.indexOf(power), 1);
    pw.held = [...pw.held.filter(([id]) => id !== player.id), [player.id, held]];
    pw.turnNo++;
    this.hasMoved.add(player.id);
    const enemyBefore = this.enemyCellCount(player.id);
    events.push(r === undefined ? { type: 'usePower', player: player.id, power } : { type: 'usePower', player: player.id, power, row: r, col: c });
    let chain = 0;
    switch (power) {
      case 'bomb': {
        const cell = this.getCell(r!, c!);
        cell.orbs = Math.max(cell.orbs, this.criticalMass(r!, c!));
        chain = this.resolveExplosions(player.id, events);
        break;
      }
      case 'surge': {
        const cells = this.area(r!, c!).filter((p) => this.getCell(p.row, p.col).owner === player.id && this.getCell(p.row, p.col).orbs > 0);
        for (const p of cells) this.getCell(p.row, p.col).orbs++;
        events.push({ type: 'surge', player: player.id, cells: cells.map((p) => ({ ...p, orbs: this.getCell(p.row, p.col).orbs })) });
        chain = this.resolveExplosions(player.id, events);
        break;
      }
      case 'steal': {
        const cell = this.getCell(r!, c!);
        const from = cell.owner!;
        // The cell changes hands exactly as it stands: every orb, now yours.
        cell.owner = player.id;
        pw.effects = pw.effects.filter((e) => !(e.row === r && e.col === c));
        events.push({ type: 'steal', player: player.id, row: r!, col: c!, from });
        break;
      }
      case 'blackhole': {
        const cells = this.area(r!, c!);
        for (const p of cells) { const cell = this.getCell(p.row, p.col); cell.orbs = 0; cell.owner = null; }
        pw.effects = pw.effects.filter((e) => !cells.some((p) => p.row === e.row && p.col === e.col));
        events.push({ type: 'blackhole', player: player.id, cells });
        break;
      }
      case 'freeze':
      case 'shield': {
        const owner = this.getCell(r!, c!).owner!;
        // A shield counts down on its owner's turns, starting with this one, so it
        // gets one extra to cover two full rounds of enemy moves.
        const effect: CellEffect = { kind: power, row: r!, col: c!, player: power === 'freeze' ? owner : player.id, turns: power === 'freeze' ? EFFECT_TURNS : EFFECT_TURNS + 1 };
        pw.effects.push(effect);
        events.push({ type: 'effect', effect: { ...effect } });
        break;
      }
      case 'timewarp': {
        // The next player still in the game after this one.
        let i = this.currentPlayerIndex;
        for (let k = 0; k < this.players.length; k++) { i = (i + 1) % this.players.length; if (this.players[i].isAlive) break; }
        const victim = this.players[i].id;
        if (victim !== player.id && !pw.skips.includes(victim)) pw.skips.push(victim);
        break;
      }
    }
    const captured = Math.max(0, enemyBefore - this.enemyCellCount(player.id));
    this.finish(player, events);
    return { events, gameOver: this.gameOver, winner: this.winner, chain, captured };
  }

  kindAt(r: number, c: number): CellKind {
    return this.kinds[r]?.[c] ?? 'normal';
  }

  /** A dead site. It holds nothing, can't be played, and is skipped by
   *  `neighborsOf` — which is the whole implementation of it: adjacent cells
   *  lose a neighbour and therefore a point of critical mass automatically. */
  isVoid(r: number, c: number): boolean {
    return this.kindAt(r, c) === 'void';
  }

  private buildGrid(): Cell[][] {
    const grid: Cell[][] = [];
    for (let r = 0; r < this.rows; r++) {
      const row: Cell[] = [];
      for (let c = 0; c < this.cols; c++) {
        row.push({ row: r, col: c, owner: null, orbs: 0 });
      }
      grid.push(row);
    }
    return grid;
  }

  getCell(r: number, c: number): Cell {
    return this.grid[r][c];
  }

  inBounds(r: number, c: number): boolean {
    return r >= 0 && r < this.rows && c >= 0 && c < this.cols;
  }

  neighborsOf(r: number, c: number): { row: number; col: number }[] {
    const deltas = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    const result: { row: number; col: number }[] = [];
    for (const [dr, dc] of deltas) {
      const nr = r + dr;
      const nc = c + dc;
      if (this.inBounds(nr, nc) && !this.isVoid(nr, nc)) result.push({ row: nr, col: nc });
    }
    return result;
  }

  criticalMass(r: number, c: number): number {
    const neighbours = this.neighborsOf(r, c).length;
    switch (this.kindAt(r, c)) {
      // Floored at 2 on purpose. A catalyst corner would otherwise go critical
      // at a single orb, and a site that ejects the instant it is touched can
      // never be held — it stops being a position you play around and becomes
      // one you avoid.
      case 'catalyst':
        return Math.max(2, neighbours - 1);
      case 'damper':
        return neighbours + 1;
      default:
        return neighbours;
    }
  }

  currentPlayer(): PlayerConfig {
    return this.players[this.currentPlayerIndex];
  }

  canPlay(r: number, c: number): boolean {
    if (this.gameOver) return false;
    if (!this.inBounds(r, c)) return false;
    if (this.isVoid(r, c)) return false;
    const cell = this.getCell(r, c);
    const player = this.currentPlayer();
    if (!player.isAlive) return false;
    if (this.effectAt(r, c, 'freeze')) return false;
    return cell.owner === null || cell.owner === player.id;
  }

  aliveCount(): number {
    return this.players.filter((p) => p.isAlive).length;
  }

  /** True when the roster is split into sides. */
  get isTeamGame(): boolean {
    return this.players.some((p) => p.team !== undefined);
  }

  teamOf(playerId: number): number | undefined {
    return this.players.find((p) => p.id === playerId)?.team;
  }

  /** Sides with at least one player still standing. */
  private aliveTeams(): number[] {
    const teams = new Set<number>();
    for (const p of this.players) {
      if (p.isAlive && p.team !== undefined) teams.add(p.team);
    }
    return Array.from(teams);
  }

  /** Every legal cell for the player to move in right now. Used by Blitz's
   *  turn timer to auto-play rather than skip — skipping a turn would leave a
   *  player who has never placed an orb un-eliminable and stall the match. */
  legalMoves(): { row: number; col: number }[] {
    const moves: { row: number; col: number }[] = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (this.canPlay(r, c)) moves.push({ row: r, col: c });
      }
    }
    return moves;
  }

  private playerOrbTotal(playerId: number): number {
    let total = 0;
    for (const row of this.grid) {
      for (const cell of row) {
        if (cell.owner === playerId) total += cell.orbs;
      }
    }
    return total;
  }

  /** The single side that owns every orb currently on the board, or null if
   *  the board is empty or contested. A "side" is a team where there are
   *  teams and a player everywhere else, so the cascade guard below works
   *  unchanged in Team Battle — a board held entirely by one team is just as
   *  decided as one held by a single player. */
  private soleSideOwner(): number | null {
    let side: number | null = null;
    for (const row of this.grid) {
      for (const cell of row) {
        if (cell.owner === null || cell.orbs <= 0) continue;
        const s = this.isTeamGame ? this.teamOf(cell.owner) ?? cell.owner : cell.owner;
        if (side === null) side = s;
        else if (side !== s) return null;
      }
    }
    return side;
  }

  applyMove(r: number, c: number): MoveResult {
    const events: MoveEvent[] = [];
    if (!this.canPlay(r, c)) {
      return { events, gameOver: this.gameOver, winner: this.winner, chain: 0, captured: 0 };
    }

    const player = this.currentPlayer();
    if (this.powers) this.powers.turnNo++;
    const enemyCellsBefore = this.enemyCellCount(player.id);
    const cell = this.getCell(r, c);
    cell.owner = player.id;
    cell.orbs += 1;
    this.hasMoved.add(player.id);
    events.push({ type: 'place', row: r, col: c, player: player.id, orbs: cell.orbs });

    const chain = this.resolveExplosions(player.id, events);
    this.maybeAward(player.id, chain, events);
    this.checkEliminations(events);
    // Cells taken off opponents. A cell can only stop belonging to an opponent
    // by being converted to the mover — an ejection claims the neighbour before
    // it can ever go critical itself — so the drop is exactly the capture count.
    const captured = Math.max(0, enemyCellsBefore - this.enemyCellCount(player.id));

    // A side is out only when every player on it is — that is the whole of
    // Team Battle's win condition.
    const decided = this.isTeamGame ? this.aliveTeams().length <= 1 : this.aliveCount() <= 1;
    if (decided && this.hasMoved.size > 1) {
      this.gameOver = true;
      const survivor = this.players.find((p) => p.isAlive);
      this.winner = survivor ? survivor.id : player.id;
      this.winningTeam = this.isTeamGame ? this.teamOf(this.winner) ?? null : null;
      events.push({ type: 'win', player: this.winner });
    } else {
      this.endTurnOf(player.id);
      this.nextTurn(events);
    }

    return { events, gameOver: this.gameOver, winner: this.winner, chain, captured };
  }

  /** Resolves the cascade this move set off, wave by wave. Returns the number
   *  of waves it took. */
  private resolveExplosions(playerId: number, events: MoveEvent[]): number {
    // Everyone having placed at least once is what makes an all-one-colour
    // board terminal — until then a player with no orbs yet is still in the
    // game, so the cascade has to be played out in full.
    const allHaveMoved = this.players.every((p) => this.hasMoved.has(p.id));
    let wave = 0;
    while (wave < MAX_WAVES) {
      // A board where one player owns every orb is already decided, and once
      // it is also saturated the cascade genuinely never ends — each cell
      // keeps being pushed back over critical mass by its neighbours, forever.
      // Cutting out here is what stops a winning move from spinning through
      // hundreds of pointless waves; no further wave could change the outcome.
      if (allHaveMoved && this.soleSideOwner() !== null) break;

      const exploding: Cell[] = [];
      for (const row of this.grid) {
        for (const cell of row) {
          if (cell.orbs >= this.criticalMass(cell.row, cell.col) && cell.owner !== null) {
            exploding.push(cell);
          }
        }
      }
      if (exploding.length === 0) break;

      for (const cell of exploding) {
        const mass = this.criticalMass(cell.row, cell.col);
        const targets = this.neighborsOf(cell.row, cell.col);
        cell.orbs -= mass;
        if (cell.orbs <= 0) {
          cell.orbs = 0;
          cell.owner = null;
        }
        // A shielded cell soaks up an enemy's orb instead of being taken.
        const landed = this.powers
          ? targets.filter((t) => { const s = this.effectAt(t.row, t.col, 'shield'); return !s || s.player === playerId || !this.isEnemy(s.player, playerId); })
          : targets;
        for (const t of landed) {
          const neighbor = this.getCell(t.row, t.col);
          neighbor.owner = playerId;
          neighbor.orbs += 1;
        }
        events.push({ type: 'explode', row: cell.row, col: cell.col, player: playerId, wave, targets: landed });
      }
      wave++;
    }
    return wave;
  }

  /**
   * Carries a won board's reaction on, for show. The rules stop a cascade the
   * moment one side owns everything, since nothing after that can matter and on
   * a full board it would never end; stopping dead is a poor reward for the
   * winning move, though. After `free` waves the reaction starts to burn out:
   * each blast loses some of its orbs, so it dies down by itself instead of
   * being cut off.
   *
   * Only ever run on a copy of a finished game. It changes the board and no
   * result, so it takes no part in who won, the scores, or staying in sync.
   */
  continueReaction(playerId: number, firstWave: number, free: number): MoveEvent[] {
    const events: MoveEvent[] = [];
    for (let k = 0; k < MAX_AFTERGLOW_WAVES; k++) {
      const exploding = this.grid.flat().filter((c) => c.owner !== null && c.orbs >= this.criticalMass(c.row, c.col));
      if (exploding.length === 0) break;
      // One orb lost per blast at first, then more, until nothing is left to go.
      const lost = k < free ? 0 : 1 + Math.floor((k - free) / 4);
      for (const cell of exploding) {
        const all = this.neighborsOf(cell.row, cell.col);
        const skip = (cell.row * 7 + cell.col * 13 + k) % Math.max(1, all.length);
        const targets = all.filter((_, i) => (i - skip + all.length) % all.length >= lost);
        cell.orbs = Math.max(0, cell.orbs - this.criticalMass(cell.row, cell.col));
        if (cell.orbs === 0) cell.owner = null;
        for (const t of targets) {
          const n = this.getCell(t.row, t.col);
          n.owner = playerId;
          n.orbs += 1;
        }
        events.push({ type: 'explode', row: cell.row, col: cell.col, player: playerId, wave: firstWave + k, targets });
      }
    }
    return events;
  }

  /** Cells held by someone actually opposing this player — a teammate's cells
   *  are not a capture target, so taking one would not count as a capture. */
  private enemyCellCount(playerId: number): number {
    const myTeam = this.teamOf(playerId);
    let total = 0;
    for (const row of this.grid) {
      for (const cell of row) {
        if (cell.owner === null || cell.owner === playerId) continue;
        if (this.isTeamGame && myTeam !== undefined && this.teamOf(cell.owner) === myTeam) continue;
        total++;
      }
    }
    return total;
  }

  private checkEliminations(events: MoveEvent[]) {
    for (const p of this.players) {
      if (!p.isAlive) continue;
      if (this.hasMoved.has(p.id) && this.playerOrbTotal(p.id) === 0) {
        p.isAlive = false;
        events.push({ type: 'eliminate', player: p.id });
        if (this.powers) this.dropPowersOf(p.id);
      }
    }
  }

  private dropPowersOf(playerId: number) {
    const pw = this.powers!;
    pw.effects = pw.effects.filter((e) => e.player !== playerId);
    pw.skips = pw.skips.filter((s) => s !== playerId);
    pw.held = pw.held.filter(([id]) => id !== playerId);
  }

  /**
   * Takes a player out of the match: they left, or ran out of turns on the
   * clock. Their orbs are cleared rather than handed to anyone, so nobody is
   * gifted a board, and the match ends if only one side is left standing.
   * Deterministic, so the relay and every client can apply it and stay in sync.
   */
  forfeit(playerId: number): MoveResult {
    const events: MoveEvent[] = [];
    const player = this.players.find((p) => p.id === playerId);
    if (!player || !player.isAlive || this.gameOver) {
      return { events, gameOver: this.gameOver, winner: this.winner, chain: 0, captured: 0 };
    }
    const wasCurrent = this.currentPlayer().id === playerId;
    for (const row of this.grid) {
      for (const cell of row) {
        if (cell.owner === playerId) {
          cell.owner = null;
          cell.orbs = 0;
        }
      }
    }
    player.isAlive = false;
    this.hasMoved.add(playerId);
    events.push({ type: 'eliminate', player: playerId });
    if (this.powers) this.dropPowersOf(playerId);

    const decided = this.isTeamGame ? this.aliveTeams().length <= 1 : this.aliveCount() <= 1;
    if (decided) {
      const survivor = this.players.find((p) => p.isAlive);
      if (survivor) {
        this.gameOver = true;
        this.winner = survivor.id;
        this.winningTeam = this.isTeamGame ? this.teamOf(survivor.id) ?? null : null;
        events.push({ type: 'win', player: survivor.id });
      }
    } else if (wasCurrent) {
      this.nextTurn(events);
    }
    return { events, gameOver: this.gameOver, winner: this.winner, chain: 0, captured: 0 };
  }

  /** Serializes full engine state — used by the online relay to persist/restore a room across Durable Object hibernation. */
  getSnapshot(): EngineSnapshot {
    return {
      grid: this.grid.map((row) => row.map((cell) => ({ ...cell }))),
      currentPlayerIndex: this.currentPlayerIndex,
      gameOver: this.gameOver,
      winner: this.winner,
      players: this.players.map((p) => ({ ...p })),
      hasMoved: Array.from(this.hasMoved),
      kinds: this.kinds.map((row) => [...row]),
      ...(this.powers ? { powers: JSON.parse(JSON.stringify(this.powers)) as PowersState } : {}),
    };
  }

  loadSnapshot(snap: EngineSnapshot) {
    this.grid = snap.grid;
    this.currentPlayerIndex = snap.currentPlayerIndex;
    this.gameOver = snap.gameOver;
    this.winner = snap.winner;
    this.players = snap.players;
    this.hasMoved = new Set(snap.hasMoved);
    // A room restored from hibernation has to come back with the same lattice
    // it went down with, or the relay starts validating against a board the
    // clients aren't playing on.
    if (snap.kinds) this.kinds = snap.kinds;
    if (snap.powers) this.powers = JSON.parse(JSON.stringify(snap.powers));
    this.winningTeam = this.isTeamGame && this.winner !== null ? this.teamOf(this.winner) ?? null : null;
  }

  private advanceTurn() {
    let next = this.currentPlayerIndex;
    for (let i = 0; i < this.players.length; i++) {
      next = (next + 1) % this.players.length;
      if (this.players[next].isAlive) break;
    }
    this.currentPlayerIndex = next;
  }
}
