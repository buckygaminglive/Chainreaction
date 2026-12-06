# FISSILE: Chain Reactor 2.0.8 (version code 17)

File: `FISSILE-2.0.8-code17.aab` (signed release bundle)
Play Console "What's new": `play-store-whats-new.txt`

The relay part (Tournament) is already deployed. Everything in 2.0.7 is included.

## Fixed (player feedback)

- **Turn timer stuck on screen.** In online matches the countdown could freeze while the relay kept counting. The new turn's clock arrives at once, but the move before it waits for the board to finish animating, and that move used to stop the clock. The app now keeps the relay's time and shows the countdown once the board has caught up, starting from the real time left. The first turn of a match is covered too.
- **Tournament: a removed player came back next game.** A player removed for missing three turns, or who leaves, now sits out the rest of that Tournament. Their wins stay on the scoreboard, and a new Tournament brings them back in. (Relay change, deployed.)
