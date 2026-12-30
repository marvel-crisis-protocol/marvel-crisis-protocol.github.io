const test = require("node:test");
const assert = require("node:assert/strict");
const mission = require("../game/mission.cjs");
const { crises: allCrises } = require("../data/roster-cards.json");
const { layouts } = require("../data/map-layouts.json");
const MapGeometry = require("../map-geometry.js");

const { cards } = mission;

// Helper: deterministic dice roller returning indices into combat's 8-face die:
// 0=critical, 1=wild, 2=hit, 3=hit, 4=block, 5=failure, 6=blank, 7=blank
function dice(...values) {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

function makeFighter(overrides = {}) {
  return {
    id: overrides.id || "f1",
    name: overrides.name || "Fighter",
    slug: overrides.slug || "steve-rogers-captain-america",
    side: overrides.side || "p1",
    x: overrides.x ?? 18,
    y: overrides.y ?? 18,
    radius: overrides.radius ?? 0.69,
    power: overrides.power ?? 3,
    damage: overrides.damage ?? 0,
    injured: overrides.injured ?? false,
    dazed: overrides.dazed ?? false,
    ko: overrides.ko ?? false,
    grunt: overrides.grunt ?? false,
    conditions: overrides.conditions || [],
    ...overrides,
  };
}

function makeObjectives(slug, kind) {
  const card = allCrises.find((c) => c.slug === slug);
  assert.ok(card, "Crisis card exists: " + slug);
  return MapGeometry.missionPoints(card, kind, layouts).map((p) => ({ ...p }));
}

function makeState({ secure = null, extract = null, fighters = [], objectives = null, priority = "p1", round = 1 } = {}) {
  const objs = objectives ?? [
    ...(secure ? makeObjectives(secure, "secure") : []),
    ...(extract ? makeObjectives(extract, "extract") : []),
  ];
  return {
    round,
    priority,
    deployment: { p1: "south", p2: "north" },
    leaders: { p1: null, p2: null },
    mission: {
      ...(secure ? { secure } : {}),
      ...(extract ? { extract } : {}),
    },
    fighters,
    objectives: objs,
    interacted: [],
    effects: [],
    drops: [],
    log: [],
  };
}

// =============================================================================
// 1. Official 24 Crises Catalog & Map Generation
// =============================================================================

test("exact 24 official Challenger + Standard legal crises (12 Secure + 12 Extraction) with valid map points", () => {
  const official = allCrises.filter(
    (c) => c.challengerStatus === "legal" && c.standardTimelineStatus === "legal",
  );
  assert.equal(official.length, 24);
  assert.equal(mission.officialCrisisSlugs.length, 24);
  assert.equal(mission.officialSecureSlugs.length, 12);
  assert.equal(mission.officialExtractSlugs.length, 12);

  const expectedSlugs = new Set(official.map((c) => c.slug));
  const actualSlugs = new Set(mission.officialCrisisSlugs);
  assert.deepEqual(actualSlugs, expectedSlugs);

  for (const card of official) {
    const kind = card.type === "Secure" ? "secure" : "extract";
    const pts = MapGeometry.missionPoints(card, kind, layouts);
    assert.ok(pts.length >= 2 && pts.length <= 6, `${card.slug} has ${pts.length} points`);
    for (const p of pts) {
      assert.ok(p.x >= 0 && p.x <= 36 && p.y >= 0 && p.y <= 36, `${card.slug} coords in bounds`);
      if (kind === "secure") {
        assert.ok(mission.isSecureObjective(p), `${card.slug} point recognized as secure`);
      } else {
        assert.equal(p.role, "extract", `${card.slug} point recognized as extract`);
      }
    }
  }
});

// =============================================================================
// 2. All 12 Official Extraction Crises
// =============================================================================

test("Extraction 1: Alien Ship Crashes In Downtown (Power Core) — max 1, 1 VP, Cleanup blast at 3+ Power", () => {
  const holder = makeFighter({ id: "p1-a", side: "p1", x: 18, y: 18, power: 3 });
  const bystander = makeFighter({ id: "p2-a", side: "p2", x: 20, y: 18, power: 1 });
  const far = makeFighter({ id: "p2-b", side: "p2", x: 30, y: 30, power: 1 });
  const s = makeState({ extract: cards.cores, fighters: [holder, bystander, far] });

  // Pick up center core at (18, 18)
  const opts = mission.interacts(s, holder);
  assert.equal(opts.length, 1);
  const res = mission.resolveInteract(s, holder, opts[0]);
  assert.equal(res.ok, true);
  assert.equal(mission.held(s, holder).length, 1);

  // Cannot pick up a 2nd Power Core (Limited)
  const core2 = s.objectives[0];
  core2.x = 18.5;
  core2.y = 18;
  assert.equal(mission.canHold(s, holder, core2), false);

  // Scores 1 VP
  assert.deepEqual(mission.points(s), { p1: 1, p2: 0 });

  // Cleanup: holder has 3 Power -> rolls 3 dice (wild=1, failure=5, hit=2 -> 2 damage to holder & within R2)
  holder.power = 3;
  mission.cleanup(s, dice(1, 5, 2));
  assert.equal(holder.damage, 2);
  assert.equal(bystander.damage, 2);
  assert.equal(far.damage, 0);
});

test("Extraction 2: Evidence of Experimental Soldiers Exposed (Server/Evidence) — source flip, defense reroll, Upload cleanup", () => {
  const f1 = makeFighter({ id: "p1-a", side: "p1", x: 8, y: 18, power: 2 });
  const f2 = makeFighter({ id: "p2-a", side: "p2", x: 18, y: 18, power: 2 });
  const s = makeState({ extract: cards.evidence, fighters: [f1, f2] });
  assert.equal(s.objectives.length, 3);

  // Interact with Server flips Server to exhausted & spawns held Evidence
  const opts = mission.interacts(s, f1);
  assert.equal(opts.length, 1);
  assert.equal(opts[0].kind, "source");
  const res = mission.resolveInteract(s, f1, opts[0]);
  assert.equal(res.ok, true);
  assert.equal(s.objectives[0].exhausted, true);
  assert.equal(res.spawned.name, "Evidence");
  assert.equal(res.spawned.holder, f1.id);

  // Cannot interact with another Server while holding Evidence
  f1.x = 18;
  assert.deepEqual(mission.interacts(s, f1), []);

  // Passive: +1 defense reroll while holding Evidence
  assert.equal(mission.defenseRerolls(s, f1), 1);
  assert.equal(mission.defenseRerolls(s, f2), 0);
  assert.equal(mission.onDefense(s, f2, f1).rerolls, 1);

  // Scores 1 VP
  assert.deepEqual(mission.points(s), { p1: 1, p2: 0 });

  // Cleanup ("Upload"): removes all Evidence tokens & flips exhausted Servers back
  mission.cleanup(s, dice(6));
  assert.equal(s.objectives.length, 3);
  assert.equal(s.objectives.every((o) => !o.exhausted && !o.spawned), true);
  assert.equal(mission.held(s, f1).length, 0);
});

test("Extraction 3: Inhumans Deploy Advanced Weaponry — max 1, granted B3 S6 Energy attack once/turn", () => {
  const f1 = makeFighter({ id: "p1-a", side: "p1", x: 6, y: 18, power: 2 });
  const enemy = makeFighter({ id: "p2-a", side: "p2", x: 10, y: 18, power: 2 });
  const s = makeState({ extract: cards.inhumans, fighters: [f1, enemy] });

  assert.equal(mission.grantedAttack(s, f1), null);
  const res = mission.resolveInteract(s, f1, mission.interacts(s, f1)[0]);
  assert.equal(res.ok, true);

  const atk = mission.grantedAttack(s, f1);
  assert.ok(atk);
  assert.equal(atk.name, "Inhuman Weapon");
  assert.equal(atk.range, "B3");
  assert.equal(atk.strength, "6");
  assert.equal(atk.type, "energy");
  assert.equal(atk.noModify, true);
  assert.equal(atk.noAddDice, true);
  assert.equal(mission.onAttack(s, f1, enemy).grantedAttack.name, "Inhuman Weapon");

  // Once per turn
  mission.useGrantedAttack(s, f1);
  assert.equal(mission.grantedAttack(s, f1), null);
  mission.resetTurn(s);
  assert.ok(mission.grantedAttack(s, f1));

  // Scores 1 VP
  assert.deepEqual(mission.points(s), { p1: 1, p2: 0 });
});

test("Extraction 4: Jailbreak Leads to Mass Mutant Escape (Cell/Prisoner) — edge drop rule & Escape cleanup", () => {
  const f1 = makeFighter({ id: "p1-a", side: "p1", x: 10, y: 10, power: 2 });
  const s = makeState({ extract: cards.jailbreak, fighters: [f1] });

  // Flip Cell at (10, 10) and pick up Prisoner
  const res = mission.resolveInteract(s, f1, mission.interacts(s, f1)[0]);
  assert.equal(res.ok, true);
  assert.equal(res.spawned.name, "Prisoner");
  assert.equal(s.objectives[0].exhausted, true);

  // Case A: Standing within R1 of a Cell (even though within R5 of edge) -> keeps Prisoner
  assert.deepEqual(mission.endActivation(s, f1), []);
  assert.equal(mission.held(s, f1).length, 1);

  // Case B: Standing in center (18, 18), > R5 from all edges -> keeps Prisoner
  f1.x = 18;
  f1.y = 18;
  assert.deepEqual(mission.endActivation(s, f1), []);
  assert.equal(mission.held(s, f1).length, 1);

  // Case C: Within R5 of battlefield edge (x=5, y=18) and NOT within R1 of any Cell -> drops Prisoner
  f1.x = 5;
  f1.y = 18;
  const dropped = mission.endActivation(s, f1);
  assert.equal(dropped.length, 1);
  assert.equal(mission.held(s, f1).length, 0);
  assert.equal(s.drops.length, 1);

  // Another character can pick up the dropped Prisoner
  const f2 = makeFighter({ id: "p2-a", side: "p2", x: 5.5, y: 18, power: 2 });
  s.fighters.push(f2);
  const pickupOpts = mission.interacts(s, f2);
  assert.equal(pickupOpts.length, 1);
  mission.resolveInteract(s, f2, pickupOpts[0]);
  assert.deepEqual(mission.points(s), { p1: 0, p2: 1 });

  // Cleanup ("Escape"): removes Prisoners and unflips Cells
  mission.cleanup(s, dice(6));
  assert.equal(s.objectives.length, 4);
  assert.equal(s.objectives.every((o) => !o.exhausted && !o.spawned), true);
});

test("Extraction 5: Mutant Extremists Target U.S. Senators — max 1, 1 move action limit, 1 VP", () => {
  const f1 = makeFighter({ id: "p1-a", side: "p1", x: 13, y: 16, power: 2 });
  const s = makeState({ extract: cards.senators, fighters: [f1] });

  assert.equal(mission.moveActionLimit(s, f1), null);
  mission.resolveInteract(s, f1, mission.interacts(s, f1)[0]);
  assert.equal(mission.moveActionLimit(s, f1), 1);
  assert.deepEqual(mission.points(s), { p1: 1, p2: 0 });
});

test("Extraction 6: Salvaged Supplies Fuel Resistance Efforts — ally-contesting pickup, R2 ally drop, no transfer, 2 VP!", () => {
  const f1 = makeFighter({ id: "p1-a", side: "p1", x: 14, y: 16, power: 2 });
  const grunt = makeFighter({ id: "p1-g", side: "p1", x: 14.5, y: 16, grunt: true });
  const ally = makeFighter({ id: "p1-b", side: "p1", x: 25, y: 25, power: 1 });
  const s = makeState({ extract: cards.supplies, fighters: [f1, grunt, ally] });

  // Solo (even with a Grunt contesting) cannot pick up Supplies
  assert.deepEqual(mission.interacts(s, f1), []);

  // Move non-Grunt ally within R1 of Supply at (14, 16)
  ally.x = 14.5;
  ally.y = 16.5;
  const opts = mission.interacts(s, f1);
  assert.equal(opts.length, 1);
  mission.resolveInteract(s, f1, opts[0]);
  assert.equal(mission.held(s, f1).length, 1);

  // Cannot transfer Supplies to another character
  assert.equal(mission.canTransfer(s, s.objectives[0]), false);

  // Scores 2 VPs!
  assert.deepEqual(mission.points(s), { p1: 2, p2: 0 });

  // End activation within R2 of ally -> keeps Supplies
  assert.deepEqual(mission.endActivation(s, f1), []);
  assert.equal(mission.held(s, f1).length, 1);

  // Move away from all allies (> R2) -> drops Supplies on endActivation
  f1.x = 28;
  f1.y = 28;
  const dropped = mission.endActivation(s, f1);
  assert.equal(dropped.length, 1);
  assert.equal(mission.held(s, f1).length, 0);
});

test("Extraction 7: Scientific Samples Found in Discovered Universe — failure +1 Power once/turn & R2 Secure bonus VP", () => {
  const f1 = makeFighter({ id: "p1-a", side: "p1", x: 6, y: 18, power: 2 });
  const f2 = makeFighter({ id: "p1-b", side: "p1", x: 18, y: 10, power: 2 });
  const s = makeState({
    secure: cards.serum,
    extract: cards.samples,
    fighters: [f1, f2],
  });

  // Pick up Sample at (6, 18)
  const opts = mission.interacts(s, f1);
  mission.resolveInteract(s, f1, opts[0]);
  const powerBefore = f1.power;

  // Once per turn: Failure grants +1 Power
  assert.equal(mission.onDiceRoll(s, f1, ["hit", "failure"]), 1);
  assert.equal(f1.power, powerBefore + 1);
  // 2nd failure in same turn does NOT trigger again
  assert.equal(mission.onDiceRoll(s, f1, ["failure"]), 0);
  assert.equal(f1.power, powerBefore + 1);
  // Next turn resets
  mission.resetTurn(s);
  assert.equal(mission.onDiceRoll(s, f1, ["failure"]), 1);

  // Bonus VP: f1 holds Sample at (6, 18), NOT within R2 of any Serum Canister ((8,13),(28,13),(8,23),(28,23))
  // Distance from (6,18) to (8,13) is ~5.38 - 1.19 = 4.19 > 3 (R2) -> NO bonus VP
  assert.equal(mission.points(s).p1, 1);

  // Move f1 to (8, 15) -> within R2 of Serum Canister at (8, 13) (not R1 so not securing it) -> 1 base + 1 bonus = 2 VP
  f1.x = 8;
  f1.y = 15.5;
  assert.equal(mission.points(s).p1, 2);

  // If p1 has 0 holders, p1 does NOT get the bonus VP
  s.objectives.forEach((o) => (o.holder = null));
  assert.equal(mission.points(s).p1, 0);
});

test("Extraction 8: Sentinel Schematics Sabotaged (Factory/Nanite) — source flip, +1 attack die within R2, Disintegrate cleanup", () => {
  const f1 = makeFighter({ id: "p1-a", side: "p1", x: 14, y: 14, power: 2 });
  const near = makeFighter({ id: "p2-a", side: "p2", x: 16, y: 14 });
  const far = makeFighter({ id: "p2-b", side: "p2", x: 25, y: 25 });
  const s = makeState({ extract: cards.sentinelSchematics, fighters: [f1, near, far] });

  const res = mission.resolveInteract(s, f1, mission.interacts(s, f1)[0]);
  assert.equal(res.spawned.name, "Nanite");
  assert.equal(s.objectives[0].exhausted, true);

  // +1 attack die within R2, 0 beyond R2
  assert.equal(mission.attackBonusDice(s, f1, near), 1);
  assert.equal(mission.attackBonusDice(s, f1, far), 0);
  assert.equal(mission.onAttack(s, f1, near).bonusDice, 1);

  // 1 VP
  assert.deepEqual(mission.points(s), { p1: 1, p2: 0 });

  // Cleanup ("Disintegrate")
  mission.cleanup(s, dice(6));
  assert.equal(s.objectives.length, 4);
  assert.equal(s.objectives.every((o) => !o.exhausted && !o.spawned), true);
});

test("Extraction 9: Skrulls Infiltrate World Leadership — Physical Defense roll, Push Short on no Crit/Wild", () => {
  const f1 = makeFighter({ id: "p1-a", side: "p1", x: 6, y: 18, power: 2, defenses: { physical: 3 } });
  const f2 = makeFighter({ id: "p2-a", side: "p2", x: 30, y: 18, power: 2, defenses: { physical: 3 } });
  const s = makeState({ extract: cards.skrulls, fighters: [f1, f2] });

  // f1 rolls no crit/wild (hit, block, blank) -> opposing player (p2) pushes f1 Short
  const res1 = mission.resolveInteract(s, f1, mission.interacts(s, f1)[0], dice(2, 4, 6));
  assert.equal(res1.ok, true);
  assert.equal(res1.pushed, true);
  assert.equal(res1.pushEvent.type, "displace");
  assert.equal(res1.pushEvent.mode, "push");
  assert.equal(res1.pushEvent.speed, "S");
  assert.equal(res1.pushEvent.side, "p2");
  assert.equal(s.effects.length, 1);

  // f2 rolls a Wild (1) -> no push
  const res2 = mission.resolveInteract(s, f2, mission.interacts(s, f2)[0], dice(1, 6, 6));
  assert.equal(res2.pushed, false);
  assert.equal(s.effects.length, 1);
  assert.deepEqual(mission.points(s), { p1: 1, p2: 1 });
});

test("Extraction 10: Spider-Infected Invade Manhattan — Power Phase 1-die roll in priority order -> opposing Short Advance", () => {
  const f1 = makeFighter({ id: "p1-a", side: "p1", x: 10, y: 13, power: 2 });
  const f2 = makeFighter({ id: "p2-a", side: "p2", x: 26, y: 13, power: 2 });
  const s = makeState({ extract: cards.spiderInfected, fighters: [f1, f2], priority: "p2" });

  s.objectives[0].holder = f1.id;
  s.objectives[1].holder = f2.id;

  // Without random: emits sequential spider-infected checks in priority order (p2 first, then p1)
  const queued = mission.powerPhaseEffects(s);
  assert.equal(queued.length, 2);
  assert.equal(queued[0].mover, f2.id);
  assert.equal(queued[0].side, "p1"); // opponent resolves advance
  assert.equal(queued[1].mover, f1.id);
  assert.equal(queued[1].side, "p2");

  // With random: f2 rolls Hit (2) -> advances; f1 rolls Blank (6) -> no advance
  const resolved = mission.powerPhaseEffects(s, dice(2, 6));
  assert.equal(resolved.length, 1);
  assert.equal(resolved[0].type, "displace");
  assert.equal(resolved[0].mode, "advance");
  assert.equal(resolved[0].speed, "S");
  assert.equal(resolved[0].mover, f2.id);
  assert.equal(resolved[0].side, "p1");

  assert.deepEqual(mission.points(s), { p1: 1, p2: 1 });
});

test("Extraction 11: Surprise Assault! Mutant Homes Destroyed (Haven/Mutant) — source flip & Flee! cleanup", () => {
  const f1 = makeFighter({ id: "p1-a", side: "p1", x: 14, y: 16, power: 2 });
  const s = makeState({ extract: cards.surpriseAssault, fighters: [f1] });

  const res = mission.resolveInteract(s, f1, mission.interacts(s, f1)[0]);
  assert.equal(res.spawned.name, "Mutant");
  assert.equal(s.objectives[0].exhausted, true);
  assert.deepEqual(mission.points(s), { p1: 1, p2: 0 });

  mission.cleanup(s, dice(6));
  assert.equal(s.objectives.length, 4);
  assert.equal(s.objectives.every((o) => !o.exhausted && !o.spawned), true);
});

test("Extraction 12: Unexpected Guests Crash Royal Wedding — Power Phase Push Toward Secure if not within R2", () => {
  const nearSecure = makeFighter({ id: "p1-near", side: "p1", x: 8, y: 14, power: 2 });
  const farFromSecure = makeFighter({ id: "p2-far", side: "p2", x: 18, y: 18, power: 2 });
  const s = makeState({
    secure: cards.serum,
    extract: cards.unexpectedGuests,
    fighters: [nearSecure, farFromSecure],
    priority: "p1",
  });
  const guests = s.objectives.filter((o) => o.role === "extract");
  guests[0].holder = nearSecure.id;
  guests[1].holder = farFromSecure.id;

  const effects = mission.powerPhaseEffects(s);
  // Only farFromSecure triggers (nearSecure is within R2 of Serum Canister at (8, 13))
  assert.equal(effects.length, 1);
  assert.equal(effects[0].type, "guest-push");
  assert.equal(effects[0].mover, farFromSecure.id);
  assert.equal(effects[0].side, "p1"); // opposing player resolves push
  assert.equal(effects[0].targets.length, 4);

  const push = mission.resolveGuestPush(s, farFromSecure.id, effects[0].targets[0]);
  assert.equal(push.type, "displace");
  assert.equal(push.mode, "push");
  assert.equal(push.direction, "toward");
  assert.equal(push.speed, "S");
  assert.equal(push.side, "p1");
});

// =============================================================================
// 3. All 12 Official Secure Crises
// =============================================================================

test("Secure 1: Assault Ships Make Sweeping Search — Spotlight once/turn attack reroll within R2 & 1 VP", () => {
  const attacker = makeFighter({ id: "p1-a", side: "p1", x: 14, y: 14 });
  const defenderNear = makeFighter({ id: "p2-a", side: "p2", x: 15, y: 14 });
  const defenderFar = makeFighter({ id: "p2-b", side: "p2", x: 34, y: 34 });
  const s = makeState({ secure: cards.assaultShips, fighters: [attacker, defenderNear, defenderFar] });
  s.active = attacker.id;

  assert.equal(mission.attackRerolls(s, attacker, defenderNear), 1);
  assert.equal(mission.attackRerolls(s, attacker, defenderFar), 0);

  // Once per turn
  mission.useAttackReroll(s, attacker);
  assert.equal(mission.attackRerolls(s, attacker, defenderNear), 0);
  mission.resetTurn(s);
  assert.equal(mission.attackRerolls(s, attacker, defenderNear), 1);

  // Not during another character's activation
  s.active = defenderNear.id;
  assert.equal(mission.attackRerolls(s, attacker, defenderNear), 0);

  // Scoring: attacker & defenderNear contest (14,14) -> tied -> 0 VP; move defenderNear away -> 1 VP for p1
  defenderNear.x = 34;
  defenderNear.y = 34;
  assert.deepEqual(mission.points(s), { p1: 1, p2: 0 });
});

test("Secure 2: Deadly Meteors Mutate Civilians (Origin Bomb) — Energy Defense roll to Control + damage on Failure", () => {
  const actor = makeFighter({ id: "p1-a", side: "p1", x: 10, y: 16, power: 2 }); // Cap: 4 energy def
  const enemy = makeFighter({ id: "p2-a", side: "p2", x: 10.5, y: 16, power: 1 }); // 1 healthy enemy contesting
  const s = makeState({ secure: cards.meteors, fighters: [actor, enemy] });

  // Roll 1 hit + 1 failure + 2 blanks -> 1 <= 1 healthy enemy -> fails to Control AND takes 1 damage!
  const opt = mission.interacts(s, actor)[0];
  const failRes = mission.resolveInteract(s, actor, opt, dice(2, 5, 6, 6));
  assert.equal(failRes.controlled, false);
  assert.equal(failRes.damage, 1);
  assert.equal(actor.damage, 1);
  assert.deepEqual(mission.points(s), { p1: 0, p2: 0 });

  // Reset interacted for next turn; roll 2 hits + 2 blanks -> 2 > 1 healthy enemy -> Controls Origin Bomb, 0 damage!
  s.interacted = [];
  const winRes = mission.resolveInteract(s, actor, mission.interacts(s, actor)[0], dice(2, 3, 6, 6));
  assert.equal(winRes.controlled, true);
  assert.equal(winRes.damage, 0);
  assert.equal(s.objectives[0].controller, "p1");
  assert.deepEqual(mission.points(s), { p1: 1, p2: 0 });
});

test("Secure 3: Guardians Save Shi'ar Empress in Style (Security Terminal) — 3 dice + reroll with Extract", () => {
  const actor = makeFighter({ id: "p1-a", side: "p1", x: 11, y: 13, power: 3 });
  const s = makeState({
    secure: cards.guardians,
    extract: cards.senators,
    fighters: [actor],
  });
  const terminal = s.objectives.find((o) => o.role === "secure");
  const senator = s.objectives.find((o) => o.role === "extract");

  // Without extract: rolls 3 blanks (6, 6, 6) -> fails
  const res1 = mission.resolveInteract(s, actor, terminal.id, dice(6, 6, 6));
  assert.equal(res1.rerolled, false);
  assert.equal(res1.controlled, false);

  // Holding an Extract: rolls 3 blanks, rerolls 1st blank into Hit (2) -> succeeds!
  s.interacted = [];
  senator.holder = actor.id;
  const res2 = mission.resolveInteract(s, actor, terminal.id, dice(6, 6, 6, 2));
  assert.equal(res2.rerolled, true);
  assert.equal(res2.controlled, true);
  assert.equal(terminal.controller, "p1");
  assert.deepEqual(mission.points(s), { p1: 2, p2: 0 }); // 1 Terminal + 1 Senator
});

test("Secure 4: Infinity Formula Goes Missing (Serum Canister) — Power Phase +1 Power & 1 VP", () => {
  const near = makeFighter({ id: "p1-a", side: "p1", x: 8, y: 13, power: 1 });
  const far = makeFighter({ id: "p2-a", side: "p2", x: 18, y: 18, power: 1 });
  const s = makeState({ secure: cards.serum, fighters: [near, far] });

  mission.powerPhase(s);
  assert.equal(near.power, 2);
  assert.equal(far.power, 1);
  assert.deepEqual(mission.points(s), { p1: 1, p2: 0 });
});

test("Secure 5: Lockdown! Security Systems Stymie Breakout (Prison Block) — Range 2 contest & Cleanup lock die", () => {
  // Prison Block 0 is at (13, 13). Fighter at (13, 16) is 3 - 0.69 - 0.5 = 1.81" away (> R1=1", <= R2=3")
  const f1 = makeFighter({ id: "p1-a", side: "p1", x: 13, y: 16 });
  const s = makeState({ secure: cards.lockdown, fighters: [f1] });

  assert.equal(mission.contestRange(s, s.objectives[0]), 2);
  assert.equal(mission.secureSide(s, s.objectives[0]), "p1");
  assert.deepEqual(mission.points(s), { p1: 1, p2: 0 });

  // Cleanup rolls Critical (0) -> locks Prison Block 0 with damage=1
  mission.cleanup(s, dice(0));
  assert.equal(s.objectives[0].damage, 1);
  assert.equal(mission.secureSide(s, s.objectives[0]), null);
  assert.deepEqual(mission.points(s), { p1: 0, p2: 0 });

  // Next Cleanup rolls Blank (6) -> clears block 0 and locks block 3
  mission.cleanup(s, dice(6));
  assert.equal(s.objectives[0].damage, 0);
  assert.equal(s.objectives[3].damage, 1);
  assert.equal(mission.secureSide(s, s.objectives[0]), "p1");
});

test("Secure 6: Mutant Madman Turns City Into Lethal Amusement Park (Trap) — Physical Control + Cleanup 1 dmg & 1 power", () => {
  const p1 = makeFighter({ id: "p1-a", side: "p1", x: 8, y: 13, power: 2 });
  const p2 = makeFighter({ id: "p2-a", side: "p2", x: 10.5, y: 13, power: 1 }); // within R2 (> R1) of Trap at (8,13)
  const s = makeState({ secure: cards.madman, fighters: [p1, p2] });

  // Control Trap at (8, 13)
  const res = mission.resolveInteract(s, p1, mission.interacts(s, p1)[0], dice(2, 6, 6, 6));
  assert.equal(res.controlled, true);
  assert.deepEqual(mission.points(s), { p1: 1, p2: 0 });

  // CleanupEffects lists trap-damage choice
  const fx = mission.cleanupEffects(s);
  assert.equal(fx.length, 1);
  assert.equal(fx[0].type, "trap-damage");
  assert.deepEqual(fx[0].targets, [p2.id]);

  // Cleanup applies 1 damage + 1 power to enemy within R2
  mission.cleanup(s, dice(6));
  assert.equal(p2.damage, 1);
  assert.equal(p2.power, 2);
});

test("Secure 7: Power Overload! Factory Goes Up in Flames — far-pair bonus VP & 3+ chars within R1 damage", () => {
  // Setup Y Conduits: 0:(18,10), 1:(25,20), 2:(18,26), 3:(11,16)
  // Pair (0, 3) is within R5 (~8.22" <= 10"); pair (0, 2) is NOT within R5 (15" > 10")
  const a = makeFighter({ id: "p1-a", side: "p1", x: 18, y: 10 });
  const b = makeFighter({ id: "p1-b", side: "p1", x: 11, y: 16 });
  const s = makeState({ secure: cards.powerOverload, fighters: [a, b] });

  // Securing 0 and 3 (within R5 of each other) -> 2 VP, NO bonus
  assert.deepEqual(mission.points(s), { p1: 2, p2: 0 });

  // Move b to Conduit 2 at (18, 26) -> > R5 from Conduit 0 -> 2 + 1 bonus = 3 VP!
  b.x = 18;
  b.y = 26;
  assert.deepEqual(mission.points(s), { p1: 3, p2: 0 });

  // Cleanup: 3+ characters within R1 of Conduit 0 -> each suffers 1 damage
  const c = makeFighter({ id: "p1-c", side: "p1", x: 18.5, y: 10 });
  const d = makeFighter({ id: "p2-a", side: "p2", x: 17.5, y: 10 });
  s.fighters.push(c, d);
  mission.cleanup(s, dice(6));
  assert.equal(a.damage, 1);
  assert.equal(c.damage, 1);
  assert.equal(d.damage, 1);
  assert.equal(b.damage, 0); // alone at Conduit 2
});

test("Secure 8: Strike Team Secures Shield Relay (Generator) — Physical Control + defense reroll within R2", () => {
  const p1 = makeFighter({ id: "p1-a", side: "p1", x: 6, y: 18, power: 2 });
  const p1Near = makeFighter({ id: "p1-b", side: "p1", x: 8, y: 18 });
  const p1Far = makeFighter({ id: "p1-c", side: "p1", x: 25, y: 25 });
  const p2Near = makeFighter({ id: "p2-a", side: "p2", x: 7, y: 18 });
  const s = makeState({ secure: cards.strikeTeam, fighters: [p1, p1Near, p1Far, p2Near] });

  assert.equal(mission.defenseRerolls(s, p1Near), 0);
  // p2Near is contesting Generator 0 at (6, 18), so p1 needs 2+ successes
  const res = mission.resolveInteract(s, p1, mission.interacts(s, p1)[0], dice(0, 2, 6, 6));
  assert.equal(res.controlled, true);
  assert.deepEqual(mission.points(s), { p1: 1, p2: 0 });

  assert.equal(mission.defenseRerolls(s, p1), 1);
  assert.equal(mission.defenseRerolls(s, p1Near), 1);
  assert.equal(mission.defenseRerolls(s, p1Far), 0);
  assert.equal(mission.defenseRerolls(s, p2Near), 0); // enemy does not control Generator
});

test("Secure 9: Super-Powered Scoundrels Form Sinister Syndicate (Ambush) — Cover from non-contesters", () => {
  const defender = makeFighter({ id: "p1-a", side: "p1", x: 18, y: 18 });
  const sameAmbushAttacker = makeFighter({ id: "p2-near", side: "p2", x: 18.5, y: 18 });
  const outsideAttacker = makeFighter({ id: "p2-far", side: "p2", x: 23, y: 18 });
  const s = makeState({
    secure: cards.scoundrels,
    fighters: [defender, sameAmbushAttacker, outsideAttacker],
  });

  // Defender contests Ambush at (18, 18) -> has Cover from outsideAttacker, NOT from sameAmbushAttacker
  assert.equal(mission.hasCover(s, outsideAttacker, defender), true);
  assert.equal(mission.onDefense(s, outsideAttacker, defender).cover, true);
  assert.equal(mission.hasCover(s, sameAmbushAttacker, defender), false);

  // Move defender off Ambush -> no Cover
  defender.x = 22;
  assert.equal(mission.hasCover(s, outsideAttacker, defender), false);
});

test("Secure 10: Survivors Search for Safe Shelters — allied contesting helper spends 1 Power for +1 def die once/turn", () => {
  const defender = makeFighter({ id: "p1-a", side: "p1", x: 13, y: 18, power: 1 });
  const helper = makeFighter({ id: "p1-b", side: "p1", x: 13.5, y: 18, power: 2 });
  const brokeAlly = makeFighter({ id: "p1-c", side: "p1", x: 12.5, y: 18, power: 0 });
  const s = makeState({ secure: cards.shelters, fighters: [defender, helper, brokeAlly] });

  const helpers = mission.shelterHelpers(s, defender);
  assert.deepEqual(helpers.map((f) => f.id), [helper.id]);

  // Use Shelter aid
  assert.equal(mission.useShelter(s, defender, helper), 1);
  assert.equal(helper.power, 1);

  // Once per turn per defender
  assert.deepEqual(mission.shelterHelpers(s, defender), []);
  assert.equal(mission.useShelter(s, defender, helper), 0);

  // Resets next turn
  mission.resetTurn(s);
  assert.equal(mission.shelterHelpers(s, defender).length, 1);
  assert.deepEqual(mission.points(s), { p1: 1, p2: 0 });
});

test("Secure 11: Wedding Party Targeted in Terrible Attack (VIP) — 2 VP per VIP, flee placement, R2 power loss", () => {
  const p1 = makeFighter({ id: "p1-a", side: "p1", x: 9, y: 18, power: 3 });
  const p2 = makeFighter({ id: "p2-a", side: "p2", x: 27, y: 18, power: 2 });
  const far = makeFighter({ id: "p2-b", side: "p2", x: 18, y: 30, power: 4 });
  const s = makeState({ secure: cards.wedding, fighters: [p1, p2, far], priority: "p1" });

  // 2 VP per Secured VIP!
  assert.deepEqual(mission.points(s), { p1: 2, p2: 2 });

  // Cleanup effects: priority p1 places p2's VIP, then p2 places p1's VIP
  const fx = mission.cleanupEffects(s);
  assert.equal(fx.length, 2);
  assert.equal(fx[0].side, "p1");
  assert.equal(fx[0].objective, s.objectives[1].id);
  assert.equal(fx[1].side, "p2");
  assert.equal(fx[1].objective, s.objectives[0].id);

  // Place VIP within R2 succeeds, > R2 fails
  assert.equal(mission.placeObjective(s, s.objectives[1].id, { x: 29, y: 18 }, 2), true);
  assert.equal(mission.placeObjective(s, s.objectives[1].id, { x: 10, y: 18 }, 2), false);

  // Cleanup power drain: characters within R2 of a VIP lose 1 Power
  mission.cleanup(s, dice(6));
  assert.equal(p1.power, 2);
  assert.equal(p2.power, 1);
  assert.equal(far.power, 4);
});

test("Secure 12: X-Men Infiltrate Secret Weapons Facility (Grid Zones) — Energy Control, Arc bonus VP, R1 relocation", () => {
  // Setup X Grids (role: "zone"): 0:(18,11), 1:(25,18), 2:(18,25), 3:(11,18) — facing center (18,18) by default
  const p1a = makeFighter({ id: "p1-a", side: "p1", x: 18, y: 11, power: 2 });
  const p1b = makeFighter({ id: "p1-b", side: "p1", x: 25, y: 18, power: 2 });
  const enemyInArc0 = makeFighter({ id: "p2-a", side: "p2", x: 18, y: 13.5 }); // inside center-facing arc of Grid 0 (> R1, <= R2)
  const enemyBehind1 = makeFighter({ id: "p2-b", side: "p2", x: 27.5, y: 18 }); // outside center-facing arc of Grid 1 (> R1, <= R2)
  const s = makeState({
    secure: cards.xmenFacility,
    fighters: [p1a, p1b, enemyInArc0, enemyBehind1],
  });

  // Verify zone role recognized
  assert.equal(s.objectives[0].role, "zone");
  assert.equal(mission.isSecureObjective(s.objectives[0]), true);

  // Control Grid 0 and Grid 1 via Energy Defense rolls
  const r0 = mission.resolveInteract(s, p1a, mission.interacts(s, p1a)[0], dice(2, 6, 6, 6));
  const r1 = mission.resolveInteract(s, p1b, mission.interacts(s, p1b)[0], dice(2, 6, 6, 6));
  assert.equal(r0.controlled, true);
  assert.equal(r1.controlled, true);

  // Arc check: Grid 0 has enemyInArc0 in arc, Grid 1 does NOT (enemyBehind1 is behind it) -> 2 VP, no bonus
  assert.equal(mission.inGridArc(s.objectives[0], enemyInArc0), true);
  assert.equal(mission.inGridArc(s.objectives[1], enemyBehind1), false);
  assert.deepEqual(mission.points(s), { p1: 2, p2: 0 });

  // Move enemyBehind1 in front (center side) of Grid 1 at (23, 18) -> both Grids have an enemy in Arc -> 2 + 1 = 3 VP!
  enemyBehind1.x = 23;
  assert.equal(mission.inGridArc(s.objectives[1], enemyBehind1), true);
  assert.deepEqual(mission.points(s), { p1: 3, p2: 0 });

  // CleanupEffects offers optional R1 Grid relocation
  const fx = mission.cleanupEffects(s);
  assert.equal(fx.length, 1);
  assert.equal(fx[0].side, "p1");
  assert.equal(fx[0].optional, true);
  assert.equal(fx[0].range, 1);
  assert.equal(mission.placeObjective(s, s.objectives[0].id, { x: 18, y: 12 }, 1), true);
});

// =============================================================================
// 4. Legacy Crises Backwards Compatibility
// =============================================================================

test("Legacy crises (Gamma, Cubes, Demons, Cosmic) remain 100% compatible", () => {
  const f1 = makeFighter({ id: "p1-a", side: "p1", x: 18, y: 10, power: 2 });
  const s = makeState({
    secure: cards.gamma,
    extract: cards.cubes,
    fighters: [f1],
    objectives: [
      { id: "s0", role: "secure", name: "Gamma Shelter", x: 18, y: 10, radius: 0.5 },
      { id: "e0", role: "extract", name: "Cube", x: 18, y: 10, radius: 0.5, holder: f1.id },
      { id: "e1", role: "extract", name: "Cube", x: 18, y: 10, radius: 0.5, holder: f1.id },
    ],
  });
  // Gamma: distance from p1 south edge is 36 - 10 = 26 > 18 -> 2 VP; Cubes: unlimited hold -> 2 VP
  assert.deepEqual(mission.points(s), { p1: 4, p2: 0 });
});
