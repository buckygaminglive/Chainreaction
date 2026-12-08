# FISSILE: Chain Reactor 3.0.5 (version code 26)

File: `FISSILE-3.0.5-code26.aab` (signed release bundle, same upload key as 3.0.1)
Play Console "What's new": `play-store-whats-new.txt`

Code 26 supersedes code 25 (which was built before the full-screen tablet home). Upload code 26.

**Relay changes: deploy the relay (`npx wrangler deploy` in `server/`) before this release goes live.** (Deployed to the buckycosmo relay on 2026-12-08; routes checked live.) The Daily's global standings, verified scores and weekly league use new relay routes (`/api/player/dailySubmit`, `/api/player/dailyBoard`). Without the deploy the Daily still plays, but standings show offline.

Includes everything from 3.0.4 (code 24).

## Daily, rebuilt: a mission a day

- Every day the whole world gets the same generated situation to beat, not just "make a big chain": Demolition, Takeover, Core, Cleanse, Survive and Wipeout, on a weekly schedule (`src/game/dailyChallenge.ts`).
- Each mission is built from the day's seed and checked by the game's own AI, which sets the par. One star to clear, two at par, three above it.
- 3 tries a day, best one counts. The relay replays every submitted run before it counts it (`server/dailyBoard.ts`).
- Global standings for today and this week, a weekly league (Ember to Supernova), a Mon–Sun star calendar, streaks with up to 2 freezes, and a teaser of tomorrow's mission.

## Local play: no internet needed

- "Pass & play" is now **Local play**, a page with two ways to play offline:
  - **One phone:** pass & play as before, now on its own page.
  - **Nearby phones:** one phone hosts, the others join over the same Wi-Fi or the host's hotspot. Games nearby appear in a live list, and you can also join by address.
- The host phone runs the relay's own room logic, so lobby, colours, modes, powers, turn clock, rematches and tournaments all work as online. Native `Lan` plugin (Java-WebSocket server/client + UDP discovery). New permissions: `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, `CHANGE_WIFI_MULTICAST_STATE`.
- Local games never send the account secret to the host phone and are never ranked.

## Pass & play and Room, redesigned

- Pass & play is a full page: mode cards, lattice preview, seats, board and direction, and a docked Start key that reads back your picks.
- **Pick each player's orb colour:** tap a seat's dot for the full palette. A colour someone else holds swaps with them. Saved for next time. (Team Battle keeps team colours.)
- The Room page (online and Wi-Fi) uses the same parts: code card (host address on Wi-Fi), player rows with a host tag, and a docked Start key.

## Mode cards

- One card everywhere a mode is picked (Vs computer, Ranked, Pass & play, Room). The art is shown whole, never cropped, with a selection dot, one badge style for Powers / Fun / ×1.3, and a cyan ring on the picked mode.

## Tablets

- Proper tablet layouts in portrait and landscape (tested at 768×1024, 820×1180, 1024×1366, 1180×820 and 1366×1024):
  - **Home:** the reactor film now fills the whole screen, edge to edge and under the floating rail, with no hard fade-out edge; soft scrims carry the type and keys instead. Landscape plays a new wide cut of the film (rendered at 16:10, same loop and beats), so it is never a blown-up crop, and it swaps cuts seamlessly when the tablet rotates. Portrait puts the title and keys along the bottom; landscape puts a larger title bottom-left and the keys bottom-right.
  - **Pages:** centred in a column with matching docked keys.
  - **Mode cards:** three or four to a row.
  - **Local play:** how-to steps side by side.
  - **Seat colours:** one row.
- Phones are unchanged.
