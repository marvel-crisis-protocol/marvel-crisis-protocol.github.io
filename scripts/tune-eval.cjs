// Fits the bot's evaluation weights on self-play: positions from greedy bot
// matches are labelled with the final result, and a ridge regression learns
// how much each feature predicts the final VP margin. Repeats a few times,
// each round playing with the latest weights. Saves game/ai/weights.json.
//   node scripts/tune-eval.cjs --games 200 --iterations 3
const fs = require("node:fs");
const path = require("node:path");
const bot = require("../game/ai/bot.cjs");
const { candidates } = require("../game/ai/candidates.cjs");
const { pool } = require("../game/catalog.cjs");

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, value, i, all) => {
    if (value.startsWith("--")) pairs.push([value.slice(2), all[i + 1]]);
    return pairs;
  }, []),
);
const games = Number(args.games || 200);
const iterations = Number(args.iterations || 3);
const epsilon = Number(args.epsilon || 0.1);
const lambda = Number(args.lambda || 50);
const names = bot.featureNames;
const presets = pool.presets.map((p) => p.id);
const out = path.join(__dirname, "../game/ai/weights.json");

// Greedy with a little exploration, so the data covers more positions.
function explore(state, side, random) {
  if (random.next() < epsilon) {
    const options = candidates(state, side);
    for (let tries = 0; tries < 5 && options.length; tries++) {
      const action = options[random(options.length)];
      if (bot.tryAct(state, side, action, random)) return action;
    }
  }
  return bot.greedy(state, side, random);
}
bot.policies.explore = explore;

function collect(weights, seed0) {
  const rows = [];
  for (let g = 0; g < games; g++) {
    const p1 = presets[g % presets.length];
    const p2 = presets[Math.floor(g / presets.length) % presets.length];
    const samples = [];
    let step = 0;
    const match = bot.playMatch({
      p1,
      p2,
      bots: { p1: "explore", p2: "explore" },
      weights: { p1: weights, p2: weights },
      seed: seed0 + g * 7919,
      onStep: (_before, _side, _action, after) => {
        if (after.phase === "activation" && ++step % 4 === 0)
          samples.push(bot.features(after, "p1"));
      },
    });
    if (!match.finished) continue;
    const margin =
      match.score.p1 - match.score.p2 + (match.winner === "p1" ? 10 : -10);
    for (const f of samples) {
      rows.push([names.map((n) => f[n]), margin]);
      rows.push([names.map((n) => -f[n]), -margin]);
    }
    if ((g + 1) % 20 === 0) process.stderr.write(`  ${g + 1}/${games} games\n`);
  }
  return rows;
}

// Ridge regression without intercept (the evaluation is symmetric).
function fit(rows) {
  const k = names.length;
  const means = names.map((_, j) => rows.reduce((a, [x]) => a + Math.abs(x[j]), 0) / rows.length || 1);
  const A = Array.from({ length: k }, () => new Array(k).fill(0));
  const b = new Array(k).fill(0);
  for (const [x, y] of rows) {
    const z = x.map((v, j) => v / means[j]);
    for (let i = 0; i < k; i++) {
      b[i] += z[i] * y;
      for (let j = 0; j < k; j++) A[i][j] += z[i] * z[j];
    }
  }
  for (let i = 0; i < k; i++) A[i][i] += lambda;
  // Gaussian elimination.
  for (let i = 0; i < k; i++) {
    let p = i;
    for (let r = i + 1; r < k; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]];
    [b[i], b[p]] = [b[p], b[i]];
    for (let r = i + 1; r < k; r++) {
      const m = A[r][i] / A[i][i];
      for (let c = i; c < k; c++) A[r][c] -= m * A[i][c];
      b[r] -= m * b[i];
    }
  }
  const w = new Array(k).fill(0);
  for (let i = k - 1; i >= 0; i--) {
    let sum = b[i];
    for (let c = i + 1; c < k; c++) sum -= A[i][c] * w[c];
    w[i] = sum / A[i][i];
  }
  const weights = Object.fromEntries(names.map((n, j) => [n, +(w[j] / means[j]).toFixed(4)]));
  const residual =
    rows.reduce((a, [x, y]) => a + (y - x.reduce((s, v, j) => s + v * weights[names[j]], 0)) ** 2, 0) /
    rows.length;
  const variance = rows.reduce((a, [, y]) => a + y * y, 0) / rows.length;
  return { weights, r2: 1 - residual / variance, rows: rows.length };
}

let weights = bot.handWeights;
const history = [];
for (let it = 1; it <= iterations; it++) {
  process.stderr.write(`iteration ${it}: playing ${games} games\n`);
  const rows = collect(weights, 1000 * it);
  const result = fit(rows);
  console.log(`iteration ${it}: ${result.rows} positions, R² ${result.r2.toFixed(3)}`);
  console.log(JSON.stringify(result.weights));
  history.push({ iteration: it, r2: result.r2, positions: result.rows, weights: result.weights });
  weights = result.weights;
}
fs.writeFileSync(
  out,
  JSON.stringify({ tuned: weights, history, fittedAt: new Date().toISOString() }, null, 1) + "\n",
);
console.log("saved " + path.relative(process.cwd(), out));
