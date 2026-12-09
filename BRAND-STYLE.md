# FISSILE: brand art style

The look every screen follows. It was set by the home screen's reactor (v3.0.5) and the Online
command deck (v3.0.3). When a tab is redesigned, check it against this file. If a screen needs
something this file doesn't cover, add the rule here first, then build it.

**One line:** a dark lab bench, the game's own orbs as the only colour, and instrument readouts in
place of decoration.

---

## 1. Principles

1. **Show the game, not a picture of it.** Hero art is the real board, orbs and rules: the home
   film is a real cascade simulated under the real rules. No stock "energy" art, no abstract blobs.
2. **One energy colour per screen.** Cyan is the player. A second colour appears only when the
   game puts a second side on screen (the red rival in the reactor, a rank colour on Ranked).
   No rainbows.
3. **Readouts instead of ornaments.** Numbers that track real state (core mass, chain count,
   players online, streak) do the decorating. If a number is shown, it is true. A count we can't
   get is shown as `—`, never invented.
4. **Physical where you act, quiet everywhere else.** Things you press are keys with a lip and a press; the primary one is cyan.
   Everything else is a dark tile with a 1 px edge.
5. **Motion is cause and effect.** Things move because something happened: a burst, a takeover,
   a counter ticking. No idle wobble, no floating cards.

## 2. Colour

| Token | Value | Use |
|---|---|---|
| `--bg` | `#07090c` | the bench: every screen's base, the film's fog |
| `--bg-elev` | `#0d1116` | tile faces, dock |
| tile idle | `#161b23` (`CELL_IDLE`) | board cells, empty pips |
| grid line | `#2b3542` (`GRID_LINE`) | tile edge gradient start, dividers |
| `--text` | `#e8edf4` | primary text |
| `--text-dim` | `#7d8899` | secondary text, inactive tabs |
| `--text-faint` | `#4c5665` | labels, idle readouts |
| `--accent` | `#3ad9ff` | **Caesium cyan: the player.** Primary slab, live readouts, active state |
| `--danger` | `#ff3355` | **Strontium red: the rival.** Only when an opponent is on screen; errors |
| `--warn` | `#ffb020` | **Sodium amber: the Daily only** (tile edge, streak, tab dot) |
| live green | `#5df08a` | the "online now" dot, nothing else |

Seat colours 3 to 10 (`PLAYER_THEMES`) belong to the board, never to the interface.

## 3. Type

| Role | Stack | Style |
|---|---|---|
| Display | `--font-display`: `sans-serif-condensed` (Android), Roboto Condensed, Bahnschrift | 700, UPPERCASE, tracking ≈ 0.01em, tight line height (0.82 to 1) |
| UI / body | `--font-ui` (system, Roboto on Android) | 400 to 600, sentence case |
| Readout | `--font-mono` | 600, UPPERCASE, labels at 10 px with 0.2em tracking; values tabular |

- The wordmark is **FISSILE** in display type, heavy and tight. It is never thin with wide
  letter-spacing.
- A screen gets **one** display headline, and it is a made wordmark, never plain text: `.wordmark`
  with `data-text` equal to the word. Brushed chrome face split by a horizon line, an extruded steel
  side that drops like a key's lip, a faint cyan glow under it, and a cyan charge crossing the
  letters every 7 s (off under reduced motion). Above it sits a `.wm-kicker`: a cyan tick, a mono
  label, and a rule running to the edge.
- Card titles use display type at 17 to 30 px.
- Copy is short and concrete, built on verbs: "Overload a cell. Start the chain. Take the board."
  No slogans ("Unleash the power…").

- **Tier metals** (`RANK_METAL` in `src/game/rank.ts`): light / mid / dark per tier. On Ranks they
  colour the tier wordmark (`.wordmark.metal`), the progress bar and the emblem glow. They are
  the one second colour on that page, and never appear elsewhere in the interface.

## 4. Shape

- **The cut corner.** Interactive surfaces have two chamfered corners (top-left and bottom-right),
  `--cut: 14px` (9 px on small inner buttons):
  `clip-path: polygon(var(--cut) 0,100% 0,100% calc(100% - var(--cut)),calc(100% - var(--cut)) 100%,0 100%,0 var(--cut))`.
- **Everything you press is a physical key** (home 3.0.5). Three layers:
  1. A soft glow underneath: `filter: drop-shadow` on the button. It goes on the button, because
     the clip-path sits on the layers inside it.
  2. A darker **lip**, the key's side. It's a `::before` with the same cut, shifted down by
     `--lip` (6 px on the primary key, 5 px on tiles).
  3. The lit **face**: a top-lit gradient, a 1 px inner highlight on the top edge, and a slightly
     darker bottom edge.

  On press, the face drops `--lip - 1px` onto the lip and the glow tightens. Every button already
  fires the light haptic tap.
- **The primary key** has a cyan face (`#74e8ff` to `#3ad9ff` to `#1dbde6`) with dark text
  (`#03141a`) and a recessed arrow well. A band of light crosses it every 6 s (off under reduced
  motion). One per screen.
- **Small keys inside a tile** (Play on Ranked, Create, Join, room Join chips) are rounded, so
  their lip is a box-shadow: `inset 0 1px 0` highlight, `0 4px 0` lip in a dark shade of the
  tile colour, a soft glow in the tile colour. On press they drop 3 px and the lip shrinks to 1 px.
  A big tile that is itself the button (Ranked) gets the full three-layer key.
- **Inputs sink, buttons rise.** Text fields are recessed wells (inset shadow, darker than the
  face), never raised.
- **Tiles** have a 1 px edge lit from above (`--edge`), a dark face with a soft top glow
  (`--glow`), and the icon in a rounded pill. Under a finger, the tile takes the dock's active
  look: cyan edge and cyan top glow. Use no other drop shadows.
- **The dock is the reference** for glow and pills: the radial top glow, the inner accent ring and
  the rounded icon pill. Since v3.0.5 it is a rounded rectangle (radius 20 px, 22 px on tablets),
  and the active tab is a rounded-rect tile (radius 15 px) with a cyan top glow and ring.
- **Your own row floats.** In a list, the player's row is a separate card (radius 14 px, cyan ring
  and left edge, a shadow) that pins above the dock with a gap. While it is pinned, the rows
  behind it fade into the page so it reads as lifted. This is the one card allowed a shadow.
- Round corners are kept only for the avatar, the dock, your floating row, icon pills and toggles.

## 5. Readouts (HUD)

The signature component. A mono label over a value:

```
CORE MASS          CHAIN
▬ ▬ ▬ ▭            ×25
CRITICAL
```

- Label: mono, 10 px, 0.2em tracking, `--text-faint`.
- Pips: 16×4 px bars, `#1c2530` when empty, `--accent` when filled, white at a critical moment.
- Value: display type 40 px, tabular; the `×` and units in `--accent` at about 55% size.
- Status line: mono, 11 px, 0.14em tracking. `--accent` while something is happening, white for
  a single critical beat.
- An idle readout fades to `#3b4552`. It never disappears, so the layout doesn't jump.

## 6. Imagery

- **3D:** the game's own orb material (marbled `orbSurfaceTexture`, emissive 0.62, clearcoat) on
  the graphite bench, with fog to `--bg`.
- **Heavy 3D on menus is pre-rendered.** Menus play a film (`public/ui/*.mp4`, rendered by
  `scripts/render-home-film.mjs` from `src/render3d/HomeReactor.ts`) so a phone only decodes video.
  Only the match itself renders live.
  Small loops that sit on a tile (the Ranked cell, `public/ui/ranked-orbs-loop.webp` from
  `scripts/render-ranked-orbs.mjs`) are animated WebP with alpha and a still for reduced motion.
- **Characters:** in-game vectors only (`crewSvg`, `novaFaceSvg`). No AI-generated portraits on
  store art or in the UI.
- **Icons:** Lucide, 2 px stroke, 18 to 24 px, in `--text-dim` (or the tile's edge colour).

## 7. Layout

- 16 px gutters (`--gutter`) and an 8 px grid; tiles in a row have 8 px gaps.
- Top of a tab page: the profile and level bar, with sound and settings at the top right
  (`.home-top` pattern). Online uses the same row: avatar with a cyan ring, name with a pencil
  icon pill, the rank as a mono readout, and a "Live now" readout on the right.
- A tab's headline is one heavy display word, left-aligned, with one plain sentence under it.
- Hero art bleeds full width behind the top of the screen and fades into `--bg` well before the
  first button. Text never sits on busy art without a scrim.
- The floating dock is fixed and is not restyled per screen. It spans the page gutters, so its edges
  line up with the tiles, the boards and your floating row on every phone width.
- No visible scrollbars anywhere; pages scroll by touch and wheel only.
- Order on a page: hero or readout, then the one primary action, then secondary tiles, then a
  quiet text link.

## 8. Motion

- Curves and durations: `--ease-out`, `--ease-soft`, `--ease-pop`; `--t-fast` 140 ms,
  `--t-base` 220 ms, `--t-slow` 340 ms.
- Entrance: tiles rise 10 px and fade, staggered by 40 ms.
- Reduced motion: no film playback (show the still), no entrance motion; readouts show their
  final state.

## 9. Don't

- Rainbow orbs, colour per tile, flat buttons with no press feedback, rainbow gradients.
- Thin, widely spaced wordmarks; generic taglines.
- Cartoon spot illustrations inside tiles.
- Invented numbers or "fake busy" counters.
- Live WebGL on menu screens.
- Drop shadows to separate cards (use the 1 px edge). Depth belongs to pressable keys only.

## 10. Rollout

| Tab | Status |
|---|---|
| Home (Play) | v3.0.5: reactor film, readout, slab and tiles. Tablets (≥600 w, ≥561 h): film full-bleed under the rail, no mask; scrims instead of fades; landscape uses home-reactor-wide.mp4 (filmCut() picks it when w > 1.1·h) with title bottom-left, keys bottom-right |
| Online | v3.0.5: header row, headline, Ranked as the one cyan key; Private / Join graphite tiles with plain keys; open rooms as a list. No numbered eyebrows, no colour per tile |
| Daily | v3.0.7: DAILY kicker + 64 px wordmark with the countdown as a display readout; a full-bleed amber stage (glyph pill, day · mission tag, level pips, the mission name as the 44 px headline, one-line brief) over today's board drawn like the game (glossy orbs lit top-left, slate plate, amber cores/zone) tilted onto the bench; a cut-corner brief tile (amber edge) with the objective and Moves / Machine par / Tries readouts on hairlines, no boxes, and the result line once played; the home screen's cyan key (`.home-play`), a graphite Share key under it; every panel a cut-corner `.dp-tile`; standings use the Ranks podium discs, a cyan segment and your row as the floating card; streak with a flame, freezes as recessed sockets; the week as seven cut sockets (today amber); tomorrow row. Tablets (≥720): stage left, brief + key + standings right. Amber stays the Daily colour |
| Ranks | v3.0.5: emblem stage (tier wordmark in its metal, bar, tier track), keyed board, your row as a floating card; dock now a rounded rectangle |
| Profile | v3.0.5: crew stage (character drawn bare in rings, no floor shadow), name wordmark, rank / level / code chips, picker row, record tiles, form, matches |
| Settings | v3.0.5: SYSTEM kicker + wordmark with a close key; recessed section rail (raised key, cyan icon and underline); grouped rows of icon well, name, one-line hint, control; recessed segmented wells, keycap switches and sliders with a cyan fill; sticky cyan Done key. Corner icon buttons on Home / Profile are graphite keys with a lip |
| Vs computer | v3.0.5: a sub-page like Online, not a sheet. SOLO kicker + "Vs Nova" wordmark, Nova hero panel that answers each pick out loud; difficulty keys with pip meters; 2×2 mode cards (Classic, Blitz, Chaos, Power Cells) with flat mode art and one cyan Powers tag; recessed board segment; fixed cyan Play key showing level · mode |
| Local play | v3.0.5: replaces the Pass & play sheet as a sub-page. OFFLINE kicker + "Local" wordmark; graphite rows (icon well, name, mono hint, chevron) for Pass & play and Host a game, Host carrying the one cyan icon; a live "Games nearby" list with a cyan pulse dot, radar empty state and cyan Join keys (graphite when full or playing); join-by-address disclosure; numbered how-to steps. Home tile renamed Local play (wifi icon). The lobby of a local room shows the host address instead of a room code |
| Pass & play + Room | v3.0.5: Pass & play is a sub-page, not a sheet: ONE PHONE kicker + wordmark, 2-column mode cards (art, name, mono note; shared with the room via renderModeGrid on a .cpu-modes host), recessed lattice preview, a graphite Seats row with lipped stepper keys and a cyan count, seat rows, recessed board/direction wells, docked cyan Start key reading players · mode · size. The Room (online and Wi-Fi) uses the same parts: ONLINE / RANKED / OFFLINE kicker + Room / Wi-Fi room wordmark, a code card (address for Wi-Fi), player rows with a cyan HOST tag, docked Start key that goes graphite while waiting |
| Mode tiles | v3.0.5: one tile everywhere a mode is picked (Vs computer, Ranked, Pass & play, Room), built by modeTileHtml. Key art shown whole at its own 16:10 in a recessed well (modeArtSvg framed=false, so no second border, never cropped); unpicked art rests dim and desaturated; chips (Powers, Fun, ×1.3) share one dark glass shape over the art corner, cyan when they matter; name + mono note beside a socket dot that fills cyan with a tick when picked; picked tile gets the cyan ring and glow. An odd last tile spans the row |
| Ranked | v3.0.5: COMPETITIVE kicker + "Ranked" wordmark; rank card with a metal-tinted emblem, division (III-I), progress bar to the next division and a flame streak chip; 2-10 lobby keys with live searching badges; mode cards carry their point multiplier (×1.0-×1.5); rewards table per finishing place (cyan gains, red losses, leave chip); board segment locks to large at 7+; docked cyan Find match key showing lobby · mode |
| Power dock | v3.0.5: graphite dock under the board; each held power is a key with a lip, lit from inside in its power colour, solid custom icon with white highlights and a sheen sweep while usable; empty slot is a recessed socket; Use key is a solid key in the power colour. The board sits on a slate field (plate #1a2533), and the last-move frame carries a soft glow in the mover's colour |
| In-game HUD | v3.0.4 slim dock. Restyle the readouts to this file later |
