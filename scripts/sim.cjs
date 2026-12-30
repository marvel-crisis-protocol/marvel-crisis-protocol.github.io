// Runs many headless matches between Game bots.
//   node scripts/sim.cjs --games 50 --p1 avengers --p2 cabal --bots greedy,greedy
//   node scripts/sim.cjs --all --games 20          (every preset pairing)
const { pool } = require("../game/catalog.cjs");
const { playMatch, policies } = require("../game/ai/bot.cjs");

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .join(" ")
    .split("--")
    .filter(Boolean)
    .map((part) => {
      const [key, ...rest] = part.trim().split(" ");
      return [key, rest.join(" ") || true];
    }),
);
const games = Number(args.games || 20);
const [bot1, bot2] = String(args.bots || "greedy,greedy").split(",");
for (const name of [bot1, bot2])
  if (!policies[name])
    throw Error(
      `Unknown bot "${name}". Available: ${Object.keys(policies).join(", ")}`,
    );
// --weights hand,tuned: evaluation weights per side (default: tuned if fitted).
const [w1, w2] = args.weights ? String(args.weights).split(",") : [];
const seed0 = Number(args.seed || 1);
const ids = pool.presets.map((p) => p.id);
const pairs = args.all
  ? ids.flatMap((a) => ids.filter((b) => b !== a).map((b) => [a, b]))
  : [[args.p1 || "avengers", args.p2 || "cabal"]];

const rows = [];
for (const [p1, p2] of pairs) {
  const result = {
    p1,
    p2,
    games: 0,
    wins: { p1: 0, p2: 0, none: 0 },
    vp: { p1: 0, p2: 0 },
    rounds: 0,
    unfinished: 0,
    errors: {},
    ms: 0,
  };
  for (let g = 0; g < games; g++) {
    const started = Date.now();
    const match = playMatch({
      p1,
      p2,
      bots: { p1: bot1, p2: bot2 },
      weights: { p1: w1, p2: w2 },
      seed: seed0 + g * 7919,
    });
    result.ms += Date.now() - started;
    result.games++;
    result.wins[match.winner || "none"]++;
    result.vp.p1 += match.score.p1;
    result.vp.p2 += match.score.p2;
    result.rounds += match.rounds;
    if (!match.finished) result.unfinished++;
    for (const e of match.errors) result.errors[e] = (result.errors[e] || 0) + 1;
    if (match.stuck)
      result.errors["stuck in " + match.phase] =
        (result.errors["stuck in " + match.phase] || 0) + 1;
  }
  rows.push(result);
  const n = result.games;
  console.log(
    `${p1} (${bot1}) vs ${p2} (${bot2}): ` +
      `p1 ${result.wins.p1} / p2 ${result.wins.p2} / none ${result.wins.none} of ${n}` +
      ` · avg VP ${(result.vp.p1 / n).toFixed(1)}:${(result.vp.p2 / n).toFixed(1)}` +
      ` · avg rounds ${(result.rounds / n).toFixed(1)}` +
      ` · ${(result.ms / n / 1000).toFixed(1)} s/game` +
      (result.unfinished ? ` · unfinished ${result.unfinished}` : "") +
      (Object.keys(result.errors).length ? " · errors " + JSON.stringify(result.errors) : ""),
  );
}
if (args.json) console.log(JSON.stringify(rows, null, 1));
