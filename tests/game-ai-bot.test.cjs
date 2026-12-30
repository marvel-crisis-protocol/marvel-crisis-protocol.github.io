const test = require("node:test");
const assert = require("node:assert/strict");
const bot = require("../game/ai/bot.cjs");

test("greedy bots finish a match between tournament rosters", () => {
  const match = bot.playMatch({
    p1: "x-men-tournament",
    p2: "brotherhood-tournament",
    seed: 11,
  });
  assert.equal(match.finished, true);
  assert.equal(match.stuck, 0);
  assert.deepEqual(match.errors, []);
  assert.ok(["p1", "p2"].includes(match.winner));
});

test("the same seed replays the same match", () => {
  const a = bot.playMatch({ seed: 5 });
  const b = bot.playMatch({ seed: 5 });
  assert.deepEqual(a.score, b.score);
  assert.equal(a.steps, b.steps);
});

test("rollout ranking scores an extra action and puts the best first", () => {
  let snapshot = null;
  bot.playMatch({
    seed: 3,
    onStep: (_before, _side, _action, after) => {
      if (
        !snapshot &&
        after.phase === "activation" &&
        !after.active &&
        bot.decider(after)
      )
        snapshot = structuredClone(after);
    },
  });
  const side = bot.decider(snapshot);
  const extra = { type: "pass" };
  const ranked = bot.rankActions(snapshot, side, bot.rng(1), {
    width: 2,
    rollouts: 1,
    extra: [extra],
  });
  assert.ok(ranked.length >= 2);
  for (let i = 1; i < ranked.length; i++)
    assert.ok(ranked[i - 1].value >= ranked[i].value);
});

test("evaluation prefers victory points", () => {
  let state = null;
  bot.playMatch({
    seed: 2,
    onStep: (_b, _s, _a, after) => {
      if (!state && after.phase === "activation") state = structuredClone(after);
    },
  });
  const base = bot.evaluate(state, "p1");
  state.score.p1 += 1;
  assert.ok(bot.evaluate(state, "p1") > base);
});

test("typical dice spread rolls evenly over the faces", () => {
  const { typical } = require("../game/ai/bot.cjs");
  const random = typical(3);
  const counts = new Array(8).fill(0);
  for (let i = 0; i < 800; i++) counts[random(8)]++;
  for (const c of counts) assert.ok(Math.abs(c - 100) <= 2, String(counts));
  const again = typical(3);
  const replay = typical(3);
  assert.deepEqual([1, 2, 3].map(() => again(8)), [1, 2, 3].map(() => replay(8)));
});

test("with typical dice a move that rolls nothing is valued once, with no noise", () => {
  const bot = require("../game/ai/bot.cjs");
  const states = [];
  bot.playMatch({
    p1: "x-men-tournament",
    p2: "brotherhood-tournament",
    seed: 5,
    onStep: (before, side, action) => {
      if (before.phase === "activation" && action.type === "advance" && states.length < 1)
        states.push([structuredClone(before), side, action]);
    },
  });
  const [state, side, action] = states[0];
  const value = bot.actionValue(state, side, action, 11, { samples: 8, horizon: "exchange" });
  assert.equal(value.samples, 1);
  assert.equal(value.se, 0);
});

test("bot policies map exposes scripted alongside greedy and search tiers", () => {
  for (const name of [
    "greedy",
    "scripted",
    "search",
    "search-long",
    "search-scripted",
    "search-narrow",
    "sampled",
  ]) {
    assert.equal(typeof bot.policies[name], "function", `missing policy ${name}`);
  }
  const match = bot.playMatch({
    p1: "avengers",
    p2: "cabal",
    bots: { p1: "scripted", p2: "greedy" },
    seed: 7,
  });
  assert.equal(match.finished, true);
  assert.equal(match.stuck, 0);
  assert.deepEqual(match.errors, []);
});

test("activation switching cannot loop in greedy bots or re-select queued grunt parents", () => {
  const { candidates } = require("../game/ai/candidates.cjs");
  const engine = require("../game/engine.cjs");
  const { trial } = require("./helpers/game.cjs");

  // 1. Engine: activating Ultron with living drones must not offer Ultron again in selectable()
  const s = trial([
    ["p1", "ultron-metal-tyrant", 10, 18],
    ["p1", "ultron-drones-grunts", 12, 18],
    ["p1", "baron-helmut-zemo", 14, 18],
    ["p2", "hawkeye", 22, 18],
  ]);
  engine.act(s, "p1", { type: "activate", value: "p1:ultron-metal-tyrant" });
  assert.equal(s.active, "p1:ultron-drones-grunts");
  assert.equal(s.queuedParent, "p1:ultron-metal-tyrant");
  const engineActions = engine.view(s, "p1").actions.p1;
  assert.ok(
    !engineActions.some(
      (a) => a.type === "activate" && a.value === "p1:ultron-metal-tyrant",
    ),
    "queuedParent must not be offered as an activate option",
  );
  // 2. Candidates: once state.active is set, activate/pass are excluded so bots cannot ping-pong
  const botCandidates = candidates(s, "p1");
  assert.ok(!botCandidates.some((c) => c.type === "activate" || c.type === "pass"));

  // 3. Regression: seed 15839 (Avengers vs Brotherhood) previously ping-ponged activate infinitely
  let maxConsecutiveActivate = 0;
  let streak = 0;
  const match = bot.playMatch({
    p1: "avengers",
    p2: "brotherhood-tournament",
    bots: { p1: "greedy", p2: "greedy" },
    seed: 15839,
    onStep: (_b, _side, action) => {
      if (action.type === "activate") {
        streak++;
        if (streak > maxConsecutiveActivate) maxConsecutiveActivate = streak;
      } else {
        streak = 0;
      }
    },
  });
  assert.equal(match.finished, true);
  assert.equal(match.stuck, 0);
  assert.deepEqual(match.errors, []);
  assert.equal(maxConsecutiveActivate, 1);
});
