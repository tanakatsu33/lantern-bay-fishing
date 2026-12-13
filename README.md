# Lantern Bay

**An entry for the make.fun bounty [Best Fishing Game (best-fishing-game-20261213-1200)](https://make.fun/c/best-fishing-game-20261213-1200).**

[![best-fishing-game-20261213-1200](https://make.fun/badge/best-fishing-game-20261213-1200.svg)](https://make.fun/c/best-fishing-game-20261213-1200)
[![rank](https://make.fun/badge/best-fishing-game-20261213-1200/tanakatsu33/lantern-bay-fishing/rank.svg)](https://make.fun/c/best-fishing-game-20261213-1200)
[![reward](https://make.fun/badge/best-fishing-game-20261213-1200/tanakatsu33/lantern-bay-fishing/reward.svg)](https://make.fun/c/best-fishing-game-20261213-1200)

The sun is going down over a quiet bay. An old angler sits on a crate at the end of a wooden pier, three lanterns
humming on their posts behind him, the water turning from amber to ink. Somewhere under the slow waves, shadows
drift: little sprats, a perch or two, a snapper the colour of the lanterns, and once in a while something golden.
You have until dark. Make the day worth something.

Lantern Bay is a small, complete fishing game for desktop Chrome: casting with a power arc, bites you have to
strike, a tension reel you have to feel, a catch log that fills up as the sky darkens, and a tackle shop at
nightfall that makes tomorrow a little better than today.

![The title over the dusk water](screenshots/1-start.jpg)

## How to play

| | |
|---|---|
| **Cast** | Hold the left mouse button or **Space**. The power arc swings back and forth; release to throw. A dashed ring on the water shows where the bobber will land. |
| **Wait** | Fish shadows swim over to the bobber and nibble. Pressing too early just reels the line back in. |
| **Strike** | When the bobber is tugged under and the **!** pops up, click or press Space, quickly. |
| **Reel** | Hold to reel, let go to ease off. Keep the needle in the **green band**: above it, line strain builds until the line snaps; below it, slack builds until the fish shakes free. Fish lunge (the needle jumps up) and dart (it drops), and bigger fish do both harder and more often. |
| **Land it** | The fish leaps out of the water at the end of the line and goes into the day's catch log with its size and its value in coins. |
| **Nightfall** | After about two minutes the sun is gone. A fish already on the line can still be landed. The summary shows the full log, the catch count and what the day was worth. |
| **Shop** | Spend coins (click, or keys **1 / 2 / 3**) and start the next day (button or **Enter**). Purchases carry over. |

Other keys: **M** toggles sound, **R** restarts from the title.

### The bay's residents

| Species | Size | Base worth | Notes |
|---|---|---|---|
| Dusk Sprat | 9–16 cm | 3 | The everyday bay fish. Easy. |
| Pier Perch | 16–28 cm | 7 | Striped, a little stubborn. |
| Lantern Snapper | 24–40 cm | 14 | Coral red, a proper fight. |
| Moonback Bream | 30–48 cm | 22 | Tall and strong. |
| Tidebarrel Grouper | 50–80 cm | 38 | Rare and heavy. |
| Sunscale Koi | 36–60 cm | 90 | Golden, very rare, and a real gamble on a stock line. |
| Grumpy Old Boot | size 11 | 1 | It scowls at you. It is worth one coin. |

Bigger fish of a species are worth more (0.75–1.35× the base, rounded to whole coins).

### The tackle shop

| Item | Each level (3 levels) |
|---|---|
| **Moonstone Lure** | Rarer fish bite more often, boots less often, and bites come a touch sooner. |
| **Braided Line** | Widens the green band on the tension meter. |
| **Brighter Lantern** | Adds 15 seconds of daylight and makes the pier glow warmer. |

![Mid-day, a Moonback Bream hooked at the surface](screenshots/2-play.jpg)

![The day's summary and the tackle shop](screenshots/3-end.jpg)

## Run it locally

The game is static files under `game/`, with no build step, no dependencies and no network requests. Serve that folder
with any static server and open it in Chrome:

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080/
```

(Opening `index.html` straight from disk will not work, because browsers do not load ES modules over `file://`.)

### Screenshot scenes

The game answers to URL queries that draw one fixed, deterministic frame with no input, for screenshot tools.
`shots.json` lists them:

| File | Query | Shows |
|---|---|---|
| `1-start.jpg` | `?shot=start` | The title over the dusk water |
| `2-play.jpg` | `?shot=play&seed=1` | Mid-day: a fish hooked at the surface on a taut line, the tension meter, 5 catches and 26 coins in the HUD and the catch log |
| `3-end.jpg` | `?shot=end` | Nightfall: the full log, the totals and the tackle shop |

An optional `&seed=N` changes the rolled sizes and the fish shadows. The same query always draws the same frame.
The JPEGs in `screenshots/` are direct, unedited 1280×720 headless Chromium screenshots (JPEG quality 95),
each under the bounty's 256 KiB limit.

### The hand-in

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22+, standard library only) copies `game/` and `screenshots/` into the output directory
(`$MAKEFUN_OUTPUT_DIR`, or `/output` when it is unset) and writes `dossier.json` there with `buildDossier` from
`vendor/makefun-game.ts`. If the dossier is refused, it prints why and exits with a failing code.

## How it is built

```
game/
  index.html        the page: one 1280×720 canvas, scaled to fit the window
  src/config.js     every number: stage layout, species, shop prices, tension tuning, UI rects
  src/input.js      mouse + Space folded into one "rod button", plus clicks and keys per frame
  src/world.js      the rules: day clock, casting, bites, the tension game, catches, log and shop (no drawing)
  src/render.js     the canvas: sky, water, pier, lanterns, angler, fish, HUD, log, meter, title and end screens
  src/shots.js      the fixed screenshot scenes, built from world.js's own rules
  src/audio.js      tiny WebAudio synth blips (cast, plop, bite, hook, catch, coin…), silent if unavailable
  src/main.js       boot: a shot scene, or the live loop wiring input → world → sound → render
main.ts             the hand-in program
shots.json          the screenshot queries
vendor/             make.fun's dossier library (unchanged)
```

All randomness in play goes through a seeded generator in `world.js`, which is what makes the shot scenes
reproducible. The tension game is tuned by simulation. A player who feathers the reel around the centre of the band
lands almost everything small. Holding the button down the whole time snaps the line on most mid-size fish.
Letting go too long loses them to slack. On a stock line the golden koi gets away about a third of the time or more,
depending on reaction speed, and three levels of Braided Line make it a near-sure thing.

## License

MIT, see [LICENSE](LICENSE).
