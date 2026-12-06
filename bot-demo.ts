// Letter Market — terminal demo and grader entrypoint (main.ts)
//
// The same game as index.html, played by a deterministic bot so the
// grader can run it headlessly: `node main.ts` (Node 22+, no network).
//
// Rules (identical to the browser game):
//   * Letters are stocks, words are profit. Letter values are Scrabble-style.
//   * The market sells 6 letters at prices that drift every 6 seconds.
//   * You start with 30 coins and a rack of 7 letters; the rack holds max 10.
//   * Sell a word of 3+ letters from the dictionary to earn its letter
//     points back as coins; words of 5+ letters earn +5 per letter past 4.
//   * Contracts pay one-time bonuses: 5+ letter word (+30), word with
//     Q/Z/X/J (+25), sell 3 words (+20).
//   * The game lasts 90 seconds (15 market ticks of 6 seconds).
//
// The bot's policy, one move per tick: sell the highest-scoring word the
// rack can spell; if no word is possible, buy the cheapest market letter
// that completes a word, when it can afford it. Then the market drifts.
//
// Determinism: every draw comes from a seeded RNG (mulberry32, fixed
// seed), never Math.random or the clock, so two runs produce byte-identical
// output. The program writes an action log (action_log.jsonl) and a
// summary (summary.json) to $MAKEFUN_OUTPUT_DIR (default: ./output),
// prints a short summary to stdout, and exits 0 well inside 10 seconds.
// It reads only its own repository (the dictionary comes from index.html
// next to this file) and makes no network calls.

import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// ---------------------------------------------------------------------------
// Game data — identical to index.html
// ---------------------------------------------------------------------------

const VALUES: Record<string, number> = {
  A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8, K: 5, L: 1,
  M: 3, N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1, U: 1, V: 4, W: 4, X: 8,
  Y: 4, Z: 10,
};

// Weighted bag: common letters appear more often.
const BAG =
  "AAAAAAAAABBCCDDDDEEEEEEEEEEEEFFGGGHHIIIIIIIIIJKLLLLMMNNNNNNOOOOOOOOPPQRRRRRRSSSSTTTTTTUUUUVVWWXYYZ";

const SEED = 20261206;
const TICKS = 15; // 15 ticks x 6 seconds = 90 seconds
const TICK_SECONDS = 6;
const START_COINS = 30;
const RACK_SIZE = 7;
const RACK_MAX = 10;
const MARKET_SIZE = 6;

type Contract = { id: string; text: string; bonus: number; test: (w: string, sold: number) => boolean };

const CONTRACTS: Contract[] = [
  { id: "long", text: "Spell a 5+ letter word", bonus: 30, test: (w) => w.length >= 5 },
  { id: "rare", text: "Spell a word with Q, Z, X or J", bonus: 25, test: (w) => /[QZXJ]/.test(w) },
  { id: "three", text: "Sell 3 words in total", bonus: 20, test: (_w, sold) => sold >= 3 },
];

// ---------------------------------------------------------------------------
// Seeded RNG (mulberry32) — the only source of randomness, so runs repeat.
// ---------------------------------------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Dictionary — read from index.html in this same repository, so the
// terminal demo and the browser game can never drift apart.
// ---------------------------------------------------------------------------

function loadDictionary(): string[] {
  const here = dirname(fileURLToPath(import.meta.url));
  const html = readFileSync(join(here, "index.html"), "utf8");
  const m = html.match(/var WORDS = new Set\(\("([^"]+)"\)\.split\(" "\)\)/);
  if (!m) throw new Error("dictionary not found in index.html");
  const words = m[1].split(" ").filter((w) => w.length >= 3 && w.length <= 7);
  if (words.length < 1000) throw new Error(`dictionary too small: ${words.length} words`);
  return words;
}

// ---------------------------------------------------------------------------
// Game state and rules — a mirror of the logic in index.html
// ---------------------------------------------------------------------------

type MarketLetter = { ch: string; price: number };

type State = {
  time: number;
  score: number;
  coins: number;
  wordsSold: number;
  rack: string[];
  market: MarketLetter[];
  best: string;
  bestPts: number;
  over: boolean;
  doneContracts: Record<string, boolean>;
};

function drawLetter(rng: () => number): string {
  return BAG[Math.floor(rng() * BAG.length)];
}

function fillRack(state: State, rng: () => number): void {
  while (state.rack.length < RACK_SIZE) state.rack.push(drawLetter(rng));
}

function fillMarket(state: State, rng: () => number): void {
  while (state.market.length < MARKET_SIZE) {
    state.market.push({ ch: drawLetter(rng), price: 1 + Math.floor(rng() * 9) });
  }
}

function jitterMarket(state: State, rng: () => number): void {
  for (const m of state.market) {
    m.price = Math.max(1, Math.min(12, m.price + (Math.floor(rng() * 5) - 2)));
  }
}

function wordPoints(word: string): number {
  let pts = 0;
  for (const ch of word) pts += VALUES[ch];
  if (word.length >= 5) pts += (word.length - 4) * 5; // length bonus
  return pts;
}

function canSpell(rack: string[], word: string): boolean {
  const counts: Record<string, number> = {};
  for (const ch of rack) counts[ch] = (counts[ch] ?? 0) + 1;
  for (const ch of word) {
    if (!counts[ch]) return false;
    counts[ch]--;
  }
  return true;
}

function findBestWord(rack: string[], words: string[]): string | null {
  let best: string | null = null;
  let bestPts = 0;
  for (const w of words) {
    const word = w.toUpperCase();
    if (!canSpell(rack, word)) continue;
    const pts = wordPoints(word);
    if (pts > bestPts) {
      bestPts = pts;
      best = word;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Action log — one JSON object per line, fixed key order, no timestamps.
// ---------------------------------------------------------------------------

type LogLine = Record<string, unknown>;
const logLines: LogLine[] = [];

function log(line: LogLine): void {
  logLines.push(line);
}

// ---------------------------------------------------------------------------
// The demo game
// ---------------------------------------------------------------------------

function main(): void {
  const rng = mulberry32(SEED);
  const words = loadDictionary();
  const wordSet = new Set(words.map((w) => w.toUpperCase()));

  const state: State = {
    time: 90, score: 0, coins: START_COINS, wordsSold: 0,
    rack: [], market: [], best: "", bestPts: 0, over: false, doneContracts: {},
  };
  fillRack(state, rng);
  fillMarket(state, rng);
  log({ t: 0, action: "start", rack: [...state.rack], market: state.market.map((m) => ({ ch: m.ch, price: m.price })), coins: state.coins, score: state.score });

  for (let tick = 1; tick <= TICKS; tick++) {
    const t = tick * TICK_SECONDS;

    // 1. Sell the best word the rack can spell, if any.
    const word = findBestWord(state.rack, words);
    if (word !== null && wordSet.has(word)) {
      const pts = wordPoints(word);
      state.score += pts;
      state.coins += pts;
      state.wordsSold++;
      if (pts > state.bestPts) {
        state.bestPts = pts;
        state.best = word;
      }
      // Remove the used tiles from the rack.
      const counts: Record<string, number> = {};
      for (const ch of word) counts[ch] = (counts[ch] ?? 0) + 1;
      state.rack = state.rack.filter((ch) => {
        if (counts[ch]) {
          counts[ch]--;
          return false;
        }
        return true;
      });
      fillRack(state, rng);
      log({ t, action: "sell", word, points: pts, score: state.score, coins: state.coins, words_sold: state.wordsSold, rack: [...state.rack] });
      for (const ct of CONTRACTS) {
        if (!state.doneContracts[ct.id] && ct.test(word, state.wordsSold)) {
          state.doneContracts[ct.id] = true;
          state.score += ct.bonus;
          state.coins += ct.bonus;
          log({ t, action: "contract", contract: ct.id, bonus: ct.bonus, score: state.score, coins: state.coins });
        }
      }
    } else {
      // 2. No word: buy the cheapest market letter that completes a word.
      let buyIndex = -1;
      let buyPrice = Infinity;
      state.market.forEach((m, i) => {
        if (state.coins < m.price || state.rack.length >= RACK_MAX) return;
        if (!findBestWord([...state.rack, m.ch], words)) return;
        if (m.price < buyPrice) {
          buyPrice = m.price;
          buyIndex = i;
        }
      });
      if (buyIndex >= 0) {
        const m = state.market[buyIndex];
        state.coins -= m.price;
        state.rack.push(m.ch);
        state.market.splice(buyIndex, 1);
        state.market.push({ ch: drawLetter(rng), price: 1 + Math.floor(rng() * 9) });
        log({ t, action: "buy", letter: m.ch, price: m.price, coins: state.coins, rack: [...state.rack] });
      } else {
        log({ t, action: "pass", reason: "no word to sell, no buy completes a word", coins: state.coins, rack: [...state.rack] });
      }
    }

    // 3. The market drifts.
    jitterMarket(state, rng);
    log({ t, action: "drift", market: state.market.map((m) => ({ ch: m.ch, price: m.price })) });
    state.time = 90 - t;
  }

  state.over = true;
  const contractsDone = CONTRACTS.filter((c) => state.doneContracts[c.id]).map((c) => c.id);
  log({ t: 90, action: "end", score: state.score, words_sold: state.wordsSold, best_word: state.best, best_points: state.bestPts, coins: state.coins, contracts: contractsDone });

  const summary = {
    game: "Letter Market",
    seed: SEED,
    ticks: TICKS,
    score: state.score,
    words_sold: state.wordsSold,
    best_word: state.best,
    best_points: state.bestPts,
    coins: state.coins,
    contracts_done: contractsDone,
    actions: logLines.length,
  };

  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "output";
  mkdirSync(outDir, { recursive: true });
  const logPath = join(outDir, "action_log.jsonl");
  const summaryPath = join(outDir, "summary.json");
  writeFileSync(logPath, logLines.map((l) => JSON.stringify(l)).join("\n") + "\n", "utf8");
  writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
  chmodSync(logPath, 0o644);
  chmodSync(summaryPath, 0o644);

  console.log("Letter Market — terminal demo");
  console.log(`Seed: ${SEED}`);
  console.log(`Sold ${summary.words_sold} words, best ${summary.best_word || "(none)"} (+${summary.best_points} pts)`);
  console.log(`Final score: ${summary.score} | Coins: ${summary.coins} | Contracts: ${contractsDone.join(", ") || "none"}`);
  console.log(`Action log: ${logPath} (${logLines.length} actions)`);
  console.log(`Summary: ${summaryPath}`);
}

main();
