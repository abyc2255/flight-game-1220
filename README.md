# Aurora Fjord Post

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/abyc2255/flight-game-1220/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/abyc2255/flight-game-1220/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

A dawn mail run over a northern fjord, built for the
[make.fun best flight game bounty](https://make.fun/bounty/best-flight-game-20261220-1200).
Repository: https://github.com/abyc2255/flight-game-1220

You fly a little floatplane up the waterway before sunrise. Thread the nine
aurora hoops for combo points, drop mail parcels onto the lit dock rings of
six shore villages, then put her down on the ice strip at the head of the
fjord. Chase view with a cockpit toggle, lit instruments (speed and altitude
dials, artificial horizon, compass tape), synthesised engine and chimes, and
a full settlement screen. Plain canvas, static files, no network requests.

## Play

Serve `game/` with any static server, or:

```sh
node serve.ts        # http://localhost:8080/
```

- **Shift / Ctrl / mouse wheel** — throttle
- **W A S D / arrows / mouse** — pitch and bank
- **Space or click** — drop a mail parcel
- **C** — cockpit view · **P** — pause · **R** — restart · **Enter** — start

## Layout

- `game/` — the playable game (`index.html` + `src/game.js`)
- `screenshots/` — real renders of the game (see `shots.json` for the poses)
- `main.ts` — hand-in program: copies the game out and writes the dossier
- `vendor/makefun-game.ts` — the kit's dossier builder, unchanged

MIT licensed.
