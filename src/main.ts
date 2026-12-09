import './style.css';
import { GameEngine } from './game/GameEngine';
import type { EngineSnapshot, PlayerConfig, MoveEvent, MoveResult } from './game/types';
import { DEFAULT_MODE, GAME_MODES, MODE_ORDER, type GameModeKey } from './game/modes';
import { layoutForMode, randomSeed } from './game/cells';
import { layoutFor } from './render/orbLayout';
import { chooseMove, chooseMoveDeep, choosePower, skillForRound } from './game/ai';
import { HOME_FILM } from './ui/homeFilm';
import { POWERS, POWER_CHAIN, POWER_SLOTS, type PowerKey } from './game/powers';
import { pickBot, type Bot } from './game/bots';
import { stats, levelProgress } from './game/stats';
import {
  CHALLENGE_TRIES,
  LEAGUES,
  MISSIONS,
  YOU,
  buildChallenge,
  challengeDay,
  challengeShareText,
  engineFor,
  judge,
  leagueFor,
  missionBrief,
  missionFor,
  msUntilNextChallenge,
  replayChallenge,
  rivalMove,
  starText,
  weekOf,
  weekdayOf,
  type DailyChallenge,
  type MissionInfo,
  type RunStatus,
} from './game/dailyChallenge';
import { dailyState, MAX_FREEZES } from './game/dailyState';
import type { DailyBoardResponse, DailyRow } from './net/dailyProtocol';
import {
  initNative,
  hideSplashWhenPainted,
  isNative,
  onBackButton,
  share,
  shareImage,
  roomLink,
  roomCodeFromUrl,
  PUBLIC_ORIGIN,
  exitApp,
} from './native';
import { RANKS, RANK_METAL, rankFor, rankProgress, rankStep } from './game/rank';
import { rankBadgeSvg } from './render/rankBadge';
import {
  prefs,
  MAX_NAME_LENGTH,
  MAX_CALLSIGN_LENGTH,
  MAX_SEATS,
  CUSTOM_MIN,
  CUSTOM_MAX,
  type MotionPref,
  type OrientationPref,
} from './game/prefs';
// Three.js is the bulk of the bundle and nothing outside the board needs it,
// so the renderer is pulled in on demand when a match actually starts — the
// menu, the online screens and the join-by-link flow all load without it.
import type { ThreeRenderer, OrbStyle } from './render3d/ThreeRenderer';
import type { IntroCue, MatchIntro } from './render3d/MatchIntro';
import { BlastDoors } from './ui/BlastDoors';
import type { VictoryCinematic, VictoryCue, VictoryWinner } from './render3d/VictoryCinematic';
import { crewSvg } from './art/crew';
import { PLAYER_THEMES } from './render/theme';
import { modePreview } from './render/modePreview';
import { modeArtSvg } from './art/modeArt';
import { sfx, type ClipHandle } from './sfx/Sfx';
import { haptics } from './sfx/Haptics';
import { NetClient } from './net/NetClient';
import { LanFinder, LanHost, LOCAL_ROOM_CODE, joinLocal, lanTransport, type FoundHost } from './lan/lanSession';
import { account } from './net/account';
import { initProfile, renderProfile } from './ui/profile';
import { attachSheet, attachSwipePager } from './ui/sheet';
import { ICON_CLOSE, ICON_EDIT, ICON_SOUND_OFF, ICON_SOUND_ON, POWER_ICONS } from './ui/icons';
import { avatarSvg, crewFor, CREW_KEYS, defaultAvatarFor, DEFAULT_AVATAR } from './render/avatar';
import { bestFit, boardAspect, maxDims, roomBoardOk, shouldTurn, suggestRoomBoard, swapDims } from './game/boardFit';
import { renderShareCard } from './art/shareImage';
import type { ShareCardData, ShareCell } from './art/shareCard';
import { randomPlayerName } from './game/names';
import { Nova } from './guide/nova';
import { Commentator } from './guide/commentator';
import { novaFaceSvg } from './guide/novaFace';
import { pixelRatioFor, type GraphicsDetail, type OrbDetail, type ParticleLevel, type ShadowLevel } from './render3d/quality';
import { currentAutoTier, currentDetail, getGraphics, onGraphicsChange, setGraphics, type FpsCap, type GraphicsPreset } from './render3d/graphics';
import { telemetry } from './net/telemetry';
import {
  TAUNTS,
  TAUNT_COOLDOWN_MS,
  CHAT_GROUPS,
  CHAT_PHRASES,
  CHAT_COOLDOWN_MS,
} from './net/taunts';
import { TYPED_COOLDOWN_MS, TYPED_MAX, cleanTyped } from './net/chatFilter';
import {
  MODE_MULTIPLIER,
  PLACE_POINTS,
  RANKED_PLAYER_COUNTS,
  basePoints,
  isRankedMode,
  isRankedPlayers,
  leavePenalty,
  ordinal,
  pointsFor,
  streakBonus,
  type RankedMode,
  type RankedPlayers,
} from './net/rankPoints';
import { LEGACY_MAX_PLAYERS, ROOM_MAX_PLAYERS, type BoardSizeKey, type NetPlayer, type SeriesState } from './net/protocol';

const BOARD_SIZES: Record<BoardSizeKey, { rows: number; cols: number }> = {
  small: { rows: 9, cols: 5 },
  medium: { rows: 11, cols: 6 },
  large: { rows: 13, cols: 7 },
};

/** The shape the screen is asking for. A board is the whole screen here, so a
 *  portrait lattice on a monitor letterboxes into a strip down the middle with
 *  two thirds of the display doing nothing. 1.15 rather than 1.0 so a nearly
 *  square window does not flip back and forth on a few pixels of resize. */
function screenPrefersLandscape(): boolean {
  return window.innerWidth > window.innerHeight * 1.15;
}

/** Rows and columns swapped when playing wide. One definition of how big each
 *  board is; orientation is a transform on top of it, matching the relay. */
function orient(size: { rows: number; cols: number }, landscape: boolean) {
  return landscape ? { rows: size.cols, cols: size.rows } : size;
}

/** The player's choice, or the screen's if they left it on auto. */
function useLandscape(): boolean {
  if (orientationPref === 'landscape') return true;
  if (orientationPref === 'portrait') return false;
  return screenPrefersLandscape();
}

/** The dimensions a local game would actually be played on. */
function boardDims(size?: BoardSizeKey) {
  if (size === undefined && customBoard) return customAuto ? suggestCustom(numPlayers) : fitCustom(customRows, customCols);
  return orient(BOARD_SIZES[size ?? boardSizeKey], useLandscape());
}

// ---------- Custom board (pass and play) ----------
/** Smallest a cell may be drawn, in CSS pixels. Under this a fingertip
 *  covers more than one cell and taps start landing on the wrong one. */
const MIN_CELL_PX = 30;

/** Tables this big get a player tray under the board instead of a row of
 *  pills along the top. */
const TRAY_MIN_PLAYERS = 5;

/** Columns in the tray: one row across a wide screen, two on a tall one. */
function trayColumns(players: number): number {
  return screenPrefersLandscape() ? players : Math.ceil(players / 2);
}

/** The space the board gets in a local match with this many players: the
 *  window less the top bar, the clock row in timed modes, and the tray. */
function boardSpacePx(
  players = numPlayers,
  timed: boolean = !!GAME_MODES[modeKey].turnSeconds
): { w: number; h: number } {
  const wide = window.innerWidth >= 600;
  const hud = wide ? 66 : 60;
  const clock = timed ? (wide ? 26 : 22) : 0;
  // The dock under the board: one slim row of faces (see .game-dock).
  const tray = players < TRAY_MIN_PLAYERS ? 0 : wide ? 62 : 58;
  const banner = GAME_MODES[modeKey].seriesLength > 1 || GAME_MODES[modeKey].solo || GAME_MODES[modeKey].teams ? 24 : 0;
  const powers = GAME_MODES[modeKey].powers ? 50 : 0;
  return { w: Math.max(200, window.innerWidth), h: Math.max(200, window.innerHeight - hud - clock - tray - banner - powers) };
}

function customLimits(): { rows: number; cols: number } {
  return maxDims(boardSpacePx(), MIN_CELL_PX, CUSTOM_MIN, CUSTOM_MAX);
}

/** Every player needs room to start and to be chased: at least six cells per
 *  player, or a big table is over before anyone has a corner. */
function minCellsFor(players: number): number {
  return Math.max(CUSTOM_MIN * CUSTOM_MIN, players * 6);
}

/** A custom board clamped to what this screen can draw. */
function fitCustom(rows: number, cols: number): { rows: number; cols: number } {
  const lim = customLimits();
  return {
    rows: Math.min(lim.rows, Math.max(CUSTOM_MIN, rows)),
    cols: Math.min(lim.cols, Math.max(CUSTOM_MIN, cols)),
  };
}

/** The board that best fills this screen for this many players. */
function suggestCustom(players: number): { rows: number; cols: number } {
  return bestFit(boardSpacePx(), Math.max(60, players * 8), customLimits(), CUSTOM_MIN, orientationPref);
}

/** A chain has to reach this depth before it's worth interrupting the board
 *  with a counter — below it, every ordinary move would flash a "×1". */
const CHAIN_CALLOUT_MIN = 2;
/** Depth at which a cascade also gets the screen-level vignette pulse. */
const CHAIN_FLASH_MIN = 4;

/** Team Battle pairs teammates into related emissions — cool side vs warm side
 *  — so you can read which half of the board is yours without counting names. */
const TEAM_COLOR_INDICES = [
  [0, 5],
  [1, 7],
];
const TEAM_NAMES = ['Team A', 'Team B'];

/** In Survival the human always holds seat 0 and the system holds seat 1. */
const AI_PLAYER_ID = 1;


const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const systemReducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The effective setting: the player's choice where they made one, the
 *  operating system's where they left it on auto. */
const reducedMotion = () =>
  motionPref === 'reduced' || (motionPref === 'auto' && systemReducedMotion());

let numPlayers = 2;
let boardSizeKey: BoardSizeKey = 'medium';
let customBoard = false;
let customRows = 11;
let customCols = 6;
let customAuto = true;
let orbStyle: OrbStyle = 'dots';
let modeKey: GameModeKey = DEFAULT_MODE;
let engine: GameEngine | null = null;
let renderer: ThreeRenderer | null = null;
let animating = false;
let muted = false;
let motionPref: MotionPref = 'auto';
let orientationPref: OrientationPref = 'auto';
/** Names for local seats, indexed by seat. Empty means "not named", which
 *  falls back to Player N rather than storing the fallback as if it were a
 *  choice somebody made. */
let localNames: string[] = [];
/** Orb colour picked per local seat (palette index, -1 = the seat's usual). */
let localColors: number[] = [];
/** The seat whose colour strip is open in the roster, or -1. */
let pickingSeat = -1;
/** The name this device plays online under. */
let callsign = '';
// Bumped whenever the current game is torn down (leaving to the menu,
// starting a new game). A cascade's explode sound is scheduled via
// setTimeout to land on the real blast moment, which can still be pending
// after the player has already navigated away — capturing the generation at
// schedule time and checking it when the timeout fires stops that stale
// sound from playing over whatever screen is showing now. The AI's think
// delay and the Blitz clock are gated on it for the same reason.
let soundGeneration = 0;

// ---------- Per-match telemetry (feeds the result card and local stats) ----------
let matchTurns = 0;
/** Wall-clock start of the mounted match, for the session/completion metrics
 *  §14 asks for. Zero between matches. */
let matchStartedAt = 0;
let matchBestChain = 0;
let matchBestCapture = 0;

// ---------- Series / run state ----------
/** Games won per player id in a Tournament series. */
let seriesScore = new Map<number, number>();
let seriesGame = 1;
/** Where an online Tournament stands, as the relay last said. */
type LiveSeries = SeriesState & { nextAt: number };
let netSeries: LiveSeries | null = null;
let netSeriesTimer = 0;
/** The next update, until the board catches up with it. */
let pendingSeries: LiveSeries | null = null;
/** Who won the game on the result card. */
let lastWinnerId = -1;
let survivalRound = 1;

// ---------- Online state ----------
let net: NetClient | null = null;
let onlineMode = false;
let myPlayerId = -1;
let lobbyBoardSize: BoardSizeKey = 'medium';
/** The room's orientation. The host's choice, applied to everyone — a board
 *  cannot be tall for one player and wide for another. */
let lobbyOrbStyle: OrbStyle = 'dots';
let lobbyMode: GameModeKey = DEFAULT_MODE;
let intentionalDisconnect = false;
/** True between asking for a quick match and that match starting. The host's
 *  client kicks the game off automatically once the room fills, so neither
 *  side has to find and press Start. */
let quickMatchPending = false;
/** True for a match that came from the ranked queue — leaving it costs points. */
let rankedMatch = false;

/** A local (Wi-Fi / hotspot) game: this phone hosts it, or joined one. */
let lanHost: LanHost | null = null;
let lanMode = false;
/** Where the local room is, as shown in its lobby. */
let lanAddress = '';

function stopLanHost() {
  const host = lanHost;
  lanHost = null;
  if (host) void host.stop();
}

function disconnectNet() {
  intentionalDisconnect = true;
  net?.disconnect();
  net = null;
  hideLobbyStatus();
  stopLanHost();
  lanMode = false;
}

// ---------- DOM refs ----------
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const screenMenu = $('screen-menu');
const screenGame = $('screen-game');
const screenWin = $('screen-win');
const screenHowto = $('screen-howto');
const screenOnline = $('screen-online');
const screenLobby = $('screen-lobby');
const screenSetup = $('screen-setup');
const screenSettings = $('screen-settings');
const screenProfile = $('screen-profile');
const screenRanked = $('screen-ranked');
const screenBoards = $('screen-boards');
const screenDailyPage = $('screen-daily-page');
const tabbarEl = $('tabbar');
const screenCpu = $('screen-cpu');
const screenLocal = $('screen-local');
const screenDaily = $('screen-daily');
const homeXpFill = $('home-xp-fill');
const homeNameEl = $('home-name');
const homeAvatarEl = $('home-avatar');
const dailyBtn = $('daily-btn');
const dailySubEl = $('daily-sub');
const dailyStreakEl = $('daily-streak');
const cpuSubEl = $('cpu-sub');
const cpuLevelGroup = $('cpu-level-group');
const cpuBlurbEl = $('cpu-level-blurb');
const cpuSizeGroup = $('cpu-size-group');
const puzzleHudEl = $('puzzle-hud');
const nameFieldEl = $('name-field');
const homeFilmEl = $('home-film') as HTMLVideoElement;
const homeFilmWrap = homeFilmEl.parentElement as HTMLElement;
const hudEl = $('reactor-hud');
const hudPips = Array.from(hudEl.querySelectorAll<HTMLElement>('.hud-pips i'));
const hudStatusEl = $('hud-status');
const hudChainEl = $('hud-chain');
const volumeRange = $<HTMLInputElement>('volume-range');
const volumeValueEl = $('volume-value');
const musicRange = $<HTMLInputElement>('music-range');
const musicValueEl = $('music-value');
const hapticsGroup = $('haptics-group');
const hapticsNoteEl = $('haptics-note');
const motionGroup = $('motion-group');
const introGroup = $('intro-group');
const telemetryGroup = $('telemetry-group');
const telemetryNoteEl = $('telemetry-note');
const ALL_SCREENS = [screenMenu, screenDailyPage, screenOnline, screenBoards, screenProfile, screenGame, screenLobby, screenRanked, screenCpu, screenLocal, screenSetup];

const playersCountEl = $('players-count');
const playersFieldEl = $('players-field');
const playersNoteEl = $('players-note');
const playerRosterEl = $('player-roster');
const boardSizeGroup = $('board-size-group');
const orientationGroup = $('orientation-group');
const lobbyOrientationGroup = $('lobby-orientation-group');
const modeGroup = $('mode-group');
const modeBlurbEl = $('mode-blurb');
const modePreviewEl = $('mode-preview');
const modeCaptionEl = $('mode-caption');
const modeLegendEl = $('mode-legend');

const levelChipEl = $('level-chip');

const playPillsEl = $('player-pills');
const playerTrayEl = $('player-tray');
const boardHost = $('board-host');
const chainReadoutEl = $('chain-readout');
const boardToastEl = $('board-toast');
const boardFlashEl = $('board-flash');
const matchBannerEl = $('match-banner');
const turnClockEl = $('turn-clock');
const turnClockFill = $('turn-clock-fill');
const turnClockValue = $('turn-clock-value');
const tauntBarEl = $('taunt-bar');
const tauntToggleEl = $<HTMLButtonElement>('taunt-toggle');
const tauntPaletteEl = $('taunt-palette');
const tauntFeedEl = $('taunt-feed');
const powerBarEl = $('power-bar');
const powerSlotsEl = $('power-slots');
const powerInfoEl = $('power-info');
const powerSlamEl = $('power-slam');
const chatToggleEl = $<HTMLButtonElement>('chat-toggle');
const chatPaletteEl = $('chat-palette');
const rematchStateEl = $('rematch-state');
const winCardEl = document.querySelector('.win-card') as HTMLElement;
const winNameEl = $('win-name');
const winVerbEl = $('win-verb');
const winEyebrowEl = screenWin.querySelector('.win-eyebrow') as HTMLElement;
const winMetricsEl = $('win-metrics');
const winLeaderboardEl = $('win-leaderboard');
const winRankEl = $('win-rank');
const playAgainBtn = $('play-again-btn');
const confettiLayer = $('confetti-layer');

// ---------- Nova ----------
/** The computer has a face and a voice: Nova guides the lesson and talks
 *  through every match against her. */
const nova = new Nova(sfx);
const commentator = new Commentator(nova);
const novaDockEl = $('nova-dock');
const winNovaEl = $('win-nova');
const lessonBarEl = $('lesson-bar');
const lessonStepEl = $('lesson-step');
const lessonActionsEl = $('lesson-actions');
document.querySelectorAll<HTMLElement>('.nova-stage .nova-pfp').forEach((el) => {
  el.innerHTML = novaFaceSvg(128);
});
const NOVA_GAMES_KEY = 'fissile.nova.games';
/** Finished games against Nova — the first few get coaching tips. */
let novaGames = 0;
try {
  novaGames = Math.max(0, Number(localStorage.getItem(NOVA_GAMES_KEY)) || 0);
} catch {
  /* storage unavailable */
}
/** How the last game against her went, so a rematch opens with the right line. */
let novaLastResult: 'won' | 'lost' | null = null;
let novaLastLevel: number | null = null;
/** The interactive lesson is mounted. Like a Daily puzzle, it uses a real
 *  board but scores nothing and never shows the result card. */
let lessonMode = false;
/** Bumped whenever a lesson starts or is abandoned, so a script still
 *  awaiting a tap from an old lesson does nothing when it resumes. */
let lessonToken = 0;

/* In a match Nova speaks from a slim pill over the match line, in the space
 * above the board, instead of a bubble over its bottom rows: she must never
 * hide a cell. Its top follows the HUD, whose height differs by device. */
function syncNovaDock() {
  const screen = document.getElementById('screen-game');
  if (!screen) return;
  const hud = document.getElementById('hud-top');
  const anchor = matchBannerEl.classList.contains('hidden') ? null : matchBannerEl;
  const base = screen.getBoundingClientRect().top;
  const top = anchor ? anchor.getBoundingClientRect().top : (hud?.getBoundingClientRect().bottom ?? base + 60) + 2;
  novaDockEl.style.setProperty('--nova-top', `${Math.max(0, Math.round(top - base))}px`);
}
new ResizeObserver(syncNovaDock).observe(document.getElementById('hud-top') ?? document.body);
window.addEventListener('resize', syncNovaDock);

function startNovaCommentary(level: number) {
  nova.attach(novaDockEl);
  syncNovaDock();
  const rematch = novaLastLevel === level ? novaLastResult : null;
  novaLastLevel = level;
  commentator.start({ level, aiId: AI_PLAYER_ID, humanId: 0, rematch, gamesPlayed: novaGames, mode: modeKey });
  commentator.armIdle();
}

const nameInput = $<HTMLInputElement>('name-input');
const nameSaveBtn = $('name-save-btn');
const nameNoteEl = $('name-note');
const joinCodeInput = $<HTMLInputElement>('join-code-input');
const createRoomBtn = $('create-room-btn');
const joinRoomBtn = $('join-room-btn');
const onlineErrorEl = $('online-error');
const quickModeGroup = $('quick-mode-group');
const quickSizeGroup = $('quick-size-group');
const quickPreviewEl = $('quick-preview');
const quickCaptionEl = $('quick-caption');
const quickLegendEl = $('quick-legend');
const quickModeBlurbEl = $('quick-mode-blurb');
const quickMatchBtn = $<HTMLButtonElement>('quick-match-btn');
const quickStatusEl = $('quick-status');
const quickStatusText = $('quick-status-text');
const quickCancelBtn = $('quick-cancel-btn');
const roomsListEl = $('rooms-list');
const roomsRefreshBtn = $('rooms-refresh-btn');
const roomsLiveEl = $('rooms-live-n');

// The online deck's static dressing. The ranked tile names the modes the
// queue offers (first three, then a count), straight from the mode table so
// it can never advertise one that is not there; the private-room tile shows
// a few of the crew and how many a room holds.
{
  const online = MODE_ORDER.filter((k) => GAME_MODES[k].online);
  $('deck-modes').innerHTML =
    online.slice(0, 3).map((k) => `<span>${escapeHtml(GAME_MODES[k].name)}</span>`).join('') +
    (online.length > 3 ? `<span>+${online.length - 3}</span>` : '');
  // One plain line instead of a crowd of faces: how many, and that it never
  // touches rank points (this used to be a footnote under the whole page).
  $('deck-crew').textContent = `Up to ${ROOM_MAX_PLAYERS} · unranked`;
}

const presenceStripEl = $('presence-strip');
const quickFallbackEl = $('quick-fallback');
const quickFallbackMsg = $('quick-fallback-msg');
const quickFallbackBtn = $<HTMLButtonElement>('quick-fallback-btn');
const lobbyVisibilityGroup = $('lobby-visibility-group');
const lobbyVisibilityField = $('lobby-visibility-field');
const roomCodeBtn = $('room-code-btn');
const lobbyHintEl = $('lobby-hint');
const lobbyCodeLabelEl = $('lobby-code-label');
const lobbyTitleEl = $('lobby-title');
const lobbyKickerEl = $('lobby-kicker');
const lobbyPlayersEl = $('lobby-players');
const lobbyColorPickerEl = $('lobby-color-picker');
const lobbyHostControls = $('lobby-host-controls');
const lobbyBoardSizeGroup = $('lobby-board-size-group');
const lobbyModeGroup = $('lobby-mode-group');
const lobbyModeBlurbEl = $('lobby-mode-blurb');
const lobbyStartBtn = $<HTMLButtonElement>('lobby-start-btn');
const lobbyInviteField = $('lobby-invite-field');
const lobbyInviteListEl = $('lobby-invite-list');
const inviteInboxEl = $('invite-inbox');
const lobbyWaitMsg = $('lobby-wait-msg');
const lobbyStartHint = $('lobby-start-hint');
const connStatusEl = $('conn-status');

// Before a game exists (menu swatches, lobby color picker) this is a plain index
// lookup. Once `engine` exists, it reflects that player's *actual* assigned
// color — which, in online play, may differ from their id if they picked one.
function colorOf(playerId: number) {
  const p = engine?.players.find((pl) => pl.id === playerId);
  if (p) {
    const match = PLAYER_THEMES.find((t) => t.base === p.color);
    if (match) return match;
  }
  return PLAYER_THEMES[playerId % PLAYER_THEMES.length];
}

/** The palette index each local seat plays in. A seat's own pick wins unless
 *  an earlier seat already holds that colour; anyone without a free pick
 *  takes the next colour nobody has. Team modes keep their two sides'
 *  colours so the teams stay readable. */
function localColorIndices(): number[] {
  const out: number[] = [];
  if (GAME_MODES[modeKey].teams) {
    for (let i = 0; i < numPlayers; i++) out.push(PLAYER_THEMES.indexOf(themeForSeat(i)));
    return out;
  }
  const used = new Set<number>();
  const n = PLAYER_THEMES.length;
  for (let i = 0; i < numPlayers; i++) {
    const want = localColors[i] ?? -1;
    let idx = want >= 0 && want < n && !used.has(want) ? want : -1;
    if (idx < 0) {
      for (let k = 0; k < n; k++) {
        const c = (i + k) % n;
        if (!used.has(c) && !localColors.slice(0, numPlayers).includes(c)) {
          idx = c;
          break;
        }
      }
    }
    if (idx < 0) for (let c = 0; c < n && idx < 0; c++) if (!used.has(c)) idx = c;
    used.add(idx);
    out.push(idx);
  }
  return out;
}

function localTheme(seat: number) {
  return PLAYER_THEMES[localColorIndices()[seat]] ?? themeForSeat(seat);
}

/** Gives a seat a colour. If another seat has it, the two swap. */
function pickSeatColor(seat: number, color: number) {
  const now = localColorIndices();
  const other = now.indexOf(color);
  const next = now.slice();
  if (other >= 0 && other !== seat) next[other] = now[seat];
  next[seat] = color;
  localColors = next;
  pickingSeat = -1;
  persistPrefs();
  renderRoster();
}

/** Which palette entry a given seat gets before a game exists. Team modes
 *  override the usual one-colour-per-seat mapping so sides stay readable. */
function themeForSeat(seat: number, mode = modeKey) {
  if (GAME_MODES[mode].teams) {
    const team = seat % 2;
    const slot = Math.floor(seat / 2) % TEAM_COLOR_INDICES[team].length;
    return PLAYER_THEMES[TEAM_COLOR_INDICES[team][slot]];
  }
  return PLAYER_THEMES[seat % PLAYER_THEMES.length];
}

/** How the last ranked match moved this device's rating, or null if the
 *  match was not ranked. Held until the next one starts rather than shown and
 *  forgotten — the result card is composed before the relay has finished
 *  talking to the ladder, so the number arrives after the card is already up. */
let lastRated: { rating: number; delta: number; place?: number; left?: boolean } | null = null;

/**
 * The ranked readout on the result card: the tier you are now, and what this
 * match did to get you there. A ladder that only ever shows a total is a
 * ladder nobody can feel themselves climbing.
 */
function renderWinRank() {
  if (!lastRated) {
    winRankEl.classList.add('hidden');
    winRankEl.innerHTML = '';
    return;
  }
  const rank = rankFor(lastRated.rating);
  const { delta } = lastRated;
  // Zero is a real outcome in a free-for-all, where only head-to-head results
  // move the ladder — saying "+0" would imply the match was rated and worth
  // nothing, which is the wrong story.
  const sign = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
  const label = delta === 0 ? 'no change' : `${delta > 0 ? '+' : ''}${delta}`;
  winRankEl.classList.remove('hidden');
  winRankEl.innerHTML =
    `<div class="win-rank-badge">${rankBadgeSvg(rank, 40)}</div>` +
    `<div class="win-rank-meta">` +
    `<span class="win-rank-name" style="color:${rank.css}">${rank.name}</span>` +
    `<span class="win-rank-rating">${lastRated.place ? `${ordinal(lastRated.place)}${lastRated.left ? ' (left)' : ''} · ` : ''}${lastRated.rating} pts</span>` +
    `</div>` +
    `<span class="win-rank-delta is-${sign}">${label}</span>`;
}

/** The seat whose results count towards this device's record. Online that's
 *  the socket's own player; in pass-and-play there is no "you", so the first
 *  seat stands in for the device owner. */
function localSeatId(): number {
  return onlineMode ? myPlayerId : 0;
}

// ---------- Menu setup ----------
/** What a seat is actually called. Survival's two seats are the player and
 *  the system and are not up for naming; everywhere else an unnamed seat is
 *  Player N. */
function seatName(seat: number): string {
  if (GAME_MODES[modeKey].solo) return seat === 0 ? 'You' : 'System';
  return localNames[seat]?.trim() || `Player ${seat + 1}`;
}

/** One row per seat: its emission, and the name it plays under. Naming the
 *  seats is what turns pass-and-play from "Player 1 wins" into something with
 *  the people in the room in it — the result card, the HUD pills and the
 *  standings all read from here. */
/** The Start key reads back what it will start: seats, mode, board. */
function renderSetupGo() {
  const el = document.getElementById('setup-go-sub');
  if (!el) return;
  const d = boardDims();
  el.textContent = `${numPlayers} players · ${GAME_MODES[modeKey].name} · ${d.rows}×${d.cols}`;
}

function renderRoster() {
  const mode = GAME_MODES[modeKey];
  renderSetupGo();
  playerRosterEl.innerHTML = '';

  const colors = localColorIndices();
  const canPick = !mode.teams;
  if (!canPick) pickingSeat = -1;
  for (let i = 0; i < numPlayers; i++) {
    const theme = PLAYER_THEMES[colors[i]] ?? themeForSeat(i);
    const row = document.createElement('div');
    row.className = 'roster-row' + (pickingSeat === i ? ' picking' : '');

    const dot = document.createElement(canPick ? 'button' : 'span');
    dot.className = 'roster-dot' + (canPick ? ' roster-dot-pick' : '');
    if (canPick) {
      (dot as HTMLButtonElement).type = 'button';
      dot.setAttribute('aria-label', `Orb colour for seat ${i + 1}: ${theme.name}`);
      dot.setAttribute('aria-expanded', String(pickingSeat === i));
    }
    dot.style.background = `radial-gradient(circle at 35% 30%, ${theme.css}, ${theme.css}cc)`;
    dot.style.boxShadow = `0 0 10px ${theme.css}66`;
    dot.title = mode.teams ? `${theme.name} — ${TEAM_NAMES[i % 2]}` : theme.name;
    row.appendChild(dot);

    const input = document.createElement('input');
    input.className = 'roster-name';
    input.type = 'text';
    input.maxLength = MAX_NAME_LENGTH;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('aria-label', `Name for seat ${i + 1}`);
    if (mode.solo) {
      // The roster still shows both seats, but neither is yours to rename.
      input.value = seatName(i);
      input.disabled = true;
    } else {
      // The stored name, not the fallback: the placeholder carries "Player N"
      // so an empty box reads as unnamed rather than as a name to delete.
      input.value = localNames[i] ?? '';
      input.placeholder = `Player ${i + 1}`;
      input.addEventListener('input', () => {
        localNames[i] = input.value;
        persistPrefs();
      });
    }
    if (canPick) {
      dot.addEventListener('click', () => {
        sfx.buttonTap();
        pickingSeat = pickingSeat === i ? -1 : i;
        renderRoster();
      });
    }
    row.appendChild(input);

    if (mode.teams) {
      const tag = document.createElement('span');
      tag.className = 'roster-team';
      tag.textContent = TEAM_NAMES[i % 2].slice(-1);
      row.appendChild(tag);
    }

    playerRosterEl.appendChild(row);

    if (pickingSeat === i) {
      // Every colour; one held by another seat shows whose it is, and picking
      // it swaps the two.
      const strip = document.createElement('div');
      strip.className = 'seat-colors';
      strip.setAttribute('role', 'group');
      strip.setAttribute('aria-label', `Orb colour for seat ${i + 1}`);
      PLAYER_THEMES.forEach((t, c) => {
        const holder = colors.indexOf(c);
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'seat-color' + (holder === i ? ' on' : holder >= 0 ? ' taken' : '');
        b.style.setProperty('--sc', t.css);
        b.title = holder >= 0 && holder !== i ? `${t.name} (${seatName(holder)}, swaps)` : t.name;
        b.setAttribute('aria-pressed', String(holder === i));
        b.innerHTML = holder >= 0 && holder !== i ? `<i>${holder + 1}</i>` : '';
        b.addEventListener('click', () => {
          sfx.buttonTap();
          if (holder === i) {
            pickingSeat = -1;
            renderRoster();
          } else pickSeatColor(i, c);
        });
        strip.appendChild(b);
      });
      playerRosterEl.appendChild(strip);
    }
  }
}

/** Moves a segmented control's highlight without going through its click
 *  handler — restoring a stored choice is not the player making one, and the
 *  handler would tap a sound and re-persist on every boot. */
/** Retitles a board-size control so the numbers match the orientation the
 *  board will actually be built at. Showing "11×6" next to a Wide selection
 *  would be a straightforward lie about what Start produces. */
function relabelSizes(group: HTMLElement, landscape: boolean) {
  group.querySelectorAll<HTMLElement>('.segment').forEach((seg) => {
    const key = seg.dataset.size as BoardSizeKey | undefined;
    if (!key || !BOARD_SIZES[key]) return;
    const dims = orient(BOARD_SIZES[key], landscape);
    seg.textContent = `${dims.rows}×${dims.cols}`;
  });
}

function markSegment(group: HTMLElement, key: string, value: string) {
  group.querySelectorAll<HTMLElement>('.segment').forEach((seg) => {
    seg.classList.toggle('active', seg.dataset[key] === value);
  });
}

/** The menu forgot every choice between visits, which is what made defaulting
 *  Play to "whatever you played last" impossible. Returns the stored mode so
 *  init can hand it straight to selectMode. */
function applyStoredPrefs() {
  const stored = prefs.get();
  numPlayers = stored.players;
  boardSizeKey = stored.boardSize;
  customBoard = stored.customBoard;
  customRows = stored.customRows;
  customCols = stored.customCols;
  customAuto = stored.customAuto;
  muted = stored.muted;
  motionPref = stored.motion;
  introPref = stored.intro;
  orientationPref = stored.orientation;
  localNames = stored.names;
  localColors = stored.colors;
  callsign = stored.callsign;
  if (!callsign) {
    // First launch: hand out a proper name straight away and keep it, so the
    // home screen, the ladder and every room agree on who this is.
    callsign = randomName();
    prefs.save({ ...stored, callsign });
  }
  // Set here rather than at module load: prefs are not read until this runs,
  // so anywhere earlier the stored callsign is still empty and the random
  // fallback wins every time.
  nameInput.value = callsign || randomName();
  sfx.muted = muted;
  sfx.volume = stored.volume;
  sfx.musicVolume = stored.music;
  haptics.enabled = stored.haptics;
  markSegment(boardSizeGroup, 'size', customBoard ? 'custom' : boardSizeKey);
  renderCustomBoard();
  // 'auto' resolves against this screen, so the control shows what will
  // actually happen rather than the word "auto".
  const landscape = useLandscape();
  markOrientation();
  relabelSizes(boardSizeGroup, landscape);
  markSegment(lobbyOrientationGroup, 'orient', landscape ? 'landscape' : 'portrait');
  renderSettings();
  applyMotionPref();
  sfx.startBed();
  return stored.mode;
}

function persistPrefs() {
  prefs.save({
    mode: modeKey,
    boardSize: boardSizeKey,
    customBoard,
    customRows,
    customCols,
    customAuto,
    players: numPlayers,
    orbStyle,
    muted,
    volume: sfx.volume,
    music: sfx.musicVolume,
    haptics: haptics.enabled,
    motion: motionPref,
    intro: introPref,
    orientation: orientationPref,
    names: localNames,
    colors: localColors,
    callsign,
  });
}

// ---------- Settings ----------
function renderSettings() {
  renderGraphicsSettings();
  markSegment(novaChatterGroup, 'chatter', nova.prefs.chatter);
  markSegment(novaVoiceGroup, 'novavoice', nova.prefs.voice ? '1' : '0');
  volumeRange.value = String(Math.round(sfx.volume * 100));
  volumeValueEl.textContent = `${Math.round(sfx.volume * 100)}%`;
  musicRange.value = String(Math.round(sfx.musicVolume * 100));
  musicValueEl.textContent = `${Math.round(sfx.musicVolume * 100)}%`;
  markSegment(hapticsGroup, 'haptics', haptics.enabled ? '1' : '0');
  markSegment(introGroup, 'intro', introPref ? '1' : '0');
  hapticsNoteEl.classList.toggle('hidden', haptics.available);
  markSegment(telemetryGroup, 'telemetry', telemetry.enabled ? '1' : '0');
  // Saying "on" over a build that collects nothing would be a lie the player
  // has no way to check.
  telemetryNoteEl.textContent = telemetry.configured
    ? 'Counts and timings only, never names or boards'
    : 'Nothing is sent: this build has no endpoint';
  syncRangeFill(volumeRange);
  syncRangeFill(musicRange);
}

/** The settings sliders paint their filled part from --fill (0 to 100%). */
function syncRangeFill(el: HTMLInputElement) {
  const min = Number(el.min) || 0;
  const max = Number(el.max) || 100;
  el.style.setProperty('--fill', `${((Number(el.value) - min) / (max - min)) * 100}%`);
}

/** Reduced motion is a class on the document rather than a bare media query,
 *  so the in-app setting and the system one drive exactly the same CSS. */
function applyMotionPref() {
  const reduced = reducedMotion();
  document.documentElement.classList.toggle('reduce-motion', reduced);
  // On auto, show which way the system resolved it rather than leaving both
  // segments dark and the player guessing.
  markSegment(motionGroup, 'motion', reduced ? 'reduced' : 'full');
  syncHomeFilm();
}

const novaChatterGroup = $('nova-chatter-group');
const novaVoiceGroup = $('nova-voice-group');
onSegmentPick(novaChatterGroup, (el) => {
  const chatter = el.dataset.chatter;
  if (chatter === 'lots' || chatter === 'some' || chatter === 'off') nova.setPrefs({ chatter });
});
onSegmentPick(novaVoiceGroup, (el) => {
  nova.setPrefs({ voice: el.dataset.novavoice === '1' });
});

volumeRange.addEventListener('input', () => {
  sfx.unlock();
  sfx.volume = Number(volumeRange.value) / 100;
  volumeValueEl.textContent = `${volumeRange.value}%`;
  syncRangeFill(volumeRange);
  persistPrefs();
});

// Not on 'input': a tap per slider step would machine-gun the effect.
volumeRange.addEventListener('change', () => sfx.buttonTap());

musicRange.addEventListener('input', () => {
  sfx.unlock();
  sfx.musicVolume = Number(musicRange.value) / 100;
  musicValueEl.textContent = `${musicRange.value}%`;
  syncRangeFill(musicRange);
  persistPrefs();
});

function renderProfileStrip() {
  renderHome();
}

/** The inside of a mode tile, the same on every page that picks a mode: the
 *  key art whole (never cropped) in a recessed well, any chip over its corner,
 *  then the name and note beside a selection dot. */
function modeTileHtml(key: GameModeKey, note: string, chip = ''): string {
  return (
    `<span class="cpu-mode-art">${modeArtSvg(key, 160, false)}${chip}</span>` +
    `<span class="cpu-mode-t"><span class="cpu-mode-tx"><b>${GAME_MODES[key].name}</b><small>${note}</small></span>` +
    '<span class="cpu-mode-tick" aria-hidden="true"></span></span>'
  );
}

/** The one-liner under each mode card. */
const MODE_NOTES: Record<GameModeKey, string> = {
  classic: 'Pure chains',
  blitz: '5 s a turn',
  chaos: 'Wild cells · powers',
  survival: 'You vs the system',
  team: '2 v 2',
  power: 'Engineered board',
  tournament: 'First to 3 wins',
};

/** Builds one of the two mode pickers. `onlineOnly` hides modes the relay
 *  can't referee rather than letting the host pick something that will be
 *  rejected. */
function renderModeGrid(host: HTMLElement, selected: GameModeKey, onlineOnly: boolean, pick: (m: GameModeKey) => void, freeForAllOnly = false) {
  // Cards with key art, in a row that scrolls sideways and snaps — seven
  // modes are too many to read as a grid of words on a phone.
  const keepScroll = host.scrollLeft;
  host.innerHTML = '';
  // Pass & play and the room page use the Vs computer cards: art, name and a
  // one-line note, two to a row.
  const tiles = host.classList.contains('cpu-modes');
  if (!tiles) host.classList.add('mode-cards');
  let active: HTMLElement | null = null;
  for (const key of MODE_ORDER) {
    const mode = GAME_MODES[key];
    if (onlineOnly && !mode.online) continue;
    // Ranked is a single free-for-all game.
    if (freeForAllOnly && (mode.teams || mode.seriesLength > 1)) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = (tiles ? 'cpu-mode' : 'mode-card') + (key === selected ? ' active' : '');
    btn.dataset.mode = key;
    btn.setAttribute('aria-pressed', String(key === selected));
    const tag = onlineOnly && mode.fun ? 'Fun' : '';
    btn.innerHTML = tiles
      ? modeTileHtml(key, MODE_NOTES[key], tag ? `<span class="cpu-mode-tag">${tag}</span>` : '')
      : `<span class="mc-art">${modeArtSvg(key, 160)}</span>` +
      `<span class="mc-name">${mode.name}${!onlineOnly && !mode.online ? '<span class="local-tag">local</span>' : ''}${onlineOnly && mode.fun ? '<span class="fun-tag">fun</span>' : ''}</span>`;
    btn.addEventListener('click', () => {
      sfx.unlock();
      sfx.buttonTap();
      pick(key);
    });
    if (key === selected) active = btn;
    host.appendChild(btn);
  }
  host.scrollLeft = keepScroll;
  // Bring the picked card fully into view without yanking the page.
  if (active) {
    const card = active;
    requestAnimationFrame(() => {
      const left = card.offsetLeft - host.offsetLeft;
      const right = left + card.offsetWidth;
      if (left < host.scrollLeft || right > host.scrollLeft + host.clientWidth) {
        host.scrollTo({ left: Math.max(0, left - 12), behavior: reducedMotion() ? 'auto' : 'smooth' });
      }
    });
  }
}

function selectMode(key: GameModeKey) {
  modeKey = key;
  const mode = GAME_MODES[key];
  // Modes with a fixed roster (2v2, one-v-system) own the player count.
  if (mode.fixedPlayers !== null) numPlayers = mode.fixedPlayers;
  else numPlayers = Math.min(MAX_SEATS, Math.max(2, numPlayers));
  playersCountEl.textContent = String(numPlayers);
  renderCustomBoard();
  playersFieldEl.classList.toggle('dimmed', mode.fixedPlayers !== null);
  playersNoteEl.classList.toggle('hidden', mode.fixedPlayers === null);
  if (mode.fixedPlayers !== null) {
    playersNoteEl.textContent = mode.solo
      ? 'Survival is you against the system — one seat each.'
      : 'Team Battle is fixed at two against two.';
  }
  modeBlurbEl.textContent = mode.blurb;
  renderModeGrid(modeGroup, modeKey, false, selectMode);
  renderRoster();
  renderModePreview();
  persistPrefs();
}

/** Draws the lattice the current mode and board size would actually produce. */
function renderModePreview() {
  const size = boardDims();
  const { svg, caption, hasSpecials } = modePreview(modeKey, size.rows, size.cols, survivalRound);
  modePreviewEl.innerHTML = svg;
  modeCaptionEl.textContent = caption;
  renderSetupGo();
  modeLegendEl.classList.toggle('hidden', !hasSpecials);
}

function selectLobbyMode(key: GameModeKey) {
  lobbyMode = key;
  lobbyModeBlurbEl.textContent = GAME_MODES[key].blurb;
  renderModeGrid(lobbyModeGroup, lobbyMode, true, selectLobbyMode);
  // Tell the relay too, so a public listing advertises the mode people will
  // actually be playing rather than the room's default.
  net?.setLobby({ mode: key });
}

/** Quick match only offers modes the relay can referee — queueing for one it
 *  would reject is a guaranteed dead end. */
function selectQuickMode(key: GameModeKey) {
  quickMode = isRankedMode(key) ? key : 'classic';
  saveRankedPrefs();
  renderRankedPage();
}

/**
 * The board a ranked queue would actually produce.
 *
 * Drawn by the same generator the local setup uses, from the same mode table,
 * so the two previews cannot drift into showing different things for the same
 * mode. It matters more here than in local setup: a ranked match starts the
 * moment an opponent is found, so this is the last point at which the choice
 * can still be changed.
 */
/** A mode's description as it plays online, where every turn is on a clock:
 *  20 seconds unless the mode sets its own. */
function onlineBlurb(key: GameModeKey): string {
  const spec = GAME_MODES[key];
  if (spec.fun) return `Fun mode: ${spec.blurb.replace(/^The classic board/, 'the classic board')} Matched like ranked, but your rank never moves.`;
  if (spec.turnSeconds) return spec.blurb;
  if (spec.seriesLength > 1) return 'A series of games, with the score kept between them. 20 seconds per turn unless the host changes it.';
  return `${spec.blurb.replace(/^Untimed\.\s*/, '')} Online: 20 seconds per turn; miss three and you're out.`;
}

function renderQuickPreview() {
  const shown = rankedBoardFor(quickPlayers, quickBoardSize);
  const size = boardDims(shown === 'auto' ? 'medium' : shown);
  const { svg, caption, hasSpecials } = modePreview(quickMode, size.rows, size.cols);
  quickPreviewEl.innerHTML = svg;
  quickCaptionEl.textContent =
    quickPlayers >= 7
      ? `${quickPlayers} players always play the big board. ${caption.charAt(0).toUpperCase()}${caption.slice(1)}`
      : shown === 'auto'
        ? `Auto: any board size${quickPlayers >= 5 ? ' but 9×5' : ''}. Shown at 11×6.`
        : caption;
  quickLegendEl.classList.toggle('hidden', !hasSpecials);
  quickModeBlurbEl.textContent = onlineBlurb(quickMode);
}

function stepPlayers(delta: number) {
  if (GAME_MODES[modeKey].fixedPlayers !== null) return;
  sfx.unlock();
  sfx.buttonTap();
  numPlayers = Math.min(MAX_SEATS, Math.max(2, numPlayers + delta));
  playersCountEl.textContent = String(numPlayers);
  renderRoster();
  renderCustomBoard();
  if (customBoard) renderModePreview();
  persistPrefs();
}

const customBoardEl = $('custom-board');
const customRowsEl = $('custom-rows');
const customColsEl = $('custom-cols');
const customNoteEl = $('custom-note');
const customFitEl = $('custom-fit');

/** Shows the custom steppers and explains the limits this screen puts on the size. */
function renderCustomBoard() {
  customBoardEl.classList.toggle('hidden', !customBoard);
  if (!customBoard) return;
  const fitted = customAuto ? suggestCustom(numPlayers) : fitCustom(customRows, customCols);
  customRows = fitted.rows;
  customCols = fitted.cols;
  customRowsEl.textContent = String(customRows);
  customColsEl.textContent = String(customCols);
  customFitEl.classList.toggle('on', customAuto);
  customFitEl.textContent = customAuto ? 'Fitted to screen' : 'Fit to screen';
  const lim = customLimits();
  const need = minCellsFor(numPlayers);
  const cells = customRows * customCols;
  customBoardEl.querySelectorAll<HTMLButtonElement>('.stepper-btn').forEach((btn) => {
    const isRows = btn.dataset.dim === 'rows';
    const value = isRows ? customRows : customCols;
    const max = isRows ? lim.rows : lim.cols;
    btn.disabled = Number(btn.dataset.step) > 0 ? value >= max : value <= CUSTOM_MIN;
  });
  customNoteEl.classList.toggle('warn', cells < need);
  customNoteEl.textContent =
    cells < need
      ? `${cells} cells is tight for ${numPlayers} players. ${need}+ is recommended; tap Fit to screen.`
      : `Up to ${lim.rows}×${lim.cols} fits this screen with cells big enough to tap.`;
}

customBoardEl.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.stepper-btn');
  if (!btn || btn.disabled) return;
  sfx.unlock();
  sfx.buttonTap();
  const step = Number(btn.dataset.step);
  customAuto = false;
  if (btn.dataset.dim === 'rows') customRows += step;
  else customCols += step;
  // Sized past the chosen direction by hand: the size is the newer choice.
  if (
    (orientationPref === 'portrait' && customCols > customRows) ||
    (orientationPref === 'landscape' && customRows > customCols)
  ) {
    orientationPref = 'auto';
    markOrientation();
  }
  renderCustomBoard();
  renderModePreview();
  persistPrefs();
});

customFitEl.addEventListener('click', () => {
  sfx.unlock();
  sfx.buttonTap();
  customAuto = true;
  renderCustomBoard();
  renderModePreview();
  persistPrefs();
});

window.addEventListener('resize', () => {
  if (customBoard && !screenSetup.classList.contains('hidden')) {
    renderCustomBoard();
    renderModePreview();
  }
});

$('players-minus').addEventListener('click', () => stepPlayers(-1));
$('players-plus').addEventListener('click', () => stepPlayers(1));

/** Shared behaviour for every segmented control: highlight the tapped segment
 *  and hand its dataset back to the caller. */
function onSegmentPick(group: HTMLElement, apply: (el: HTMLElement) => void) {
  group.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement).closest<HTMLElement>('.segment');
    if (!target || !group.contains(target)) return;
    sfx.unlock();
    sfx.buttonTap();
    group.querySelectorAll('.segment').forEach((s) => s.classList.remove('active'));
    target.classList.add('active');
    apply(target);
  });
}

onSegmentPick(boardSizeGroup, (el) => {
  customBoard = el.dataset.size === 'custom';
  if (!customBoard) boardSizeKey = el.dataset.size as BoardSizeKey;
  renderCustomBoard();
  // The preview is the real lattice, so it has to follow the board size too.
  renderModePreview();
  persistPrefs();
});

const boardDirGroup = $('board-dir-group');

function markOrientation() {
  markSegment(orientationGroup, 'orient', orientationPref);
  markSegment(boardDirGroup, 'orient', orientationPref);
  markSegment(lobbyOrientationGroup, 'orient', orientationPref);
}

/** One choice, offered in the match setup and in Settings. Turns the board on
 *  screen at once if a match is being played. */
function setOrientation(value: string | undefined) {
  orientationPref = value === 'landscape' || value === 'portrait' ? value : 'auto';
  markOrientation();
  relabelSizes(boardSizeGroup, useLandscape());
  if (
    !customAuto &&
    ((orientationPref === 'portrait' && customCols > customRows) ||
      (orientationPref === 'landscape' && customRows > customCols))
  ) {
    [customRows, customCols] = [customCols, customRows];
  }
  renderCustomBoard();
  renderModePreview();
  if (engine) layoutMatch();
  persistPrefs();
}

onSegmentPick(orientationGroup, (el) => setOrientation(el.dataset.orient));
onSegmentPick(boardDirGroup, (el) => setOrientation(el.dataset.orient));

// How the board faces is each player's own choice, so the room itself always
// plays the upright board and every screen turns it to suit.
onSegmentPick(lobbyOrientationGroup, (el) => setOrientation(el.dataset.orient));

const lobbyCustomEl = $('lobby-custom');
const lobbyTurnGroup = $('lobby-turn-group');

onSegmentPick(lobbyBoardSizeGroup, (el) => {
  if (el.dataset.size === 'custom') {
    net?.setLobby({ custom: suggestRoomBoard(net.settings?.maxPlayers ?? 2) });
    return;
  }
  lobbyBoardSize = el.dataset.size as BoardSizeKey;
  net?.setLobby({ boardSize: lobbyBoardSize, landscape: false, custom: null });
});

lobbyCustomEl.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.stepper-btn');
  const now = net?.settings?.custom;
  if (!btn || btn.disabled || !now) return;
  sfx.buttonTap();
  const step = Number(btn.dataset.step);
  const next = btn.dataset.dim === 'rows' ? { rows: now.rows + step, cols: now.cols } : { rows: now.rows, cols: now.cols + step };
  applyLobby({ custom: next });
});

$('lobby-fit').addEventListener('click', () => {
  sfx.buttonTap();
  applyLobby({ custom: suggestRoomBoard(net?.settings?.maxPlayers ?? 2) });
});

for (const [id, step] of [['lobby-max-minus', -1], ['lobby-max-plus', 1]] as const) {
  $(id).addEventListener('click', () => {
    if (!net?.settings) return;
    sfx.buttonTap();
    applyLobby({ maxPlayers: net.settings.maxPlayers + step });
  });
}

onSegmentPick($('lobby-wins-group'), (el) => applyLobby({ winsNeeded: Number(el.dataset.wins) }));
onSegmentPick(lobbyTurnGroup, (el) => applyLobby({ turnSeconds: Number(el.dataset.turn) }));

/** Shows a change at once and sends it. The relay's answer replaces this, so
 *  quick taps on a stepper count properly without waiting on the network. */
function applyLobby(change: { custom?: { rows: number; cols: number }; maxPlayers?: number; turnSeconds?: number; winsNeeded?: number }) {
  if (!net?.settings) return;
  net.settings = { ...net.settings, ...change };
  net.setLobby(change);
  renderLobbySettings();
}

/** The room's settings as the relay last described them: the controls for the
 *  host, and a picture and summary of the match for everyone. */
function renderLobbySettings() {
  const s = net?.settings ?? null;
  // An older relay has none of these, and a control that does nothing is worse
  // than no control.
  screenLobby.querySelectorAll<HTMLElement>('[data-room-option]').forEach((el) => el.classList.toggle('hidden', !s));
  $('lobby-summary-field').classList.toggle('hidden', !s);
  lobbyCustomEl.classList.toggle('hidden', !s?.custom);
  if (!net || !s) {
    $('lobby-count').textContent = '';
    return;
  }
  const here = net.players.filter((p) => p.connected).length;
  $('lobby-count').textContent = `${here} of ${s.maxPlayers}`;
  $('lobby-max').textContent = String(s.maxPlayers);
  $<HTMLButtonElement>('lobby-max-minus').disabled = s.maxPlayers <= Math.max(2, here);
  $<HTMLButtonElement>('lobby-max-plus').disabled = s.maxPlayers >= ROOM_MAX_PLAYERS;

  if (s.mode !== lobbyMode) {
    lobbyMode = s.mode;
    renderModeGrid(lobbyModeGroup, lobbyMode, true, selectLobbyMode);
  }
  lobbyBoardSize = s.boardSize;
  markSegment(lobbyBoardSizeGroup, 'size', s.custom ? 'custom' : s.boardSize);
  if (s.custom) {
    $('lobby-rows').textContent = String(s.custom.rows);
    $('lobby-cols').textContent = String(s.custom.cols);
    const { rows, cols } = s.custom;
    lobbyCustomEl.querySelectorAll<HTMLButtonElement>('.stepper-btn').forEach((btn) => {
      const step = Number(btn.dataset.step);
      btn.disabled = !roomBoardOk(btn.dataset.dim === 'rows' ? { rows: rows + step, cols } : { rows, cols: cols + step });
    });
  }
  const series = GAME_MODES[s.mode].seriesLength > 1;
  $('lobby-wins-field').classList.toggle('hidden', !series);
  markSegment($('lobby-wins-group'), 'wins', String(s.winsNeeded));
  const own = GAME_MODES[s.mode].turnSeconds;
  markSegment(lobbyTurnGroup, 'turn', String(s.turnSeconds));
  lobbyTurnGroup.classList.toggle('dimmed', !!own);
  $('lobby-turn-unit').textContent = own ? `${GAME_MODES[s.mode].name} is always ${own}` : 'seconds';

  const dims = s.custom ?? BOARD_SIZES[s.boardSize];
  $('lobby-preview').innerHTML = modePreview(s.mode, dims.rows, dims.cols).svg;
  $('lobby-summary').textContent = `${GAME_MODES[s.mode].name}${series ? ` (first to ${s.winsNeeded})` : ''} · ${dims.rows}×${dims.cols} board · up to ${s.maxPlayers} players · ${s.turnSeconds}s turns`;
}

onSegmentPick(lobbyVisibilityGroup, (el) => {
  net?.setLobby({ isPublic: el.dataset.public === '1' });
});

onSegmentPick(hapticsGroup, (el) => {
  haptics.enabled = el.dataset.haptics === '1';
  if (haptics.enabled) haptics.place();
  persistPrefs();
});

onSegmentPick(telemetryGroup, (el) => {
  // Kept outside prefs on purpose: a consent choice should not be reset by
  // anything that resets game settings.
  telemetry.enabled = el.dataset.telemetry === '1';
});

onSegmentPick(introGroup, (el) => {
  introPref = el.dataset.intro !== '0';
  persistPrefs();
});

onSegmentPick(motionGroup, (el) => {
  motionPref = el.dataset.motion === 'reduced' ? 'reduced' : 'full';
  applyMotionPref();
  persistPrefs();
});

// ---------- How to play ----------
/* One idea per page rather than four rules in a list. The last page starts a
 * game rather than returning to the title screen: someone who has just read
 * how to play wants to play, and making them find Play again is a step that
 * exists only because the overlay was built as a document. */
const howtoPages = Array.from(document.querySelectorAll<HTMLElement>('.howto-page'));
const howtoStepEl = $('howto-step');
const howtoDotsEl = $('howto-dots');
const howtoPrevBtn = $<HTMLButtonElement>('howto-prev');
const howtoNextBtn = $<HTMLButtonElement>('howto-next');
let howtoPage = 0;

for (let i = 0; i < howtoPages.length; i++) {
  const dot = document.createElement('button');
  dot.className = 'howto-dot';
  dot.setAttribute('aria-label', `Page ${i + 1}`);
  dot.addEventListener('click', () => {
    sfx.buttonTap();
    showHowtoPage(i);
  });
  howtoDotsEl.appendChild(dot);
}

function showHowtoPage(index: number) {
  howtoPage = Math.min(howtoPages.length - 1, Math.max(0, index));
  howtoPages.forEach((page, i) => page.classList.toggle('on', i === howtoPage));
  howtoDotsEl.querySelectorAll('.howto-dot').forEach((dot, i) => {
    dot.classList.toggle('on', i === howtoPage);
  });
  howtoStepEl.textContent = `${howtoPage + 1} / ${howtoPages.length}`;
  howtoPrevBtn.toggleAttribute('disabled', howtoPage === 0);
  howtoNextBtn.textContent = howtoPage === howtoPages.length - 1 ? 'Start playing' : 'Next';
}

$('howto-btn').addEventListener('click', () => {
  sfx.unlock();
  sfx.buttonTap();
  showHowtoPage(0);
  showOverlay(screenHowto);
});

howtoPrevBtn.addEventListener('click', () => {
  sfx.buttonTap();
  showHowtoPage(howtoPage - 1);
});

howtoNextBtn.addEventListener('click', () => {
  sfx.buttonTap();
  if (howtoPage < howtoPages.length - 1) {
    showHowtoPage(howtoPage + 1);
    return;
  }
  hideOverlay(screenHowto);
  startLocalRun();
});

$('howto-close-btn').addEventListener('click', () => {
  sfx.buttonTap();
  hideOverlay(screenHowto);
});

// Arrow keys page it, for anyone reading this on a keyboard.
window.addEventListener('keydown', (e) => {
  if (screenHowto.classList.contains('hidden')) return;
  if (e.key === 'ArrowRight') showHowtoPage(howtoPage + 1);
  else if (e.key === 'ArrowLeft') showHowtoPage(howtoPage - 1);
  else if (e.key === 'Escape') hideOverlay(screenHowto);
});

function updateMuteIcon() {
  const icon = muted ? ICON_SOUND_OFF : ICON_SOUND_ON;
  for (const id of ['mute-btn-menu', 'mute-btn-game']) {
    const btn = $(id);
    btn.innerHTML = icon;
    btn.setAttribute('aria-pressed', String(muted));
    btn.setAttribute('aria-label', muted ? 'Sound off — tap to turn on' : 'Sound on — tap to mute');
  }
}
function toggleMute() {
  muted = !muted;
  sfx.muted = muted;
  updateMuteIcon();
  persistPrefs();
}

// ---------- Sound menu ----------
/**
 * The speaker button opens a small menu instead of muting everything at once:
 * game sounds, music and Nova's voice each switch on their own, plus a mute
 * for all of it. Game-sound and music switches are kept on this device.
 */
const SOUND_KEY = 'fissile.sound.v1';
const soundMenuEl = $('sound-menu');
try {
  const saved = JSON.parse(localStorage.getItem(SOUND_KEY) ?? '{}');
  sfx.fxMuted = saved.fx === false;
  sfx.musicMuted = saved.music === false;
} catch {
  // Unreadable storage: everything stays on.
}
function saveSoundPrefs() {
  try {
    localStorage.setItem(SOUND_KEY, JSON.stringify({ fx: !sfx.fxMuted, music: !sfx.musicMuted }));
  } catch {
    // Private mode: lasts for this session.
  }
}

function renderSoundMenu() {
  const state: Record<string, boolean> = { fx: !sfx.fxMuted, music: !sfx.musicMuted, nova: nova.prefs.voice };
  soundMenuEl.querySelectorAll<HTMLInputElement>('input[data-sound]').forEach((el) => {
    el.checked = state[el.dataset.sound ?? ''] ?? true;
    el.disabled = muted;
  });
  soundMenuEl.classList.toggle('all-muted', muted);
  soundMenuEl.querySelector('.sound-all')!.textContent = muted ? 'Turn sound back on' : 'Mute everything';
}

function openSoundMenu(anchor: HTMLElement) {
  sfx.unlock();
  renderSoundMenu();
  soundMenuEl.classList.remove('hidden');
  const r = anchor.getBoundingClientRect();
  const w = soundMenuEl.offsetWidth;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w));
  soundMenuEl.style.left = `${left}px`;
  soundMenuEl.style.top = `${r.bottom + 8}px`;
}

function closeSoundMenu() {
  soundMenuEl.classList.add('hidden');
}

soundMenuEl.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement;
  const which = el.dataset.sound;
  if (which === 'fx') sfx.fxMuted = !el.checked;
  else if (which === 'music') sfx.musicMuted = !el.checked;
  else if (which === 'nova') {
    nova.setPrefs({ voice: el.checked });
    markSegment(novaVoiceGroup, 'novavoice', el.checked ? '1' : '0');
  }
  saveSoundPrefs();
  if (!sfx.fxMuted) sfx.buttonTap();
});
soundMenuEl.querySelector('.sound-all')!.addEventListener('click', () => {
  toggleMute();
  renderSoundMenu();
  if (!muted) sfx.buttonTap();
});
document.addEventListener('pointerdown', (e) => {
  if (soundMenuEl.classList.contains('hidden')) return;
  const t = e.target as HTMLElement;
  if (soundMenuEl.contains(t) || t.closest('#mute-btn-menu, #mute-btn-game')) return;
  closeSoundMenu();
});

// A system-level motion change while the game is open should still be picked
// up — but only while the player is on auto, or their own choice is not a
// choice at all.
if (typeof matchMedia === 'function') {
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => {
    if (motionPref === 'auto') applyMotionPref();
  });
}
for (const id of ['mute-btn-menu', 'mute-btn-game']) {
  const btn = $(id);
  btn.addEventListener('click', () => {
    if (soundMenuEl.classList.contains('hidden')) openSoundMenu(btn);
    else closeSoundMenu();
  });
}

$('back-btn').addEventListener('click', () => {
  sfx.buttonTap();
  void confirmLeaveMatch().then((ok) => {
    if (ok) leaveMatchNow();
  });
});

/** Leaves the board for the menu. In a live online match the relay is told
 *  first, so the seat comes out of the game straight away rather than the
 *  others waiting out three turn clocks on someone who has gone. */
function leaveMatchNow() {
  if (onlineMode) {
    if (engine && !engine.gameOver) net?.sendLeave();
    leaveOnlineGame();
  }
  leaveGameScreen();
  showScreen(screenMenu);
}

/** Whether leaving now would abandon a match that is still being played. */
function matchIsLive(): boolean {
  return !!engine && !engine.gameOver && !lessonMode && screenWin.classList.contains('hidden');
}

function confirmLeaveMatch(): Promise<boolean> {
  if (!matchIsLive()) return Promise.resolve(true);
  const ranked = onlineMode && rankedMatch && !GAME_MODES[modeKey].fun;
  return confirmDialog({
    title: 'Leave this match?',
    body: ranked
      ? `This is a ranked match. Leaving counts as a loss and costs you ${-leavePenalty(engine?.players.length ?? 2)} points.`
      : onlineMode
        ? "You'll be taken out of the match and the others will carry on without you."
        : 'This game will end and its progress will be lost.',
    ok: 'Leave',
    cancel: 'Keep playing',
    danger: true,
  });
}

// ---------- Confirm dialog ----------
const screenConfirm = $('screen-confirm');
let confirmResolve: ((ok: boolean) => void) | null = null;

/** A small yes/no sheet. Resolves false when dismissed any other way (Back,
 *  tapping outside), so a stray tap never confirms anything. */
function confirmDialog(opts: { title: string; body: string; ok: string; cancel: string; danger?: boolean }): Promise<boolean> {
  confirmResolve?.(false);
  $('confirm-title').textContent = opts.title;
  $('confirm-body').textContent = opts.body;
  const okBtn = $('confirm-ok-btn');
  okBtn.textContent = opts.ok;
  okBtn.classList.toggle('danger-btn', opts.danger === true);
  $('confirm-cancel-btn').textContent = opts.cancel;
  showOverlay(screenConfirm);
  okBtn.focus();
  return new Promise((resolve) => {
    confirmResolve = resolve;
  });
}

function closeConfirm(ok: boolean) {
  hideOverlay(screenConfirm);
  const r = confirmResolve;
  confirmResolve = null;
  r?.(ok);
}

$('confirm-ok-btn').addEventListener('click', () => {
  sfx.buttonTap();
  closeConfirm(true);
});
$('confirm-cancel-btn').addEventListener('click', () => {
  sfx.buttonTap();
  closeConfirm(false);
});
screenConfirm.addEventListener('click', (e) => {
  if (e.target === screenConfirm) closeConfirm(false);
});

playAgainBtn.addEventListener('click', () => {
  sfx.buttonTap();
  if (onlineMode) {
    // A vote, not a command. The card stays up showing who else has agreed,
    // and the relay starts the next game once everyone has — going back to the
    // lobby in between is what made a rematch feel like starting over.
    net?.rematch();
    playAgainBtn.textContent = 'Waiting…';
    playAgainBtn.toggleAttribute('disabled', true);
    return;
  }
  hideOverlay(screenWin);
  // A rematch against a bot is another game against *that* bot — falling
  // through to startLocalGame would silently turn it into pass-and-play.
  if (activeBot) {
    // The vs-computer sheet's own size and mode, not quick match's.
    const cpu = activeBot.id.startsWith('cpu-');
    void startBotMatch(activeBot, cpu ? { size: cpuSize, mode: cpuMode } : {});
    return;
  }
  const mode = GAME_MODES[modeKey];
  if (mode.seriesLength > 1 && !seriesDecided()) seriesGame++;
  else if (mode.seriesLength > 1) resetSeries();
  void startLocalGame();
});

$('win-menu-btn').addEventListener('click', () => {
  sfx.buttonTap();
  hideOverlay(screenWin);
  if (onlineMode) leaveOnlineGame();
  leaveGameScreen();
  resetSeries();
  showScreen(screenMenu);
});

/** Play, from the title screen or from the bottom of the setup sheet. */
function startLocalRun() {
  sfx.unlock();
  sfx.buttonTap();
  if (net) disconnectNet();
  onlineMode = false;
  resetSeries();
  const players = buildLocalPlayers();
  void diveInto(
    { colors: players.map((p) => p.color), title: GAME_MODES[modeKey].name, sub: versusLine(players.map((p) => p.name)) },
    async () => {
      showScreen(screenGame);
      await startLocalGame();
      return engine !== null && renderer !== null;
    }
  );
}

/** Play local opens the setup rather than starting straight away. Choosing to
 *  play locally is exactly the moment you want to say who is playing and on
 *  what — asking beforehand, on the title screen, is asking too early. */
$('play-btn').addEventListener('click', () => {
  sfx.unlock();
  sfx.buttonTap();
  openLocalPage();
});

// ---------- Local play ----------
/** Everything that works with no internet. One phone passed round, or several
 *  linked over Wi-Fi or a hotspot: one phone hosts (the relay's own room code
 *  runs on it, see src/lan/hostRoom.ts) and the rest find it and join. From
 *  the lobby on, it is the online game unchanged. */
const localFoundEl = $('local-found');
const localErrorEl = $('local-error');
const localHostBtn = $('local-host-btn');
const localAddrInput = $<HTMLInputElement>('local-addr');
let lanFinder: LanFinder | null = null;
let localBusy = false;

function openLocalPage() {
  clearLocalError();
  const canLink = lanTransport().kind !== 'none';
  $('local-nearby').classList.toggle('hidden', !canLink);
  $('local-unavail').classList.toggle('hidden', canLink);
  showScreen(screenLocal);
  if (canLink) startLanFinder();
}

function startLanFinder() {
  if (lanFinder) return;
  renderLocalFound([]);
  const finder = new LanFinder(renderLocalFound);
  lanFinder = finder;
  finder.start().catch((err) => {
    if (lanFinder !== finder) return;
    lanFinder = null;
    showLocalError(err instanceof Error ? err.message : 'Could not look for games nearby.');
  });
}

function stopLanFinder() {
  const finder = lanFinder;
  lanFinder = null;
  if (finder) void finder.stop();
}

function renderLocalFound(hosts: FoundHost[]) {
  if (!hosts.length) {
    localFoundEl.innerHTML =
      '<div class="local-empty"><span class="local-radar" aria-hidden="true"><i></i></span>' +
      '<span><b>Looking for games…</b><small>Ask a friend on this network to tap Host a game.</small></span></div>';
    return;
  }
  localFoundEl.innerHTML = hosts
    .map((h) => {
      const full = h.max > 0 && h.players >= h.max;
      const closed = h.started || full;
      const mode = (GAME_MODES as Record<string, { name: string } | undefined>)[h.mode]?.name ?? 'Classic';
      const status = h.started ? 'Match in progress' : full ? 'Full' : `${h.players} of ${h.max} players`;
      return (
        `<button class="local-game" data-addr="${escapeHtml(h.address)}" data-port="${h.port}" data-name="${escapeHtml(h.name)}"${closed ? ' disabled' : ''}>` +
        `<span class="local-game-dot" aria-hidden="true"></span>` +
        `<span class="local-game-t"><b>${escapeHtml(h.name)}'s game</b><small>${escapeHtml(mode)} · ${status}</small></span>` +
        `<span class="local-game-go">${closed ? (h.started ? 'Playing' : 'Full') : 'Join'}</span></button>`
      );
    })
    .join('');
}

function showLocalError(message: string) {
  localErrorEl.textContent = message;
  localErrorEl.classList.remove('hidden');
}
function clearLocalError() {
  localErrorEl.classList.add('hidden');
}

function setLocalBusy(busy: boolean) {
  localBusy = busy;
  screenLocal.classList.toggle('is-busy', busy);
  localHostBtn.toggleAttribute('disabled', busy);
  $('local-addr-btn').toggleAttribute('disabled', busy);
}

/** NetClient words its failures for the relay; a local game needs its own. */
function localFailure(err: unknown, fallback: string): string {
  const msg = err instanceof Error ? err.message : '';
  if (!msg || /game server|online play/i.test(msg)) return fallback;
  return msg;
}

async function hostLocalGame() {
  if (localBusy) return;
  sfx.unlock();
  sfx.buttonTap();
  clearLocalError();
  if (net) disconnectNet();
  setLocalBusy(true);
  const name = nameInput.value.trim() || randomName();
  try {
    const host = await LanHost.start({ name, players: 0, max: ROOM_MAX_PLAYERS, mode: lobbyMode, started: false });
    lanHost = host;
    lanMode = true;
    lanAddress = host.address;
    const client = new NetClient();
    client.local = host.local;
    wireNetHandlers(client);
    net = client;
    rankedMatch = false;
    await client.connect(LOCAL_ROOM_CODE, name);
    stopLanFinder();
    enterLobby();
  } catch (err) {
    net = null;
    stopLanHost();
    lanMode = false;
    showLocalError(localFailure(err, 'Could not start hosting. Check Wi-Fi or your hotspot is on.'));
  } finally {
    setLocalBusy(false);
  }
}

async function joinLocalGame(address: string, port?: number) {
  if (localBusy) return;
  sfx.unlock();
  sfx.buttonTap();
  clearLocalError();
  if (net) disconnectNet();
  setLocalBusy(true);
  const client = new NetClient();
  client.local = joinLocal(address, port);
  wireNetHandlers(client);
  net = client;
  lanMode = true;
  lanAddress = address;
  try {
    rankedMatch = false;
    await client.connect(LOCAL_ROOM_CODE, nameInput.value.trim() || randomName());
    stopLanFinder();
    if (!onlineMode) enterLobby();
  } catch (err) {
    net = null;
    lanMode = false;
    showLocalError(localFailure(err, "Could not reach that game. Check you're on the same Wi-Fi or hotspot as the host."));
  } finally {
    setLocalBusy(false);
  }
}

$('local-pass-btn').addEventListener('click', () => {
  sfx.buttonTap();
  stopLanFinder();
  renderRoster();
  renderModeGrid(modeGroup, modeKey, false, selectMode);
  showScreen(screenSetup);
});
localHostBtn.addEventListener('click', () => void hostLocalGame());
localFoundEl.addEventListener('click', (e) => {
  const row = (e.target as HTMLElement).closest<HTMLButtonElement>('.local-game');
  if (!row || row.disabled || !row.dataset.addr) return;
  void joinLocalGame(row.dataset.addr, Number(row.dataset.port) || undefined);
});
$('local-addr-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const raw = localAddrInput.value.trim();
  const m = /^([0-9.]{7,15}|[a-z0-9-]+)(?::(\d{2,5}))?$/i.exec(raw);
  if (!m) {
    showLocalError(raw ? 'That does not look like an address. It reads like 192.168.43.1.' : 'Type the address shown in the host\'s lobby.');
    return;
  }
  void joinLocalGame(m[1], m[2] ? Number(m[2]) : undefined);
});
$('local-close-btn').addEventListener('click', () => {
  sfx.buttonTap();
  stopLanFinder();
  showScreen(screenMenu);
});

/** Where leaving a room goes: the page it was found on. */
function netHome(): HTMLElement {
  return lanMode ? screenLocal : screenOnline;
}

$('setup-start-btn').addEventListener('click', startLocalRun);

$('setup-close-btn').addEventListener('click', () => {
  sfx.buttonTap();
  openLocalPage();
});

// Two entry points, one overlay: the title screen and the online screen. Both
// are places a player asks "how am I doing", and an overlay returns them to
// whichever one they came from rather than replacing it.
$('profile-btn').addEventListener('click', () => {
  sfx.buttonTap();
  goTab('profile');
});

$('settings-btn').addEventListener('click', () => openSettings());

$('settings-close-btn').addEventListener('click', () => {
  sfx.buttonTap();
  hideOverlay(screenSettings);
});

function showScreen(el: HTMLElement) {
  const from = ALL_SCREENS.find((s) => !s.classList.contains('hidden')) ?? null;
  ALL_SCREENS.forEach((s) => s.classList.add('hidden'));
  // The result card sits over the finished board with pointer-events:none, so
  // the HUD's back button stays clickable underneath it. Clearing it on every
  // screen change stops it being left floating over the menu.
  hideOverlay(screenWin);
  hideOverlay(screenSetup);
  hideOverlay(screenSettings);
  hideOverlay(screenDaily);
  el.classList.remove('hidden');
  // The bed sits forward everywhere except over a live board, where the
  // effects need the room.
  sfx.setBedMood(el === screenGame ? 'match' : 'menu');
  if (el === screenMenu) {
    renderProfileStrip();
    scheduleRendererPrefetch();
  } else {
    cancelRendererPrefetch();
  }
  syncHomeFilm();
  syncBenchGrid();
  syncTabbar(el);
  if (from !== el) playScreenIn(el, transitionFor(from, el));
  onScreenEnter(el, from);
}

/** The page's measurement grid is the bench the UI sits on — but only while
 *  there is no board on screen. A board draws its own lattice, and the two
 *  grids do not line up, which reads as a rendering fault rather than as
 *  texture. The home film draws its own board, so it counts too. */
function syncBenchGrid() {
  const boardOnScreen = !screenGame.classList.contains('hidden') || !screenMenu.classList.contains('hidden');
  document.body.classList.toggle('board-showing', boardOnScreen);
}

/** Screens used to swap by toggling display, which is instant in the wrong
 *  way — nothing carries across the cut. A short fade and rise is enough for
 *  one screen to read as handing over to the next. Done with a class rather
 *  than GSAP so the menu keeps loading without the animation library. */
function playScreenIn(el: HTMLElement, transition = 'screen-in') {
  el.classList.remove(...TRANSITIONS);
  void el.offsetWidth; // restart the animation even on a repeated target
  el.classList.add(transition);
}
function showOverlay(el: HTMLElement) {
  el.classList.remove('hidden');
}
function hideOverlay(el: HTMLElement) {
  el.classList.add('hidden');
}

// ---------- Home film ----------
/** The home screen's reactor is a film of a real cascade, rendered offline
 *  from src/render3d/HomeReactor.ts by scripts/render-home-film.mjs. It used
 *  to be a live match on a second WebGL context; a phone decoding a 2 MB loop
 *  does a fraction of that work, and the film can afford bloom and detail a
 *  live menu never could. The readout over it follows the film's beats
 *  (HOME_FILM), so it reports exactly what is on screen. */
let homeFilmLoaded = false;
let homeFilmRaf = 0;
let hudKey = '';

/** A landscape screen (a tablet or a turned phone) gets the wide cut of the
 *  film, so it fills the screen instead of a blown-up middle third of the
 *  portrait one. Same loop and beats, so the readout is unchanged. */
let homeFilmCut: '' | '-wide' = '';
function filmCut(): '' | '-wide' {
  return window.innerWidth > window.innerHeight * 1.1 ? '-wide' : '';
}

function syncHomeFilm() {
  const onHome = !screenMenu.classList.contains('hidden');
  const still = reducedMotion();
  homeFilmWrap.classList.toggle('is-still', still);
  const cut = filmCut();
  homeFilmWrap.classList.toggle('is-wide', cut === '-wide');
  if (cut !== homeFilmCut) {
    homeFilmCut = cut;
    homeFilmEl.poster = `/ui/home-reactor-poster${cut}.webp`;
    if (homeFilmLoaded) {
      const t = homeFilmEl.currentTime;
      homeFilmEl.src = `/ui/home-reactor${cut}.mp4`;
      homeFilmEl.currentTime = t;
    }
  }
  if (!onHome || still || document.hidden) {
    homeFilmEl.pause();
    cancelAnimationFrame(homeFilmRaf);
    homeFilmRaf = 0;
    // Reduced motion shows the chain at its height, so the readout says so.
    if (still) renderHud(HOME_FILM.end + 0.1);
    return;
  }
  if (!homeFilmLoaded) {
    homeFilmLoaded = true;
    homeFilmEl.src = `/ui/home-reactor${homeFilmCut}.mp4`;
  }
  homeFilmEl.play()?.catch(() => {
    // Autoplay refused or the codec is missing: the still is a fine menu.
    homeFilmWrap.classList.add('is-still');
    cancelAnimationFrame(homeFilmRaf);
    homeFilmRaf = 0;
    renderHud(HOME_FILM.end + 0.1);
  });
  if (!homeFilmRaf) homeFilmRaf = requestAnimationFrame(tickHud);
}

window.addEventListener('resize', () => {
  if (filmCut() !== homeFilmCut) syncHomeFilm();
});

function tickHud() {
  homeFilmRaf = requestAnimationFrame(tickHud);
  renderHud(homeFilmEl.currentTime);
}

/** The readout at film time `t`. Writes to the DOM only when it changes. */
function renderHud(t: number) {
  const f = HOME_FILM;
  let mass = 0;
  let chain = 0;
  let phase: 'charge' | 'critical' | 'chain' | 'taken';
  if (t < f.tap) {
    mass = f.charge.filter((c) => t >= c).length;
    phase = mass >= 3 ? 'critical' : 'charge';
  } else if (t < f.waves[0].start) {
    mass = 4;
    phase = 'critical';
  } else {
    for (const w of f.waves) if (t >= w.start) chain = w.chain;
    phase = t < f.end ? 'chain' : 'taken';
  }
  const key = `${mass}|${chain}|${phase}`;
  if (key === hudKey) return;
  hudKey = key;
  hudPips.forEach((p, i) => p.classList.toggle('on', i < mass));
  hudEl.className = `reactor-hud is-${phase}${chain ? '' : ' no-chain'}`;
  hudStatusEl.textContent = { charge: 'Charging', critical: 'Critical', chain: 'Chain reaction', taken: 'Board taken' }[phase];
  hudChainEl.innerHTML = `<small>×</small>${chain}`;
}

document.addEventListener('visibilitychange', syncHomeFilm);

/** Pending idle callback for the renderer prefetch. */
let prefetchIdle = 0;

/**
 * Pulls the 3D renderer's chunk in while the player is still on the menu, so
 * the first Start does not wait on a 600 KB download behind an empty screen.
 * Deferred to idle after first contentful paint: starting at DOM ready, the
 * download and parse competed with the menu becoming responsive.
 */
function scheduleRendererPrefetch() {
  if (prefetchIdle || renderer) return;
  const idle = (window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  }).requestIdleCallback;
  const begin = () => {
    prefetchIdle = 0;
    void import('./render3d/ThreeRenderer').catch(() => {});
    // The match intro's chunk too, so the first Start does not wait on it.
    if (introEnabled()) void import('./render3d/MatchIntro').catch(() => {});
  };
  const thenIdle = () => {
    prefetchIdle = idle ? idle(begin, { timeout: 2000 }) : window.setTimeout(begin, 200);
  };
  // Wait for the real first-contentful-paint entry: idle alone and "two
  // frames" were both measured firing before the first paint.
  const painted = performance.getEntriesByType('paint').some((e) => e.name === 'first-contentful-paint');
  if (painted || typeof PerformanceObserver === 'undefined') {
    prefetchIdle = window.setTimeout(thenIdle, 0);
    return;
  }
  const observer = new PerformanceObserver((list) => {
    if (!list.getEntries().some((e) => e.name === 'first-contentful-paint')) return;
    observer.disconnect();
    thenIdle();
  });
  observer.observe({ type: 'paint', buffered: true });
  prefetchIdle = window.setTimeout(() => {
    observer.disconnect();
    thenIdle();
  }, 2500);
}

function cancelRendererPrefetch() {
  if (!prefetchIdle) return;
  const cancel = (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
  if (cancel) cancel(prefetchIdle);
  clearTimeout(prefetchIdle);
  prefetchIdle = 0;
}

// ---------- Series / run bookkeeping ----------
function resetSeries() {
  seriesScore = new Map();
  seriesGame = 1;
  survivalRound = 1;
}

/** Games needed to take a best-of-N. */
function seriesTarget(): number {
  return Math.ceil(GAME_MODES[modeKey].seriesLength / 2);
}

function seriesDecided(): boolean {
  if (GAME_MODES[modeKey].seriesLength <= 1) return true;
  for (const wins of seriesScore.values()) if (wins >= seriesTarget()) return true;
  return false;
}

/** Tournament wins so far, each in its player's colour. */
function netSeriesLine(): string {
  return (netSeries?.score ?? [])
    .map(([id, wins]) => `<span class="bv" style="color:${colorOf(id).css}">${wins}</span>`)
    .join('–');
}

function renderMatchBanner() {
  const mode = GAME_MODES[modeKey];
  const parts: string[] = [];

  if (!onlineMode && mode.seriesLength > 1) {
    const line = engine
      ? engine.players.map((p) => `<span class="bv">${seriesScore.get(p.id) ?? 0}</span>`).join('–')
      : '';
    parts.push(`game <span class="bv">${seriesGame}</span>`, line, `first to ${seriesTarget()}`);
  }
  if (onlineMode && netSeries && engine) {
    parts.push(`game <span class="bv">${netSeries.game}</span>`, netSeriesLine(), `first to ${netSeries.winsNeeded}`);
  }
  if (!onlineMode && mode.solo) {
    parts.push(
      `round <span class="bv">${survivalRound}</span>`,
      `system <span class="bv">${Math.round(skillForRound(survivalRound) * 100)}%</span>`
    );
  }
  if (engine?.isTeamGame) parts.push(`${TEAM_NAMES[0]} <span class="sep">vs</span> ${TEAM_NAMES[1]}`);

  // Never left implicit: you should always be able to see that the opponent is
  // a bot without having to remember how the match started.
  if (activeBot) {
    const cpu = activeBot.id.startsWith('cpu-') ? CPU_LEVELS[Number(activeBot.id.slice(4))] : null;
    parts.push(
      cpu
        ? `vs <span class="bv">${escapeHtml(activeBot.name)}</span> · ${cpu.name.toLowerCase()} computer`
        : `vs <span class="bv">${escapeHtml(activeBot.name)}</span> · bot · unranked`
    );
  }

  // Head-to-head across rematches in this room, kept by the relay.
  if (onlineMode && engine && roomScore.size > 0 && !netSeries) {
    const line = engine.players.map((p) => `<span class="bv">${roomScore.get(p.id) ?? 0}</span>`).join('–');
    parts.push(`series ${line}`);
  }

  // Turn order is authoritative on the relay, so a dropped player's turn just
  // stops the match rather than skipping. Say whose turn everyone is waiting
  // on, otherwise the board looks frozen for no reason.
  if (engine && !engine.gameOver && isOffline(engine.currentPlayer().id)) {
    parts.push(`<span class="bv">waiting for ${escapeHtml(engine.currentPlayer().name)}</span>`);
  }

  matchBannerEl.classList.toggle('hidden', parts.length === 0);
  matchBannerEl.innerHTML = parts.join(' <span class="sep">·</span> ');
}

/** Pushes the current turn onto the board itself. Once a match is over the
 *  board holds the winner's colour rather than reverting — the finished board
 *  is the result, and blanking it would take that away. */
function syncBoardTurnColor(immediate = false) {
  if (!engine || !renderer) return;
  const owner = engine.gameOver && engine.winner !== null ? engine.winner : engine.currentPlayer().id;
  renderer.setTurnColor(colorOf(owner).base, immediate);
}

// ---------- HUD ----------
function renderPills() {
  if (!engine) return;
  const teamGame = engine.isTeamGame;
  const count = engine.players.length;
  const tray = count >= TRAY_MIN_PLAYERS;
  layoutMatch();
  const faces = playerFaces();
  playPillsEl.innerHTML = '';
  playerTrayEl.innerHTML = '';
  engine.players.forEach((p) => {
    const theme = colorOf(p.id);
    const active = p.id === engine!.currentPlayer().id && !engine!.gameOver;
    const pill = document.createElement('div');
    pill.className = tray ? 'seat' : 'pill';
    if (active) pill.classList.add('active');
    if (!p.isAlive) pill.classList.add('eliminated');
    if (isOffline(p.id)) pill.classList.add('offline');
    if (onlineMode && p.id === myPlayerId) pill.classList.add('me');
    const orbCount = countOrbs(p.id);
    const held = engine!.heldBy(p.id);
    const powerDots = held.length
      ? `<span class="ppow" aria-label="${held.length} power${held.length > 1 ? 's' : ''}">${held.map((k) => `<i style="--pw:${POWERS[k].color}"></i>`).join('')}</span>`
      : '';
    const youTag = onlineMode && p.id === myPlayerId ? ' · you' : '';
    const teamTag = teamGame ? `<span class="pteam">${TEAM_NAMES[p.team ?? 0].slice(-1)}</span>` : '';
    const face = `<span class="pavatar">${faces.get(p.id)}</span>`;
    const name = `<span class="pname">${escapeHtml(p.name)}${youTag}</span>`;
    pill.style.setProperty('--pc', theme.css);
    pill.innerHTML = `${face}${name}${teamTag}${powerDots}<span class="pscore">${orbCount}</span>`;
    (tray ? playerTrayEl : playPillsEl).appendChild(pill);
    if (tray && active) {
      // The top bar keeps only whose turn it is.
      const turn = document.createElement('div');
      turn.className = 'pill active';
      turn.style.setProperty('--pc', theme.css);
      turn.innerHTML = `${face}${name}<span class="pscore">to play</span>`;
      playPillsEl.appendChild(turn);
    }
  });
  playPillsEl.classList.toggle('crowded', !tray && count >= 4);
  if (tray) keepActiveSeatInView();
  syncClockVisibility();
  renderPowerBar();
}

/** With more faces than fit, the row scrolls; the seat whose turn it is is
 *  brought into view. Scrolled by hand (scrollIntoView would also scroll the
 *  page around it). */
function keepActiveSeatInView() {
  const seat = playerTrayEl.querySelector<HTMLElement>('.seat.active');
  if (!seat || playerTrayEl.scrollWidth <= playerTrayEl.clientWidth + 1) return;
  const left = seat.offsetLeft - (playerTrayEl.clientWidth - seat.offsetWidth) / 2;
  playerTrayEl.scrollTo({ left: Math.max(0, left), behavior: reducedMotion() ? 'auto' : 'smooth' });
}

/** Puts the tray in or out and hands the board exactly the height it needs.
 *  Depends only on the match and the window, never on the turn, so nothing
 *  moves while a game is being played. */
function layoutMatch() {
  if (!engine) return;
  const tray = engine.players.length >= TRAY_MIN_PLAYERS;
  // A lesson talks about where things are, so it is never turned.
  const turned =
    !lessonMode &&
    shouldTurn(engine, boardSpacePx(engine.players.length, matchTurnSeconds() > 0), orientationPref);
  renderer?.setTurned(turned);
  screenGame.classList.toggle('has-tray', tray);
  if (!tray) return;
  screenGame.style.setProperty('--board-aspect', String(boardAspect(turned ? swapDims(engine) : engine)));
  const seats = engine.players.length;
  const cols = trayColumns(seats);
  screenGame.style.setProperty('--tray-cols', String(cols));
  screenGame.style.setProperty('--tray-rows', String(Math.ceil(seats / cols)));
}

window.addEventListener('resize', () => {
  if (engine && !screenGame.classList.contains('hidden')) layoutMatch();
});

/** The current account's avatar key, or the stable default for it. */
function myAvatarKey(): string {
  const profile = account.profile;
  return profile?.avatar || (profile ? defaultAvatarFor(profile.id) : 'c1');
}

/** The face for every seat.
 *  - Online: the avatar the relay passed along.
 *  - The computer seat named Nova is Nova's own face.
 *  - Everyone else gets a crew member picked from their name, stepping on to
 *    the next free one so no two of them share a face. */
function playerFaces(): Map<number, string> {
  const faces = new Map<number, string>();
  for (const [id, key] of playerFaceKeys()) faces.set(id, key === 'nova' ? novaFaceSvg(64) : avatarSvg(key, 64));
  return faces;
}

/** Which character each seat is: an avatar key, or 'nova' for Nova's seat. */
function playerFaceKeys(): Map<number, string> {
  const keys = new Map<number, string>();
  const used = new Set<string>();
  const open: { id: number; name: string }[] = [];
  for (const p of engine?.players ?? []) {
    const aiSeat = !onlineMode && (activeBot || GAME_MODES[modeKey].solo) && p.id === AI_PLAYER_ID;
    const mine = onlineMode ? p.id === myPlayerId : p.id === 0 && !lessonMode;
    const key = mine ? myAvatarKey() : onlineMode ? net?.players.find((n) => n.id === p.id)?.avatar : undefined;
    if (aiSeat && p.name === 'Nova') keys.set(p.id, 'nova');
    else if (key) {
      keys.set(p.id, key);
      used.add(crewFor(key));
    } else open.push(p);
  }
  for (const p of open) {
    let i = CREW_KEYS.indexOf(crewFor(defaultAvatarFor(`name:${p.name}`)));
    for (let n = 0; n < CREW_KEYS.length && used.has(CREW_KEYS[i]); n++) i = (i + 1) % CREW_KEYS.length;
    used.add(CREW_KEYS[i]);
    keys.set(p.id, CREW_KEYS[i]);
  }
  return keys;
}

/** A seat's character as a full figure, for the victory stage. */
function characterSvg(key: string, size: number): string {
  return crewSvg(key === 'nova' ? 'nova' : crewFor(key), size, true);
}

/** Whether an online player is currently dropped. Their seat is held and they
 *  may well be reconnecting, so the board marks them rather than removing them. */
function isOffline(playerId: number): boolean {
  if (!onlineMode || !net) return false;
  const entry = net.players.find((p) => p.id === playerId);
  return !!entry && !entry.connected;
}

/** Player names come off the wire in online play, so they can't go into
 *  innerHTML raw. */
function escapeHtml(value: string): string {
  const div = document.createElement('div');
  div.textContent = value;
  return div.innerHTML;
}

function countOrbs(playerId: number): number {
  if (!engine) return 0;
  let total = 0;
  for (const row of engine.grid) {
    for (const cell of row) {
      if (cell.owner === playerId) total += cell.orbs;
    }
  }
  return total;
}

// ---------- Chain counter & screen feedback ----------
let chainHideTimer: ReturnType<typeof setTimeout> | null = null;

/** Named chain milestones. Crossing one is announced — a word, a chord and
 *  a haptic — so a big cascade has a peak you can feel, not just a number
 *  ticking up. Ordered by depth. */
const CHAIN_TIERS: { at: number; word: string; level: number }[] = [
  { at: 2, word: 'chain', level: 0 },
  { at: 3, word: 'combo!', level: 0 },
  { at: 5, word: 'chain reaction!', level: 1 },
  { at: 8, word: 'meltdown!', level: 2 },
  { at: 12, word: 'supercritical!', level: 3 },
  { at: 16, word: 'nuclear!!', level: 4 },
  { at: 22, word: 'unstoppable', level: 5 },
];

function chainTier(depth: number) {
  let tier = CHAIN_TIERS[0];
  for (const t of CHAIN_TIERS) if (depth >= t.at) tier = t;
  return tier;
}

function showChain(depth: number, playerId: number) {
  if (depth < CHAIN_CALLOUT_MIN) return;
  const theme = colorOf(playerId);
  const tier = chainTier(depth);
  const milestone = CHAIN_TIERS.some((t) => t.at === depth && t.level > 0);
  chainReadoutEl.innerHTML = `<span class="cv">×${depth}</span><span class="ck">${tier.word}</span>`;
  chainReadoutEl.style.setProperty('--chain-color', theme.css);
  chainReadoutEl.dataset.level = String(tier.level);
  chainReadoutEl.classList.remove('show', 'milestone');
  void chainReadoutEl.offsetWidth; // restart the pop animation on each new wave
  chainReadoutEl.classList.add('show');
  if (milestone) {
    chainReadoutEl.classList.add('milestone');
    sfx.combo(tier.level);
    haptics.combo();
  } else {
    sfx.chainTick(depth);
  }

  if (depth >= CHAIN_FLASH_MIN) {
    boardFlashEl.style.color = theme.css;
    boardFlashEl.classList.remove('pulse');
    void boardFlashEl.offsetWidth;
    boardFlashEl.classList.add('pulse');
  }

  if (chainHideTimer) clearTimeout(chainHideTimer);
  chainHideTimer = setTimeout(() => chainReadoutEl.classList.remove('show', 'milestone'), 1300);
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;
/** A short line over the board — a knock-out, a puzzle hint. */
function showBoardToast(text: string, color = 'var(--accent)') {
  boardToastEl.textContent = text;
  boardToastEl.style.setProperty('--toast-color', color);
  boardToastEl.classList.remove('show');
  void boardToastEl.offsetWidth;
  boardToastEl.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => boardToastEl.classList.remove('show'), 1800);
}

// ---------- Powers (Chaos) ----------
/** The power being aimed, and the cell picked for it (tap again to confirm). */
let aimingPower: PowerKey | null = null;
let aimPick: { row: number; col: number } | null = null;
/** A card that has just been earned, drawn with its entrance once. */
let freshPower: { player: number; power: PowerKey } | null = null;

function powerHex(power: PowerKey): number {
  return parseInt(POWERS[power].color.slice(1), 16);
}

/** Whose cards the bar shows: yours online or against the computer, and the
 *  player to move when passing one device around. */
function powerViewer(): number | null {
  if (!engine?.powers || dailyMode || lessonMode) return null;
  if (onlineMode) return myPlayerId;
  if (activeBot || GAME_MODES[modeKey].solo) return 0;
  return engine.currentPlayer().id;
}

/** The viewer's turn, so the cards are live (drawn lit). */
function cardsLive(): boolean {
  const viewer = powerViewer();
  return !!engine && viewer !== null && !engine.gameOver && engine.currentPlayer().id === viewer;
}

/** Live and the board is not mid-animation, so a card can be used now. */
function canUseCards(): boolean {
  return cardsLive() && !animating;
}

function renderPowerBar() {
  const viewer = powerViewer();
  powerBarEl.classList.toggle('hidden', viewer === null);
  if (viewer === null || !engine) return;
  const held = engine.heldBy(viewer);
  const usable = cardsLive();
  if (aimingPower && (!usable || !held.includes(aimingPower))) {
    aimingPower = null;
    aimPick = null;
    renderer?.setMarks('targets', null);
    renderer?.setMarks('preview', null);
  }

  powerSlotsEl.innerHTML = '';
  for (let i = 0; i < POWER_SLOTS; i++) {
    const key = held[i];
    const btn = document.createElement('button');
    btn.type = 'button';
    if (!key) {
      btn.className = 'power-card empty';
      btn.disabled = true;
      btn.textContent = `×${POWER_CHAIN}`;
      btn.setAttribute('aria-label', `Empty slot. A chain of ${POWER_CHAIN} earns a power`);
    } else {
      const spec = POWERS[key];
      btn.className = 'power-card';
      btn.style.setProperty('--pw', spec.color);
      btn.innerHTML = POWER_ICONS[key];
      btn.setAttribute('aria-label', `${spec.name}: ${spec.blurb}`);
      btn.title = `${spec.name}: ${spec.blurb}`;
      if (!usable) btn.classList.add('waiting');
      if (aimingPower === key && held.indexOf(key) === i) btn.classList.add('armed');
      const isFresh = freshPower && freshPower.player === viewer && freshPower.power === key && held.lastIndexOf(key) === i;
      if (isFresh) btn.classList.add('fresh');
      btn.addEventListener('click', () => armPower(key));
    }
    powerSlotsEl.appendChild(btn);
  }
  freshPower = null;
  renderPowerInfo(held, usable);
}

function renderPowerInfo(held: PowerKey[], usable: boolean) {
  powerInfoEl.style.removeProperty('--pw');
  if (aimingPower) {
    const spec = POWERS[aimingPower];
    powerInfoEl.style.setProperty('--pw', spec.color);
    const ready = spec.target === 'none' || aimPick !== null;
    const line =
      spec.target === 'none'
        ? `<b>${spec.name}</b> ${escapeHtml(spec.blurb)}`
        : aimPick
          ? `<b>${spec.name}</b> Tap the same cell again, or press Use`
          : `<b>${spec.name}</b> ${escapeHtml(spec.aim)}`;
    powerInfoEl.innerHTML = `<span class="pi-text">${line}</span>
      <button type="button" class="pi-btn" data-act="cancel" aria-label="Cancel">${ICON_CLOSE}</button>
      <button type="button" class="pi-btn go" data-act="use" ${ready ? '' : 'disabled'}>Use</button>`;
    powerInfoEl.querySelector<HTMLButtonElement>('[data-act="cancel"]')!.onclick = () => {
      sfx.buttonTap();
      endAiming();
    };
    powerInfoEl.querySelector<HTMLButtonElement>('[data-act="use"]')!.onclick = () => {
      if (!aimingPower) return;
      if (POWERS[aimingPower].target === 'none') commitPower(aimingPower);
      else if (aimPick) commitPower(aimingPower, aimPick.row, aimPick.col);
    };
    return;
  }
  let text: string;
  if (!held.length) text = `Set off a chain of <b>${POWER_CHAIN}</b> to earn a power`;
  else if (usable) text = 'Tap a power to use it. It takes your turn';
  else text = 'Your powers are ready for your turn';
  powerInfoEl.innerHTML = `<span class="pi-text">${text}</span>`;
}

function armPower(power: PowerKey) {
  if (!engine || !renderer || !canUseCards()) return;
  sfx.unlock();
  if (aimingPower === power) {
    sfx.buttonTap();
    endAiming();
    return;
  }
  sfx.powerArm();
  haptics.place();
  aimingPower = power;
  aimPick = null;
  renderer.setMarks('preview', null);
  if (POWERS[power].target !== 'none') {
    const targets = engine.powerTargets(power);
    if (!targets.length) {
      aimingPower = null;
      showBoardToast(`Nowhere to use ${POWERS[power].name} right now`, POWERS[power].color);
      renderPowerBar();
      return;
    }
    renderer.setMarks('targets', targets, powerHex(power));
  }
  renderPowerBar();
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && aimingPower) endAiming();
});

function endAiming() {
  if (!aimingPower && !aimPick) return;
  aimingPower = null;
  aimPick = null;
  renderer?.setMarks('targets', null);
  renderer?.setMarks('preview', null);
  renderPowerBar();
}

/** The 3×3 a surge or black hole would hit, or just the cell. */
function powerArea(power: PowerKey, row: number, col: number): { row: number; col: number }[] {
  if (!engine) return [];
  if (power !== 'surge' && power !== 'blackhole') return [{ row, col }];
  const out: { row: number; col: number }[] = [];
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      const r = row + dr;
      const c = col + dc;
      if (engine.inBounds(r, c) && !engine.isVoid(r, c)) out.push({ row: r, col: c });
    }
  return out;
}

function onAimTap(row: number, col: number) {
  if (!engine || !renderer || !aimingPower || !canUseCards()) return;
  const power = aimingPower;
  if (POWERS[power].target === 'none') return;
  if (!engine.canUsePower(power, row, col)) {
    powerInfoEl.classList.remove('shake');
    void powerInfoEl.offsetWidth;
    powerInfoEl.classList.add('shake');
    haptics.place();
    return;
  }
  if (aimPick && aimPick.row === row && aimPick.col === col) {
    commitPower(power, row, col);
    return;
  }
  aimPick = { row, col };
  sfx.buttonTap();
  renderer.setMarks('preview', powerArea(power, row, col), powerHex(power));
  renderPowerBar();
}

function commitPower(power: PowerKey, row?: number, col?: number) {
  if (!engine || !renderer || !canUseCards()) return;
  const ok = row === undefined || col === undefined ? engine.canUsePower(power) : engine.canUsePower(power, row, col);
  if (!ok) return;
  if (onlineMode) {
    if (!net) return;
    // As with a move: the board locks only once it is really on the wire, and
    // it plays when the relay sends it back to everyone.
    if (net.sendPower(power, row, col)) {
      endAiming();
      animating = true;
      renderPowerBar();
    }
    return;
  }
  animating = true;
  void applyAndAnimatePower(power, row, col);
}

/** The moment a power goes off. No name card over the board: the power's own
 *  animation says what it is, and a title on top of it got in the way. Just
 *  a flash of its colour, its sound and a buzz. */
function slamPower(power: PowerKey, _player: number) {
  const spec = POWERS[power];
  boardFlashEl.style.color = spec.color;
  boardFlashEl.classList.remove('pulse');
  void boardFlashEl.offsetWidth;
  boardFlashEl.classList.add('pulse');
  sfx.powerUse(power);
  haptics.explode(4);
}

function announcePowerEarned(player: number, power: PowerKey) {
  const spec = POWERS[power];
  const who = engine?.players.find((p) => p.id === player);
  const mine = player === powerViewer() || (onlineMode && player === myPlayerId);
  freshPower = { player, power };
  sfx.powerEarned();
  showBoardToast(mine && onlineMode ? `You earned ${spec.name}!` : `${who?.name ?? 'A player'} earned ${spec.name}`, spec.color);
  renderPowerBar();
}

function hideChain() {
  if (chainHideTimer) clearTimeout(chainHideTimer);
  chainReadoutEl.classList.remove('show');
  boardFlashEl.classList.remove('pulse');
}

// ---------- Taunts ----------
/** Room head-to-head, kept by the relay and pushed down. */
let roomScore = new Map<number, number>();
let lastTauntAt = 0;
let lastChatAt = 0;

function buildTauntPalette() {
  tauntPaletteEl.innerHTML = '';
  TAUNTS.forEach((t, i) => {
    const btn = document.createElement('button');
    btn.textContent = t.emoji;
    btn.title = t.label;
    btn.setAttribute('aria-label', t.label);
    btn.addEventListener('click', () => sendTaunt(i));
    tauntPaletteEl.appendChild(btn);
  });
}

/** Quick chat, grouped so it can be scanned. The index sent on the wire is
 *  the position in CHAT_PHRASES, so the buttons are built from that flattened
 *  list rather than from a per-group counter. */
function buildChatPalette() {
  chatPaletteEl.innerHTML = '';
  const tabs = document.createElement('div');
  tabs.className = 'segmented chat-tabs';
  tabs.innerHTML =
    '<button class="segment" data-chat-tab="quick">Quick</button>' + '<button class="segment" data-chat-tab="type">Type ✏️</button>';
  tabs.addEventListener('click', (e) => {
    const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-chat-tab]')?.dataset.chatTab;
    if (tab !== 'quick' && tab !== 'type') return;
    sfx.buttonTap();
    setChatTab(tab);
  });
  chatPaletteEl.appendChild(tabs);

  const quick = document.createElement('div');
  quick.className = 'chat-pane';
  quick.dataset.pane = 'quick';
  chatPaletteEl.appendChild(quick);
  const typePane = document.createElement('div');
  typePane.className = 'chat-pane chat-type-pane';
  typePane.dataset.pane = 'type';
  chatPaletteEl.appendChild(typePane);

  let index = 0;
  for (const group of CHAT_GROUPS) {
    const heading = document.createElement('div');
    heading.className = 'chat-group-label';
    heading.textContent = group.label;
    quick.appendChild(heading);

    const row = document.createElement('div');
    row.className = 'chat-group';
    for (const phrase of group.phrases) {
      const i = index++;
      const btn = document.createElement('button');
      btn.className = 'chat-phrase';
      btn.textContent = phrase;
      btn.addEventListener('click', () => sendChat(i));
      row.appendChild(btn);
    }
    quick.appendChild(row);
  }
  setChatTab(chatPrefs.tab);
}

// ---------- Typed chat ----------
/**
 * Free-text chat, opt-in. Off by default; the player turns it on (from the
 * chat panel's Type tab or in Settings) and can turn it off again mid-match.
 * Off means both directions: you cannot type, and other players' typed
 * messages are not shown to you, so nobody receives free text they did not
 * ask for. The relay filters every message before broadcasting
 * (src/net/chatFilter.ts); this side filters again and adds per-player mute
 * and report.
 */
interface ChatPrefs {
  typed: boolean;
  tab: 'quick' | 'type';
}
const CHAT_PREFS_KEY = 'fissile.chat.v1';
const chatPrefs: ChatPrefs = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem(CHAT_PREFS_KEY) ?? '{}');
    return { typed: raw.typed === true, tab: raw.tab === 'type' ? 'type' : 'quick' };
  } catch {
    return { typed: false, tab: 'quick' };
  }
})();
function saveChatPrefs() {
  try {
    localStorage.setItem(CHAT_PREFS_KEY, JSON.stringify(chatPrefs));
  } catch {
    // Private mode: the choice lasts for this session only.
  }
}
/** Seats whose typed messages this player has muted, for the current room. */
const mutedSeats = new Set<number>();
const typedChatGroup = $('typed-chat-group');

function setTypedChat(on: boolean) {
  chatPrefs.typed = on;
  saveChatPrefs();
  markSegment(typedChatGroup, 'typed', on ? '1' : '0');
  renderTypePane();
}

function setChatTab(tab: 'quick' | 'type') {
  chatPrefs.tab = tab;
  saveChatPrefs();
  chatPaletteEl
    .querySelectorAll<HTMLElement>('[data-chat-tab]')
    .forEach((b) => b.classList.toggle('active', b.dataset.chatTab === tab));
  chatPaletteEl
    .querySelectorAll<HTMLElement>('.chat-pane')
    .forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== tab));
  if (tab === 'type') renderTypePane();
}

function renderTypePane() {
  const pane = chatPaletteEl.querySelector<HTMLElement>('.chat-type-pane');
  if (!pane) return;
  if (!chatPrefs.typed) {
    pane.innerHTML =
      '<p class="chat-type-note">Write your own messages. They are filtered, links and numbers are removed, and anyone can mute or report you, so keep it friendly.</p>' +
      '<p class="chat-type-note dim">While this is off, other players’ typed messages stay hidden from you.</p>' +
      '<button type="button" class="primary-btn chat-type-on">Turn on typed chat</button>';
    pane.querySelector('.chat-type-on')!.addEventListener('click', () => {
      sfx.buttonTap();
      setTypedChat(true);
      pane.querySelector<HTMLInputElement>('.chat-input')?.focus();
    });
    return;
  }
  pane.innerHTML =
    '<form class="chat-type-form" autocomplete="off">' +
    `<input class="text-input chat-input" maxlength="${TYPED_MAX}" placeholder="Say something…" enterkeyhint="send" aria-label="Type a message" />` +
    '<button type="submit" class="primary-btn chat-send">Send</button>' +
    '</form>' +
    '<div class="chat-type-foot"><span class="chat-type-hint"></span><button type="button" class="chat-type-off">Turn off typed chat</button></div>';
  const form = pane.querySelector<HTMLFormElement>('form')!;
  const input = pane.querySelector<HTMLInputElement>('.chat-input')!;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (sendSay(input.value)) input.value = '';
  });
  pane.querySelector('.chat-type-off')!.addEventListener('click', () => {
    sfx.buttonTap();
    setTypedChat(false);
  });
}

function typedHint(text: string) {
  const el = chatPaletteEl.querySelector<HTMLElement>('.chat-type-hint');
  if (!el) return;
  el.textContent = text;
  setTimeout(() => {
    if (el.textContent === text) el.textContent = '';
  }, 2200);
}

function sendSay(raw: string): boolean {
  if (!net || !onlineMode || !chatPrefs.typed) return false;
  const text = cleanTyped(raw);
  if (!text) {
    typedHint(raw.trim() ? 'That can’t be sent.' : '');
    return false;
  }
  const now = performance.now();
  // Shares the quick-chat clock, the same as the relay does.
  if (now - lastChatAt < TYPED_COOLDOWN_MS) {
    typedHint('Slow down a moment…');
    return false;
  }
  if (!net.sendSay(text)) return false;
  lastChatAt = now;
  sfx.buttonTap();
  setChatPaletteOpen(false);
  showSay(myPlayerId, text);
  return true;
}

function receiveSay(from: number, raw: string) {
  if (from === myPlayerId || !chatPrefs.typed || mutedSeats.has(from)) return;
  const text = cleanTyped(raw);
  if (text) showSay(from, text);
}

/** A typed bubble. Someone else's can be tapped for Mute / Report, and it
 *  stays up while those are showing. */
function showSay(fromPlayerId: number, text: string) {
  const who = engine?.players.find((p) => p.id === fromPlayerId);
  const name = who?.name ?? 'Player';
  const theme = colorOf(fromPlayerId);
  const mine = fromPlayerId === myPlayerId;
  const bubble = document.createElement('div');
  bubble.className = 'taunt-bubble chat-bubble typed-bubble' + (mine ? '' : ' can-act');
  bubble.dataset.from = String(fromPlayerId);
  bubble.style.borderColor = `${theme.css}66`;
  bubble.innerHTML =
    `<span class="tn" style="color:${theme.css}">${escapeHtml(name)}</span>` +
    `<span class="cp">${escapeHtml(text)}</span>`;
  tauntFeedEl.appendChild(bubble);
  while (tauntFeedEl.childElementCount > 4) tauntFeedEl.firstElementChild?.remove();
  let timer = setTimeout(() => bubble.remove(), 5200);
  if (mine) return;
  bubble.addEventListener('click', () => {
    if (bubble.querySelector('.chat-actions')) return;
    clearTimeout(timer);
    bubble.classList.add('held');
    const actions = document.createElement('div');
    actions.className = 'chat-actions';
    actions.innerHTML = '<button type="button" data-act="mute">Mute</button><button type="button" data-act="report">Report</button>';
    actions.addEventListener('click', (e) => {
      e.stopPropagation();
      const act = (e.target as HTMLElement).dataset.act;
      if (act !== 'mute' && act !== 'report') return;
      if (act === 'report') net?.sendReport(fromPlayerId, text);
      mutedSeats.add(fromPlayerId);
      // Everything they said that is still on screen goes too.
      tauntFeedEl.querySelectorAll(`.typed-bubble[data-from="${fromPlayerId}"]`).forEach((b) => b.remove());
      showTypedNotice(act === 'report' ? `Reported and muted ${name}. Thanks for flagging it.` : `${name} muted for this room.`);
    });
    bubble.appendChild(actions);
    timer = setTimeout(() => bubble.remove(), 6000);
  });
}

function showTypedNotice(text: string) {
  const note = document.createElement('div');
  note.className = 'taunt-bubble chat-bubble';
  note.innerHTML = `<span class="cp">${escapeHtml(text)}</span>`;
  tauntFeedEl.appendChild(note);
  setTimeout(() => note.remove(), 3200);
}

onSegmentPick(typedChatGroup, (el) => setTypedChat(el.dataset.typed === '1'));
markSegment(typedChatGroup, 'typed', chatPrefs.typed ? '1' : '0');

function setTauntPaletteOpen(open: boolean) {
  tauntPaletteEl.classList.toggle('hidden', !open);
  tauntToggleEl.setAttribute('aria-expanded', String(open));
  // Only one palette at a time: they occupy the same corner, and two open at
  // once would cover most of the board.
  if (open) setChatPaletteOpen(false);
}

function setChatPaletteOpen(open: boolean) {
  chatPaletteEl.classList.toggle('hidden', !open);
  chatToggleEl.setAttribute('aria-expanded', String(open));
  if (open) setTauntPaletteOpen(false);
}

function sendChat(index: number) {
  if (!net || !onlineMode) return;
  const now = performance.now();
  // Mirrors the relay's cooldown so the button visibly goes dead rather than
  // the message vanishing silently — the relay is still the one enforcing it.
  if (now - lastChatAt < CHAT_COOLDOWN_MS) return;
  if (!net.sendChat(index)) return;
  lastChatAt = now;
  sfx.buttonTap();
  setChatPaletteOpen(false);
  chatToggleEl.disabled = true;
  setTimeout(() => {
    chatToggleEl.disabled = false;
  }, CHAT_COOLDOWN_MS);
  // Shown locally too. Without it the sender has no confirmation the message
  // went anywhere, and the room reads as one-sided.
  showChat(myPlayerId, index);
}

/**
 * A speech bubble from one player, coloured as their seat.
 *
 * Reuses the taunt feed so emoji and sentences stack in one column in the
 * order they were said — two separate feeds would let a reply appear above the
 * thing it was replying to.
 */
function showChat(fromPlayerId: number, index: number) {
  const phrase = CHAT_PHRASES[index];
  if (!phrase) return;
  const who = engine?.players.find((p) => p.id === fromPlayerId);
  const theme = colorOf(fromPlayerId);
  const bubble = document.createElement('div');
  bubble.className = 'taunt-bubble chat-bubble';
  bubble.style.borderColor = `${theme.css}66`;
  bubble.innerHTML =
    `<span class="tn" style="color:${theme.css}">${escapeHtml(who?.name ?? 'Player')}</span>` +
    `<span class="cp">${escapeHtml(phrase)}</span>`;
  tauntFeedEl.appendChild(bubble);
  while (tauntFeedEl.childElementCount > 4) tauntFeedEl.firstElementChild?.remove();
  // Longer than a taunt: a sentence takes longer to read than an emoji.
  setTimeout(() => bubble.remove(), 4200);
}

function sendTaunt(index: number) {
  if (!net || !onlineMode) return;
  const now = performance.now();
  // Mirrors the relay's cooldown so the button visibly goes dead rather than
  // the taunt vanishing silently — the relay is still the one enforcing it.
  if (now - lastTauntAt < TAUNT_COOLDOWN_MS) return;
  if (!net.sendTaunt(index)) return;
  lastTauntAt = now;
  sfx.buttonTap();
  setTauntPaletteOpen(false);
  tauntToggleEl.disabled = true;
  setTimeout(() => {
    tauntToggleEl.disabled = false;
  }, TAUNT_COOLDOWN_MS);
}

function showTaunt(fromPlayerId: number, index: number) {
  const taunt = TAUNTS[index];
  if (!taunt) return;
  const who = engine?.players.find((p) => p.id === fromPlayerId);
  const theme = colorOf(fromPlayerId);
  const bubble = document.createElement('div');
  bubble.className = 'taunt-bubble';
  bubble.style.borderColor = `${theme.css}66`;
  bubble.innerHTML =
    `<span class="te">${taunt.emoji}</span>` +
    `<span class="tn" style="color:${theme.css}">${escapeHtml(who?.name ?? 'Player')}</span>`;
  tauntFeedEl.appendChild(bubble);
  // Keep the stack shallow; a burst of taunts should not cover the board.
  while (tauntFeedEl.childElementCount > 4) tauntFeedEl.firstElementChild?.remove();
  setTimeout(() => bubble.remove(), 2700);
}

tauntToggleEl.addEventListener('click', () => {
  sfx.buttonTap();
  setTauntPaletteOpen(tauntPaletteEl.classList.contains('hidden'));
});

chatToggleEl.addEventListener('click', () => {
  sfx.buttonTap();
  setChatPaletteOpen(chatPaletteEl.classList.contains('hidden'));
});

// Tapping the board (or anywhere else) closes the palette.
document.addEventListener('pointerdown', (e) => {
  // Cheap guard first: this fires on every board tap, and with both palettes
  // already closed there is nothing to do but four needless DOM writes.
  if (tauntPaletteEl.classList.contains('hidden') && chatPaletteEl.classList.contains('hidden')) return;
  if (tauntBarEl.contains(e.target as Node)) return;
  setTauntPaletteOpen(false);
  setChatPaletteOpen(false);
});

/** A Tournament update. Kept at once, but shown only when the board has caught
 *  up: it arrives with the winning move, before that move has played out. */
function receiveSeries(s: SeriesState) {
  pendingSeries = { ...s, nextAt: s.nextInMs === null ? 0 : Date.now() + s.nextInMs };
  if (!screenWin.classList.contains('hidden')) {
    applySeries();
    return;
  }
  const generation = soundGeneration;
  remoteMoves = remoteMoves.then(() => {
    if (generation === soundGeneration) applySeries();
  });
}

function applySeries() {
  if (!pendingSeries) return;
  const s = pendingSeries;
  pendingSeries = null;
  const ended = s.champion !== null && netSeries?.champion == null;
  netSeries = s;
  clearInterval(netSeriesTimer);
  if (s.nextAt) netSeriesTimer = window.setInterval(renderNextGame, 500);
  // Everyone else left while the card was up: it now names the champion.
  if (ended && engine?.gameOver && !screenWin.classList.contains('hidden')) {
    const view = resultPresentation(lastWinnerId);
    winEyebrowEl.textContent = view.eyebrow;
    winNameEl.textContent = view.name;
    winVerbEl.textContent = view.verb;
    playAgainBtn.textContent = view.action;
    playAgainBtn.toggleAttribute('disabled', false);
    rematchStateEl.classList.add('hidden');
  }
}

/** The countdown to the next Tournament game, on the result card. */
function renderNextGame() {
  if (!onlineMode || !netSeries?.nextAt || netSeries.champion !== null || !engine?.gameOver) {
    clearInterval(netSeriesTimer);
    return;
  }
  const left = Math.max(0, Math.ceil((netSeries.nextAt - Date.now()) / 1000));
  rematchStateEl.classList.remove('hidden');
  rematchStateEl.textContent = left > 0 ? `Next game in ${left}s` : 'Starting…';
}

function renderRematchState(votes: number[], needed: number) {
  if (onlineMode && netSeries && netSeries.champion === null) {
    renderNextGame();
    return;
  }
  if (!onlineMode || !engine?.gameOver || needed < 2) {
    rematchStateEl.classList.add('hidden');
    return;
  }
  rematchStateEl.classList.remove('hidden');
  const mine = votes.includes(myPlayerId);
  rematchStateEl.textContent = mine
    ? `waiting for opponents · ${votes.length}/${needed} ready`
    : `${votes.length}/${needed} want a rematch`;
}

// ---------- Blitz turn clock ----------
let clockRaf = 0;
/** The relay's clock for the current online turn. Kept apart from the display:
 *  the message arrives straight away, but the move or knock-out it follows is
 *  queued behind whatever the board is still animating, and stopping the clock
 *  for that move used to freeze this turn's countdown on screen while the
 *  relay went on counting. */
let netClock: { player: number; total: number; deadline: number } | null = null;

/** Shows the relay's countdown, once the board has caught up with the turn it
 *  belongs to. Called when the message lands and again whenever a move,
 *  knock-out or match load finishes; the time left is always measured from when
 *  the message arrived, so a late start shows the real time remaining. */
function showNetClock() {
  if (!onlineMode || !netClock || !engine || engine.gameOver || animating) return;
  if (engine.currentPlayer().id !== netClock.player) return;
  runTurnClock(netClock.total, false, Math.max(0, netClock.deadline - performance.now()));
}

function stopTurnClock() {
  if (clockRaf) cancelAnimationFrame(clockRaf);
  clockRaf = 0;
  // Never hidden mid-match: hiding it would give the board its space back and
  // the grid would grow and shrink every turn. It just goes quiet.
  turnClockEl.classList.add('idle');
  turnClockEl.classList.remove('urgent');
}

/** Seconds per turn in the current match, or 0 when it is untimed. Every
 *  online match runs the relay's clock; locally only timed modes (Blitz). */
function matchTurnSeconds(): number {
  if (!engine || lessonMode) return 0;
  if (onlineMode) return GAME_MODES[modeKey].turnSeconds || net?.settings?.turnSeconds || 20;
  return GAME_MODES[modeKey].turnSeconds || 0;
}

/**
 * Decides whether the clock row is shown for this match, and keeps it there.
 * Its space is fixed for the whole match, so the board is laid out once and
 * never resized by the clock appearing or disappearing.
 */
function syncClockVisibility() {
  const seconds = matchTurnSeconds();
  const shown = seconds > 0;
  const wasHidden = turnClockEl.classList.contains('hidden');
  turnClockEl.classList.toggle('hidden', !shown);
  if (engine && !engine.gameOver) {
    turnClockEl.style.setProperty('--clock-color', colorOf(engine.currentPlayer().id).css);
  }
  if (shown && wasHidden && !clockRaf) {
    // Fresh match: start full rather than wherever the last one stopped.
    turnClockFill.style.transform = 'scaleX(1)';
    turnClockValue.textContent = seconds.toFixed(1);
  }
}

/** Blitz is local-only for now: an online turn clock has to be enforced by the
 *  relay to stay server-authoritative, and running it client-side would hand
 *  every client its own idea of when a turn expired. */
/** The local clock. Online, the relay keeps time instead — see
 *  runTurnClock's `autoPlay` argument and net.onTurnClock below. */
function startTurnClock() {
  const seconds = GAME_MODES[modeKey].turnSeconds;
  stopTurnClock();
  if (!seconds || onlineMode || lessonMode || !engine || engine.gameOver) return;
  runTurnClock(seconds * 1000, true);
}

/**
 * Runs the visible countdown.
 *
 * `autoPlay` is what separates the two modes of this clock. Locally there is
 * nobody else to enforce it, so expiry plays the move. Online the relay owns
 * the deadline — it has to, or every client gets its own idea of when a turn
 * expired and the one with the slowest connection always loses the argument —
 * so expiry here just stops the counter and waits for the move to arrive.
 */
function runTurnClock(totalMs: number, autoPlay: boolean, leftMs = totalMs) {
  stopTurnClock();
  if (!engine || engine.gameOver) return;

  const deadline = performance.now() + leftMs;
  const generation = soundGeneration;
  let lastWholeSecond = -1;
  turnClockEl.classList.remove('idle');
  syncClockVisibility();

  const step = () => {
    if (generation !== soundGeneration || !engine || engine.gameOver) {
      stopTurnClock();
      return;
    }
    const left = Math.max(0, deadline - performance.now());
    turnClockFill.style.transform = `scaleX(${left / totalMs})`;
    turnClockValue.textContent = (left / 1000).toFixed(1);

    const urgent = left <= 3000;
    turnClockEl.classList.toggle('urgent', urgent);
    const whole = Math.ceil(left / 1000);
    if (urgent && whole > 0 && whole !== lastWholeSecond) {
      // Nova notices the player sitting on a Blitz clock (never her own).
      if (lastWholeSecond === -1 && commentator.active && engine.currentPlayer().id !== AI_PLAYER_ID) commentator.clockLow();
      lastWholeSecond = whole;
      sfx.clockTick(whole <= 1);
    }

    if (left <= 0) {
      if (autoPlay) {
        stopTurnClock();
        void autoPlayTurn();
      } else {
        // Leave the readout sitting at zero: the relay's move is already on
        // its way, and hiding the clock first would look like the turn was
        // skipped rather than played.
        cancelAnimationFrame(clockRaf);
        turnClockValue.textContent = '0.0';
      }
      return;
    }
    clockRaf = requestAnimationFrame(step);
  };
  clockRaf = requestAnimationFrame(step);
}

/** Timeout plays a move rather than skipping the turn. Skipping would let a
 *  player who has never placed a particle sit un-eliminable forever, which
 *  stalls the win condition instead of resolving the match. */
async function autoPlayTurn() {
  if (!engine || !renderer || animating || engine.gameOver) return;
  const moves = engine.legalMoves();
  if (!moves.length) return;
  const pick = moves[Math.floor(Math.random() * moves.length)];
  animating = true;
  await applyAndAnimateMove(pick.row, pick.col);
}

/** Drives the AI seat, for both Survival and a match against the bot roster.
 *  The delay is deliberate: an instant reply reads as the board glitching
 *  rather than as an opponent taking their turn. */
function maybeRunAiTurn() {
  if (onlineMode) return;
  if (!activeBot && !GAME_MODES[modeKey].solo) return;
  if (!engine || renderer === null || engine.gameOver || animating) return;
  if (engine.currentPlayer().id !== AI_PLAYER_ID) return;

  const skill = activeBot ? activeBot.skill : skillForRound(survivalRound);
  // A roster bot varies its pace; Survival's system is steady, which suits
  // something that is meant to feel like a mechanism rather than a person.
  const think = activeBot
    ? activeBot.thinkMs[0] + Math.random() * (activeBot.thinkMs[1] - activeBot.thinkMs[0])
    : 420;

  const generation = soundGeneration;
  animating = true;
  commentator.beforeAiMove();
  setTimeout(() => {
    if (generation !== soundGeneration || !engine || engine.gameOver) {
      animating = false;
      return;
    }
    if (engine.powers) {
      const pick = choosePower(engine, AI_PLAYER_ID, skill);
      if (pick) {
        void applyAndAnimatePower(pick.power, pick.row, pick.col);
        return;
      }
    }
    const move =
      activeBot?.deep && engine.players.length === 2
        ? chooseMoveDeep(engine, AI_PLAYER_ID)
        : chooseMove(engine, AI_PLAYER_ID, skill);
    if (!move) {
      animating = false;
      return;
    }
    void applyAndAnimateMove(move.row, move.col);
  }, think);
}

// ---------- Local game lifecycle ----------
function buildLocalPlayers(): PlayerConfig[] {
  const mode = GAME_MODES[modeKey];
  const players: PlayerConfig[] = [];
  for (let i = 0; i < numPlayers; i++) {
    const theme = localTheme(i);
    const name = seatName(i);
    players.push({
      id: i,
      name,
      color: theme.base,
      colorLight: theme.light,
      isAlive: true,
      ...(mode.teams ? { team: i % 2 } : {}),
    });
  }
  return players;
}

async function startLocalGame() {
  // A pass-and-play game has no bot opponent, whatever the last match was.
  activeBot = null;
  const size = boardDims();
  // A fresh seed per game, so Chaos re-rolls and a Tournament plays every game
  // on a different lattice. Power Cells ignores it by design.
  const seed = randomSeed();
  const newEngine = new GameEngine({
    rows: size.rows,
    cols: size.cols,
    players: buildLocalPlayers(),
    kinds: layoutForMode(modeKey, size.rows, size.cols, seed, survivalRound, GAME_MODES[modeKey].powers === true),
    ...(GAME_MODES[modeKey].powers ? { powers: { seed } } : {}),
  });
  if (!(await mountGame(newEngine, orbStyle))) return;
  renderer!.setCellTapHandler(onCellTapLocal);
  renderer!.setHoverTest(localHoverTest);
  renderMatchBanner();
  startTurnClock();
  if (GAME_MODES[modeKey].solo) startNovaCommentary(-1);
  maybeRunAiTurn();
}

/** Tears down whatever game is currently mounted — stops the renderer's
 *  animation loop and invalidates any sound still pending from it. Call this
 *  any time the player leaves the game screen without starting a new game
 *  (starting one already tears down the old game via mountGame below). */
function leaveGameScreen() {
  commentator.stop();
  nova.stop();
  const wasLesson = lessonMode;
  lessonMode = false;
  lessonToken++;
  lessonBarEl.classList.add('hidden');
  // The next match decides afresh whether it has a clock.
  stopTurnClock();
  turnClockEl.classList.add('hidden');
  lessonActionsEl.classList.add('hidden');
  novaDockEl.classList.remove('lesson');
  screenGame.classList.remove('lesson-on');
  // A match left part-way is exactly what "match completion" in §14 measures
  // against, so it has to be reported as loudly as a finished one.
  if (matchStartedAt && engine && !engine.gameOver && !wasLesson) {
    telemetry.event('match_abandoned', {
      mode: modeKey,
      online: onlineMode,
      seconds: Math.round((Date.now() - matchStartedAt) / 1000),
      turns: matchTurns,
    });
  }
  matchStartedAt = 0;
  soundGeneration++;
  stopTurnClock();
  hideChain();
  matchBannerEl.classList.add('hidden');
  tauntBarEl.classList.add('hidden');
  setTauntPaletteOpen(false);
  tauntFeedEl.innerHTML = '';
  rematchStateEl.classList.add('hidden');
  if (renderer) {
    renderer.destroy();
    renderer = null;
  }
  engine = null;
  animating = false;
  dailyMode = false;
  dailyRun = null;
  puzzleHudEl.classList.add('hidden');
  boardToastEl.classList.remove('show');
}

// ---------- Match intro ----------
/* The bomb-drop cutscene (render3d/MatchIntro.ts), loaded on demand like the
 * board renderer. One at a time. A held intro is an online search: the bomb
 * keeps falling until there is a match — or a bot — to dive into. */
const INTRO_CLIPS = {
  plane: '/audio/intro/plane.mp3',
  release: '/audio/intro/release.mp3',
  whistle: '/audio/intro/whistle.mp3',
  wind: '/audio/intro/wind.wav',
  dive: '/audio/intro/dive.mp3',
  boom: '/audio/intro/boom.mp3',
} as const;
const DOOR_CLIPS = {
  close: '/audio/doors/close.mp3',
  open: '/audio/doors/open.mp3',
} as const;
/** Never longer than this from the film starting to the flash, whatever the
 *  browser does to animation frames: a cutscene must not be able to hold a
 *  match up. Counted from when the film actually runs (behind the doors it
 *  is still compiling), because counting from the tap cut the film short on
 *  slower phones and left its fall sounds playing over the board. */
const INTRO_FINISH_LIMIT_MS = 11000;
/** And never longer than this from finish(), even if the film never starts. */
const INTRO_HARD_LIMIT_MS = 20000;
/** The doors stay sealed at least this long, so the arming reads. */
const DOOR_MIN_HOLD_MS = 650;
/** The doors open by then even if the scene behind them has not compiled. */
const DOOR_MAX_WAIT_MS = 7000;
let introDoors: BlastDoors | null = null;
let introPref = true;
let intro: MatchIntro | null = null;
/** An intro whose scene is still loading. */
let introPending: Promise<MatchIntro | null> | null = null;
/** The intro a dive has taken over: nothing else may drop it now. */
let introDiving: MatchIntro | null = null;
/** Bumped whenever an intro is dropped, so its late sounds and a load still
 *  in flight can tell they are stale. */
let introToken = 0;
let introSounds: { cue: IntroCue; h: ClipHandle }[] = [];
let introWind: ClipHandle | null = null;
let introWindDone = false;

function introEnabled(): boolean {
  return introPref && !reducedMotion();
}

function versusLine(names: string[]): string {
  return names.length === 2 ? `${names[0]}  vs  ${names[1]}` : `${names.length} players`;
}

/** The sounds of the fall itself. Whatever cuts the fall short (a skip, a
 *  match that dives at once, the scene being dropped) silences these: they
 *  are long takes and used to play on over the board. */
const FALL_CUES: IntroCue[] = ['plane', 'release', 'whistle', 'wind'];
/** Bumped when the fall is over, so a fall sound still decoding is dropped. */
let introFallToken = 0;

function silenceFall(fade: number) {
  introFallToken++;
  introSounds = introSounds.filter((s) => {
    if (!FALL_CUES.includes(s.cue)) return true;
    s.h.stop(fade);
    return false;
  });
  introWind?.stop(fade);
  introWind = null;
  introWindDone = true;
}

/** The intro is over and the match is on: nothing of it but the boom's
 *  tail may still be heard. */
function endIntroAudio() {
  silenceFall(0.3);
  introSounds = introSounds.filter((s) => {
    if (s.cue === 'boom') return true;
    s.h.stop(0.4);
    return false;
  });
}

function playIntroCue(cue: IntroCue) {
  const token = introToken;
  const fallToken = introFallToken;
  const fall = FALL_CUES.includes(cue);
  const track = (p: Promise<ClipHandle | null>) =>
    p.then((h) => {
      if (!h) return null;
      if (token !== introToken || (fall && fallToken !== introFallToken)) {
        h.stop(0.05);
        return null;
      }
      introSounds.push({ cue, h });
      return h;
    });
  switch (cue) {
    case 'plane':
      void track(sfx.playClip(INTRO_CLIPS.plane, { gain: 0.85 }));
      break;
    case 'release':
      void track(sfx.playClip(INTRO_CLIPS.release, { gain: 0.8 }));
      break;
    case 'whistle':
      // One steady tone; the glide is what makes it fall.
      void track(sfx.playClip(INTRO_CLIPS.whistle, { gain: 0.42, rate: 1.12, rateTo: 0.7, rateTime: 2.2 }));
      break;
    case 'wind':
      introWindDone = false;
      void track(sfx.playClip(INTRO_CLIPS.wind, { gain: 0.5, loop: true, fadeIn: 0.9 })).then((h) => {
        if (!h) return;
        // The dive can begin before the loop has even decoded.
        if (introWindDone) h.stop(0.3);
        else introWind = h;
      });
      break;
    case 'dive':
      // The dive takes over from the fall, however early it comes.
      silenceFall(0.45);
      void track(sfx.playClip(INTRO_CLIPS.dive, { gain: 0.9 }));
      break;
    case 'boom':
      void track(sfx.playClip(INTRO_CLIPS.boom, { gain: 1 }));
      haptics.win();
      break;
  }
}

function stopIntroSounds(fade: number) {
  introFallToken++;
  introSounds.forEach((s) => s.h.stop(fade));
  introSounds = [];
  introWind = null;
  introWindDone = true;
}

/** Starts an intro, or returns null when there is not going to be one (turned
 *  off, reduced motion, or WebGL refused). */
function beginIntro(o: { colors: number[]; hold?: boolean; startInFall?: boolean; title?: string; sub?: string }): Promise<MatchIntro | null> {
  if (!introEnabled()) return Promise.resolve(null);
  dropIntro();
  const pending = loadIntro(o);
  introPending = pending;
  void pending.finally(() => {
    if (introPending === pending) introPending = null;
  });
  return pending;
}

async function loadIntro(o: { colors: number[]; hold?: boolean; startInFall?: boolean; title?: string; sub?: string }): Promise<MatchIntro | null> {
  const token = introToken;
  sfx.unlock();
  sfx.preloadClips([...Object.values(INTRO_CLIPS), ...Object.values(DOOR_CLIPS)]);
  // The board's chunk loads while the bomb falls, not after the flash.
  void import('./render3d/ThreeRenderer');
  // The blast doors slam shut at once, so the tap visibly does something
  // heavy on the next frame, and they hide the scene while it compiles. The
  // film's clock waits for them to part (the gate), so the drop and its
  // sounds start as the doors open, never behind them.
  const doors = new BlastDoors({
    label: o.title ? o.title : 'Match arming',
    onClose: () => void sfx.playClip(DOOR_CLIPS.close, { gain: 0.9 }),
    onOpen: () => void sfx.playClip(DOOR_CLIPS.open, { gain: 0.85 }),
  });
  introDoors = doors;
  let parted!: () => void;
  const gate = new Promise<void>((r) => (parted = r));
  const openDoors = (ready: Promise<unknown>) =>
    void (async () => {
      await Promise.all([doors.closed, wait(DOOR_MIN_HOLD_MS), Promise.race([ready, wait(DOOR_MAX_WAIT_MS)])]);
      if (introDoors !== doors) {
        parted();
        return;
      }
      await doors.open(parted);
      if (introDoors === doors) introDoors = null;
    })();
  let it: MatchIntro;
  try {
    const [{ MatchIntro: Intro }] = await Promise.all([
      import('./render3d/MatchIntro'),
      new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0))),
    ]);
    if (token !== introToken) {
      if (introDoors === doors) introDoors = null;
      doors.dismiss();
      return null;
    }
    it = new Intro({ colors: o.colors, detail: currentDetail(), hold: o.hold, startInFall: o.startInFall, onCue: playIntroCue, gate });
  } catch (err) {
    console.warn('[intro] skipped:', err);
    // No film: the doors still open, onto the board once it is up.
    openDoors(Promise.resolve());
    return null;
  }
  intro = it;
  if (o.title) it.setCaption(o.title, o.sub ?? '');
  it.start();
  openDoors(it.ready);
  return it;
}

/** Fades away whatever intro is up (a search cancelled or failed). */
function dropIntro() {
  const it = intro;
  intro = null;
  introPending = null;
  introDiving = null;
  introToken++;
  clearSearchHud();
  stopIntroSounds(0.25);
  introDoors?.dismiss();
  introDoors = null;
  if (it) void it.cancel();
}

/**
 * Plays the dive and runs `mount` behind its white flash, then fades the flash
 * off the new board. Reuses the intro already falling (a search), otherwise
 * starts one. With intros off, just mounts. Resolves with mount's answer.
 */
async function diveInto(
  o: { colors: number[]; title: string; sub: string; startInFall?: boolean },
  mount: () => Promise<boolean>,
  now = false
): Promise<boolean> {
  // A search's intro may still be loading when its match turns up: wait for
  // that one rather than throwing it away and loading the scene twice.
  let it = intro ?? (introPending ? await introPending : null);
  if (it && intro === it) it.setCaption(o.title, o.sub);
  else it = await beginIntro(o);
  if (it) {
    introDiving = it;
    clearSearchHud();
    const film = it;
    await Promise.race([
      film.finish(now),
      new Promise<void>((r) => {
        void film.running.then(() => setTimeout(r, INTRO_FINISH_LIMIT_MS));
        setTimeout(r, INTRO_HARD_LIMIT_MS);
      }),
    ]);
    // Dropped while diving: whoever dropped it is handling the screen.
    if (intro !== it) return false;
  }
  const ok = await mount();
  // Whatever happened to the film (finished, timed out, dropped), the match
  // is what is on now.
  if (it) endIntroAudio();
  if (it && introDoors) {
    introDoors.dismiss();
    introDoors = null;
  }
  if (it && intro === it) {
    intro = null;
    introDiving = null;
    if (ok) {
      // The board comes out of the white zoomed in and glowing, and settles.
      boardHost.classList.remove('going-critical', 'from-critical');
      void boardHost.offsetWidth;
      boardHost.classList.add('from-critical');
      window.setTimeout(() => boardHost.classList.remove('from-critical'), 1250);
      await it.reveal();
    } else {
      stopIntroSounds(0.2);
      await it.cancel();
    }
  }
  return ok;
}

// ---------- Victory cinematic ----------
/* After a win: out of the bomb, the blast, the shock, the winner celebrating,
 * then the result card on frosted glass over the settling cloud
 * (render3d/VictoryCinematic.ts). Shares the intro's setting. Its layer lives
 * inside #screen-win, under the card, so whatever puts the result away (Run
 * again, Menu, the next online game, leaving the match) ends it too. */
const VICTORY_CLIPS = {
  critical: '/audio/victory/critical.mp3',
  exit: '/audio/victory/exit.mp3',
  blast: '/audio/victory/blast.mp3',
  shock: '/audio/victory/shock.mp3',
  aftermath: '/audio/victory/aftermath.wav',
} as const;
/** Without the takeover (reduced motion): how long the board's winning wave
 *  plays before the cinematic takes over. With it, the white-out's length. */
const VICTORY_DELAY_MS = 1000;
/** Settles when the winning move's cascade has finished playing on the board. */
let winCascade: Promise<void> = Promise.resolve();
/** The game whose win the board takeover owns, so the afterglow stands aside. */
let finaleGeneration = -1;

/** The board going critical, as the hand-off to the victory cinematic: the
 *  view pushes into the board while a white glow in the winner's colour swells
 *  from its centre and fills the screen. The film opens on the same white, so
 *  board → film is one continuous move instead of a cut. */
const boardCrit = document.createElement('div');
boardCrit.className = 'board-crit';
boardCrit.setAttribute('aria-hidden', 'true');
/**
 * The white bloom itself, drawn once into a small canvas and scaled up by CSS.
 * It used to be a CSS radial gradient, and Chrome paints a growing element at
 * the largest size it will grow to, so the gradient was painted at about the
 * whole screen times the phone's pixel density on the frame it appeared: a
 * stall of a few hundred ms right at the peak of the takeover. A canvas is
 * already a texture, so growing it costs nothing, and a soft gradient looks
 * the same stretched.
 */
const boardCritGlow = document.createElement('canvas');
boardCritGlow.width = boardCritGlow.height = 256;
boardCrit.appendChild(boardCritGlow);
document.body.appendChild(boardCrit);
let boardCritDrawn = '';
function drawCritGlow(css: string) {
  if (css === boardCritDrawn) return;
  const g = boardCritGlow.getContext('2d');
  if (!g) return;
  boardCritDrawn = css;
  const m = /^#([0-9a-f]{6})$/i.exec(css.trim());
  const n = m ? parseInt(m[1], 16) : 0x3ad9ff;
  const [r, gr, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  // Toward white by `k` of the player's colour, as color-mix(in srgb) would.
  const mix = (k: number) => `rgb(${Math.round(255 + (r - 255) * k)}, ${Math.round(255 + (gr - 255) * k)}, ${Math.round(255 + (b - 255) * k)})`;
  const half = boardCritGlow.width / 2;
  const grad = g.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, '#fff');
  grad.addColorStop(0.22, '#fff');
  grad.addColorStop(0.38, mix(0.45));
  grad.addColorStop(0.55, `rgba(${r}, ${gr}, ${b}, 0.55)`);
  grad.addColorStop(0.7, `rgba(${r}, ${gr}, ${b}, 0)`);
  g.clearRect(0, 0, half * 2, half * 2);
  g.fillStyle = grad;
  g.fillRect(0, 0, half * 2, half * 2);
}
// Kept on its own, fully transparent layer from the start (nothing is drawn
// for it at opacity 0). Creating that layer is what costs, so it is never
// left for the frame the white-out starts on, or for the winning capture.
boardCrit.classList.add('primed');
// Its 2D context too: making one is the slow part, redrawing in the
// winner's colour is not.
drawCritGlow('#ffffff');
function boardCritical(state: 'on' | 'off' | 'fade', css = '') {
  const host = document.getElementById('board-host');
  if (state === 'on') {
    drawCritGlow(css);
    boardCrit.style.setProperty('--pc', css);
    boardCrit.classList.remove('fade');
    // Restart the animation even if a previous one was left at its end.
    boardCrit.classList.remove('on');
    void boardCrit.offsetWidth;
    boardCrit.classList.add('on');
    host?.classList.add('going-critical');
    return;
  }
  host?.classList.remove('going-critical');
  if (state === 'fade' && boardCrit.classList.contains('on')) {
    boardCrit.classList.add('fade');
    window.setTimeout(() => boardCrit.classList.remove('on', 'fade'), 450);
  } else boardCrit.classList.remove('on', 'fade');
}
let victory: VictoryCinematic | null = null;
let victoryToken = 0;
/** The victory film's code. Fetched in a quiet moment early in the match (see
 *  mountGame), so the win never waits on it, and never parses it mid-cascade. */
let victoryModule: Promise<typeof import('./render3d/VictoryCinematic')> | null = null;
function loadVictoryModule() {
  victoryModule ??= import('./render3d/VictoryCinematic').catch((err) => {
    victoryModule = null; // try again next time
    throw err;
  });
  return victoryModule;
}
/** Where the winning move's reaction stopped (the rules end a cascade the
 *  moment it wins). The win flare and the takeover start from there, so the
 *  reaction carries on from where it was rather than restarting elsewhere. */
let winOrigin: { row: number; col: number } | null = null;

/** The last cell a move's events touched: the last blast, or the cell played. */
function reactionEnd(events: MoveEvent[]): { row: number; col: number } | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i] as { type: string; row?: number; col?: number };
    if ((ev.type === 'explode' || ev.type === 'place' || ev.type === 'usePower') && ev.row !== undefined && ev.col !== undefined) {
      return { row: ev.row, col: ev.col };
    }
  }
  return null;
}
let victorySounds: ClipHandle[] = [];
const winHeroEl = $('win-hero');

function victoryEnabled(): boolean {
  return introEnabled();
}

function playVictoryCue(cue: VictoryCue, token: number) {
  const track = (p: Promise<ClipHandle | null>) =>
    p.then((h) => {
      if (!h) return null;
      if (token !== victoryToken) {
        h.stop(0.05);
        return null;
      }
      victorySounds.push(h);
      return h;
    });
  switch (cue) {
    case 'critical':
      void track(sfx.playClip(VICTORY_CLIPS.critical, { gain: 0.7 }));
      break;
    case 'exit':
      void track(sfx.playClip(VICTORY_CLIPS.exit, { gain: 0.8 }));
      break;
    case 'fall':
      // The bomb's whistle, falling in pitch as it drops away from the lens.
      void track(sfx.playClip(INTRO_CLIPS.whistle, { gain: 0.4, rate: 1.15, rateTo: 0.62, rateTime: 3.4 }));
      break;
    case 'blast':
      stopVictorySounds(0.06);
      void track(sfx.playClip(VICTORY_CLIPS.blast, { gain: 1 }));
      haptics.win();
      break;
    case 'shock':
      void track(sfx.playClip(VICTORY_CLIPS.shock, { gain: 0.95 }));
      haptics.eliminate();
      break;
    case 'aftermath':
      void track(sfx.playClip(VICTORY_CLIPS.aftermath, { gain: 0.3, loop: true, fadeIn: 1.5 }));
      break;
    case 'win':
      sfx.win();
      haptics.win();
      break;
    case 'skip':
      stopVictorySounds(0.25);
      break;
  }
}

function stopVictorySounds(fade: number) {
  victorySounds.forEach((h) => h.stop(fade));
  victorySounds = [];
}

async function playVictory(o: {
  generation: number;
  winnerId: number;
  short: boolean;
  color: number;
  css: string;
  view: { eyebrow: string; name: string; verb: string };
  winners: { key: string; name: string; css: string }[];
  afterBoard: (() => void) | null;
  origin: { row: number; col: number } | null;
}) {
  dropVictory();
  const token = victoryToken;
  const live = () => token === victoryToken && o.generation === soundGeneration;
  sfx.preloadClips([...Object.values(VICTORY_CLIPS), INTRO_CLIPS.whistle]);
  const load = loadVictoryModule();
  // The takeover: once the winning cascade has played out, the winner's colour
  // floods the board, the board overloads to white, and the film opens on that
  // white (renderer.finale). Without it the glow simply swells over the board.
  const board = renderer;
  const takeover = Boolean(board) && !reducedMotion();
  let whiteAt = takeover ? Number.POSITIVE_INFINITY : performance.now();
  const goWhite = () => {
    if (!live() || whiteAt !== Number.POSITIVE_INFINITY) return;
    whiteAt = performance.now();
    boardCritical('on', o.css);
  };
  if (!takeover) boardCritical('on', o.css);
  else {
    finaleGeneration = o.generation;
    drawCritGlow(o.css);
  }
  const finale = (async () => {
    if (!takeover || !board) return;
    await Promise.race([winCascade, new Promise((r) => setTimeout(r, 6000))]);
    if (!live()) return;
    await board.finale(o.winnerId, {
      from: o.origin ?? undefined,
      onWave: (wave, cells, heat) => {
        if (!live()) return;
        // The board's own blasts, climbing the scale as the reaction runs on.
        sfx.explode(0.6 + heat * 0.4, Math.min(12, Math.floor(wave / 2)), cells);
        if (wave % 2 === 0) haptics.explode(Math.min(8, wave));
      },
      onDrop: (count, heat) => {
        if (live() && heat < 0.7) sfx.place(Math.min(1, 0.3 + count * 0.05));
      },
      onOverload: (seconds) => {
        if (live()) sfx.overload(seconds);
      },
      onWhite: goWhite,
    });
    goWhite();
  })();
  // The film starts once the board is white and the glow has covered it.
  const whiteOut = async () => {
    await finale;
    const left = whiteAt + VICTORY_DELAY_MS - performance.now();
    if (Number.isFinite(left) && left > 0) await new Promise((r) => setTimeout(r, left));
  };
  // Without the cinematic (it failed to load or start) the card simply shows.
  const plain = () => {
    boardCritical('fade');
    renderer?.endFinale();
    renderer?.setSuspended(false);
    if (!live()) return;
    screenWin.classList.remove('cine', 'cine-playing');
    sfx.win();
    showOverlay(screenWin);
    o.afterBoard?.();
  };
  // The film is built only once the screen is white and still. Building it
  // creates a second WebGL context and compiles its shaders, which stalls the
  // main thread for a moment (a few hundred ms on a phone) however it is
  // sliced; done during the winning capture or the takeover, that stall was
  // the stutter at the best moment of the match. Under the white nothing is
  // moving, and the board, which nobody can see, stops drawing meanwhile.
  await whiteOut();
  if (!live()) {
    boardCritical('fade');
    return;
  }
  renderer?.setSuspended(true);
  let cine: VictoryCinematic;
  try {
    const { VictoryCinematic: Cinematic } = await load;
    if (!live()) {
      boardCritical('fade');
      renderer?.setSuspended(false);
      return;
    }
    const winners: VictoryWinner[] = o.winners.map((w) => ({ svg: characterSvg(w.key, 256), name: w.name, css: w.css }));
    cine = new Cinematic({
      detail: currentDetail(),
      color: o.color,
      css: o.css,
      winners,
      eyebrow: o.view.eyebrow,
      name: o.view.name,
      verb: o.view.verb,
      short: o.short,
      onCue: (c) => playVictoryCue(c, token),
      onBoard: () => {
        if (victory !== cine) return null;
        // The card's own copy of the winner, which the stage's flies into.
        winHeroEl.innerHTML = o.winners
          .map((w) => `<div class="wh-char" style="--pc:${w.css}">${characterSvg(w.key, 128)}</div>`)
          .join('');
        winHeroEl.classList.toggle('team', o.winners.length > 1);
        winHeroEl.classList.add('pending');
        return winHeroEl;
      },
      onCard: () => {
        if (victory !== cine) return;
        screenWin.classList.remove('cine-playing');
        o.afterBoard?.();
      },
    });
  } catch (err) {
    console.warn('[victory] skipped:', err);
    plain();
    return;
  }
  // Shaders and textures to the GPU before the first frame, so the film
  // itself never stalls. A slow device gets 2.5 s at most.
  await Promise.race([cine.prepare().catch(() => undefined), new Promise((r) => setTimeout(r, 2500))]);
  if (!live()) {
    boardCritical('fade');
    renderer?.setSuspended(false);
    void cine.close();
    return;
  }
  victory = cine;
  winHeroEl.innerHTML = '';
  screenWin.classList.add('cine', 'cine-playing');
  showOverlay(screenWin);
  cine.start(screenWin);
  // The film's first frame is the same white, already on top: the glow can go.
  window.setTimeout(() => {
    if (victory === cine) boardCritical('off');
  }, 120);
  // Once the layer is opaque the board underneath has nothing to draw for.
  window.setTimeout(() => {
    if (victory !== cine) return;
    renderer?.setSuspended(true);
    renderer?.endFinale();
  }, 420);
}

/** Ends the cinematic (the result was put away): fades it off whatever is
 *  next and gives its WebGL context back. */
function dropVictory() {
  victoryToken++;
  const cine = victory;
  victory = null;
  stopVictorySounds(0.4);
  boardCritical('off');
  renderer?.endFinale();
  renderer?.setSuspended(false);
  screenWin.classList.remove('cine', 'cine-playing');
  winHeroEl.innerHTML = '';
  if (cine) {
    // Out of the (now hidden) result screen, so its fade is seen.
    document.body.appendChild(cine.layer);
    void cine.close();
  }
}

new MutationObserver(() => {
  if (victory && screenWin.classList.contains('hidden')) dropVictory();
}).observe(screenWin, { attributes: true, attributeFilter: ['class'] });

// Dev builds only: reveal a result without playing a match to the end, for
// checking the cinematic and the card (stripped from production).
if (import.meta.env.DEV) {
  (window as unknown as { __fissileWin?: (id: number) => void }).__fissileWin = (id) => {
    if (engine) showWin(id);
  };
}

// The search, told on top of the falling bomb rather than under it.
let searchHud: {
  text: HTMLElement;
  time: HTMLElement;
  offer: HTMLElement;
  bot: HTMLButtonElement;
  timer: ReturnType<typeof setInterval>;
} | null = null;

async function startSearchIntro() {
  const name = GAME_MODES[quickMode].name;
  const it = await beginIntro({
    colors: PLAYER_THEMES.slice(0, Math.max(2, quickPlayers)).map((t) => t.base),
    hold: true,
    title: `${GAME_MODES[quickMode].fun ? 'Fun' : 'Ranked'} · ${name}`,
    sub: quickPlayers === 2 ? '1 v 1' : `${quickPlayers}-player free-for-all`,
  });
  // Already diving into the match that turned up while this loaded.
  if (!it || introDiving === it || intro !== it) return;
  // Cancelled or failed while the scene was loading.
  if (quickStatusEl.classList.contains('hidden')) {
    dropIntro();
    return;
  }
  const el = document.createElement('div');
  el.className = 'mi-search';
  el.innerHTML = `
    <div class="mi-search-text"></div>
    <div class="mi-search-time">00:00</div>
    <p class="mi-search-offer hidden"></p>
    <div class="mi-search-actions">
      <button type="button" class="primary hidden" data-act="bot"></button>
      <button type="button" data-act="cancel">Cancel</button>
    </div>`;
  const q = <T extends HTMLElement>(sel: string) => el.querySelector(sel) as T;
  q<HTMLButtonElement>('[data-act="cancel"]').addEventListener('click', () => void cancelQuickMatch());
  const started = Date.now();
  const time = q<HTMLElement>('.mi-search-time');
  const timer = setInterval(() => {
    const s = Math.floor((Date.now() - started) / 1000);
    time.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }, 250);
  clearSearchHud();
  searchHud = { text: q('.mi-search-text'), time, offer: q('.mi-search-offer'), bot: q('[data-act="bot"]'), timer };
  it.hud.appendChild(el);
  syncSearchHud();
}

/**
 * Tells the relay this player's search bomb has been let go and is falling.
 *
 * A matchmade room waits for every player's (server: maybeStartRanked), so
 * whoever is matched last still sees the bomber drop theirs, and every
 * player dives into the board at the same moment instead of the newcomer's
 * dive cutting the drop short. With no bomb to wait for (intros off, or it
 * failed to load) it says so straight away; the relay never waits long.
 */
async function sayReadyWhenFalling(client: NetClient, loading: Promise<void>) {
  await Promise.race([loading, wait(4000)]);
  const giveUp = performance.now() + 4000;
  while (net === client && performance.now() < giveUp) {
    const it = intro;
    if (!it || it.phase !== 'drop') break;
    await wait(80);
  }
  if (net === client) client.ready();
}

/** Mirrors the Online page's search status and bot offer onto the intro. */
function syncSearchHud() {
  if (!searchHud) return;
  searchHud.text.textContent = quickStatusText.textContent;
  const offering = !quickFallbackEl.classList.contains('hidden');
  searchHud.offer.classList.toggle('hidden', !offering);
  searchHud.offer.textContent = quickFallbackMsg.textContent;
  searchHud.bot.classList.toggle('hidden', !offering);
  searchHud.bot.textContent = quickFallbackBtn.textContent;
  searchHud.bot.onclick = () => quickFallbackBtn.click();
}

function clearSearchHud() {
  if (!searchHud) return;
  clearInterval(searchHud.timer);
  searchHud.text.closest('.mi-search')?.remove();
  searchHud = null;
}

/** Returns false if the player left before the renderer chunk finished
 *  loading, in which case nothing was mounted and the caller should stop. */
async function mountGame(
  newEngine: GameEngine,
  style: OrbStyle,
  opts: { fromSnapshot?: boolean; daily?: boolean; lesson?: boolean; keepGeneration?: boolean } = {}
): Promise<boolean> {
  // An online match bumps the generation itself, before the intro, so moves
  // that arrive during the cutscene are queued for this match and not dropped.
  if (!opts.keepGeneration) soundGeneration++;
  commentator.stop();
  nova.stop();
  winNovaEl.classList.add('hidden');
  lessonMode = opts.lesson === true;
  if (!lessonMode) lessonToken++;
  lessonBarEl.classList.toggle('hidden', !lessonMode);
  lessonActionsEl.classList.add('hidden');
  novaDockEl.classList.toggle('lesson', lessonMode);
  screenGame.classList.toggle('lesson-on', lessonMode);
  // Only startDailyPuzzle mounts a puzzle; every other way onto a board is a
  // normal match and clears any puzzle left over.
  dailyMode = opts.daily === true;
  if (!dailyMode) dailyRun = null;
  puzzleHudEl.classList.toggle('hidden', !dailyMode);
  stopTurnClock();
  hideChain();
  // Hidden on every mount; the online paths turn it back on via
  // enterOnlineMatchUi. Doing it here means a local game can never inherit it
  // from a previous online one, whatever route the player took.
  tauntBarEl.classList.add('hidden');
  setTauntPaletteOpen(false);
  tauntFeedEl.innerHTML = '';
  if (renderer) {
    renderer.destroy();
    renderer = null;
  }
  // Keep the overlay children — only the canvas from the previous game goes.
  boardHost.querySelectorAll('canvas').forEach((c) => c.remove());
  engine = newEngine;
  aimingPower = null;
  aimPick = null;
  freshPower = null;
  powerSlamEl.classList.remove('go');
  matchTurns = 0;
  matchBestChain = 0;
  matchBestCapture = 0;
  const { ThreeRenderer: Renderer } = await import('./render3d/ThreeRenderer');
  // Awaiting the chunk gives the player time to hit Back — bail rather than
  // mounting a board over whatever screen they moved on to.
  if (engine !== newEngine) return false;
  renderer = new Renderer(engine, colorOf, style);
  // The victory film's code, fetched while nothing much is happening.
  if (victoryEnabled()) window.setTimeout(() => void loadVictoryModule().catch(() => {}), 4000);
  await renderer.init(boardHost);
  renderer.onStats = (fps) => {
    fpsMeterEl.textContent = `${fps} FPS`;
  };
  fpsMeterEl.textContent = '';
  fpsMeterEl.classList.toggle('hidden', !getGraphics().showFps);
  renderer.resetVisual();
  // Keep the tiles-in animation either way, but a resumed match then adopts
  // the live position instead of starting from an empty lattice.
  if (opts.fromSnapshot) renderer.syncToEngine();
  renderPills();
  // Snapped, not eased: there is no previous turn to hand off from.
  syncBoardTurnColor(true);
  animating = false;
  matchStartedAt = Date.now();
  lastRated = null;
  renderWinRank();
  telemetry.event('match_start', {
    mode: modeKey,
    size: !onlineMode && customBoard && !activeBot && !dailyMode ? 'custom' : boardSizeKey,
    players: newEngine.players.length,
    online: onlineMode,
    // A bot match is neither a human match nor pass-and-play, and lumping it
    // in with either makes mode popularity meaningless.
    opponent: dailyMode ? 'daily' : onlineMode ? 'human' : activeBot ? 'bot' : 'local',
    resumed: opts.fromSnapshot === true,
  });

  exposeDebug();
  return true;
}

function exposeDebug() {
  if (import.meta.env.DEV) {
    // Getters, so the console sees the live match rather than whatever was
    // mounted when this ran (nothing, at boot).
    (window as any).__debug = {
      get engine() {
        return engine;
      },
      get renderer() {
        return renderer;
      },
      get net() {
        return net;
      },
      get intro() {
        return intro;
      },
      sfx,
      haptics,
      nova,
      commentator,
      onCellTapLocal,
      onCellTapOnline,
      onCellTapLesson,
      armPower,
      renderPowerBar,
    };
  }
}

async function onCellTapLocal(row: number, col: number) {
  if (!engine || !renderer || animating) return;
  if (aimingPower) {
    onAimTap(row, col);
    return;
  }
  if (!engine.canPlay(row, col)) return;
  animating = true;
  sfx.unlock();
  await applyAndAnimateMove(row, col);
}

/**
 * Whether a cell is worth lighting under the cursor.
 *
 * Not simply "is this a legal move": during the AI's or a bot's turn the board
 * is not yours to act on, and a cell that lifts when you cannot use it is a
 * promise the game does not keep.
 */
function localHoverTest(row: number, col: number): boolean {
  if (!engine || animating || engine.gameOver) return false;
  if (aimingPower) return engine.canUsePower(aimingPower, row, col);
  const current = engine.currentPlayer().id;
  if (activeBot && current !== 0) return false;
  if (GAME_MODES[modeKey].solo && current === AI_PLAYER_ID) return false;
  return engine.canPlay(row, col);
}

/** Online, the same idea: only on your own turn. */
function onlineHoverTest(row: number, col: number): boolean {
  if (!engine || animating || engine.gameOver) return false;
  if (engine.currentPlayer().id !== myPlayerId) return false;
  if (aimingPower) return engine.canUsePower(aimingPower, row, col);
  return engine.canPlay(row, col);
}

async function onCellTapOnline(row: number, col: number) {
  if (!engine || !renderer || animating || !net) return;
  if (engine.currentPlayer().id !== myPlayerId) return;
  if (aimingPower) {
    onAimTap(row, col);
    return;
  }
  if (!engine.canPlay(row, col)) return;
  sfx.unlock();
  // The lock is only taken once the move is genuinely on the wire. Taking it
  // first would leave a player who tapped during a blip unable to move at all,
  // even after the connection came back — the move that was supposed to
  // release the lock never reached the relay, so no broadcast ever returns.
  if (net.sendMove(row, col)) animating = true;
}

function applyAndAnimateMove(row: number, col: number): Promise<MoveResult | null> {
  return runTurn(() => engine!.applyMove(row, col));
}

/** A power, played and shown exactly like a move: it is the turn. */
function applyAndAnimatePower(power: PowerKey, row?: number, col?: number): Promise<MoveResult | null> {
  return runTurn(() => (row === undefined || col === undefined ? engine!.usePower(power) : engine!.usePower(power, row, col)));
}

async function runTurn(apply: () => MoveResult): Promise<MoveResult | null> {
  if (!engine || !renderer) return null;
  // The board is locked from the first orb to the last wave of the cascade,
  // whoever made the move. Callers used to take this lock themselves, and the
  // one that did not — a move arriving from the other player online — left
  // the board open: the engine already says it is your turn the instant their
  // move is applied, so you could fire your own reaction into the middle of
  // theirs. Released below once the cascade has finished playing.
  animating = true;
  stopTurnClock();
  commentator.disarmIdle();
  const mover = engine.currentPlayer().id;
  endAiming();
  const result = apply();
  const myGeneration = soundGeneration;
  winOrigin = result.gameOver ? reactionEnd(result.events) : null;
  if (!result.events.length) {
    // Not a legal power any more (a stale tap): nothing happened.
    animating = false;
    renderPills();
    return null;
  }

  matchTurns++;
  matchBestChain = Math.max(matchBestChain, result.chain);
  matchBestCapture = Math.max(matchBestCapture, result.captured);
  if (mover === localSeatId() && !dailyMode && !lessonMode) stats.recordChain(result.chain, result.captured);

  // The engine resolves the whole cascade synchronously, but the board
  // animates it wave by wave — so "who won" and "what the board visibly
  // shows" can briefly disagree mid-cascade. Reveal the winner at the exact
  // wave where the board actually matches that outcome (the loser's last
  // orb has visibly disappeared), not a frame before and not by waiting for
  // any further self-only cascading the winner's own cells keep doing.
  let winShown = false;
  const showWinIfBoardMatches = () => {
    if (myGeneration !== soundGeneration) return; // player has left this game
    if (dailyMode || lessonMode) return; // a puzzle try is scored, not won; a lesson is neither
    if (winShown || !result.gameOver || result.winner === null || !engine || !renderer) return;
    // In Team Battle the payoff is the losing *side* being gone, so wait for
    // the last orb of the other team rather than of a single player.
    const winningTeam = engine.teamOf(result.winner);
    const stillHasEnemyOrbs = engine.players.some((p) => {
      const opposed = engine!.isTeamGame ? engine!.teamOf(p.id) !== winningTeam : p.id !== result.winner;
      return opposed && renderer!.getPlayerOrbCount(p.id) > 0;
    });
    if (!stillHasEnemyOrbs) {
      winShown = true;
      showWin(result.winner);
    }
  };

  let settleCascade = () => {};
  if (result.gameOver) winCascade = new Promise<void>((r) => (settleCascade = r));

  const playPromise = renderer
    .playEvents(
      result.events,
      (ev: MoveEvent) => {
        if (myGeneration !== soundGeneration) return; // player has left this game
        // A move that bursts has no landing to hear; the blast is its sound.
        if (ev.type === 'place' && result.chain === 0) {
          sfx.place(ev.orbs / Math.max(1, engine?.criticalMass(ev.row, ev.col) ?? 4));
          haptics.place();
        }
        if (ev.type === 'usePower') slamPower(ev.power, ev.player);
        else if (ev.type === 'power') announcePowerEarned(ev.player, ev.power);
        else if (ev.type === 'skip') {
          const who = engine?.players.find((p) => p.id === ev.player);
          sfx.turnSkipped();
          showBoardToast(`${who?.name ?? 'A player'} loses a turn`, POWERS.timewarp.color);
        }
      },
      (depth, _cells, captured) => {
        if (myGeneration !== soundGeneration) return;
        if (captured > 0) sfx.capture();
        showChain(depth, mover);
        showWinIfBoardMatches();
      },
      (wave, cells) => {
        if (myGeneration !== soundGeneration) return;
        sfx.explode(1, wave, cells);
        haptics.explode(wave);
      }
    )
    .catch((err) => {
      console.error('Board animation error (continuing anyway):', err);
    });

  await playPromise;
  settleCascade();
  if (myGeneration !== soundGeneration) return null; // player has left this game
  if (dailyMode) return result;
  if (lessonMode) {
    // The lesson script decides what happens next; just leave the board ready.
    renderPills();
    syncBoardTurnColor();
    animating = false;
    return result;
  }

  // The winning reaction does not stop because the match did: it rolls on from
  // the very next wave, under the result card.
  if (result.gameOver && result.winner !== null && finaleGeneration !== myGeneration)
    startAfterglow(mover, result.chain, myGeneration);

  // Safety net: if the board somehow never reported a matching state
  // mid-cascade (shouldn't happen for a real win), show it once everything
  // has settled rather than leave the player without a win screen.
  showWinIfBoardMatches();

  for (const ev of result.events) {
    if (ev.type === 'eliminate') {
      sfx.eliminate();
      haptics.eliminate();
      const out = engine?.players.find((p) => p.id === ev.player);
      // A knock-out in a three-plus player game is a moment; in a duel it is
      // the win itself, which the result card announces instead.
      if (out && (engine?.players.length ?? 0) > 2 && !result.gameOver) {
        showBoardToast(`${out.name} eliminated`, colorOf(out.id).css);
      }
    }
  }

  if (commentator.active && engine) commentator.afterMove(engine, mover, result);

  renderPills();
  // Deliberately here and not when the engine advanced the turn: the engine
  // resolves the whole move up front, so tinting then would hand the board to
  // the next player while the current player's cascade was still going off.
  syncBoardTurnColor();

  if (!result.gameOver) {
    sfx.turnChange();
    animating = false;
    startTurnClock();
    showNetClock();
    maybeRunAiTurn();
    if (commentator.active && engine && engine.currentPlayer().id !== AI_PLAYER_ID) commentator.armIdle();
  }
  return result;
}

/** What the result card says depends on whether this ended a game, a series,
 *  or a Survival run. */
function resultPresentation(winnerId: number) {
  const mode = GAME_MODES[modeKey];
  const winnerName = engine!.players.find((p) => p.id === winnerId)!.name;

  if (!onlineMode && mode.solo) {
    const cleared = winnerId !== AI_PLAYER_ID;
    return {
      eyebrow: cleared ? `round ${survivalRound} cleared` : 'run ended',
      name: cleared ? `Round ${survivalRound}` : 'The system',
      verb: cleared ? 'cleared' : `took round ${survivalRound}`,
      action: cleared ? `Round ${survivalRound + 1}` : 'Restart run',
    };
  }

  if (!onlineMode && mode.seriesLength > 1) {
    const score = engine!.players
      .map((p) => seriesScore.get(p.id) ?? 0)
      .join('–');
    if (seriesDecided()) {
      return {
        eyebrow: 'series complete',
        name: winnerName,
        verb: `takes the series ${score}`,
        action: 'New series',
      };
    }
    return {
      eyebrow: `game ${seriesGame} · first to ${seriesTarget()} · ${score}`,
      name: winnerName,
      verb: `wins game ${seriesGame}`,
      action: 'Next game',
    };
  }

  if (onlineMode && netSeries) {
    if (netSeries.champion !== null) {
      const name = net?.players.find((p) => p.id === netSeries!.champion)?.name ?? winnerName;
      const won = netSeries.score.find(([id]) => id === netSeries!.champion)?.[1] ?? 0;
      return {
        eyebrow: 'tournament over',
        name,
        // Short of the target only when everyone else has gone.
        verb: won >= netSeries.winsNeeded ? 'wins the tournament' : 'wins: everyone else left',
        action: 'New tournament',
      };
    }
    return {
      eyebrow: `game ${netSeries.game} · first to ${netSeries.winsNeeded}`,
      name: winnerName,
      verb: `wins game ${netSeries.game}`,
      action: 'Next game',
    };
  }

  if (engine!.isTeamGame) {
    const team = engine!.teamOf(winnerId) ?? 0;
    return { eyebrow: 'reaction complete', name: TEAM_NAMES[team], verb: 'wins', action: 'Run again' };
  }

  return { eyebrow: 'reaction complete', name: winnerName, verb: 'wins', action: 'Run again' };
}

function showWin(winnerId: number) {
  // The blast-and-celebration cinematic, or the card straight over the board.
  let cine = victoryEnabled();
  let afterBoard: (() => void) | null = null;
  if (commentator.active) {
    commentator.end();
    const won = winnerId !== AI_PLAYER_ID;
    novaLastResult = won ? 'won' : 'lost';
    novaGames++;
    try {
      localStorage.setItem(NOVA_GAMES_KEY, String(novaGames));
    } catch {
      /* storage unavailable */
    }
    winNovaEl.classList.remove('hidden');
    nova.attach(winNovaEl);
    const textEl = winNovaEl.querySelector<HTMLElement>('.nova-text');
    if (textEl) textEl.textContent = '';
    const sayResult = () => void nova.say(won ? 'player_win' : 'cpu_win', { priority: 3, persist: true });
    // Over a nuclear blast she would not be heard: she speaks once the card is up.
    if (cine) afterBoard = () => window.setTimeout(sayResult, 400);
    else window.setTimeout(sayResult, 500);
  } else {
    winNovaEl.classList.add('hidden');
  }
  if (!engine) return;
  stopTurnClock();
  hideChain();
  // With the cinematic the fanfare waits for the winner to land.
  if (!cine) {
    sfx.win();
    haptics.win();
  }
  const theme = colorOf(winnerId);
  // The board settles on the winner at the moment the win is revealed, rather
  // than waiting for the rest of the cascade to finish animating.
  renderer?.setTurnColor(theme.base);
  const origin = winOrigin;
  winOrigin = null;
  if (!reducedMotion()) renderer?.celebrate(winnerId, origin ?? undefined);

  // Series bookkeeping has to land before the card is composed, so the score
  // it prints includes the game that just finished.
  const mode = GAME_MODES[modeKey];
  if (!onlineMode && mode.seriesLength > 1) {
    seriesScore.set(winnerId, (seriesScore.get(winnerId) ?? 0) + 1);
  }

  // The card needs the score that includes this game.
  applySeries();
  // Mid-tournament the server starts the next game on its own clock, about
  // ten seconds on: no time for the blast. The card comes straight up.
  if (cine && onlineMode && netSeries && netSeries.champion === null) {
    cine = false;
    sfx.win();
    haptics.win();
    const later = afterBoard;
    afterBoard = null;
    if (later) window.setTimeout(later, 500);
  }
  lastWinnerId = winnerId;
  const view = resultPresentation(winnerId);
  winEyebrowEl.textContent = view.eyebrow;
  winNameEl.textContent = view.name;
  winVerbEl.textContent = view.verb;
  // One value drives the name, its glow and the rule under the head.
  winCardEl.style.setProperty('--win-color', theme.css);
  winCardEl.style.setProperty('--win-glow', `${theme.css}3d`);
  winCardEl.style.setProperty('--win-line', `${theme.css}40`);
  playAgainBtn.textContent = view.action;

  // A Survival round is one step of a run, not a match in its own right — only
  // record it against the profile when the run actually ends.
  const isSurvivalStep = !onlineMode && mode.solo && winnerId !== AI_PLAYER_ID;
  if (!isSurvivalStep) stats.recordMatch(winnerId === localSeatId());
  if (!onlineMode && mode.solo && winnerId !== AI_PLAYER_ID) survivalRound++;

  const metrics: [string, string][] = [
    [`×${matchBestChain}`, 'top chain'],
    [String(matchTurns), 'turns'],
    [String(matchBestCapture), 'best capture'],
  ];
  winMetricsEl.innerHTML = metrics
    .map(([v, k]) => `<div class="win-metric"><span class="mv">${v}</span><span class="mk">${k}</span></div>`)
    .join('');

  const standings = engine.players
    .map((p) => ({ ...p, orbs: countOrbs(p.id) }))
    .sort((a, b) => (b.id === winnerId ? 1 : 0) - (a.id === winnerId ? 1 : 0) || b.orbs - a.orbs);
  const faces = playerFaces();
  winLeaderboardEl.innerHTML = standings
    .map((p, i) => {
      const t = colorOf(p.id);
      const wins = netSeries?.score.find(([id]) => id === p.id)?.[1];
      const status =
        onlineMode && wins !== undefined ? `${wins} ${wins === 1 ? 'win' : 'wins'}` : p.isAlive ? `${p.orbs}` : 'out';
      const teamTag = engine!.isTeamGame ? ` <span class="pteam">${TEAM_NAMES[p.team ?? 0].slice(-1)}</span>` : '';
      return `<div class="leaderboard-row${p.id === winnerId ? ' winner' : ''}">
        <span class="rank">${String(i + 1).padStart(2, '0')}</span>
        <span class="lb-face" style="--pc:${t.css}">${faces.get(p.id) ?? ''}</span>
        <span class="dot" style="background:${t.css};box-shadow:0 0 7px ${t.css}"></span>
        <span class="name">${escapeHtml(p.name)}${teamTag}</span>
        <span class="score">${status}</span>
      </div>`;
    })
    .join('');

  // The banner is otherwise only drawn at kick-off, which would leave it
  // showing the pre-game score next to a card announcing the new one.
  renderMatchBanner();

  telemetry.event('match_end', {
    mode: modeKey,
    online: onlineMode,
    seconds: matchStartedAt ? Math.round((Date.now() - matchStartedAt) / 1000) : undefined,
    turns: matchTurns,
    bestChain: matchBestChain,
    won: winnerId === localSeatId(),
  });
  matchStartedAt = 0;

  const generation = soundGeneration;
  if (cine) {
    // One step of something longer (a series game, a Survival round) gets the
    // cut that opens at the detonation; the end of a match gets all of it.
    const short = isSurvivalStep || (!onlineMode && mode.seriesLength > 1 && !seriesDecided());
    const keys = playerFaceKeys();
    const winningTeam = engine.teamOf(winnerId);
    const winnerIds = engine.isTeamGame
      ? engine.players.filter((p) => engine!.teamOf(p.id) === winningTeam).map((p) => p.id)
      : [winnerId];
    void playVictory({
      generation,
      winnerId,
      short,
      color: theme.base,
      css: theme.css,
      view,
      winners: winnerIds.map((id) => ({
        key: keys.get(id) ?? DEFAULT_AVATAR,
        name: engine!.players.find((p) => p.id === id)?.name ?? '',
        css: colorOf(id).css,
      })),
      afterBoard,
      origin,
    });
    return;
  }
  launchTraces(theme.css);
  setTimeout(() => {
    if (generation !== soundGeneration) return;
    showOverlay(screenWin);
  }, 450);
}

/** The finished game as a separate board, for showing things on. */
function copyOfGame(): GameEngine | null {
  if (!engine) return null;
  const copy = new GameEngine({
    rows: engine.rows,
    cols: engine.cols,
    players: engine.players.map((p) => ({ ...p })),
    kinds: engine.kinds,
  });
  copy.loadSnapshot(JSON.parse(JSON.stringify(engine.getSnapshot())));
  return copy;
}

/** Full waves after the win before the reaction starts to burn out. */
const AFTERGLOW_WAVES = 8;

/**
 * Lets the winning cascade run on after the last enemy orb has fallen. The
 * result is already decided and shown at its own moment (the wave that took
 * that orb); this is only the reaction finishing as it naturally would. The
 * chain count stays at what the move really scored.
 */
function startAfterglow(mover: number, firstWave: number, generation: number) {
  const board = copyOfGame();
  if (!board || !renderer || dailyMode || lessonMode || reducedMotion()) return;
  const events = board.continueReaction(mover, firstWave, AFTERGLOW_WAVES);
  if (!events.length) return;
  // Once it has burned out the board is left still, as the match ended.
  void renderer
    .playEvents(events, undefined, undefined, (wave, cells) => {
      if (generation !== soundGeneration) return;
      // Quieter wave by wave, under the win fanfare.
      const k = wave - firstWave;
      sfx.explode(Math.max(0.2, 0.8 - k * 0.05), wave, cells);
      if (k < 4) haptics.explode(wave);
    })
    .catch(() => {});
}

/** Thin particle traces settling out of the reaction — the winner's emission
 *  colour plus a little of the rest of the spectrum, not party confetti. */
function launchTraces(winnerCss: string) {
  confettiLayer.innerHTML = '';
  const colors = [winnerCss, winnerCss, winnerCss, ...PLAYER_THEMES.map((t) => t.css)];
  for (let i = 0; i < 56; i++) {
    const piece = document.createElement('div');
    piece.className = 'confetti-piece';
    piece.style.height = `${10 + Math.random() * 26}px`;
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.background = colors[Math.floor(Math.random() * colors.length)];
    piece.style.opacity = String(0.35 + Math.random() * 0.5);
    piece.style.animationDuration = `${1.6 + Math.random() * 1.8}s`;
    piece.style.animationDelay = `${Math.random() * 0.7}s`;
    confettiLayer.appendChild(piece);
  }
}

// ---------- Online: create / join ----------
function randomName() {
  return randomPlayerName();
}


function showOnlineError(message: string) {
  // A search that failed is over; the error has to be visible, not under the sky.
  if (searchHud) dropIntro();
  onlineErrorEl.textContent = message;
  onlineErrorEl.classList.remove('hidden');
  onlineErrorEl.scrollIntoView({ block: 'nearest' });
}
function clearOnlineError() {
  onlineErrorEl.classList.add('hidden');
}

// ---------- Account, leaderboards, friends ----------
const accountStripEl = $('account-strip');
const accountOfflineEl = $('account-offline');
const boardTabs = $('board-tabs');
const boardRowsEl = $('board-rows');
const friendToolsEl = $('friend-tools');
const friendCodeInput = $<HTMLInputElement>('friend-code-input');
const friendMsgEl = $('friend-msg');
const myCodeEl = $('my-code');
let boardTab: 'world' | 'friends' = 'world';

/**
 * The rank card: emblem, tier, record, and how far through the tier you are.
 *
 * A rating on its own says nothing — "1043" is not information a player can
 * act on. The tier gives the number a meaning, the bar gives it a direction,
 * and the emblem gives it something to want.
 */
/**
 * Holds the rank card's space open while the account is being fetched.
 *
 * The card used to be `display: none` until the profile arrived, so it went
 * from outside the layout to inside it in a single frame — appearing all at
 * once and shoving every button below it down as it landed. Reserving the
 * height it is going to need, and showing the shape of what is coming, turns
 * that into something arriving rather than something interrupting.
 *
 * Called synchronously on entering the online screen, before the round trip,
 * because the whole point is to be there first.
 */
function showAccountSkeleton() {
  if (account.profile) return; // already have it — nothing to wait for
  accountOfflineEl.classList.add('hidden');
  accountStripEl.classList.remove('hidden');
  accountStripEl.classList.add('is-loading');
  accountStripEl.innerHTML =
    '<div class="skeleton deck-me-av"></div>' +
    '<div class="deck-me-meta">' +
    '<div class="skeleton skeleton-line w-70"></div>' +
    '<div class="skeleton skeleton-line w-90"></div>' +
    '</div>';
}

function renderAccountStrip() {
  const p = account.profile;
  // An empty panel reads as a missing feature rather than a missing server,
  // which is exactly the wrong conclusion for a player to draw.
  accountOfflineEl.classList.toggle('hidden', Boolean(p));
  if (!p) {
    accountStripEl.classList.remove('is-loading');
    accountStripEl.classList.add('hidden');
    return;
  }
  accountStripEl.classList.remove('hidden');
  // Dropping the skeleton class releases the reserved height and lets the real
  // card fade up in its place.
  accountStripEl.classList.remove('is-loading');
  accountStripEl.classList.add('is-in');

  const rank = rankFor(p.rating);
  if (!screenRanked.classList.contains('hidden')) renderRankedPage();

  // The deck's profile chip: who you are about to play as, and where you
  // stand. The full rank card (record, progress, friend code) lives on the
  // profile and standings pages; this is the at-a-glance version.
  accountStripEl.innerHTML =
    `<div class="deck-me-av">${avatarSvg(p.avatar || DEFAULT_AVATAR, 92)}</div>` +
    `<div class="deck-me-meta">` +
    `<div class="deck-me-who">` +
    `<span class="deck-me-name">${escapeHtml(p.name)}</span>` +
    `<button id="name-edit-btn" class="deck-edit" aria-controls="name-field" aria-label="Edit name">${ICON_EDIT}</button>` +
    `</div>` +
    `<div class="deck-me-rank" style="color:${rank.css}">${rankBadgeSvg(rank, 18)}<span>${rank.name} · ${p.rating} pts</span></div>` +
    `</div>`;

  // Rebuilt with the strip, so it is bound here rather than once at boot.
  document.getElementById('name-edit-btn')?.addEventListener('click', () => {
    sfx.buttonTap();
    setNameFieldOpen(true);
  });
}

/**
 * Shows or hides the name editor.
 *
 * Open when there is no name yet — that is the one moment it is the most
 * important thing on the screen — and closed afterwards, because a filled-in
 * form is clutter sitting where the rank card should be.
 */
function setNameFieldOpen(open: boolean) {
  nameFieldEl.classList.toggle('hidden', !open);
  if (open) {
    nameInput.focus();
    nameInput.select();
  }
}

/** Called when the player opens the online screen. Minting the account here
 *  rather than at boot means a purely local player never gets one. */
async function ensureAccount() {
  await account.ensure(nameInput.value.trim() || undefined);
  if (account.profile) {
    // The relay is the source of truth for the display name; keep the input in
    // step so a rename sticks rather than silently reverting on next join.
    nameInput.value = account.profile.name;
    // And keep the device's copy in step with it, so the two cannot drift into
    // disagreeing about who this player is.
    if (account.profile.name !== callsign) {
      callsign = account.profile.name;
      persistPrefs();
    }
  }
  renderAccountStrip();
  // Open only for someone who has never chosen a name — that one moment is
  // when the field is the most useful thing here. Everyone else gets the rank
  // card, and Edit if they want it back. `renderAccountStrip` has to run first:
  // with no account there is no strip, and hiding the field as well would leave
  // an offline player nothing at all.
  setNameFieldOpen(!account.profile || !callsign);
}

const rankHeroEl = $('rank-hero');
const rankLadderEl = $('rank-ladder');
const rankProgEl = $('rank-prog');
const rankCapEl = $('rank-track-cap');
const ranksWorldEl = $('ranks-world-n');

/** Set when the Ranks tab opens. The next render that has an account plays the
 *  entrance: the emblem lands, a shock ring goes out, the points count up, the
 *  bar fills and the tiers light up to yours. Switching World/Friends doesn't. */
let rankEnterPending = false;
/** What the hero last showed, so a re-render with nothing new is skipped
 *  rather than restarting the entrance halfway through. */
let rankHeroKey = '';
let rankEnterTimer = 0;
let rankCountRaf = 0;
/** The world board, kept for the World readout while Friends is showing. */
let worldRows: Awaited<ReturnType<typeof account.worldBoard>> | null = null;

/** The top of the Ranks page: your emblem on a stage, the tier in its own
 *  metal, the bar to the next tier, and all seven tiers on a track. */
function renderRankHero() {
  const me = account.profile;
  const rating = me?.rating ?? 0;
  const rank = rankFor(rating);
  const idx = RANKS.indexOf(rank);
  const next = RANKS[idx + 1] ?? null;
  const progress = rankProgress(rating);
  const enter = rankEnterPending && !!me;
  if (enter) rankEnterPending = false;
  const key = `${me?.id ?? '-'}|${rating}|${me?.wins ?? 0}|${me?.losses ?? 0}`;
  if (key === rankHeroKey && !enter) return;
  rankHeroKey = key;

  const [m0, m1, m2] = RANK_METAL[rank.key] ?? RANK_METAL.unranked;
  screenBoards.style.setProperty('--m0', m0);
  screenBoards.style.setProperty('--m1', m1);
  screenBoards.style.setProperty('--m2', m2);

  rankHeroEl.classList.toggle('is-off', !me);
  rankHeroEl.innerHTML =
    `<div class="rs-rings" aria-hidden="true"><i></i><i></i><i></i><b></b></div>` +
    `<div class="rs-emblem">${rankBadgeSvg(rank, 220)}</div>` +
    `<h2 class="rs-tier wordmark metal" data-text="${rank.name}">${rank.name}</h2>` +
    (me
      ? `<div class="rs-pts"><b id="rank-pts">${rating}</b> pts<i>·</i>${me.wins}W ${me.losses}L</div>`
      : `<p class="rs-note">Everyone starts Unranked. Play ranked matches online to climb; private rooms and the computer don't count.</p>`);

  rankProgEl.innerHTML = next
    ? `<span class="rp-end">${rankBadgeSvg(rank, 40)}</span>` +
      `<div class="rp-bar" role="progressbar" aria-label="Progress to ${next.name}" aria-valuemin="${rank.min}" aria-valuemax="${next.min}" aria-valuenow="${rating}"><s style="--p:${progress.toFixed(4)}"></s><u></u><u></u><u></u></div>` +
      `<span class="rp-end">${rankBadgeSvg(next, 40)}</span>` +
      `<div class="rp-lbl"><span>${rank.min} pts</span><span class="rp-to"><b style="color:${next.css}">${next.min - rating}</b> to ${next.name}</span><span>${next.min} pts</span></div>`
    : `<span class="rp-end">${rankBadgeSvg(rank, 40)}</span>` +
      `<div class="rp-bar" role="progressbar" aria-label="Top tier" aria-valuenow="${rating}"><s style="--p:1"></s><u></u><u></u><u></u></div>` +
      `<span class="rp-end">${rankBadgeSvg(rank, 40)}</span>` +
      `<div class="rp-lbl"><span>${rank.min} pts</span><span class="rp-to">Top tier · hold it</span><span>${rating} pts</span></div>`;

  rankLadderEl.innerHTML =
    `<span class="rt-line" aria-hidden="true"><s style="--f:${(idx / (RANKS.length - 1)).toFixed(4)}"></s></span>` +
    RANKS.map(
      (r, i) =>
        `<button type="button" class="rt-tier ${i === idx ? 'now' : i < idx ? 'done' : 'locked'}" data-tier="${i}" style="--i:${i}" aria-label="${r.name}, ${r.min} points and up">${rankBadgeSvg(r, 44)}</button>`,
    ).join('');
  setRankCap(idx);

  if (enter) playRankEnter(rating);
}

/** The line under the tier track: the chosen tier, its threshold, and where
 *  you stand against it. Defaults to your own tier; tapping another shows it. */
function setRankCap(i: number) {
  const rating = account.profile?.rating ?? 0;
  const idx = RANKS.indexOf(rankFor(rating));
  const r = RANKS[i];
  if (!r) return;
  rankLadderEl.querySelectorAll('.rt-tier').forEach((el, j) => el.classList.toggle('sel', j === i));
  const where = i === idx ? 'You are here' : i < idx ? 'Passed' : `${r.min - rating} pts away`;
  rankCapEl.innerHTML = `<b style="color:${r.css}">${r.name}</b><i>·</i><span>${r.min}+ pts</span><i>·</i><span>${where}</span>`;
}

rankLadderEl.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('.rt-tier');
  if (!btn) return;
  sfx.buttonTap();
  setRankCap(Number(btn.dataset.tier));
});

function playRankEnter(rating: number) {
  clearTimeout(rankEnterTimer);
  cancelAnimationFrame(rankCountRaf);
  screenBoards.classList.remove('rank-enter');
  if (reducedMotion()) return;
  void screenBoards.offsetWidth; // restart the CSS entrance
  screenBoards.classList.add('rank-enter');
  rankEnterTimer = window.setTimeout(() => screenBoards.classList.remove('rank-enter'), 2600);
  const el = document.getElementById('rank-pts');
  if (!el || rating <= 0) return;
  // The readout ticks up with the bar, so the number is earned on screen.
  const t0 = performance.now() + 450;
  const dur = 1000;
  el.textContent = '0';
  const step = (now: number) => {
    const k = Math.min(1, Math.max(0, (now - t0) / dur));
    el.textContent = String(Math.round(rating * (1 - Math.pow(1 - k, 3))));
    if (k < 1) rankCountRaf = requestAnimationFrame(step);
  };
  rankCountRaf = requestAnimationFrame(step);
}

/** World position, from the world board (the relay serves the top 100). */
function renderWorldPos() {
  const me = account.profile;
  if (!me || !worldRows) {
    ranksWorldEl.textContent = '—';
    return;
  }
  const i = worldRows.findIndex((r) => r.id === me.id);
  ranksWorldEl.innerHTML = i >= 0 ? `<em>#</em>${i + 1}` : me.rating > 0 && worldRows.length >= 100 ? '100+' : '—';
}

/** Friend code card: big, copyable, shareable. */
function renderFriendCard() {
  const me = account.profile;
  myCodeEl.classList.toggle('hidden', !me);
  if (!me) return;
  myCodeEl.innerHTML =
    `<div class="fc-label">Your friend code</div>` +
    `<div class="fc-code">${escapeHtml(me.friendCode)}</div>` +
    `<div class="fc-actions">` +
    `<button id="fc-copy" class="ghost-btn small-btn">Copy</button>` +
    `<button id="fc-share" class="primary-btn small-btn">Share</button>` +
    `</div>`;
  $('fc-copy').addEventListener('click', async () => {
    sfx.buttonTap();
    try {
      await navigator.clipboard.writeText(me.friendCode);
      $('fc-copy').textContent = 'Copied';
    } catch {
      $('fc-copy').textContent = 'Copy failed';
    }
    setTimeout(() => {
      const btn = document.getElementById('fc-copy');
      if (btn) btn.textContent = 'Copy';
    }, 1600);
  });
  $('fc-share').addEventListener('click', () => {
    sfx.buttonTap();
    void share({
      title: 'Add me on FISSILE',
      text: `Add me on FISSILE — my friend code is ${me.friendCode}. Let's see who sets off the bigger chain.`,
      url: PUBLIC_ORIGIN,
    });
  });
}

async function renderBoards() {
  boardRowsEl.innerHTML = '<div class="board-empty">Loading…</div>';
  friendToolsEl.classList.toggle('hidden', boardTab !== 'friends');
  const me = account.profile;
  renderRankHero();
  renderFriendCard();
  renderWorldPos();

  try {
    const tab = boardTab;
    const rows = tab === 'world' ? await account.worldBoard() : await account.friendsBoard();
    if (tab === 'world') {
      worldRows = rows;
      renderWorldPos();
    } else if (!worldRows) {
      void account
        .worldBoard()
        .then((r) => {
          worldRows = r;
          renderWorldPos();
        })
        .catch(() => {});
    }
    if (rows.length === 0) {
      boardRowsEl.innerHTML =
        tab === 'world'
          ? '<div class="board-empty">Nobody has earned ranked points yet. Ranked matches count towards the ladder; private rooms do not.</div>'
          : '<div class="board-empty">No friends yet. Share your code below, or add someone else’s.</div>';
      return;
    }
    const row = (r: (typeof rows)[number], pos: string, i: number, extra = '') => {
      const mine = me && r.id === me.id;
      const rank = rankFor(r.rating);
      return `<div class="board-row${mine ? ' me' : ''}${extra}" style="--i:${Math.min(i, 14)}">${mine ? '<span class="me-fade" aria-hidden="true"></span><span class="me-glass" aria-hidden="true"></span>' : ''}
          <span class="bpos">${pos}</span>
          <span class="bavatar">${avatarSvg(r.avatar || defaultAvatarFor(r.id), 34)}</span>
          <span class="bname">${escapeHtml(r.name)}${mine ? ' <i>you</i>' : ''}</span>
          <span class="bstat"><span class="brank" style="color:${rank.css}">${rank.name}</span> · ${r.wins}W · best ×${r.bestChain}</span>
          <span class="bbadge">${rankBadgeSvg(rank, 30)}</span>
          <span class="brating">${r.rating}</span>
        </div>`;
    };
    let html = rows.map((r, i) => row(r, String(i + 1), i, i < 3 ? ` podium p${i + 1}` : '')).join('');
    // Off the top 100, you still see your own line at the foot of the board.
    if (tab === 'world' && me && !rows.some((r) => r.id === me.id)) {
      html += row(
        { id: me.id, name: me.name, rating: me.rating, wins: me.wins, matches: me.matches, bestChain: me.bestChain, avatar: me.avatar },
        rows.length >= 100 && me.rating > 0 ? '100+' : '—',
        rows.length,
        ' pinned',
      );
    }
    boardRowsEl.innerHTML = html;
  } catch {
    boardRowsEl.innerHTML = '<div class="board-empty">Could not load standings.</div>';
  }
}

onSegmentPick(boardTabs, (el) => {
  boardTab = el.dataset.board === 'friends' ? 'friends' : 'world';
  void renderBoards();
});



$('friend-add-btn').addEventListener('click', async () => {
  sfx.buttonTap();
  const code = friendCodeInput.value.trim().toUpperCase();
  if (!code) {
    friendMsgEl.textContent = 'Enter a friend code.';
    return;
  }
  let res: Awaited<ReturnType<typeof account.addFriend>>;
  try {
    res = await account.addFriend(code);
  } catch (err) {
    friendMsgEl.textContent = err instanceof Error ? err.message : 'Could not add that friend.';
    return;
  }
  if (res.error) {
    friendMsgEl.textContent = res.error;
    return;
  }
  friendMsgEl.textContent = res.added ? `Added ${res.added.name}.` : 'Added.';
  friendCodeInput.value = '';
  void renderBoards();
});

/**
 * Saves the callsign in both places it has to live: on this device, so a
 * returning player is not handed a fresh random name, and on the relay, so the
 * ladder stops showing the old one. Silence is the enemy here — a name field
 * that saves invisibly is one people re-type every visit to be sure.
 */
async function saveCallsign(announce: boolean) {
  const raw = nameInput.value;
  if (!raw.trim()) {
    nameInput.value = callsign;
    return;
  }
  if (raw.trim().slice(0, MAX_CALLSIGN_LENGTH) === callsign && !announce) return;
  const result = await commitCallsign(raw);
  if (result.error || announce) flashNameNote(result.message);
}

/**
 * The save itself, shared by the Online field and the Profile rename. Returns
 * what happened in words the caller can show where the player is looking.
 */
async function commitCallsign(raw: string): Promise<{ ok: boolean; error: boolean; message: string }> {
  const name = raw.trim().slice(0, MAX_CALLSIGN_LENGTH);
  if (!name) return { ok: false, error: true, message: 'Type a name first.' };
  callsign = name;
  nameInput.value = name;
  persistPrefs();
  renderProfileStrip();

  if (!account.isSignedIn) {
    // No account yet — it will be minted under this name the first time the
    // player does something online.
    return { ok: true, error: false, message: 'Saved on this device.' };
  }
  try {
    await account.rename(name);
    renderAccountStrip();
    renderProfileStrip();
    return { ok: true, error: false, message: 'Saved.' };
  } catch (err) {
    // The local half already succeeded, so say what is actually true rather
    // than implying nothing was kept.
    return { ok: true, error: true, message: err instanceof Error ? err.message : 'Saved here, but the ladder could not be reached.' };
  }
}

let nameNoteTimer = 0;
function flashNameNote(message: string) {
  nameNoteEl.textContent = message;
  clearTimeout(nameNoteTimer);
  nameNoteTimer = window.setTimeout(() => {
    nameNoteEl.textContent = '';
  }, 2600);
}

nameSaveBtn.addEventListener('click', () => {
  sfx.buttonTap();
  void saveCallsign(true);
  // Saving is the end of the interaction, so the field gets out of the way.
  setNameFieldOpen(false);
});

// The ranked flow is its own screen. It has one decision, one action, and a
// live searching state that wants the room — as a panel it was permanently the
// tallest thing on the hub.
$('open-ranked-btn').addEventListener('click', () => {
  sfx.unlock();
  sfx.buttonTap();
  clearOnlineError();
  setQuickSearching(false);
  hideQuickFallback();
  renderRankedPage();
  showScreen(screenRanked);
  void renderPresence();
});

// The searching counts stay live while the ranked screen is open.
let presenceTimer = 0;
setInterval(() => {
  if (screenRanked.classList.contains('hidden') || document.hidden) return;
  if (++presenceTimer % 2 === 0) void renderPresence();
}, 6000);

$('ranked-back-btn').addEventListener('click', () => {
  sfx.buttonTap();
  // Leaving the screen abandons the search rather than leaving it running
  // invisibly, which would drop the player into a match from a screen they
  // had walked away from.
  if (quickMatchPending || queuedCode) void cancelQuickMatch();
  showScreen(screenOnline);
});

// Blurring the field saves too — the button is reassurance, not the only way.
nameInput.addEventListener('change', () => void saveCallsign(false));

nameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    nameInput.blur();
    void saveCallsign(true);
  }
});

// ---------- Quick match ----------
let quickMode: GameModeKey = DEFAULT_MODE;
let quickBoardSize: BoardSizeKey | 'auto' = 'auto';
let quickPlayers: RankedPlayers = 2;
const quickPlayersGroup = $('quick-players-group');
const quickPointsEl = $('quick-points');
const RANKED_KEY = 'cr-ranked-prefs';
const RANKED_MODE_NOTES: Record<RankedMode, string> = {
  classic: 'Pure chains',
  power: 'Engineered board',
  blitz: '5 s a turn',
  chaos: 'Powers on',
};
/** Ranked mode cards in the order a player climbs through them. */
const RANKED_ORDER: RankedMode[] = ['classic', 'blitz', 'chaos', 'power'];
/** Searchers per lobby size, from the last presence check. */
let rankedSearching: Record<string, number> = {};

try {
  const raw = JSON.parse(localStorage.getItem(RANKED_KEY) || '{}') as { players?: unknown; mode?: unknown; size?: unknown };
  if (isRankedPlayers(raw.players)) quickPlayers = raw.players;
  if (isRankedMode(raw.mode)) quickMode = raw.mode;
  if (raw.size === 'auto' || raw.size === 'small' || raw.size === 'medium' || raw.size === 'large') quickBoardSize = raw.size;
} catch {
  /* first visit */
}

function saveRankedPrefs() {
  try {
    localStorage.setItem(RANKED_KEY, JSON.stringify({ players: quickPlayers, mode: quickMode, size: quickBoardSize }));
  } catch {
    /* private mode */
  }
}

/** The board a lobby this size really gets: the relay never gives five or
 *  more players the small board, and seven or more always play the large. */
function rankedBoardFor(players: number, size: BoardSizeKey | 'auto'): BoardSizeKey | 'auto' {
  if (players >= 7) return 'large';
  if (players >= 5 && size === 'small') return 'medium';
  return size;
}

function rankedMode(): RankedMode {
  return isRankedMode(quickMode) ? quickMode : 'classic';
}

const ICON_FLAME =
  '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M13.2 1.5c.4 3-1 4.7-2.5 6.4C9.3 9.5 7.8 11.2 8.4 14c-1.3-.6-2.1-1.9-2.2-3.4C4.8 12.3 4 14.3 4 16.2 4 20.4 7.6 23 12 23s8-2.6 8-6.8c0-3-1.6-5.2-3.3-7.2-.3 1.4-1 2.4-2 2.9.6-3.9-.3-7.4-1.5-10.4Zm-1 12.7c.2 1.7 2.6 2.4 2.6 4.7 0 1.6-1.3 2.8-2.8 2.8s-2.8-1.1-2.8-2.6c0-2 1.9-2.8 3-4.9Z"/></svg>';

/** Your rank: emblem, tier and division in its metal, points, the bar to the
 *  next division, record and win streak. */
function renderRkCard() {
  const el = document.getElementById('rk-card');
  if (!el) return;
  const me = account.profile;
  const rating = me?.rating ?? 0;
  const step = rankStep(rating);
  const [m0, m1, m2] = RANK_METAL[step.rank.key] ?? RANK_METAL.unranked;
  el.style.setProperty('--m0', m0);
  el.style.setProperty('--m1', m1);
  el.style.setProperty('--m2', m2);
  const streak = me?.streak ?? 0;
  const games = me ? me.wins + me.losses : 0;
  const winRate = games ? Math.round((me!.wins / games) * 100) : 0;
  el.classList.toggle('is-off', !me);
  el.innerHTML =
    `<div class="rk-emblem">${rankBadgeSvg(step.rank, 104)}${step.division ? `<span class="rk-div">${step.division}</span>` : ''}</div>` +
    `<div class="rk-info">` +
    `<span class="rk-k">Your rank</span>` +
    `<b class="rk-tier">${step.label}</b>` +
    `<span class="rk-pts"><b>${rating}</b> pts${me ? `<i>·</i>${me.wins}W ${me.losses}L<i>·</i>${winRate}%` : ''}</span>` +
    `<div class="rk-bar" role="progressbar" aria-label="Progress to ${step.nextLabel ?? 'the top'}" aria-valuemin="${step.min}" aria-valuemax="${step.nextAt ?? rating}" aria-valuenow="${rating}"><s style="--p:${step.progress.toFixed(4)}"></s></div>` +
    `<span class="rk-next">${step.nextAt !== null ? `<b>${step.nextAt - rating}</b> to ${step.nextLabel}` : 'Top tier. Hold it.'}</span>` +
    `</div>` +
    (streak > 0
      ? `<span class="rk-streak" title="Win streak">${ICON_FLAME}${streak}<small>+${streakBonus(streak)}</small></span>`
      : '');
}

/** Lobby sizes: a key for each, what winning it pays in this mode, and how
 *  many are searching for it right now. */
function renderRkLobby() {
  const mode = rankedMode();
  quickPlayersGroup.innerHTML = RANKED_PLAYER_COUNTS.map((n) => {
    const win = pointsFor(n, 1, false, mode, account.profile?.streak ?? 0);
    const searching = rankedSearching[String(n)] ?? 0;
    return (
      `<button type="button" class="rk-n${n === quickPlayers ? ' active' : ''}" data-players="${n}" aria-pressed="${n === quickPlayers}" aria-label="${n === 2 ? 'One versus one' : `${n} players`}, win ${win} points">` +
      `<b>${n === 2 ? '1v1' : n}</b><small>+${win}</small>` +
      (searching > 0 ? `<i class="rk-srch" title="${searching} searching">${searching}</i>` : '') +
      `</button>`
    );
  }).join('');
  const note = document.getElementById('rk-lobby-note');
  if (note) {
    note.textContent =
      quickPlayers === 2
        ? 'Head to head. Win and you take the points.'
        : `A ${quickPlayers}-player free-for-all. The top ${PLACE_POINTS[quickPlayers].filter((v) => v > 0).length} gain points; the bigger the lobby, the bigger the win.`;
  }
}

/** The four ranked modes, each carrying its multiplier. */
function renderRkModes() {
  quickModeGroup.innerHTML = '';
  for (const key of RANKED_ORDER) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cpu-mode rk-mode${key === quickMode ? ' active' : ''}`;
    btn.dataset.mode = key;
    btn.setAttribute('aria-pressed', String(key === quickMode));
    btn.innerHTML =
      modeTileHtml(key, RANKED_MODE_NOTES[key], `<span class="rk-mult${MODE_MULTIPLIER[key] > 1 ? ' up' : ''}">×${MODE_MULTIPLIER[key].toFixed(1)}</span>`);
    btn.addEventListener('click', () => {
      sfx.unlock();
      sfx.buttonTap();
      if (key !== quickMode) selectQuickMode(key);
    });
    quickModeGroup.appendChild(btn);
  }
}

/** What every finish is worth in exactly this lobby and mode, your streak
 *  included, so nothing about the result is a surprise. */
function renderQuickPoints() {
  const mode = rankedMode();
  const streak = account.profile?.streak ?? 0;
  const table = PLACE_POINTS[quickPlayers];
  quickPointsEl.style.setProperty('--cols', String(Math.min(5, table.length + 1)));
  quickPointsEl.innerHTML =
    table
      .map((_, i) => {
        const pts = pointsFor(quickPlayers, i + 1, false, mode, streak);
        const base = basePoints(quickPlayers, i + 1);
        return `<span class="pt ${pts > 0 ? 'up' : pts < 0 ? 'down' : 'even'}${i === 0 ? ' top' : ''}"><b>${ordinal(i + 1)}</b>${pts > 0 ? '+' : ''}${pts}${pts > 0 && pts !== base ? `<s>${base}</s>` : ''}</span>`;
      })
      .join('') + `<span class="pt down left"><b>Leave</b>${leavePenalty(quickPlayers)}</span>`;
  const note = document.getElementById('rk-reward-note');
  if (note) {
    const parts = [];
    if (MODE_MULTIPLIER[mode] > 1) parts.push(`<b>${GAME_MODES[mode].name} ×${MODE_MULTIPLIER[mode].toFixed(1)}</b> on every gain`);
    else parts.push('Classic pays the base points');
    if (streak > 0) parts.push(`<b>${ICON_FLAME} ${streak} streak</b> +${streakBonus(streak)} on your next gain`);
    else parts.push('Win in a row to build a streak bonus, up to +25');
    parts.push('losses are never multiplied');
    note.innerHTML = parts.join('<i>·</i>');
  }
}

/** Board sizes this lobby can actually get. */
function renderRkBoard() {
  quickSizeGroup.querySelectorAll<HTMLButtonElement>('.segment').forEach((b) => {
    const size = b.dataset.size as BoardSizeKey | 'auto';
    const forced = quickPlayers >= 7;
    const allowed = forced ? size === 'large' : rankedBoardFor(quickPlayers, size) === size || size === 'auto';
    b.disabled = !allowed;
    b.classList.toggle('active', forced ? size === 'large' : size === rankedBoardFor(quickPlayers, quickBoardSize));
  });
}

function renderRankedPage() {
  renderRkCard();
  renderRkLobby();
  renderRkModes();
  renderQuickPoints();
  renderRkBoard();
  renderQuickPreview();
  const win = pointsFor(quickPlayers, 1, false, rankedMode(), account.profile?.streak ?? 0);
  $('rk-go-sub').textContent = `${quickPlayers === 2 ? '1v1' : `${quickPlayers} players`} · ${GAME_MODES[quickMode].name} · win +${win}`;
  $('rk-foot').textContent = `Ranked rooms are private: you meet players searching the same lobby size and mode. Auto takes any board, so you match faster. Leaving or missing three turns costs ${-leavePenalty(quickPlayers)} points.`;
}

quickPlayersGroup.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('.rk-n');
  if (!btn) return;
  sfx.unlock();
  sfx.buttonTap();
  const n = Number(btn.dataset.players);
  if (!isRankedPlayers(n) || n === quickPlayers) return;
  quickPlayers = n;
  saveRankedPrefs();
  renderRankedPage();
});
/** The room code we parked in the matchmaker queue, if we are still waiting. */
let queuedCode: string | null = null;

function setQuickSearching(searching: boolean, text = quickPlayers === 2 ? 'Searching for an opponent…' : `Searching for ${quickPlayers - 1} opponents…`) {
  quickStatusEl.classList.toggle('hidden', !searching);
  quickStatusText.textContent = text;
  quickMatchBtn.toggleAttribute('disabled', searching);
  syncSearchHud();
}

async function startQuickMatch() {
  sfx.unlock();
  sfx.buttonTap();
  clearOnlineError();
  hideQuickFallback();
  if (net) disconnectNet();
  setQuickSearching(true);
  const searchIntro = startSearchIntro();

  const client = new NetClient();
  wireNetHandlers(client);
  net = client;
  try {
    const { code, waiting, boardSize } = await NetClient.quickMatch(
      quickMode,
      quickBoardSize,
      account.credentials?.id,
      quickPlayers
    );
    queuedCode = waiting ? code : null;
    rankedMatch = true;
    // Ranked rooms are private: the queue is the only way in, so nobody can
    // walk into one from the public list.
    await client.connect(code, nameInput.value.trim() || randomName());
    // The relay holds the match until every player's bomb is falling.
    void sayReadyWhenFalling(client, searchIntro);
    if (waiting) {
      // We are the room now. The relay starts it once it has its players.
      lobbyMode = quickMode;
      lobbyBoardSize = boardSize === 'small' || boardSize === 'large' ? boardSize : 'medium';
      selectLobbyMode(quickMode);
      quickMatchPending = true;
      // Deliberately *not* the lobby. A room is created behind the scenes so
      // an opponent has somewhere to be matched into, but showing it would put
      // the player in a one-person lobby with a Start button — which reads as
      // "set up a game" when what they asked for was to be matched. The honest
      // state is still searching, so that is what stays on screen.
      setQuickSearching(true);
      // A practice bot only makes sense in place of one opponent.
      if (quickPlayers === 2) startBotFallbackTimer();
    } else {
      // Somebody was already waiting — we joined their room and the host's
      // client starts it as soon as it sees us. Still no lobby: the game is
      // about to begin on its own.
      quickMatchPending = true;
      setQuickSearching(true, quickPlayers === 2 ? 'Opponent found — starting…' : 'Joined a group — waiting for the rest…');
      // The room we were handed can be one whose owner has just gone, in which
      // case nothing will ever start it: the offer still comes, and a live
      // opponent starting the match cancels it first.
      if (quickPlayers === 2) startBotFallbackTimer();
    }
    exposeDebug();
  } catch (err) {
    net = null;
    queuedCode = null;
    setQuickSearching(false);
    dropIntro();
    // The player pressed a button meaning "give me a game". Leaving them with
    // only an error is a dead end when a playable opponent is right there —
    // whether matchmaking is missing, down, or just unreachable from here.
    offerBotInstead(err instanceof Error ? err.message : 'Matchmaking failed.');
  }
}

/** Turns a matchmaking failure into a choice rather than a full stop. */
function offerBotInstead(reason: string) {
  const bot = pickBot(null);
  quickFallbackMsg.textContent = `${reason} You can still play ${bot.name}, or open a private room and share the code.`;
  quickFallbackBtn.textContent = `Play ${bot.name} (bot)`;
  quickFallbackBtn.onclick = () => {
    hideQuickFallback();
    void startBotMatch(bot);
  };
  quickFallbackEl.classList.remove('hidden');
}

function hideQuickFallback() {
  quickFallbackEl.classList.add('hidden');
}

/** How long to hold out for a person before offering the roster. Long enough
 *  that a real opponent who is mid-join still wins the race, short enough that
 *  waiting never feels like the game is broken. */
const BOT_FALLBACK_MS = 12000;
let botFallbackTimer: ReturnType<typeof setTimeout> | null = null;

function stopBotFallbackTimer() {
  if (botFallbackTimer) clearTimeout(botFallbackTimer);
  botFallbackTimer = null;
}

/** Nobody queued on these settings, so after a wait the player is offered a
 *  game instead of more waiting. They still choose — being dropped into a bot
 *  match you did not ask for is how a player ends up unsure whether the
 *  opponent they just beat was a person. */
function startBotFallbackTimer() {
  stopBotFallbackTimer();
  botFallbackTimer = setTimeout(() => {
    if (!quickMatchPending) return;
    const bot = pickBot(null);
    // Offered on the search, not in the lobby. A queued player now waits on the
    // online screen, so an offer rendered into the lobby would sit on a screen
    // nobody is looking at — a solo player would simply wait forever.
    quickFallbackMsg.textContent = `No one is queued on these settings yet. Keep waiting, or play ${bot.name} now.`;
    quickFallbackBtn.textContent = `Play ${bot.name} (bot)`;
    quickFallbackBtn.onclick = () => {
      stopBotFallbackTimer();
      if (queuedCode) void NetClient.cancelQuickMatch(queuedCode);
      queuedCode = null;
      // Cleared before disconnecting: the socket closing triggers a roster
      // render, and a stale pending flag would have it try to start a match
      // that is being abandoned.
      quickMatchPending = false;
      disconnectNet();
      hideQuickFallback();
      setQuickSearching(false);
      void startBotMatch(bot);
    };
    // The search stays running underneath: the offer is an alternative, not a
    // replacement, and a real opponent arriving still wins.
    quickFallbackEl.classList.remove('hidden');
    syncSearchHud();
  }, BOT_FALLBACK_MS);
}

async function cancelQuickMatch() {
  sfx.buttonTap();
  stopBotFallbackTimer();
  if (queuedCode) void NetClient.cancelQuickMatch(queuedCode);
  queuedCode = null;
  quickMatchPending = false;
  setQuickSearching(false);
  dropIntro();
}

quickMatchBtn.addEventListener('click', () => void startQuickMatch());
quickCancelBtn.addEventListener('click', () => void cancelQuickMatch());

onSegmentPick(quickSizeGroup, (el) => {
  quickBoardSize = el.dataset.size as BoardSizeKey | 'auto';
  saveRankedPrefs();
  renderRankedPage();
});

// ---------- Bot matches ----------
/** The opponent when the current game is against the roster, else null. */
let activeBot: Bot | null = null;

/* The roster used to be browsable here. It is not any more: picking your own
 * opponent off a list is not matchmaking, and a screen that leads with rows of
 * bots reads as a game with nobody in it. Quick match still falls back to one
 * — see offerBotInstead — because the alternative for a player who finds an
 * empty queue is nothing at all. It still *offers* rather than substituting
 * silently, so a win is never ambiguous about who it was against.
 */

async function renderPresence() {
  let live = '—';
  try {
    const p = await NetClient.presence();
    live = String(p.queued + p.inRooms);
    rankedSearching = p.searching ?? {};
    if (!screenRanked.classList.contains('hidden')) renderRkLobby();
  } catch {
    // Relay unreachable: say so rather than inventing a number.
    live = '—';
  }
  // The real count, allowed to read zero. Inflating it is worse than useless:
  // someone shown a busy lobby who then waits without a match learns the
  // number was invented and stops believing anything else on the screen.
  presenceStripEl.innerHTML =
    `<span class="dot-live"></span><span><span class="pv">${live}</span> online</span>`;
  $('online-presence-n').textContent = live;
}

/**
 * Starts a 1v1 against the roster. Runs entirely on this device — there is no
 * relay round trip and nothing is reported to the ladder, which is exactly why
 * a bot match can never move anyone's rating.
 */
async function startBotMatch(bot: Bot, opts: { size?: BoardSizeKey; mode?: GameModeKey } = {}) {
  sfx.unlock();
  sfx.buttonTap();
  if (net) disconnectNet();
  onlineMode = false;
  activeBot = bot;
  quickMatchPending = false;
  setQuickSearching(false);
  resetSeries();

  const pickedMode = opts.mode ?? quickMode;
  const size = opts.size ? boardDims(opts.size) : BOARD_SIZES[quickBoardSize === 'auto' ? 'medium' : quickBoardSize];
  const myTheme = themeForSeat(0, pickedMode);
  const botTheme = themeForSeat(1, pickedMode);
  const players: PlayerConfig[] = [
    {
      id: 0,
      name: account.profile?.name || nameInput.value.trim() || 'You',
      color: myTheme.base,
      colorLight: myTheme.light,
      isAlive: true,
    },
    { id: 1, name: bot.name, color: botTheme.base, colorLight: botTheme.light, isAlive: true },
  ];

  // Bot matches use the mode picked for quick match, so practising is
  // practising the thing you are about to queue for.
  modeKey = GAME_MODES[pickedMode].teams ? DEFAULT_MODE : pickedMode;
  const seed = randomSeed();
  const newEngine = new GameEngine({
    rows: size.rows,
    cols: size.cols,
    players,
    kinds: layoutForMode(modeKey, size.rows, size.cols, seed, 1, GAME_MODES[modeKey].powers === true),
    ...(GAME_MODES[modeKey].powers ? { powers: { seed } } : {}),
  });
  const mounted = await diveInto(
    { colors: [myTheme.base, botTheme.base], title: GAME_MODES[modeKey].name, sub: versusLine([players[0].name, bot.name]) },
    async () => {
      if (!(await mountGame(newEngine, orbStyle))) return false;
      renderer!.setCellTapHandler(onCellTapLocal);
      renderer!.setHoverTest(localHoverTest);
      renderMatchBanner();
      showScreen(screenGame);
      return true;
    }
  );
  // The bot waits for the reveal: its first move should not land under the flash.
  if (!mounted || engine !== newEngine) return;
  if (bot.id.startsWith('cpu-')) startNovaCommentary(Number(bot.id.slice(4)));
  maybeRunAiTurn();
}

// ---------- Public room browser ----------
async function refreshRooms() {
  roomsListEl.innerHTML = '<div class="rooms-empty">Loading…</div>';
  roomsLiveEl.textContent = '—';
  try {
    const rooms = await NetClient.listRooms();
    roomsLiveEl.textContent = String(rooms.length);
    if (rooms.length === 0) {
      roomsListEl.innerHTML =
        '<div class="rooms-empty">No open rooms right now. Start a quick match, or create a room and list it publicly.</div>';
      return;
    }
    roomsListEl.innerHTML = '';
    for (const room of rooms) {
      const row = document.createElement('button');
      row.className = 'room-row';
      const size = room.custom ?? BOARD_SIZES[room.boardSize];
      // rows×cols, matching how the board options are labelled everywhere else.
      const sizeLabel = size ? `${size.rows}×${size.cols}` : '';
      // The listing carries the host's name only, so the face is the same
      // name-derived crew member the board would give them.
      const face = avatarSvg(defaultAvatarFor(`name:${room.host}`), 68);
      // Clamped: one bad listing must not draw a meter wider than the row.
      const seatCount = Math.max(0, Math.min(ROOM_MAX_PLAYERS, room.maxPlayers | 0));
      const seats = Array.from({ length: seatCount }, (_, i) => `<b${i < room.players ? ' class="f"' : ''}></b>`).join('');
      row.innerHTML =
        `<span class="room-av">${face}</span>` +
        `<span class="room-tx">` +
        `<span class="rh">${escapeHtml(room.host)}</span>` +
        // Only the parts that exist: no dangling separator when a listing
        // carries no board size.
        `<span class="rm">${[escapeHtml(GAME_MODES[room.mode]?.name ?? room.mode), sizeLabel, `${room.players}/${room.maxPlayers}`].filter(Boolean).join(' · ')}</span>` +
        `</span>` +
        `<span class="room-seats" aria-label="${room.players} of ${room.maxPlayers} players">${seats}</span>` +
        `<span class="room-join">Join</span>`;
      row.addEventListener('click', () => void joinRoomByCode(room.code));
      roomsListEl.appendChild(row);
    }
  } catch (err) {
    // Says which of the two it is. "No rooms" and "can't ask about rooms" look
    // identical to a player otherwise, and only one of them is worth waiting out.
    const msg = err instanceof Error ? err.message : 'Could not load the room list.';
    roomsLiveEl.textContent = '—';
    roomsListEl.innerHTML = `<div class="rooms-empty">${escapeHtml(msg)} Quick match and private rooms still work.</div>`;
  }
}

roomsRefreshBtn.addEventListener('click', () => {
  sfx.buttonTap();
  void refreshRooms();
  void renderPresence();
});

$('play-online-btn').addEventListener('click', () => {
  sfx.buttonTap();
  goTab('online');
});

function setBusy(busy: boolean) {
  createRoomBtn.toggleAttribute('disabled', busy);
  joinRoomBtn.toggleAttribute('disabled', busy);
  joinRoomBtn.textContent = busy ? '…' : 'Join';
}

createRoomBtn.addEventListener('click', async () => {
  sfx.unlock();
  sfx.buttonTap();
  clearOnlineError();
  setBusy(true);
  const client = new NetClient();
  wireNetHandlers(client);
  try {
    const code = await client.createRoom();
    net = client;
    rankedMatch = false;
    await client.connect(code, nameInput.value.trim() || randomName());
    enterLobby();
    exposeDebug();
  } catch (err) {
    net = null;
    showOnlineError(err instanceof Error ? err.message : 'Could not create a room.');
  } finally {
    setBusy(false);
  }
});

/** Shared by the code box and by tapping a row in the public room list. */
async function joinRoomByCode(code: string) {
  sfx.unlock();
  sfx.buttonTap();
  clearOnlineError();
  code = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{5}$/.test(code)) {
    showOnlineError(code ? 'Room codes are 5 letters and numbers.' : 'Enter a room code.');
    return;
  }
  if (net) disconnectNet();
  setBusy(true);
  const client = new NetClient();
  wireNetHandlers(client);
  net = client;
  try {
    rankedMatch = false;
    await client.connect(code, nameInput.value.trim() || randomName());
    // A reclaimed seat sends `resume` right behind the handshake and puts the
    // player straight back on the board, so only show the lobby if that
    // didn't happen.
    if (!onlineMode) enterLobby();
    exposeDebug();
  } catch (err) {
    net = null;
    showOnlineError(err instanceof Error ? err.message : 'Could not join that room.');
  } finally {
    setBusy(false);
  }
}

joinRoomBtn.addEventListener('click', () => void joinRoomByCode(joinCodeInput.value));
joinCodeInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !joinRoomBtn.hasAttribute('disabled')) void joinRoomByCode(joinCodeInput.value);
});

/** Wired before `connect()` rather than after: a client reclaiming a seat gets
 *  its `resume` immediately behind the handshake, and there must be a handler
 *  in place to catch it. */
function wireNetHandlers(client: NetClient) {
  client.onPlayers = (players, hostId, isPublic) => {
    if (isPublic !== undefined) syncVisibilityControl(isPublic);
    renderLobby(players, hostId);
    // Nearby phones see how full the game is before they tap it.
    lanHost?.setBeacon({ players: players.filter((p) => p.connected).length });
    // The same roster message tells a live board who just dropped or returned.
    if (onlineMode && engine) {
      renderPills();
      renderMatchBanner();
    }
  };
  // Errors land where the player is looking: in the lobby under its Start
  // button, otherwise on the Online page.
  client.onError = (message) => {
    if (!screenLobby.classList.contains('hidden')) {
      lobbyStartHint.textContent = message;
      lobbyStartHint.classList.add('lobby-start-error');
      lobbyStartHint.classList.remove('hidden');
      return;
    }
    showOnlineError(message);
  };
  client.onGameStarted = (rows, cols, players, style, mode, seed, powers) => {
    lanHost?.setBeacon({ started: true, mode });
    startOnlineGame(rows, cols, players, style, mode, seed, powers);
  };
  client.onMove = (row, col) => queueRemoteMove(row, col);
  client.onPower = (_player, power, row, col) => queueRemotePower(power, row, col);
  client.onResume = (rows, cols, style, mode, snapshot) => {
    void resumeOnlineGame(rows, cols, style, mode, snapshot);
  };
  client.onTaunt = (from, emoji) => showTaunt(from, emoji);
  // Own messages are already shown on send, so echoing the broadcast back
  // would double every bubble the sender posts.
  client.onChat = (from, phrase) => {
    if (from !== myPlayerId) showChat(from, phrase);
  };
  client.onSay = (from, text) => receiveSay(from, text);
  // Mutes are per room; a new connection starts with a clean slate.
  mutedSeats.clear();
  client.onRematch = (votes, needed) => renderRematchState(votes, needed);
  client.onRoomScore = (score) => {
    roomScore = score;
    renderMatchBanner();
  };
  client.onSeries = receiveSeries;
  netSeries = null;
  pendingSeries = null;
  client.onDisconnect = () => {
    // Reaching here means the whole retry ladder was exhausted, not that a
    // single socket blipped.
    const wasInMatch = onlineMode && !!engine;
    const wasLocal = lanMode;
    const hostEnded = client.closedByHost;
    net = null;
    hideLobbyStatus();
    if (intentionalDisconnect) {
      intentionalDisconnect = false;
      return;
    }
    onlineMode = false;
    myPlayerId = -1;
    if (wasInMatch) leaveGameScreen();
    if (wasLocal) {
      stopLanHost();
      lanMode = false;
      openLocalPage();
      showLocalError(
        hostEnded
          ? 'The host ended the game.'
          : wasInMatch
          ? 'Lost the host. The game ended because their phone left the network or closed the app.'
          : 'Lost the host. Check you are still on the same Wi-Fi or hotspot.'
      );
      return;
    }
    showOnlineError(
      wasInMatch
        ? 'Could not get back into the match. Your seat is still held — rejoin with the same room code from this tab and you will be put back on the board.'
        : 'Lost connection to the room. Ask your friend for the code and try again.'
    );
    showScreen(screenOnline);
  };
  client.onTurnClock = (player, ms) => {
    netClock = { player, total: ms, deadline: performance.now() + ms };
    showNetClock();
  };
  client.onStrike = (player, count, limit) => {
    const who = engine?.players.find((p) => p.id === player);
    if (player === myPlayerId) {
      showBoardToast(
        count >= limit - 1
          ? `Out of time! Last chance: miss one more turn and you're out.`
          : `Out of time: a move was played for you (${count} of ${limit}).`,
        '#ffb454'
      );
      haptics.eliminate();
    } else if (who) {
      showBoardToast(`${who.name} ran out of time (${count}/${limit})`, colorOf(player).css);
    }
  };
  client.onForfeit = (player, reason) => queueForfeit(player, reason);
  client.onRated = (results) => {
    const mine = results.find((r) => r.player === myPlayerId);
    if (!mine) return;
    lastRated = { rating: mine.rating, delta: mine.delta, place: mine.place, left: mine.left };
    renderWinRank();
    // Re-read the profile so the panel behind the card agrees with the number
    // on it — wins and losses moved too, not just the rating. ensure() re-reads
    // an existing account rather than minting a second one.
    void account.ensure().then(renderAccountStrip);
  };
  client.onReconnecting = (attempt, max) => {
    // Only the first attempt: the ladder makes up to nine, and nine events per
    // bad connection would drown out everything else in the batch.
    if (attempt === 1) telemetry.event('disconnect', { inMatch: engine !== null && !engine.gameOver });
    connStatusEl.classList.remove('hidden', 'ok', 'bad');
    connStatusEl.innerHTML = `<span class="spin"></span> reconnecting ${attempt}/${max}`;
  };
  client.onReconnected = () => {
    telemetry.event('reconnected');
    connStatusEl.classList.remove('hidden', 'bad');
    connStatusEl.classList.add('ok');
    connStatusEl.textContent = 'back online';
    setTimeout(hideLobbyStatus, 1800);
  };
}

function hideLobbyStatus() {
  connStatusEl.classList.add('hidden');
}

function enterLobby() {
  showScreen(screenLobby);
  screenLobby.classList.toggle('is-local', lanMode);
  lobbyCodeLabelEl.textContent = lanMode ? (lanHost ? 'Hosting on' : 'Joined') : 'Room code';
  const title = lanMode ? 'Wi-Fi room' : 'Room';
  lobbyTitleEl.textContent = title;
  lobbyTitleEl.dataset.text = title;
  lobbyKickerEl.innerHTML = `<i></i>${lanMode ? 'Offline' : rankedMatch ? 'Ranked' : 'Online'}`;
  roomCodeBtn.textContent = lanMode ? lanAddress || 'this phone' : net?.roomCode ?? '-----';
  roomCodeBtn.title = lanMode ? '' : 'Tap to share the invite link';
  lobbyHintEl.textContent = lanMode
    ? lanHost
      ? 'friends on this Wi-Fi or hotspot tap your game in Local play'
      : 'waiting in the host\'s room'
    : 'tap to share the invite link';
  hideLobbyStatus();
  if (lanMode) lobbyInviteField.classList.add('hidden');
  else void renderLobbyInvites();
}

/**
 * The friends who can be pulled straight into this room.
 *
 * The room already has a shareable code, but sharing it means leaving the game
 * to go and find the person. The people already on your list get a button
 * instead. Hidden entirely when there is nobody to show: a panel promising a
 * feature you cannot use is worse than no panel.
 */
async function renderLobbyInvites() {
  const code = net?.roomCode;
  if (!code || !account.credentials) {
    lobbyInviteField.classList.add('hidden');
    return;
  }

  const rows = await account.friendsBoard();
  // friendsBoard puts you on your own board, which is right for a leaderboard
  // and wrong for a list of people to invite.
  const friends = rows.filter((r) => r.id !== account.profile?.id);
  if (!friends.length) {
    lobbyInviteField.classList.add('hidden');
    return;
  }

  lobbyInviteField.classList.remove('hidden');
  lobbyInviteListEl.innerHTML = friends
    .map((f) => {
      const avatar = avatarSvg(f.avatar || defaultAvatarFor(f.id), 26);
      return [
        '<div class="invite-row">',
        `<span class="invite-avatar">${avatar}</span>`,
        `<span class="invite-name">${escapeHtml(f.name)}</span>`,
        `<button class="mini-btn invite-send" data-friend="${escapeHtml(f.id)}">Invite</button>`,
        '</div>',
      ].join('');
    })
    .join('');
}

lobbyInviteListEl.addEventListener('click', async (e) => {
  const button = (e.target as HTMLElement).closest<HTMLButtonElement>('.invite-send');
  const friendId = button?.dataset.friend;
  if (!button || !friendId || !net?.roomCode) return;
  sfx.buttonTap();
  // Disabled while in flight, then left saying what happened. The only
  // feedback an invite can give is on the sender's screen — the result of it
  // lands on somebody else's.
  button.disabled = true;
  const res = await account.invite(friendId, net.roomCode);
  button.textContent = res.ok ? 'Sent' : (res.error ?? 'Failed');
  if (!res.ok) {
    setTimeout(() => {
      button.textContent = 'Invite';
      button.disabled = false;
    }, 2400);
  }
});

/**
 * Invites waiting for this player, shown on the online screen.
 *
 * Collected rather than pushed: someone who is not in a room has no socket to
 * push down, and this screen is the only place an invite is actionable anyway.
 */
async function renderInvites() {
  if (!account.credentials) {
    inviteInboxEl.classList.add('hidden');
    return;
  }
  const invites = await account.invites();
  $('tab-dot-online').classList.toggle('hidden', invites.length === 0);
  if (!invites.length) {
    inviteInboxEl.classList.add('hidden');
    inviteInboxEl.innerHTML = '';
    return;
  }
  inviteInboxEl.classList.remove('hidden');
  inviteInboxEl.innerHTML = invites
    .map((i) => {
      const avatar = avatarSvg(i.fromAvatar || defaultAvatarFor(i.fromId), 26);
      const from = escapeHtml(i.fromId);
      return [
        '<div class="invite-row incoming">',
        `<span class="invite-avatar">${avatar}</span>`,
        `<span class="invite-name"><strong>${escapeHtml(i.fromName)}</strong> invited you</span>`,
        `<button class="mini-btn invite-join" data-code="${escapeHtml(i.code)}" data-from="${from}">Join</button>`,
        `<button class="mini-btn invite-dismiss" data-from="${from}" aria-label="Dismiss">×</button>`,
        '</div>',
      ].join('');
    })
    .join('');
}

inviteInboxEl.addEventListener('click', async (e) => {
  const target = e.target as HTMLElement;
  const join = target.closest<HTMLButtonElement>('.invite-join');
  const dismiss = target.closest<HTMLButtonElement>('.invite-dismiss');

  if (join?.dataset.code && join.dataset.from) {
    sfx.buttonTap();
    // Cleared before joining rather than after: coming back to this screen
    // later and being invited into a room you are already in reads as a bug.
    void account.dismissInvite(join.dataset.from);
    inviteInboxEl.classList.add('hidden');
    await joinRoomByCode(join.dataset.code);
    return;
  }

  if (dismiss?.dataset.from) {
    sfx.buttonTap();
    await account.dismissInvite(dismiss.dataset.from);
    void renderInvites();
  }
});

roomCodeBtn.addEventListener('click', async () => {
  if (!net || lanMode) return;
  const code = net.roomCode;
  // The system share sheet first: sending a room to a group chat should be
  // one tap, not copy-switch-app-paste.
  const outcome = await share({
    title: 'Join my FISSILE room',
    text: `Join my FISSILE room — code ${code} 💥`,
    url: roomLink(code),
  });
  if (outcome === 'failed') return;
  const original = lobbyHintEl.textContent;
  lobbyHintEl.textContent = outcome === 'copied' ? 'invite link copied' : 'invite sent';
  setTimeout(() => {
    lobbyHintEl.textContent = original;
  }, 1600);
});

lobbyStartBtn.addEventListener('click', () => {
  sfx.buttonTap();
  net?.startGame(lobbyBoardSize, lobbyOrbStyle, lobbyMode, false);
});

$('lobby-back-btn').addEventListener('click', () => {
  sfx.buttonTap();
  stopBotFallbackTimer();
  // Leaving the lobby also gives up any queue slot, or the next quick-matcher
  // gets sent into an empty room.
  if (queuedCode) void NetClient.cancelQuickMatch(queuedCode);
  queuedCode = null;
  quickMatchPending = false;
  const home = netHome();
  disconnectNet();
  if (home === screenLocal) openLocalPage();
  else showScreen(home);
});

function renderLobby(players: NetPlayer[], hostId: number) {
  lobbyPlayersEl.innerHTML = '';
  players.forEach((p) => {
    const theme = colorOf(p.colorIndex);
    const row = document.createElement('div');
    row.className = 'lobby-player' + (p.connected ? '' : ' offline');
    const you = net && p.id === net.myId ? ' · you' : '';
    const crown = p.id === hostId ? '<span class="crown">host</span>' : '';
    row.innerHTML =
      `<span class="lobby-face" style="--pc:${theme.css}">${avatarSvg(p.id === net?.myId ? myAvatarKey() : p.avatar || defaultAvatarFor(`name:${p.name}`), 56)}</span>` +
      `<span class="name">${escapeHtml(p.name)}${you}</span>${crown}`;
    lobbyPlayersEl.appendChild(row);
  });

  renderLobbySettings();
  renderColorPicker(players);

  const isHost = !!net?.isHost;
  lobbyHostControls.classList.toggle('hidden', !isHost);
  // Only the host can change visibility (the relay enforces it), so showing
  // the control to everyone else is just a button that does nothing.
  lobbyVisibilityField.classList.toggle('hidden', !isHost || lanMode);
  lobbyStartBtn.classList.toggle('hidden', !isHost);
  lobbyWaitMsg.classList.toggle('hidden', isHost);

  // Team Battle needs an even roster of at least four, and the relay will
  // refuse otherwise — so say so here rather than letting the host find out
  // by pressing start.
  const connectedCount = players.filter((p) => p.connected).length;
  const spec = GAME_MODES[lobbyMode];
  const enoughForMode = spec.teams ? connectedCount >= 4 && connectedCount % 2 === 0 : connectedCount >= 2;
  lobbyStartBtn.toggleAttribute('disabled', !enoughForMode);
  // Said on the button and right under it: a greyed-out Start with the reason
  // printed half a screen away read as the button being broken.
  lobbyStartBtn.textContent = enoughForMode ? 'Start reaction' : 'Waiting for players…';
  lobbyStartHint.classList.toggle('lobby-start-error', false);
  lobbyStartHint.textContent = !isHost || enoughForMode
    ? ''
    : spec.teams
      ? `Team Battle needs 4 or 6 players — ${connectedCount} here. Tap the code above to invite more.`
      : 'Waiting for a friend to join. Tap the room code above to send it to them.';
  lobbyStartHint.classList.toggle('hidden', !lobbyStartHint.textContent);
  lobbyModeBlurbEl.textContent = enoughForMode
    ? onlineBlurb(lobbyMode)
    : spec.teams
      ? 'Team Battle needs an even roster of at least 4.'
      : 'Need at least 2 players to start.';

  // A quick match should never make anyone hunt for a Start button — the point
  // of it is that you asked to play and then you are playing.
  if (quickMatchPending) {
    if (connectedCount < quickPlayers) {
      // The player is watching the search, not this lobby, so the status they
      // can actually see is the one worth updating.
      setQuickSearching(
        true,
        quickPlayers === 2 ? 'Searching for an opponent…' : `Found ${connectedCount} of ${quickPlayers} players — searching…`
      );
      lobbyHintEl.textContent = 'waiting for players…';
      return;
    }
    // Full: the relay starts a ranked room on its own.
    quickMatchPending = false;
    queuedCode = null;
    stopBotFallbackTimer();
    setQuickSearching(true, 'Match found — starting…');
  }
}

/** The relay owns visibility, so the control reflects it rather than guessing —
 *  a room opened by quick match is already public before the host touches it. */
function syncVisibilityControl(isPublic: boolean) {
  lobbyVisibilityGroup.querySelectorAll('.segment').forEach((s) => {
    const el = s as HTMLElement;
    el.classList.toggle('active', (el.dataset.public === '1') === isPublic);
  });
}

function renderColorPicker(players: NetPlayer[]) {
  lobbyColorPickerEl.innerHTML = '';
  const myId = net?.myId ?? -1;
  const mine = players.find((p) => p.id === myId);
  // Team Battle assigns side colours on the server, so an individual pick here
  // would just be silently overwritten.
  const locked = GAME_MODES[lobbyMode].teams;
  lobbyColorPickerEl.classList.toggle('dimmed', locked);
  // The last two colours exist for big rooms; older apps do not have them.
  const colors = (net?.settings?.maxPlayers ?? 0) > LEGACY_MAX_PLAYERS ? PLAYER_THEMES : PLAYER_THEMES.slice(0, 8);
  colors.forEach((theme, idx) => {
    const takenBy = players.find((p) => p.connected && p.colorIndex === idx && p.id !== myId);
    const el = document.createElement('div');
    el.className = 'swatch';
    if (mine?.colorIndex === idx) el.className += ' mine';
    else if (takenBy || locked) el.className += ' taken';
    el.style.background = `radial-gradient(circle at 35% 30%, ${theme.css}, ${theme.css}cc)`;
    el.style.boxShadow = `0 0 12px ${theme.css}66`;
    el.textContent = mine?.colorIndex === idx ? '✓' : '';
    el.title = locked
      ? 'Team Battle assigns side colours'
      : takenBy
        ? `${theme.name} — taken by ${takenBy.name}`
        : theme.name;
    if (!takenBy && !locked) {
      el.addEventListener('click', () => {
        sfx.buttonTap();
        net?.pickColor(idx);
      });
    }
    lobbyColorPickerEl.appendChild(el);
  });
}

/**
 * Moves from the relay play strictly one after another. The relay has no
 * animation to wait for, so a quick reply — or the Blitz clock playing a
 * timed-out turn — can arrive while the previous cascade is still on screen.
 * Played at once, the two animate over each other and the board shows neither
 * correctly; queued, the second simply waits for the first to finish.
 */
let remoteMoves: Promise<unknown> = Promise.resolve();
function queueRemoteMove(row: number, col: number) {
  const generation = soundGeneration;
  remoteMoves = remoteMoves
    .then(() => (generation === soundGeneration ? applyAndAnimateMove(row, col) : null))
    .catch((err) => console.error('online move failed to play:', err));
}

function queueRemotePower(power: PowerKey, row?: number, col?: number) {
  const generation = soundGeneration;
  remoteMoves = remoteMoves
    .then(() => (generation === soundGeneration ? applyAndAnimatePower(power, row, col) : null))
    .catch((err) => console.error('online power failed to play:', err));
}

/** A forfeit joins the same queue as moves, so it lands after any cascade the
 *  board is still animating — never in the middle of one. */
function queueForfeit(playerId: number, reason: 'timeout' | 'left') {
  const generation = soundGeneration;
  remoteMoves = remoteMoves
    .then(() => (generation === soundGeneration ? applyForfeit(playerId, reason) : null))
    .catch((err) => console.error('forfeit failed to apply:', err));
}

function applyForfeit(playerId: number, reason: 'timeout' | 'left') {
  if (!engine || !renderer) return;
  const who = engine.players.find((p) => p.id === playerId);
  const result = engine.forfeit(playerId);
  if (!result.events.length) return;
  stopTurnClock();
  renderer.syncToEngine();
  sfx.eliminate();
  const me = playerId === myPlayerId;
  const name = who?.name ?? 'A player';
  showBoardToast(
    me
      ? reason === 'timeout'
        ? 'You missed 3 turns and are out of this match'
        : 'You left the match'
      : `${name} ${reason === 'timeout' ? 'missed 3 turns and is out' : 'left the match'}`,
    colorOf(playerId).css
  );
  renderPills();
  syncBoardTurnColor();
  if (result.gameOver && result.winner !== null) showWin(result.winner);
  else showNetClock();
}

async function startOnlineGame(
  rows: number,
  cols: number,
  players: PlayerConfig[],
  style: OrbStyle,
  mode: GameModeKey,
  seed: number,
  powers = false
) {
  if (!net) return;
  // Straight from a lobby or a search gets the intro; a rematch, on the board
  // that just finished, goes straight on.
  const fresh = screenGame.classList.contains('hidden');
  // A new match starts with an empty move queue, never behind the previous
  // match's last animation — and held until its board exists, so a move that
  // arrives during the intro waits rather than being dropped.
  soundGeneration++;
  let boardReady!: () => void;
  remoteMoves = new Promise<void>((resolve) => (boardReady = resolve));
  netClock = null;
  stopBotFallbackTimer();
  // A real opponent turned up, so nothing here is a bot match any more.
  activeBot = null;
  onlineMode = true;
  myPlayerId = net.myId;
  orbStyle = style;
  // A relay older than this build, or a mode this build doesn't know, must not
  // leave modeKey pointing at nothing — every HUD read would throw.
  modeKey = GAME_MODES[mode] ? mode : DEFAULT_MODE;
  resetSeries();
  applySeries();
  // Same generator, same seed as the relay used — so every client is playing
  // on the board the server is validating against.
  const newEngine = new GameEngine({
    rows,
    cols,
    players,
    kinds: layoutForMode(mode, rows, cols, seed, 1, powers),
    // The relay decides: on only when the mode has powers, the room is not
    // ranked, and every seat runs a build that can show them.
    ...(powers ? { powers: { seed } } : {}),
  });
  const mount = async () => {
    if (!(await mountGame(newEngine, style, { keepGeneration: true }))) return false;
    renderer!.setCellTapHandler(onCellTapOnline);
    renderer!.setHoverTest(onlineHoverTest);
    renderMatchBanner();
    enterOnlineMatchUi();
    showScreen(screenGame);
    // The first turn's clock can land while the board is still being built.
    showNetClock();
    return true;
  };
  try {
    if (fresh) {
      const name = GAME_MODES[modeKey].name;
      await diveInto(
        {
          colors: players.map((p) => p.color),
          title: rankedMatch ? `${GAME_MODES[modeKey].fun ? 'Fun' : 'Ranked'} · ${name}` : name,
          sub: versusLine(players.map((p) => p.name)),
          // A search already has the bomb falling; a room joins it mid-fall,
          // which keeps the wait before the first turn short.
          startInFall: true,
        },
        mount,
        // The relay's clock for the first turn is already running.
        true
      );
    } else {
      await mount();
    }
  } finally {
    boardReady();
  }
}

/** Shared setup for entering (or re-entering) an online board: the social
 *  controls only make sense with other people in the room. */
function enterOnlineMatchUi() {
  hideOverlay(screenWin);
  tauntBarEl.classList.remove('hidden');
  setTauntPaletteOpen(false);
  tauntFeedEl.innerHTML = '';
  rematchStateEl.classList.add('hidden');
  playAgainBtn.textContent = 'Rematch';
  playAgainBtn.toggleAttribute('disabled', false);
}

/** Rejoined a match that was already running. The relay sent the whole board
 *  rather than a move log, so there is nothing to replay — load it and show
 *  the position as it stands. */
async function resumeOnlineGame(
  rows: number,
  cols: number,
  style: OrbStyle,
  mode: GameModeKey,
  snapshot: EngineSnapshot
) {
  if (!net) return;
  remoteMoves = Promise.resolve();
  onlineMode = true;
  myPlayerId = net.myId;
  orbStyle = style;
  modeKey = GAME_MODES[mode] ? mode : DEFAULT_MODE;
  resetSeries();
  const newEngine = new GameEngine({ rows, cols, players: snapshot.players, kinds: snapshot.kinds });
  newEngine.loadSnapshot(snapshot);
  if (!(await mountGame(newEngine, style, { fromSnapshot: true }))) return;
  renderer!.setCellTapHandler(onCellTapOnline);
  renderer!.setHoverTest(onlineHoverTest);
  renderMatchBanner();
  enterOnlineMatchUi();
  showScreen(screenGame);
  showNetClock();
}

function leaveOnlineGame() {
  disconnectNet();
  onlineMode = false;
  myPlayerId = -1;
  roomScore = new Map();
  netSeries = null;
  pendingSeries = null;
  clearInterval(netSeriesTimer);
}

// ---------- Join-via-link ----------
/** True when a ?room= link took the player straight to the online screen, so
 *  init knows not to open the title screen over the top of it. */
function checkRoomLinkParam(): boolean {
  const room = roomCodeFromUrl(location.href);
  if (!room) return false;
  joinCodeInput.value = room;
  showScreen(screenOnline);
  return true;
}

// ---------- Home ----------
/** The title screen's top bar and cards: who you are, how far along, and
 *  what today's puzzle and the computer are set to. */
function renderHome() {
  const s = stats.get();
  levelChipEl.textContent = `Level ${stats.level(s)}`;
  homeXpFill.style.transform = `scaleX(${levelProgress(s)})`;
  const profile = account.profile;
  homeNameEl.textContent = profile?.name || callsign || 'Player';
  homeAvatarEl.innerHTML = avatarSvg(myAvatarKey(), 40);

  const today = challengeDay();
  const rec = dailyState.day(today);
  const streak = dailyState.liveStreak(today);
  const streakNote = streak > 1 ? ` · ${streak}-day streak` : '';
  const played = !!rec?.tries.length;
  const mission = MISSIONS[missionFor(today).kind].name;
  if (played && rec) {
    dailySubEl.textContent = `${starText(rec.stars)} ${mission}${rec.rank ? ` · #${rec.rank}` : ''}`;
  } else {
    dailySubEl.textContent = `${mission}${streakNote}`;
  }
  dailyStreakEl.textContent = `#${today}`;
  dailyBtn.classList.toggle('is-done', played);
  $('tab-dot-daily').classList.toggle('hidden', played);
  cpuSubEl.textContent = `${CPU_LEVELS[cpuLevel].name} difficulty`;
}


// Every button press gets a light tap under the finger on a phone. One
// delegated listener rather than a call in fifty handlers.
document.addEventListener(
  'click',
  (e) => {
    if ((e.target as HTMLElement | null)?.closest('button')) haptics.tap();
  },
  { capture: true, passive: true }
);

// ---------- vs Computer ----------
interface CpuLevel {
  name: string;
  /** Nova's mood at this level — what the picker shows under the name. */
  mood: string;
  blurb: string;
  skill: number;
  deep: boolean;
  bot: string;
  rating: number;
}

const CPU_LEVELS: CpuLevel[] = [
  { name: 'Easy', mood: 'Chill', blurb: 'Nova plays sensible moves and misses plenty. Good for learning the ropes.', skill: 0.15, deep: false, bot: 'Nova', rating: 800 },
  { name: 'Normal', mood: 'Focused', blurb: 'Nova spots the obvious captures. A fair fight.', skill: 0.6, deep: false, bot: 'Nova', rating: 1050 },
  { name: 'Hard', mood: 'Ruthless', blurb: 'Nova always plays her best move. You will need a plan.', skill: 1, deep: false, bot: 'Nova', rating: 1300 },
  { name: 'Insane', mood: 'Unhinged', blurb: 'Nova plays out your reply before she moves. Good luck.', skill: 1, deep: true, bot: 'Nova', rating: 1550 },
];

const CPU_KEY = 'fissile.cpu.v1';
let cpuLevel = 1;
let cpuSize: BoardSizeKey = 'medium';
/** The modes Nova knows how to play against you. Team Battle needs four
 *  seats and Tournament a series card, so they stay with pass and play. */
const CPU_MODES: GameModeKey[] = ['classic', 'blitz', 'chaos', 'power'];
const CPU_MODE_NOTES: Record<string, string> = {
  classic: 'Pure chains',
  blitz: '5 s a turn',
  chaos: 'Powers on',
  power: 'Engineered board',
};
let cpuMode: GameModeKey = 'classic';
try {
  const raw = JSON.parse(localStorage.getItem(CPU_KEY) || '{}') as { level?: unknown; size?: unknown; mode?: unknown };
  if (typeof raw.mode === 'string' && (CPU_MODES as string[]).includes(raw.mode)) cpuMode = raw.mode as GameModeKey;
  const lv = Number(raw.level);
  if (Number.isInteger(lv) && lv >= 0 && lv < CPU_LEVELS.length) cpuLevel = lv;
  if (raw.size === 'small' || raw.size === 'medium' || raw.size === 'large') cpuSize = raw.size;
} catch {
  /* defaults */
}

function saveCpuPrefs() {
  try {
    localStorage.setItem(CPU_KEY, JSON.stringify({ level: cpuLevel, size: cpuSize, mode: cpuMode }));
  } catch {
    /* storage unavailable */
  }
}

function renderCpuSheet() {
  cpuLevelGroup.innerHTML = '';
  CPU_LEVELS.forEach((lv, i) => {
    const btn = document.createElement('button');
    btn.className = `cpu-level${i === cpuLevel ? ' active' : ''}`;
    btn.dataset.level = String(i);
    btn.setAttribute('aria-pressed', String(i === cpuLevel));
    btn.innerHTML =
      `<span class="cpu-pips">${'<i></i>'.repeat(i + 1)}${'<i class="off"></i>'.repeat(CPU_LEVELS.length - 1 - i)}</span>` +
      `<span class="cpu-name">${lv.name}</span><span class="cpu-bot">${lv.mood}</span>`;
    cpuLevelGroup.appendChild(btn);
  });
  cpuBlurbEl.textContent = CPU_LEVELS[cpuLevel].blurb;
  cpuModeGroup.innerHTML = '';
  for (const key of CPU_MODES) {
    const mode = GAME_MODES[key];
    const btn = document.createElement('button');
    btn.className = `cpu-mode${key === cpuMode ? ' active' : ''}`;
    btn.dataset.mode = key;
    btn.setAttribute('aria-pressed', String(key === cpuMode));
    btn.innerHTML =
      modeTileHtml(key, CPU_MODE_NOTES[key], mode.powers ? '<span class="cpu-mode-tag">Powers</span>' : '');
    cpuModeGroup.appendChild(btn);
  }
  cpuModeBlurbEl.textContent = GAME_MODES[cpuMode].blurb;
  $('cpu-go-sub').textContent = `${CPU_LEVELS[cpuLevel].name} · ${GAME_MODES[cpuMode].name}`;
  $('cpu-played').textContent = String(novaGames);
  markSegment(cpuSizeGroup, 'size', cpuSize);
  relabelSizes(cpuSizeGroup, useLandscape());
}

const cpuModeGroup = $('cpu-mode-group');
const cpuModeBlurbEl = $('cpu-mode-blurb');
const cpuNovaStage = screenCpu.querySelector<HTMLElement>('.cpu-nova')!;

/** Nova answers every pick on the page, out loud where she has the clip. */
function cpuNovaSays(category: 'pick_level' | 'pick_mode', index: number) {
  nova.attach(cpuNovaStage);
  void nova.say(category, { index, priority: 3, persist: true });
}

cpuModeGroup.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('.cpu-mode');
  if (!btn) return;
  sfx.buttonTap();
  const key = btn.dataset.mode as GameModeKey;
  if (key === cpuMode) return;
  cpuMode = key;
  saveCpuPrefs();
  renderCpuSheet();
  cpuNovaSays('pick_mode', CPU_MODES.indexOf(key));
});

cpuLevelGroup.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('.cpu-level');
  if (!btn) return;
  sfx.buttonTap();
  const level = Number(btn.dataset.level) || 0;
  if (level === cpuLevel) return;
  cpuLevel = level;
  saveCpuPrefs();
  renderCpuSheet();
  renderHome();
  cpuNovaSays('pick_level', level);
});

onSegmentPick(cpuSizeGroup, (el) => {
  cpuSize = el.dataset.size as BoardSizeKey;
  saveCpuPrefs();
});

$('cpu-btn').addEventListener('click', () => {
  sfx.unlock();
  sfx.buttonTap();
  renderCpuSheet();
  showScreen(screenCpu);
  nova.attach(cpuNovaStage);
});

$('cpu-close-btn').addEventListener('click', () => {
  sfx.buttonTap();
  nova.stop();
  showScreen(screenMenu);
});

$('cpu-start-btn').addEventListener('click', () => {
  nova.stop();
  startCpuMatch();
});

function startCpuMatch() {
  const lv = CPU_LEVELS[cpuLevel];
  const bot: Bot = {
    id: `cpu-${cpuLevel}`,
    name: lv.bot,
    skill: lv.skill,
    rating: lv.rating,
    deep: lv.deep,
    thinkMs: lv.deep ? [500, 900] : [380 + lv.skill * 240, 760 + lv.skill * 480],
  };
  void startBotMatch(bot, { size: cpuSize, mode: cpuMode });
}

// ---------- Nova: welcome and lesson ----------
const WELCOMED_KEY = 'fissile.nova.welcomed';
const screenNovaWelcome = $('screen-nova-welcome');
const novaWelcomeStage = $('nova-welcome-stage');
const LESSON_ROWS = 4;
const LESSON_COLS = 4;
const LESSON_STEPS = 5;
/** The one cell the current lesson step accepts, or null between steps. */
let lessonTarget: { row: number; col: number } | null = null;
let lessonWrongTaps = 0;
let lessonTapped: (() => void) | null = null;

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeFlag(key: string) {
  try {
    localStorage.setItem(key, '1');
  } catch {
    /* storage unavailable */
  }
}

/** First launch: Nova says hello and offers the lesson. Once per install. */
function maybeWelcome() {
  if (readFlag(WELCOMED_KEY) || screenMenu.classList.contains('hidden')) return;
  writeFlag(WELCOMED_KEY);
  showOverlay(screenNovaWelcome);
  nova.attach(novaWelcomeStage);
  void nova.say('welcome', { index: 0, priority: 3, persist: true });
}

$('nova-lesson-btn').addEventListener('click', () => {
  sfx.unlock();
  sfx.buttonTap();
  nova.stop();
  hideOverlay(screenNovaWelcome);
  void startLesson();
});

$('nova-later-btn').addEventListener('click', async () => {
  sfx.unlock();
  sfx.buttonTap();
  const buttons = screenNovaWelcome.querySelectorAll<HTMLButtonElement>('button');
  buttons.forEach((b) => (b.disabled = true));
  nova.stop();
  // Her goodbye, capped so "later" never feels like being held hostage.
  await Promise.race([nova.say('tut', { index: 14, priority: 3, persist: true }), wait(2600)]);
  nova.stop();
  hideOverlay(screenNovaWelcome);
  buttons.forEach((b) => (b.disabled = false));
});

function lessonPlayers(): PlayerConfig[] {
  return [0, 1].map((i) => {
    const theme = themeForSeat(i, DEFAULT_MODE);
    return { id: i, name: i === 0 ? 'You' : 'Nova', color: theme.base, colorLight: theme.light, isAlive: true };
  });
}

/** A lesson position: [row, col, owner, orbs] for every occupied cell. */
function lessonSnapshot(cells: [number, number, number, number][]): EngineSnapshot {
  const grid = Array.from({ length: LESSON_ROWS }, (_, row) =>
    Array.from({ length: LESSON_COLS }, (_, col) => ({ row, col, owner: null as number | null, orbs: 0 }))
  );
  for (const [row, col, owner, orbs] of cells) grid[row][col] = { row, col, owner, orbs };
  return {
    grid,
    currentPlayerIndex: 0,
    gameOver: false,
    winner: null,
    players: lessonPlayers(),
    // Both have "moved", so taking all of Nova's orbs counts as knocking her out.
    hasMoved: [0, 1],
    kinds: grid.map((row) => row.map(() => 'normal' as const)),
  };
}

const lessonLive = (token: number) => lessonMode && token === lessonToken;

async function lessonSay(token: number, index: number) {
  if (!lessonLive(token)) return;
  nova.stop();
  await nova.say('tut', { index, priority: 3, persist: true });
}

function lessonButtons(buttons: { label: string; primary?: boolean; onClick: () => void }[]) {
  lessonActionsEl.innerHTML = '';
  for (const b of buttons) {
    const el = document.createElement('button');
    el.className = `${b.primary ? 'primary-btn' : 'ghost-btn'} small-btn`;
    el.textContent = b.label;
    el.addEventListener('click', () => {
      sfx.buttonTap();
      b.onClick();
    });
    lessonActionsEl.appendChild(el);
  }
  lessonActionsEl.classList.remove('hidden');
}

function lessonNext(token: number): Promise<void> {
  return new Promise((resolve) => {
    if (!lessonLive(token)) return resolve();
    lessonButtons([
      {
        label: 'Next',
        primary: true,
        onClick: () => {
          lessonActionsEl.classList.add('hidden');
          resolve();
        },
      },
    ]);
  });
}

/** Lights one cell and waits for the player to tap it. */
function lessonTap(token: number, row: number, col: number): Promise<void> {
  return new Promise((resolve) => {
    if (!lessonLive(token) || !renderer) return resolve();
    lessonTarget = { row, col };
    lessonWrongTaps = 0;
    renderer.setHint(lessonTarget, colorOf(0).base);
    lessonTapped = resolve;
  });
}

async function onCellTapLesson(row: number, col: number) {
  if (!engine || !renderer || animating || !lessonMode || !lessonTarget) return;
  if (row !== lessonTarget.row || col !== lessonTarget.col) {
    haptics.tap();
    nova.stop();
    void nova.say('tut', { index: 15 + (lessonWrongTaps++ % 3), priority: 3, persist: true });
    return;
  }
  lessonTarget = null;
  renderer.setHint(null);
  const done = lessonTapped;
  lessonTapped = null;
  await applyAndAnimateMove(row, col);
  done?.();
}

async function lessonMove(token: number, row: number, col: number) {
  if (!lessonLive(token) || !engine) return;
  await applyAndAnimateMove(row, col);
}

function lessonLoad(token: number, cells: [number, number, number, number][]) {
  if (!lessonLive(token) || !engine || !renderer) return;
  engine.loadSnapshot(lessonSnapshot(cells));
  renderer.syncToEngine();
  renderPills();
  syncBoardTurnColor(true);
}

function endLessonToMenu() {
  leaveGameScreen();
  showScreen(screenMenu);
}

async function startLesson() {
  sfx.unlock();
  sfx.buttonTap();
  if (net) disconnectNet();
  onlineMode = false;
  activeBot = null;
  resetSeries();
  const token = ++lessonToken;
  const lessonEngine = new GameEngine({ rows: LESSON_ROWS, cols: LESSON_COLS, players: lessonPlayers() });
  if (!(await mountGame(lessonEngine, orbStyle, { lesson: true }))) return;
  if (token !== lessonToken) return;
  renderer!.setCellTapHandler(onCellTapLesson);
  renderer!.setHoverTest((r, c) => lessonTarget !== null && r === lessonTarget.row && c === lessonTarget.col);
  matchBannerEl.classList.add('hidden');
  nova.attach(novaDockEl);
  showScreen(screenGame);
  await runLesson(token);
}

async function runLesson(token: number) {
  const step = (n: number) => {
    if (lessonLive(token)) lessonStepEl.textContent = `Lesson · ${n} of ${LESSON_STEPS}`;
  };

  // 1. Placing an orb, and Nova's reply.
  step(1);
  await wait(700);
  await lessonSay(token, 0);
  await lessonNext(token);
  void lessonSay(token, 1);
  await lessonTap(token, 1, 1);
  await lessonSay(token, 2);
  void lessonSay(token, 3);
  await wait(1500);
  await lessonMove(token, 2, 2);
  await lessonSay(token, 4);
  await lessonNext(token);

  // 2. A full cell bursts.
  step(2);
  lessonLoad(token, [
    [0, 0, 0, 1],
    [3, 3, 1, 1],
  ]);
  void lessonSay(token, 5);
  await lessonTap(token, 0, 0);
  await lessonSay(token, 6);
  await lessonSay(token, 7);
  await lessonNext(token);

  // 3. A burst captures what it lands on.
  step(3);
  lessonLoad(token, [
    [0, 1, 0, 2],
    [0, 2, 1, 1],
    [1, 1, 1, 1],
    [3, 0, 0, 1],
    [3, 3, 1, 1],
  ]);
  void lessonSay(token, 8);
  await lessonTap(token, 0, 1);
  await lessonSay(token, 9);
  await lessonNext(token);

  // 4. A chain that takes every one of her orbs.
  step(4);
  lessonLoad(token, [
    [0, 0, 0, 1],
    [0, 1, 0, 2],
    [1, 0, 0, 2],
    [0, 2, 1, 1],
    [1, 1, 1, 2],
    [2, 0, 1, 1],
  ]);
  void lessonSay(token, 10);
  await lessonTap(token, 0, 0);
  await lessonSay(token, 11);
  await lessonSay(token, 12);

  // 5. Done — straight into a real game, or back to the menu.
  step(5);
  if (!lessonLive(token)) return;
  void lessonSay(token, 13);
  lessonButtons([
    {
      label: 'Play Nova',
      primary: true,
      onClick: () => {
        cpuLevel = 0;
        saveCpuPrefs();
        renderHome();
        startCpuMatch();
      },
    },
    { label: 'Done', onClick: endLessonToMenu },
  ]);
}

$('lesson-skip').addEventListener('click', () => {
  sfx.buttonTap();
  endLessonToMenu();
});

// ---------- Daily Challenge ----------
let dailyMode = false;
interface DailyRun {
  ch: DailyChallenge;
  moves: [number, number][];
  bestCapture: number;
  started: boolean;
  status: RunStatus;
}
let dailyRun: DailyRun | null = null;
let dailyCountdownTimer = 0;
/** Last finished run, for the result card and the share. */
let dailyLast: { day: number; score: number; stars: number; cleared: boolean; metric: number } | null = null;

/** Bump when the generator changes, so cached days are rebuilt. */
const CHALLENGE_VERSION = 1;
const challengeCache = new Map<number, DailyChallenge>();

/** Day `day`'s challenge. Building one plays the machine through it, so the
 *  result is kept in memory and on the device. */
function challengeFor(day: number): DailyChallenge {
  const hit = challengeCache.get(day);
  if (hit) return hit;
  const key = `fissile.dch.${CHALLENGE_VERSION}.${day}`;
  let ch: DailyChallenge | null = null;
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as DailyChallenge;
      if (parsed && parsed.day === day && parsed.snapshot?.grid) ch = parsed;
    }
  } catch {
    /* rebuild below */
  }
  if (!ch) {
    ch = buildChallenge(day);
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith('fissile.dch.') && k !== key) localStorage.removeItem(k);
      }
      localStorage.setItem(key, JSON.stringify(ch));
    } catch {
      /* storage full or off: memory is enough */
    }
  }
  challengeCache.set(day, ch);
  return ch;
}

function dailyPlayers(): PlayerConfig[] {
  return [0, 1].map((i) => ({
    id: i,
    name: i === 0 ? 'You' : 'Rival',
    color: PLAYER_THEMES[i].base,
    colorLight: PLAYER_THEMES[i].light,
    isAlive: true,
  }));
}

const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Small line glyph per mission, drawn in currentColor. */
function missionGlyph(g: MissionInfo['glyph'], size = 22): string {
  const p: Record<MissionInfo['glyph'], string> = {
    blast:
      '<circle cx="12" cy="12" r="3.2" fill="currentColor"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4M5.3 5.3l2.8 2.8M15.9 15.9l2.8 2.8M18.7 5.3l-2.8 2.8M8.1 15.9l-2.8 2.8"/>',
    grab: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.2"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.2" fill="currentColor"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.2" fill="currentColor"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.2" fill="currentColor"/>',
    core: '<path d="M12 2.8 21.2 12 12 21.2 2.8 12Z"/><circle cx="12" cy="12" r="3.4" fill="currentColor"/>',
    zone: '<path d="M3.5 8V3.5H8M16 3.5h4.5V8M20.5 16v4.5H16M8 20.5H3.5V16"/><path d="M9 9l6 6M15 9l-6 6"/>',
    shield: '<path d="M12 2.8 20 6v5.6c0 4.6-3.3 8.3-8 9.6-4.7-1.3-8-5-8-9.6V6Z"/><path d="M8.5 12.2l2.4 2.4 4.6-4.8"/>',
    skull:
      '<path d="M12 3c-4.7 0-8 3.2-8 7.6 0 2.6 1.3 4.4 3 5.4V20h10v-4c1.7-1 3-2.8 3-5.4C20 6.2 16.7 3 12 3Z"/><circle cx="9" cy="11" r="1.8" fill="currentColor"/><circle cx="15" cy="11" r="1.8" fill="currentColor"/><path d="M10.5 20v-2.5M13.5 20v-2.5"/>',
  };
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p[g]}</svg>`;
}

function starIcons(stars: number, cls = ''): string {
  const star =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17.2l-5.9 3.2 1.3-6.5L2.5 9.4l6.6-.8Z"/></svg>';
  return Array.from({ length: 3 }, (_, i) => `<i class="dstar ${cls} ${i < stars ? 'lit' : ''}" style="--i:${i}">${star}</i>`).join('');
}

function diffPips(d: number): string {
  return Array.from({ length: 5 }, (_, i) => `<i class="${i < d ? 'on' : ''}"></i>`).join('');
}

function fmtScore(n: number): string {
  return n.toLocaleString('en-US');
}

function topPctLabel(pct: number): string {
  return `top ${Math.max(1, Math.round(100 - pct * 100))}%`;
}

function countdownText(ms: number): string {
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function renderPuzzleHud() {
  if (!dailyRun) return;
  const { ch, status } = dailyRun;
  const info = missionBrief(ch);
  const used = Math.max(1, dailyState.day(ch.day)?.used ?? 1);
  const pips = Array.from({ length: ch.moves }, (_, i) => `<i class="${i < status.movesUsed ? 'used' : ''}"></i>`).join('');
  puzzleHudEl.innerHTML =
    `<div class="ph-row"><span class="ph-glyph">${missionGlyph(MISSIONS[ch.kind].glyph, 16)}</span>` +
    `<span class="ph-title">${info.title}</span><span class="ph-try">Try ${Math.min(used, CHALLENGE_TRIES)}/${CHALLENGE_TRIES}</span></div>` +
    `<div class="ph-goal">${info.objective}</div>` +
    `<div class="ph-row ph-live"><span class="ph-k">Moves</span><span class="ph-moves">${pips}</span>` +
    `<span class="ph-progress${status.cleared ? ' ok' : ''}">${status.progress}</span></div>`;
  puzzleHudEl.classList.remove('hidden');
}

async function startDailyChallenge() {
  sfx.unlock();
  if (net) disconnectNet();
  onlineMode = false;
  activeBot = null;
  resetSeries();
  const day = challengeDay();
  if (dailyState.triesLeft(day) <= 0) {
    showDailyResult(day);
    return;
  }
  const ch = challengeFor(day);
  const e = engineFor(ch, dailyPlayers());
  dailyRun = { ch, moves: [], bestCapture: 0, started: false, status: judge(ch, e, 0, 0) };
  showScreen(screenGame);
  if (!(await mountGame(e, orbStyle, { fromSnapshot: true, daily: true }))) return;
  armDailyBoard(ch);
  showBoardToast(missionBrief(ch).title, '#ffb020');
}

function armDailyBoard(ch: DailyChallenge) {
  if (!renderer) return;
  renderer.setCellTapHandler(onCellTapDaily);
  renderer.setHoverTest((r, c) => !animating && !!engine && engine.currentPlayer().id === YOU && engine.canPlay(r, c));
  renderer.setMarks('goal', ch.targets.length ? ch.targets : null, 0xffb020);
  renderer.setTurnColor(PLAYER_THEMES[0].base, true);
  matchBannerEl.classList.add('hidden');
  renderPuzzleHud();
}

/** Back to the published position for another try, without leaving the board. */
function resetDailyBoard() {
  if (!engine || !renderer || !dailyRun) return;
  const ch = dailyRun.ch;
  engine.loadSnapshot(engineFor(ch, dailyPlayers()).getSnapshot());
  dailyRun = { ch, moves: [], bestCapture: 0, started: false, status: judge(ch, engine, 0, 0) };
  renderer.syncToEngine();
  armDailyBoard(ch);
  animating = false;
}

async function onCellTapDaily(row: number, col: number) {
  if (!engine || !renderer || animating || !dailyRun || dailyRun.status.over) return;
  if (engine.currentPlayer().id !== YOU || !engine.canPlay(row, col)) return;
  const run = dailyRun;
  animating = true;
  sfx.unlock();
  if (!run.started) {
    run.started = true;
    dailyState.startTry(run.ch.day);
  }
  const generation = soundGeneration;
  const result = await applyAndAnimateMove(row, col);
  if (!result || generation !== soundGeneration || !dailyMode || dailyRun !== run || !engine || !renderer) return;
  run.moves.push([row, col]);
  run.bestCapture = Math.max(run.bestCapture, result.captured);

  if (run.ch.kind !== 'demolition' && !engine.gameOver) {
    run.status = { ...judge(run.ch, engine, run.moves.length, run.bestCapture), over: false };
    renderPuzzleHud();
    renderer.setTurnColor(PLAYER_THEMES[1].base);
    await wait(420);
    if (generation !== soundGeneration || dailyRun !== run || !engine) return;
    const reply = rivalMove(engine);
    if (reply) {
      await applyAndAnimateMove(reply.row, reply.col);
      if (generation !== soundGeneration || dailyRun !== run || !engine || !renderer) return;
    }
  }

  run.status = judge(run.ch, engine, run.moves.length, run.bestCapture);
  renderPuzzleHud();
  if (!run.status.over) {
    renderer.setTurnColor(PLAYER_THEMES[0].base);
    animating = false;
    return;
  }
  await finishDailyRun(run, generation);
}

async function finishDailyRun(run: DailyRun, generation: number) {
  // Score it exactly the way the relay will, from the moves alone.
  const check = replayChallenge(run.ch, run.moves.map(([row, col]) => ({ row, col })));
  const final = check.valid ? check : run.status;
  const day = run.ch.day;
  dailyState.finishTry(day, { score: final.score, stars: final.stars, cleared: final.cleared, metric: final.metric, moves: run.moves });
  dailyLast = { day, score: final.score, stars: final.stars, cleared: final.cleared, metric: final.metric };
  if (final.stars > 0) {
    showBoardToast(`${starText(final.stars)}  Mission complete`, PLAYER_THEMES[0].css);
    sfx.win();
    haptics.win();
    renderer?.celebrate(0);
  } else {
    showBoardToast('Mission failed', '#ff3355');
  }
  void submitDailyRun(day, run.moves);
  await wait(final.stars > 0 ? 1600 : 1200);
  if (generation !== soundGeneration || dailyRun !== run) return;
  showDailyResult(day);
}

type RankState = { kind: 'pending' } | { kind: 'offline'; note?: string } | { kind: 'ok'; rank: number; pct: number; players: number; improved: boolean };
let dailyRankState: RankState = { kind: 'pending' };
let dailyBoardData: { day: number; at: number; data: DailyBoardResponse } | null = null;

async function submitDailyRun(day: number, moves: [number, number][]) {
  dailyRankState = { kind: 'pending' };
  paintDailyRank();
  const res = await account.dailySubmit(day, moves);
  if (!res || !res.ok || !res.me) {
    dailyRankState = { kind: 'offline', note: res?.error };
  } else {
    dailyState.setStanding(day, { rank: res.me.rank, pct: res.me.pct, players: res.players });
    dailyRankState = { kind: 'ok', rank: res.me.rank, pct: res.me.pct, players: res.players, improved: res.improved };
  }
  dailyBoardData = null;
  paintDailyRank();
  renderHome();
  if (!screenDailyPage.classList.contains('hidden')) renderDailyPage();
}

function paintDailyRank() {
  const el = document.getElementById('dr-rank');
  if (!el) return;
  const st = dailyRankState;
  if (st.kind === 'pending') {
    el.className = 'dr-rank pending';
    el.innerHTML = '<span class="ro-k">Global</span><b>Scoring your run…</b>';
  } else if (st.kind === 'offline') {
    el.className = 'dr-rank off';
    el.innerHTML = `<span class="ro-k">Global</span><b>${st.note ? escapeHtml(st.note) : 'Offline. Your score is saved on this phone.'}</b>`;
  } else {
    el.className = 'dr-rank ok';
    el.innerHTML =
      `<span class="ro-k">Global rank</span><b>#${fmtScore(st.rank)}<small> of ${fmtScore(st.players)}</small></b>` +
      `<span class="dr-pct">${topPctLabel(st.pct)}</span>`;
  }
}

/** The machine-par line under the score. */
function parLine(ch: DailyChallenge, metric: number, stars: number): string {
  switch (ch.kind) {
    case 'demolition':
      return `Captured ${metric} of a possible ${ch.goal}`;
    case 'wipeout':
      return stars > 0 ? `Wiped out in ${metric} · the machine needed ${ch.par}` : `The rival survived · the machine needed ${ch.par}`;
    default:
      return `Held ${metric} cells · machine par ${ch.par} · ★★★ at ${ch.par + ch.margin}`;
  }
}

function showDailyResult(day: number) {
  const ch = challengeFor(day);
  const rec = dailyState.day(day);
  const state = dailyState.get();
  const last = dailyLast && dailyLast.day === day ? dailyLast : null;
  const bestTry = rec?.tries.slice().sort((a, b) => b.score - a.score)[0];
  const shown = last ?? (bestTry ? { score: bestTry.score, stars: bestTry.stars, cleared: bestTry.cleared, metric: bestTry.metric } : null);
  const stars = shown?.stars ?? 0;
  const left = dailyState.triesLeft(day);
  $('daily-eyebrow').textContent = `Daily #${day} · ${MISSIONS[ch.kind].name}`;
  $('daily-title').textContent = !shown ? 'Daily' : stars === 3 ? 'Flawless' : stars === 2 ? 'Mission complete' : stars === 1 ? 'Cleared' : 'Mission failed';
  $('daily-stars').innerHTML = starIcons(stars, 'big');
  $('daily-score-value').textContent = fmtScore(shown?.score ?? 0);
  $('daily-score-of').textContent = rec && rec.best > (shown?.score ?? 0) ? `best today ${fmtScore(rec.best)}` : 'pts';
  $('daily-verdict').textContent = shown ? parLine(ch, shown.metric, stars) : '';
  if (!last) {
    // Re-opened later: show the stored standing rather than "scoring".
    dailyRankState = rec?.rank ? { kind: 'ok', rank: rec.rank, pct: rec.pct ?? 0, players: rec.players ?? rec.rank, improved: false } : { kind: 'offline' };
  }
  paintDailyRank();
  $('daily-streak-value').textContent = String(dailyState.liveStreak(challengeDay()));
  $('daily-played-value').textContent = String(state.stars);
  $('daily-perfect-value').textContent = String(state.freezes);
  const retry = $('daily-retry-btn');
  retry.classList.toggle('hidden', left <= 0 || stars === 3);
  retry.innerHTML = `<span>Retry</span><small>${left} ${left === 1 ? 'try' : 'tries'} left</small>`;
  $('daily-share-btn').classList.toggle('hidden', !rec?.tries.length);
  const tick = () => ($('daily-countdown').textContent = countdownText(msUntilNextChallenge()));
  tick();
  clearInterval(dailyCountdownTimer);
  dailyCountdownTimer = window.setInterval(tick, 1000);
  showOverlay(screenDaily);
  renderHome();
}

dailyBtn.addEventListener('click', () => {
  sfx.unlock();
  sfx.buttonTap();
  const today = challengeDay();
  const rec = dailyState.day(today);
  if (dailyState.triesLeft(today) <= 0 || rec?.stars === 3) showDailyResult(today);
  else void startDailyChallenge();
});

$('daily-close-btn').addEventListener('click', () => {
  sfx.buttonTap();
  clearInterval(dailyCountdownTimer);
  hideOverlay(screenDaily);
  if (dailyMode) {
    leaveGameScreen();
    showScreen(screenDailyPage);
  } else if (!screenDailyPage.classList.contains('hidden')) {
    renderDailyPage();
  }
});

$('daily-retry-btn').addEventListener('click', () => {
  sfx.buttonTap();
  clearInterval(dailyCountdownTimer);
  hideOverlay(screenDaily);
  if (dailyMode && dailyRun && dailyRun.ch.day === challengeDay()) resetDailyBoard();
  else void startDailyChallenge();
});

$('daily-share-btn').addEventListener('click', async () => {
  sfx.buttonTap();
  const day = challengeDay();
  const rec = dailyState.day(day);
  if (!rec || !rec.tries.length) return;
  const ch = challengeFor(day);
  const text = challengeShareText(
    ch,
    { stars: rec.stars, score: rec.best },
    { rank: rec.rank, pct: rec.pct, streak: dailyState.liveStreak(day) },
    PUBLIC_ORIGIN
  );
  await openSharePreview(dailyShareData(), `FISSILE Daily #${day}`, text);
});

/** Swaps a button's label for a moment — "Copied!" and the like. */
function flashButton(btn: HTMLElement, label: string) {
  const original = btn.textContent;
  btn.textContent = label;
  setTimeout(() => {
    btn.textContent = original;
  }, 1500);
}

// ---------- Sharing a match ----------
const screenShare = $('screen-share');
const shareImgEl = $<HTMLImageElement>('share-img');
const shareLoadingEl = $('share-loading');
const shareGoBtn = $<HTMLButtonElement>('share-go-btn');
let pendingShare: { blob: Blob; title: string; text: string; url: string } | null = null;

/** The player block every card ends with: name, face, rank. */
function sharePlayer(nameOverride?: string) {
  const p = account.profile;
  const rank = p ? rankFor(p.rating) : null;
  return {
    playerName: nameOverride ?? (p?.name || callsign || 'Player'),
    avatarKey: crewFor(p?.avatar || (p ? defaultAvatarFor(p.id) : DEFAULT_AVATAR)),
    rankKey: rank?.key ?? '',
    rankLine: rank && p ? `${rank.name} · ${p.rating.toLocaleString()} pts` : 'Unranked',
  };
}

const SHARE_HOST = PUBLIC_ORIGIN.replace(/^https?:\/\//, '');

function boardCells(grid: { owner: number | null; orbs: number }[][], ids: number[]): ShareCell[][] {
  return grid.map((row) => row.map((c) => ({ owner: c.owner === null ? -1 : ids.indexOf(c.owner), count: c.orbs })));
}

/** The finished match as a story card. */
function matchShareData(): ShareCardData | null {
  if (!engine) return null;
  const winner = engine.winner;
  const me = localSeatId();
  const local = !onlineMode && !activeBot && !GAME_MODES[modeKey].solo;
  const iWon = winner !== null && winner === me;
  const cpu = activeBot?.id.startsWith('cpu-') ? CPU_LEVELS[Number(activeBot.id.slice(4))] : null;
  const solo = !onlineMode && GAME_MODES[modeKey].solo;
  const chain = matchBestChain;
  const winnerName = engine.players.find((p) => p.id === winner)?.name ?? 'Someone';
  const ids = engine.players.map((p) => p.id);
  const subject = local ? winner ?? me : me;
  const cells = engine.grid.flat().filter((c) => c.owner === subject).length;

  let tag = 'LOCAL MATCH';
  let headline = `${winnerName} won our match.`;
  if (cpu) {
    tag = `VS NOVA · ${cpu.name.toUpperCase()}`;
    headline = iWon ? `I beat Nova on ${cpu.name}.` : `Nova got me on ${cpu.name}.`;
  } else if (solo) {
    tag = `SURVIVAL · ROUND ${Math.max(1, survivalRound - (iWon ? 1 : 0))}`;
    headline = iWon ? 'I outlasted the system.' : 'The system got me. This time.';
  } else if (onlineMode) {
    tag = activeBot ? 'QUICK MATCH' : 'ONLINE MATCH';
    headline = iWon ? 'Won an online match.' : 'Lost a close one online.';
  }
  return {
    tag,
    heroLabel: chain >= 2 ? 'LONGEST CHAIN' : 'RESULT',
    hero: chain >= 2 ? `×${chain}` : iWon || local ? 'WIN' : 'GG',
    headline,
    sub: iWon || local ? 'Think you can top it?' : 'Think you can do better?',
    board: boardCells(engine.grid, ids),
    colors: engine.players.map((p) => colorOf(p.id).css),
    stats: [
      { label: 'RESULT', value: local ? 'Win' : iWon ? 'Win' : 'Loss' },
      { label: 'CELLS', value: String(cells) },
      { label: 'MOVES', value: String(matchTurns) },
    ],
    ...sharePlayer(local ? winnerName : undefined),
    ...(local ? { rankKey: '', rankLine: 'Pass and play' } : {}),
    cta: 'Beat my chain',
    url: SHARE_HOST,
  };
}

/** Today's Daily run as a story card. */
function dailyShareData(): ShareCardData | null {
  const day = challengeDay();
  const rec = dailyState.day(day);
  if (!rec || !rec.tries.length) return null;
  const ch = challengeFor(day);
  const players = dailyPlayers();
  return {
    tag: `DAILY #${day}`,
    heroLabel: 'SCORE',
    hero: fmtScore(rec.best),
    headline: `${starText(rec.stars)} ${MISSIONS[ch.kind].name}`,
    sub: 'Same mission for everyone today. Beat me.',
    board: boardCells(ch.snapshot.grid, players.map((p) => p.id)),
    colors: players.map((p) => colorOf(p.id).css),
    stats: [
      { label: 'STARS', value: `${rec.stars}/3` },
      { label: 'GLOBAL', value: rec.rank ? `#${rec.rank}` : '—' },
      { label: 'STREAK', value: String(dailyState.liveStreak(day)) },
    ],
    ...sharePlayer(),
    cta: 'Beat my score',
    url: SHARE_HOST,
  };
}

/** Builds the card, shows it, and waits for the player to send it. Falls back
 *  to a plain text share if the picture cannot be made on this device. */
async function openSharePreview(data: ShareCardData | null, title: string, text: string) {
  if (!data) return;
  pendingShare = null;
  shareImgEl.removeAttribute('src');
  shareLoadingEl.classList.remove('hidden');
  shareGoBtn.disabled = true;
  showOverlay(screenShare);
  try {
    const blob = await renderShareCard(data);
    pendingShare = { blob, title, text, url: PUBLIC_ORIGIN };
    shareImgEl.src = URL.createObjectURL(blob);
    shareLoadingEl.classList.add('hidden');
    shareGoBtn.disabled = false;
  } catch (err) {
    console.warn('Share card failed, sharing text instead:', err);
    hideOverlay(screenShare);
    await share({ title, text, url: PUBLIC_ORIGIN });
  }
}

shareGoBtn.addEventListener('click', async () => {
  sfx.buttonTap();
  if (!pendingShare) return;
  const outcome = await shareImage(pendingShare.blob, {
    title: pendingShare.title,
    text: pendingShare.text,
    url: pendingShare.url,
    filename: 'fissile-result.png',
  });
  if (outcome === 'saved') flashButton(shareGoBtn, 'Saved!');
});

$('share-close-btn').addEventListener('click', () => {
  sfx.buttonTap();
  hideOverlay(screenShare);
  if (shareImgEl.src) URL.revokeObjectURL(shareImgEl.src);
  shareImgEl.removeAttribute('src');
  pendingShare = null;
});

$('win-share-btn').addEventListener('click', async () => {
  sfx.buttonTap();
  if (!engine) return;
  const winner = engine.winner;
  const iWon = winner !== null && winner === localSeatId();
  const chain = matchBestChain;
  let text: string;
  if (activeBot && activeBot.id.startsWith('cpu-')) {
    const level = CPU_LEVELS[Number(activeBot.id.slice(4))]?.name.toLowerCase() ?? 'tough';
    text = iWon
      ? `I just beat Nova on ${level} in FISSILE${chain >= 2 ? ` with a ×${chain} chain reaction` : ''} 💥 Think you can?`
      : `Nova got me on ${level} in FISSILE 😤 Can you beat her?`;
  } else if (onlineMode) {
    text = iWon
      ? `Won an online FISSILE match${chain >= 2 ? ` with a ×${chain} chain` : ''} 💥 Come play me.`
      : `Lost an online FISSILE match by a whisker. Rematch? 💥`;
  } else {
    const name = engine.players.find((p) => p.id === winner)?.name ?? 'Someone';
    text = `${name} won our FISSILE match${chain >= 2 ? ` — biggest chain ×${chain}` : ''} 💥 Chain reaction strategy, free on Android.`;
  }
  await openSharePreview(matchShareData(), 'FISSILE', text);
});

// ---------- Android back button ----------
onBackButton(() => {
  if (intro) {
    // During a search Back cancels it; otherwise it skips to the board.
    if (searchHud) void cancelQuickMatch();
    else intro.skip();
    return true;
  }
  if (!screenConfirm.classList.contains('hidden')) {
    closeConfirm(false);
    return true;
  }
  // Topmost first: sheets, then the result card, then the screen under it.
  const sheets: [HTMLElement, string][] = [
    [screenShare, 'share-close-btn'],
    [screenNovaWelcome, 'nova-later-btn'],
    [screenDaily, 'daily-close-btn'],
    [screenHowto, 'howto-close-btn'],
    [screenSettings, 'settings-close-btn'],
  ];
  for (const [el, close] of sheets) {
    if (!el.classList.contains('hidden')) {
      $(close).click();
      return true;
    }
  }
  if (!tauntPaletteEl.classList.contains('hidden') || !chatPaletteEl.classList.contains('hidden')) {
    setTauntPaletteOpen(false);
    setChatPaletteOpen(false);
    return true;
  }
  if (!screenWin.classList.contains('hidden')) {
    $('win-menu-btn').click();
    return true;
  }
  if (!screenGame.classList.contains('hidden')) {
    // A match is the one place a stray back press costs something, so it
    // asks first.
    $('back-btn').click();
    return true;
  }
  if (!screenLobby.classList.contains('hidden')) {
    $('lobby-back-btn').click();
    return true;
  }
  if (!screenRanked.classList.contains('hidden')) {
    $('ranked-back-btn').click();
    return true;
  }
  if (!screenCpu.classList.contains('hidden')) {
    $('cpu-close-btn').click();
    return true;
  }
  if (!screenSetup.classList.contains('hidden')) {
    $('setup-close-btn').click();
    return true;
  }
  if (!screenLocal.classList.contains('hidden')) {
    $('local-close-btn').click();
    return true;
  }
  // Any tab but Play goes back to Play; on Play, back leaves the app.
  const current = ALL_SCREENS.find((el) => !el.classList.contains('hidden')) ?? null;
  const tab = tabOf(current);
  if (tab && tab !== 'play') {
    goTab('play');
    return true;
  }
  // On the home screen, back would close the game: ask first.
  void confirmDialog({
    title: 'Exit FISSILE?',
    body: 'Do you want to close the game?',
    ok: 'Exit',
    cancel: 'Stay',
  }).then((ok) => {
    if (ok) exitApp();
  });
  return true;
});

/** A room code arrived as a link — from a chat app, a QR code, anywhere. */
function openRoomFromLink(code: string) {
  if (!/^[A-Z0-9]{3,8}$/.test(code)) return;
  if (!screenGame.classList.contains('hidden') && engine && !engine.gameOver) {
    // Never yank someone out of a live match. The code waits in the box.
    joinCodeInput.value = code;
    return;
  }
  joinCodeInput.value = code;
  $('play-online-btn').click();
}


// ---------- Graphics settings ----------
const fpsMeterEl = $('fps-meter');
const gfxPresetGroup = $('gfx-preset-group');
const gfxResGroup = $('gfx-res-group');
const gfxAaGroup = $('gfx-aa-group');
const gfxShadowGroup = $('gfx-shadow-group');
const gfxOrbGroup = $('gfx-orb-group');
const gfxGlowGroup = $('gfx-glow-group');
const gfxParticleGroup = $('gfx-particle-group');
const gfxFpsGroup = $('gfx-fps-group');
const gfxShowFpsGroup = $('gfx-showfps-group');

const TIER_NAMES: Record<string, string> = { ultra: 'Ultra', high: 'High', medium: 'Medium', low: 'Low' };

let gpuLabel: string | null = null;
/** The GPU the board is drawn on, named the way a player would recognise it.
 *  Software rasterisers are called out, because that is the one answer that
 *  explains a slow board. */
function gpuName(): string {
  if (gpuLabel !== null) return gpuLabel;
  let raw = renderer?.gpuName() || '';
  if (!raw) {
    try {
      const canvas = document.createElement('canvas');
      const gl = (canvas.getContext('webgl2') || canvas.getContext('webgl')) as WebGLRenderingContext | null;
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        raw = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    } catch {
      raw = '';
    }
  }
  if (/swiftshader|llvmpipe|software/i.test(raw)) {
    gpuLabel = 'software rendering';
    return gpuLabel;
  }
  // "ANGLE (Vendor, Model (0x1234) Direct3D11 …)" → "Model"
  const angle = raw.match(/^ANGLE \(([^,]+),\s*([^,]+?)(?:\s*\(0x[0-9a-f]+\))?(?:\s+Direct3D.*|\s+OpenGL.*|,.*)?\)?$/i);
  gpuLabel = (angle ? angle[2] : raw).replace(/\s+/g, ' ').trim().slice(0, 40);
  return gpuLabel;
}

function renderGraphicsSettings() {
  const s = getGraphics();
  const d = currentDetail();
  markSegment(gfxPresetGroup, 'gfxPreset', s.preset);
  markSegment(gfxResGroup, 'gfxRes', String(d.resolution));
  markSegment(gfxAaGroup, 'gfxAa', d.antialias ? '1' : '0');
  markSegment(gfxShadowGroup, 'gfxShadow', d.shadows);
  markSegment(gfxOrbGroup, 'gfxOrb', d.orbDetail);
  markSegment(gfxGlowGroup, 'gfxGlow', d.glow ? '1' : '0');
  markSegment(gfxParticleGroup, 'gfxParticles', d.particles);
  markSegment(gfxFpsGroup, 'gfxFps', String(s.fps));
  markSegment(gfxShowFpsGroup, 'gfxShowfps', s.showFps ? '1' : '0');
  gfxCellColorEl.checked = s.cellColor;

  const gpu = gpuName();
  $('gfx-gpu').textContent = gpu ? `GPU · ${gpu}` : '';
  const note =
    s.preset === 'auto'
      ? `Auto is drawing at ${TIER_NAMES[currentAutoTier()]} — the best your phone holds smoothly. It steps down on its own if frames drop.`
      : s.preset === 'custom'
        ? 'Custom — your own mix. Pick a preset to reset every control.'
        : `${TIER_NAMES[s.preset]} — fixed. Auto would adjust to keep play smooth.`;
  $('gfx-note').textContent = note;
  const pr = pixelRatioFor(d, window.devicePixelRatio || 1);
  $('gfx-res-px').textContent = `${Math.round(window.innerWidth * pr)}×${Math.round(window.innerHeight * pr)}`;
}

onSegmentPick(gfxPresetGroup, (el) => {
  const preset = el.dataset.gfxPreset as GraphicsPreset;
  // Choosing Auto again means "measure again": forget the tier it settled on.
  setGraphics(preset === 'auto' ? { preset, autoTier: null } : { preset });
  renderGraphicsSettings();
});

/** Any individual control turns the preset into Custom, starting from what
 *  was on screen — so only the control touched actually changes. */
function setDetail(patch: Partial<GraphicsDetail>) {
  setGraphics({ preset: 'custom', custom: { ...currentDetail(), ...patch } });
  renderGraphicsSettings();
}

onSegmentPick(gfxResGroup, (el) => setDetail({ resolution: Number(el.dataset.gfxRes) }));
onSegmentPick(gfxAaGroup, (el) => setDetail({ antialias: el.dataset.gfxAa === '1' }));
onSegmentPick(gfxShadowGroup, (el) => setDetail({ shadows: el.dataset.gfxShadow as ShadowLevel }));
onSegmentPick(gfxOrbGroup, (el) => setDetail({ orbDetail: el.dataset.gfxOrb as OrbDetail }));
onSegmentPick(gfxGlowGroup, (el) => setDetail({ glow: el.dataset.gfxGlow === '1' }));
onSegmentPick(gfxParticleGroup, (el) => setDetail({ particles: el.dataset.gfxParticles as ParticleLevel }));
onSegmentPick(gfxFpsGroup, (el) => {
  setGraphics({ fps: Number(el.dataset.gfxFps) as FpsCap });
  renderGraphicsSettings();
});
const gfxCellColorEl = $<HTMLInputElement>('gfx-cellcolor');
gfxCellColorEl.addEventListener('change', () => {
  sfx.buttonTap();
  setGraphics({ cellColor: gfxCellColorEl.checked });
});

onSegmentPick(gfxShowFpsGroup, (el) => {
  setGraphics({ showFps: el.dataset.gfxShowfps === '1' });
  renderGraphicsSettings();
});

// Whoever changes the settings — this sheet, or Auto stepping down mid-match —
// the meter and an open sheet follow.
onGraphicsChange(() => {
  fpsMeterEl.classList.toggle('hidden', !getGraphics().showFps || !renderer);
  if (!screenSettings.classList.contains('hidden')) renderGraphicsSettings();
});


// ---------- Navigation ----------
/*
 * Five top-level pages behind a tab bar, two pushed pages (the ranked queue
 * and a room's lobby) with a back header, and full-screen play. Sheets —
 * match setup, difficulty, settings, how to play, a puzzle result — open
 * over whatever page you are on and close back onto it.
 *
 * Moving between tabs slides in the direction of the tab you picked; pushing
 * a page slides it in from the right and going back slides it out. One rule
 * per kind of move, so the motion always says where you went.
 */
type TabKey = 'play' | 'daily' | 'online' | 'ranks' | 'profile';
const TAB_ORDER: TabKey[] = ['play', 'daily', 'online', 'ranks', 'profile'];
const TAB_SCREENS: Record<TabKey, HTMLElement> = {
  play: screenMenu,
  daily: screenDailyPage,
  online: screenOnline,
  ranks: screenBoards,
  profile: screenProfile,
};
const TRANSITIONS = ['screen-in', 'enter-left', 'enter-right', 'enter-push', 'enter-pop'];

function tabOf(el: HTMLElement | null): TabKey | null {
  if (!el) return null;
  return TAB_ORDER.find((k) => TAB_SCREENS[k] === el) ?? null;
}

function transitionFor(from: HTMLElement | null, to: HTMLElement): string {
  const fromTab = tabOf(from);
  const toTab = tabOf(to);
  if (fromTab && toTab) return TAB_ORDER.indexOf(toTab) > TAB_ORDER.indexOf(fromTab) ? 'enter-right' : 'enter-left';
  if (to.classList.contains('sub-page')) return 'enter-push';
  if (from?.classList.contains('sub-page') && toTab) return 'enter-pop';
  return 'screen-in';
}

function syncTabbar(el: HTMLElement) {
  const tab = tabOf(el);
  const wasShowing = document.body.classList.contains('with-tabbar');
  document.body.classList.toggle('with-tabbar', tab !== null);
  tabbarEl.querySelectorAll<HTMLElement>('.tab').forEach((b) => {
    const on = b.dataset.tab === tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-current', on ? 'page' : 'false');
  });
  if (!tab) return;
  const index = TAB_ORDER.indexOf(tab);
  tabbarEl.style.setProperty('--tab-i', String(index));
  // Glide between tabs; snap when the bar is only now appearing, so the
  // highlight never sweeps in from wherever it was left on another screen.
  placeTabIndicator(wasShowing && indicatorIndex >= 0, index);
}

/**
 * The highlight behind the active tab, flowing to the next one.
 *
 * Its two edges move separately: the edge on the side it is travelling
 * towards leaves first and fast, the trailing edge follows more slowly, so
 * for a moment it stretches across both tabs — a drop of liquid flowing over —
 * before settling with a small spring. Edge positions are measured from the
 * real tab buttons, so it lands exactly whatever the bar's size or
 * orientation (a bottom pill on phones, a side pill on wide screens).
 */
let indicatorIndex = -1;
function placeTabIndicator(animate: boolean, index = indicatorIndex) {
  const active = tabbarEl.querySelectorAll<HTMLElement>('.tab')[index];
  const bar = tabbarEl.getBoundingClientRect();
  if (!active || bar.width === 0) return;
  const r = active.getBoundingClientRect();
  const count = tabbarEl.querySelectorAll('.tab').length;
  tabbarEl.classList.toggle('flow-fwd', index > indicatorIndex);
  tabbarEl.classList.toggle('flow-back', index < indicatorIndex);
  tabbarEl.classList.toggle('flow-snap', !animate);
  // Concentric with the bar: wherever the highlight meets the bar's edge it
  // keeps the same gap (GAP from the outer edge, border included), so its
  // rounded ends run parallel to the bar's (radius = bar radius − GAP).
  // Between neighbouring tabs it keeps a small gap of its own.
  const GAP = 5;
  const SEP = 2;
  const vertical = bar.height > bar.width;
  const first = index === 0;
  const last = index === count - 1;
  let x0: number, x1: number, y0: number, y1: number;
  if (vertical) {
    x0 = bar.left + GAP;
    x1 = bar.right - GAP;
    y0 = first ? bar.top + GAP : r.top + SEP;
    y1 = last ? bar.bottom - GAP : r.bottom - SEP;
  } else {
    y0 = bar.top + GAP;
    y1 = bar.bottom - GAP;
    x0 = first ? bar.left + GAP : r.left + SEP;
    x1 = last ? bar.right - GAP : r.right - SEP;
  }
  // Positions are from the padding box, inside the border.
  const bw = tabbarEl.clientLeft;
  const bh = tabbarEl.clientTop;
  const set = (k: string, v: number) => tabbarEl.style.setProperty(k, `${Math.round(v * 2) / 2}px`);
  set('--ind-l', x0 - bar.left - bw);
  set('--ind-r', bar.right - x1 - bw);
  set('--ind-t', y0 - bar.top - bh);
  set('--ind-b', bar.bottom - y1 - bh);
  if (!animate) {
    void tabbarEl.offsetWidth; // commit the snapped position before re-enabling motion
    tabbarEl.classList.remove('flow-snap');
  }
  indicatorIndex = index;
}

// Rotating a phone or resizing a window moves the tabs; the highlight follows
// without animating.
new ResizeObserver(() => placeTabIndicator(false)).observe(tabbarEl);

/** Data a page needs fresh each time it is arrived at. */
function onScreenEnter(el: HTMLElement, from: HTMLElement | null) {
  if (from === screenDailyPage && el !== screenDailyPage) {
    clearInterval(dailyPageTimer);
    dailyPageTimer = 0;
  }
  if (el === from) return;
  if (el === screenDailyPage) {
    renderDailyPage();
  } else if (el === screenOnline) {
    setQuickSearching(false);
    hideQuickFallback();
    // Before the round trip, not after: the card's job is to be in place
    // already when the account lands.
    showAccountSkeleton();
    void refreshRooms();
    void renderPresence();
    void renderInvites();
    // The guest account is minted on first visiting Online, not at boot: a
    // player who only ever plays locally never gets one.
    void ensureAccount();
  } else if (el === screenBoards) {
    friendMsgEl.textContent = '';
    // Draw straight away from what we know, then again once the account lands.
    rankEnterPending = true;
    renderRankHero();
    void ensureAccount().then(() => renderBoards());
  } else if (el === screenProfile) {
    void renderProfile();
  }
}

/** A tab was chosen by the player. Choosing the tab you are already on
 *  scrolls its page back to the top, as every app's tab bar does. */
function goTab(tab: TabKey) {
  sfx.unlock();
  const el = TAB_SCREENS[tab];
  if (!el.classList.contains('hidden')) {
    el.querySelector<HTMLElement>('.page-body')?.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  if (tab === 'online') clearOnlineError();
  showScreen(el);
}

tabbarEl.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('.tab');
  if (!btn?.dataset.tab) return;
  sfx.buttonTap();
  goTab(btn.dataset.tab as TabKey);
});

// ---------- Daily page ----------
let dailyPageTimer = 0;
let dailyBoardTab: 'day' | 'week' = 'day';
let dailyBoardOffline = false;
let dailyPreview: { day: number; svg: string } | null = null;

/** The day's board as the game draws it: tiles on the slate plate, glossy
 *  orbs in the owner's colour (lit from the top left, like the 3D marbles),
 *  a ring on cells one orb from bursting, and the mission's cores or zone in
 *  amber. Flat SVG, so the menu never runs WebGL (BRAND-STYLE §6). */
function challengeSvg(ch: DailyChallenge): string {
  const cell = 34;
  const gap = 5;
  const pad = 12;
  const w = ch.cols * (cell + gap) - gap + pad * 2;
  const h = ch.rows * (cell + gap) - gap + pad * 2;
  const kinds = ch.snapshot.kinds;
  const isTarget = (r: number, c: number) => ch.targets.some((t) => t.row === r && t.col === c);
  const zone = ch.kind === 'cleanse';
  const owners = new Set<number>();
  for (const row of ch.snapshot.grid) for (const d of row) if (d.owner !== null && d.orbs > 0) owners.add(d.owner);
  const theme = (o: number) => PLAYER_THEMES[o % PLAYER_THEMES.length].css;
  const defs: string[] = [
    `<linearGradient id="dpc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d2530"/><stop offset="1" stop-color="#141a22"/></linearGradient>`,
    `<radialGradient id="dpplate" cx="50%" cy="0%" r="110%"><stop offset="0" stop-color="#22303f"/><stop offset="1" stop-color="#151e29"/></radialGradient>`,
  ];
  for (const o of owners) {
    const c = theme(o);
    defs.push(
      `<radialGradient id="dpo${o}" cx="36%" cy="30%" r="72%"><stop offset="0" stop-color="#ffffff" stop-opacity=".95"/>` +
        `<stop offset=".18" stop-color="${c}" stop-opacity="1"/><stop offset=".7" stop-color="${c}"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>`,
      `<radialGradient id="dpg${o}"><stop offset="0" stop-color="${c}" stop-opacity=".55"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`
    );
  }
  const parts: string[] = [
    `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" role="img"><defs>${defs.join('')}</defs>`,
    `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="10" fill="url(#dpplate)" stroke="#2b3a4b" stroke-width="1"/>`,
  ];
  for (let r = 0; r < ch.rows; r++) {
    for (let c = 0; c < ch.cols; c++) {
      if (kinds?.[r]?.[c] === 'void') continue;
      const x = pad + c * (cell + gap);
      const y = pad + r * (cell + gap);
      const data = ch.snapshot.grid[r][c];
      const owned = data.owner !== null && data.orbs > 0;
      const css = owned ? theme(data.owner!) : '';
      parts.push(`<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="5" fill="url(#dpc)"/>`);
      if (owned) parts.push(`<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="5" fill="${css}" opacity="0.16"/>`);
      parts.push(`<path d="M${x + 5} ${y + 0.5}h${cell - 10}" stroke="#fff" stroke-opacity=".07" stroke-width="1"/>`);
      if (zone && isTarget(r, c)) {
        parts.push(`<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="5" fill="#ffb020" opacity="0.13"/>`);
      }
      if (owned) {
        let mass = 0;
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const rr = r + dr;
          const cc = c + dc;
          if (rr >= 0 && cc >= 0 && rr < ch.rows && cc < ch.cols && kinds?.[rr]?.[cc] !== 'void') mass++;
        }
        const cx = x + cell / 2;
        const cy = y + cell / 2;
        const hot = data.orbs >= mass - 1;
        parts.push(`<circle cx="${cx}" cy="${cy}" r="${cell * (hot ? 0.62 : 0.5)}" fill="url(#dpg${data.owner})"/>`);
        if (hot) parts.push(`<circle cx="${cx}" cy="${cy}" r="${cell * 0.43}" fill="none" stroke="${css}" stroke-opacity="0.6" stroke-width="1.2"/>`);
        const rad = data.orbs > 1 ? cell * 0.17 : cell * 0.21;
        for (const [ox, oy] of layoutFor(data.orbs)) {
          const ex = cx + ox * cell * 0.34;
          const ey = cy + oy * cell * 0.34;
          parts.push(`<ellipse cx="${ex + rad * 0.12}" cy="${ey + rad * 0.85}" rx="${rad * 0.85}" ry="${rad * 0.32}" fill="#000" opacity=".35"/>`);
          parts.push(`<circle cx="${ex}" cy="${ey}" r="${rad}" fill="url(#dpo${data.owner})"/>`);
        }
      }
      if (isTarget(r, c)) {
        if (zone) {
          parts.push(`<rect x="${x + 0.75}" y="${y + 0.75}" width="${cell - 1.5}" height="${cell - 1.5}" rx="5" fill="none" stroke="#ffb020" stroke-width="1.5" stroke-dasharray="4 3"/>`);
        } else {
          const cx = x + cell / 2;
          const cy = y + cell / 2;
          const s = cell * 0.5;
          parts.push(
            `<path d="M${cx} ${cy - s} L${cx + s} ${cy} L${cx} ${cy + s} L${cx - s} ${cy} Z" fill="#ffb020" fill-opacity=".08" stroke="#ffb020" stroke-width="2" style="filter:drop-shadow(0 0 4px rgba(255,176,32,.8))"/>`
          );
        }
      }
    }
  }
  parts.push('</svg>');
  return parts.join('');
}

/* The day's board as a still from the game's own renderer: the real tiles,
 * orbs, critical rings and the mission's amber marks, exactly as the match
 * opens. Rendered once off screen into an image, then the renderer is thrown
 * away, so the menu never keeps WebGL running (BRAND-STYLE §6). Kept for the
 * day on this device; the SVG drawing stands in until it is ready, and stays
 * if WebGL is unavailable. */
const DAILY_SHOT_KEY = 'fissile.dailyShot.v1';
let dailyShot: { day: number; url: string } | null = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(DAILY_SHOT_KEY) || 'null');
    return v && typeof v.day === 'number' && typeof v.url === 'string' ? v : null;
  } catch {
    return null;
  }
})();
let dailyShotBusy: number | null = null;

async function dailyBoardShot(ch: DailyChallenge): Promise<string | null> {
  if (dailyShot?.day === ch.day) return dailyShot.url;
  if (dailyShotBusy === ch.day) return null;
  dailyShotBusy = ch.day;
  let host: HTMLDivElement | null = null;
  let shot: import('./render3d/ThreeRenderer').ThreeRenderer | null = null;
  try {
    const { ThreeRenderer: Renderer } = await import('./render3d/ThreeRenderer');
    const e = engineFor(ch, dailyPlayers());
    const W = 420;
    const H = Math.round((W * (ch.rows + 1.2)) / (ch.cols + 1.2));
    host = document.createElement('div');
    host.style.cssText = `position:fixed;left:-10000px;top:0;width:${W}px;height:${H}px;pointer-events:none;opacity:0`;
    document.body.appendChild(host);
    const themeOf = (id: number) => {
      const pl = e.players.find((x) => x.id === id);
      return PLAYER_THEMES.find((t) => t.base === pl?.color) ?? PLAYER_THEMES[id % PLAYER_THEMES.length];
    };
    shot = new Renderer(e, themeOf, orbStyle);
    await shot.init(host);
    shot.syncToEngine();
    shot.setMarks('goal', ch.targets.length ? ch.targets : null, 0xffb020);
    shot.setTurnColor(PLAYER_THEMES[0].base, true);
    // Let the marks and halos ease in before the still is taken.
    await new Promise((r) => setTimeout(r, 900));
    const url = shot.snapshot('image/webp', 0.9);
    if (!url.startsWith('data:image')) return null;
    dailyShot = { day: ch.day, url };
    try {
      localStorage.setItem(DAILY_SHOT_KEY, JSON.stringify(dailyShot));
    } catch {
      /* storage full: kept for this session only */
    }
    return url;
  } catch (err) {
    console.warn('[daily] board still skipped:', err);
    return null;
  } finally {
    try {
      shot?.destroy();
    } catch {
      /* already gone */
    }
    host?.remove();
    if (dailyShotBusy === ch.day) dailyShotBusy = null;
  }
}

function showDailyBoard(ch: DailyChallenge) {
  const el = $('dp-preview');
  if (dailyShot?.day === ch.day) {
    el.classList.add('is-shot');
    el.innerHTML = `<img src="${dailyShot.url}" alt="" decoding="async" />`;
    return;
  }
  if (!dailyPreview || dailyPreview.day !== ch.day) dailyPreview = { day: ch.day, svg: challengeSvg(ch) };
  el.classList.remove('is-shot');
  el.innerHTML = dailyPreview.svg;
  void dailyBoardShot(ch).then((url) => {
    if (!url || challengeDay() !== ch.day || screenDailyPage.classList.contains('hidden')) return;
    el.classList.add('is-shot', 'shot-in');
    el.innerHTML = `<img src="${url}" alt="" decoding="async" />`;
  });
}

function boardRowHtml(row: DailyRow, rank: number, unit: 'day' | 'week', mine: boolean): string {
  const right =
    unit === 'day'
      ? `<span class="db-stars">${starIcons(row.stars, 'sm')}</span><b class="db-score">${fmtScore(row.score)}</b>`
      : `<span class="db-days">${row.days ?? 1}d</span><b class="db-score">${fmtScore(row.score)}</b>`;
  return (
    `<li class="db-row${mine ? ' mine' : ''}${rank <= 3 ? ' podium p' + rank : ''}">` +
    `<span class="db-rank">${rank}</span>` +
    `<span class="db-av">${avatarSvg(row.avatar, 28)}</span>` +
    `<span class="db-name">${escapeHtml(row.name)}</span>${right}</li>`
  );
}

function renderDailyBoard() {
  const list = $('dp-board');
  const meta = $('dp-board-meta');
  const meRow = $('dp-me-row');
  const data = dailyBoardData?.data;
  document.querySelectorAll<HTMLElement>('#dp-seg [data-board]').forEach((b) => b.classList.toggle('on', b.dataset.board === dailyBoardTab));
  if (!data) {
    meta.textContent = dailyBoardOffline ? 'Offline. The board comes back with the connection.' : 'Loading the world…';
    list.innerHTML = '';
    meRow.classList.add('hidden');
    return;
  }
  const myId = account.credentials?.id;
  const rows = dailyBoardTab === 'day' ? data.top : data.weekTop;
  const players = dailyBoardTab === 'day' ? data.players : data.weekPlayers;
  const me = dailyBoardTab === 'day' ? data.me : data.weekMe;
  meta.textContent = players ? `${fmtScore(players)} ${players === 1 ? 'player' : 'players'} ${dailyBoardTab === 'day' ? 'today' : 'this week'}` : 'No scores yet. Be the first.';
  list.innerHTML = rows.slice(0, 10).map((r, i) => boardRowHtml(r, i + 1, dailyBoardTab, r.id === myId)).join('');
  const shownMine = rows.slice(0, 10).some((r) => r.id === myId);
  if (me && !shownMine && myId) {
    const name = account.profile?.name ?? 'You';
    const row: DailyRow = { id: myId, name, avatar: myAvatarKey(), score: me.score, stars: me.stars, at: 0, days: me.days };
    meRow.innerHTML = `<ol class="dp-board">${boardRowHtml(row, me.rank, dailyBoardTab, true)}</ol>`;
    meRow.classList.remove('hidden');
  } else {
    meRow.classList.add('hidden');
  }
}

async function loadDailyBoard(force = false) {
  const day = challengeDay();
  if (!force && dailyBoardData && dailyBoardData.day === day && Date.now() - dailyBoardData.at < 60_000) {
    renderDailyBoard();
    renderLeague();
    return;
  }
  renderDailyBoard();
  const data = await account.dailyBoard(day);
  dailyBoardOffline = !data;
  dailyBoardData = data ? { day, at: Date.now(), data } : null;
  if (data && data.me) dailyState.setStanding(day, { rank: data.me.rank, pct: data.me.pct, players: data.players });
  if (!screenDailyPage.classList.contains('hidden')) {
    if (!data) $('dp-board-meta').textContent = 'Offline. The board comes back with the connection.';
    else renderDailyBoard();
    renderLeague();
  }
}

function renderLeague() {
  const data = dailyBoardData?.data;
  const wm = data?.weekMe;
  const nameEl = $('dp-league-name');
  const subEl = $('dp-league-sub');
  const barEl = $('dp-league-bar');
  if (!wm) {
    nameEl.textContent = 'Unplaced';
    nameEl.dataset.league = '';
    subEl.textContent = 'Finish a mission to join this week’s league.';
    barEl.style.setProperty('--p', '0');
    return;
  }
  const lg = leagueFor(wm.pct);
  const idx = LEAGUES.findIndex((l) => l.key === lg.key);
  const next = LEAGUES[idx + 1];
  nameEl.textContent = lg.name;
  nameEl.dataset.league = lg.key;
  subEl.textContent = next
    ? `#${fmtScore(wm.rank)} of ${fmtScore(data!.weekPlayers)} · top ${Math.round((1 - next.min) * 100)}% reaches ${next.name}`
    : `#${fmtScore(wm.rank)} of ${fmtScore(data!.weekPlayers)} · the top of the world`;
  const lo = lg.min;
  const hi = next ? next.min : 1;
  barEl.style.setProperty('--p', String(Math.max(0.04, Math.min(1, (wm.pct - lo) / Math.max(0.0001, hi - lo)))));
}

function renderDailyPage() {
  const today = challengeDay();
  const ch = challengeFor(today);
  const info = missionBrief(ch);
  const meta = MISSIONS[ch.kind];
  const rec = dailyState.day(today);
  const state = dailyState.get();
  const left = dailyState.triesLeft(today);
  const played = !!rec?.tries.length;

  $('dp-kicker').textContent = `Daily · #${today}`;
  $('dp-tag').textContent = `${WEEKDAY[weekdayOf(today)]} · ${meta.tag}`;
  $('dp-glyph').innerHTML = missionGlyph(meta.glyph, 24);
  $('dp-title').textContent = info.title;
  $('dp-diff').innerHTML = diffPips(ch.difficulty);
  $('dp-brief').textContent = info.brief;
  $('dp-objective').textContent = info.objective;
  $('dp-moves').textContent = String(ch.moves);
  $('dp-par').textContent = ch.kind === 'wipeout' ? `${ch.par} mv` : ch.kind === 'demolition' ? String(ch.goal) : String(ch.par);
  $('dp-par-k').textContent = ch.kind === 'demolition' ? 'Perfect shot' : 'Machine par';
  $('dp-tries').innerHTML = Array.from({ length: CHALLENGE_TRIES }, (_, i) => {
    const t = rec?.tries[i];
    const usedOnly = !t && i < (rec?.used ?? 0);
    return `<i class="${t ? (t.cleared ? 'win' : 'used') : usedOnly ? 'used' : i === (rec?.used ?? 0) ? 'now' : ''}"></i>`;
  }).join('');

  showDailyBoard(ch);

  const result = $('dp-result');
  if (played && rec) {
    result.classList.remove('hidden');
    result.innerHTML =
      `<span class="dp-r-stars">${starIcons(rec.stars, 'md')}</span>` +
      `<span class="dp-r-score"><b>${fmtScore(rec.best)}</b><small>pts</small></span>` +
      `<span class="dp-r-rank">${rec.rank ? `#${fmtScore(rec.rank)} · ${topPctLabel(rec.pct ?? 0)}` : 'Not ranked yet'}</span>`;
  } else {
    result.classList.add('hidden');
  }

  const play = $('dp-play-btn');
  const playLabel = play.querySelector('b')!;
  const playSub = play.querySelector('small')!;
  if (left <= 0 || rec?.stars === 3) {
    playLabel.textContent = 'See result';
    playSub.textContent = rec?.stars === 3 ? 'Flawless · come back tomorrow' : 'No tries left today';
  } else if (played) {
    playLabel.textContent = 'Beat your score';
    playSub.textContent = `${left} ${left === 1 ? 'try' : 'tries'} left`;
  } else {
    playLabel.textContent = 'Start mission';
    playSub.textContent = `${CHALLENGE_TRIES} tries · best one counts`;
  }
  $('dp-share-btn').classList.toggle('hidden', !played);

  // Streak and freezes.
  const streak = dailyState.liveStreak(today);
  $('dp-streak').textContent = String(streak);
  $('dp-streak-best').textContent = `Best ${state.bestStreak}`;
  $('dp-freezes').innerHTML = Array.from({ length: MAX_FREEZES }, (_, i) => `<i class="${i < state.freezes ? 'on' : ''}" title="Streak freeze"></i>`).join('');
  const toNext = 7 - (streak % 7);
  $('dp-streak-sub').textContent =
    state.freezes >= MAX_FREEZES ? 'Freezes full. A missed day is covered.' : `${toNext} more ${toNext === 1 ? 'day' : 'days'} banks a freeze`;

  // This week: one cell per day, the mission and your stars.
  const weekStars = dailyState.weekStars(today);
  const monday = weekOf(today) * 7 - 2;
  $('dp-week').innerHTML = weekStars
    .map((s, i) => {
      const day = monday + i;
      const m = missionFor(day);
      const future = day > today;
      const cls = day === today ? 'today' : future ? 'future' : s === null ? 'missed' : 'done';
      const stars = s === null ? '' : `<span class="dw-stars">${'★'.repeat(s)}<em>${'★'.repeat(3 - s)}</em></span>`;
      return (
        `<div class="dw-day ${cls}"><span class="dw-dow">${WEEKDAY[weekdayOf(day)].slice(0, 3)}</span>` +
        `<span class="dw-glyph">${missionGlyph(MISSIONS[m.kind].glyph, 16)}</span>${stars}</div>`
      );
    })
    .join('');
  const weekTotal = weekStars.reduce<number>((a, s) => a + (s ?? 0), 0);
  $('dp-week-total').textContent = `${weekTotal} / 21 ★`;

  // Tomorrow, so there is a reason to come back.
  const tm = missionFor(today + 1);
  $('dp-next-glyph').innerHTML = missionGlyph(MISSIONS[tm.kind].glyph, 20);
  $('dp-next-name').textContent = MISSIONS[tm.kind].name;
  $('dp-next-diff').innerHTML = diffPips(tm.difficulty);

  const tick = () => {
    const ms = msUntilNextChallenge();
    const txt = countdownText(ms);
    $('dp-countdown').textContent = txt;
    $('dp-next-in').textContent = `unlocks in ${txt}`;
    if (challengeDay() !== today && !screenDailyPage.classList.contains('hidden')) renderDailyPage();
  };
  tick();
  clearInterval(dailyPageTimer);
  dailyPageTimer = window.setInterval(tick, 1000);
  renderDailyBoard();
  renderLeague();
  void loadDailyBoard();
}

$('dp-play-btn').addEventListener('click', () => dailyBtn.click());
$('dp-share-btn').addEventListener('click', () => $('daily-share-btn').click());
document.querySelectorAll<HTMLElement>('#dp-seg [data-board]').forEach((b) =>
  b.addEventListener('click', () => {
    sfx.buttonTap();
    dailyBoardTab = b.dataset.board === 'week' ? 'week' : 'day';
    renderDailyBoard();
  })
);

// ---------- Profile page extras ----------
function openSettings() {
  sfx.unlock();
  sfx.buttonTap();
  renderSettings();
  setSettingsTab(settingsTab);
  showOverlay(screenSettings);
}

// Settings is split into sections — Sound, Graphics, Nova, Chat — shown one at
// a time, so the sheet is a short list of choices rather than one long page.
// The last section opened is remembered.
const SETTINGS_TAB_KEY = 'fissile.settingsTab';
let settingsTab = (() => {
  try {
    return localStorage.getItem(SETTINGS_TAB_KEY) || 'sound';
  } catch {
    return 'sound';
  }
})();
function setSettingsTab(key: string) {
  const tabs = screenSettings.querySelectorAll<HTMLElement>('[data-settings-tab]');
  if (![...tabs].some((t) => t.dataset.settingsTab === key)) key = 'sound';
  settingsTab = key;
  tabs.forEach((t) => {
    const on = t.dataset.settingsTab === key;
    t.classList.toggle('active', on);
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  });
  screenSettings.querySelectorAll<HTMLElement>('[data-settings-pane]').forEach((p) => {
    p.classList.toggle('hidden', p.dataset.settingsPane !== key);
  });
  if (key === 'graphics') renderGraphicsSettings();
  if (key === 'sound') {
    screenSettings.querySelectorAll<HTMLInputElement>('[data-settings-sound]').forEach((el) => {
      el.checked = el.dataset.settingsSound === 'fx' ? !sfx.fxMuted : !sfx.musicMuted;
    });
  }
  try {
    localStorage.setItem(SETTINGS_TAB_KEY, key);
  } catch {
    // Session only.
  }
}
screenSettings.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement;
  if (!el.dataset.settingsSound) return;
  if (el.dataset.settingsSound === 'fx') sfx.fxMuted = !el.checked;
  else sfx.musicMuted = !el.checked;
  saveSoundPrefs();
});
screenSettings.querySelector('.settings-tabs')!.addEventListener('click', (e) => {
  const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-settings-tab]');
  if (!tab) return;
  sfx.buttonTap();
  setSettingsTab(tab.dataset.settingsTab!);
  screenSettings.querySelector('.settings-panes')?.scrollTo({ top: 0 });
});
screenSettings.querySelector('.settings-tabs')!.addEventListener('keydown', (e) => {
  const ke = e as KeyboardEvent;
  if (ke.key !== 'ArrowRight' && ke.key !== 'ArrowLeft' && ke.key !== 'ArrowDown' && ke.key !== 'ArrowUp') return;
  const keys = [...screenSettings.querySelectorAll<HTMLElement>('[data-settings-tab]')].map((t) => t.dataset.settingsTab!);
  const step = ke.key === 'ArrowRight' || ke.key === 'ArrowDown' ? 1 : -1;
  const next = keys[(keys.indexOf(settingsTab) + step + keys.length) % keys.length];
  setSettingsTab(next);
  screenSettings.querySelector<HTMLElement>(`[data-settings-tab="${next}"]`)?.focus();
  ke.preventDefault();
});
$('profile-settings-btn').addEventListener('click', openSettings);
// The close key in the sheet's header does exactly what Done does.
$('settings-x').addEventListener('click', () => $('settings-close-btn').click());
// Mid-match: volume, graphics and Nova can be changed without leaving the
// board. Graphics changes apply to the live renderer as they are picked.
$('settings-btn-game').addEventListener('click', openSettings);
$('profile-settings-row').addEventListener('click', openSettings);
$('profile-lesson-row').addEventListener('click', () => void startLesson());
$('lesson-btn').addEventListener('click', () => void startLesson());
$('app-version').textContent = `FISSILE ${__APP_VERSION__}${isNative ? ' · Android' : ''}`;

// ---------- init ----------
selectMode(applyStoredPrefs());
selectLobbyMode(DEFAULT_MODE);
selectQuickMode(DEFAULT_MODE);
initProfile({
  tap: () => sfx.buttonTap(),
  // Renaming happens on the profile itself, through the same save the
  // Online field uses, so both places stay in step.
  currentName: () => account.profile?.name || callsign,
  maxName: MAX_CALLSIGN_LENGTH,
  onRename: (name) => commitCallsign(name),
  // The title screen shows a summary line that includes the account, so it
  // has to be redrawn when the account changes underneath it.
  onChanged: () => renderProfileStrip(),
});
// Every overlay becomes a draggable sheet on a phone. Dismissal routes
// through each panel's own close button rather than a second teardown path,
// so a swipe and a tap can never leave the app in different states.
for (const [screenId, closeId] of [
  ['screen-settings', 'settings-close-btn'],
  ['screen-howto', 'howto-close-btn'],
  ['screen-cpu', 'cpu-close-btn'],
  ['screen-daily', 'daily-close-btn'],
] as const) {
  const screen = $(screenId);
  const card = screen.querySelector<HTMLElement>('.howto-card');
  if (card) attachSheet({ screen, sheet: card, onDismiss: () => $(closeId).click() });
}

// The tutorial is paged, so swiping is how people will try to move through
// it. The buttons stay: a gesture is an accelerant, never the only route.
attachSwipePager({
  surface: $('howto-pages'),
  onSwipe: (dir) => showHowtoPage(howtoPage + dir),
});

buildTauntPalette();
buildChatPalette();
showHowtoPage(0);
renderProfileStrip();
updateMuteIcon();
// showScreen does more than reveal a section now — it starts the home film and
// the renderer prefetch — so the title screen has to be entered through it.
if (!checkRoomLinkParam()) {
  showScreen(screenMenu);
  // First launch only: Nova introduces herself and offers the lesson.
  setTimeout(maybeWelcome, 900);
}
hideSplashWhenPainted();
void initNative({
  onPause: () => sfx.suspend(),
  onResume: () => sfx.resume(),
  onRoomLink: openRoomFromLink,
});
telemetry.start();
exposeDebug();
if (import.meta.env.DEV && new URLSearchParams(location.search).has('powerlab')) void startPowerLab();
// The account, if this device has one, fills in the home screen's name and
// avatar. Deferred past first paint — it is a network round trip, and the
// menu must never wait on one.
setTimeout(() => {
  void account
    .load()
    .then(() => {
      if (!screenMenu.classList.contains('hidden')) renderHome();
      if (account.credentials) void renderInvites();
    })
    .catch(() => {});
}, 1200);

// Registered in production only: in dev the worker would serve yesterday's
// bundle over Vite's, which looks exactly like a broken hot reload. This is
// what makes the game installable — a Play Store TWA is an installed PWA in a
// native wrapper, and Chrome will not offer installation without a fetch
// handler, so without this there is no Android app.
// Not in the installed app: there the whole game already ships inside the
// APK, so a worker would only add a second, staler copy of it.
// ---------- Install as a web app ----------
/* On the website the home screen offers "Install app": Chrome, Edge and
 * Samsung Internet hand over their install prompt (beforeinstallprompt);
 * Safari on iPhone and iPad has none, so there the button explains Add to
 * Home Screen. Hidden in the Android app and once installed. */
if (!isNative) {
  const btn = document.getElementById('install-btn');
  const standalone = () =>
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let deferred: (Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }) | null = null;
  const show = (on: boolean) => btn?.classList.toggle('hidden', !on || standalone());
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as typeof deferred;
    show(true);
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    show(false);
  });
  if (ios) show(true);
  btn?.addEventListener('click', async () => {
    sfx.buttonTap?.();
    if (deferred) {
      const d = deferred;
      deferred = null;
      await d.prompt();
      const { outcome } = await d.userChoice;
      if (outcome === 'accepted') show(false);
      return;
    }
    if (ios) window.alert('To install FISSILE: tap the Share button in Safari, then "Add to Home Screen".');
  });
}

if (import.meta.env.PROD && !isNative && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch((err) => {
      // Never fatal: the game runs perfectly well unregistered, it just is not
      // installable and does not survive losing the connection.
      console.warn('Service worker registration failed:', err);
    });
  });
}

// ---------- Power lab (dev server only) ----------
/* http://localhost:5173/?powerlab — a pass-and-play Chaos board already full
 * of orbs for both sides, and a panel that hands whoever's turn it is any
 * power, as often as you like. For trying the power animations, sounds and
 * standing looks live. Compiled out of production builds. */
async function startPowerLab() {
  if (!import.meta.env.DEV) return;
  writeFlag(WELCOMED_KEY);
  try {
    localStorage.setItem('fissile-welcomed', '1');
  } catch {
    /* storage unavailable */
  }
  numPlayers = 2;
  modeKey = 'chaos';
  customBoard = false;
  boardSizeKey = (new URLSearchParams(location.search).get('size') as BoardSizeKey) || 'medium';
  await new Promise((r) => setTimeout(r, 400));
  document.querySelectorAll('.overlay:not(.hidden)').forEach((el) => el.classList.add('hidden'));
  activeBot = null;
  showScreen(screenGame);
  await startLocalGame();
  labFill();
  labPanel();
}

/** Fills every playable cell: you on one side, the other player on the
 *  other, ragged in the middle, each cell one to (critical − 1) orbs. */
function labFill() {
  if (!engine || !renderer) return;
  const e = engine;
  for (let r = 0; r < e.rows; r++) {
    for (let c = 0; c < e.cols; c++) {
      const cell = e.getCell(r, c);
      if (e.isVoid(r, c)) continue;
      const side = r / (e.rows - 1) + (Math.random() - 0.5) * 0.5;
      const cm = e.criticalMass(r, c);
      cell.owner = side > 0.5 ? 0 : 1;
      cell.orbs = 1 + Math.floor(Math.random() * Math.max(1, cm - 1));
      if (cell.orbs >= cm) cell.orbs = cm - 1;
    }
  }
  if (e.powers) e.powers.effects = [];
  // Both have moved, so nobody counts as knocked out by an empty first turn.
  const moved = (e as unknown as { hasMoved: Set<number> }).hasMoved;
  e.players.forEach((pl) => moved.add(pl.id));
  renderer.syncToEngine();
  renderPowerBar();
}

function labGive(k: PowerKey) {
  if (!engine?.powers || animating) return;
  const id = engine.currentPlayer().id;
  engine.powers.held = [...engine.powers.held.filter(([pid]) => pid !== id), [id, [k]]];
  endAiming();
  renderPowerBar();
  armPower(k);
}

function labPanel() {
  document.getElementById('power-lab')?.remove();
  const el = document.createElement('div');
  el.id = 'power-lab';
  el.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:9999;display:flex;flex-wrap:wrap;gap:6px;justify-content:center;max-width:96vw;padding:8px 10px;border-radius:14px;background:rgba(18,21,26,.92);border:1px solid rgba(58,217,255,.35);box-shadow:0 6px 20px rgba(0,0,0,.5);font:600 12px system-ui,sans-serif';
  const btn = (label: string, color: string, on: () => void) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = `padding:7px 10px;border-radius:9px;border:1px solid ${color};background:#1d222a;color:${color};cursor:pointer;font:inherit`;
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      sfx.unlock();
      on();
    });
    el.appendChild(b);
  };
  for (const k of Object.keys(POWERS) as PowerKey[]) btn(POWERS[k].name, POWERS[k].color, () => labGive(k));
  btn('Refill board', '#3ad9ff', () => {
    if (!animating) labFill();
  });
  btn('New board', '#9aa4b2', () => {
    void startLocalGame().then(() => labFill());
  });
  document.body.appendChild(el);
}
