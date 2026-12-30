// Scripted policy for playouts: plays an activation by simple rules of the
// role cards instead of the one-step greedy evaluation.
//   1. pick up or interact with an objective when it can;
//   2. attack the best target in reach: holders first, then a target the
//      attack can finish, by the expected damage of the attack;
//   3. a fighter whose presence decides a Secure point stays on it;
//   4. otherwise move to the nearest objective it can win (a Secure point it
//      does not win yet, a free Extract token), or towards an enemy holder,
//      avoiding points where enemies that have not activated can Daze it.
// Everything else (choosing who activates, reactions, dice, effects) goes to
// the greedy bot, which is fine there.
const combat = require("../combat.cjs");
const { candidates } = require("./candidates.cjs");
const { dangerTo } = require("./danger.cjs");

const steps = new Set(["advance", "attack", "power", "interact", "tactic", "end", "climb", "granted-move", "bonus-move"]);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const near = (f, o) => dist(f, o) <= (f.radius || 0.5) + (o.radius || 0.5) + 1;
const counts = (state, o) => {
  const c = { p1: 0, p2: 0 };
  for (const f of state.fighters)
    if (f.x != null && !f.grunt && combat.usable(f) && near(f, o)) c[f.side]++;
  return c;
};
const other = (side) => (side === "p1" ? "p2" : "p1");

function makeScripted({ greedy, tryAct }) {
  const fallback = (state, side, random) => greedy(state, side, random, { limit: 16 });

  // Expected damage of an attack (about half of the dice hit, a bit over a
  // third of the defense dice block), doubled against a holder, with a bonus
  // when it can finish the target.
  function attackScore(state, me, a) {
    const target = state.fighters.find((f) => f.id === a.target);
    if (!target) return -1;
    const card = combat.status(me).attacks[a.index];
    const st = combat.status(target);
    const dice = Number(card?.strength) || 0;
    const defense = st.defenses?.[a.damageType] ?? 3;
    const expected = Math.max(0.2, dice * 0.5 - defense * 0.375);
    const holder = state.objectives.some((o) => o.holder === target.id) || state.objectives.some((o) => o.role === "secure" && o.x != null && near(target, o));
    let score = expected * (holder ? 1.8 : 1);
    if (st.hp <= expected + 1) score += 2;
    return score;
  }

  return function scripted(state, side, random) {
    const me = state.phase === "activation" && state.active && state.fighters.find((f) => f.id === state.active);
    if (!me || me.side !== side) return fallback(state, side, random);
    const options = candidates(state, side);
    if (!options.length || options.some((o) => !steps.has(o.type))) return fallback(state, side, random);
    const legal = (a) => tryAct(state, side, a, random);

    // 1. Objectives first.
    for (const a of options.filter((o) => o.type === "interact")) if (legal(a)) return a;

    // 2. The best attack in reach.
    let best = null;
    let bestScore = 0.3;
    for (const a of options.filter((o) => o.type === "attack")) {
      const s = attackScore(state, me, a);
      if (s > bestScore && legal(a)) {
        best = a;
        bestScore = s;
      }
    }
    if (best) return best;

    // 3. Stay where this fighter decides a Secure point.
    const end = options.find((o) => o.type === "end");
    const decides = state.objectives.some((o) => {
      if (o.role !== "secure" || o.x == null || !near(me, o)) return false;
      const c = counts(state, o);
      return c[side] <= c[other(side)] + 1;
    });
    if (decides && end) return end;

    // 4. Move towards something worth winning, out of danger.
    const targets = [];
    for (const o of state.objectives) {
      if (o.x == null) continue;
      if (o.role === "secure") {
        const c = counts(state, o);
        if (c[side] <= c[other(side)]) targets.push(o);
      } else if (!o.holder) targets.push(o);
    }
    for (const f of state.fighters)
      if (f.side !== side && f.x != null && combat.usable(f) && state.objectives.some((o) => o.holder === f.id)) targets.push(f);
    if (!targets.length)
      for (const f of state.fighters) if (f.side !== side && f.x != null && combat.usable(f)) targets.push(f);
    const moves = options.filter((o) => ["advance", "climb", "granted-move", "bonus-move"].includes(o.type));
    let move = null;
    let moveScore = -Infinity;
    for (const a of moves) {
      const next = legal(a);
      if (!next) continue;
      const after = next.fighters.find((f) => f.id === me.id);
      if (!after || after.x == null) continue;
      const d = targets.length ? Math.min(...targets.map((t) => dist(after, t))) : 0;
      const s = -d - 4 * (dangerTo(next, after) || 0);
      if (s > moveScore) {
        move = a;
        moveScore = s;
      }
    }
    if (move) return move;
    return end || fallback(state, side, random);
  };
}

module.exports = { makeScripted };
