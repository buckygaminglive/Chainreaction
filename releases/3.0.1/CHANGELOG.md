# FISSILE: Chain Reactor 3.0.1 (version code 20)

File: `FISSILE-3.0.1-code20.aab` (signed release bundle)
Play Console "What's new": `play-store-whats-new.txt`

The relay part (Chaos fun mode, bomb drop sync, room error fix) is already deployed. Everything in 3.0.0 is included.

## New: Winning move takeover

- When the winning move's chain reaction finishes, the board doesn't cut straight to the victory film. Orbs of the winner's colour start raining onto random cells, faster and faster, and every cell that fills up blows like a real move, so chain reactions tear across the whole board.
- As it builds, the orbs, tiles and lights glow hotter until everything turns white, while the camera slowly pulls back from the board. The white then becomes the flash that opens the victory film outside the reactor.
- Its own rising "overload" sound under the blasts, with haptics on the bigger waves.
- Skipped when Reduce Motion is on (the board goes straight to white, as before).

## New: Chaos online is a Fun mode

- Online Chaos now plays the new Chaos with powers (earn charges, then Bomb, Freeze, Steal, Black Hole), the same as offline. Before, online rooms still played the old Chaos.
- In Ranked match it is marked **Fun**: you are matched with other players like ranked, but no points are won or lost and your rank never moves.
- Private rooms can pick it too. Anyone on an app too old to show powers is asked to update before they can join a Chaos room.

## Improved: Bomb drop in sync

- When an opponent turns up while you are searching, their bomber now plays its full drop before the match starts, and both players dive into the board at the same moment. Before, the player matched last had their drop cut short.
- The relay waits at most 6 seconds for everyone's bomb, so nobody is ever stuck. Older apps aren't waited for (protocol `CLIENT_VERSION` 4).

## Fixed

- "That account is already in this room" was shown to the first player in the room instead of the one who just joined (`server/GameRoom.ts`, relay change, deployed).
