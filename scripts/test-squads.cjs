// Tests squads from a role card in search-bot matches: for a fixed crisis
// pair, the roster plays a given squad (and leader) against each other
// preset, from both sides, on the same seeds for every squad, so squads are
// compared on the same games. The opponent picks its own squad.
//   node scripts/test-squads.cjs --parallel 14 --seeds 3
// Progress: .runtime/ai-matches/squads.progress; results: squads.json
const fs = require("node:fs");
const path = require("node:path");
const { fork } = require("node:child_process");

const roster = "x-men-tournament";
const crises = {
  "serum+core": { secure: "infinity-formula-goes-missing-ca09", extract: "alien-ship-crashes-in-downtown-ca09", threat: 17 },
  "gamma+cube": { secure: "gamma-wave-sweeps-across-midwest-ca09", extract: "struggle-for-the-cube-continues-ca09", threat: 15 },
  "demons+senators": { secure: "demons-downtown-has-our-comeuppance-come-due-ca09", extract: "mutant-extremists-target-us-senators-ca09", threat: 19 },
};
const blue = "cyclops:X-Men Blue";
const gold = "storm:X-Men Gold";
// Arms: crisis pair, squad (null: the bot picks), leader.
const arms = [
  { id: "17 bot", crises: "serum+core" },
  { id: "17 attrition", crises: "serum+core", squad: ["cyclops", "colossus", "gambit", "domino", "magik"], leader: blue },
  { id: "17 scoring", crises: "serum+core", squad: ["cyclops", "colossus", "gambit", "magik", "shadowcat"], leader: blue },
  { id: "17 mixed Blue", crises: "serum+core", squad: ["cyclops", "storm", "colossus", "gambit", "shadowcat"], leader: blue },
  { id: "17 mixed Gold", crises: "serum+core", squad: ["cyclops", "storm", "colossus", "gambit", "shadowcat"], leader: gold },
  { id: "15 bot", crises: "gamma+cube" },
  { id: "15 attrition", crises: "gamma+cube", squad: ["cyclops", "colossus", "rogue", "gambit"], leader: blue },
  { id: "15 scoring", crises: "gamma+cube", squad: ["storm", "gambit", "domino", "shadowcat", "quicksilver"], leader: gold },
  { id: "19 bot", crises: "demons+senators" },
  { id: "19 attrition", crises: "demons+senators", squad: ["cyclops", "colossus", "rogue", "emma-frost", "gambit"], leader: blue },
  { id: "19 scoring", crises: "demons+senators", squad: ["cyclops", "gambit", "domino", "magik", "shadowcat", "quicksilver"], leader: blue },
];

if (process.argv[2] === "--worker") {
  const bot = require("../game/ai/bot.cjs");
  const { pool } = require("../game/catalog.cjs");
  process.on("message", ({ arm, me, enemy, seed }) => {
    const plan = crises[arm.crises];
    const p1 = me === "p1" ? roster : enemy;
    const p2 = me === "p1" ? enemy : roster;
    const tacticsFor = (characters) => {
      const names = characters.flatMap((id) => [pool.characters[id].name.split(",")[0], pool.characters[id].alterEgo].filter(Boolean));
      return pool.presets
        .find((p) => p.id === roster)
        .tactics.filter((id) => !pool.tactics[id].affiliation || pool.tactics[id].affiliation.name === "Uncanny X-Men")
        .map((id) => [id, names.some((n) => String(pool.tactics[id].body || "").includes(n)) ? 1 : 0])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([id]) => id);
    };
    // Setup is forced where the arm says so; everything else is the search bot.
    const forced = (state, side, random) => {
      if (["first-crisis", "second-crisis"].includes(state.phase)) {
        const value = plan[state.crisisKind];
        if (!state.offers.includes(value)) state.offers.push(value);
        return { type: "crisis", value };
      }
      if (state.phase === "threat") return { type: "threat", value: plan.threat };
      if (side === me && state.phase === "squad" && arm.squad)
        return { type: "squad", characters: arm.squad, tactics: tacticsFor(arm.squad), affiliation: "Uncanny X-Men" };
      if (side === me && state.phase === "leadership" && arm.leader) return { type: "leadership", value: arm.leader };
      return bot.policies.search(state, side, random);
    };
    bot.policies.forced = forced;
    const m = bot.playMatch({ p1, p2, bots: { p1: "forced", p2: "forced" }, seed, maxSteps: 2500 });
    process.send({
      score: m.score,
      winner: m.winner,
      finished: m.finished,
      squad: m.squads?.[me]?.characters,
      leader: m.state.leaders?.[me],
      mission: m.state.mission,
      threat: m.state.threat,
    });
    process.exit(0);
  });
  return;
}

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, value, i, all) => {
    if (value.startsWith("--")) pairs.push([value.slice(2), all[i + 1]]);
    return pairs;
  }, []),
);
const parallel = Number(args.parallel || 14);
const seeds = Number(args.seeds || 3);
const only = args.arms ? args.arms.split(",") : null;
const runtime = path.join(__dirname, "../.runtime/ai-matches");
fs.mkdirSync(runtime, { recursive: true });
const progressFile = path.join(runtime, "squads.progress");
const logFile = path.join(runtime, "squads.jsonl");
const resultFile = path.join(runtime, "squads.json");
const enemies = ["brotherhood-tournament", "avengers", "cabal"];

const jobs = [];
for (const arm of arms.filter((a) => !only || only.includes(a.id)))
  for (const enemy of enemies)
    for (const me of ["p1", "p2"])
      for (let k = 0; k < seeds; k++) jobs.push({ arm, enemy, me, seed: 40001 + k * 7919 + enemies.indexOf(enemy) * 101 });

const run = (job) =>
  new Promise((resolve) => {
    const child = fork(__filename, ["--worker"]);
    const timer = setTimeout(() => child.kill(), 10 * 60 * 1000);
    child.on("message", (r) => resolve({ job, r }));
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code !== 0) resolve({ job, r: null });
    });
    child.send(job);
  });

(async () => {
  fs.writeFileSync(logFile, "");
  const results = [];
  let next = 0;
  const started = Date.now();
  const lane = async () => {
    while (next < jobs.length) {
      const res = await run(jobs[next++]);
      results.push(res);
      fs.appendFileSync(logFile, JSON.stringify({ arm: res.job.arm.id, enemy: res.job.enemy, me: res.job.me, seed: res.job.seed, ...res.r }) + "\n");
      const done = results.length / jobs.length;
      const elapsed = (Date.now() - started) / 1000;
      fs.writeFileSync(progressFile, `squads: ${results.length}/${jobs.length} (${Math.round(done * 100)}%), about ${Math.round((elapsed / done - elapsed) / 60)} min left\n`);
    }
  };
  await Promise.all(Array.from({ length: parallel }, lane));
  const table = {};
  for (const { job, r } of results) {
    const s = (table[job.arm.id] ||= { games: 0, wins: 0, margin: 0, failed: 0, squads: {} });
    s.games++;
    if (!r) {
      s.failed++;
      continue;
    }
    const them = job.me === "p1" ? "p2" : "p1";
    if (r.winner === job.me) s.wins++;
    else if (!r.winner) s.wins += 0.5;
    s.margin += r.score[job.me] - r.score[them];
    const key = (r.squad || []).join(",") + " / " + (r.leader || "");
    s.squads[key] = (s.squads[key] || 0) + 1;
  }
  for (const s of Object.values(table)) s.margin = +(s.margin / (s.games - s.failed || 1)).toFixed(2);
  fs.writeFileSync(resultFile, JSON.stringify(table, null, 1) + "\n");
  console.log(JSON.stringify(table, null, 1));
})();
