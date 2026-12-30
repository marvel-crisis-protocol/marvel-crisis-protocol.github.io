// Concrete candidate actions for a side, built from the engine's own action
// descriptions. Candidates are not guaranteed legal; `legal` checks them by
// applying them to a copy of the state.
const engine = require("../engine.cjs");
const { pool } = require("../catalog.cjs");
const { reachPoints } = require("../reach.cjs");
const geometry = require("../geometry.cjs");
const combat = require("../combat.cjs");
const { threatsTo, dangerAt } = require("./danger.cjs");

const angleTo = (from, to) =>
  Math.round((Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const compass = [0, 45, 90, 135, 180, 225, 270, 315];

function interestPoints(state, side, mover) {
  const enemies = state.fighters.filter(
    (f) => f.side !== side && f.x != null && !f.ko,
  );
  const points = state.objectives
    .filter((o) => o.x != null && (!mover || o.holder !== mover.id))
    .map((o) => ({ x: o.x, y: o.y }));
  points.push(...enemies.map((f) => ({ x: f.x, y: f.y })));
  if (mover && mover.x != null && enemies.length) {
    // A retreat point: straight away from the closest enemy.
    const near = enemies.reduce((a, b) => (dist(a, mover) < dist(b, mover) ? a : b));
    const d = dist(near, mover) || 1;
    points.push({
      x: mover.x + ((mover.x - near.x) / d) * 10,
      y: mover.y + ((mover.y - near.y) / d) * 10,
    });
  }
  return points;
}

const inches = [0, 1, 3, 6, 8, 10];
const speedLength = { S: 3.25, M: 5, L: 7.25 };
const rangesOf = (f) =>
  [
    ...new Set(
      (pool.characters[f.slug]?.attacks || []).map(
        (a) => Number(String(a.range).replace(/\D/g, "")) || 0,
      ),
    ),
  ].filter((r) => r > 0);
// How far an enemy reaches this round: one Advance plus its longest attack.
const threatReach = (e) =>
  (speedLength[e.speed] || 5) + 3 * (e.radius || 0.5) + inches[Math.max(0, ...rangesOf(e))];

// Movement candidates by thresholds that matter: within 1" of an objective,
// within attack range of an enemy (as far from it as possible), outside the
// reach of enemies that still activate, plus the closest point to each point
// of interest. Points are tagged once, then the best point per goal is kept.
// Each returned point lists the goals (`why`) it was kept for.
let legacyMoves = false;
function movePoints(state, side, mover, points, limit = 24) {
  if (legacyMoves || !points?.length || !mover)
    return pickPoints(points, interestPoints(state, side, mover), 8).map((p) => ({
      ...p,
      why: ["closest to a point of interest"],
    }));
  const enemies = state.fighters.filter(
    (f) => f.side !== side && f.x != null && !f.ko && !f.dazed,
  );
  // Enemies that can still act this round, grunts included.
  const dangerous = threatsTo(state, side);
  const moverStatus = combat.status(mover);
  const objectives = state.objectives.filter((o) => o.x != null);
  const ranges = rangesOf(mover);
  const tagged = points.map(([x, y]) => {
    const at = { x, y, radius: mover.radius };
    // Chance of being Dazed here before this fighter acts again.
    const threats = [];
    const danger = dangerAt(dangerous, moverStatus, x, y, mover.radius, threats);
    const near = enemies.length ? Math.min(...enemies.map((e) => Math.hypot(e.x - x, e.y - y))) : 99;
    return {
      x,
      y,
      threat: Math.round(danger * 100) / 100,
      threats,
      near,
      objectives: objectives.filter((o) => geometry.within(at, o, 1)).map((o) => o.id),
      targets: Object.fromEntries(
        ranges.map((r) => [r, enemies.filter((e) => geometry.within(at, e, r)).map((e) => e.id)]),
      ),
    };
  });
  // Lowest chance of being Dazed first; ties go to the larger `far`
  // (default: farthest from the closest enemy).
  const safest = (list, far = (p) => p.near) =>
    list.reduce((a, b) =>
      b.threat < a.threat || (b.threat === a.threat && far(b) > far(a)) ? b : a,
    );
  const chosen = new Map();
  const add = (p, why) => {
    if (!p) return;
    const key = p.x + "," + p.y;
    if (!chosen.has(key))
      chosen.set(key, {
        x: p.x,
        y: p.y,
        why: [],
        ...(p.threats && { objectives: p.objectives, targets: p.targets, threats: p.threats, danger: p.threat }),
      });
    chosen.get(key).why.push(why);
  };
  const name = (id) => state.fighters.find((f) => f.id === id)?.name || id;
  const label = (o) => (o.code ? o.code + " " : "") + o.name;
  for (const o of objectives) {
    const on = tagged.filter((p) => p.objectives.includes(o.id));
    if (!on.length) continue;
    add(safest(on), `on ${label(o)}, safest`);
    const fighting = on.filter((p) => ranges.some((r) => p.targets[r].length));
    if (fighting.length) add(safest(fighting), `on ${label(o)} and in attack range`);
  }
  for (const e of enemies)
    for (const r of ranges) {
      const hit = tagged.filter((p) => p.targets[r].includes(e.id));
      if (hit.length)
        add(
          safest(hit, (p) => Math.hypot(p.x - e.x, p.y - e.y)),
          `Range ${r} on ${name(e.id)}, safest, farthest from it`,
        );
    }
  const safe = tagged.filter((p) => p.threat === 0);
  if (safe.length && objectives.length) {
    const toObjective = (p) => Math.min(...objectives.map((o) => Math.hypot(o.x - p.x, o.y - p.y)));
    add(
      safe.reduce((a, b) => (toObjective(b) < toObjective(a) ? b : a)),
      "no chance of being Dazed by unactivated enemies, closest to an objective",
    );
  }
  add(safest(tagged), "safest overall");
  for (const p of pickPoints(points, interestPoints(state, side, mover), 8))
    add(tagged.find((t) => t.x === p.x && t.y === p.y) || p, "closest to a point of interest");
  return [...chosen.values()].slice(0, limit);
}

// Movement points plus the tags the trainer shows.
function explainMoves(state, side, mover, type = "advance") {
  const points = reachPoints(state, side, type, type === "deploy" ? { fighter: mover.id } : {});
  return {
    reachable: points || [],
    ranges: rangesOf(mover).map((r) => ({ level: r, inches: inches[r] })),
    // Reach from the enemy's centre: its base, one Advance, its longest attack.
    threats: threatsTo(state, side).map((e) => ({
      id: e.id,
      reach: +(e.radius + e.move + Math.max(0, ...e.attacks.map((a) => a.reach))).toFixed(2),
    })),
    candidates: movePoints(state, side, mover, points),
  };
}

// Keep the reachable point closest to each point of interest.
function pickPoints(points, targets, limit = 8) {
  if (!points?.length) return [];
  const chosen = new Map();
  for (const t of targets) {
    let best = null;
    let bestD = Infinity;
    for (const p of points) {
      const d = Math.hypot(p[0] - t.x, p[1] - t.y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (best) chosen.set(best.join(","), best);
    if (chosen.size >= limit) break;
  }
  return [...chosen.values()].map(([x, y]) => ({ x, y }));
}

const badAttackFaces = ["blank", "failure", "block"];
const badDefenseFaces = ["blank", "failure", "hit"];

function diceCandidates(o) {
  const out = o.required ? [] : [{ type: "skip-effect" }];
  if (o.kind === "reduce") {
    out.unshift({ type: "modify-dice", amount: o.max });
    return out;
  }
  if (o.kind === "change") {
    const index = o.eligible.find((i) =>
      ["blank", "failure", "block"].includes(o.dice[i]),
    ) ?? o.eligible[0];
    out.unshift({ type: "modify-dice", indices: [index], face: "critical" });
    return out;
  }
  if (o.kind === "fixed-face") {
    out.unshift({
      type: "modify-dice",
      indices: o.eligible.slice(0, o.max),
    });
    return out;
  }
  if (o.exact) {
    out.push({ type: "modify-dice", indices: o.eligible.slice() });
    return out;
  }
  const bad = o.role === "defense" ? badDefenseFaces : badAttackFaces;
  const indices = o.eligible.filter((i) => bad.includes(o.dice[i])).slice(0, o.max);
  if (indices.length) out.push({ type: "modify-dice", indices });
  return out;
}

function squadCandidates(state, side, threat) {
  const ids = state.rosters[side].characters;
  const collect = (minThreat) => {
    const out = [];
    for (let mask = 1; mask < 1 << ids.length; mask++) {
      const chosen = ids.filter((_, i) => mask & (1 << i));
      if (chosen.length > 7) continue;
      const cards = chosen.map((id) => pool.characters[id]);
      const total = cards.reduce((sum, c) => sum + c.threatLevel, 0);
      if (total > threat || total < minThreat) continue;
      if (cards.filter((c) => c.peerless).length > 1) continue;
      if (new Set(cards.map((c) => c.alterEgo || c.slug)).size !== cards.length)
        continue;
      const affiliation = engine.affiliations(chosen)[0] || "";
      const leader = cards.some((c) =>
        c.leaderships.some((l) => l.affiliation === affiliation),
      );
      const score = total * 2 + (affiliation ? 3 : 0) + (leader ? 3 : 0) + chosen.length * 0.5;
      out.push({ chosen, affiliation, score });
    }
    return out;
  };
  let result = collect(threat - 2);
  if (!result.length) result = collect(1);
  result.sort((a, b) => b.score - a.score);
  return result.slice(0, 4).map(({ chosen, affiliation }) => {
    const names = chosen.flatMap((id) => {
      const c = pool.characters[id];
      return [c.name.split(",")[0], c.alterEgo].filter(Boolean);
    });
    const tactics = state.rosters[side].tactics
      .filter((id) => {
        const t = pool.tactics[id];
        const aff = typeof t.affiliation === "string" ? t.affiliation : t.affiliation?.name;
        return !aff || aff === affiliation;
      })
      .map((id) => {
        const body = String(pool.tactics[id].body || "");
        return [id, names.some((n) => body.includes(n)) ? 1 : 0];
      })
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([id]) => id);
    return { type: "squad", characters: chosen, tactics, affiliation };
  });
}

function candidates(state, side) {
  const options = engine.view(state, side).actions[side] || [];
  const actor = state.fighters.find((f) => f.id === state.active);
  const out = [];
  for (const o of options) {
    const t = o.type;
    if (t === "undo") continue;
    if ((t === "activate" || t === "pass") && state.active) continue;
    if (t === "squad") {
      out.push(...squadCandidates(state, side, o.threat));
      continue;
    }
    if (t === "deploy") {
      const fighter = state.fighters.find((f) => f.id === o.fighters[0]);
      const points = reachPoints(state, side, "deploy", { fighter: fighter.id });
      for (const { x, y } of movePoints(state, side, fighter, points, 8))
        out.push({ type: t, fighter: fighter.id, x, y });
      continue;
    }
    if (["advance", "climb", "granted-move", "bonus-move"].includes(t)) {
      if (t === "climb") continue;
      const mover = state.fighters.find((f) => f.id === (o.mover || state.active));
      const points = reachPoints(state, side, t);
      for (const { x, y } of movePoints(state, side, mover, points))
        out.push({ type: t, x, y });
      continue;
    }
    if (t === "attack") {
      for (const a of o.attacks)
        for (const target of a.targets || [])
          for (const damageType of a.types) {
            const defender = state.fighters.find((f) => f.id === target.value);
            const origin = actor || defender;
            out.push({
              type: t,
              index: a.index,
              target: target.value,
              damageType,
              ...(a.shape === "beam" && { angle: angleTo(origin, defender) }),
              ...(a.payers?.length &&
                a.cost > (actor?.power || 0) && { payer: a.payers[0].value }),
            });
          }
      continue;
    }
    if (t === "power") {
      for (const p of o.powers) {
        if (["place", "advance"].includes(p.mode)) {
          const points = reachPoints(state, side, "power", { value: p.value });
          for (const q of pickPoints(points, interestPoints(state, side, actor), 4))
            out.push({ type: t, value: p.value, ...q });
        } else if (p.targets?.length)
          for (const target of p.targets)
            out.push({ type: t, value: p.value, target: target.value });
        else out.push({ type: t, value: p.value });
      }
      continue;
    }
    if (t === "interact") {
      for (const i of o.interacts)
        if (i.targets?.length)
          for (const target of i.targets)
            out.push({ type: t, value: i.value, target: target.value });
        else out.push({ type: t, value: i.value });
      continue;
    }
    if (t === "tactic") {
      for (const card of o.cards) {
        if (card.targets)
          for (const target of card.targets)
            out.push({ type: t, value: card.value, targets: [target.value] });
        else if (card.choices)
          for (const choice of card.choices) {
            if (card.amount)
              out.push({ type: t, value: card.value, choice: choice.value, amount: 2 });
            else if (card.payments) continue;
            else out.push({ type: t, value: card.value, choice: choice.value });
          }
        else if (card.payments)
          out.push({
            type: t,
            value: card.value,
            payments: Object.fromEntries(card.payments.map((p) => [p.id, 1])),
          });
        else out.push({ type: t, value: card.value });
      }
      continue;
    }
    if (t === "modify-dice") {
      out.push(...diceCandidates(o));
      continue;
    }
    if (
      ["displace", "transform", "spawn-drones", "place-construct", "drop-objective"].includes(t)
    ) {
      if (["place", "advance"].includes(o.mode) || t === "drop-objective") {
        const mover = state.fighters.find((f) => f.id === o.mover);
        const points = reachPoints(state, side, t);
        for (const p of pickPoints(points, interestPoints(state, side, mover), 6))
          out.push({ type: t, ...p });
      } else {
        const mover = state.fighters.find((f) => f.id === o.mover) || actor;
        const angles = new Set(compass);
        for (const f of state.fighters.filter((f) => f.x != null && mover && f.id !== mover.id).slice(0, 4))
          angles.add(angleTo(mover, f));
        for (const angle of angles) out.push({ type: t, angle });
      }
      if (!o.required) out.push({ type: "skip-effect" });
      continue;
    }
    if (t === "throw-terrain") {
      for (const angle of compass) out.push({ type: t, angle });
      continue;
    }
    if (o.options) {
      for (const opt of o.options)
        out.push({
          type: t,
          value: opt.value,
          ...(opt.key && { key: opt.key }),
        });
      continue;
    }
    if (o.value !== undefined) {
      out.push({ type: t, value: o.value, ...(o.key && { key: o.key }) });
      continue;
    }
    out.push({ type: t });
  }
  return out;
}

module.exports = {
  setLegacyMoves: (on) => (legacyMoves = on),
  explainMoves,
  candidates, pickPoints, angleTo };
