// Tunes the bot's evaluation weights by match results: change one weight,
// play greedy bots with the new weights against the current best (every preset
// pairing, both sides), keep the change if it wins clearly more often.
// Saves game/ai/weights.json { tuned, history }.
//   node scripts/tune-wins.cjs --passes 2 --step 0.5
const fs = require("node:fs");
const path = require("node:path");
const bot = require("../game/ai/bot.cjs");
const { pool } = require("../game/catalog.cjs");

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, value, i, all) => {
    if (value.startsWith("--")) pairs.push([value.slice(2), all[i + 1]]);
    return pairs;
  }, []),
);
const passes = Number(args.passes || 2);
let step = Number(args.step || 0.5);
const out = path.join(__dirname, "../game/ai/weights.json");
const ids = pool.presets.map((p) => p.id);
const pairs = ids.flatMap((a) => ids.filter((b) => b !== a).map((b) => [a, b]));
let seedCounter = 1;

// Score of `a` against `b`: wins + half of draws, over every pairing with
// `a` on each side. Returns { score, games, vp }.
function duel(a, b, rounds = 1) {
  let score = 0;
  let games = 0;
  let vp = 0;
  for (let r = 0; r < rounds; r++)
    for (const [p1, p2] of pairs) {
      const seed = seedCounter++ * 7919;
      for (const aSide of ["p1", "p2"]) {
        const bSide = aSide === "p1" ? "p2" : "p1";
        const match = bot.playMatch({
          p1,
          p2,
          weights: { [aSide]: a, [bSide]: b },
          seed,
        });
        games++;
        if (match.winner === aSide) score++;
        else if (!match.winner) score += 0.5;
        vp += match.score[aSide] - match.score[bSide];
      }
    }
  return { score, games, vp: vp / games };
}

let best = { ...bot.handWeights };
const history = [];
const log = (text) => {
  console.log(text);
  history.push(text);
};
for (let pass = 1; pass <= passes; pass++) {
  let changed = 0;
  for (const name of bot.featureNames) {
    const w = best[name];
    const tries = w
      ? [w * (1 + step), w * (1 - step)]
      : [0.05, -0.05];
    for (const value of tries) {
      const candidate = { ...best, [name]: +value.toFixed(4) };
      const first = duel(candidate, best);
      process.stderr.write(
        `pass ${pass} ${name} ${w} → ${candidate[name]}: ${first.score}/${first.games}\n`,
      );
      // Above 55% on the first 24 games: confirm on 24 more.
      if (first.score / first.games <= 0.55) continue;
      const second = duel(candidate, best);
      const total = (first.score + second.score) / (first.games + second.games);
      if (total < 0.58) continue;
      log(
        `pass ${pass}: ${name} ${w} → ${candidate[name]} (${(total * 100).toFixed(0)}% of ${first.games + second.games}, VP ${second.vp.toFixed(1)})`,
      );
      best = candidate;
      changed++;
      break;
    }
  }
  if (!changed) step /= 2;
}

const check = duel(best, bot.handWeights, 2);
log(
  `final vs hand: ${check.score}/${check.games} (${((check.score / check.games) * 100).toFixed(0)}%), avg VP margin ${check.vp.toFixed(1)}`,
);
console.log(JSON.stringify(best));
fs.writeFileSync(
  out,
  JSON.stringify(
    { tuned: best, history, vsHand: check, fittedAt: new Date().toISOString() },
    null,
    1,
  ) + "\n",
);
console.log("saved " + path.relative(process.cwd(), out));
