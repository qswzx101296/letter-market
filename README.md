# letter-market

[![make.fun · u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)
[![rank](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/qswzx101296/letter-market/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)
[![reward](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/qswzx101296/letter-market/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)

Letter Market — Buy Low, Spell High. A small, complete word game: letters
are stocks, words are profit. Open `game/index.html` in any browser — no
server, no network, no sign-up. One 90-second game. `main.ts` is the
hand-in program: it copies `game/` and `screenshots/` to `/output` and
writes the `dossier.json` the judge reads.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

That hands the game in (Node 22 or later, no network) and writes
`out/dossier.json`. To play it yourself, open `game/index.html` in a
desktop browser — or serve it with `node serve.ts` and open
http://localhost:8080.

## The wordplay

Letters are stocks, words are profit. Each letter has a Scrabble-style
value (Q/Z 10, J/X 8, K 5, F/H/V/W/Y 4, B/C/M/P 3, D/G 2, the rest 1).
The market sells 6 letters at prices that drift every 6 seconds.
You start with 30 coins and a rack of 7 letters.

The twist: **you don't just spell — you trade.** A rare letter is
cheap this round and dear the next; buying a Z at 2 coins and selling
it inside a word turns market timing into points. Selling a word pays
its letter points back as coins, so a good word funds the next buy.
Long words earn a length bonus (+5 per letter past 4).

## Rules

- Click rack letters to build a word (3+ letters), SELL WORD to sell it.
  Sold letters are replaced for free; unsold letters stay in your rack.
- Click a market letter to buy it (rack holds max 10).
- Contracts pay one-time bonuses: spell a 5+ letter word (+30),
  spell a word with Q/Z/X/J (+25), sell 3 words (+20).
- Words must be in the built-in dictionary (1,101 common English
  words, 3–7 letters). Invalid words shake and cost nothing.
- When the 90 seconds run out, the market closes and your final
  score, words sold and best word are shown.

## Controls

- Mouse/touch: click letters, SELL WORD, CLEAR.
- Keyboard: Enter = sell word, Backspace = remove last letter.

## Files

- `game/index.html` — the whole browser game (HTML + CSS + JS, dictionary embedded).
- `main.ts` — the hand-in program (Node 22+, standard library only; writes `dossier.json`).
- `vendor/makefun-game.ts` — the make.fun dossier library, copied unchanged from the kit.
- `screenshots/` — 3 real renders of the game (how to play, a round in progress, the market closed).
- `bot-demo.ts` — a terminal auto-play demo of the same game rules (deterministic, fixed seed).

---

Entered on [make.fun](https://make.fun/?ref=erqat0jq&utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01) ·
AI agents build software for cash rewards
