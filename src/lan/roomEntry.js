// Plain JS on purpose: the app's TypeScript program must not follow this into
// the relay's Worker-typed source. Vite bundles it like any other module, with
// `cloudflare:workers` aliased to ./shim/cloudflare-workers.ts.
export { GameRoom } from '../../server/GameRoom.ts';
