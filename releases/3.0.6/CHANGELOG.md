# FISSILE: Chain Reactor 3.0.6 (version code 27)

File: `FISSILE-3.0.6-code27.aab` (signed release bundle, same upload key as 3.0.1)
Play Console "What's new": `play-store-whats-new.txt`

No relay changes in this release. Includes everything from 3.0.5 (code 26).

## Smooth match start

- Tapping Start no longer freezes on a black screen before the match intro. A painted night sky matching the film's opening shot appears at once, and the 3D film fades in over it.
- The intro's shaders now compile in the background (`compileAsync`) instead of blocking the page: on desktop the longest stall after the tap dropped from about 480 ms to about 140 ms (phones gain more).
- The intro's code is fetched while the player is still on the menu, so the first Start does not wait for it.
- Files: `src/render3d/MatchIntro.ts`, `src/main.ts`, `src/style.css`.
