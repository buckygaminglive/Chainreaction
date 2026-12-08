/**
 * Local multiplayer: one phone hosts, the others join over the same Wi-Fi or
 * the host's hotspot. Everything above this file (the lobby, colour picks,
 * the match, rematches) is the online code path unchanged; a NetClient is just
 * given a different socket.
 */
import type { SocketLike } from '../net/NetClient';
import { HostRoom, type PeerHandle } from './hostRoom';
import { LAN_PORT, lanTransport, type Beacon, type FoundHost } from './transport';

export const LOCAL_ROOM_CODE = 'LOCAL';

/** Socket events are delivered on a later task, like a real socket's. */
function later(fn: () => void) {
  setTimeout(fn, 0);
}

/** Picks the address other phones should use: a private LAN address first. */
export function bestAddress(addresses: string[]): string {
  const score = (a: string) =>
    /^192\.168\./.test(a) ? 3 : /^10\./.test(a) ? 2 : /^172\.(1[6-9]|2\d|3[01])\./.test(a) ? 2 : /^\d+\.\d+\.\d+\.\d+$/.test(a) ? 1 : 0;
  return addresses.slice().sort((a, b) => score(b) - score(a))[0] ?? '';
}

/** The host's own client, wired straight into the room in memory. */
class LoopbackSocket implements SocketLike {
  readyState = 0;
  onopen: SocketLike['onopen'] = null;
  onmessage: SocketLike['onmessage'] = null;
  onerror: SocketLike['onerror'] = null;
  onclose: SocketLike['onclose'] = null;
  private handle: PeerHandle | null = null;

  constructor(room: HostRoom, url: string) {
    const u = new URL(url);
    const path = u.pathname + u.search;
    room
      .connect(path, {
        send: (data) => later(() => this.onmessage?.({ data })),
        close: (code, reason) => later(() => this.finish(code, reason)),
      })
      .then((h) => {
        this.handle = h;
        if (this.readyState === 0) {
          this.readyState = 1;
          this.onopen?.();
        }
      })
      .catch(() => {
        later(() => {
          this.onerror?.();
          this.finish(1006, 'room unavailable');
        });
      });
  }

  private finish(code: number, reason: string) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }

  send(data: string) {
    if (this.readyState === 1) this.handle?.message(data);
  }

  close(code = 1000) {
    if (this.readyState === 3) return;
    this.handle?.gone(code);
    later(() => this.finish(code, ''));
  }
}

/** A joining phone's connection to the host, through the native plugin. */
class RemoteSocket implements SocketLike {
  readyState = 0;
  onopen: SocketLike['onopen'] = null;
  onmessage: SocketLike['onmessage'] = null;
  onerror: SocketLike['onerror'] = null;
  onclose: SocketLike['onclose'] = null;

  constructor(address: string, port: number, url: string) {
    const u = new URL(url.replace(/^ws/, 'http'));
    const t = lanTransport();
    t.connect(address, port, u.pathname + u.search, {
      onOpen: () => {
        if (this.readyState !== 0) return;
        this.readyState = 1;
        this.onopen?.();
      },
      onMessage: (data) => this.onmessage?.({ data }),
      onClose: (code, reason) => {
        if (this.readyState === 3) return;
        const neverOpened = this.readyState === 0;
        this.readyState = 3;
        if (neverOpened) this.onerror?.();
        this.onclose?.({ code, reason });
      },
    }).catch(() => {
      later(() => {
        if (this.readyState === 3) return;
        this.readyState = 3;
        this.onerror?.();
        this.onclose?.({ code: 1006 });
      });
    });
  }

  send(data: string) {
    if (this.readyState === 1) lanTransport().clientSend(data);
  }

  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    lanTransport().clientClose();
    later(() => this.onclose?.({ code: 1000 }));
  }
}

export class LanHost {
  readonly room = new HostRoom();
  address = '';
  port = LAN_PORT;
  private peers = new Map<number, PeerHandle>();
  private early = new Map<number, string[]>();
  private beacon: Beacon;

  private constructor(beacon: Beacon) {
    this.beacon = beacon;
  }

  /** Opens the room and starts listening on the local network. */
  static async start(beacon: Beacon): Promise<LanHost> {
    const host = new LanHost(beacon);
    await host.room.open();
    const t = lanTransport();
    const res = await t.startHost(beacon, {
      onOpen: (cid, path) => {
        host.early.set(cid, []);
        host.room
          .connect(path || `/api/room/${LOCAL_ROOM_CODE}`, {
            send: (data) => t.hostSend(cid, data),
            close: (code, reason) => t.hostClose(cid, code, reason),
          })
          .then((h) => {
            host.peers.set(cid, h);
            for (const m of host.early.get(cid) ?? []) h.message(m);
            host.early.delete(cid);
          })
          .catch(() => t.hostClose(cid, 1011, 'room unavailable'));
      },
      onMessage: (cid, data) => {
        const h = host.peers.get(cid);
        if (h) h.message(data);
        else host.early.get(cid)?.push(data);
      },
      onClose: (cid, code) => {
        host.peers.get(cid)?.gone(code);
        host.peers.delete(cid);
        host.early.delete(cid);
      },
    });
    host.address = bestAddress(res.addresses);
    host.port = res.port;
    return host;
  }

  /** What the host's own NetClient connects through. */
  get local() {
    return { base: 'ws://local', socket: (url: string) => new LoopbackSocket(this.room, url) as SocketLike };
  }

  setBeacon(patch: Partial<Beacon>) {
    this.beacon = { ...this.beacon, ...patch };
    lanTransport().setBeacon(this.beacon);
  }

  async stop() {
    this.room.shutdown();
    this.peers.clear();
    await lanTransport().stopHost();
  }
}

/** What a joining phone's NetClient connects through. */
export function joinLocal(address: string, port = LAN_PORT) {
  return { base: `ws://${address}:${port}`, socket: (url: string) => new RemoteSocket(address, port, url) as SocketLike };
}

/** Lists games being hosted nearby while it runs. */
export class LanFinder {
  private hosts = new Map<string, FoundHost>();
  private timer = 0;
  private onChange: (hosts: FoundHost[]) => void;
  constructor(onChange: (hosts: FoundHost[]) => void) {
    this.onChange = onChange;
  }

  async start() {
    await lanTransport().startDiscovery((h) => {
      const key = `${h.address}:${h.port}`;
      const had = this.hosts.has(key);
      this.hosts.set(key, h);
      if (!had) this.emit();
    });
    clearInterval(this.timer);
    // A host that stopped shouting a few seconds ago has gone.
    this.timer = window.setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [k, h] of this.hosts) {
        if (now - h.seen > 4000) {
          this.hosts.delete(k);
          changed = true;
        }
      }
      if (changed) this.emit();
      else this.emit(true);
    }, 1500);
  }

  private last = '';
  private emit(onlyIfChanged = false) {
    const list = Array.from(this.hosts.values()).sort((a, b) => a.name.localeCompare(b.name));
    const sig = JSON.stringify(list.map((h) => [h.address, h.port, h.name, h.players, h.max, h.started, h.mode]));
    if (onlyIfChanged && sig === this.last) return;
    this.last = sig;
    this.onChange(list);
  }

  async stop() {
    clearInterval(this.timer);
    this.hosts.clear();
    await lanTransport().stopDiscovery();
  }
}

export { lanTransport, LAN_PORT, type FoundHost };
