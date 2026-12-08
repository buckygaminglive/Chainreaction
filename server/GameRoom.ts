import { DurableObject } from 'cloudflare:workers';
import { GameEngine } from '../src/game/GameEngine';
import { layoutForMode, randomSeed } from '../src/game/cells';
import { GAME_MODES, type GameModeKey } from '../src/game/modes';
import { POWERS, isPowerKey, type PowerKey } from '../src/game/powers';
import { TAUNT_COOLDOWN_MS, isValidTaunt, CHAT_COOLDOWN_MS, isValidChat } from '../src/net/taunts';
import { TYPED_COOLDOWN_MS, TYPED_MAX, cleanTyped } from '../src/net/chatFilter';
import type { Matchmaker } from './Matchmaker';
import type { PlayerHub } from './PlayerHub';
import type { RateLimiter } from './RateLimiter';
import type { EngineSnapshot, PlayerConfig } from '../src/game/types';
import type { BoardSizeKey, ClientMsg, NetPlayer, OrbStyleKey, PublicRoom, ServerMsg } from '../src/net/protocol';
import {
  LEGACY_MAX_PLAYERS,
  ROOM_MAX_PLAYERS,
  ROOM_SERIES_WINS,
  ROOM_TURN_SECONDS,
  type JoinRefusal,
  type LobbySettings,
} from '../src/net/protocol';
import { roomBoardOk } from '../src/game/boardFit';
import { isRankedPlayers } from '../src/net/rankPoints';
import { PLAYER_THEMES } from '../src/render/theme';

/** Team Battle pairs teammates into related emissions so a side reads as a
 *  side: cool tones against warm ones. */
const TEAM_COLOR_INDICES = [
  [0, 5],
  [1, 7],
];

export interface Env {
  GAME_ROOM: DurableObjectNamespace<GameRoom>;
  MATCHMAKER: DurableObjectNamespace<Matchmaker>;
  PLAYER_HUB: DurableObjectNamespace<PlayerHub>;
  RATE_LIMITER: DurableObjectNamespace<RateLimiter>;
  /** Cloudflare's built-in rate limiters for the high-volume routes. Optional
   *  so an environment without them falls back to the Durable Object one. */
  RL_SOCKET?: RateLimit;
  RL_CREATE?: RateLimit;
  RL_QUICKMATCH?: RateLimit;
}

export const PLAYER_HUB_SINGLETON = 'global';

/** Everything the public list needs is derived from the room's own state, so
 *  the listing is refreshed from here on every change rather than being kept in
 *  sync by hand somewhere else. */
export const MATCHMAKER_SINGLETON = 'global';

interface Attachment {
  id: number;
  name: string;
  /** Bumped every time this seat opens a new socket. A close event from an
   *  older generation is ignored, so the stale socket being torn down during a
   *  reconnect can't mark the freshly-returned player offline again. */
  gen: number;
  /** The app's CLIENT_VERSION; absent from older apps. */
  v?: number;
  /** Matchmade rooms: this seat's search bomb is falling (a v4+ app says so). */
  ready?: boolean;
}

/** Pause on the result card between Tournament games. Everyone pressing Next
 *  skips it; nobody can hold the series up by not pressing. */
const NEXT_GAME_MS = 10_000;

interface Series {
  players: PlayerConfig[];
  score: [number, number][];
  game: number;
  winsNeeded: number;
  champion: number | null;
  /** Seats out of this Tournament: removed for missing turns, or left. */
  out?: number[];
}

/** Player colours an app from before 2.0.6 knows about. */
const LEGACY_COLORS = 8;
/** How long a room nobody is in still accepts people: a host who switched
 *  apps to send the code must find it there when they come back. */
const EMPTY_ROOM_GRACE_MS = 10 * 60_000;

/** The first app version that can show powers (protocol CLIENT_VERSION 3). */
const POWERS_MIN_VERSION = 5;
/** The first app version that says when its search bomb is falling. */
const READY_MIN_VERSION = 4;
/** The longest a full matchmade room waits for its players' bombs to fall. */
const READY_TIMEOUT_MS = 6000;

const REFUSALS: Record<JoinRefusal, { code: number; message: string }> = {
  'no-room': { code: 4404, message: 'No room with that code. Check it with your friend, or create a room yourself.' },
  full: { code: 4403, message: 'That room is full.' },
  'in-progress': { code: 4409, message: 'That game has already started.' },
  update: { code: 4426, message: 'This room needs the latest version of the game. Update it and try again.' },
};

interface RosterEntry {
  name: string;
  connected: boolean;
  colorIndex: number;
  /** Reconnect secret for this seat. Never leaves the room except to the one
   *  socket that owns it. */
  token: string;
  gen: number;
  /** The guest account occupying this seat, if the player has one. Held so a
   *  finished ranked match can be reported to the hub under a verified
   *  identity rather than a name anyone could type. */
  accountId?: string;
  accountSecret?: string;
  /** Best chain this account managed in the current match. */
  bestChain?: number;
  /** Avatar key the player's app sent with its account, shown on everyone's
   *  player pills. Only a short key, never an image. */
  avatar?: string;
}

interface Meta {
  started: boolean;
  nextPlayerId: number;
  hostId: number | null;
  boardSize: BoardSizeKey;
  landscape: boolean;
  orbStyle: OrbStyleKey;
  mode: GameModeKey;
  seed: number;
  rows?: number;
  cols?: number;
  roster: [number, RosterEntry][];
  roomScore?: [number, number][];
  isPublic?: boolean;
  /** Whether results from this room move anyone's rating. Deliberately not the
   *  same thing as `isPublic` — see the field on the class. */
  ranked?: boolean;
  roomCode?: string;
  /** Both deadlines have to survive hibernation. The WebSocket hibernation
   *  API means a room with players connected can still be evicted between
   *  arming an alarm and that alarm firing — and an alarm that wakes an object
   *  which has forgotten why it set it does nothing at all. */
  turnDeadline?: number;
  absentDeadline?: number;
  lastActivity?: number;
  strikes?: [number, number][];
  eliminationOrder?: number[];
  leavers?: number[];
  rankedPlayers?: number;
  open?: boolean;
  emptySince?: number;
  custom?: { rows: number; cols: number } | null;
  maxPlayers?: number;
  turnSeconds?: number;
  winsNeeded?: number;
  series?: Series | null;
  nextGameAt?: number;
}

const BOARD_SIZES: Record<BoardSizeKey, { rows: number; cols: number }> = {
  small: { rows: 9, cols: 5 },
  medium: { rows: 11, cols: 6 },
  large: { rows: 13, cols: 7 },
};

/** Every online match has a turn clock. Modes with their own (Blitz) keep it;
 *  everything else gets this. Without one, a player who walks away holds the
 *  whole room hostage. */
const DEFAULT_TURN_SECONDS = 20;
/** Missed turns before a player is taken out of the match. The first misses
 *  are played for them, so a slow moment costs a turn, not the game. */
const STRIKE_LIMIT = 3;
const RANKED_SIZES: BoardSizeKey[] = ['small', 'medium', 'large'];

/** Rows and columns swapped when the board is played on its side. Kept as a
 *  function rather than a second size table so there is still exactly one
 *  definition of how big each board is. */
function orient(size: { rows: number; cols: number }, landscape: boolean) {
  return landscape ? { rows: size.cols, cols: size.rows } : size;
}

/** Grace on top of the displayed turn clock before the relay plays the move
 *  itself. The client's countdown starts when the message lands, but the board
 *  is still animating the previous cascade at that point — without a little
 *  slack the relay would cut people off while they were still watching the
 *  move that gave them the turn. */
const TURN_ANIMATION_GRACE_MS = 1_400;

/** How long a disconnected player's turn is waited on before the relay plays
 *  it for them. Long enough to survive a tunnel or a locked phone, short
 *  enough that the player still sitting there does not give up and leave. */
const ABSENT_TURN_GRACE_MS = 45_000;

/** A room nobody has been connected to for this long is torn down. Idle rooms
 *  used to live forever: storage nothing would ever read again, and a public
 *  listing outliving the room it points at. */
const IDLE_ROOM_TTL_MS = 30 * 60_000;

/** The soonest the idle check may run again. Without a floor, a room whose
 *  idle deadline had already passed armed its alarm for that past instant,
 *  which fires immediately — and re-arms, and fires — in a loop that burned
 *  the account's whole daily Durable Object allowance and took every room
 *  down with it. */
const IDLE_RECHECK_MS = 5 * 60_000;

export class GameRoom extends DurableObject<Env> {
  private engine: GameEngine | null = null;
  private started = false;
  private nextPlayerId = 0;
  private hostId: number | null = null;
  private boardSize: BoardSizeKey = 'medium';
  /** Rows and columns swapped, for a screen that is wider than it is tall. */
  private landscape = false;
  private orbStyle: OrbStyleKey = 'emoji';
  private mode: GameModeKey = 'classic';
  private seed = 0;
  private roster = new Map<number, RosterEntry>();
  /** Games won per seat since this room opened, carried across rematches. */
  private roomScore = new Map<number, number>();
  private rematchVotes = new Set<number>();
  /** Last taunt timestamp per seat, for the cooldown. In memory only — losing
   *  it to a hibernation just means one taunt gets through early. */
  private lastTaunt = new Map<number, number>();
  /** The same, for quick chat. Kept separate from the taunt clock so that
   *  sending an emoji does not eat the budget for saying "good game", and so
   *  the two can carry different cooldowns. */
  private lastChat = new Map<number, number>();
  /** Rooms are private by default: a code you shared with a friend must never
   *  end up on a public list because of a default. */
  private isPublic = false;
  /**
   * Whether a result here moves ratings.
   *
   * Separate from `isPublic`, which only decides whether the room appears in
   * the browsable list. Conflating the two was a rating exploit: `isPublic` is
   * settable by a client — through `?public=1` on the socket URL and through
   * the host's own `setLobby` — so any player could declare their own room
   * ranked, hand the code to a second device and farm the ladder.
   *
   * This flag is set only by the worker, only for a code the matchmaker
   * issued, over an internal path that the public router cannot reach. There
   * is no message a client can send that turns it on.
   */
  private ranked = false;
  /** The DO is addressed by room code but is never told what it is, so it is
   *  captured from the first request that reaches it. */
  private roomCode = '';
  /** Epoch ms the current turn is cut off at in a timed mode, or 0. */
  private turnDeadline = 0;
  /** Epoch ms the relay stops waiting for an absent player's turn, or 0. */
  private absentDeadline = 0;
  /** Last time anything happened here, for the idle TTL. */
  private lastActivity = Date.now();
  /** Missed turns per seat this match. */
  private strikes = new Map<number, number>();
  /** Seats in the order they went out, for ranked placings. */
  private eliminationOrder: number[] = [];
  /** Seats that left or were removed this match — they place last in ranked. */
  private leavers: number[] = [];
  /** For a ranked room: how many players the match is for. The relay starts
   *  it itself once that many are in. 0 for everything else. */
  private rankedPlayers = 0;
  /** A full matchmade room waiting on its players' `ready` (maybeStartRanked). */
  private readyTimer: ReturnType<typeof setTimeout> | null = null;
  /** Whether this code is a real room. Set only by the worker, when someone
   *  creates a room or the matchmaker issues its code, so typing a made-up
   *  code can never bring a room into being. */
  private open = false;
  /** Epoch ms since nobody has been connected, or 0 while somebody is. */
  private emptySince = 0;
  /** The host's own board size, instead of one of the three presets. */
  private custom: { rows: number; cols: number } | null = null;
  private maxPlayers = LEGACY_MAX_PLAYERS;
  private turnSeconds = DEFAULT_TURN_SECONDS;
  /** Wins that take a Tournament in this room. */
  private winsNeeded = 3;
  /** The Tournament being played, if one is. */
  private series: Series | null = null;
  /** Epoch ms the next Tournament game starts by itself, or 0. */
  private nextGameAt = 0;
  private ready: Promise<void>;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ready = ctx.blockConcurrencyWhile(async () => {
      const meta = await ctx.storage.get<Meta>('meta');
      if (meta) {
        this.started = meta.started;
        this.nextPlayerId = meta.nextPlayerId;
        this.hostId = meta.hostId;
        this.boardSize = meta.boardSize;
        this.landscape = meta.landscape ?? false;
        this.orbStyle = meta.orbStyle;
        this.mode = meta.mode ?? 'classic';
        this.seed = meta.seed ?? 0;
        this.roster = new Map(meta.roster);
        this.roomScore = new Map(meta.roomScore ?? []);
        this.isPublic = meta.isPublic ?? false;
        this.ranked = meta.ranked ?? false;
        this.roomCode = meta.roomCode ?? '';
        this.turnDeadline = meta.turnDeadline ?? 0;
        this.absentDeadline = meta.absentDeadline ?? 0;
        this.lastActivity = meta.lastActivity ?? Date.now();
        this.strikes = new Map(meta.strikes ?? []);
        this.eliminationOrder = meta.eliminationOrder ?? [];
        this.leavers = meta.leavers ?? [];
        this.rankedPlayers = meta.rankedPlayers ?? 0;
        // Rooms saved before this flag existed were all really created.
        this.open = meta.open ?? true;
        this.emptySince = meta.emptySince ?? 0;
        this.custom = meta.custom ?? null;
        this.maxPlayers = meta.maxPlayers ?? LEGACY_MAX_PLAYERS;
        this.turnSeconds = meta.turnSeconds ?? DEFAULT_TURN_SECONDS;
        this.winsNeeded = meta.winsNeeded ?? 3;
        this.series = meta.series ?? null;
        this.nextGameAt = meta.nextGameAt ?? 0;
      }
      const snap = await ctx.storage.get<EngineSnapshot>('engineSnapshot');
      if (snap && meta?.rows && meta?.cols) {
        this.engine = new GameEngine({ rows: meta.rows, cols: meta.cols, players: snap.players });
        this.engine.loadSnapshot(snap);
      }
    });
  }

  async fetch(request: Request): Promise<Response> {
    await this.ready;

    // Internal: the worker marks a room ranked when the matchmaker issues its
    // code. Unreachable from outside — the public router only ever forwards
    // paths matching /api/room/CODE, so this pathname cannot arrive from a
    // client. That is the whole security property, so it must stay true if
    // the router's routes are ever widened.
    const internal = new URL(request.url);
    if (internal.pathname === '/open') {
      if (this.isOpen()) return new Response('in use', { status: 409 });
      await this.shutDown();
      this.open = true;
      this.emptySince = Date.now();
      await this.persistMeta();
      await this.armAlarm();
      return Response.json({ ok: true });
    }
    if (internal.pathname === '/rank') {
      if (!this.isOpen()) this.emptySince = Date.now();
      this.open = true;
      this.ranked = true;
      // Ranked rooms are found through the queue only, never the public list.
      this.isPublic = false;
      const body = (await request.json().catch(() => ({}))) as {
        players?: number;
        mode?: GameModeKey;
        boardSize?: string;
      };
      if (!this.started) {
        const n = Number(body.players);
        this.rankedPlayers = isRankedPlayers(n) ? n : this.rankedPlayers || 2;
        if (body.mode && GAME_MODES[body.mode]?.online && !GAME_MODES[body.mode].teams && GAME_MODES[body.mode].seriesLength === 1) this.mode = body.mode;
        if (RANKED_SIZES.includes(body.boardSize as BoardSizeKey)) this.boardSize = body.boardSize as BoardSizeKey;
        // A crowded lobby needs room to breathe: five or more never get the
        // small board, seven or more always play the large one.
        if (this.rankedPlayers >= 7) this.boardSize = 'large';
        else if (this.rankedPlayers >= 5 && this.boardSize === 'small') this.boardSize = 'medium';
      }
      await this.persistMeta();
      return Response.json({ ok: true });
    }

    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected websocket', { status: 426 });
    }

    const url = new URL(request.url);
    // The object is addressed by room code but never told it, so it learns it
    // from the path the first time anyone connects.
    const fromPath = url.pathname.match(/\/api\/room\/([A-Z0-9]{4,8})$/i);
    if (fromPath) this.roomCode = fromPath[1].toUpperCase();
    // Quick match parks a room in the queue before anyone is in it, so the
    // first arrival can be told to advertise it. This controls listing only —
    // whether the match is *rated* is decided by the relay, never here.
    if (url.searchParams.get('public') === '1' && !this.ranked) this.isPublic = true;
    const name = (url.searchParams.get('name') || 'Player').slice(0, 20);
    const token = url.searchParams.get('token');
    const returning = token ? this.findSeatByToken(token) : null;
    const version = Number(url.searchParams.get('v')) || 1;

    if (!this.isOpen()) return this.refuse('no-room');

    if (!returning) {
      // Only genuinely new players are gated. A returning player already holds
      // a seat, so they neither fill the room further nor need the game to be
      // un-started — refusing them here is exactly the bug this fixes.
      const cap = this.ranked && this.rankedPlayers ? this.rankedPlayers : this.maxPlayers;
      if (this.started) return this.refuse('in-progress');
      if (this.ctx.getWebSockets().length >= cap) return this.refuse('full');
      if (cap > LEGACY_MAX_PLAYERS && version < 2) return this.refuse('update');
      // A powers mode is only ever played with powers: an app too old to show
      // them would otherwise drag the whole room back to the old board.
      if (GAME_MODES[this.mode]?.powers && version < POWERS_MIN_VERSION) return this.refuse('update');
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    let id: number;
    let entry: RosterEntry;
    if (returning) {
      id = returning.id;
      entry = returning.entry;
      // Drop any socket still held by this seat before the new one takes over,
      // so a half-dead connection can't keep receiving broadcasts.
      this.closeSocketsFor(id);
      entry.gen += 1;
      entry.connected = true;
      entry.name = name || entry.name;
    } else {
      id = this.nextPlayerId++;
      entry = {
        name,
        connected: true,
        colorIndex: this.pickDefaultColor(),
        token: crypto.randomUUID(),
        gen: 1,
      };
      this.roster.set(id, entry);
    }

    if (this.hostId === null) this.hostId = id;
    this.emptySince = 0;
    const hostId = this.hostId;

    server.serializeAttachment({ id, name, gen: entry.gen, v: version } satisfies Attachment);
    this.ctx.acceptWebSocket(server);
    await this.persistMeta();

    this.send(server, {
      type: 'welcome',
      youAreId: id,
      hostId,
      players: this.rosterList(),
      token: entry.token,
    });

    // A player returning to a live match needs the board, not just the roster.
    if (returning && this.started && this.engine) {
      this.send(server, {
        type: 'resume',
        rows: this.engine.rows,
        cols: this.engine.cols,
        orbStyle: this.orbStyle,
        mode: this.mode,
        snapshot: this.engine.getSnapshot(),
      });
    }
    // The head-to-head predates this connection, so hand it over on arrival
    // rather than leaving a returning player showing 0-0.
    if (returning && this.series) this.send(server, this.seriesMessage(this.series));
    if (this.roomScore.size > 0) {
      this.send(server, { type: 'roomScore', score: Array.from(this.roomScore.entries()) });
    }

    this.broadcastPlayers();
    if (this.engine?.gameOver) this.broadcastRematchState();
    // Somebody is here, so the idle clock restarts and any grace on a seat
    // that just came back is cleared.
    this.lastActivity = Date.now();
    await this.syncAbsentTimer();
    await this.syncRankedQueue();
    await this.maybeStartRanked();

    return new Response(null, { status: 101, webSocket: client });
  }

  /** Whether people can come in: a created room that is running, occupied, or
   *  only briefly empty. */
  private isOpen(): boolean {
    if (!this.open) return false;
    if (this.started || this.ctx.getWebSockets().length > 0) return true;
    return Date.now() < (this.emptySince || this.lastActivity) + EMPTY_ROOM_GRACE_MS;
  }

  /** Turns a connection away with a reason the player can read. The socket is
   *  accepted first because a browser cannot see why an upgrade failed. */
  private refuse(reason: JoinRefusal): Response {
    const { code, message } = REFUSALS[reason];
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    // Not acceptWebSocket: this socket never becomes part of the room.
    server.accept();
    server.send(JSON.stringify({ type: 'error', message, refused: reason } satisfies ServerMsg));
    server.close(code, reason);
    return new Response(null, { status: 101, webSocket: client });
  }

  private settings(): LobbySettings {
    return {
      mode: this.mode,
      boardSize: this.boardSize,
      custom: this.custom,
      maxPlayers: this.ranked && this.rankedPlayers ? this.rankedPlayers : this.maxPlayers,
      turnSeconds: GAME_MODES[this.mode].turnSeconds ?? this.turnSeconds,
      winsNeeded: this.winsNeeded,
    };
  }

  /** The host changing how many people the room holds. Never below who is
   *  already here, and above the old limit only if every app in it can show
   *  that many. */
  private setMaxPlayers(ws: WebSocket, raw: unknown) {
    const n = Math.round(Number(raw));
    if (!Number.isFinite(n)) return;
    const sockets = this.ctx.getWebSockets();
    let next = Math.min(ROOM_MAX_PLAYERS, Math.max(2, n, sockets.length));
    if (next > LEGACY_MAX_PLAYERS && sockets.some((s) => ((s.deserializeAttachment() as Attachment | null)?.v ?? 1) < 2)) {
      next = LEGACY_MAX_PLAYERS;
      this.send(ws, { type: 'error', message: 'Someone here has an older version of the game, which plays with up to 6.' });
    }
    this.maxPlayers = next;
    // Colours an older app lacks go back, in case one joins now.
    for (const entry of this.roster.values()) {
      if (entry.colorIndex >= this.colorCount()) entry.colorIndex = this.pickDefaultColor();
    }
  }

  private colorCount(): number {
    return this.maxPlayers > LEGACY_MAX_PLAYERS ? PLAYER_THEMES.length : LEGACY_COLORS;
  }

  private findSeatByToken(token: string): { id: number; entry: RosterEntry } | null {
    for (const [id, entry] of this.roster) {
      if (entry.token && entry.token === token) return { id, entry };
    }
    return null;
  }

  private closeSocketsFor(id: number) {
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Attachment | undefined;
      if (att?.id !== id) continue;
      try {
        ws.close(4000, 'replaced by a newer connection');
      } catch {
        /* already gone */
      }
    }
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string') return;
    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const att = ws.deserializeAttachment() as Attachment;
    if (!att) return;
    this.lastActivity = Date.now();

    if (msg.type === 'startGame') {
      // `mode` is newer than the deployed client. Treating its absence as
      // Classic is what lets the relay ship before the client without
      // breaking whoever is mid-session on the old build.
      await this.handleStart(ws, att, msg.boardSize, msg.orbStyle, msg.mode ?? 'classic', msg.landscape === true);
    } else if (msg.type === 'move') {
      await this.handleMove(ws, att, msg.row, msg.col);
    } else if (msg.type === 'power') {
      await this.handlePower(ws, att, msg.power, msg.row, msg.col);
    } else if (msg.type === 'restart' || msg.type === 'rematchVote') {
      // An older client's `restart` counts as that player's vote, so a mixed
      // room still works rather than silently ignoring them.
      await this.handleRematchVote(att);
    } else if (msg.type === 'taunt') {
      this.handleTaunt(att, msg.emoji);
    } else if (msg.type === 'chat') {
      this.handleChat(att, msg.phrase);
    } else if (msg.type === 'leave') {
      if (this.started && this.engine && !this.engine.gameOver) await this.removeFromMatch(att.id, 'left');
    } else if (msg.type === 'say') {
      this.handleSay(att, msg.text);
    } else if (msg.type === 'report') {
      this.handleReport(att, msg.target, msg.text);
    } else if (msg.type === 'setLobby') {
      if (att.id !== this.hostId || this.started || this.ranked) return;
      if (msg.isPublic !== undefined) this.isPublic = !!msg.isPublic;
      // Narrowed against the mode table, since this arrives from a client.
      if (msg.mode && GAME_MODES[msg.mode]?.online) {
        if (GAME_MODES[msg.mode].powers && !this.everyoneCanPlayPowers()) {
          this.send(ws, { type: 'error', message: `Someone here needs to update the game to play ${GAME_MODES[msg.mode].name}.` });
        } else this.mode = msg.mode;
      }
      if (msg.boardSize && BOARD_SIZES[msg.boardSize]) this.boardSize = msg.boardSize;
      if (msg.landscape !== undefined) this.landscape = msg.landscape === true;
      if (msg.custom === null) this.custom = null;
      else if (msg.custom && roomBoardOk(msg.custom)) this.custom = { rows: msg.custom.rows, cols: msg.custom.cols };
      if (msg.maxPlayers !== undefined) this.setMaxPlayers(ws, msg.maxPlayers);
      if (ROOM_SERIES_WINS.includes(msg.winsNeeded as number)) this.winsNeeded = msg.winsNeeded as number;
      if (ROOM_TURN_SECONDS.includes(msg.turnSeconds as number)) this.turnSeconds = msg.turnSeconds as number;
      await this.persistMeta();
      this.broadcastPlayers();
    } else if (msg.type === 'pickColor') {
      await this.handlePickColor(ws, att, msg.colorIndex);
    } else if (msg.type === 'auth') {
      this.handleAuth(ws, att, msg.id, msg.secret, msg.avatar);
    } else if (msg.type === 'ready') {
      if (!att.ready) {
        ws.serializeAttachment({ ...att, ready: true } satisfies Attachment);
        await this.maybeStartRanked();
      }
    } else if (msg.type === 'ping') {
      this.send(ws, { type: 'pong' });
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string) {
    await this.handleDisconnect(ws, code);
    // Finish the closing handshake. Without this the peer's socket sits in
    // CLOSING indefinitely and never fires its `close` event — which means a
    // client that hangs up cleanly never learns it is disconnected and never
    // starts reconnecting.
    try {
      // 1006 is reserved for abnormal closure and may not be sent on the wire.
      ws.close(code === 1006 || !code ? 1000 : code, reason);
    } catch {
      /* already fully closed */
    }
  }

  async webSocketError(ws: WebSocket, error: unknown) {
    console.error('WebSocket error', String(error));
    await this.handleDisconnect(ws);
  }

  private async handleDisconnect(ws: WebSocket, closeCode = 1006) {
    const att = ws.deserializeAttachment() as Attachment | undefined;
    if (!att) return;

    const current = this.roster.get(att.id);
    // The seat has already moved on to a newer socket — this close is the tail
    // end of the connection that was replaced, and acting on it would mark a
    // player who is right here as offline.
    if (current && att.gen !== undefined && current.gen !== att.gen) return;

    if (!this.started) {
      // Nothing durable depends on this slot yet — drop it cleanly so a
      // reconnect looks like a normal fresh join instead of leaving a ghost.
      this.roster.delete(att.id);
    } else if (current) {
      // Mid-match the seat is kept: the player owns a colour, a position on
      // the board and a turn order, and holds a token to come back to them.
      current.connected = false;
    }

    if (!this.started && this.hostId === att.id) {
      const next = this.ctx.getWebSockets().find((s) => s !== ws);
      if (next) {
        const nextAtt = next.deserializeAttachment() as Attachment;
        this.hostId = nextAtt.id;
      } else {
        this.hostId = null;
      }
    }
    await this.persistMeta();
    this.broadcastPlayers();
    // The player who just dropped may be the one the board is waiting on.
    await this.syncAbsentTimer();
    await this.syncRankedQueue(ws);

    // Someone leaving the result screen means the rematch everyone else is
    // waiting on is never coming. Reopen the lobby so the room stays usable
    // instead of stranding the rest on a finished board.
    if (this.started && this.engine?.gameOver && this.seriesLive()) {
      // Between Tournament games: the series goes on for whoever is left.
      if (this.seriesPlayersHere().length < 2) await this.endSeries();
      this.broadcastRematchState();
      if (!this.ctx.getWebSockets().some((s) => s !== ws)) await this.returnToLobby();
      else await this.maybeNextGame();
    } else if (this.started && this.engine?.gameOver) {
      await this.returnToLobby();
    } else if (this.started) {
      // Mid-match: the seat is held, but the vote tally has to shrink or a
      // rematch could never reach unanimity.
      this.broadcastRematchState();
    }

    if (!this.started && !this.ctx.getWebSockets().some((s) => s !== ws)) {
      // The last person out. Leaving on purpose (1000, or no code at all)
      // closes the room; a lost connection gets time to come back.
      if (closeCode === 1000 || closeCode === 1005) await this.shutDown();
      else {
        this.emptySince = Date.now();
        await this.persistMeta();
      }
    }
  }

  private async handleStart(
    ws: WebSocket,
    att: Attachment,
    boardSize: BoardSizeKey,
    orbStyle: OrbStyleKey,
    mode: GameModeKey,
    landscape: boolean
  ) {
    if (att.id !== this.hostId || this.started) return;
    // A ranked room starts itself when it is full (maybeStartRanked); an
    // older client's host pressing start early must not cut it short.
    if (this.ranked && this.rankedPlayers && this.ctx.getWebSockets().length < this.rankedPlayers) return;
    if (this.ranked) {
      boardSize = this.boardSize;
      mode = this.mode;
      landscape = false;
    }

    // The mode arrives from a client, so it is untrusted input: reject anything
    // that isn't a real mode, and anything the relay can't actually referee.
    const spec = GAME_MODES[mode];
    if (!spec || !spec.online) {
      this.send(ws, { type: 'error', message: 'That mode is local-only for now.' });
      return;
    }

    const sockets = this.ctx.getWebSockets();
    if (sockets.length < 2) {
      this.send(ws, { type: 'error', message: 'Need at least 2 players to start.' });
      return;
    }
    if (spec.powers && !this.everyoneCanPlayPowers()) {
      this.send(ws, { type: 'error', message: `Someone here needs to update the game to play ${spec.name}.` });
      return;
    }
    if (spec.teams && (sockets.length < 4 || sockets.length % 2 !== 0)) {
      this.send(ws, { type: 'error', message: 'Team Battle needs an even roster of at least 4.' });
      return;
    }

    // The dimensions the whole room plays on, decided here and broadcast:
    // the host's screen shape settles it, not each client's.
    const size = this.custom && !this.ranked ? this.custom : orient(BOARD_SIZES[boardSize], landscape);
    const ordered = sockets
      .map((s) => s.deserializeAttachment() as Attachment)
      .sort((a, b) => a.id - b.id);

    const players: PlayerConfig[] = ordered.map((a, seat) => {
      // In Team Battle the roster's own colour picks are overridden: sides have
      // to be readable at a glance, which a free-for-all colour choice can't
      // guarantee. Alternating seats also makes turn order alternate sides
      // without the engine needing a special rule.
      const colorIndex = spec.teams
        ? TEAM_COLOR_INDICES[seat % 2][Math.floor(seat / 2) % TEAM_COLOR_INDICES[0].length]
        : this.roster.get(a.id)?.colorIndex ?? a.id % PLAYER_THEMES.length;
      const theme = PLAYER_THEMES[colorIndex];
      return {
        id: a.id,
        name: a.name,
        color: theme.base,
        colorLight: theme.light,
        isAlive: true,
        ...(spec.teams ? { team: seat % 2 } : {}),
      };
    });

    this.boardSize = boardSize;
    this.landscape = landscape;
    this.orbStyle = orbStyle;
    this.mode = mode;
    this.series =
      spec.seriesLength > 1
        ? { players, score: players.map((p) => [p.id, 0]), game: 1, winsNeeded: this.winsNeeded, champion: null }
        : null;
    await this.beginGame(size.rows, size.cols, players);
  }

  // ---------- Tournament ----------
  private seriesLive(): boolean {
    return this.series !== null && this.series.champion === null;
  }

  /** Everyone still in the Tournament and connected now. Someone whose
   *  connection dropped for a game is back from the next one once they return;
   *  someone removed for missing turns, or who left, stays out until a new
   *  Tournament starts. */
  private seriesPlayersHere(): PlayerConfig[] {
    const out = this.series?.out ?? [];
    return (this.series?.players ?? []).filter((p) => this.roster.get(p.id)?.connected && !out.includes(p.id));
  }

  private seriesMessage(s: Series): ServerMsg {
    return {
      type: 'series',
      score: s.score,
      game: s.game,
      winsNeeded: s.winsNeeded,
      champion: s.champion,
      nextInMs: this.nextGameAt ? Math.max(0, this.nextGameAt - Date.now()) : null,
    };
  }

  /** Scores a finished game, and either crowns a champion or sets the next
   *  game going. */
  private async scoreSeries(winner: number) {
    const s = this.series;
    if (!s) return;
    s.score = s.score.map(([id, wins]) => [id, id === winner ? wins + 1 : wins]);
    const wins = s.score.find(([id]) => id === winner)?.[1] ?? 0;
    if (wins >= s.winsNeeded) s.champion = winner;
    if (s.champion !== null || this.seriesPlayersHere().length < 2) {
      await this.endSeries();
      return;
    }
    this.nextGameAt = Date.now() + NEXT_GAME_MS;
    await this.persistMeta();
    this.broadcastAll(this.seriesMessage(s));
  }

  /** Settles the Tournament. With no winner yet, it goes to whoever is still
   *  here, or failing that to whoever is ahead. */
  private async endSeries() {
    const s = this.series;
    if (!s) return;
    this.nextGameAt = 0;
    this.rematchVotes.clear();
    if (s.champion === null) {
      const ahead = [...s.score].sort((a, b) => b[1] - a[1])[0][0];
      s.champion = this.seriesPlayersHere()[0]?.id ?? ahead;
    }
    this.roomScore.set(s.champion, (this.roomScore.get(s.champion) ?? 0) + 1);
    await this.persistMeta();
    this.broadcastAll(this.seriesMessage(s));
    this.broadcastRoomScore();
  }

  /** Starts the next game early once everyone here has asked for it. */
  private async maybeNextGame() {
    if (!this.seriesLive() || !this.engine?.gameOver) return;
    const here = this.seriesPlayersHere();
    if (here.length >= 2 && here.every((p) => this.rematchVotes.has(p.id))) await this.nextGame();
  }

  private async nextGame() {
    const s = this.series;
    if (!s || !this.engine || s.champion !== null) return;
    const here = this.seriesPlayersHere();
    if (here.length < 2) {
      await this.endSeries();
      return;
    }
    const { rows, cols } = this.engine;
    s.game++;
    this.nextGameAt = 0;
    // A different player opens each game, since going first is an edge.
    const first = (s.game - 1) % here.length;
    const players = [...here.slice(first), ...here.slice(0, first)].map((p) => ({ ...p, isAlive: true }));
    await this.beginGame(rows, cols, players);
  }

  /** A ranked room is started by the relay the moment it has its players, so
   *  nobody waits on a host to press anything. */
  private async maybeStartRanked(force = false) {
    if (!this.ranked || this.started || !this.rankedPlayers) return;
    const sockets = this.ctx.getWebSockets();
    if (sockets.length < this.rankedPlayers) return;
    // Every player is watching their own bomb drop while they search, and the
    // one matched last has only just let theirs go. Starting now would cut
    // their drop short and put the players' dives out of step, so the match
    // waits until every seat that can say so has said its bomb is falling.
    // An app too old to say it is not waited for, and nobody waits for long.
    const waiting = sockets.some((s) => {
      const a = s.deserializeAttachment() as Attachment | null;
      return (a?.v ?? 1) >= READY_MIN_VERSION && !a?.ready;
    });
    if (waiting && !force) {
      if (!this.readyTimer) {
        this.readyTimer = setTimeout(() => {
          this.readyTimer = null;
          void this.maybeStartRanked(true);
        }, READY_TIMEOUT_MS);
      }
      return;
    }
    if (this.readyTimer) clearTimeout(this.readyTimer);
    this.readyTimer = null;
    const host = sockets
      .map((s) => ({ s, att: s.deserializeAttachment() as Attachment }))
      .sort((a, b) => a.att.id - b.att.id)[0];
    if (!host) return;
    this.hostId = host.att.id;
    await this.handleStart(host.s, host.att, this.boardSize, 'dots', this.mode, false);
  }

  /** Keeps the matchmaker's count for this room right while it fills: a
   *  player who drops out before the start frees their place in the queue. */
  private async syncRankedQueue(leaving?: WebSocket) {
    if (!this.ranked || this.started || !this.rankedPlayers || !this.roomCode) return;
    try {
      const stub = this.env.MATCHMAKER.getByName(MATCHMAKER_SINGLETON);
      await stub.fetch('https://mm/refill', {
        method: 'POST',
        body: JSON.stringify({
          code: this.roomCode,
          mode: this.mode,
          boardSize: this.boardSize,
          players: this.rankedPlayers,
          // A closing socket is still listed while its close handler runs, so
          // counting it would keep a room whose only player just left on offer.
          filled: this.ctx.getWebSockets().filter((s) => s !== leaving).length,
        }),
      });
    } catch (err) {
      console.error('queue refill failed:', String(err));
    }
  }

  /** Builds and broadcasts a fresh board on the room's current settings. Shared
   *  by the first game and every rematch, so a rematch cannot drift from the
   *  configuration the players agreed to. */
  private async beginGame(rows: number, cols: number, players: PlayerConfig[]) {
    // The relay owns the seed. Letting the host pick it would let a host
    // re-roll the lattice until they liked it — and a rematch gets a genuinely
    // new board rather than a repeat of the one just played.
    this.seed = randomSeed();
    const powers = this.powersAllowed();
    this.engine = new GameEngine({
      rows,
      cols,
      players,
      kinds: layoutForMode(this.mode, rows, cols, this.seed, 1, powers),
      ...(powers ? { powers: { seed: this.seed } } : {}),
    });
    this.started = true;
    this.rematchVotes.clear();
    this.strikes.clear();
    this.eliminationOrder = [];
    this.leavers = [];
    // Per-match statistic, so it resets with the match rather than accumulating
    // across a whole rematch series.
    for (const entry of this.roster.values()) entry.bestChain = 0;
    await this.persistMeta();
    await this.persistEngine();

    // Ahead of the board, so it opens already showing the score.
    if (this.series) this.broadcastAll(this.seriesMessage(this.series));
    this.broadcastAll({
      type: 'gameStarted',
      rows,
      cols,
      players,
      orbStyle: this.orbStyle,
      mode: this.mode,
      seed: this.seed,
      powers,
    });
    this.broadcastRoomScore();
    // A room in progress is not joinable, so it comes off the public list.
    void this.syncListing();
    await this.beginTurn();
  }

  private broadcastRoomScore() {
    this.broadcastAll({ type: 'roomScore', score: Array.from(this.roomScore.entries()) });
  }

  private broadcastRematchState() {
    this.broadcastAll({
      type: 'rematch',
      votes: Array.from(this.rematchVotes),
      needed: this.connectedSeatIds().length,
    });
  }

  private connectedSeatIds(): number[] {
    return this.ctx
      .getWebSockets()
      .map((s) => (s.deserializeAttachment() as Attachment | undefined)?.id)
      .filter((id): id is number => id !== undefined);
  }

  /**
   * Powers are on whenever the mode has them, matchmade or not: a powers mode
   * is a fun mode, which is never rated (see rated()), so the ladder stays
   * pure skill without the mode falling back to an older board. Seats on an
   * app too old to show powers are kept out at the door and at the start.
   */
  private powersAllowed(): boolean {
    return GAME_MODES[this.mode]?.powers === true && this.everyoneCanPlayPowers();
  }

  private everyoneCanPlayPowers(): boolean {
    return this.ctx
      .getWebSockets()
      .every((s) => ((s.deserializeAttachment() as Attachment | null)?.v ?? 1) >= POWERS_MIN_VERSION);
  }

  /** Whether this room's result moves ratings: matchmade, and not a fun mode. */
  private rated(): boolean {
    return this.ranked && GAME_MODES[this.mode]?.fun !== true;
  }

  private async handlePower(ws: WebSocket, att: Attachment, power: unknown, row?: unknown, col?: unknown) {
    if (!this.engine || this.engine.gameOver || !this.engine.powers || !isPowerKey(power)) return;
    if (this.engine.currentPlayer().id !== att.id) {
      this.send(ws, { type: 'error', message: "It's not your turn." });
      return;
    }
    const noCell = POWERS[power].target === 'none';
    const r = typeof row === 'number' && Number.isInteger(row) ? row : undefined;
    const c = typeof col === 'number' && Number.isInteger(col) ? col : undefined;
    if (noCell ? r !== undefined || c !== undefined : r === undefined || c === undefined) return;
    if (!this.engine.canUsePower(power, r, c)) return;
    await this.applyPower(att.id, power, r, c);
  }

  /** The power counterpart of applyMove: same bookkeeping, same hand-off. */
  private async applyPower(playerId: number, power: PowerKey, row?: number, col?: number) {
    if (!this.engine) return;
    const result = row === undefined || col === undefined ? this.engine.usePower(power) : this.engine.usePower(power, row, col);
    if (!result.events.length) return;
    const entry = this.roster.get(playerId);
    if (entry && result.chain > (entry.bestChain ?? 0)) entry.bestChain = result.chain;
    this.lastActivity = Date.now();
    this.noteEliminations(result.events);
    await this.persistEngine();
    this.broadcastAll(
      row === undefined || col === undefined
        ? { type: 'power', player: playerId, power }
        : { type: 'power', player: playerId, power, row, col }
    );
    await this.afterResolution();
  }

  private async handleMove(ws: WebSocket, att: Attachment, row: number, col: number) {
    if (!this.engine || this.engine.gameOver) return;
    if (this.engine.currentPlayer().id !== att.id) {
      this.send(ws, { type: 'error', message: "It's not your turn." });
      return;
    }
    if (!this.engine.canPlay(row, col)) return;
    await this.applyMove(att.id, row, col);
  }

  /** The one path a move takes into the board, whoever asked for it: a player,
   *  the Blitz clock, or the grace period on somebody who has not come back.
   *  Keeping them on one path is what stops a timed-out move quietly skipping
   *  the score-keeping or the result report. */
  private async applyMove(playerId: number, row: number, col: number) {
    if (!this.engine) return;
    const result = this.engine.applyMove(row, col);
    // Tracked here rather than trusted from the client: the best chain a player
    // reports about themselves is not a statistic, it is a wish.
    const entry = this.roster.get(playerId);
    if (entry && result.chain > (entry.bestChain ?? 0)) entry.bestChain = result.chain;
    this.lastActivity = Date.now();
    this.noteEliminations(result.events);
    await this.persistEngine();
    this.broadcastAll({ type: 'move', row, col });
    await this.afterResolution();
  }

  private noteEliminations(events: { type: string; player?: number }[]) {
    for (const e of events) {
      if (e.type === 'eliminate' && e.player !== undefined && !this.eliminationOrder.includes(e.player)) {
        this.eliminationOrder.push(e.player);
      }
    }
  }

  /**
   * Takes a seat out of a live match — they left, or ran out of turns. The
   * same forfeit is broadcast so every client applies it in order with the
   * moves, and in ranked the seat is recorded as a leaver.
   */
  private async removeFromMatch(playerId: number, reason: 'timeout' | 'left') {
    if (!this.engine || this.engine.gameOver) return;
    const player = this.engine.players.find((p) => p.id === playerId);
    if (!player?.isAlive) return;
    const result = this.engine.forfeit(playerId);
    if (!this.leavers.includes(playerId)) this.leavers.push(playerId);
    if (this.seriesLive() && this.series) this.series.out = [...new Set([...(this.series.out ?? []), playerId])];
    this.noteEliminations(result.events);
    this.lastActivity = Date.now();
    await this.persistEngine();
    this.broadcastAll({ type: 'forfeit', player: playerId, reason });
    await this.afterResolution();
  }

  /** What happens after the board changes: score and report a finished match,
   *  or hand the turn on. */
  private async afterResolution() {
    if (!this.engine) return;

    // The relay is the only party that knows the real result, so it is the
    // only place a score can be kept honestly.
    if (this.engine.gameOver && this.engine.winner !== null) {
      const winner = this.engine.winner;
      // A Tournament counts once, when it is won (endSeries).
      if (!this.series) this.roomScore.set(winner, (this.roomScore.get(winner) ?? 0) + 1);
      this.rematchVotes.clear();
      this.turnDeadline = 0;
      this.absentDeadline = 0;
      await this.persistMeta();
      if (this.seriesLive()) await this.scoreSeries(winner);
      this.broadcastRoomScore();
      await this.reportResult(winner);
      await this.armAlarm();
    } else {
      await this.beginTurn();
    }
  }

  // ---------- The alarm ----------
  /**
   * A Durable Object gets exactly one alarm, so everything here that needs
   * waking up shares it: the Blitz turn clock, the grace period on an absent
   * player's turn, and the idle-room TTL. Whichever is soonest owns the alarm,
   * and the handler works out what was actually due.
   */
  private async armAlarm() {
    // The idle check is never scheduled in the past or the next instant —
    // see IDLE_RECHECK_MS. The two turn deadlines are exact on purpose: when
    // one is overdue it should fire now, and the handler clears it.
    const idleAt = Math.max(this.lastActivity + IDLE_ROOM_TTL_MS, Date.now() + IDLE_RECHECK_MS);
    const candidates = [this.turnDeadline, this.absentDeadline, this.nextGameAt, idleAt];
    const next = Math.min(...candidates.filter((t) => t > 0));
    if (!Number.isFinite(next)) return;
    const current = await this.ctx.storage.getAlarm();
    if (current !== next) await this.ctx.storage.setAlarm(next);
  }

  async alarm() {
    await this.ready;
    const now = Date.now();

    // Nothing — not one message, not even a heartbeat — for the whole TTL. A
    // live client pings every few seconds, so any socket still attached
    // belongs to a client that is gone or frozen: a phone with the app in the
    // background keeps its connection open but stops sending. Those sockets
    // used to keep the room "occupied" forever; they are closed instead, and
    // the room ends.
    if (now >= this.lastActivity + IDLE_ROOM_TTL_MS) {
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.close(1001, 'Room closed after being idle');
        } catch {
          /* already closed */
        }
      }
      await this.shutDown();
      return;
    }

    if (this.nextGameAt && now >= this.nextGameAt) {
      this.nextGameAt = 0;
      await this.nextGame();
      return;
    }

    // Both timeouts do the same thing — play the move — so they share a path.
    // applyMove re-arms the alarm through beginTurn on its way out.
    if (this.turnDeadline && now >= this.turnDeadline) {
      this.turnDeadline = 0;
      await this.playTimedOutTurn();
      return;
    }
    if (this.absentDeadline && now >= this.absentDeadline) {
      this.absentDeadline = 0;
      await this.playTimedOutTurn();
      return;
    }

    await this.armAlarm();
  }

  /**
   * Sets the clock for a turn that has just changed hands. Deliberately *not*
   * called on a roster change: if it were, dropping out and coming back would
   * be a way to buy more time on the clock.
   */
  private async beginTurn() {
    this.turnDeadline = 0;
    this.absentDeadline = 0;
    if (this.engine && this.started && !this.engine.gameOver) {
      const seconds = GAME_MODES[this.mode].turnSeconds ?? (this.ranked ? DEFAULT_TURN_SECONDS : this.turnSeconds);
      if (seconds) {
        // The enforced deadline runs a little longer than the one players see,
        // to cover the cascade still animating on their screens when this
        // message lands. Erring the other way would cut somebody off while
        // they were still watching the move that handed them the turn.
        this.turnDeadline = Date.now() + seconds * 1000 + TURN_ANIMATION_GRACE_MS;
        this.broadcastAll({
          type: 'turnClock',
          player: this.engine.currentPlayer().id,
          ms: seconds * 1000,
          strikes: this.strikes.get(this.engine.currentPlayer().id) ?? 0,
        });
      }
    }
    await this.syncAbsentTimer();
  }

  /**
   * Arms — or clears — the grace period on a seat whose player is not
   * connected. Safe to call on any roster change: it never touches the turn
   * clock, and it will not re-arm a grace that is already running, so a
   * flapping connection cannot extend it indefinitely.
   */
  private async syncAbsentTimer() {
    const live = this.engine !== null && this.started && !this.engine.gameOver;
    const currentId = live && this.engine ? this.engine.currentPlayer().id : null;
    const present = currentId !== null && this.roster.get(currentId)?.connected === true;
    // Only worth waiting on while somebody is still in the room being kept
    // waiting. An empty room is the idle TTL's problem, not the clock's.
    const someoneWatching = this.ctx.getWebSockets().length > 0;

    if (live && !present && someoneWatching) {
      if (!this.absentDeadline) this.absentDeadline = Date.now() + ABSENT_TURN_GRACE_MS;
    } else {
      this.absentDeadline = 0;
    }
    await this.persistMeta();
    await this.armAlarm();
  }

  /**
   * A timed-out turn plays a move rather than skipping it. Skipping would
   * leave a player who has never placed a particle un-eliminable, which stalls
   * the win condition instead of resolving the match — the same reasoning the
   * local Blitz already used, now enforced in the one place that can enforce
   * it for everybody at once.
   */
  private async playTimedOutTurn() {
    if (!this.engine || this.engine.gameOver || !this.started) {
      await this.armAlarm();
      return;
    }
    const id = this.engine.currentPlayer().id;
    const count = (this.strikes.get(id) ?? 0) + 1;
    this.strikes.set(id, count);
    if (count >= STRIKE_LIMIT) {
      await this.removeFromMatch(id, 'timeout');
      return;
    }
    this.broadcastAll({ type: 'strike', player: id, count, limit: STRIKE_LIMIT });
    const moves = this.engine.legalMoves();
    if (!moves.length) {
      await this.armAlarm();
      return;
    }
    const pick = moves[Math.floor(Math.random() * moves.length)];
    await this.applyMove(id, pick.row, pick.col);
  }

  /** Nothing here is worth keeping: the room is empty and stale. The listing
   *  goes first, so the browser stops pointing at a room that is about to stop
   *  existing. */
  private async shutDown() {
    if (this.isPublic) {
      this.isPublic = false;
      await this.syncListing();
    }
    this.engine = null;
    this.started = false;
    this.roster.clear();
    this.roomScore.clear();
    this.rematchVotes.clear();
    this.hostId = null;
    this.open = false;
    this.emptySince = 0;
    this.ranked = false;
    this.rankedPlayers = 0;
    this.custom = null;
    this.maxPlayers = LEGACY_MAX_PLAYERS;
    this.turnSeconds = DEFAULT_TURN_SECONDS;
    this.winsNeeded = 3;
    this.series = null;
    this.nextGameAt = 0;
    this.mode = 'classic';
    this.boardSize = 'medium';
    this.landscape = false;
    // Seat numbering restarts too. Storage is about to be wiped, so a later
    // restore would come back at zero while a live instance kept counting —
    // and the two disagreeing about seat ids is worse than either value.
    this.nextPlayerId = 0;
    this.turnDeadline = 0;
    this.absentDeadline = 0;
    this.lastActivity = Date.now();
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  /**
   * Sends a finished match to the player hub.
   *
   * Only matchmade rooms count. A room entered by code is people who chose
   * each other, so rating it is an open invitation to farm a ladder against a
   * second device — and a friendly game between friends should not move
   * anyone's rank anyway.
   *
   * Gated on `ranked` rather than `isPublic`: the latter is client-settable
   * and was therefore never a safe basis for deciding what counts.
   */
  private async reportResult(winnerId: number) {
    if (!this.rated() || !this.engine) return;
    // Winner first, then everyone else in reverse order of going out; anyone
    // who left or was removed comes after all of them.
    const stayed = this.engine.players.map((p) => p.id).filter((id) => !this.leavers.includes(id));
    const out = [...this.eliminationOrder].reverse().filter((id) => stayed.includes(id) && id !== winnerId);
    const rest = stayed.filter((id) => id !== winnerId && !out.includes(id));
    const order = [winnerId, ...rest, ...out, ...[...this.leavers].reverse()];
    const placeOf = (id: number) => order.indexOf(id) + 1;
    const players = this.engine.players
      .map((p) => {
        const entry = this.roster.get(p.id);
        if (!entry?.accountId || !entry.accountSecret) return null;
        return {
          id: entry.accountId,
          secret: entry.accountSecret,
          won: p.id === winnerId,
          place: placeOf(p.id),
          left: this.leavers.includes(p.id),
          bestChain: entry.bestChain ?? 0,
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);

    // Every seat has to be a verified account or the result is meaningless —
    // rating someone against an anonymous opponent rates them against nothing.
    if (players.length < 2 || players.length !== this.engine.players.length) return;

    try {
      const stub = this.env.PLAYER_HUB.getByName(PLAYER_HUB_SINGLETON);
      const res = await stub.fetch('https://hub/result', {
        method: 'POST',
        body: JSON.stringify({ players, count: this.engine.players.length, mode: this.mode }),
      });
      const body = (await res.json()) as {
        ok?: boolean;
        ratings?: { id: string; rating: number; delta: number }[];
      };
      if (!body.ok || !body.ratings) return;

      // Back from account ids to seat ids: the client knows the board, not the
      // ladder's identifiers.
      const bySeat = body.ratings
        .map((row) => {
          const seat = this.engine?.players.find(
            (p) => this.roster.get(p.id)?.accountId === row.id
          );
          return seat
            ? { player: seat.id, rating: row.rating, delta: row.delta, place: placeOf(seat.id), left: this.leavers.includes(seat.id) }
            : null;
        })
        .filter((row): row is NonNullable<typeof row> => row !== null);

      if (bySeat.length > 0) this.broadcastAll({ type: 'rated', results: bySeat });
    } catch (err) {
      // A match must never fail because the ladder was unreachable.
      console.error('result report failed:', String(err));
    }
  }

  private async handleRematchVote(att: Attachment) {
    if (!this.engine || !this.engine.gameOver) return;
    this.rematchVotes.add(att.id);
    this.broadcastRematchState();

    if (this.seriesLive()) {
      await this.maybeNextGame();
      return;
    }

    const connected = this.connectedSeatIds();
    if (connected.length < 2) return;
    if (!connected.every((id) => this.rematchVotes.has(id))) return;

    // Everyone still in the room wants another game — go straight into it
    // rather than dropping back to the lobby, which is what made a rematch
    // feel like starting over instead of continuing.
    // A new Tournament starts everyone afresh, including anyone removed from the last one.
    const pool = this.series ? this.series.players.filter((p) => this.roster.get(p.id)?.connected) : this.engine.players;
    const players = pool.map((p) => ({ ...p, isAlive: true }));
    if (this.series) {
      this.series = { players, score: players.map((p) => [p.id, 0]), game: 1, winsNeeded: this.winsNeeded, champion: null };
    }
    await this.beginGame(this.engine.rows, this.engine.cols, players);
  }

  private handleTaunt(att: Attachment, emoji: number) {
    if (!isValidTaunt(emoji)) return;
    const now = Date.now();
    const last = this.lastTaunt.get(att.id) ?? 0;
    // Silently dropped rather than answered with an error: a rate-limited
    // taunt is not a mistake worth interrupting the player about.
    if (now - last < TAUNT_COOLDOWN_MS) return;
    this.lastTaunt.set(att.id, now);
    this.broadcastAll({ type: 'taunt', from: att.id, emoji });
  }

  /**
   * Quick chat. Same shape as a taunt, on its own cooldown.
   *
   * The index is validated against the phrase list rather than trusted: the
   * whole reason this is an index and not a string is that a client cannot
   * then put arbitrary text on someone else's screen, and that only holds if
   * the relay checks the number is one it recognises.
   */
  private handleChat(att: Attachment, phrase: number) {
    if (!isValidChat(phrase)) return;
    const now = Date.now();
    const last = this.lastChat.get(att.id) ?? 0;
    if (now - last < CHAT_COOLDOWN_MS) return;
    this.lastChat.set(att.id, now);
    this.broadcastAll({ type: 'chat', from: att.id, phrase });
  }

  /**
   * Typed chat. Cleaned here, before the broadcast, so what reaches other
   * screens has always been through the filter whatever the sender's client
   * did. Shares the quick-chat clock: typing is not a way round its cooldown.
   * Whether a receiver actually shows it is their own setting, client-side.
   */
  private handleSay(att: Attachment, raw: unknown) {
    const text = cleanTyped(raw);
    if (!text) return;
    const now = Date.now();
    const last = this.lastChat.get(att.id) ?? 0;
    if (now - last < TYPED_COOLDOWN_MS) return;
    this.lastChat.set(att.id, now);
    this.broadcastAll({ type: 'say', from: att.id, text });
  }

  /** Reports go to the Worker log, where they can be searched by room and
   *  account. Capped per seat so the log cannot be flooded from one socket. */
  private reportsBySeat = new Map<number, number>();
  private handleReport(att: Attachment, target: unknown, text: unknown) {
    if (!Number.isInteger(target) || target === att.id) return;
    const n = (this.reportsBySeat.get(att.id) ?? 0) + 1;
    this.reportsBySeat.set(att.id, n);
    if (n > 5) return;
    const of = (id: number) => {
      const p = this.engine?.players.find((x) => x.id === id);
      return { seat: id, name: p?.name ?? null, account: this.roster.get(id)?.accountId ?? null };
    };
    console.warn(
      JSON.stringify({
        event: 'chat_report',
        room: this.ctx.id.toString(),
        reporter: of(att.id),
        reported: of(target as number),
        text: typeof text === 'string' ? text.slice(0, TYPED_MAX) : '',
        at: new Date().toISOString(),
      })
    );
  }

  /**
   * Attaches an account to this seat, so a finished ranked match can be
   * reported under a verified identity.
   *
   * The relay does not check the secret here — the hub does, when the result
   * is submitted, and it rejects the whole match if any seat fails. Verifying
   * twice would mean a hub round trip on every join for no extra safety.
   * What this *does* enforce is that one account cannot occupy two seats in
   * the same room, which is the cheap half of collusion prevention and has to
   * happen here because only the room knows who else is sitting down.
   */
  private handleAuth(ws: WebSocket, att: Attachment, id: unknown, secret: unknown, avatar?: unknown) {
    if (typeof id !== 'string' || typeof secret !== 'string') return;
    if (id.length > 64 || secret.length > 64) return;
    const entry = this.roster.get(att.id);
    if (!entry) return;

    for (const [seatId, other] of this.roster) {
      if (seatId !== att.id && other.accountId === id) {
        this.send(ws, {
          type: 'error',
          message: 'That account is already in this room.',
        });
        return;
      }
    }

    entry.accountId = id;
    entry.accountSecret = secret;
    // A short lowercase key or nothing: the client only ever draws it from
    // its own built-in set, falling back for anything it does not know.
    if (typeof avatar === 'string' && /^[a-z0-9]{1,16}$/.test(avatar)) {
      entry.avatar = avatar;
      this.broadcastPlayers();
    }
    void this.persistMeta();
  }

  private async handlePickColor(ws: WebSocket, att: Attachment, colorIndex: number) {
    if (this.started) return;
    if (!Number.isInteger(colorIndex) || colorIndex < 0 || colorIndex >= this.colorCount()) return;
    const takenByOther = Array.from(this.roster.entries()).some(
      ([id, entry]) => id !== att.id && entry.connected && entry.colorIndex === colorIndex
    );
    if (takenByOther) {
      this.send(ws, { type: 'error', message: 'That color is already taken.' });
      return;
    }
    const entry = this.roster.get(att.id);
    if (!entry) return;
    entry.colorIndex = colorIndex;
    await this.persistMeta();
    this.broadcastPlayers();
  }

  private pickDefaultColor(): number {
    const taken = new Set(
      Array.from(this.roster.values())
        .filter((e) => e.connected)
        .map((e) => e.colorIndex)
    );
    for (let i = 0; i < this.colorCount(); i++) {
      if (!taken.has(i)) return i;
    }
    return this.nextPlayerId % this.colorCount();
  }

  /** Tears the match down and returns everyone to the lobby. Used when a player
   *  leaves the result screen rather than rematching, so the room can be
   *  reconfigured instead of being stuck on the last game's settings. */
  private async returnToLobby() {
    this.started = false;
    this.engine = null;
    this.series = null;
    this.nextGameAt = 0;
    this.rematchVotes.clear();
    this.turnDeadline = 0;
    this.absentDeadline = 0;
    await this.ctx.storage.delete('engineSnapshot');
    await this.persistMeta();
    this.broadcastPlayers();
    await this.armAlarm();
  }

  private rosterList(): NetPlayer[] {
    return Array.from(this.roster.entries())
      .map(([id, entry]) => ({
        id,
        name: entry.name,
        connected: entry.connected,
        colorIndex: entry.colorIndex,
        ...(entry.avatar ? { avatar: entry.avatar } : {}),
      }))
      .sort((a, b) => a.id - b.id);
  }

  private broadcastPlayers() {
    this.broadcastAll({
      type: 'players',
      players: this.rosterList(),
      hostId: this.hostId ?? -1,
      isPublic: this.isPublic,
      settings: this.settings(),
    });
    void this.syncListing();
  }

  /** Keeps the public list honest. Driven from the room rather than from a
   *  client heartbeat, so a listing can only be wrong for as long as it takes
   *  this call to land — and a room that dies outright still expires on the
   *  matchmaker's own TTL. */
  private async syncListing() {
    if (this.ranked) return;
    const connected = this.rosterList().filter((p) => p.connected);
    const shouldList = this.isPublic && !this.started && connected.length > 0 && connected.length < this.maxPlayers;
    const stub = this.env.MATCHMAKER.getByName(MATCHMAKER_SINGLETON);

    try {
      if (shouldList) {
        const room: PublicRoom = {
          code: this.roomCode,
          host: connected.find((p) => p.id === this.hostId)?.name ?? connected[0].name,
          mode: this.mode,
          boardSize: this.boardSize,
          players: connected.length,
          custom: this.custom,
          maxPlayers: this.maxPlayers,
        };
        await stub.fetch('https://mm/publish', { method: 'POST', body: JSON.stringify(room) });
      } else {
        await stub.fetch('https://mm/unpublish', {
          method: 'POST',
          body: JSON.stringify({ code: this.roomCode }),
        });
      }
    } catch (err) {
      // The list is a convenience; a room must never fail because it could not
      // advertise itself.
      console.error('listing sync failed:', String(err));
    }
  }

  private broadcastAll(msg: ServerMsg) {
    const payload = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(payload);
      } catch (err) {
        console.error(`broadcast(${msg.type}) failed for a socket:`, String(err));
      }
    }
  }

  private send(ws: WebSocket, msg: ServerMsg) {
    ws.send(JSON.stringify(msg));
  }

  private async persistMeta() {
    const meta: Meta = {
      started: this.started,
      nextPlayerId: this.nextPlayerId,
      hostId: this.hostId,
      boardSize: this.boardSize,
      landscape: this.landscape,
      orbStyle: this.orbStyle,
      mode: this.mode,
      seed: this.seed,
      rows: this.engine?.rows,
      cols: this.engine?.cols,
      roster: Array.from(this.roster.entries()),
      roomScore: Array.from(this.roomScore.entries()),
      isPublic: this.isPublic,
      ranked: this.ranked,
      roomCode: this.roomCode,
      turnDeadline: this.turnDeadline,
      absentDeadline: this.absentDeadline,
      lastActivity: this.lastActivity,
      strikes: Array.from(this.strikes.entries()),
      eliminationOrder: this.eliminationOrder,
      leavers: this.leavers,
      rankedPlayers: this.rankedPlayers,
      open: this.open,
      emptySince: this.emptySince,
      custom: this.custom,
      maxPlayers: this.maxPlayers,
      turnSeconds: this.turnSeconds,
      winsNeeded: this.winsNeeded,
      series: this.series,
      nextGameAt: this.nextGameAt,
    };
    await this.ctx.storage.put('meta', meta);
  }

  private async persistEngine() {
    if (this.engine) {
      await this.ctx.storage.put('engineSnapshot', this.engine.getSnapshot());
    }
  }
}
