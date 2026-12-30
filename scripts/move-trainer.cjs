// Movement trainer: samples random positions from bot matches where a fighter
// is about to Advance, and writes an HTML page that shows the board, every
// reachable point, the movement candidates the bot considers (with the reason
// each was kept), the old candidates, threat and range rings, and the value
// the search gives each candidate.
//   node scripts/move-trainer.cjs --count 20 --out .runtime/move-trainer.html
const fs = require("node:fs");
const path = require("node:path");
const bot = require("../game/ai/bot.cjs");
const { explainMoves, setLegacyMoves } = require("../game/ai/candidates.cjs");
const combat = require("../game/combat.cjs");
const { pool } = require("../game/catalog.cjs");
const engine = require("../game/engine.cjs");

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, value, i, all) => {
    if (value.startsWith("--")) pairs.push([value.slice(2), all[i + 1]]);
    return pairs;
  }, []),
);
const count = Number(args.count || 20);
const out = path.resolve(args.out || ".runtime/move-trainer.html");
const seed0 = Number(args.seed || 101);
const ids = pool.presets.map((p) => p.id);
const random = bot.rng(seed0);

const scenarios = [];
// Tabs: any Advance, and an Advance that is the fighter's last action (the
// value then depends on the position alone, not on a second action).
const groups = [
  { id: "any", name: "Any move", test: () => true },
  { id: "last", name: "Last action", test: (state) => state.actionsLeft === 1 },
];
for (const group of groups) {
const before = scenarios.length;
const done = () => scenarios.length - before >= count;
for (let g = 0; !done() && g < count * 6; g++) {
  const p1 = ids[random(ids.length)];
  let p2 = ids[random(ids.length)];
  if (p2 === p1) p2 = ids[(ids.indexOf(p1) + 1) % ids.length];
  const states = [];
  bot.playMatch({
    p1,
    p2,
    seed: seed0 + g * 7919 + (group.id === "last" ? 500009 : 0),
    onStep: (state, side) => {
      if (state.phase !== "activation" || !state.active || !group.test(state)) return;
      const options = engine.view(state, side).actions[side] || [];
      if (options.some((o) => o.type === "advance")) states.push([structuredClone(state), side]);
    },
  });
  if (!states.length) continue;
  // One or two positions per match, from different rounds.
  for (const pick of [random(states.length), random(states.length)]) {
    if (done()) break;
    const [state, side] = states[pick];
    const mover = state.fighters.find((f) => f.id === state.active);
    setLegacyMoves(true);
    const legacy = explainMoves(state, side, mover).candidates;
    setLegacyMoves(false);
    const moves = explainMoves(state, side, mover);
    const seed = 17 + scenarios.length;
    for (const c of moves.candidates) {
      const action = { type: "advance", x: c.x, y: c.y };
      const v = bot.actionValue(state, side, action, seed, { samples: 8, horizon: "exchange" });
      c.value = +(v.mean / 12).toFixed(2);
      // One playout (the first sample) as text: what the bot expects to follow.
      const next = bot.tryAct(state, side, action, bot.rng(seed));
      if (next) {
        const sim = bot.playoutState(next, side, bot.typical(seed), "exchange");
        c.trace = sim.log.slice(state.log.length).map((e) => e.text).slice(0, 60);
        const end = sim.fighters.find((f) => f.id === mover.id);
        c.end = end?.x != null ? { x: end.x, y: end.y } : null;
      }
    }
    const ranked = bot.rankActions(state, side, bot.rng(seed));
    const describe = (a) =>
      [a.type, a.value, a.target && "→ " + a.target, a.x != null && `@${a.x},${a.y}`, a.damageType]
        .filter(Boolean)
        .join(" ");
    scenarios.push({
      group: group.id,
      title: `${p1} vs ${p2} · round ${state.round} · ${side} ${mover.name}`,
      side,
      mover: mover.id,
      score: state.score,
      terrain: state.terrain.map(({ name, x, y, w, h }) => ({ name, x, y, w, h })),
      objectives: state.objectives
        .filter((o) => o.x != null)
        .map((o) => ({ id: o.id, label: (o.code || "") + " " + o.name, x: o.x, y: o.y, r: o.radius || 0.5, holder: o.holder, color: o.color })),
      fighters: state.fighters
        .filter((f) => f.x != null)
        .map((f) => {
          const st = combat.status(f);
          return {
            id: f.id,
            name: f.name,
            side: f.side,
            x: f.x,
            y: f.y,
            r: f.radius,
            hp: st.hp,
            maxHp: st.maxHp,
            activated: !!f.activated,
            dazed: !!f.dazed,
            grunt: !!f.grunt,
            speed: f.speed,
            threat: pool.characters[f.slug]?.threatLevel,
          };
        }),
      reachable: moves.reachable.filter(([x, y]) => x % 0.5 === 0 && y % 0.5 === 0),
      ranges: moves.ranges,
      threats: moves.threats,
      candidates: moves.candidates,
      legacy: legacy.map(({ x, y }) => ({ x, y })),
      search: ranked.slice(0, 5).map((r) => ({ action: describe(r.action), value: +(r.value / 12).toFixed(2) })),
    });
    process.stderr.write(`${group.id} ${scenarios.length - before}/${count} ${scenarios.at(-1).title}\n`);
  }
}
}

const html = fs
  .readFileSync(path.join(__dirname, "move-trainer.template.html"), "utf8")
  .replace("/*SCENARIOS*/[]", JSON.stringify(scenarios))
  .replace("/*GROUPS*/[]", JSON.stringify(groups.map(({ id, name }) => ({ id, name }))));
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log("wrote " + path.relative(process.cwd(), out));
