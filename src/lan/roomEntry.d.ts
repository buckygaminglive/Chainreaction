/** The relay's room, run on the hosting phone. Typed loosely here; hostRoom.ts
 *  is the only caller and drives it through the Durable Object surface. */
export interface RoomLike {
  fetch(request: unknown): Promise<unknown>;
  webSocketMessage(ws: unknown, raw: string): Promise<void>;
  webSocketClose(ws: unknown, code: number, reason: string): Promise<void>;
  alarm(): Promise<void>;
}
export const GameRoom: new (ctx: unknown, env: unknown) => RoomLike;
