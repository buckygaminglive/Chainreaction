/**
 * Runs the relay's own GameRoom on the phone hosting a local game.
 *
 * Every rule a room enforces online (turns, colours, lobby settings, powers,
 * the turn clock, rematches, Tournament series, reconnecting into your seat)
 * lives in server/GameRoom.ts. Rather than write a second, drifting copy for
 * Wi-Fi play, the host gives that same class the small slice of the Durable
 * Object platform it touches: storage (in memory), alarms (timers), the socket
 * list and a socket pair. Each connected phone, including the host's own
 * client, is a "peer" behind one of those sockets.
 */
import { GameRoom, type RoomLike } from './roomEntry.js';

/** One end of a connection, as the room sees it from the host. */
export interface Peer {
  send(data: string): void;
  close(code: number, reason: string): void;
}

type Pending = { kind: 'data'; data: string } | { kind: 'close'; code: number; reason: string };

/** The room's side of a socket: what GameRoom calls `ws`. */
class ServerSocket {
  readyState = 1;
  private attachment: unknown = null;
  private peer: Peer | null = null;
  /** Sent before the peer was attached (the welcome, or a refusal). */
  private queue: Pending[] = [];
  closed = false;
  private onClosedByRoom: (s: ServerSocket) => void;
  constructor(onClosedByRoom: (s: ServerSocket) => void) {
    this.onClosedByRoom = onClosedByRoom;
  }

  serializeAttachment(v: unknown) {
    this.attachment = v === undefined ? null : structuredClone(v);
  }
  deserializeAttachment() {
    return this.attachment;
  }
  accept() {}
  send(data: string) {
    if (this.closed) return;
    if (this.peer) this.peer.send(data);
    else this.queue.push({ kind: 'data', data });
  }
  close(code = 1000, reason = '') {
    if (this.closed) return;
    this.closed = true;
    this.readyState = 3;
    if (this.peer) this.peer.close(code, reason);
    else this.queue.push({ kind: 'close', code, reason });
    this.onClosedByRoom(this);
  }
  attach(peer: Peer) {
    this.peer = peer;
    for (const p of this.queue) {
      if (p.kind === 'data') peer.send(p.data);
      else peer.close(p.code, p.reason);
    }
    this.queue = [];
  }
}

/** A handle the transport uses to feed one peer's traffic into the room. */
export interface PeerHandle {
  message(data: string): void;
  /** The phone went away (closed, out of range, app killed). */
  gone(code?: number): void;
}

export class HostRoom {
  private room: RoomLike;
  private sockets = new Set<ServerSocket>();
  private storage = new Map<string, unknown>();
  private alarmAt: number | null = null;
  private alarmTimer: ReturnType<typeof setTimeout> | null = null;
  private lastPair: { client: object; server: ServerSocket } | null = null;
  /** Serialises everything the room is asked to do, the way a Durable Object
   *  delivers one event at a time. */
  private chain: Promise<unknown> = Promise.resolve();

  constructor() {
    const self = this;
    const store = {
      async get<T>(key: string): Promise<T | undefined> {
        const v = self.storage.get(key);
        return v === undefined ? undefined : (structuredClone(v) as T);
      },
      async put(key: string | Record<string, unknown>, value?: unknown) {
        if (typeof key === 'string') self.storage.set(key, structuredClone(value));
        else for (const [k, v] of Object.entries(key)) self.storage.set(k, structuredClone(v));
      },
      async delete(key: string | string[]) {
        for (const k of Array.isArray(key) ? key : [key]) self.storage.delete(k);
        return true;
      },
      async deleteAll() {
        self.storage.clear();
      },
      async getAlarm() {
        return self.alarmAt;
      },
      async setAlarm(at: number | Date) {
        const t = typeof at === 'number' ? at : at.getTime();
        self.alarmAt = t;
        if (self.alarmTimer) clearTimeout(self.alarmTimer);
        self.alarmTimer = setTimeout(() => {
          self.alarmAt = null;
          self.alarmTimer = null;
          void self.run(() => self.room.alarm());
        }, Math.max(0, t - Date.now()));
      },
      async deleteAlarm() {
        self.alarmAt = null;
        if (self.alarmTimer) clearTimeout(self.alarmTimer);
        self.alarmTimer = null;
      },
    };
    const ctx = {
      id: { toString: () => 'local' },
      storage: store,
      blockConcurrencyWhile: <T>(fn: () => Promise<T>) => fn(),
      getWebSockets: () => Array.from(this.sockets),
      acceptWebSocket: (ws: ServerSocket) => {
        this.sockets.add(ws);
      },
    };
    // Nothing a local game does needs the matchmaker or the account service;
    // a ranked result or a public listing simply never happens.
    const stub = { getByName: () => ({ fetch: async () => new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } }) }) };
    const env = { GAME_ROOM: stub, MATCHMAKER: stub, PLAYER_HUB: stub, RATE_LIMITER: stub };

    // GameRoom builds its sockets with the Workers global `WebSocketPair`.
    (globalThis as unknown as { WebSocketPair: unknown }).WebSocketPair = class {
      0: object;
      1: ServerSocket;
      constructor() {
        const server = new ServerSocket((s) => self.sockets.delete(s));
        const client = {};
        this[0] = client;
        this[1] = server;
        self.lastPair = { client, server };
      }
    };
    this.room = new GameRoom(ctx, env);
  }

  private run<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.chain.then(fn, fn);
    this.chain = next.catch(() => {});
    return next;
  }

  /** Opens the room for business, as the relay does for a fresh code. */
  async open(): Promise<void> {
    await this.run(() => this.room.fetch(fakeRequest('https://local/open')));
  }

  /**
   * A phone connecting. `path` is the request path and query it asked for
   * (`/api/room/LOCAL?name=…&v=…&token=…`). Returns the handle its traffic is
   * fed through; the room's replies go out through `peer`.
   */
  async connect(path: string, peer: Peer): Promise<PeerHandle> {
    const server = await this.run(async () => {
      this.lastPair = null;
      try {
        await this.room.fetch(fakeRequest(`https://local${path.startsWith('/') ? path : `/${path}`}`, true));
      } catch (err) {
        // A browser will not build a status-101 Response, so the room's last
        // line throws. By then the socket pair exists and the work is done.
        if (!this.lastPair) throw err;
      }
      const pair = this.lastPair as { server: ServerSocket } | null;
      if (!pair) throw new Error('room did not answer');
      return pair.server;
    });
    server.attach(peer);
    let gone = false;
    return {
      message: (data: string) => {
        if (gone || server.closed || !this.sockets.has(server)) return;
        void this.run(() => this.room.webSocketMessage(server, data));
      },
      gone: (code = 1006) => {
        if (gone) return;
        gone = true;
        if (!this.sockets.has(server)) return;
        void this.run(async () => {
          // Still listed while the room handles it, as on Cloudflare.
          await this.room.webSocketClose(server, code, '');
          server.closed = true;
          this.sockets.delete(server);
        });
      },
    };
  }

  /** Ends the room: every phone is told, timers stop. */
  shutdown() {
    for (const s of Array.from(this.sockets)) s.close(1001, 'The host ended the game');
    this.sockets.clear();
    if (this.alarmTimer) clearTimeout(this.alarmTimer);
    this.alarmTimer = null;
  }

  get playerCount(): number {
    return this.sockets.size;
  }
}

/** Just enough of a Request for GameRoom: url, one header, a JSON body. A real
 *  Request would drop the Upgrade header, which browsers forbid setting. */
function fakeRequest(url: string, upgrade = false) {
  return {
    url,
    headers: { get: (k: string) => (upgrade && k.toLowerCase() === 'upgrade' ? 'websocket' : null) },
    json: async () => ({}),
  };
}
