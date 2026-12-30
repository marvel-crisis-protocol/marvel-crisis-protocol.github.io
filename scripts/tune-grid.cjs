// Grid search over a few evaluation weights with the search bot: every grid
// point plays the current weights over every preset pairing, both sides, in
// parallel worker processes. The best point above 58% plays a fresh
// confirmation set; if it holds, it is saved as `tuned` in game/ai/weights.json.
//   node scripts/tune-grid.cjs --parallel 14
// Progress: .runtime/ai-matches/grid.progress; results: .runtime/ai-matches/grid.json
const fs = require("node:fs");
const path = require("node:path");
const { fork } = require("node:child_process");

if (process.argv[2] === "--worker") {
  const bot = require("../game/ai/bot.cjs");
  process.on("message", ({ p1, p2, w1, w2, seed }) => {
    const m = bot.playMatch({
      p1,
      p2,
      bots: { p1: "search", p2: "search" },
      weights: { p1: w1, p2: w2 },
      seed,
      maxSteps: 2500,
    });
    process.send({ score: m.score, winner: m.winner, finished: m.finished });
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
const parallel = Number(args.parallel || 14);
const runtime = path.join(__dirname, "../.runtime/ai-matches");
const progressFile = path.join(runtime, "grid.progress");
const resultFile = path.join(runtime, "grid.json");
const base = { ...bot.handWeights };
const grid = [];
for (const danger of [-0.05, -0.15, -0.3])
  for (const holderDanger of [-0.2, -0.5, -1])
    if (danger !== base.danger || holderDanger !== base.holderDanger)
      grid.push({ ...base, danger, holderDanger });

const ids = pool.presets.map((p) => p.id);
const pairs = ids.flatMap((x) => ids.filter((y) => y !== x).map((y) => [x, y]));
const jobsFor = (point, seed0) =>
  pairs.flatMap(([p1, p2], i) =>
    ["p1", "p2"].map((aSide) => ({ point, p1, p2, aSide, seed: seed0 + i * 7919 })),
  );

const run = (job) =>
  new Promise((resolve) => {
    const child = fork(__filename, ["--worker"]);
    const a = grid[job.point] || job.weights;
    // Some matches hang (not yet investigated): give up after 8 minutes.
    const timer = setTimeout(() => child.kill(), 8 * 60 * 1000);
    child.on("message", (r) => resolve({ job, r }));
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code !== 0) resolve({ job, r: null });
    });
    child.send({
      p1: job.p1,
      p2: job.p2,
      seed: job.seed,
      w1: job.aSide === "p1" ? a : base,
      w2: job.aSide === "p1" ? base : a,
    });
  });

async function runAll(jobs, label) {
  const results = [];
  let next = 0;
  const started = Date.now();
  const lane = async () => {
    while (next < jobs.length) {
      const res = await run(jobs[next++]);
      results.push(res);
      const done = results.length / jobs.length;
      const elapsed = (Date.now() - started) / 1000;
      fs.writeFileSync(
        progressFile,
        `${label}: ${results.length}/${jobs.length} (${Math.round(done * 100)}%), about ${Math.round((elapsed / done - elapsed) / 60)} min left\n`,
      );
    }
  };
  await Promise.all(Array.from({ length: parallel }, lane));
  return results;
}

function summarize(results) {
  const out = {};
  for (const { job, r } of results) {
    const s = (out[job.point] ||= { wins: 0, games: 0, margin: 0, unfinished: 0 });
    s.games++;
    if (!r) continue;
    const bSide = job.aSide === "p1" ? "p2" : "p1";
    if (r.winner === job.aSide) s.wins++;
    else if (!r.winner) s.wins += 0.5;
    if (!r.finished) s.unfinished++;
    s.margin += r.score[job.aSide] - r.score[bSide];
  }
  for (const s of Object.values(out)) s.margin = +(s.margin / s.games).toFixed(2);
  return out;
}

(async () => {
  const jobs = grid.flatMap((_, point) => jobsFor(point, 70001));
  const stats = summarize(await runAll(jobs, "grid"));
  const table = grid.map((w, point) => ({
    danger: w.danger,
    holderDanger: w.holderDanger,
    ...stats[point],
  }));
  table.sort((a, b) => b.wins - a.wins || b.margin - a.margin);
  const report = { base: { danger: base.danger, holderDanger: base.holderDanger }, table };
  const best = table[0];
  if (best.wins / best.games > 0.58) {
    const point = grid.findIndex((w) => w.danger === best.danger && w.holderDanger === best.holderDanger);
    const confirm = summarize(await runAll(jobsFor(point, 990001), "confirm"))[point];
    report.confirm = { danger: best.danger, holderDanger: best.holderDanger, ...confirm };
    const total = (best.wins + confirm.wins) / (best.games + confirm.games);
    report.accepted = total >= 0.56;
    if (report.accepted) {
      const file = path.join(__dirname, "../game/ai/weights.json");
      fs.writeFileSync(
        file,
        JSON.stringify(
          { tuned: grid[point], method: "grid", report, fittedAt: new Date().toISOString() },
          null,
          1,
        ) + "\n",
      );
    }
  } else report.accepted = false;
  fs.writeFileSync(resultFile, JSON.stringify(report, null, 1) + "\n");
  console.log(JSON.stringify(report, null, 1));
})();
