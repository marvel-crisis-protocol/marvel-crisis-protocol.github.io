// Rough danger of a position: the chance that enemies still to activate this
// round Daze a fighter, on average dice. Used by the evaluation and by the
// movement candidates.
const combat = require("../combat.cjs");

const toolLength = { S: 3.25, M: 5, L: 7.25 };

// Chance that one enemy attack Dazes a fighter, on average dice: attack dice
// succeed on critical, wild or hit (4 of 8 faces), defence dice on critical,
// wild or block (3 of 8). Criticals' extra dice are ignored.
const binomial = (n, p) => {
  const out = [];
  let c = 1;
  for (let k = 0; k <= n; k++) {
    out.push(c * p ** k * (1 - p) ** (n - k));
    c = (c * (n - k)) / (k + 1);
  }
  return out;
};
const dazeCache = new Map();
function dazeChance(attackDice, defenceDice, hp) {
  const key = attackDice + ":" + defenceDice + ":" + hp;
  if (dazeCache.has(key)) return dazeCache.get(key);
  const hits = binomial(attackDice, 0.5);
  const blocks = binomial(defenceDice, 3 / 8);
  let p = 0;
  hits.forEach((ph, h) => blocks.forEach((pb, b) => h - b >= hp && (p += ph * pb)));
  dazeCache.set(key, p);
  return p;
}
const rangeInches = [0, 1, 3, 6, 8, 10];
// Enemies of `side` that can still activate this round, with how far they
// move and what they attack with.
function threatsTo(state, side) {
  return state.fighters
    .filter((e) => e.side !== side && e.x != null && !e.activated && combat.usable(e))
    .map((e) => ({
      id: e.id,
      x: e.x,
      y: e.y,
      radius: e.radius || 0.5,
      move: (toolLength[e.speed] || 5) + 2 * (e.radius || 0.5),
      attacks: (combat.status(e).attacks || []).map((a) => ({
        reach: rangeInches[Number(String(a.range).replace(/\D/g, "")) || 0] ?? 0,
        dice: Number(String(a.strength).replace(/\D/g, "")) || 0,
        type: a.type,
      })),
    }));
}

// Chance that a fighter at (x, y) is Dazed by those enemies: each one that
// reaches it with one Advance and an attack uses its best attack; the chances
// combine as 1 − Π(1 − p). `detail` (an array) receives { id, p } per enemy.
function dangerAt(threats, status, x, y, radius, detail) {
  if (status.hp <= 0) return 0;
  let survive = 1;
  for (const e of threats) {
    const gap = Math.hypot(e.x - x, e.y - y) - e.radius - radius;
    let best = 0;
    let reaches = false;
    for (const a of e.attacks) {
      if (gap > e.move + a.reach) continue;
      reaches = true;
      const defence = status.defenses[a.type] ?? status.defenses.physical ?? 0;
      best = Math.max(best, dazeChance(a.dice, defence, status.hp));
    }
    if (reaches && detail) detail.push({ id: e.id, p: best });
    survive *= 1 - best;
  }
  return 1 - survive;
}

function dangerTo(state, fighter) {
  return dangerAt(
    threatsTo(state, fighter.side),
    combat.status(fighter),
    fighter.x,
    fighter.y,
    fighter.radius || 0.5,
  );
}

module.exports = { dangerTo, dangerAt, threatsTo, dazeChance };
