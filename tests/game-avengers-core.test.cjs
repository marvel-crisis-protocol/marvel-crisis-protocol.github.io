const test = require("node:test");
const assert = require("node:assert/strict");
const { act, view, create } = require("../game/engine.cjs");
const combat = require("../game/combat.cjs");
const { pool } = require("../game/catalog.cjs");
const { trial } = require("./helpers/game.cjs");

// Die face indices: 0=critical, 1=wild, 2=hit, 4=block, 5=failure, 7=blank
const dice =
  (...rolls) =>
  () =>
    rolls.shift() ?? 7;
const actions = (s, side = "p1") => view(s, side).actions[side];
const activate = (s, fighter = s.fighters[0]) =>
  act(s, fighter.side, { type: "activate", value: fighter.id });
const skipDice = (s, random) => {
  for (const side of ["p1", "p2"])
    while (actions(s, side)?.[0]?.type === "modify-dice")
      act(s, side, { type: "skip-effect" }, random);
};
const attack = (s, target, index, damageType, random = dice(), extra = {}) => {
  act(
    s,
    s.fighters.find((f) => f.id === s.active).side,
    { type: "attack", target: target.id, index, damageType, ...extra },
    random,
  );
  while (s.pendingAttack)
    act(
      s,
      s.fighters.find((f) => f.id === s.pendingAttack.target).side,
      { type: "reaction", value: "skip" },
      random,
    );
  skipDice(s, random);
};
const lastAttack = (s, name) => s.log.findLast((e) => e.attack === name);

// --- Ant-Man -----------------------------------------------------------------

test("Ant-Man Change Size transforms Normal <-> Tiny, drops Senator tokens, and is once per Turn", () => {
  const s = trial([
    ["p1", "ant-man", 10],
    ["p2", "hawkeye", 20],
  ]);
  const [antMan] = s.fighters;
  s.objectives = [
    {
      id: "senator-1",
      name: "Senator",
      role: "extract",
      radius: 0.5,
      holder: antMan.id,
      x: antMan.x,
      y: antMan.y,
    },
  ];
  activate(s, antMan);
  act(s, "p1", { type: "power", value: "Change Size" });
  assert.equal(s.objectives[0].holder, undefined);
  assert.equal(actions(s, "p1")[0].type, "transform");
  assert.equal(actions(s, "p1")[0].required, true);
  act(s, "p1", { type: "transform", x: 10.5, y: 8 });

  assert.equal(antMan.form, 1);
  assert.equal(antMan.size, 1);
  assert.equal(antMan.speed, "S");
  assert.equal(antMan.power, 2);
  // Once per Turn: Change Size cannot be used again in the same activation
  const powersAfter =
    actions(s, "p1").find((a) => a.type === "power")?.powers || [];
  assert.ok(!powersAfter.some((p) => p.value === "Change Size"));

  // On next round/activation, Change Size transforms Tiny -> Normal
  act(s, "p1", { type: "end" });
  antMan.activated = false;
  s.decisionSide = "p1";
  activate(s, antMan);
  act(s, "p1", { type: "power", value: "Change Size" });
  act(s, "p1", { type: "transform", x: 11, y: 8 });
  assert.equal(antMan.form, 0);
  assert.equal(antMan.size, 2);
  assert.equal(antMan.speed, "M");
});

test("Pym Particle Punch gains Power equal to damage and only drops Senator if Ant-Man chooses to transform", () => {
  const s = trial([
    ["p1", "ant-man", 10],
    ["p2", "hawkeye", 12],
  ]);
  const [antMan, hawkeye] = s.fighters;
  antMan.power = 0;
  s.objectives = [
    {
      id: "senator-1",
      name: "Senator",
      role: "extract",
      radius: 0.5,
      holder: antMan.id,
      x: antMan.x,
      y: antMan.y,
    },
  ];
  activate(s, antMan);
  // 2 hits on attack, all blanks on defense -> 2 damage, +2 Power
  attack(s, hawkeye, 0, "physical", dice(2, 2, 7, 7, 7, 7, 7));
  assert.equal(hawkeye.damage, 2);
  assert.equal(antMan.power, 2);
  assert.equal(actions(s, "p1")[0].type, "transform");
  assert.equal(actions(s, "p1")[0].required, false);
  // Skipping transform keeps Ant-Man Normal and keeps the Senator token!
  act(s, "p1", { type: "skip-effect" });
  assert.equal(antMan.form || 0, 0);
  assert.equal(s.objectives[0].holder, antMan.id);

  // Second attack: choosing to transform drops the Senator token
  attack(s, hawkeye, 0, "physical", dice(2, 7, 7, 7, 7, 7, 7));
  assert.equal(actions(s, "p1")[0].type, "transform");
  act(s, "p1", { type: "transform", x: 10.5, y: 8 });
  assert.equal(antMan.form, 1);
  assert.equal(s.objectives[0].holder, undefined);
});

test("Ant-Sized Uppercut gains Power for damage and forces a mandatory transform back to Normal", () => {
  const s = trial([
    ["p1", "ant-man", 10],
    ["p2", "hulk", 11.5],
  ]);
  const [antMan, hulk] = s.fighters;
  antMan.form = 1;
  antMan.size = 1;
  antMan.speed = "S";
  antMan.power = 0;
  activate(s, antMan);
  attack(s, hulk, 0, "physical", dice(2, 2, 2, 7, 7, 7, 7, 7, 7, 7));
  assert.equal(hulk.damage, 3);
  assert.equal(antMan.power, 3);
  const opt = actions(s, "p1")[0];
  assert.equal(opt.type, "transform");
  assert.equal(opt.required, true);
  assert.throws(() => act(s, "p1", { type: "skip-effect" }));
  act(s, "p1", { type: "transform", x: 9.25, y: 8 });
  assert.equal(antMan.form, 0);
  assert.equal(antMan.size, 2);
});

test("Bullet Ant Barrage inflicts Poison and Stun on targets that take damage", () => {
  const s = trial([
    ["p1", "ant-man", 10, 18],
    ["p2", "hawkeye", 14, 18],
  ]);
  const [antMan, hawkeye] = s.fighters;
  antMan.power = 5;
  activate(s, antMan);
  act(
    s,
    "p1",
    { type: "attack", index: 1, angle: 0, damageType: "physical" },
    dice(2, 2, 7, 7, 7, 7, 7, 7, 7, 7),
  );
  while (s.pendingAttack)
    act(s, "p2", { type: "reaction", value: "skip" }, dice());
  skipDice(s, dice());
  assert.equal(antMan.power, 1);
  assert.ok(hawkeye.damage >= 2);
  assert.ok(hawkeye.conditions.includes("poison"));
  assert.ok(hawkeye.conditions.includes("stun"));
});

test("Hitch a Ride drops held objectives, Places Tiny Ant-Man within Range 3, and is once per Turn", () => {
  const s = trial([
    ["p1", "ant-man", 10, 18],
    ["p2", "hawkeye", 24, 18],
  ]);
  const [antMan] = s.fighters;
  antMan.form = 1;
  antMan.size = 1;
  antMan.speed = "S";
  antMan.power = 0;
  s.objectives = [
    {
      id: "cube-1",
      name: "Cosmic Cube",
      role: "extract",
      radius: 0.5,
      holder: antMan.id,
      x: antMan.x,
      y: antMan.y,
    },
  ];
  activate(s, antMan);
  act(s, "p1", { type: "power", value: "Hitch a Ride", x: 15, y: 8 });
  assert.equal(antMan.x, 15);
  assert.equal(antMan.y, 8);
  assert.equal(s.objectives[0].holder, null);
  assert.equal(s.drops.length, 1);
  // Drop is placed relative to Ant-Man's origin (10, 8), not destination (15, 8)
  assert.equal(s.drops[0].origin.x, 10);
  act(s, "p2", { type: "drop-objective", x: 11, y: 8 });
  const powersAfter =
    actions(s, "p1").find((a) => a.type === "power")?.powers || [];
  assert.ok(!powersAfter.some((p) => p.value === "Hitch a Ride"));
});

test("Tiny Superhero blocks Senator pickup, enforces Stealth, and rerolls any defense or dodge dice", () => {
  const s = trial([
    ["p1", "ant-man", 10],
    ["p2", "hawkeye", 19],
  ]);
  const [antMan, hawkeye] = s.fighters;
  antMan.form = 1;
  antMan.size = 1;
  antMan.speed = "S";
  antMan.power = 3;
  s.objectives = [
    {
      id: "senator-1",
      name: "Senator",
      role: "extract",
      radius: 0.5,
      x: 10.5,
      y: 8,
    },
  ];
  activate(s, antMan);
  // Cannot pick up Senator while Tiny
  assert.ok(!actions(s, "p1").some((a) => a.type === "interact"));
  act(s, "p1", { type: "end" });

  // Hawkeye is > Range 3 away (distance 9" > 6" + radii): cannot target Tiny Ant-Man due to Stealth
  activate(s, hawkeye);
  assert.ok(!actions(s, "p2").some((a) => a.type === "attack"));

  // Move Hawkeye within Range 3 and attack -> Tiny Superhero rerolls defense dice (non-failures)
  hawkeye.x = 14;
  const defRandom = dice(2, 2, 7, 7, 7, 7, 5, 7); // 2 hits; defense: blank, failure, blank
  act(
    s,
    "p2",
    { type: "attack", target: antMan.id, index: 0, damageType: "physical" },
    defRandom,
  );
  const mod = actions(s, "p1")[0];
  assert.equal(mod.type, "modify-dice");
  assert.equal(mod.label, "Tiny Superhero");
  // Eligible excludes the failure die (index 1) and allows rerolling both blanks (indices 0 and 2)
  assert.deepEqual(mod.eligible, [0, 2]);
  act(s, "p1", { type: "modify-dice", indices: [0, 2] }, dice(4, 4));
  assert.equal(antMan.damage || 0, 0);

  // Dodge reroll on collision
  const dodgeState = trial([
    ["p1", "ant-man", 10],
    ["p2", "hawkeye", 14],
  ]);
  const [tinyAnt, shooter] = dodgeState.fighters;
  tinyAnt.form = 1;
  tinyAnt.size = 1;
  tinyAnt.speed = "S";
  combat.collide(dodgeState, tinyAnt, shooter, dice(7, 7, 7));
  const dodgeMod = actions(dodgeState, "p1")[0];
  assert.equal(dodgeMod.type, "modify-dice");
  assert.match(dodgeMod.label, /Tiny Superhero/);
  assert.equal(dodgeMod.eligible.length, 3);
  act(dodgeState, "p1", { type: "modify-dice", indices: [0, 1, 2] }, dice(4, 4, 4));
  assert.equal(tinyAnt.damage || 0, 0);
});

test("Pym Particle Control works at 1 Power, drops Senator, transforms Ant-Man to Tiny, and grants Tiny Superhero rerolls", () => {
  const s = trial([
    ["p1", "hawkeye", 10],
    ["p2", "ant-man", 14],
  ]);
  const [hawkeye, antMan] = s.fighters;
  antMan.power = 1; // Exact cost (1 Power)
  s.objectives = [
    {
      id: "senator-1",
      name: "Senator",
      role: "extract",
      radius: 0.5,
      holder: antMan.id,
      x: antMan.x,
      y: antMan.y,
    },
  ];
  activate(s, hawkeye);
  act(s, "p1", {
    type: "attack",
    target: antMan.id,
    index: 0,
    damageType: "physical",
  });
  const pym = actions(s, "p2").find((a) => a.value === "pym:" + antMan.id);
  assert.ok(pym, "Pym Particle Control should be offered at 1 Power");
  act(s, "p2", { type: "reaction", value: pym.value });
  assert.equal(antMan.power, 0);
  assert.equal(s.objectives[0].holder, undefined);
  assert.equal(actions(s, "p2")[0].type, "transform");
  // Transforming resumes the attack; Tiny Superhero reroll is then offered on defense
  act(
    s,
    "p2",
    { type: "transform", x: 14.5, y: 8 },
    dice(2, 2, 7, 7, 7, 7, 7, 7),
  );
  assert.equal(antMan.form, 1);
  const mod = actions(s, "p2")[0];
  assert.equal(mod.type, "modify-dice");
  assert.equal(mod.label, "Tiny Superhero");
  act(s, "p2", { type: "modify-dice", indices: [0, 1] }, dice(4, 4));
  assert.equal(antMan.damage || 0, 0);
});

// --- Iron Man ----------------------------------------------------------------

test("Iron Man Repulsor Blast Pushes Away Short before damage on Wild and builds Power", () => {
  const s = trial([
    ["p1", "iron-man", 10],
    ["p2", "hulk", 14],
  ]);
  const [ironMan, hulk] = s.fighters;
  ironMan.power = 0;
  activate(s, ironMan);
  // Wild + Hit on Repulsor Blast (4 dice), all blanks on Hulk's defense
  act(
    s,
    "p1",
    { type: "attack", target: hulk.id, index: 0, damageType: "energy" },
    dice(1, 2, 7, 7, 7, 7, 7, 7),
  );
  // Push happens BEFORE damage
  const push = actions(s, "p1")[0];
  assert.equal(push.type, "displace");
  assert.equal(push.mode, "push");
  assert.equal(push.required, true);
  assert.equal(hulk.damage || 0, 0);
  const startX = hulk.x;
  act(s, "p1", { type: "displace", angle: 0 });
  assert.ok(hulk.x > startX);
  assert.equal(hulk.damage, 2);
  assert.equal(ironMan.power, 2);
});

test("Iron Man Homing Rockets ignores LOS and triggers Explosive damage to nearby enemies on Wild", () => {
  const s = trial([
    ["p1", "iron-man", 10, 18],
    ["p2", "hawkeye", 16, 18],
    ["p2", "hulk", 17.5, 18],
  ]);
  const [ironMan, hawkeye, hulk] = s.fighters;
  // Blocking Size 4 terrain directly between Iron Man and Hawkeye
  s.terrain = [{ id: "wall", name: "Building", size: 4, x: 13, y: 8, w: 2, h: 4 }];
  activate(s, ironMan);
  attack(s, hawkeye, 1, "physical", dice(1, 7, 7, 7, 7, 7, 7, 7));
  assert.equal(ironMan.power, 1);
  assert.equal(hulk.damage, 1);
  assert.equal(hawkeye.damage, 1);
});

test("Iron Man Friday AI boosts all rolls of Unibeam (Injured side only) and resets on end of activation", () => {
  const s = trial([
    ["p1", "iron-man", 10, 18],
    ["p2", "hawkeye", 14, 18],
    ["p2", "hulk", 17, 18],
  ]);
  const [ironMan, hawkeye, hulk] = s.fighters;
  ironMan.power = 8;
  activate(s, ironMan);
  // Healthy side does NOT have Unibeam
  const healthyAttacks = actions(s, "p1").find((a) => a.type === "attack").attacks;
  assert.ok(!healthyAttacks.some((a) => a.name === "Unibeam"));

  // Injured side gains Unibeam (B5, strength 6, ignores LOS)
  ironMan.injured = true;
  s.terrain = [{ id: "wall", name: "Building", size: 4, x: 12, y: 8, w: 1, h: 4 }];
  act(s, "p1", { type: "power", value: "Friday AI" });
  assert.equal(ironMan.power, 6);
  // Beam covers both Hawkeye and Hulk; Friday AI adds +2 dice (6 -> 8) to BOTH targets!
  act(
    s,
    "p1",
    { type: "attack", index: 2, angle: 0, damageType: "energy" },
    dice(),
  );
  assert.equal(actions(s, "p1")[0].type, "volley-target");
  act(s, "p1", { type: "volley-target", value: hawkeye.id }, dice());
  while (s.pendingAttack) act(s, "p2", { type: "reaction", value: "skip" }, dice());
  skipDice(s, dice());
  // Second target auto-resolves via continueSingleTarget or volley-target
  if (actions(s, "p1")[0]?.type === "volley-target")
    act(s, "p1", { type: "volley-target", value: hulk.id }, dice());
  while (s.pendingAttack) act(s, "p2", { type: "reaction", value: "skip" }, dice());
  skipDice(s, dice());
  const beams = s.log.filter((e) => e.attack === "Unibeam");
  assert.equal(beams.length, 2);
  assert.equal(beams[0].rolled.length, 8);
  assert.equal(beams[1].rolled.length, 8);

  // Unused Friday AI clears when activation ends
  ironMan.power = 4;
  act(s, "p1", { type: "power", value: "Friday AI" });
  act(s, "p1", { type: "end" });
  assert.equal(ironMan.stokeFlames, 0);
});

test("Invincible Iron Man reduces damage suffered by 1 to a minimum of 1", () => {
  const s = trial([
    ["p1", "iron-man", 10, 18],
    ["p2", "hawkeye", 14, 18],
  ]);
  const [ironMan, hawkeye] = s.fighters;
  combat.damage(s, ironMan, 3, hawkeye);
  assert.equal(ironMan.damage, 2);
  combat.damage(s, ironMan, 1, hawkeye);
  assert.equal(ironMan.damage, 3);
});

// --- Captain America (Sam Wilson) --------------------------------------------

test("Sam Wilson Shield Throw gains 1 Power, ignores LOS, Pushes Size <= 2 on damage, and Ricochets on Wild", () => {
  const s = trial([
    ["p1", "captain-america-sam-wilson", 10, 18],
    ["p2", "hawkeye", 16, 18],
    ["p2", "hulk", 21, 18], // > Range 4 from Sam, within Range 3 of Hawkeye!
  ]);
  const [sam, hawkeye, hulk] = s.fighters;
  sam.power = 0;
  s.terrain = [{ id: "wall", name: "Building", size: 4, x: 13, y: 8, w: 2, h: 4 }];
  activate(s, sam);
  // Wild + Hit on Shield Throw -> 2 damage, +1 Power, Push Size 2 Hawkeye, Ricochet to Hulk
  attack(s, hawkeye, 0, "physical", dice(1, 2, 7, 7, 7, 7, 7));
  assert.equal(sam.power, 1);
  assert.equal(hawkeye.damage, 2);
  // Optional Push Away S on Size 2 defender
  const push = actions(s, "p1")[0];
  assert.equal(push.type, "displace");
  assert.equal(push.mode, "push");
  const startX = hawkeye.x;
  act(s, "p1", { type: "displace", angle: 0 });
  assert.ok(hawkeye.x > startX);

  // Ricochet bonus Shield Throw can target Hulk (within R3 of Hawkeye's original spot, > R4 from Sam)
  const ricochet = actions(s, "p1").find((a) => a.type === "attack");
  assert.ok(ricochet);
  assert.ok(ricochet.attacks[0].targets.some((t) => t.value === hulk.id));
  attack(s, hulk, 0, "physical", dice(1, 2, 7, 7, 7, 7, 7, 7));
  assert.equal(sam.power, 2);
  assert.equal(hulk.damage, 2);
  // Size 4 Hulk is NOT pushed, and Ricochet does NOT chain again
  assert.ok(!actions(s, "p1").some((a) => a.type === "displace"));
  assert.ok(!s.effects.some((e) => e.type === "bonus-attack"));
});

test("Sam Wilson Redwing Assault Throws Size <= 3 on damage and then Places Sam within Range 2", () => {
  const s = trial([
    ["p1", "captain-america-sam-wilson", 10, 18],
    ["p2", "hawkeye", 14, 18],
  ]);
  const [sam, hawkeye] = s.fighters;
  sam.power = 4;
  activate(s, sam);
  attack(s, hawkeye, 1, "physical", dice(2, 2, 7, 7, 7, 7, 7, 7, 7));
  assert.equal(sam.power, 0);
  // Optional Short Throw Away first
  const throwOpt = actions(s, "p1")[0];
  assert.equal(throwOpt.type, "displace");
  assert.equal(throwOpt.mode, "throw");
  act(s, "p1", { type: "displace", angle: 0 }, dice(7, 7, 7));
  // Mandatory Place Sam within Range 2 after
  const placeOpt = actions(s, "p1")[0];
  assert.equal(placeOpt.type, "displace");
  assert.equal(placeOpt.mode, "place");
  assert.equal(placeOpt.mover, sam.id);
  assert.equal(placeOpt.required, true);
  act(s, "p1", { type: "displace", x: 12, y: 8 });
  assert.equal(sam.x, 12);
});

test("Sam Wilson Vibranium Shield adds 2 defense dice vs Physical/Energy (not Mystic), and Charge + Air Lift work", () => {
  const s = trial([
    ["p1", "iron-man", 10, 18],
    ["p2", "captain-america-sam-wilson", 14, 18],
  ]);
  const [ironMan, sam] = s.fighters;
  activate(s, ironMan);
  act(s, "p1", {
    type: "attack",
    target: sam.id,
    index: 0,
    damageType: "energy",
  });
  const shield = actions(s, "p2").find((a) => a.value === "vibranium:" + sam.id);
  assert.ok(shield);
  act(s, "p2", { type: "reaction", value: shield.value }, dice());
  assert.equal(sam.power, 1);
  assert.equal(lastAttack(s, "Repulsor Blast").defense.length, 3 + 2);

  // Mystic attack does NOT offer Vibranium Shield
  const mystic = trial([
    ["p1", "scarlet-witch", 10, 18],
    ["p2", "captain-america-sam-wilson", 14, 18],
  ]);
  activate(mystic, mystic.fighters[0]);
  act(
    mystic,
    "p1",
    { type: "attack", target: mystic.fighters[1].id, index: 0, damageType: "mystic" },
    dice(),
  );
  assert.equal(mystic.pendingAttack, null);

  // Charge + Air Lift
  const moveState = trial([
    ["p1", "captain-america-sam-wilson", 10, 18],
    ["p1", "ant-man", 11.5, 18],
    ["p2", "hawkeye", 20, 18],
  ]);
  const [capSam, antAlly] = moveState.fighters;
  capSam.power = 4;
  activate(moveState, capSam);
  act(moveState, "p1", { type: "power", value: "Charge" });
  assert.equal(actions(moveState, "p1")[0].type, "granted-move");
  act(moveState, "p1", { type: "granted-move", x: 15, y: 8 });
  const lift = actions(moveState, "p1")[0];
  assert.equal(lift.type, "move-reaction");
  assert.ok(lift.options.some((o) => o.value.includes(antAlly.id)));
  act(moveState, "p1", { type: "move-reaction", value: lift.options[0].value });
  assert.equal(actions(moveState, "p1")[0].type, "displace");
  assert.equal(actions(moveState, "p1")[0].mover, antAlly.id);
});

// --- Steve Rogers, Captain America -------------------------------------------

test("Steve Rogers Stars and Stripes Strike builds Power and triggers Flurry on Wild + Block without chaining", () => {
  const s = trial([
    ["p1", "steve-rogers-captain-america", 10, 18],
    ["p2", "hulk", 14, 18],
  ]);
  const [steve, hulk] = s.fighters;
  steve.power = 0;
  activate(s, steve);
  // Wild (1) + Block (4) + Hit (2) on 5 attack dice -> 2 damage, +2 Power, Flurry triggered
  attack(s, hulk, 0, "physical", dice(1, 4, 2, 7, 7, 7, 7, 7, 7));
  assert.equal(hulk.damage, 2);
  assert.equal(steve.power, 2);
  const flurry = actions(s, "p1").find((a) => a.type === "attack");
  assert.ok(flurry);
  assert.equal(flurry.attacks[0].name, "Stars and Stripes Strike");

  // Second attack also rolls Wild + Block, but Flurry does NOT chain again
  attack(s, hulk, 0, "physical", dice(1, 4, 7, 7, 7, 7, 7, 7, 7));
  assert.equal(hulk.damage, 3);
  assert.equal(steve.power, 3);
  assert.ok(!s.effects.some((e) => e.type === "bonus-attack"));
});

test("Steve Rogers I Don’t Like Bullies inflicts Stun & Slow on Wild + Hit and Throws Size <= 3 Medium on Wild", () => {
  const s = trial([
    ["p1", "steve-rogers-captain-america", 10, 18],
    ["p2", "hawkeye", 12, 18],
  ]);
  const [steve, hawkeye] = s.fighters;
  steve.power = 3;
  activate(s, steve);
  attack(s, hawkeye, 1, "physical", dice(1, 2, 7, 7, 7, 7, 7, 7, 7, 7));
  assert.equal(steve.power, 0);
  assert.ok(hawkeye.conditions.includes("stun"));
  assert.ok(hawkeye.conditions.includes("slow"));
  const throwOpt = actions(s, "p1")[0];
  assert.equal(throwOpt.type, "displace");
  assert.equal(throwOpt.mode, "throw");
  assert.equal(throwOpt.speed, "M");
  const startX = hawkeye.x;
  act(s, "p1", { type: "displace", angle: 0 }, dice(7, 7, 7));
  assert.ok(hawkeye.x > startX);

  // Size 4 Hulk is NOT thrown
  const big = trial([
    ["p1", "steve-rogers-captain-america", 10, 18],
    ["p2", "hulk", 12, 18],
  ]);
  big.fighters[0].power = 3;
  activate(big, big.fighters[0]);
  attack(big, big.fighters[1], 1, "physical", dice(1, 2, 7, 7, 7, 7, 7, 7, 7, 7, 7));
  assert.ok(!actions(big, "p1").some((a) => a.type === "displace"));
});

test("Steve Rogers On Your Left Advances Medium (even holding an objective) once per Turn", () => {
  const s = trial([
    ["p1", "steve-rogers-captain-america", 10, 18],
    ["p2", "hawkeye", 24, 18],
  ]);
  const [steve] = s.fighters;
  steve.power = 5;
  s.objectives = [
    {
      id: "cube-1",
      name: "Cosmic Cube",
      role: "extract",
      radius: 0.5,
      holder: steve.id,
      x: steve.x,
      y: steve.y,
    },
  ];
  activate(s, steve);
  act(s, "p1", { type: "power", value: "On Your Left", x: 14, y: 8 });
  assert.equal(steve.x, 14);
  assert.equal(steve.power, 3);
  assert.equal(s.objectives[0].holder, steve.id);
  const powersAfter =
    actions(s, "p1").find((a) => a.type === "power")?.powers || [];
  assert.ok(!powersAfter.some((p) => p.value === "On Your Left"));
});

test("Steve Rogers I've Knocked Out Tyrants Over 200 Times rerolls attack dice and Vibranium Shield adds 2 defense dice", () => {
  const s = trial([
    ["p1", "steve-rogers-captain-america", 10, 18],
    ["p2", "hulk", 14, 18],
  ]);
  const [steve, hulk] = s.fighters;
  steve.power = 3;
  activate(s, steve);
  // 5 blanks on Stars and Stripes Strike -> Tyrants rerolls up to 5 dice for 3 Power
  act(
    s,
    "p1",
    { type: "attack", target: hulk.id, index: 0, damageType: "physical" },
    dice(7, 7, 7, 7, 7, 7, 7, 7, 7),
  );
  const mod = actions(s, "p1")[0];
  assert.equal(mod.type, "modify-dice");
  assert.equal(mod.label, "I've Knocked Out Tyrants Over 200 Times");
  assert.equal(mod.eligible.length, 5);
  act(s, "p1", { type: "modify-dice", indices: [0, 1, 2] }, dice(2, 2, 2));
  assert.equal(hulk.damage, 3);
  // Spent 3 Power for Tyrants, gained 3 Power back from dealing 3 damage
  assert.equal(steve.power, 3);

  // Vibranium Shield on Steve Rogers
  act(s, "p1", { type: "end" });
  activate(s, hulk);
  act(s, "p2", {
    type: "attack",
    target: steve.id,
    index: 0,
    damageType: "physical",
  });
  const shield = actions(s, "p1").find((a) => a.value === "vibranium:" + steve.id);
  assert.ok(shield);
  act(s, "p1", { type: "reaction", value: shield.value }, dice());
  assert.equal(steve.power, 1);
  assert.equal(lastAttack(s, "Strike").defense.length, 4 + 2);
});

// --- Saved Roster Validation -------------------------------------------------

test("Ant-Man, Iron Man, Sam Wilson and Steve Rogers fit in a valid saved Avengers roster", () => {
  const preset = pool.presets[0];
  const quartet = [
    "ant-man",
    "iron-man",
    "captain-america-sam-wilson",
    "steve-rogers-captain-america",
  ];
  const s = create(
    {
      p1: {
        ...preset,
        characters: [
          ...quartet,
          "hulk",
          "vision",
          "hawkeye",
          "luke-cage",
          "she-hulk",
          "spectrum",
        ],
      },
      p2: "cabal",
    },
    1,
  );
  Object.assign(s, {
    phase: "squad",
    threat: 17,
    priority: "p1",
    terrain: [],
    deployment: { p1: "south", p2: "north" },
  });
  // Total threat: 3 + 3 + 3 + 4 = 13 <= 17, all Avengers, distinct alter egos
  act(s, "p1", {
    type: "squad",
    characters: quartet,
    tactics: [],
    affiliation: "Avengers",
  });
  act(s, "p2", {
    type: "squad",
    characters: ["crossbones-merciless-merc"],
    tactics: [],
  });
  assert.deepEqual(
    view(s, "p1")
      .fighters.filter((f) => f.side === "p1")
      .map((f) => f.slug),
    quartet,
  );
});
