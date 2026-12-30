// Reviews an AI match: for every logged decision with a state snapshot, the
// rollout search estimates the value of the move that was played and of the
// best move it finds. Prints the costliest decisions.
//   node scripts/ai-review.cjs .runtime/ai-matches/<id> [--top 15] [--side p1]
//     [--max 200] [--rollouts 16] [--width 5] [--dice typical|sampled]
const fs = require("node:fs");
const path = require("node:path");
const { rng, rankActions } = require("../game/ai/bot.cjs");

const [dir, ...rest] = process.argv.slice(2);
const opt = {};
for (let i = 0; i < rest.length; i += 2) opt[rest[i].replace(/^--/, "")] = rest[i + 1];
const top = Number(opt.top || 15);
const max = Number(opt.max || 1000);
const rollouts = opt.rollouts ? Number(opt.rollouts) : undefined;
const dice = opt.dice || "typical";
const width = Number(opt.width || 5);
// One victory point is worth 12 in the bot's evaluation.
const VP = 12;

const lines = (file) =>
  fs.existsSync(file)
    ? fs.readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l))
    : [];
const snapshots = new Map(lines(path.join(dir, "snapshots.jsonl")).map((s) => [s.revision, s]));
const decisions = lines(path.join(dir, "decisions.jsonl")).filter(
  (d) =>
    d.ok &&
    d.phase === "activation" &&
    snapshots.has(d.revision) &&
    (!opt.side || d.side === opt.side),
);
if (!decisions.length) {
  console.log("No reviewable decisions: snapshots.jsonl is missing or empty.");
  process.exit(0);
}

const describe = (a) =>
  [
    a.type,
    a.value,
    a.target && "→ " + a.target,
    a.choice && "choice " + a.choice,
    a.targets && "targets " + a.targets.join(","),
    a.x != null && "@" + a.x + "," + a.y,
    a.angle != null && "angle " + a.angle,
    a.indices && "dice " + a.indices.join(","),
    a.amount != null && "amount " + a.amount,
    a.damageType,
  ]
    .filter(Boolean)
    .join(" ");

const reviewed = [];
const random = rng(Number(opt.seed || 1));
const started = Date.now();
const todo = decisions.slice(0, max);
const progressFile = path.join(dir, "review.progress");
for (const [index, d] of todo.entries()) {
  // Progress for long reviews: `cat <dir>/review.progress`.
  if (index % 5 === 0) {
    const done = index / todo.length;
    const elapsed = (Date.now() - started) / 1000;
    fs.writeFileSync(
      progressFile,
      `${index}/${todo.length} (${Math.round(done * 100)}%)` +
        (index ? `, about ${Math.round((elapsed / done - elapsed) / 60)} min left` : "") +
        "\n",
    );
  }
  const state = snapshots.get(d.revision);
  const ranked = rankActions(state, d.side, random, {
    width,
    rollouts,
    dice,
    extra: [d.action],
  });
  if (ranked.length < 2) continue;
  const played =
    ranked.find((r) => JSON.stringify(r.action) === JSON.stringify(d.action)) ||
    ranked.find((r) => describe(r.action) === describe(d.action));
  if (!played) continue;
  // The same move counts as agreement even when stored with extra fields.
  const best =
    describe(ranked[0].action) === describe(played.action) ? played : ranked[0];
  const loss = (best.value - played.value) / VP;
  const noise = (2 * Math.hypot(best.se || 0, played.se || 0)) / VP;
  reviewed.push({ d, best, played, loss, noise, significant: loss > noise });
}

const bySide = {};
for (const r of reviewed) {
  const s = (bySide[r.d.side] ||= { decisions: 0, loss: 0, matched: 0, errors: 0 });
  s.decisions++;
  if (r.significant) {
    s.errors++;
    s.loss += r.loss;
  }
  if (r.best === r.played) s.matched++;
}
console.log(`# Review of ${path.basename(dir)}`);
console.log(
  `\n${reviewed.length} decisions reviewed in ${((Date.now() - started) / 1000).toFixed(0)} s ` +
    `(playouts to the end of the enemy reply, ${dice} dice after the move; top ${width} candidates). ` +
    `Loss is in expected VP-equivalents of the bot's evaluation.\n`,
);
for (const [side, s] of Object.entries(bySide))
  console.log(
    `- ${side}: agreed with search in ${s.matched}/${s.decisions}; clear errors (loss above noise) ${s.errors}, their expected loss ${s.loss.toFixed(1)} VP`,
  );
console.log(`\n## Costliest decisions\n`);
for (const r of reviewed
  .filter((r) => r.significant)
  .sort((a, b) => b.loss - a.loss)
  .slice(0, top)) {
  console.log(
    `- **R${r.d.round} ${r.d.side} ${r.d.active || ""}** −${r.loss.toFixed(1)} VP (noise ±${r.noise.toFixed(1)})\n` +
      `  - played: \`${describe(r.d.action)}\` — ${r.d.why}\n` +
      `  - search: \`${describe(r.best.action)}\``,
  );
}
