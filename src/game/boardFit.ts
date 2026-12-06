/**
 * How a board fills the space it is given.
 *
 * Shared by the renderer (which frames the camera with it) and the custom-board
 * setup (which has to know, before a match exists, how big a cell will be
 * drawn). One definition, so the size promised is the size played.
 */
/** The camera leans back this far from straight overhead, so drops, springs and
 *  bounces are visible; it costs rows about 7% of their height. */
export const CAMERA_TILT = (21 * Math.PI) / 180;
/** Space around the cells for the frame and its ticks, in cells. */
export const BOARD_MARGIN = 0.3;
/** Height of the far row's standing orbs above the plate, in cells. */
export const ORB_HEADROOM = 0.32;

export interface Dims {
  rows: number;
  cols: number;
}
export interface Space {
  w: number;
  h: number;
}

/** Which way round a board is shown: whichever fits, or the player's choice. */
export type Direction = 'auto' | 'portrait' | 'landscape';

export function swapDims({ rows, cols }: Dims): Dims {
  return { rows: cols, cols: rows };
}

/**
 * Whether to show this board turned on its side. Only the view turns; the
 * game's rows and columns stay as they are. On auto it turns when that draws
 * the cells clearly bigger, so a near-square space does not flip back and
 * forth over a few pixels.
 */
export function shouldTurn(dims: Dims, space: Space, direction: Direction): boolean {
  if (dims.rows === dims.cols) return false;
  if (direction === 'portrait') return dims.cols > dims.rows;
  if (direction === 'landscape') return dims.rows > dims.cols;
  return cellPx(swapDims(dims), space) > cellPx(dims, space) * 1.1;
}

/** Width and height of the framed board, in cells as seen by the camera. */
export function framedSize({ rows, cols }: Dims): Space {
  const cos = Math.cos(CAMERA_TILT);
  const sin = Math.sin(CAMERA_TILT);
  return {
    w: cols + BOARD_MARGIN * 2,
    h: (rows + BOARD_MARGIN * 2) * cos + ORB_HEADROOM * 2 * sin,
  };
}

/** Width over height of the framed board. */
export function boardAspect(dims: Dims): number {
  const f = framedSize(dims);
  return f.w / f.h;
}

/** The height a cell is drawn at (its short side, since the camera leans). */
export function cellPx(dims: Dims, space: Space): number {
  const f = framedSize(dims);
  return Math.min(space.w / f.w, space.h / f.h) * Math.cos(CAMERA_TILT);
}

/** The most rows and columns that keep every cell at least `minCell` tall. */
export function maxDims(space: Space, minCell: number, lo: number, hi: number): Dims {
  const clamp = (n: number) => Math.min(hi, Math.max(lo, n));
  let rows = lo;
  let cols = lo;
  while (rows < hi && cellPx({ rows: rows + 1, cols: lo }, space) >= minCell) rows++;
  while (cols < hi && cellPx({ rows: lo, cols: cols + 1 }, space) >= minCell) cols++;
  return { rows: clamp(rows), cols: clamp(cols) };
}

/**
 * The board that leaves the least of `space` empty while holding about
 * `target` cells (at least that many, and not more than half as many again,
 * wherever the limits allow it).
 */
export function bestFit(space: Space, target: number, max: Dims, lo: number, direction: Direction = 'auto'): Dims {
  let best: Dims = max;
  let bestScore = -Infinity;
  for (let rows = lo; rows <= max.rows; rows++) {
    for (let cols = lo; cols <= max.cols; cols++) {
      // A chosen direction has to look like one: never square.
      if (direction === 'portrait' && rows < cols * 1.3) continue;
      if (direction === 'landscape' && cols < rows * 1.3) continue;
      const cells = rows * cols;
      const f = framedSize({ rows, cols });
      const scale = Math.min(space.w / f.w, space.h / f.h);
      const filled = (f.w * scale * f.h * scale) / (space.w * space.h);
      const short = Math.max(0, target - cells) / target;
      const over = Math.max(0, cells - target * 1.5) / target;
      const score = filled - short * 3 - over * 3 - (cells / target) * 0.02;
      if (score > bestScore) {
        bestScore = score;
        best = { rows, cols };
      }
    }
  }
  return best;
}

// ---------- Online rooms ----------
/** The board space on a small phone with a full player tray. An online board
 *  is played on everyone's screen, not just the host's, so it is held to what
 *  the smallest one can tap. */
const SMALL_PHONE: Space = { w: 360, h: 430 };
const SMALL_PHONE_NO_TRAY: Space = { w: 360, h: 540 };
const ONLINE_MIN_CELL = 28;
export const ROOM_BOARD_MIN = 4;
const ROOM_BOARD_MAX = 24;

/** Whether a room may use this board. Checked by the host's app and again by
 *  the relay. Either way round counts, since each screen turns it to suit. */
export function roomBoardOk(d: Dims): boolean {
  if (!Number.isInteger(d.rows) || !Number.isInteger(d.cols)) return false;
  if (Math.min(d.rows, d.cols) < ROOM_BOARD_MIN || Math.max(d.rows, d.cols) > ROOM_BOARD_MAX) return false;
  const tall = { rows: Math.max(d.rows, d.cols), cols: Math.min(d.rows, d.cols) };
  return cellPx(tall, SMALL_PHONE) >= ONLINE_MIN_CELL;
}

/** A good room board for this many players. */
export function suggestRoomBoard(players: number): Dims {
  const max = maxDims(SMALL_PHONE, ONLINE_MIN_CELL, ROOM_BOARD_MIN, ROOM_BOARD_MAX);
  return bestFit(players >= 5 ? SMALL_PHONE : SMALL_PHONE_NO_TRAY, Math.max(60, players * 8), max, ROOM_BOARD_MIN, 'portrait');
}
