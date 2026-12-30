"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  CONDITIONS,
  parseAttackProfile,
  parseCharacterRules,
  parseTacticRule,
  clearCaches,
} = require("../game/card-rules.cjs");

const DATA_DIR = path.resolve(__dirname, "../data");
const CARDS_DIR = path.join(DATA_DIR, "cards");
const catalog = JSON.parse(
  fs.readFileSync(path.join(DATA_DIR, "catalog.json"), "utf8"),
);
const rosterCards = JSON.parse(
  fs.readFileSync(path.join(DATA_DIR, "roster-cards.json"), "utf8"),
);

const CONDITION_SET = new Set(CONDITIONS);
const VALID_SPEEDS = new Set(["S", "M", "L"]);
const VALID_MOVE_MODES = new Set(["push", "throw", "place", "advance"]);

function loadCard(slug) {
  return JSON.parse(fs.readFileSync(path.join(CARDS_DIR, slug + ".json"), "utf8"));
}

function findAttack(side, name) {
  const found = (side.attacks || []).find((a) => a.name === name);
  assert.ok(found, `Expected attack "${name}"`);
  return found;
}

function findPower(list, name) {
  const found = list.find((p) => p.name === name);
  assert.ok(found, `Expected power "${name}" in ${list.map((p) => p.name).join(", ")}`);
  return found;
}

test("parses ALL 246 character cards (frontSide, backSide, secondStatCard) without errors and collects coverage stats", () => {
  clearCaches();
  const cardFiles = fs
    .readdirSync(CARDS_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort();
  assert.equal(cardFiles.length, 246);
  assert.equal(catalog.characters.length, 246);

  let sidesParsed = 0;
  let secondCardCount = 0;
  let totalAttacks = 0;
  let attacksWithSteps = 0;
  let attacksParsedConcrete = 0;
  let activeTotal = 0;
  let activeConcrete = 0;
  let reactiveTotal = 0;
  let reactiveConcrete = 0;
  let leadershipTotal = 0;
  let leadershipWithHooks = 0;

  for (const file of cardFiles) {
    const data = JSON.parse(fs.readFileSync(path.join(CARDS_DIR, file), "utf8"));
    assert.ok(data.statCard, `${file} should have statCard`);
    if (data.secondStatCard) secondCardCount++;

    for (const sc of [data.statCard, data.secondStatCard].filter(Boolean)) {
      for (const side of [sc.frontSide, sc.backSide].filter(Boolean)) {
        sidesParsed++;

        // Parse every attack
        for (const attack of side.attacks || []) {
          totalAttacks++;
          const profile = parseAttackProfile(attack);
          assert.equal(typeof profile, "object");
          // Verify cache hit returns identical reference
          assert.equal(parseAttackProfile(attack), profile);

          if (attack.steps && attack.steps.length > 0) {
            attacksWithSteps++;
            if (Object.keys(profile).length > 0) attacksParsedConcrete++;
          }

          // Validate condition pairs
          for (const condKey of ["conditions", "before", "selfConditions"]) {
            if (!profile[condKey]) continue;
            assert.ok(Array.isArray(profile[condKey]));
            for (const pair of profile[condKey]) {
              assert.ok(Array.isArray(pair) && pair.length >= 2);
              assert.equal(typeof pair[0], "string");
              assert.ok(
                CONDITION_SET.has(pair[1]),
                `Unknown condition "${pair[1]}" on ${file}:${attack.name}`,
              );
            }
          }

          // Validate move specs
          for (const moveKey of ["beforeMove", "afterMove"]) {
            if (!profile[moveKey]) continue;
            const specs = [].concat(profile[moveKey]);
            for (const spec of specs) {
              assert.ok(
                VALID_MOVE_MODES.has(spec.mode),
                `Invalid move mode "${spec.mode}" on ${file}:${attack.name}`,
              );
              if (spec.speed) {
                assert.ok(VALID_SPEEDS.has(spec.speed));
              }
              if (spec.mode === "place") {
                assert.equal(typeof spec.range, "number");
              }
            }
          }
        }

        // Parse character rules
        const rules = parseCharacterRules(side);
        assert.equal(parseCharacterRules(side), rules);
        assert.ok(Array.isArray(rules.keywords.list));
        assert.ok(Array.isArray(rules.keywords.immunities));
        for (const imm of rules.keywords.immunities) {
          assert.ok(
            CONDITION_SET.has(imm),
            `Invalid immunity "${imm}" on ${file}`,
          );
        }
        assert.ok(
          !rules.keywords.list.includes("Wallcrawler"),
          `Wallcrawler typo must be normalized on ${file}`,
        );
        assert.equal(typeof rules.innates.powerPhaseBonus, "number");

        for (const ap of rules.activePowers) {
          activeTotal++;
          assert.equal(typeof ap.name, "string");
          assert.equal(typeof ap.cost, "number");
          assert.equal(typeof ap.oncePerTurn, "boolean");
          assert.equal(typeof ap.actionCost, "boolean");
          if (ap.kind !== "generic") activeConcrete++;
        }

        for (const rp of rules.reactivePowers) {
          reactiveTotal++;
          assert.equal(typeof rp.name, "string");
          assert.equal(typeof rp.cost, "number");
          if (rp.kind !== "generic") reactiveConcrete++;
        }

        for (const l of rules.leaderships) {
          leadershipTotal++;
          assert.equal(typeof l.name, "string");
          if (Object.keys(l.hooks).length > 0) leadershipWithHooks++;
        }
      }
    }
  }

  assert.equal(secondCardCount, 6);
  assert.ok(sidesParsed >= 492);
  assert.ok(attacksParsedConcrete / attacksWithSteps > 0.9, "Expected >90% attack coverage");
  assert.ok(activeConcrete / activeTotal >= 0.93, "Expected >=93% active power concrete coverage");
  assert.ok(reactiveConcrete / reactiveTotal >= 0.6, "Expected >=60% reactive power concrete coverage");
  assert.ok(leadershipWithHooks / leadershipTotal >= 0.65, "Expected >=65% leadership hook coverage");

  console.log(
    `[Card Rules Coverage] Characters: 246 (${sidesParsed} sides, ${secondCardCount} second forms) | ` +
      `Attacks: ${attacksParsedConcrete}/${attacksWithSteps} (${((100 * attacksParsedConcrete) / attacksWithSteps).toFixed(1)}%, total ${totalAttacks}) | ` +
      `Active: ${activeConcrete}/${activeTotal} (${((100 * activeConcrete) / activeTotal).toFixed(1)}%) | ` +
      `Reactive: ${reactiveConcrete}/${reactiveTotal} (${((100 * reactiveConcrete) / reactiveTotal).toFixed(1)}%) | ` +
      `Leadership hooks: ${leadershipWithHooks}/${leadershipTotal} (${((100 * leadershipWithHooks) / leadershipTotal).toFixed(1)}%)`,
  );
});

test("iconic character: abomination", () => {
  const card = loadCard("abomination");
  const front = card.statCard.frontSide;

  const strike = parseAttackProfile(findAttack(front, "Strike"));
  assert.equal(strike.builder, 1);
  assert.deepEqual(strike.conditions, [["wild", "poison"]]);
  assert.deepEqual(strike.afterMove, {
    mode: "push",
    who: "defender",
    speed: "S",
    direction: "away",
    on: "wild hit",
    required: true,
  });

  const gammaBomb = parseAttackProfile(findAttack(front, "Gamma Bomb"));
  assert.deepEqual(gammaBomb.conditions, [["damage", "poison"]]);
  assert.deepEqual(gammaBomb.afterMove, {
    mode: "place",
    who: "actor",
    range: 1,
    required: true,
  });
  assert.deepEqual(gammaBomb.beforeMove, {
    mode: "throw",
    who: "defender",
    speed: "S",
    limit: 4,
    on: "wild",
    required: true,
  });

  const rules = parseCharacterRules(front);
  assert.deepEqual(rules.keywords.immunities, ["poison"]);
  assert.equal(rules.innates.powerPhaseBonus, 1);
  assert.deepEqual(rules.innates.damageReduction, { amount: 1, min: 1 });

  const throwPower = findPower(rules.activePowers, "I‘m the Strongest There Is!");
  assert.equal(throwPower.kind, "throw-terrain");
  assert.equal(throwPower.cost, 3);
  assert.equal(throwPower.size, 4);
  assert.equal(throwPower.range, 2);
  assert.equal(throwPower.speed, "L");
  assert.equal(throwPower.oncePerTurn, true);

  const radZone = findPower(rules.activePowers, "Radiation Zone");
  assert.equal(radZone.kind, "condition");
  assert.equal(radZone.condition, "poison");
  assert.equal(radZone.damage, 2);
  assert.equal(radZone.powerDrain, 1);
  assert.equal(radZone.range, 2);
  assert.equal(radZone.allInRange, true);
});

test("iconic character: spider-man-miles-morales", () => {
  const front = loadCard("spider-man-miles-morales").statCard.frontSide;

  const kick = parseAttackProfile(findAttack(front, "Webline Kick"));
  assert.equal(kick.builder, "damage");
  assert.deepEqual(kick.beforeMove, {
    mode: "throw",
    who: "defender",
    speed: "S",
    direction: "away",
    limit: 3,
    on: "wild",
  });

  const rules = parseCharacterRules(front);
  assert.equal(rules.keywords.stealth, true);
  assert.equal(rules.keywords.wallCrawler, true);
  assert.ok(rules.keywords.list.includes("Stealth"));
  assert.ok(rules.keywords.list.includes("Wall Crawler"));

  const webSwing = findPower(rules.activePowers, "Web Swing");
  assert.equal(webSwing.kind, "place");
  assert.equal(webSwing.who, "self");
  assert.equal(webSwing.range, 3);
  assert.equal(webSwing.cost, 2);

  assert.equal(rules.leaderships.length, 1);
  assert.equal(rules.leaderships[0].name, "Great Responsibility");
  assert.equal(rules.leaderships[0].affiliation, "Web Warriors");
  assert.equal(rules.leaderships[0].hooks.rerollPerTurn, 1);
});

test("iconic character: daredevil", () => {
  const front = loadCard("daredevil").statCard.frontSide;

  const strike = parseAttackProfile(findAttack(front, "Strike"));
  assert.equal(strike.builder, "damage");
  assert.deepEqual(strike.conditions, [["wild", "stun"]]);

  const hook = parseAttackProfile(findAttack(front, "Baton Hook"));
  assert.equal(hook.ignoreSight, true);
  assert.equal(hook.ignoreCover, true);
  assert.deepEqual(hook.afterMove, {
    mode: "push",
    who: "defender",
    speed: "S",
    direction: "toward",
    limit: 2,
    on: "hit",
  });

  const rules = parseCharacterRules(front);
  assert.equal(rules.keywords.wallCrawler, true);
  const mwf = findPower(rules.reactivePowers, "Man Without Fear");
  assert.equal(mwf.kind, "counter-advance");
  assert.equal(mwf.cost, 2);
  assert.equal(mwf.speed, "S");
  assert.equal(rules.leaderships[0].affiliation, "Defenders");
});

test("iconic character: thor-prince-of-asgard", () => {
  const front = loadCard("thor-prince-of-asgard").statCard.frontSide;

  const strike = parseAttackProfile(findAttack(front, "Strike"));
  assert.equal(strike.builder, "damage");
  assert.deepEqual(strike.beforeMove, {
    mode: "throw",
    who: "defender",
    speed: "S",
    direction: "away",
    limit: 4,
    on: "wild",
  });

  const hammer = parseAttackProfile(findAttack(front, "Hammer Throw"));
  assert.deepEqual(hammer.conditions, [["", "shock"]]);

  const rules = parseCharacterRules(front);
  assert.equal(rules.keywords.flight, true);
  assert.deepEqual(rules.keywords.immunities, ["shock", "stun"]);
  assert.equal(rules.innates.powerPhaseBonus, 1);

  const forAsgard = findPower(rules.activePowers, "For Asgard!");
  assert.equal(forAsgard.kind, "advance");
  assert.equal(forAsgard.charge, true);
  assert.equal(forAsgard.actionCost, true);

  const strongest = findPower(rules.activePowers, "Strongest Avenger");
  assert.equal(strongest.kind, "throw-character");
  assert.equal(strongest.size, 4);
  assert.equal(strongest.range, 2);
  assert.equal(strongest.speed, "M");
  assert.equal(strongest.terrain, true);

  assert.equal(rules.leaderships[0].affiliation, "Asgard");
  assert.equal(rules.leaderships[0].hooks.healOnActivation, 1);
});

test("iconic characters: venom & green-goblin", () => {
  const venomFront = loadCard("venom").statCard.frontSide;
  const tendrils = parseAttackProfile(findAttack(venomFront, "Symbiote Tendrils"));
  assert.equal(tendrils.builder, "damage");
  assert.deepEqual(tendrils.conditions, [["", "bleed"]]);

  const weAreVenom = parseAttackProfile(findAttack(venomFront, "We Are Venom"));
  assert.equal(weAreVenom.healOnDamage, 1);
  assert.equal(weAreVenom.healPerDamage, true);

  const venomRules = parseCharacterRules(venomFront);
  assert.equal(venomRules.keywords.wallCrawler, true);
  const snare = findPower(venomRules.activePowers, "Web Snare");
  assert.equal(snare.kind, "push");
  assert.equal(snare.direction, "toward");
  assert.equal(snare.range, 4);
  assert.equal(snare.speed, "M");

  const snacks = findPower(venomRules.reactivePowers, "So Many Snacks");
  assert.equal(snacks.kind, "counter-damage");
  assert.equal(snacks.range, 3);
  assert.equal(snacks.counterAttack, true);

  const goblinFront = loadCard("green-goblin").statCard.frontSide;
  const bombs = parseAttackProfile(findAttack(goblinFront, "Pumpkin Bombs"));
  assert.deepEqual(bombs.types, ["physical", "energy"]);
  assert.equal(bombs.builder, "damage");
  assert.deepEqual(bombs.conditionChoice, ["bleed", "incinerate", "poison"]);
  assert.equal(bombs.conditionTrigger, "wild");

  const night = parseAttackProfile(findAttack(goblinFront, "Night of the Goblin"));
  assert.deepEqual(night.conditions, [
    ["damage", "poison"],
    ["damage", "incinerate"],
  ]);

  const goblinRules = parseCharacterRules(goblinFront);
  assert.equal(goblinRules.keywords.flight, true);
  const hitAndRun = findPower(goblinRules.activePowers, "Hit and Run");
  assert.equal(hitAndRun.kind, "advance");
  assert.equal(hitAndRun.hitAndRun, true);
  assert.equal(hitAndRun.actionCost, true);
  assert.equal(goblinRules.leaderships[0].affiliation, "Spider-Foes");
});

test("transforming characters: ms-marvel, wasp, hood (main + secondStatCard)", () => {
  // Ms. Marvel
  const msCard = loadCard("ms-marvel");
  const msMain = parseCharacterRules(msCard.statCard.frontSide);
  const embiggen = findPower(msMain.activePowers, "Embiggen");
  assert.equal(embiggen.kind, "transform");
  assert.equal(embiggen.targetForm, 1);
  const morpho = parseAttackProfile(
    findAttack(msCard.statCard.frontSide, "Morpho-Punch"),
  );
  assert.equal(morpho.builder, 1);
  assert.equal(morpho.beforeMove.mode, "push");
  assert.equal(morpho.beforeMove.direction, "toward");
  const highFive = parseAttackProfile(
    findAttack(msCard.secondStatCard.frontSide, "High Five"),
  );
  assert.equal(highFive.builder, "damage");

  // Wasp
  const waspCard = loadCard("wasp");
  const waspMain = parseCharacterRules(waspCard.statCard.frontSide);
  const waspShrink = findPower(waspMain.activePowers, "Change Size");
  assert.equal(waspShrink.kind, "transform");
  assert.equal(waspShrink.targetForm, 1);
  const waspTiny = parseCharacterRules(waspCard.secondStatCard.frontSide);
  const waspGrow = findPower(waspTiny.activePowers, "Change Size");
  assert.equal(waspGrow.kind, "transform");
  assert.equal(waspGrow.targetForm, 0);
  assert.equal(waspTiny.keywords.flight, true);
  assert.equal(waspTiny.keywords.stealth, true);
  const stinger = parseAttackProfile(
    findAttack(waspCard.secondStatCard.frontSide, "Stinger Blast"),
  );
  assert.equal(stinger.builder, "damage");
  assert.equal(stinger.noPower, true);

  // Hood
  const hoodCard = loadCard("hood");
  const hexShot = parseAttackProfile(
    findAttack(hoodCard.statCard.frontSide, "Hex Shot"),
  );
  assert.equal(hexShot.builder, 1);
  assert.equal(hexShot.rapidFire, true);
  assert.equal(hexShot.rapidOn, "hit");
  const hoodMain = parseCharacterRules(hoodCard.statCard.frontSide);
  const blackArts = findPower(hoodMain.activePowers, "Black Arts");
  assert.equal(blackArts.kind, "heal");
  assert.equal(blackArts.amount, 3);
  assert.equal(blackArts.range, 3);

  const hoodDemon = parseCharacterRules(hoodCard.secondStatCard.frontSide);
  assert.deepEqual(hoodDemon.innates.damageReduction, { amount: 2, min: 1 });
  const charge = findPower(hoodDemon.activePowers, "Charge");
  assert.equal(charge.kind, "advance");
  assert.equal(charge.charge, true);
  assert.equal(charge.actionCost, true);
});

test("special attack mechanics: at-least-one builder, pierce variants, flurry, explosive, sap/drain, reactive categories, variable cost, keyword normalization", () => {
  // at-least-one builder
  const imFront = loadCard("invincible-iron-man").statCard.frontSide;
  const repulsor = parseAttackProfile(findAttack(imFront, "Repulsor Mk 2"));
  assert.equal(repulsor.builder, "at-least-one");

  // Pierce variants
  const wolvFront = loadCard("wolverine").statCard.frontSide;
  assert.equal(
    parseAttackProfile(findAttack(wolvFront, "Adamantium Slash")).pierce,
    true,
  );
  const emmaFront = loadCard("emma-frost").secondStatCard.frontSide;
  assert.equal(
    parseAttackProfile(findAttack(emmaFront, "Diamond Strike")).pierce,
    "critical",
  );
  const cycFront = loadCard("cyclops").statCard.frontSide;
  assert.equal(parseAttackProfile(findAttack(cycFront, "Optic Blast")).builder, "damage");

  // Sap Power
  const jeanFront = loadCard("jean-grey").statCard.frontSide;
  assert.equal(
    parseAttackProfile(findAttack(jeanFront, "Psionic Bolt")).drain,
    "sap",
  );

  // Flurry
  const ncFront = loadCard("nightcrawler").statCard.frontSide;
  assert.equal(
    parseAttackProfile(findAttack(ncFront, "Brimstone Blitz")).flurry,
    true,
  );
  const ncRules = parseCharacterRules(ncFront);
  const bamf = findPower(ncRules.activePowers, "BAMF!");
  assert.equal(bamf.variableCost, true);
  assert.equal(bamf.maxCost, 3);
  assert.equal(bamf.kind, "place");

  // Reactive categories: add-defense, bodyguard, reduce-damage, reroll-defense, counter-damage
  const bbRules = parseCharacterRules(loadCard("black-bolt").statCard.frontSide);
  assert.equal(findPower(bbRules.reactivePowers, "Anti-Graviton Field").kind, "add-defense");
  assert.equal(findPower(bbRules.reactivePowers, "Anti-Graviton Field").dice, 2);
  assert.equal(findPower(bbRules.reactivePowers, "A King Serves His People").kind, "bodyguard");
  assert.equal(findPower(bbRules.reactivePowers, "A King Serves His People").range, 2);

  const brbRules = parseCharacterRules(loadCard("beta-ray-bill").statCard.frontSide);
  const korbinite = findPower(brbRules.reactivePowers, "Korbinite Cybernetics");
  assert.equal(korbinite.kind, "reduce-damage");
  assert.equal(korbinite.amount, 1);

  const beastRules = parseCharacterRules(loadCard("beast").statCard.frontSide);
  const stars = findPower(beastRules.reactivePowers, "Stars and Garters");
  assert.equal(stars.kind, "reroll-defense");
  assert.equal(stars.variableCost, true);
  assert.equal(stars.count, 3);

  const zemoRules = parseCharacterRules(loadCard("baron-zemo").statCard.frontSide);
  const counter = findPower(zemoRules.reactivePowers, "Counter-Strike");
  assert.equal(counter.kind, "counter-damage");
  assert.equal(counter.dice, 4);
  assert.equal(counter.range, 3);

  // Keyword normalization: Wallcrawler typo, Healing Factor, Gem Bearer, Peerless, Immune [...]
  const wolvRules = parseCharacterRules(wolvFront);
  assert.equal(wolvRules.keywords.healingFactor, 2);
  const thanosRules = parseCharacterRules(
    loadCard("thanos-the-mad-titan").statCard.frontSide,
  );
  assert.equal(thanosRules.keywords.peerless, true);
  assert.ok(thanosRules.keywords.gems.includes("Mind"));
  assert.deepEqual(thanosRules.innates.damageReduction, { amount: 1, min: 0 });
  const rocketRules = parseCharacterRules(
    loadCard("rocket-raccoon").statCard.frontSide,
  );
  assert.equal(rocketRules.innates.cover, true);
});

test("parses ALL 528 Team Tactics cards without errors and reports coverage stats", () => {
  clearCaches();
  const tactics = rosterCards.tactics;
  assert.equal(tactics.length, 528);

  const validTimings = new Set(["active", "reactive", "phase"]);
  let concreteCount = 0;
  let genericCount = 0;
  const effectKindCounts = {};

  for (const card of tactics) {
    const rule = parseTacticRule(card);
    // Verify O(1) cache hit
    assert.equal(parseTacticRule(card), rule);

    assert.equal(rule.slug, card.slug);
    assert.equal(rule.name, card.name);
    assert.ok(
      rule.affiliation === null || typeof rule.affiliation === "string",
      `Affiliation must be string or null on ${card.slug}`,
    );
    assert.ok(validTimings.has(rule.timing), `Invalid timing on ${card.slug}`);
    assert.equal(typeof rule.cost, "number");
    assert.ok(Array.isArray(rule.requiredCharacters));
    assert.equal(typeof rule.isAction, "boolean");
    assert.ok(Array.isArray(rule.effects) && rule.effects.length > 0);

    const hasConcrete = rule.effects.some((e) => e.kind !== "generic");
    if (hasConcrete) concreteCount++;
    else genericCount++;
    for (const e of rule.effects) {
      effectKindCounts[e.kind] = (effectKindCounts[e.kind] || 0) + 1;
    }
  }

  assert.ok(
    concreteCount / tactics.length >= 0.7,
    `Expected >=70% concrete tactics, got ${concreteCount}/${tactics.length}`,
  );

  console.log(
    `[Tactics Coverage] Concrete: ${concreteCount}/${tactics.length} (${((100 * concreteCount) / tactics.length).toFixed(1)}%) | ` +
      `Generic: ${genericCount} | Effect counts: ${JSON.stringify(effectKindCounts)}`,
  );
});

test("concrete tactics assertions across active, reactive, phase, action, affiliation, and character-specific cards", () => {
  const bySlug = new Map(rosterCards.tactics.map((t) => [t.slug, t]));

  // Character-specific active card with move
  const abt = parseTacticRule(bySlug.get("a-better-tomorrow"));
  assert.equal(abt.timing, "active");
  assert.equal(abt.cost, 2);
  assert.deepEqual(abt.requiredCharacters, ["ms-marvel", "Miles Morales"]);
  assert.equal(abt.effects[0].kind, "move");
  assert.equal(abt.effects[0].mode, "place");
  assert.equal(abt.effects[0].range, 3);

  // Phase variable-cost affiliated card
  const aatp = parseTacticRule(bySlug.get("all-according-to-plan"));
  assert.equal(aatp.timing, "phase");
  assert.equal(aatp.affiliation, "Criminal Syndicate");
  assert.equal(aatp.variableCost, true);

  // Action tactic card
  const bast = parseTacticRule(bySlug.get("basts-blessing"));
  assert.equal(bast.isAction, true);
  assert.equal(bast.cost, 3);
  assert.equal(bast.affiliation, "Wakanda");
  assert.deepEqual(bast.requiredCharacters, ["T‘Challa"]);

  // Reactive dice-boost + reroll card
  const bop = parseTacticRule(bySlug.get("bird-of-prey"));
  assert.equal(bop.timing, "reactive");
  assert.equal(bop.cost, 2);
  assert.deepEqual(bop.requiredCharacters, ["Sam Wilson"]);
  assert.ok(bop.effects.some((e) => e.kind === "add-dice" && e.amount === 3));
  assert.ok(bop.effects.some((e) => e.kind === "reroll" && e.amount === "all"));

  // Affiliated heal-allies card
  const immortal = parseTacticRule(bySlug.get("immortal-servants"));
  assert.equal(immortal.affiliation, "Servants of the Apocalypse");
  assert.equal(immortal.cost, 3);
  assert.deepEqual(immortal.requiredCharacters, ["apocalypse"]);
  assert.deepEqual(immortal.effects, [
    { kind: "heal", amount: 2, range: 2, target: "all-allies" },
  ]);

  // Reactive damage reduction cards
  const odin = parseTacticRule(bySlug.get("odins-blessing"));
  assert.equal(odin.timing, "reactive");
  assert.equal(odin.affiliation, "Asgard");
  assert.deepEqual(odin.effects, [
    { kind: "reduce-damage", amount: "all", min: 1 },
  ]);

  const xavier = parseTacticRule(bySlug.get("xaviers-dream"));
  assert.equal(xavier.timing, "reactive");
  assert.equal(xavier.affiliation, "Uncanny X-Men");
  assert.deepEqual(xavier.effects, [
    { kind: "reduce-damage", amount: 1, min: 0 },
  ]);

  // Variable-cost heal
  const patchUp = parseTacticRule(bySlug.get("patch-up"));
  assert.equal(patchUp.variableCost, true);
  assert.equal(patchUp.maxCost, 5);
  assert.equal(patchUp.effects[0].kind, "heal");

  // Medpack
  const medpack = parseTacticRule(bySlug.get("medpack"));
  assert.equal(medpack.cost, 2);
  assert.deepEqual(medpack.effects, [
    { kind: "heal", amount: 3, range: 3, target: "ally" },
  ]);

  // Throw tactic
  const jugg = parseTacticRule(bySlug.get("do-you-know-who-i-am"));
  assert.equal(jugg.cost, 3);
  assert.deepEqual(jugg.requiredCharacters, ["juggernaut"]);
  assert.deepEqual(jugg.effects, [
    { kind: "throw", throwKind: "character", size: 4, range: 2, speed: "L" },
  ]);

  // Remove conditions + gain power
  const cota = parseTacticRule(bySlug.get("children-of-the-atom"));
  assert.equal(cota.cost, 0);
  assert.equal(cota.affiliation, "Uncanny X-Men");
  assert.ok(cota.effects.some((e) => e.kind === "remove-conditions" && e.count === "all"));
  assert.ok(cota.effects.some((e) => e.kind === "gain-power" && e.amount === 1));
});

test("Wave 3 active, reactive, leadership, and tactic rule parsing", () => {
  const bySlug = new Map(rosterCards.tactics.map((t) => [t.slug, t]));

  // Active: boost-attack (digits + English words + fullAction + alsoDefense)
  const zola = parseCharacterRules(loadCard("arnim-zola").statCard.frontSide);
  const expEnh = findPower(zola.activePowers, "Experimental Enhancements");
  assert.equal(expEnh.kind, "boost-attack");
  assert.equal(expEnh.dice, 2);

  const cm = parseCharacterRules(loadCard("captain-marvel").statCard.frontSide);
  const binary = findPower(cm.activePowers, "Binary Form");
  assert.equal(binary.kind, "boost-attack");
  assert.equal(binary.dice, 2);
  assert.equal(binary.alsoDefense, true);

  const carnage = parseCharacterRules(loadCard("carnage").statCard.frontSide);
  const glee = findPower(carnage.activePowers, "Sadistic Glee");
  assert.equal(glee.kind, "boost-attack");
  assert.equal(glee.dice, 2);
  assert.equal(glee.fullAction, true);

  const xbones = parseCharacterRules(loadCard("crossbones").statCard.frontSide);
  const haymaker = findPower(xbones.activePowers, "Haymaker");
  assert.equal(haymaker.kind, "boost-attack");
  assert.equal(haymaker.dice, 3);

  // Active: steal-objective, shake, drain-power, reroll-attack, case-insensitive ally place
  const bcat = parseCharacterRules(loadCard("black-cat").statCard.frontSide);
  const burglar = findPower(bcat.activePowers, "Master Cat Burglar");
  assert.equal(burglar.kind, "steal-objective");
  assert.equal(burglar.range, 1);
  assert.equal(burglar.from, "enemy");

  const ench = parseCharacterRules(loadCard("enchantress").statCard.frontSide);
  assert.equal(findPower(ench.activePowers, "Amora‘s Kiss").kind, "steal-objective");

  const blade = parseCharacterRules(loadCard("blade").statCard.frontSide);
  assert.equal(findPower(blade.activePowers, "Half-Blood Physiology").kind, "shake");
  assert.equal(blade.leaderships[0].hooks.placePerTurn, 1);

  const dp = parseCharacterRules(loadCard("deadpool").statCard.frontSide);
  const mouth = findPower(dp.activePowers, "Merc with a Mouth");
  assert.equal(mouth.kind, "drain-power");
  assert.equal(mouth.amount, 2);
  assert.equal(mouth.range, 3);

  const bp = parseCharacterRules(loadCard("black-panther").statCard.frontSide);
  const mantle = findPower(bp.activePowers, "Mantle of the Black Panther");
  assert.equal(mantle.kind, "reroll-attack");
  assert.equal(mantle.count, 99);

  const darkstar = parseCharacterRules(loadCard("darkstar").statCard.frontSide);
  const portal = findPower(darkstar.activePowers, "Dimensional Portal");
  assert.equal(portal.kind, "place");
  assert.equal(portal.who, "ally");
  assert.equal(portal.includeSelf, true);
  assert.equal(portal.targetRange, 3);
  assert.equal(portal.range, 3);

  // Reactive: ally-range add-defense, counter-push, reroll-attack, fixed-defense, prevent-move
  const warlock = parseCharacterRules(loadCard("adam-warlock").statCard.frontSide);
  const construct = findPower(warlock.reactivePowers, "Cosmic Energy Construct");
  assert.equal(construct.kind, "add-defense");
  assert.equal(construct.dice, 2);
  assert.equal(construct.allyRange, 4);

  const dorm = parseCharacterRules(loadCard("dormammu").statCard.frontSide);
  const darkness = findPower(dorm.reactivePowers, "Feel the Power of Darkness!");
  assert.equal(darkness.kind, "counter-push");
  assert.equal(darkness.timing, "after-attack");
  assert.equal(darkness.direction, "away");
  assert.equal(darkness.condition, "hex");
  assert.equal(dorm.leaderships[0].hooks.powerPhaseBonus, 1);

  const prowler = parseCharacterRules(loadCard("prowler").statCard.frontSide);
  const doBetter = findPower(prowler.reactivePowers, "You're Right, I Can Do Better");
  assert.equal(doBetter.kind, "reroll-attack");
  assert.equal(doBetter.count, 99);
  assert.equal(doBetter.includeFailures, true);

  const viper = parseCharacterRules(loadCard("viper").statCard.frontSide);
  const serpent = findPower(viper.reactivePowers, "Coiled Serpent");
  assert.equal(serpent.kind, "fixed-defense");
  assert.equal(serpent.dice, 5);

  const hb = parseCharacterRules(loadCard("hulkbuster").statCard.frontSide);
  assert.equal(findPower(hb.reactivePowers, "Built to Take It").kind, "prevent-move");

  // Leadership hooks
  const cap = parseCharacterRules(loadCard("captain-america").statCard.frontSide);
  assert.equal(cap.leaderships[0].hooks.powerRefundOnSpend, 1);
  const leader = parseCharacterRules(loadCard("the-leader").statCard.frontSide);
  assert.equal(leader.leaderships[0].hooks.powerOnCrit, 1);

  // Tactics: move action, granted-attack from game-card-data.js, buff, reroll die-change, push, drain-power
  const aim = parseTacticRule(bySlug.get("aim-lackeys"));
  assert.equal(aim.effects[0].kind, "move");
  assert.equal(aim.effects[0].target, "ally");

  const bast = parseTacticRule(bySlug.get("basts-blessing"));
  assert.equal(bast.effects[0].kind, "granted-attack");
  assert.equal(bast.effects[0].attack.name, "Power of the Mother God");

  const acute = parseTacticRule(bySlug.get("acute-senses"));
  assert.equal(acute.effects[0].kind, "buff");
  assert.equal(acute.effects[0].ignoreStealth, true);
  assert.equal(acute.effects[0].ignoreSight, true);

  const bats = parseTacticRule(bySlug.get("bats-the-ghost-hound"));
  assert.equal(bats.effects[0].kind, "reroll");
  assert.equal(bats.effects[0].amount, 1);

  const gammaBurst = parseTacticRule(bySlug.get("gamma-burst"));
  assert.ok(gammaBurst.effects.some((e) => e.kind === "move" && e.mode === "push"));
  assert.ok(gammaBurst.effects.some((e) => e.kind === "damage" && e.amount === 1));

  const sucker = parseTacticRule(bySlug.get("sucker"));
  assert.equal(sucker.effects[0].kind, "drain-power");
});
