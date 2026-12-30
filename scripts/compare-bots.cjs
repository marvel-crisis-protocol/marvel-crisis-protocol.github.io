// Plays two bot variants against each other over every preset pairing, both
// sides, in parallel worker processes. Variants: search (threshold movement
// points), search-legacy (closest point to each point of interest only).
//   node scripts/compare-bots.cjs --a search --b search-old --rounds 1 --parallel 12
const { fork } = require("node:child_process");

// Weights of the evaluation before the Daze-chance danger terms.
const oldWeights = (bot) => ({ ...bot.handWeights, exposed: -0.1, danger: 0, holderDanger: 0 });
const variants = {
  search: { bot: "search", legacy: false },
  "search-legacy": { bot: "search", legacy: true },
  // Before threshold movement points and the danger terms.
  "search-old": { bot: "search", legacy: true, old: true },
  greedy: { bot: "greedy", legacy: false },
  // Search before the diverse shortlist (end, attacks always played out).
  "search-narrow": { bot: "search-narrow", legacy: false },
  // Horizon one exchange longer.
  "search-long": { bot: "search-long", legacy: false },
  // Playouts by the scripted policy.
  "search-scripted": { bot: "search-scripted", legacy: false },
};

if (process.argv[2] === "--worker") {
  const bot = require("../game/ai/bot.cjs");
  const { setLegacyMoves } = require("../game/ai/candidates.cjs");
  process.on("message", ({ p1, p2, v1, v2, seed }) => {
    const wrap = (v) => (state, side, random) => {
      setLegacyMoves(variants[v].legacy);
      return bot.policies[variants[v].bot](state, side, random);
    };
    bot.policies.v1 = wrap(v1);
    bot.policies.v2 = wrap(v2);
    const weights = (v) => (variants[v].old ? oldWeights(bot) : undefined);
    const m = bot.playMatch({
      p1,
      p2,
      bots: { p1: "v1", p2: "v2" },
      weights: { p1: weights(v1), p2: weights(v2) },
      seed,
      maxSteps: 2500,
    });
    process.send({ score: m.score, winner: m.winner, finished: m.finished });
    process.exit(0);
  });
  return;
}

const { pool } = require("../game/catalog.cjs");
const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, value, i, all) => {
    if (value.startsWith("--")) pairs.push([value.slice(2), all[i + 1]]);
    return pairs;
  }, []),
);
const a = args.a || "search";
const b = args.b || "search-legacy";
const rounds = Number(args.rounds || 1);
const parallel = Number(args.parallel || 12);
const ids = pool.presets.map((p) => p.id);
const pairs = ids.flatMap((x) => ids.filter((y) => y !== x).map((y) => [x, y]));
const jobs = [];
for (let r = 0; r < rounds; r++)
  pairs.forEach(([p1, p2], i) => {
    const seed = 31 + (r * pairs.length + i) * 7919;
    jobs.push({ p1, p2, v1: a, v2: b, seed, aSide: "p1" });
    jobs.push({ p1, p2, v1: b, v2: a, seed, aSide: "p2" });
  });

const run = (job) =>
  new Promise((resolve) => {
    const child = fork(__filename, ["--worker"]);
    // Some matches hang (not yet investigated): give up after --timeout minutes (10).
    const timer = setTimeout(() => child.kill(), Number(args.timeout || 10) * 60 * 1000);
    child.on("message", (r) => resolve({ job, r }));
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code !== 0) resolve({ job, r: null });
    });
    child.send(job);
  });

(async () => {
  const started = Date.now();
  const results = [];
  let next = 0;
  const lane = async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      const res = await run(job);
      results.push(res);
      const { r } = res;
      const bSide = job.aSide === "p1" ? "p2" : "p1";
      process.stderr.write(
        `${results.length}/${jobs.length} ${job.p1} vs ${job.p2} (${a} as ${job.aSide}): ` +
          (r ? `${r.score[job.aSide]}:${r.score[bSide]}${r.finished ? "" : " unfinished"}` : "error") +
          "\n",
      );
    }
  };
  await Promise.all(Array.from({ length: parallel }, lane));
  let wins = 0;
  let margin = 0;
  let unfinished = 0;
  for (const { job, r } of results) {
    if (!r) continue;
    const bSide = job.aSide === "p1" ? "p2" : "p1";
    if (r.winner === job.aSide) wins++;
    else if (!r.winner) wins += 0.5;
    if (!r.finished) unfinished++;
    margin += r.score[job.aSide] - r.score[bSide];
  }
  console.log(
    `${a} vs ${b}: ${a} won ${wins}/${results.length}, avg VP margin ${(margin / results.length).toFixed(1)}` +
      (unfinished ? `, unfinished ${unfinished}` : "") +
      ` · ${Math.round((Date.now() - started) / 1000)} s`,
  );
})();
