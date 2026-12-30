// Headless Game bots: a position evaluation, a fast greedy policy, a
// Monte Carlo rollout search on top of it, and a match runner.
const engine = require("../engine.cjs");
const mission = require("../mission.cjs");
const combat = require("../combat.cjs");
const { pool } = require("../catalog.cjs");
const { candidates } = require("./candidates.cjs");
const { dangerTo, dazeChance } = require("./danger.cjs");

const other = (side) => (side === "p1" ? "p2" : "p1");

function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const random = (n) => Math.floor(next() * n);
  random.next = next;
  return random;
}

// "Typical" dice: a golden-ratio sequence spreads consecutive rolls evenly
// over the faces, so a roll of n dice shows close to the average mix (about
// 1/8 criticals, 2/8 hits, 2/8 blanks...) with no lucky or unlucky streaks.
// Deterministic for a given seed. `random.next` (bot tie-breaks only) uses a
// separate stream so it does not shift the dice.
function typical(seed) {
  let x = ((seed >>> 0) % 1000) / 1000;
  const random = (n) => {
    x = (x + 0.6180339887498949) % 1;
    return Math.floor(x * n);
  };
  random.next = rng(seed).next;
  return random;
}

// Wraps a generator and counts the dice it rolls.
function counting(random) {
  const wrapped = (n) => {
    wrapped.rolls++;
    return random(n);
  };
  wrapped.rolls = 0;
  wrapped.next = random.next;
  return wrapped;
}

// Which side must decide now (p1 first when both can, e.g. squad selection).
function decider(state) {
  if (!state || state.phase === "finished") return null;
  for (const side of ["p1", "p2"])
    if (engine.view(state, side).actions[side]?.length) return side;
  return null;
}

function tryAct(state, side, action, random) {
  const copy = structuredClone(state);
  try {
    engine.act(copy, side, action, random);
    return copy;
  } catch {
    return null;
  }
}

// --- Evaluation -----------------------------------------------------------

const threatOf = (f) => pool.characters[f.slug]?.threatLevel || 2;
const toolLength = { S: 3.25, M: 5, L: 7.25 };

// Position features, each as (this side − enemy).
const featureNames = [
  "score", // victory points already scored
  "projected", // VP the next Cleanup would give now
  "projectedLate", // the same, weighted by how few rounds are left
  "health", // threat-weighted share of remaining HP
  "dazed", // threat of Dazed fighters
  "injured", // threat of fighters on their Injured side
  "ko", // threat of KO'd fighters
  "power", // Power, capped at 6 per fighter
  "distance", // inches from non-holders to their nearest objective
  "exposed", // holders in reach of an enemy that can still activate (old, weight 0)
  "danger", // threat-weighted chance of being Dazed by enemies still to activate
  "holderDanger", // the same chance summed over objective holders
];

function features(state, side) {
  const enemy = other(side);
  const f = Object.fromEntries(featureNames.map((n) => [n, 0]));
  f.score = (state.score?.[side] || 0) - (state.score?.[enemy] || 0);
  if (state.phase === "activation" && state.objectives.length) {
    const projected = mission.points(state);
    f.projected = projected[side] - projected[enemy];
    f.projectedLate = (f.projected * Math.min(6, state.round || 1)) / 6;
  }
  for (const fighter of state.fighters) {
    const sign = fighter.side === side ? 1 : -1;
    const worth = threatOf(fighter);
    if (fighter.ko) {
      f.ko += sign * worth;
      continue;
    }
    if (fighter.x == null) continue;
    const status = combat.status(fighter);
    f.health += (sign * worth * status.hp) / Math.max(1, status.maxHp);
    if (fighter.dazed) f.dazed += sign * worth;
    if (fighter.injured) f.injured += sign * worth;
    f.power += sign * Math.min(fighter.power || 0, 6);
  }
  const holders = new Set(state.objectives.map((o) => o.holder).filter(Boolean));
  for (const fighter of state.fighters) {
    if (fighter.x == null || fighter.grunt || !combat.usable(fighter)) continue;
    const sign = fighter.side === side ? 1 : -1;
    if (!holders.has(fighter.id)) {
      let nearest = Infinity;
      for (const o of state.objectives)
        if (o.x != null)
          nearest = Math.min(nearest, Math.hypot(o.x - fighter.x, o.y - fighter.y));
      if (Number.isFinite(nearest)) f.distance += sign * nearest;
      continue;
    }
    const exposed = state.fighters.some(
      (e) =>
        e.side !== fighter.side &&
        combat.usable(e) &&
        !e.activated &&
        !e.grunt &&
        Math.hypot(e.x - fighter.x, e.y - fighter.y) <=
          (toolLength[e.speed] || 5) + 3 * e.radius + 6,
    );
    if (exposed) f.exposed += sign;
  }
  for (const fighter of state.fighters) {
    if (fighter.x == null || !combat.usable(fighter)) continue;
    const sign = fighter.side === side ? 1 : -1;
    const p = dangerTo(state, fighter);
    if (!p) continue;
    f.danger += sign * threatOf(fighter) * p;
    if (holders.has(fighter.id)) f.holderDanger += sign * p;
  }
  return f;
}

// Weights in VP per unit of each feature. `hand` are the original guesses;
// `tuned` (if present) are fitted on self-play by scripts/tune-eval.cjs.
const handWeights = {
  score: 1,
  projected: 0.67,
  projectedLate: 0,
  health: 0.125,
  dazed: -0.125,
  injured: -0.067,
  ko: -0.33,
  power: 0.0125,
  distance: -0.01,
  exposed: 0,
  // Being Dazed costs about 0.25 VP per threat point (Dazed plus lost health)
  // and the activation. Grid search (scripts/tune-grid.cjs) picked -0.3 over
  // the first guess -0.15: 29.5 of 48 search matches.
  danger: -0.3,
  // A Dazed holder drops its objective: about one Cleanup's worth.
  holderDanger: -0.5,
};
let weightSets = { hand: handWeights };
try {
  weightSets = { ...weightSets, ...require("./weights.json") };
} catch {}
// Hand weights stay the default: regression-fitted ones lost 236 of 240
// greedy matches against them (see docs/ai-play/BOT.md).
let activeWeights = handWeights;
const useWeights = (w) => {
  activeWeights = typeof w === "string" ? weightSets[w] || handWeights : w || activeWeights;
  return activeWeights;
};

// Value in points (12 per VP) from one side's point of view.
function evaluate(state, side, weights = activeWeights) {
  if (state.phase === "finished")
    // Final score difference plus 10 VP for the win.
    return (
      12 * ((state.score?.[side] || 0) - (state.score?.[other(side)] || 0)) +
      (state.winner === side ? 120 : state.winner ? -120 : 0)
    );
  const f = features(state, side);
  let vp = 0;
  for (const name of featureNames) vp += (weights[name] || 0) * f[name];
  return 12 * vp;
}

// --- Policies -------------------------------------------------------------

// Greedy: apply each candidate to a copy and keep the best immediate value.
function greedy(state, side, random, { limit = 40 } = {}) {
  const options = candidates(state, side).slice(0, limit);
  let best = null;
  let bestValue = -Infinity;
  for (const action of options) {
    const next = tryAct(state, side, action, random);
    if (!next) continue;
    const value = evaluate(next, side) + random.next() * 0.01;
    if (value > bestValue) {
      bestValue = value;
      best = action;
    }
  }
  return best;
}

function fallback(state, side, random) {
  for (const action of [
    { type: "skip-effect" },
    { type: "end" },
    { type: "pass" },
    { type: "reaction", value: "skip" },
    ...candidates(state, side),
  ]) {
    const next = tryAct(state, side, action, random);
    if (next) return action;
  }
  return null;
}

// Plays the current decision with `policy`; returns the applied action.
function step(state, policy, random, stats) {
  const side = decider(state);
  if (!side) return null;
  let action = policy(state, side, random);
  try {
    if (!action) throw Error("no candidate");
    engine.act(state, side, action, random);
  } catch {
    action = fallback(state, side, random);
    if (!action) {
      if (stats) stats.stuck++;
      return null;
    }
    engine.act(state, side, action, random);
  }
  return { side, action };
}

// Plays a state out with the greedy policy. Horizon "round": to the end of
// the current round. Horizon "exchange": until this side is about to start
// its next activation (its own activation plus the enemy's reply).
function playout(state, side, random, horizon = "round", maxSteps = 400, policy) {
  return evaluate(playoutState(state, side, random, horizon, maxSteps, policy), side);
}

// The playout itself: the state where it stopped (for the trainer's trace).
// `policy`: who plays both sides in the playout (default the greedy bot).
function playoutState(state, side, random, horizon = "round", maxSteps = 400, policy) {
  const sim = structuredClone(state);
  const round = sim.round;
  let left = false;
  // "exchange": stop when this side is about to start its next activation;
  // "exchange2": one step further — its next activation and the enemy's
  // reply to it are played out too.
  const exchanges = { exchange: 1, exchange2: 2 }[horizon] || 0;
  let returns = 0;
  for (let i = 0; i < maxSteps; i++) {
    if (sim.phase === "finished" || sim.round > round) break;
    const next = decider(sim);
    if (exchanges) {
      if (next !== side) left = true;
      else if (left && !sim.active && !sim.effects?.length) {
        left = false;
        if (++returns >= exchanges) break;
      }
    }
    if (!step(sim, policy || ((s, p, rr) => greedy(s, p, rr, { limit: 16 })), random)) break;
  }
  return sim;
}

// Value of an action. Each sample rolls the action's own dice afresh (the
// same dice for every candidate: common random numbers), then evaluates the
// result at once (horizon "now") or plays on. With `dice: "typical"` the
// playout after the action uses typical dice, so it adds no noise, and an
// action that rolled nothing needs only one sample.
function actionValue(state, side, action, seed, { samples, horizon, dice = "typical", playoutPolicy }) {
  const values = [];
  for (let i = 0; i < samples; i++) {
    const local = counting(rng(seed + i * 7919));
    const next = tryAct(state, side, action, local);
    if (!next) continue;
    const after = dice === "typical" ? typical(seed) : local;
    values.push(
      horizon === "now" ? evaluate(next, side) : playout(next, side, after, horizon, 400, playoutPolicy),
    );
    if (dice === "typical" && !local.rolls) break;
  }
  const n = values.length || 1;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1);
  return { mean, se: Math.sqrt(variance / n), samples: values.length };
}

// Decisions about dice and reactions, whose value depends mostly on one roll.
const diceDecision = (state, side) =>
  ["modify-dice", "reaction", "nice-punch", "no-more-mutants"].some((type) =>
    engine.view(state, side).actions[side]?.some((a) => a.type === type),
  );

// Rollout search over the top greedy candidates. Returns
// [{ action, value, se, quick }] best first; `uncertain` marks results whose
// lead over the next move is within the noise.
function rankActions(
  state,
  side,
  random,
  { width = 5, rollouts, samples, horizon, dice = "typical", extra = [], shortlist = "diverse", playoutPolicy } = {},
) {
  const scored = [];
  const seen = new Set();
  // The quick one-step score only shortlists; it uses typical dice so that
  // one unlucky trial roll does not drop an attack.
  // ("top": the previous shortlist — the real dice and the top ones only.)
  const quickDice = shortlist === "top" ? random : typical(Math.floor(random.next() * 2 ** 31));
  for (const action of [...extra, ...candidates(state, side)]) {
    const key = JSON.stringify(action);
    if (seen.has(key)) continue;
    seen.add(key);
    const next = tryAct(state, side, action, quickDice);
    if (next) scored.push({ action, quick: evaluate(next, side) });
  }
  scored.sort((a, b) => b.quick - a.quick);
  const keep = scored.slice(0, width);
  // One step cannot see why staying (end, which keeps a holder on its point)
  // or an attack pays off later, so the best option of every kind always
  // reaches the playouts, next to the top ones.
  if (shortlist !== "top")
  for (const type of new Set(scored.map((o) => o.action.type))) {
    const first = scored.find((o) => o.action.type === type);
    if (!keep.includes(first)) keep.push(first);
  }
  for (const e of extra) {
    const found = scored.find((o) => JSON.stringify(o.action) === JSON.stringify(e));
    if (found && !keep.includes(found)) keep.push(found);
  }
  // Every decision is played out to the enemy's reply. With typical dice
  // only the decision's own roll is sampled. With random dice ("sampled"),
  // decisions about dice and reactions get more samples, since one roll
  // moves their value most.
  const diceChoice = diceDecision(state, side);
  const typicalDice = dice === "typical";
  samples ??= typicalDice ? 16 : 32;
  rollouts ??= typicalDice ? 16 : 12;
  const mode = horizon || "exchange";
  const seed = Math.floor(random.next() * 2 ** 31);
  for (const option of keep) {
    if (keep.length < 2) {
      Object.assign(option, { value: option.quick, se: 0 });
      continue;
    }
    const { mean, se } = actionValue(state, side, option.action, seed, {
      samples: diceChoice || mode === "now" ? samples : rollouts,
      horizon: mode,
      dice,
      playoutPolicy,
    });
    Object.assign(option, { value: mean, se });
  }
  const ranked = keep
    .sort((a, b) => b.value - a.value)
    .map(({ action, value, se, quick }) => ({ action, value, se, quick }));
  if (ranked.length > 1) {
    const [a, b] = ranked;
    ranked.uncertain = a.value - b.value < 2 * Math.hypot(a.se, b.se);
    ranked.horizon = mode;
  }
  return ranked;
}

function rolloutSearch(state, side, random, options) {
  return rankActions(state, side, random, options)[0]?.action || null;
}

const scripted = require("./scripted.cjs").makeScripted({ greedy: (...a) => greedy(...a), tryAct: (...a) => tryAct(...a) });

const policies = {
  greedy: (state, side, random) => greedy(state, side, random),
  scripted: (state, side, random) => scripted(state, side, random),
  search: (state, side, random) =>
    state.phase === "activation"
      ? rolloutSearch(state, side, random)
      : greedy(state, side, random),
  // Playouts by the scripted policy (role-card rules) instead of greedy.
  "search-scripted": (state, side, random) =>
    state.phase === "activation"
      ? rolloutSearch(state, side, random, { playoutPolicy: scripted })
      : greedy(state, side, random),
  // Looks one exchange further: its own next activation and the reply.
  "search-long": (state, side, random) =>
    state.phase === "activation"
      ? rolloutSearch(state, side, random, { horizon: "exchange2" })
      : greedy(state, side, random),
  // The search before the diverse shortlist (for comparisons).
  "search-narrow": (state, side, random) =>
    state.phase === "activation"
      ? rolloutSearch(state, side, random, { shortlist: "top" })
      : greedy(state, side, random),
  // The previous search: random dice in the playouts too.
  sampled: (state, side, random) =>
    state.phase === "activation"
      ? rolloutSearch(state, side, random, { dice: "sampled" })
      : greedy(state, side, random),
};

// --- Match runner ---------------------------------------------------------

function playMatch({
  p1 = "avengers",
  p2 = "cabal",
  bots = { p1: "greedy", p2: "greedy" },
  weights = {},
  seed = 1,
  maxSteps = 4000,
  onStep,
} = {}) {
  const random = rng(seed);
  const state = engine.create({ p1, p2 }, 1);
  const stats = { steps: 0, stuck: 0, errors: [] };
  while (state.phase !== "finished" && stats.steps < maxSteps) {
    const side = decider(state);
    if (!side) break;
    const before = onStep && structuredClone(state);
    let done;
    const previous = activeWeights;
    if (weights[side]) useWeights(weights[side]);
    try {
      done = step(state, policies[bots[side]], random, stats);
    } catch (error) {
      stats.errors.push(error.message);
      break;
    } finally {
      useWeights(previous);
    }
    if (!done) break;
    stats.steps++;
    if (onStep) onStep(before, done.side, done.action, state);
  }
  return {
    winner: state.winner || null,
    score: state.score,
    rounds: state.round,
    finished: state.phase === "finished",
    phase: state.phase,
    squads: state.squads,
    ...stats,
    state,
  };
}

module.exports = {
  features,
  featureNames,
  handWeights,
  weightSets: () => weightSets,
  useWeights,
  rng,
  typical,
  dangerTo,
  dazeChance,
  decider,
  evaluate,
  greedy,
  rolloutSearch,
  rankActions,
  actionValue,
  playout,
  playoutState,
  policies,
  scripted,
  playMatch,
  tryAct,
  step,
  fallback,
};
