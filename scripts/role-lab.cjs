// Role lab: measures a character in the engine itself, with every special
// rule of its card, instead of reading one stat.
//   offense  — damage it deals in one activation to a real enemy next to it
//              (another enemy stands 2" behind, for bounces and extra attacks);
//   defense  — damage it takes from one activation of a real enemy next to it;
// both averaged over enemies from the other presets and over real dice.
// The active side picks every step by a two-step damage lookahead on typical
// dice; the other side answers with the greedy bot (reactions, dice).
//   node scripts/role-lab.cjs --roster x-men-tournament --samples 16
const engine = require("../game/engine.cjs");
const bot = require("../game/ai/bot.cjs");
const { candidates } = require("../game/ai/candidates.cjs");
const { pool, details } = require("../game/catalog.cjs");
const combat = require("../game/combat.cjs");
const { trial } = require("../tests/helpers/game.cjs");

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, value, i, all) => {
    if (value.startsWith("--")) pairs.push([value.slice(2), all[i + 1]]);
    return pairs;
  }, []),
);

// Damage the side `side` has dealt so far, Dazed and KO counted extra.
const harm = (state, side, focus) =>
  state.fighters
    .filter((f) => f.side !== side && (!focus || f.id === focus))
    .reduce((sum, f) => sum + (f.damage || 0) + (f.dazed ? 2 : 0) + (f.ko ? 3 : 0), 0);

// Choices that start a new step of the activation; anything else (dice
// modifiers, pushes, extra attacks, reactions) belongs to the current one.
const steps = new Set(["advance", "attack", "power", "interact", "tactic", "end", "climb", "granted-move", "bonus-move", "activate"]);
const midStep = (state, side) =>
  !(engine.view(state, side).actions[side] || []).some((o) => steps.has(o.type));

// Plays `action` and the rest of its step: the other side answers (reactions,
// defense dice) and this side's own follow-up choices go to the greedy bot.
function settle(state, side, action, dice) {
  const next = bot.tryAct(state, side, action, dice);
  if (!next) return null;
  for (let i = 0; i < 20; i++) {
    const d = bot.decider(next);
    if (!d || next.active !== state.active) break;
    if (d === side && !midStep(next, side)) break;
    const reply = bot.greedy(next, d, dice) || bot.fallback(next, d, dice);
    try {
      engine.act(next, d, reply, dice);
    } catch {
      break;
    }
  }
  return next;
}

// The active side's choice: the action with the most expected damage. Dice
// actions are averaged over `samples` rolls; an action without dice (a move,
// a power that sets up the next attack) is scored by the best follow-up.
function damagePolicy(state, side, depth = 2, focus, samples = 6) {
  let best = null;
  let bestValue = -Infinity;
  const seed = state.revision || 1;
  const me = (st) => st.fighters.find((f) => f.id === state.active);
  for (const action of candidates(state, side).slice(0, 30)) {
    let total = 0;
    let rolled = false;
    let first = null;
    for (let j = 0; j < samples; j++) {
      const dice = bot.rng(seed * 97 + j);
      let count = 0;
      const counting = (n) => {
        count++;
        return dice(n);
      };
      counting.next = dice.next;
      const next = settle(state, side, action, counting);
      if (!next) break;
      first ||= next;
      total += harm(next, side, focus) + (me(next)?.power || 0) * 0.05;
      if (!count) break; // no dice: one sample is enough
      rolled = true;
    }
    if (!first) continue;
    let value = rolled ? total / samples : total;
    // What the rest of the activation can add after this action (seen from
    // the first sample's state).
    if (depth > 1 && bot.decider(first) === side && first.active === state.active) {
      const follow = damagePolicy(first, side, depth - 1, focus, samples);
      const here = harm(first, side, focus) + (me(first)?.power || 0) * 0.05;
      if (follow) value += Math.max(0, follow.value - here);
    }
    if (action.type === "end") value -= 0.01;
    if (value > bestValue) {
      bestValue = value;
      best = action;
    }
  }
  return best && { action: best, value: bestValue };
}

// A plain target: defense 4 of every type, endless stamina, no powers.
function addDummy() {
  if (details.dummy) return;
  const base = details.toad.statCard;
  const side = {
    ...structuredClone(base.frontSide),
    type: "healthy",
    nameOverride: null,
    physicalDefense: "4",
    energyDefense: "4",
    mysticDefense: "4",
    stamina: "99",
    attacks: [],
    superPowers: [],
  };
  details.dummy = { statCard: { ...structuredClone(base), slug: "dummy", name: "Dummy", frontSide: side, backSide: side }, secondStatCard: null };
  pool.characters.dummy = {
    ...pool.characters.toad,
    slug: "dummy",
    name: "Dummy",
    stamina: 99,
    physicalDefense: 4,
    energyDefense: 4,
    mysticDefense: 4,
    attacks: [],
    leaderships: [],
  };
}

// A series of activations of the p1 `attackers` (in turn) against `target`
// (p2) standing `gap` inches away; power starts at `power` and then comes only
// from the game itself (damage dealt and suffered), so each side buys its
// attacks and reactions with what it earned. `allies`: extra p1 fighters that
// stand by (leaders); `leader`: "slug:Leadership" for p1.
// Returns the damage to the target in each activation and when it went down.
function series(attackers, target, seed, opts = {}) {
  const { activations = 4, gap = 1, bystander = false, focus = true, power = 0, leaders = {}, allies = [], stopWhenDown = false } = opts;
  addDummy();
  const s = trial([
    ...attackers.map((a) => ["p1", a, 4]),
    ["p2", target, 0],
    ...(bystander ? [["p2", "dummy", 0]] : []),
    ...allies.map(([side, a]) => [side, a, 0]),
  ]);
  const team = s.fighters.slice(0, attackers.length);
  const tg = s.fighters[attackers.length];
  const by = bystander ? s.fighters[attackers.length + 1] : null;
  team.forEach((f, i) => {
    f.id = "p1:a" + i;
    f.power = power;
    f.y = 8 + i * 2.5;
  });
  tg.x = team[0].x + team[0].radius + tg.radius + gap;
  tg.power = power;
  if (by) {
    by.id = "p2:bystander";
    by.x = tg.x + tg.radius + by.radius + 2;
    by.power = 0;
  }
  // Allies stand by: p1 ones 3" behind the attacker, p2 ones 3" behind the
  // target (out of the way, close enough for leadership ranges).
  s.fighters.slice(attackers.length + (bystander ? 2 : 1)).forEach((f, i) => {
    f.id = f.side + ":ally" + i;
    f.x = f.side === "p1" ? team[0].x - 3 : tg.x + tg.radius + f.radius + 3;
    f.y = 8 + (i + 1) * 3;
    f.power = power;
  });
  s.leaders = { ...(s.leaders || {}), ...leaders };
  const random = bot.rng(seed);
  const snap = (f) => ({ damage: f.damage || 0, injured: !!f.injured, ko: !!f.ko, dazed: !!f.dazed, max: combat.status(f).maxHp });
  const seen = new Map(s.fighters.map((f) => [f.id, snap(f)]));
  const dealt = new Map();
  let downAt = null;
  const track = (k) => {
    for (const f of s.fighters) {
      const was = seen.get(f.id);
      const now = snap(f);
      const flipped = (now.injured && !was.injured) || (now.ko && !was.ko);
      const add = flipped ? was.max - was.damage + (now.ko ? 0 : now.damage) : Math.max(0, now.damage - was.damage);
      if (f === tg && downAt == null && (flipped || now.dazed)) downAt = k;
      dealt.set(f.id, (dealt.get(f.id) || 0) + add);
      seen.set(f.id, now);
    }
  };
  const perActivation = [];
  const powerTrace = [];
  for (let k = 0; k < activations; k++) {
    if (stopWhenDown && downAt != null) break;
    if (!usable(tg)) break;
    const me = team[k % team.length];
    // Next activation: the attacker is fresh again and it is p1's turn.
    for (const f of team) f.activated = false;
    s.active = null;
    s.decisionSide = "p1";
    const before = dealt.get(tg.id) || 0;
    const beforeBy = by ? dealt.get(by.id) || 0 : 0;
    try {
      engine.act(s, "p1", { type: "activate", value: me.id }, random);
    } catch {
      break;
    }
    powerTrace.push(me.power);
    const start = s.log.length;
    const over = () => s.log.slice(start).some((e) => e.text === me.name + " ends activation");
    for (let i = 0; i < 60; i++) {
      const side = bot.decider(s);
      if (!side || over() || s.active !== me.id) break;
      const policy = side === "p1" ? (st, sd) => damagePolicy(st, sd, 2, focus ? tg.id : null)?.action : bot.policies.greedy;
      let action = policy(s, side, random);
      try {
        if (!action) throw Error();
        engine.act(s, side, action, random);
      } catch {
        action = bot.fallback(s, side, random);
        if (!action) break;
        try {
          engine.act(s, side, action, random);
        } catch {
          break;
        }
      }
      track(k);
    }
    track(k);
    perActivation.push((dealt.get(tg.id) || 0) - before + (by ? (dealt.get(by.id) || 0) - beforeBy : 0));
  }
  return { perActivation, downAt, powerTrace, log: s.log.map((e) => e.text) };
}

const usable = (f) => f.x != null && !f.ko;
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);

// Offense: 4 activations from 0 power against the defense-4 dummy (a second
// dummy 2" behind), from 1" and from 6". Defense: each real enemy attacks this
// character, both starting at 0 power, until it is Dazed (up to 6 enemy
// activations); damage per enemy activation over the first three.
function measure(slug, enemies, samples, extra = {}) {
  const offense = {};
  for (const [name, gap] of [["near", 1], ["far", 6]]) {
    const runs = Array.from({ length: samples * 4 }, (_, k) =>
      series([slug, ...(extra.partners || [])], "dummy", 1000 + k * 31 + gap, { gap, bystander: true, focus: false, leaders: extra.leaders || {}, allies: extra.allies || [], activations: 4 * (1 + (extra.partners || []).length) }),
    );
    const own = runs.map((r) => r.perActivation.filter((_, i) => i % (1 + (extra.partners || []).length) === 0));
    const team = runs.map((r) => r.perActivation);
    offense[name] = {
      byActivation: [0, 1, 2, 3].map((i) => +mean(own.map((r) => r[i] || 0)).toFixed(2)),
      perActivation: +mean(own.flat()).toFixed(2),
      team: +mean(team.map((r) => r.reduce((a, b) => a + b, 0))).toFixed(2),
      power: [0, 1, 2, 3].map((i) => +mean(runs.map((r) => r.powerTrace[i * (1 + (extra.partners || []).length)] || 0)).toFixed(1)),
    };
  }
  const defense = {};
  for (const [name, gap] of [["near", 1], ["far", 6]]) {
    const runs = [];
    for (const e of enemies)
      for (let k = 0; k < samples; k++)
        runs.push(series([e], slug, 5000 + k * 31 + enemies.indexOf(e) * 7 + gap, { gap, activations: 6, stopWhenDown: true, leaders: extra.defLeaders || {}, allies: extra.defAllies || [] }));
    defense[name] = {
      perActivation: +mean(runs.map((r) => mean(r.perActivation.slice(0, 3)))).toFixed(2),
      activationsToDaze: +mean(runs.map((r) => (r.downAt == null ? 7 : r.downAt + 1))).toFixed(2),
      survives6: +mean(runs.map((r) => (r.downAt == null ? 1 : 0))).toFixed(2),
    };
  }
  return { offense, defense, stamina: pool.characters[slug].stamina };
}

if (require.main === module) {
  const roster = pool.presets.find((p) => p.id === (args.roster || "x-men-tournament"));
  const enemies = pool.presets
    .filter((p) => p.id !== roster.id)
    .flatMap((p) => p.characters)
    .filter((slug, i, all) => all.indexOf(slug) === i && !roster.characters.includes(slug))
    .slice(0, Number(args.enemies || 99));
  const samples = Number(args.samples || 16);
  const only = args.only ? args.only.split(",") : roster.characters;
  if (args.leadership) {
    // Leadership effect: X-Men Blue on the damage of a pair (this character
    // and Cyclops, who leads), X-Men Gold on the damage this character takes
    // (Storm, who leads, stands by).
    for (const slug of only) {
      const partner = slug === "cyclops" ? "gambit" : "cyclops";
      const blue = (on) =>
        measure(slug, [], samples, { partners: [partner], leaders: on ? { p1: "cyclops:X-Men Blue" } : {}, allies: slug === "cyclops" ? [] : [] }).offense;
      const gold = (on) =>
        measure(slug, enemies, samples, { defLeaders: on ? { p2: "storm:X-Men Gold" } : {}, defAllies: slug === "storm" ? [] : [["p2", "storm"]] }).defense;
      console.log(JSON.stringify({ slug, partner, blueOff: blue(false), blueOn: blue(true), goldOff: gold(false), goldOn: gold(true) }));
    }
    return;
  }
  console.error(`enemies ${enemies.length}: ${enemies.join(", ")}`);
  for (const slug of only) {
    const t = Date.now();
    const r = measure(slug, enemies, samples);
    console.log(JSON.stringify({ slug, ...r, ms: Date.now() - t }));
  }
}

module.exports = { series, measure, damagePolicy, addDummy };
