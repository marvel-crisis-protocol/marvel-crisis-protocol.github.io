// Tunes the evaluation weights with SPSA on search-vs-search matches.
// Every iteration draws a random ±1 direction for all weights at once; the
// "plus" and "minus" weights play each other with the fast search (two
// matches, sides swapped, same dice), and the weights move towards the
// winner. Several directions run in parallel worker processes.
// Weights are w = hand + scale·θ, with scale = |hand| (0.1 for zero weights);
// the score weight stays 1 as the unit of the evaluation.
//   node scripts/tune-spsa.cjs --iterations 25 --parallel 6
// Progress: .runtime/ai-matches/spsa.jsonl; result: game/ai/weights.json.
const fs = require("node:fs");
const path = require("node:path");
const { fork } = require("node:child_process");

if (process.argv[2] === "--worker") {
  const bot = require("../game/ai/bot.cjs");
  const fast = (state, side, random) =>
    state.phase === "activation"
      ? bot.rolloutSearch(state, side, random, { width: 4, samples: 8, rollouts: 8 })
      : bot.greedy(state, side, random);
  bot.policies.fast = fast;
  process.on("message", ({ p1, p2, w1, w2, seed }) => {
    const match = bot.playMatch({
      p1,
      p2,
      bots: { p1: "fast", p2: "fast" },
      weights: { p1: w1, p2: w2 },
      seed,
      maxSteps: 2500,
    });
    process.send({
      score: match.score,
      winner: match.winner,
      finished: match.finished,
    });
    process.exit(0);
  });
  return;
}

const bot = require("../game/ai/bot.cjs");
const { pool } = require("../game/catalog.cjs");
const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, value, i, all) => {
    if (value.startsWith("--")) pairs.push([value.slice(2), all[i + 1]]);
    return pairs;
  }, []),
);
const iterations = Number(args.iterations || 25);
const parallel = Number(args.parallel || 6);
const c = Number(args.c || 0.3);
const a0 = Number(args.a || 0.004);
const names = bot.featureNames.filter((n) => n !== "score");
const hand = bot.handWeights;
const scale = Object.fromEntries(names.map((n) => [n, Math.abs(hand[n]) || 0.1]));
const ids = pool.presets.map((p) => p.id);
const pairs = ids.flatMap((a) => ids.filter((b) => b !== a).map((b) => [a, b]));
const progress = path.join(__dirname, "../.runtime/ai-matches/spsa.jsonl");
const out = path.join(__dirname, "../game/ai/weights.json");

const weightsOf = (theta) => ({
  ...hand,
  ...Object.fromEntries(names.map((n) => [n, +(hand[n] + scale[n] * theta[n]).toFixed(4)])),
});

function play(job) {
  return new Promise((resolve) => {
    const child = fork(__filename, ["--worker"]);
    child.on("message", resolve);
    child.on("exit", (code) => code && resolve(null));
    child.send(job);
  });
}

// Result of `a` over `b` in one match: VP margin plus 10 for the win.
const margin = (r, aSide) => {
  if (!r) return 0;
  const bSide = aSide === "p1" ? "p2" : "p1";
  const win = r.winner === aSide ? 10 : r.winner === bSide ? -10 : 0;
  return r.score[aSide] - r.score[bSide] + win;
};

// Plus vs minus weights over `n` matches per side in parallel batches.
async function duel(wa, wb, jobs) {
  const results = await Promise.all(
    jobs.map(({ p1, p2, seed, aSide }) =>
      play(
        aSide === "p1"
          ? { p1, p2, w1: wa, w2: wb, seed }
          : { p1, p2, w1: wb, w2: wa, seed },
      ).then((r) => margin(r, aSide)),
    ),
  );
  return results;
}

(async () => {
  const theta = Object.fromEntries(names.map((n) => [n, 0]));
  let seed = 1;
  fs.writeFileSync(progress, "");
  for (let k = 0; k < iterations; k++) {
    const ak = a0 / Math.pow(1 + k / 10, 0.602);
    const random = bot.rng(1000 + k);
    const directions = Array.from({ length: parallel }, () =>
      Object.fromEntries(names.map((n) => [n, random(2) ? 1 : -1])),
    );
    const jobs = [];
    directions.forEach((delta, d) => {
      const [p1, p2] = pairs[random(pairs.length)];
      const s = seed++ * 7919;
      for (const aSide of ["p1", "p2"]) jobs.push({ d, p1, p2, seed: s, aSide });
    });
    const plus = directions.map((delta) =>
      weightsOf(Object.fromEntries(names.map((n) => [n, theta[n] + c * delta[n]]))),
    );
    const minus = directions.map((delta) =>
      weightsOf(Object.fromEntries(names.map((n) => [n, theta[n] - c * delta[n]]))),
    );
    const started = Date.now();
    const results = await Promise.all(
      jobs.map((job) => duel(plus[job.d], minus[job.d], [job]).then(([m]) => ({ d: job.d, m }))),
    );
    const gains = directions.map((_, d) =>
      results.filter((r) => r.d === d).reduce((sum, r) => sum + r.m, 0) / 2,
    );
    for (const n of names) {
      const g = directions.reduce((sum, delta, d) => sum + (gains[d] / (2 * c)) * delta[n], 0) / parallel;
      theta[n] = Math.max(-1.5, Math.min(3, theta[n] + ak * g));
    }
    const line = {
      iteration: k + 1,
      seconds: Math.round((Date.now() - started) / 1000),
      gains,
      weights: weightsOf(theta),
    };
    fs.appendFileSync(progress, JSON.stringify(line) + "\n");
    console.log(`iteration ${k + 1}: gains ${gains.join(" ")} · ${line.seconds} s`);
  }

  if (args.check === "0") return;
  // Final check: tuned vs hand over every pairing, both sides.
  const tuned = weightsOf(theta);
  const jobs = pairs.flatMap(([p1, p2], i) =>
    ["p1", "p2"].map((aSide) => ({ p1, p2, seed: 900000 + i * 7919, aSide })),
  );
  const margins = [];
  for (let i = 0; i < jobs.length; i += parallel * 2)
    margins.push(...(await duel(tuned, hand, jobs.slice(i, i + parallel * 2))));
  const wins = margins.filter((m) => m > 0).length + margins.filter((m) => m === 0).length / 2;
  const vsHand = {
    wins,
    games: margins.length,
    avgMargin: +(margins.reduce((a, b) => a + b, 0) / margins.length).toFixed(2),
  };
  console.log("tuned " + JSON.stringify(tuned));
  console.log(`vs hand: ${wins}/${margins.length}, avg margin ${vsHand.avgMargin}`);
  fs.writeFileSync(
    out,
    JSON.stringify({ tuned, vsHand, method: "spsa", iterations, fittedAt: new Date().toISOString() }, null, 1) + "\n",
  );
  console.log("saved " + path.relative(process.cwd(), out));
})();
