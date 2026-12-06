import type { CellKind, CellKindGrid } from './cells.ts';
import type { PowerKey } from './powers.ts';

export interface PlayerConfig {
  id: number;
  name: string;
  color: number; // hex
  colorLight: number;
  isAlive: boolean;
  /** Side index in Team Battle. Undefined in every free-for-all mode. */
  team?: number;
}

export interface Cell {
  row: number;
  col: number;
  owner: number | null; // player id or null
  orbs: number;
}

export interface GameConfig {
  rows: number;
  cols: number;
  players: PlayerConfig[];
  /** Special-cell layout. Omit for a plain lattice. */
  kinds?: CellKindGrid;
  /** Powers are on: big chains earn them. The seed decides which power each
   *  one is, the same on the relay and every client. */
  powers?: { seed: number };
}

/** A freeze or shield on a cell. It lasts for `turns` more turns of `player`
 *  (the frozen cell's owner, or the shield's owner). */
export interface CellEffect {
  kind: 'freeze' | 'shield';
  row: number;
  col: number;
  player: number;
  turns: number;
}

export interface PowersState {
  seed: number;
  turnNo: number;
  held: [number, PowerKey[]][];
  effects: CellEffect[];
  skips: number[];
}

export type { CellKind, CellKindGrid };

export type MoveEvent =
  | { type: 'place'; row: number; col: number; player: number; orbs: number }
  | { type: 'explode'; row: number; col: number; player: number; wave: number; targets: { row: number; col: number }[] }
  | { type: 'eliminate'; player: number }
  | { type: 'turnChange'; player: number }
  | { type: 'win'; player: number }
  /** A big chain earned a power. */
  | { type: 'power'; player: number; power: PowerKey }
  /** A power was used: on a cell, or with no target (row/col absent). */
  | { type: 'usePower'; player: number; power: PowerKey; row?: number; col?: number }
  | { type: 'surge'; player: number; cells: { row: number; col: number; orbs: number }[] }
  | { type: 'steal'; player: number; row: number; col: number; from: number }
  | { type: 'blackhole'; player: number; cells: { row: number; col: number }[] }
  | { type: 'effect'; effect: CellEffect }
  | { type: 'skip'; player: number };

export interface MoveResult {
  events: MoveEvent[];
  gameOver: boolean;
  winner: number | null;
  /** How many explosion waves this move set off. 0 = a quiet placement,
   *  1 = a single cell popped, higher = a genuine chain reaction. Drives the
   *  chain counter in the HUD and the "best chain" player statistic. */
  chain: number;
  /** Cells that changed hands to the mover during this move. */
  captured: number;
}

export interface EngineSnapshot {
  grid: Cell[][];
  currentPlayerIndex: number;
  gameOver: boolean;
  winner: number | null;
  players: PlayerConfig[];
  hasMoved: number[];
  kinds?: CellKindGrid;
  powers?: PowersState;
}
