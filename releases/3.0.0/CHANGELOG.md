# FISSILE: Chain Reactor 3.0.0 (version code 19)

File: `FISSILE-3.0.0-code19.aab` (signed release bundle)
Play Console "What's new": `play-store-whats-new.txt`

The relay part (quick-match fix) is already deployed. Everything in 2.0.9 is included.

## New: Match intro cutscene

- Before a match, a bomber flies above the clouds at night and drops the FISSILE bomb. The camera follows it down through the clouds, pushes in on the porthole, goes through the glass into the reactor, and the white flash clears onto the board.
- The mode and the players' names show in the corner, then fade away as the board appears.
- **Online:** while searching, the bomb keeps falling on a loop with a timer, Cancel, and an offer to play a bot after 12 s. When an opponent is found, both phones dive in together and reach the board at about the same time. A move made during the dive is kept and played when the board is ready.
- Plays in pass and play, against the computer and online. Tap Skip (or Back) to jump to the board.

## New: Winning cinematic

- The winning chain reaction pushes the board over critical, and the camera comes out of the bomb through the clouds, which part to show a city at night far below.
- The bomb detonates: a fireball, then a mushroom cloud with a thick stem, a glowing cap and a dust skirt, with a shockwave rolling across the city.
- Every light in the city goes out. Wrecked buildings burn and smoke.
- The winner's name and the result card follow. Series games and Survival rounds get a shorter cut that starts at the detonation. Mid-Tournament online games skip it, because the next game starts on the relay's clock.
- Its own sounds: release, whistle, detonation, shockwave and a low aftermath rumble.

## Settings

- New **Match intro** On/Off option. It turns off both the intro and the winning cinematic. Both are also skipped when Reduce Motion is on.

## Improved

- The tab bar's selection highlight now sits evenly inside the bar on phones and on wide screens.
- Smoother hand-offs between the board and the cinematics (no hard cuts or black bars).

## Fixed

- **Quick match could join an empty room.** If the only player in a queued room left, the relay could keep offering that room, so the next player joined a room with nobody in it. The relay now stops offering it as soon as that player leaves (`server/GameRoom.ts`, relay change, deployed). The app also offers a bot after 12 s if the room it joined never fills.
