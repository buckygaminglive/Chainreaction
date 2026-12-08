/**
 * Stands in for `cloudflare:workers` when the relay's GameRoom runs inside the
 * app, on the phone hosting a local (Wi-Fi / hotspot) game. Only the base
 * class is needed: the room keeps its context and environment, and the host
 * supplies both (see hostRoom.ts).
 */
export class DurableObject<Env = unknown> {
  protected ctx: unknown;
  protected env: Env;
  constructor(ctx: unknown, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }
}
