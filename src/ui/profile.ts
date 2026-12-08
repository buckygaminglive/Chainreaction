/**
 * The profile screen: who you are, where you rank, and what you have played.
 *
 * Its own module rather than more of `main.ts`, which is already the largest
 * file in the project. Everything here reads from the account and the local
 * stats and writes back through `account`; it owns no game state.
 *
 * Two records are shown and deliberately kept apart. The ranked record belongs
 * to the account and follows the player between devices; the local record is
 * this browser's own tally of pass-and-play. Summing them would produce a
 * number that answers no question anybody has.
 */
import { account } from '../net/account';
import { stats } from '../game/stats';
import { rankFor, rankProgress, nextRankAt, RANK_METAL } from '../game/rank';
import { rankBadgeSvg } from '../render/rankBadge';
import { PICKER_KEYS, DEFAULT_AVATAR, avatarSvg, avatarFigureSvg, avatarName, defaultAvatarFor } from '../render/avatar';
import type { MatchRecord, PlayerProfile } from '../net/protocol';

const $ = (id: string) => document.getElementById(id) as HTMLElement;

/** Escapes text taken from the relay before it goes anywhere near innerHTML.
 *  Names are cleaned server-side, but a second build writing to this endpoint
 *  is exactly the sort of assumption that stops being true quietly. */
function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string
  );
}

/**
 * "just now", "18m", "3h", "6d".
 *
 * Relative rather than absolute because a stored timestamp carries no
 * timezone, and rendering one in the viewer's zone would silently claim a
 * match happened at a time it did not.
 */
function ago(at: number): string {
  const seconds = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return `${Math.round(days / 30)}mo ago`;
}

/** The stage avatar is drawn big; everything else that shows it stays small. */
const HERO = 176;

/** The name is the page's wordmark: the face is drawn from data-text, so the
 *  two must always change together. Long names step the size down rather
 *  than wrapping or running under the edge. */
function setName(text: string) {
  const el = $('profile-name');
  el.textContent = text;
  el.dataset.text = text;
  el.classList.toggle('long', text.length > 11);
  el.classList.toggle('longer', text.length > 14);
}

function setHero(key: string) {
  $('profile-avatar-btn').innerHTML = avatarFigureSvg(key, HERO);
}

/** Paints the tier's metal onto the page, so the chip, the bar and the glow
 *  all speak the same colour. */
function setMetal(rankKey: string) {
  const [m0, m1, m2] = RANK_METAL[rankKey] ?? RANK_METAL.unranked;
  const page = $('screen-profile');
  page.style.setProperty('--m0', m0);
  page.style.setProperty('--m1', m1);
  page.style.setProperty('--m2', m2);
}

function renderLevel() {
  const s = stats.get();
  $('profile-level').textContent = String(stats.level(s));
}

/** Renders the rank chip and the "to next tier" tile with its bar. */
function renderRank(profile: PlayerProfile) {
  const rank = rankFor(profile.rating);
  setMetal(rank.key);
  $('profile-badge').innerHTML = rankBadgeSvg(rank, 22);
  $('profile-rank-name').textContent = rank.name;
  $('profile-rating').textContent = String(profile.rating);

  const progress = Math.round(rankProgress(profile.rating) * 100);
  const fill = $('profile-rank-fill');
  // scaleX rather than width, so the fill animates on the compositor.
  fill.style.transform = `scaleX(${progress / 100})`;
  fill.parentElement?.setAttribute('aria-valuenow', String(progress));

  const next = nextRankAt(profile.rating);
  $('profile-next-n').textContent = next === null ? 'Top' : String(next - profile.rating);
  $('profile-rank-note').textContent = next === null ? 'Highest tier' : `To ${rankFor(next).name}`;
}

function renderRecord(profile: PlayerProfile) {
  $('profile-wins').textContent = String(profile.wins);
  $('profile-losses').textContent = String(profile.losses);
  // Ranked matches only, and only once there are some: "0%" on a fresh account
  // reads as a verdict rather than as an absence of data.
  $('profile-winrate').innerHTML = profile.matches
    ? `${Math.round((profile.wins / profile.matches) * 100)}<small>%</small>`
    : '—';
  $('profile-chain').innerHTML = `<small>×</small>${profile.bestChain}`;
}

/** The last five ranked results as W / L keys, newest first. Empty slots
 *  stay as dim sockets so the strip keeps its shape on a new account. */
function renderForm(matches: MatchRecord[]) {
  const last = matches.slice(0, 5);
  $('profile-form').innerHTML = Array.from({ length: 5 }, (_, i) => {
    const m = last[i];
    return m ? `<b class="${m.won ? 'w' : 'l'}">${m.won ? 'W' : 'L'}</b>` : '<b class="none"></b>';
  }).join('');
}

function renderHistory(matches: MatchRecord[]) {
  const host = $('profile-history');
  renderForm(matches);
  // The empty state drops the list chrome. A lone paragraph inside a bordered,
  // filled row container reads as a disabled text input rather than as "there
  // is nothing here yet".
  host.classList.toggle('is-empty', matches.length === 0);
  if (!matches.length) {
    host.innerHTML =
      '<span class="empty-mark" aria-hidden="true"></span>' +
      '<p>No ranked matches yet.<br><span class="empty-hint">Win or lose a quick match and it appears here.</span></p>';
    return;
  }
  host.innerHTML = matches
    .map((m, i) => {
      const sign = m.delta > 0 ? '+' : m.delta < 0 ? '−' : '';
      return `
      <div class="prof-match ${m.won ? 'won' : 'lost'}" style="--i:${Math.min(i, 8)}">
        <span class="pm-res">${m.won ? 'W' : 'L'}</span>
        <span class="pm-av">${avatarSvg(m.opponentAvatar || defaultAvatarFor(m.opponent), 34)}</span>
        <span class="pm-tx"><b>${esc(m.opponent)}</b><span>Best ×${m.bestChain} · ${ago(m.at)}</span></span>
        <span class="pm-delta ${m.delta >= 0 ? 'up' : 'down'}">${sign}${Math.abs(m.delta)}</span>
      </div>`;
    })
    .join('');
}

function renderLocal() {
  const s = stats.get();
  const losses = Math.max(0, s.matches - s.wins);
  renderLevel();
  $('profile-local').innerHTML = `
    <div class="prof-ro"><b>${s.wins}</b><span class="hud-k">Wins</span></div>
    <div class="prof-ro"><b>${losses}</b><span class="hud-k">Losses</span></div>
    <div class="prof-ro"><b><small>×</small>${s.bestChain}</b><span class="hud-k">Chain</span></div>
    <div class="prof-ro"><b>${s.bestCapture}</b><span class="hud-k">Capture</span></div>`;
}

/** Builds the avatar row once. Selection state is applied separately so
 *  choosing does not rebuild every SVG. */
function buildPicker(onPick: (key: string) => void) {
  const host = $('profile-avatar-picker');
  if (host.childElementCount) return;
  host.innerHTML = PICKER_KEYS.map(
    (key, i) =>
      `<button class="avatar-option" style="--n:${i}" data-avatar="${key}" title="${avatarName(key)}" aria-label="${avatarName(key)}">${avatarSvg(key, 44)}</button>`
  ).join('');
  host.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>('[data-avatar]');
    if (button?.dataset.avatar) onPick(button.dataset.avatar);
  });
}

/** Marks the chosen crew member and slides the row so it is in view. */
function markSelected(key: string, smooth = false) {
  const host = $('profile-avatar-picker');
  let active: HTMLElement | null = null;
  host.querySelectorAll<HTMLElement>('[data-avatar]').forEach((el) => {
    const on = el.dataset.avatar === key;
    el.classList.toggle('active', on);
    el.setAttribute('aria-pressed', String(on));
    if (on) active = el;
  });
  const el = active as HTMLElement | null;
  if (el) {
    const left = el.offsetLeft - (host.clientWidth - el.offsetWidth) / 2;
    host.scrollTo({ left: Math.max(0, left), behavior: smooth ? 'smooth' : 'auto' });
  }
}

/** Replays the stage entrance each time the tab is opened. */
let enterTimer = 0;
function playEnter() {
  const page = $('screen-profile');
  page.classList.remove('prof-enter');
  void page.offsetWidth;
  page.classList.add('prof-enter');
  clearTimeout(enterTimer);
  enterTimer = window.setTimeout(() => page.classList.remove('prof-enter'), 1800);
}

export interface ProfileHooks {
  /** Plays the shared button tick, so this module needs no audio import. */
  tap: () => void;
  /** The name to start the rename field from. */
  currentName: () => string;
  /** Longest name the relay accepts. */
  maxName: number;
  /** Saves a new name everywhere it lives and says what happened. */
  onRename: (name: string) => Promise<{ ok: boolean; error: boolean; message: string }>;
  /** Called after a successful avatar change, so callers can refresh any
   *  other place the avatar is shown. */
  onChanged?: (profile: PlayerProfile) => void;
}

let hooks: ProfileHooks;

/**
 * Fills the profile from the account, then fetches history in the background.
 *
 * The two are separate on purpose: everything except history is already known
 * locally, so the screen paints immediately and the network only delays the
 * one section that genuinely needs it.
 */
export async function renderProfile() {
  playEnter();
  // The account is minted lazily when a player first goes online, so opening
  // this screen from the title is often the first time it has been needed.
  // `load` fetches a stored one and, deliberately, never creates one — looking
  // at your own profile should not sign a local-only player up for anything.
  if (!account.profile && account.credentials) {
    // The markup's placeholder values (Bronze, 1000, zeroes) would otherwise
    // sit there looking like a real, empty record for the length of a round
    // trip. Blanking them says "fetching" rather than "you have nothing".
    setName('Loading…');
    $('profile-rank-note').textContent = '';
    const host = $('profile-history');
    host.classList.add('is-empty');
    host.innerHTML = '<span class="empty-mark spin-mark" aria-hidden="true"></span><p>Loading…</p>';
    await account.load();
  }

  const profile = account.profile;
  if (!profile) {
    // A local-only player has no account yet, and that is a normal state
    // rather than an error — the screen still has their device record to show.
    // It gets a real avatar and badge anyway: leaving those two boxes empty
    // reads as something failing to load rather than as nothing to show.
    setName(hooks.currentName() || 'No account yet');
    $('profile-code').textContent = '------';
    setHero(DEFAULT_AVATAR);
    markSelected(DEFAULT_AVATAR);
    setMetal('unranked');
    $('profile-badge').innerHTML = rankBadgeSvg(rankFor(0), 22);
    $('profile-rank-name').textContent = rankFor(0).name;
    $('profile-rating').textContent = '0';
    $('profile-next-n').textContent = '—';
    $('profile-rank-note').textContent = 'Play online once';
    renderForm([]);
    const host = $('profile-history');
    host.classList.add('is-empty');
    host.innerHTML =
      '<span class="empty-mark" aria-hidden="true"></span>' +
      '<p>No account yet.<br><span class="empty-hint">Play online once and one is created for you — no sign-up.</span></p>';
    renderLocal();
    return;
  }

  const avatar = profile.avatar || defaultAvatarFor(profile.id);
  setName(profile.name);
  $('profile-code').textContent = profile.friendCode;
  setHero(avatar);
  markSelected(avatar);

  renderRank(profile);
  renderRecord(profile);
  renderLocal();

  const host = $('profile-history');
  host.classList.add('is-empty');
  host.innerHTML = '<span class="empty-mark spin-mark" aria-hidden="true"></span><p>Loading…</p>';
  renderHistory(await account.history());
}

/** Wires the screen once. Safe to call at startup; does no network work. */
export function initProfile(h: ProfileHooks) {
  hooks = h;

  buildPicker(async (key) => {
    hooks.tap();
    // Painted before the round trip so the choice feels instant, then
    // reconciled: if the relay rejects the key, the next render puts the real
    // one back rather than leaving a lie on screen.
    markSelected(key, true);
    setHero(key);
    const updated = await account.setAvatar(key);
    if (updated) {
      markSelected(updated.avatar);
      setHero(updated.avatar);
      hooks.onChanged?.(updated);
    }
  });

  // The picker is always on screen under the stage; tapping the hero just
  // nudges it so the row is noticed.
  $('profile-avatar-btn').addEventListener('click', () => {
    hooks.tap();
    const picker = $('profile-avatar-picker');
    picker.classList.remove('nudge');
    void picker.offsetWidth;
    picker.classList.add('nudge');
    picker.querySelector<HTMLElement>('.avatar-option.active')?.focus({ preventScroll: true });
  });

  // Rename in place: the two keys give way to a recessed field with Save and
  // a close key. Enter saves, Escape or the close key puts the keys back.
  const acts = document.querySelector<HTMLElement>('.prof-acts')!;
  const form = $('profile-rename') as HTMLFormElement;
  const input = $('profile-name-input') as HTMLInputElement;
  const note = $('profile-name-note');
  input.maxLength = hooks.maxName;
  let noteTimer = 0;
  const say = (text: string, bad = false) => {
    note.textContent = text;
    note.classList.toggle('bad', bad);
    clearTimeout(noteTimer);
    noteTimer = window.setTimeout(() => (note.textContent = ''), 2600);
  };
  const setRenaming = (open: boolean) => {
    form.classList.toggle('hidden', !open);
    acts.classList.toggle('hidden', open);
    if (open) {
      input.value = hooks.currentName();
      input.focus();
      input.select();
    }
  };
  $('profile-rename-btn').addEventListener('click', () => {
    hooks.tap();
    setRenaming(true);
  });
  $('profile-rename-cancel').addEventListener('click', () => {
    hooks.tap();
    setRenaming(false);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') setRenaming(false);
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hooks.tap();
    const name = input.value.trim();
    if (!name) {
      say('Type a name first.', true);
      input.focus();
      return;
    }
    if (name === hooks.currentName()) {
      setRenaming(false);
      return;
    }
    // Shown at once; the relay round trip only confirms it.
    setName(name);
    setRenaming(false);
    const result = await hooks.onRename(name);
    setName(hooks.currentName());
    say(result.message, result.error);
  });

  $('profile-copy-btn').addEventListener('click', async () => {
    hooks.tap();
    const code = $('profile-code').textContent ?? '';
    const button = $('profile-copy-label');
    try {
      await navigator.clipboard.writeText(code);
      button.textContent = 'Copied';
    } catch {
      // Clipboard access is refused in plenty of ordinary situations — an
      // insecure origin, a browser that wants a fresher gesture. The code is
      // on screen either way, so this says so instead of failing.
      button.textContent = 'Select it';
    }
    setTimeout(() => (button.textContent = 'Copy code'), 1600);
  });
}
