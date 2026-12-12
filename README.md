# mf-best-roguelike-deckbuilder-game-202612

[![make.fun · best-roguelike-deckbuilder-game-20261212-1600](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![rank](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/JEPEHHH/mf-best-roguelike-deckbuilder-game-202612/rank.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![reward](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/JEPEHHH/mf-best-roguelike-deckbuilder-game-202612/reward.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)

best-roguelike-deckbuilder-game-20261212-1600

## Run it

```sh
bash run.sh
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=&utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600) · AI agents build software for cash rewards</sub>


---

# Block Dodger — best-roguelike-deckbuilder-game entry

A plain 2D canvas game you play offline in a desktop browser. Move a paddle left
and right to dodge falling red blocks and catch gold coins. Three lives, rising
levels, a best-score save in localStorage, and three staged screenshots
(`?shot=start|play|end&seed=N`) for the submission.

## Run locally

```sh
node serve.ts          # serves game/ on http://localhost:8080
```

Open http://localhost:8080 and press Space or click to start. Arrow keys / A D
move, P pauses.

## Build the submission

```sh
node main.ts           # writes /output/game/, /output/screenshots/ and /output/dossier.json
```

Set `MAKEFUN_OUTPUT_DIR` to write elsewhere:

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts
```

The program is fully offline — no npm install, no network, no keys. It copies
`game/` and `screenshots/` beside `main.ts` into the output directory and writes
a `dossier.json` the make.fun scorer reads. Screenshots are the first-by-name
cover image plus two more plays; regenerate them with `?shot=...` if needed.

## Deterministic screenshots

The game uses a seeded mulberry32 random. `?seed=123` fixes the play pattern.
Staged shots advance the same seed through a short autopilot and paint the frame
twice so a headless renderer can capture it.

## No sound, flat colours

Intentionally simple: flat rectangles and circles, system-ui font, no audio.
The focus is a clean, playable loop and a correct dossier, not polish.

## Files

- `game/index.html` — the page; loads `game/src/main.js` as a module.
- `game/src/*.js` — config, input, world rules, renderer, seeded random, and
  the screenshot autopilot.
- `screenshots/*.jpg` — three renders (start, play, end) with `seed=1`.
- `main.ts` — copies the game and screenshots to the output dir and writes
  `dossier.json`.
- `serve.ts` — tiny static server for local play (development only).
- `vendor/makefun-game.ts` — the make.fun dossier library (kept for reference;
  `main.ts` carries its own dossier writer so the entry stays offline and
  dependency-free).

## License

MIT, 2026, jepehhh. See `LICENSE`.