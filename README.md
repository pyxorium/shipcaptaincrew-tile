# Ship, Captain, and Crew (web tile)

A daily dice web tile, our own version of the classic game as [House Dice](https://pyxorium.tngl.io/dicestreak/)
plays it, with a choice added: once the crew is aboard, stop, or gamble the cargo. Its rules run as a small
WebAssembly engine, `engine/engine.wasm`, which the tile's page will play through and which any host can ask to
check a saved game, so the host keeps no copy of the rules.

**Status:** stage 1, the engine, its tests and the fast test page, stage 2, the tile's page with its
sounds, and stage 3, the declaration, the lexicon and the publishing scripts (Dec 22 2026). Saving in Raku comes next.

## The rules

Five dice, four rolls at most.

- **The hunt:** find a 6 (the ship), then a 5 (the captain), then a 4 (the crew), in that order. Several can lock in
  one roll; when two dice match, the leftmost locks. The dice not locked are rolled again.
- **The cargo:** the other two dice. Once the crew is in, stop, or spend a remaining roll on the left cargo die, the
  right one, or both. The new dice count even when they're worse.
- **Snake eyes:** two 1s on a roll of both sinks the cargo: score 0, the game over. A pair of 1s from the hunt, or
  made by rolling one die, doesn't.
- **The harbor's order,** shown from the start, says what the cargo is worth that day (0 if it sank):

| Order | What it pays |
|---|---|
| `pair` | a pair pays double |
| `sixes` | every six in the cargo counts twice |
| `odd` | only odd dice sell; even ones are worth nothing |
| `light` | 14 minus the cargo |
| `eight` | anything under eight is worth nothing |
| `seven` | exactly seven earns 10 extra |
| `row` | two numbers in a row pay double |
| `rough` | the dice added up, but any 1 rolled for the cargo sinks it |
| `gap` | the gap between the two dice, doubled |
| `spare` | the dice added up, and 2 more for each roll not used |

- **Every day has a choice:** a set of dice that doesn't bring the crew in by roll three is passed over for the next.

## The dice

Each die is worked out from whole numbers only. A daily game's seed is House Dice's string hash of
`shipcaptaincrew:` + the America/Denver day; free play uses any 32-bit seed. A seed gives a list of sets of dice, and
the first with the crew in by roll three is used. In the hunt a die depends on the set, the roll and its place in the
row. After it, a die depends on the set and every cargo choice so far, in order: the same choices give everyone the
same dice, and a friend's result gives away only the path they took. The day's dice can be worked out from the date,
so the daily runs on honor.

The daily orders are dealt like a shuffled deck: each once every ten days, never the same two days running. A free
game's order comes from its seed.

## The engine

- `engine/shipcaptaincrew.c`: the rules, in C (no imports, so it asks its host for nothing).
- `engine/engine.wasm`: built from it with clang 18.1.3 (21,601 bytes,
  `bafkreiav43lzidbp46hybo2cft2y2jeyhsoogtluwwfs6dyl2gahuwedx4`).
- `engine/engine.js`: a small loader for the page, the tests and hosts.
- `reference/scc-ref.mjs`: the same rules written separately in JavaScript, which the engine must match.

**Moves** are words: `roll`, `left`, `right`, `both`, `stop`, numbered 0 to 4 in that order. `left` and `right` name
the cargo die that is thrown. A game has 2 to 4 moves.

**The standard questions** (version 1, as Contagion's): write the moves as bytes at `std_input()`, call
`std_check_daily(year, month, day, count)` or `std_check_free(seed, count)`. 1: valid, and `std_output()` holds the full
result as JSON; 0: not valid, and it holds the reason in words. Then `std_label()` and `std_line()` describe the game.
A daily result:

```json
{"mode": "daily", "day": "2026-12-22", "order": "rough", "moves": ["roll", "both"],
  "ending": "sunk", "crewRoll": 1, "rolls": 2, "cargo": [4, 1], "score": 0}
```

**The streak:** write the days saved at `std_input()` (whole days since 1970-01-01, four bytes each, little end first,
any order, up to 4,000), call `std_streak(count, year, month, day)` with today; `std_output()` holds
`{"current":17,"longest":20}`. A day played adds 1, a day missed takes 3 off (never below 0), and today isn't missed
until it's over.

## The odds

Worked out exactly; `npm run simulate` plays them through the engine.

| Order | Best play averages | It sinks | Best play for no order averages |
|---|---|---|---|
| `pair` | 12.10 | 1.1% | 11.59 |
| `sixes` | 13.21 | 2.7% | 12.91 |
| `odd` | 5.44 | 1.6% | 3.54 |
| `light` | 9.29 | 0.7% | 4.75 |
| `eight` | 7.84 | 1.4% | 7.67 |
| `seven` | 12.04 | 1.0% | 10.03 |
| `row` | 13.04 | 1.1% | 12.34 |
| `rough` | 7.46 | 14.6% | 7.00 |
| `gap` | 6.28 | 1.2% | 3.03 |
| `spare` | 10.89 | 1.0% | 10.02 |

## The page

`tile/` is the web tile: `index.html` (the look), `game.js` (the play, all through the engine), `scenery.js` (the sea in
WebGL with a simpler 2D one behind it, the rain, the ship's rocking), `sound.js` (every sound, made in code: no
sound files), `orders.js` (the orders in words), `keep.js` and
`scc-record.js`, with copies of `engine.wasm` and `engine.js` and the Game Host Kit's `game-client.js`. It asks for nothing
from the network, and makes no claims about its host.

`npm run dev`, then http://127.0.0.1:5320/ plays it on its own, and http://127.0.0.1:5320/host plays it in a stand-in
host that saves, counts a streak and remembers a game over a reload.

**What it asks of a host,** beyond the Game Host Kit's messages for saving:

- **Remembering a game** (`keep.js`): the save-state messages State Counter speaks, and one more. After every move the
  page sends `{ type: "keep", data }` unasked, since a reload gives no warning; a host hands the latest back in `start`.
- **The streak:** `{ kind: "streak", current, longest }` in the kit's channel, once the host knows them and again just
  before it answers a save. Two numbers, no dates.

## What it promises

`tile/declaration.json` says what the game asks of a host and promises: no network; not told who is playing; one record
type, one daily a day, today's or yesterday's; free games never saved; the player's own past dailies read by the host, for
the once-a-day rule and the streak, with only the two numbers handed over; a game remembered in the browser; never saved to
a file with progress; and that the days are picked. It is a **version 2** declaration: a host refuses any entry it doesn't
know (`test/declaration-v2.mjs` is the check). A host approves three files together, by their CIDs: the engine, the
declaration and the lexicon copy (`scripts/publish-tile.mjs` lists them). A change to the look, the words or the sounds
changes none of them.

## The record

`cafe.thunderbird.shipcaptaincrew.game` (`lexicons/`), written by the host into the player's own account: `mode`, `day`,
`order`, `moves`, `ending`, `crewRoll`, `rolls`, `cargo` and `score` from the game; `$type`, `game`, `engine`,
`declaration` and `createdAt` from the host. To check one, ask the engine about its day and moves: it must answer with
exactly the other fields (`tile/scc-record.js`). `declaration` says which promises a record claims, not that they were kept.

## Publishing (from thunderbird.cafe)

- `node scripts/publish-lexicons.mjs` (`--dry-run` first): the lexicon; the Wix TXT record `_lexicon.shipcaptaincrew`
  (value `did=did:plc:6vxjigxrqizmbo56gojxico3`) says the name is thunderbird.cafe's.
- `node scripts/publish-tile.mjs` (`--dry-run` first): the tile. The first run makes a new record; later runs update it in
  place. It publishes only the approved set, and only with the lexicon as published.
- Both write their part of `published.json` (commit it). The app password: `$env:BSKY_APP_PASSWORD`, or asked for.

## Little taps

The moon and the clouds swing, the boat rocks and the waves slosh, the crew hops and the captain salutes. Looks only (in
`tile/scenery.js`); nothing moves with reduced motion.

## The sounds

On by default, silent until the first tap, muted for the visit by the speaker at the top. `tools/sound-tuning.html` opens
with a double click: every sound with louder, quieter, higher and lower, each note if you want it, the sea at every
strength, two versions to compare, and "Copy settings" for `tile/sound.js`. After a change there: `npm run tuning-page`.

**The listing on ATmosphere Games** (https://atmosphere.games/thunderbird.cafe/ship-captain-crew):
`node scripts/publish-define.mjs` (`--dry-run` first) writes one `games.atmosphere.define` record, key `ship-captain-crew`,
with the tile's own banner and icon. To change it, edit `buildRecord` there and run it again: the same key, updated in place.
Run it after a revise too, so its date follows.

## Trying the rules

`tools/try-many-days.html` opens with a double click: the real engine's dice for real days, one after another, with a
running count beside other ways to play. `npm run try-page` rebuilds it after a change.

## Checks

`npm test` (no packages needed; about 20 seconds): the engine asks for no imports; **50,000 games played side by side,
engine and reference identical after every move**; every way to play 90 real days checks to its own result; tampered and
malformed games refused; the picked days, the tree of dice, snake eyes, the orders and the streak; and 27 copies of the engine,
each with one rule broken, all caught (this one needs clang, and is skipped without it). `SCC_GAMES=2000` for a quick run.

`python test/browser/check_tile.py` (Playwright with Chromium; about 3 minutes): the page at fourteen sizes, from a 300 x 250
card to a wide window, with nothing outside, covered or spilling (`--wide` tries it with wider letters, `--break tags`
shows the check catching a fault); in the stand-in host, a reload in the middle of a game, saving, declining, the streak
before and after, copying from a frame on another site, a daily saved after midnight, and kept data that isn't a real game;
the sea with WebGL dropping out, and still for reduced motion; and each sound at its moment, muted, and before the first tap.

`npm run check-engine` rebuilds the engine to a temporary file and says whether it matches the committed one (needs
clang 18.1.3). `tools/all-seeds.c` tried every one of the 4,294,967,296 seeds: each finds its dice within 27
sets (1.85 on average), against the engine's limit of 64.
It takes minutes and is needed again only if the dice change.

## Credit

The hunt is from House Dice by pyxorium (https://pyxorium.tngl.io/dicestreak/).
