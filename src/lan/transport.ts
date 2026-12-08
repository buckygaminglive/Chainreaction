/**
 * How phones reach each other for a local game.
 *
 * In the Android app this is the native `Lan` plugin: the host phone opens a
 * small WebSocket server on the Wi-Fi or hotspot network and shouts a beacon
 * every second so nearby phones can list it; a joining phone connects to it
 * directly. No internet and no relay are involved.
 *
 * The page itself cannot open a server socket (and, served over https, may not
 * open a plain ws:// connection either), which is why both ends go through
 * native code. In the browser during development a BroadcastChannel stands in
 * for the network, so two tabs can play each other.
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export const LAN_PORT = 47810;

export interface Beacon {
  name: string;
  players: number;
  max: number;
  mode: string;
  started: boolean;
}

export interface FoundHost extends Beacon {
  address: string;
  port: number;
  seen: number;
}

export interface HostHandlers {
  onOpen(cid: number, path: string): void;
  onMessage(cid: number, data: string): void;
  onClose(cid: number, code: number): void;
}

export interface ClientHandlers {
  onOpen(): void;
  onMessage(data: string): void;
  onClose(code: number, reason: string): void;
}

export interface LanTransport {
  readonly kind: 'native' | 'dev' | 'none';
  startHost(beacon: Beacon, h: HostHandlers): Promise<{ addresses: string[]; port: number }>;
  setBeacon(beacon: Beacon): void;
  hostSend(cid: number, data: string): void;
  hostClose(cid: number, code: number, reason: string): void;
  stopHost(): Promise<void>;
  connect(address: string, port: number, path: string, h: ClientHandlers): Promise<void>;
  clientSend(data: string): void;
  clientClose(): void;
  startDiscovery(onFound: (h: FoundHost) => void): Promise<void>;
  stopDiscovery(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Native (Android)
// ---------------------------------------------------------------------------

interface LanPlugin {
  startHost(o: { port: number; beacon: string }): Promise<{ addresses: string[]; port: number }>;
  setBeacon(o: { beacon: string }): Promise<void>;
  hostSend(o: { cid: number; data: string }): Promise<void>;
  hostClose(o: { cid: number; code: number; reason: string }): Promise<void>;
  stopHost(): Promise<void>;
  connect(o: { url: string }): Promise<void>;
  clientSend(o: { data: string }): Promise<void>;
  disconnect(): Promise<void>;
  startDiscovery(): Promise<void>;
  stopDiscovery(): Promise<void>;
  addListener(event: string, fn: (e: Record<string, unknown>) => void): Promise<PluginListenerHandle>;
}

const Lan = registerPlugin<LanPlugin>('Lan');

function parseBeacon(raw: unknown): (Beacon & { port: number }) | null {
  try {
    const b = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!b || b.app !== 'fissile') return null;
    return {
      name: String(b.name ?? 'Host').slice(0, 20),
      players: Number(b.players) || 0,
      max: Number(b.max) || 0,
      mode: String(b.mode ?? ''),
      started: b.started === true,
      port: Number(b.port) || LAN_PORT,
    };
  } catch {
    return null;
  }
}

function beaconJson(b: Beacon, port: number): string {
  return JSON.stringify({ app: 'fissile', v: 1, port, ...b });
}

class NativeTransport implements LanTransport {
  readonly kind = 'native' as const;
  private hostSubs: PluginListenerHandle[] = [];
  private clientSubs: PluginListenerHandle[] = [];
  private discSub: PluginListenerHandle | null = null;
  private port = LAN_PORT;

  async startHost(beacon: Beacon, h: HostHandlers) {
    await this.stopHost();
    this.hostSubs = await Promise.all([
      Lan.addListener('hostOpen', (e) => h.onOpen(Number(e.cid), String(e.path ?? ''))),
      Lan.addListener('hostMessage', (e) => h.onMessage(Number(e.cid), String(e.data ?? ''))),
      Lan.addListener('hostClose', (e) => h.onClose(Number(e.cid), Number(e.code) || 1006)),
    ]);
    const res = await Lan.startHost({ port: LAN_PORT, beacon: beaconJson(beacon, LAN_PORT) });
    this.port = res.port || LAN_PORT;
    return { addresses: res.addresses ?? [], port: this.port };
  }
  setBeacon(beacon: Beacon) {
    void Lan.setBeacon({ beacon: beaconJson(beacon, this.port) }).catch(() => {});
  }
  hostSend(cid: number, data: string) {
    void Lan.hostSend({ cid, data }).catch(() => {});
  }
  hostClose(cid: number, code: number, reason: string) {
    void Lan.hostClose({ cid, code, reason }).catch(() => {});
  }
  async stopHost() {
    for (const s of this.hostSubs) await s.remove();
    this.hostSubs = [];
    await Lan.stopHost().catch(() => {});
  }
  async connect(address: string, port: number, path: string, h: ClientHandlers) {
    this.clientClose();
    this.clientSubs = await Promise.all([
      Lan.addListener('clientOpen', () => h.onOpen()),
      Lan.addListener('clientMessage', (e) => h.onMessage(String(e.data ?? ''))),
      Lan.addListener('clientClose', (e) => h.onClose(Number(e.code) || 1006, String(e.reason ?? ''))),
    ]);
    await Lan.connect({ url: `ws://${address}:${port}${path}` });
  }
  clientSend(data: string) {
    void Lan.clientSend({ data }).catch(() => {});
  }
  clientClose() {
    const subs = this.clientSubs;
    this.clientSubs = [];
    for (const s of subs) void s.remove();
    void Lan.disconnect().catch(() => {});
  }
  async startDiscovery(onFound: (h: FoundHost) => void) {
    await this.stopDiscovery();
    this.discSub = await Lan.addListener('hostFound', (e) => {
      const b = parseBeacon(e.beacon);
      if (b) onFound({ ...b, address: String(e.address), seen: Date.now() });
    });
    await Lan.startDiscovery();
  }
  async stopDiscovery() {
    if (this.discSub) await this.discSub.remove();
    this.discSub = null;
    await Lan.stopDiscovery().catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Development: two browser tabs on one machine
// ---------------------------------------------------------------------------

type DevMsg =
  | { t: 'beacon'; from: string; beacon: string }
  | { t: 'open'; cid: number; to: string; path: string }
  | { t: 'opened'; cid: number }
  | { t: 'c2h'; cid: number; data: string }
  | { t: 'h2c'; cid: number; data: string }
  | { t: 'cclose'; cid: number; code: number }
  | { t: 'hclose'; cid: number; code: number; reason: string };

class DevTransport implements LanTransport {
  readonly kind = 'dev' as const;
  private ch = new BroadcastChannel('fissile-lan-dev');
  private me = `tab-${Math.random().toString(36).slice(2, 7)}`;
  private host: HostHandlers | null = null;
  private beacon = '';
  private beaconTimer = 0;
  private client: ClientHandlers | null = null;
  private cid = 0;
  private onFound: ((h: FoundHost) => void) | null = null;

  constructor() {
    this.ch.onmessage = (ev: MessageEvent<DevMsg>) => {
      const m = ev.data;
      if (m.t === 'beacon' && this.onFound && m.from !== this.me) {
        const b = parseBeacon(m.beacon);
        if (b) this.onFound({ ...b, address: m.from, seen: Date.now() });
      } else if (m.t === 'open' && this.host && m.to === this.me) {
        this.post({ t: 'opened', cid: m.cid });
        this.host.onOpen(m.cid, m.path);
      } else if (m.t === 'c2h' && this.host) this.host.onMessage(m.cid, m.data);
      else if (m.t === 'cclose' && this.host) this.host.onClose(m.cid, m.code);
      else if (m.t === 'opened' && this.client && m.cid === this.cid) this.client.onOpen();
      else if (m.t === 'h2c' && this.client && m.cid === this.cid) this.client.onMessage(m.data);
      else if (m.t === 'hclose' && this.client && m.cid === this.cid) {
        const c = this.client;
        this.client = null;
        c.onClose(m.code, m.reason);
      }
    };
  }
  private post(m: DevMsg) {
    this.ch.postMessage(m);
  }
  async startHost(beacon: Beacon, h: HostHandlers) {
    this.host = h;
    this.setBeacon(beacon);
    clearInterval(this.beaconTimer);
    this.beaconTimer = window.setInterval(() => this.post({ t: 'beacon', from: this.me, beacon: this.beacon }), 1000);
    this.post({ t: 'beacon', from: this.me, beacon: this.beacon });
    return { addresses: [this.me], port: LAN_PORT };
  }
  setBeacon(beacon: Beacon) {
    this.beacon = beaconJson(beacon, LAN_PORT);
  }
  hostSend(cid: number, data: string) {
    this.post({ t: 'h2c', cid, data });
  }
  hostClose(cid: number, code: number, reason: string) {
    this.post({ t: 'hclose', cid, code, reason });
  }
  async stopHost() {
    clearInterval(this.beaconTimer);
    this.host = null;
  }
  async connect(address: string, _port: number, path: string, h: ClientHandlers) {
    this.client = h;
    this.cid = Math.floor(Math.random() * 1e9);
    this.post({ t: 'open', cid: this.cid, to: address, path });
    const cid = this.cid;
    setTimeout(() => {
      // No host answered: treat it as a failed connection.
      if (this.client === h && this.cid === cid && !opened) h.onClose(1006, 'no answer');
    }, 2500);
    let opened = false;
    const prev = h.onOpen;
    h.onOpen = () => {
      opened = true;
      prev();
    };
  }
  clientSend(data: string) {
    if (this.client) this.post({ t: 'c2h', cid: this.cid, data });
  }
  clientClose() {
    if (!this.client) return;
    this.client = null;
    this.post({ t: 'cclose', cid: this.cid, code: 1000 });
  }
  async startDiscovery(onFound: (h: FoundHost) => void) {
    this.onFound = onFound;
  }
  async stopDiscovery() {
    this.onFound = null;
  }
}

class NoTransport implements LanTransport {
  readonly kind = 'none' as const;
  private fail(): never {
    throw new Error('Playing on nearby phones needs the FISSILE Android app.');
  }
  async startHost(): Promise<{ addresses: string[]; port: number }> {
    this.fail();
  }
  setBeacon() {}
  hostSend() {}
  hostClose() {}
  async stopHost() {}
  async connect(): Promise<void> {
    this.fail();
  }
  clientSend() {}
  clientClose() {}
  async startDiscovery() {}
  async stopDiscovery() {}
}

let transport: LanTransport | null = null;

export function lanTransport(): LanTransport {
  if (transport) return transport;
  if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Lan')) transport = new NativeTransport();
  else if (import.meta.env.DEV && typeof BroadcastChannel !== 'undefined') transport = new DevTransport();
  else transport = new NoTransport();
  return transport;
}
