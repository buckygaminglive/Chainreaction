# FISSILE: Chain Reactor 3.0.3 (version code 23)

File: `FISSILE-3.0.3-code23.aab` (signed release bundle, same upload key as 3.0.1)
Play Console "What's new": `play-store-whats-new.txt`

App-only release: no relay changes. Carries all the 3.0.2 work below (3.0.2 was built as code 21); everything in 3.0.1 is included.

## New Online screen: the command deck

- Online is redesigned as a deck of four numbered tiles under your profile chip (character, name, tier and points): 01 Ranked match, 02 Private room, 03 Join room by code, 04 Open rooms.
- The ranked tile shows the 3D orbs, the points by finishing place and the modes the queue offers (read from the mode table). The whole tile opens the ranked screen.
- Open rooms show the host's character, mode and board, a seat meter and a Join chip, with a live room count and refresh.
- Same controls and behaviour as before (all element ids kept); the dock is unchanged. Tile titles use Android's built-in condensed font, so nothing extra ships.

## Performance: smooth on full boards

- The board is drawn in instanced batches (`src/render3d/batch.ts`): every orb, tile, glow and ring of a kind in one draw call instead of one each. A full 13×7 board went from ~830 draw calls a frame to ~16, and from 27–43 ms of CPU per frame to 4–6 ms (phone-shaped benchmark, CPU throttled 4×).
- Shadows use a low-poly stand-in sphere, so orbs keep their full detail (22×16 / 32×22 / 48×32 segments, as in 3.0.1) at about half the triangles.
- Fixed per-frame shader rebuilds on the critical-mass rings and other see-through effects (two-pass DoubleSide drawing).
- Explosions no longer search every running animation to stop their own; orbs and flying orbs are pooled; orb motion is cheaper to compute.
- The chain counter, board toasts and puzzle HUD no longer blur what is behind them (darker solid background instead), as backdrop blur is expensive on Android.
- Auto graphics quality measures each device again once, since the old renderer had demoted some phones too early (`AUTO_TIER_REV` 2).

## Up to 120 fps

- Android asks the display for its fastest refresh rate (`MainActivity.preferFastestRefreshRate`). A system battery-saver limit still wins.
- Frame rate setting is now 30 / 60 / 120 / Max. Max (follow the screen) is the new default; players still on the old 60 default move to Max once.
- A phone that can't keep up with a 90/120 Hz screen is held at a steady 60 instead of juddering, and tries the full rate again later (`RefreshPacer`). Quality only drops if even 60 can't be held.
- A 60 cap on a 90 Hz screen now gives 60, not 45.

## Winning move: no freeze, and the takeover starts where you won

- The victory film is now built under the full white, not at the moment of the winning capture. Building it was a ~1 s freeze (4× throttled) right as the last enemy orb was taken.
- The winning capture's landing finishes before the takeover starts, and the takeover carries the reaction on from the cell where it stopped, spreading outward over the board. The win flare ripples out from there too.
- The white bloom is drawn into a small canvas instead of a CSS gradient, removing a 200–300 ms frame at the peak of the takeover.
- Softer camera push-in at the start of the takeover.
