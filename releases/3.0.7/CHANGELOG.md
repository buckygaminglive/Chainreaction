# FISSILE: Chain Reactor 3.0.7 (version code 28)

File: `FISSILE-3.0.7-code28.aab` (signed release bundle, same upload key as 3.0.1)
Play Console "What's new": `play-store-whats-new.txt`

No relay changes in this release. Includes everything from 3.0.6 (code 27).

## Blast doors at match start

- Tapping Start slams two steel ordnance-bay doors shut over the screen (interlocking teeth, split locking hub, hazard stripes, warning beacons). An arming readout runs while the 3D intro compiles behind them; when it is ready the doors turn green, unlock, vent steam and part onto the bomber film.
- The film's clock waits for the doors to part, so its sounds never play behind them. The doors open after 7 s at most even if the scene is slow.
- New sounds: `public/audio/doors/close.mp3`, `open.mp3` (Higgsfield Mirelo, processed by `scripts/door-sfx/process.cjs`).
- Replaces 3.0.6's painted night sky. Only shown when the intro is on.
- Files: `src/ui/BlastDoors.ts` (new), `src/main.ts`, `src/render3d/MatchIntro.ts`, `src/style.css`.

## Fixed: intro cut short, falling sound left playing

- The intro's 6 s safety limit counted from the tap, including shader compile time, so on slower phones it fired mid-film: the game jumped to the board and the freefall wind loop (stopped only by the dive) played on. The limit now counts from when the film actually runs (11 s, hard cap 20 s).
- The dive silences the plane, release, whistle and wind however early it comes (Skip, or a match that dives at once), and the start of the match stops every intro sound but the boom's tail.

## Game screen

- One continuous slate field behind the HUD, match line and board (it used to start in a hard line under the match banner).
- The board's plate feathers into the field instead of ending in a hard-edged rectangle.
- Nova's match commentary moved from a bubble over the bottom of the board to a slim pill over the match line, above the board. The lesson keeps the full bubble.

## Daily

- Daily page redesigned in the brand language (stage, mission tile, readouts, standings podium, league, streak, week sockets, tablet grid).
- The board preview is a still rendered by the game's own 3D renderer (once per day, cached on the device), with the SVG drawing as a fallback.

## Audio

- Music defaults to 20% (was 45%). A saved level still at the old default moves to 20% once; a level the player chose is kept.
