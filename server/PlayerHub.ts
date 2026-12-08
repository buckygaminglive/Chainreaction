import { DurableObject } from 'cloudflare:workers';
import { applyPoints, isRankedMode, nextStreak, ordinal, pointsFor } from '../src/net/rankPoints';
import type { LeaderboardRow, MatchRecord, PlayerProfile, RoomInvite } from '../src/net/protocol';
import { defaultAvatarFor, isAvatarKey } from '../src/render/avatar';
import { DailyBoard } from './dailyBoard';

/**
 * Player identity, friends and leaderboards, in one durable object.
 *
 * Identity here is a *guest account*: the server mints an id and a secret on
 * first launch and the client keeps them. No email, no password, no OAuth —
 * which means no login wall in front of a game people came to play, and no
 * personal data to protect. The cost is honest and worth stating in the UI:
 * lose the browser storage and you lose the account. Linking a real identity
 * later is additive.
 *
 * One instance for the whole game, same reasoning as the matchmaker: a global
 * leaderboard is inherently a single ordering, and this is nowhere near the
 * limits of one object. The escape hatch if that changes is D1.
 */

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no look-alikes, same as room codes
const FRIEND_CODE_LEN = 6;
const LEADERBOARD_SIZE = 200;
/** Hidden matchmaking rating (Elo). Players never see it; it only decides who
 *  is matched with whom. */
const STARTING_MMR = 1000;
/** Visible ranked points. Everyone starts Unranked at zero. */
const STARTING_POINTS = 0;
/** The leaderboard was keyed on Elo before points existed. A new key starts
 *  the points ladder clean rather than mixing the two scales. */
const LEADERBOARD_KEY = 'leaderboard.v2';
/** Elo K-factor. Deliberately brisk: this is a party game, and a ladder that
 *  takes fifty matches to place someone reads as broken rather than rigorous. */
const K_FACTOR = 24;
const MAX_FRIENDS = 100;
/** How many finished matches a profile keeps. Deep enough to show a run of
 *  form, shallow enough that the record stays small and bounded — a player who
 *  never stops playing must not be able to grow their own row without limit. */
const HISTORY_SIZE = 25;
/** A room invite is only worth showing while the room plausibly still exists.
 *  Rooms are torn down after half an hour idle, and an invite that outlives its
 *  room sends someone to a dead code. */
const INVITE_TTL_MS = 10 * 60_000;
/** Enough for a group of friends inviting at once, few enough that a pending
 *  list cannot be grown without limit. */
const MAX_INVITES = 10;

interface StoredPlayer extends PlayerProfile {
  secret: string;
  /** Hidden matchmaking rating. `rating` on the profile is ranked points. */
  mmr?: number;
}

export interface PlayerHubEnv {
  PLAYER_HUB: DurableObjectNamespace<PlayerHub>;
}

function randomCode(): string {
  let code = '';
  for (let i = 0; i < FRIEND_CODE_LEN; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

function cleanName(raw: unknown, fallback: string): string {
  let out = '';
  for (const ch of String(raw ?? '')) {
    const code = ch.codePointAt(0) ?? 0;
    // Strip C0/C1 controls plus the zero-width and bidi-override ranges:
    // they let a name break or visually reorder the row it is rendered in,
    // which escaping on output does not prevent.
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) continue;
    if (code >= 0x200b && code <= 0x200f) continue;
    if (code >= 0x2028 && code <= 0x202e) continue;
    out += ch;
  }
  return out.trim().slice(0, 16) || fallback;
}

/**
 * Compares two secrets without leaking their contents through how long the
 * comparison takes.
 *
 * `===` on strings returns at the first differing byte, so the time it takes
 * is a function of how much of the secret the caller guessed correctly. Over
 * the open internet the jitter dwarfs that signal, which is why this is a
 * hardening measure rather than a fix for a live hole — but the cost here is a
 * few microseconds and the failure mode is somebody's account.
 */
function timingSafeEqual(a: string, b: string): boolean {
  // Length is not secret; the contents are. Comparing different lengths byte
  // by byte would read past the end of the shorter one.
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function expectedScore(a: number, b: number): number {
  return 1 / (1 + 10 ** ((b - a) / 400));
}

export class PlayerHub extends DurableObject<PlayerHubEnv> {
  private async getPlayer(id: string): Promise<StoredPlayer | undefined> {
    const p = await this.ctx.storage.get<StoredPlayer>(`player:${id}`);
    // Accounts from before ranked points: their Elo becomes the hidden
    // matchmaking rating and their visible points start at zero, Unranked.
    if (p && p.mmr === undefined) {
      p.mmr = Number(p.rating) || STARTING_MMR;
      p.rating = STARTING_POINTS;
    }
    return p;
  }

  /** Verifies a caller actually owns the account it claims. Every mutating
   *  route goes through this — an id alone is public information. */
  private async authed(id: unknown, secret: unknown): Promise<StoredPlayer | null> {
    if (typeof id !== 'string' || typeof secret !== 'string') return null;
    // Bounded before touching storage: an unbounded id is a lookup key an
    // attacker controls the size of.
    if (id.length > 64 || secret.length > 64) return null;
    const player = await this.getPlayer(id);
    if (!player || !timingSafeEqual(player.secret, secret)) return null;
    return player;
  }

  private async savePlayer(player: StoredPlayer) {
    await this.ctx.storage.put(`player:${player.id}`, player);
    await this.updateLeaderboard(player);
  }

  /** Keeps a bounded top-N rather than sorting every player on read. */
  private async updateLeaderboard(player: StoredPlayer) {
    const board = (await this.ctx.storage.get<LeaderboardRow[]>(LEADERBOARD_KEY)) ?? [];
    const row: LeaderboardRow = {
      id: player.id,
      name: player.name,
      rating: player.rating,
      wins: player.wins,
      matches: player.matches,
      bestChain: player.bestChain,
      avatar: player.avatar ?? defaultAvatarFor(player.id),
    };
    const idx = board.findIndex((r) => r.id === player.id);
    if (idx !== -1) board[idx] = row;
    else board.push(row);
    board.sort((a, b) => b.rating - a.rating || b.wins - a.wins);
    await this.ctx.storage.put(LEADERBOARD_KEY, board.slice(0, LEADERBOARD_SIZE));
  }

  private publicOf(player: StoredPlayer): PlayerProfile {
    const { secret: _secret, mmr: _mmr, ...rest } = player;
    // Records written before avatars existed have no key at all; filling it on
    // read means no migration pass and no player ever seeing a blank square.
    return { ...rest, avatar: rest.avatar ?? defaultAvatarFor(rest.id) };
  }

  /** The finished matches this player has a record of, newest first. */
  private async historyOf(id: string): Promise<MatchRecord[]> {
    return (await this.ctx.storage.get<MatchRecord[]>(`history:${id}`)) ?? [];
  }

  /**
   * Prepends one match and trims to HISTORY_SIZE.
   *
   * Newest first because that is the only order the profile renders, and
   * sorting on every read to undo a convenient write order would be work done
   * for nobody.
   */
  private async pushHistory(id: string, entry: MatchRecord) {
    const history = await this.historyOf(id);
    history.unshift(entry);
    await this.ctx.storage.put(`history:${id}`, history.slice(0, HISTORY_SIZE));
  }

  /** Changes the avatar. Validated against the drawable set rather than
   *  stored as given: an unknown key would render as nothing at all. */
  private async setAvatar(body: Record<string, unknown>) {
    const player = await this.authed(String(body.id ?? ''), String(body.secret ?? ''));
    if (!player) return { ok: false, error: 'unauthorised' };
    const avatar = body.avatar;
    if (!isAvatarKey(avatar)) return { ok: false, error: 'unknown avatar' };
    player.avatar = avatar;
    await this.savePlayer(player);
    return { ok: true, player: this.publicOf(player) };
  }

  /**
   * Invites someone to a room.
   *
   * Only friends, and only mutual ones — the list is mutual by construction,
   * so checking the sender's own list is enough. Without that check this would
   * be an open channel for a stranger to push a room code at anybody whose id
   * they had guessed, which is a spam surface with no upside.
   */
  private async invite(body: Record<string, unknown>) {
    const player = await this.authed(body.id, body.secret);
    if (!player) return { ok: false, error: 'unauthorised' };

    const friendId = String(body.friendId ?? '').slice(0, 64);
    const code = String(body.code ?? '').trim().toUpperCase().slice(0, 8);
    if (!/^[A-Z0-9]{4,8}$/.test(code)) return { ok: false, error: 'bad room code' };

    const friends = (await this.ctx.storage.get<string[]>(`friends:${player.id}`)) ?? [];
    if (!friends.includes(friendId)) return { ok: false, error: 'not on your friends list' };

    const pending = await this.invitesFor(friendId);
    // One live invite per sender: repeatedly pressing the button should update
    // where you are inviting someone, not fill their list with your name.
    const others = pending.filter((i) => i.fromId !== player.id);
    others.unshift({
      code,
      fromId: player.id,
      fromName: player.name,
      fromAvatar: player.avatar ?? defaultAvatarFor(player.id),
      at: Date.now(),
    });
    await this.ctx.storage.put(`invites:${friendId}`, others.slice(0, MAX_INVITES));
    return { ok: true };
  }

  /** Live invites for a player, with expired ones dropped. */
  private async invitesFor(id: string): Promise<RoomInvite[]> {
    const all = (await this.ctx.storage.get<RoomInvite[]>(`invites:${id}`)) ?? [];
    const now = Date.now();
    return all.filter((i) => now - i.at < INVITE_TTL_MS);
  }

  /** A player's own pending invites. Expired entries are pruned on read rather
   *  than on a timer: nothing else ever needs to look at them. */
  private async invites(body: Record<string, unknown>) {
    const player = await this.authed(body.id, body.secret);
    if (!player) return { ok: false, error: 'unauthorised' };
    const live = await this.invitesFor(player.id);
    await this.ctx.storage.put(`invites:${player.id}`, live);
    return { ok: true, invites: live };
  }

  /** Dismisses one invite, so acting on it does not leave it on the list. */
  private async dismissInvite(body: Record<string, unknown>) {
    const player = await this.authed(body.id, body.secret);
    if (!player) return { ok: false, error: 'unauthorised' };
    const fromId = String(body.fromId ?? '').slice(0, 64);
    const live = (await this.invitesFor(player.id)).filter((i) => i.fromId !== fromId);
    await this.ctx.storage.put(`invites:${player.id}`, live);
    return { ok: true, invites: live };
  }

  /** A player's own history. Authenticated: a profile is not public. */
  private async history(body: Record<string, unknown>) {
    const player = await this.authed(String(body.id ?? ''), String(body.secret ?? ''));
    if (!player) return { ok: false, error: 'unauthorised' };
    return { ok: true, matches: await this.historyOf(player.id) };
  }

  /** Daily Challenge: a verified run in, today's standing out. */
  private async dailySubmit(body: Record<string, unknown>) {
    const player = await this.authed(body.id, body.secret);
    if (!player) return { ok: false, error: 'unauthorised' };
    return new DailyBoard(this.ctx.storage).submit(
      { id: player.id, name: player.name, avatar: player.avatar ?? defaultAvatarFor(player.id) },
      body
    );
  }

  /** Daily Challenge boards. The caller's own standing needs their secret;
   *  the boards themselves are public. */
  private async dailyBoard(body: Record<string, unknown>) {
    const player = await this.authed(body.id, body.secret);
    return new DailyBoard(this.ctx.storage).board(
      player ? { id: player.id, name: player.name, avatar: player.avatar ?? defaultAvatarFor(player.id) } : null,
      body
    );
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
    const path = url.pathname.replace(/^.*\/(?=[^/]+$)/, '');

    switch (path) {
      case 'register':
        return Response.json(await this.register(body as { name?: string }));
      case 'rename':
        return Response.json(await this.rename(body as Record<string, unknown>));
      case 'me':
        return Response.json(await this.me(body as Record<string, unknown>));
      case 'addFriend':
        return Response.json(await this.addFriend(body as Record<string, unknown>));
      case 'removeFriend':
        return Response.json(await this.removeFriend(body as Record<string, unknown>));
      case 'friends':
        return Response.json(await this.friendsBoard(body as Record<string, unknown>));
      case 'leaderboard':
        return Response.json({
          rows: ((await this.ctx.storage.get<LeaderboardRow[]>(LEADERBOARD_KEY)) ?? []).slice(0, 100),
        });
      // Internal only — deliberately absent from HUB_ROUTES, so it is not
      // reachable from the public surface. Returns a rating for matchmaking.
      // No secret required: a rating is already public on the leaderboard, and
      // asking for one here grants nothing else.
      case 'rating': {
        const player = await this.getPlayer(String((body as { id?: unknown }).id ?? ''));
        return Response.json({ rating: player?.mmr ?? STARTING_MMR });
      }
      case 'invite':
        return Response.json(await this.invite(body as Record<string, unknown>));
      case 'invites':
        return Response.json(await this.invites(body as Record<string, unknown>));
      case 'dismissInvite':
        return Response.json(await this.dismissInvite(body as Record<string, unknown>));
      case 'setAvatar':
        return Response.json(await this.setAvatar(body as Record<string, unknown>));
      case 'history':
        return Response.json(await this.history(body as Record<string, unknown>));
      case 'result':
        return Response.json(await this.recordResult(body as Record<string, unknown>));
      case 'dailySubmit':
        return Response.json(await this.dailySubmit(body as Record<string, unknown>));
      case 'dailyBoard':
        return Response.json(await this.dailyBoard(body as Record<string, unknown>));
      default:
        return new Response('Not found', { status: 404 });
    }
  }

  private async register({ name }: { name?: string }) {
    const id = crypto.randomUUID();
    // Retry on collision rather than trusting six random characters to be
    // unique forever.
    let code = randomCode();
    for (let i = 0; i < 8; i++) {
      if (!(await this.ctx.storage.get(`code:${code}`))) break;
      code = randomCode();
    }
    const player: StoredPlayer = {
      id,
      secret: crypto.randomUUID(),
      name: cleanName(name, `Player${Math.floor(100 + Math.random() * 900)}`),
      friendCode: code,
      rating: STARTING_POINTS,
      mmr: STARTING_MMR,
      wins: 0,
      losses: 0,
      matches: 0,
      bestChain: 0,
      // Seeded from the id rather than fixed, so a lobby of players who all
      // skipped the picker still looks like several people.
      avatar: defaultAvatarFor(id),
    };
    await this.ctx.storage.put(`code:${code}`, id);
    await this.savePlayer(player);
    return { player: this.publicOf(player), secret: player.secret };
  }

  private async rename(body: Record<string, unknown>) {
    const player = await this.authed(body.id, body.secret);
    if (!player) return { error: 'Unknown player.' };
    player.name = cleanName(body.name, player.name);
    await this.savePlayer(player);
    return { player: this.publicOf(player) };
  }

  private async me(body: Record<string, unknown>) {
    const player = await this.authed(body.id, body.secret);
    if (!player) return { error: 'Unknown player.' };
    return { player: this.publicOf(player) };
  }

  private async addFriend(body: Record<string, unknown>) {
    const player = await this.authed(body.id, body.secret);
    if (!player) return { error: 'Unknown player.' };
    const code = String(body.friendCode ?? '').trim().toUpperCase();
    const targetId = await this.ctx.storage.get<string>(`code:${code}`);
    if (!targetId) return { error: 'No player with that friend code.' };
    if (targetId === player.id) return { error: "That's your own friend code." };

    const friends = (await this.ctx.storage.get<string[]>(`friends:${player.id}`)) ?? [];
    if (friends.includes(targetId)) return { error: 'Already on your friends list.' };
    if (friends.length >= MAX_FRIENDS) return { error: 'Your friends list is full.' };
    friends.push(targetId);
    await this.ctx.storage.put(`friends:${player.id}`, friends);

    // Mutual by design. A one-way friendship would mean your friends board and
    // theirs disagree about who is on it, which reads as a bug.
    const theirs = (await this.ctx.storage.get<string[]>(`friends:${targetId}`)) ?? [];
    if (!theirs.includes(player.id) && theirs.length < MAX_FRIENDS) {
      theirs.push(player.id);
      await this.ctx.storage.put(`friends:${targetId}`, theirs);
    }

    const target = await this.getPlayer(targetId);
    return { added: target ? this.publicOf(target) : null };
  }

  private async removeFriend(body: Record<string, unknown>) {
    const player = await this.authed(body.id, body.secret);
    if (!player) return { error: 'Unknown player.' };
    const targetId = String(body.friendId ?? '');
    for (const [owner, other] of [
      [player.id, targetId],
      [targetId, player.id],
    ]) {
      const list = (await this.ctx.storage.get<string[]>(`friends:${owner}`)) ?? [];
      await this.ctx.storage.put(
        `friends:${owner}`,
        list.filter((f) => f !== other)
      );
    }
    return { ok: true };
  }

  private async friendsBoard(body: Record<string, unknown>) {
    const player = await this.authed(body.id, body.secret);
    if (!player) return { error: 'Unknown player.' };
    const friends = (await this.ctx.storage.get<string[]>(`friends:${player.id}`)) ?? [];
    const rows: LeaderboardRow[] = [];
    // You are always on your own friends board — a board you are not on gives
    // you nothing to measure against.
    for (const id of [player.id, ...friends]) {
      const p = await this.getPlayer(id);
      if (!p) continue;
      rows.push({
        id: p.id,
        name: p.name,
        rating: p.rating,
        wins: p.wins,
        matches: p.matches,
        bestChain: p.bestChain,
        avatar: p.avatar ?? defaultAvatarFor(p.id),
      });
    }
    rows.sort((a, b) => b.rating - a.rating || b.wins - a.wins);
    return { rows };
  }

  /**
   * Applies a finished ranked match. Called by the relay, never by a client —
   * the relay is the only party that actually knows who won.
   *
   * Rating is only adjusted for head-to-head results. A free-for-all has no
   * single opponent to rate against, so those still count towards wins and
   * matches but leave the ladder alone rather than inventing a number.
   */
  private async recordResult(body: Record<string, unknown>) {
    const entries = (body.players ?? []) as {
      id: string;
      secret: string;
      won: boolean;
      place?: number;
      left?: boolean;
      bestChain?: number;
    }[];
    if (!Array.isArray(entries) || entries.length < 2) return { ok: false };
    const count = Number(body.count) || entries.length;
    const mode = isRankedMode(body.mode) ? body.mode : 'classic';

    // Two seats on one account is someone playing themselves on two devices,
    // which would let them hand their own points a win. Nothing to rate here.
    const ids = new Set(entries.map((e) => e?.id));
    if (ids.size !== entries.length) return { ok: false, error: 'duplicate account in result' };

    const loaded: StoredPlayer[] = [];
    for (const e of entries) {
      const p = await this.authed(e.id, e.secret);
      // An unverified entry disqualifies the whole result rather than being
      // dropped: a partial result would rate the honest half of the match.
      if (!p) return { ok: false, error: 'unverified player in result' };
      loaded.push(p);
    }

    const before = loaded.map((p) => p.rating);
    const places = entries.map((e, i) => Number(e.place) || (e.won ? 1 : i + 2));

    for (let i = 0; i < loaded.length; i++) {
      const p = loaded[i];
      const e = entries[i];
      p.matches += 1;
      if (e.won) p.wins += 1;
      else p.losses += 1;
      const chain = Number(e.bestChain) || 0;
      if (chain > p.bestChain) p.bestChain = chain;
      const delta = pointsFor(count, places[i], !!e.left, mode, p.streak ?? 0);
      p.rating = applyPoints(p.rating, delta);
      p.streak = nextStreak(p.streak ?? 0, delta);
    }

    // The hidden matchmaking rating still moves on head-to-head results, so a
    // strong player keeps being matched with strong players.
    if (loaded.length === 2) {
      const [a, b] = loaded;
      const scoreA = places[0] < places[1] ? 1 : 0;
      const ma = a.mmr ?? STARTING_MMR;
      const mb = b.mmr ?? STARTING_MMR;
      a.mmr = Math.round(ma + K_FACTOR * (scoreA - expectedScore(ma, mb)));
      b.mmr = Math.round(mb + K_FACTOR * (1 - scoreA - expectedScore(mb, ma)));
    }

    for (const p of loaded) await this.savePlayer(p);

    const at = Date.now();
    for (let i = 0; i < loaded.length; i++) {
      const self = loaded[i];
      const others = loaded.filter((_, j) => j !== i);
      const headToHead = loaded.length === 2;
      await this.pushHistory(self.id, {
        at,
        won: places[i] === 1,
        opponent: headToHead ? others[0].name : `${count}-player · ${ordinal(places[i])}${entries[i].left ? ' (left)' : ''}`,
        opponentAvatar: headToHead ? others[0].avatar ?? defaultAvatarFor(others[0].id) : self.avatar ?? defaultAvatarFor(self.id),
        delta: self.rating - before[i],
        rating: self.rating,
        bestChain: Number(entries[i].bestChain) || 0,
        place: places[i],
        players: count,
        mode,
      });
    }
    return {
      ok: true,
      ratings: loaded.map((p, i) => ({ id: p.id, rating: p.rating, delta: p.rating - before[i] })),
    };
  }
}
