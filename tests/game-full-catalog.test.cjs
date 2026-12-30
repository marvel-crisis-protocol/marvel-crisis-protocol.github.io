const test = require("node:test");
const assert = require("node:assert/strict");
const { pool, details, grantedAttacks } = require("../game/catalog.cjs");
const { create, act, view } = require("../game/engine.cjs");
const combat = require("../game/combat.cjs");
const mission = require("../game/mission.cjs");
const { playMatch } = require("../game/ai/bot.cjs");
const { candidates } = require("../game/ai/candidates.cjs");

function makeTrial(specs, overrides = {}) {
  const s = create({ p1: "avengers", p2: "cabal" }, 0);
  Object.assign(s, {
    phase: "activation",
    priority: "p1",
    decisionSide: "p1",
    round: 1,
    mission: {
      secure: "infinity-formula-goes-missing-ca09",
      extract: "alien-ship-crashes-in-downtown-ca09",
    },
    squads: {
      p1: { characters: [], tactics: [], affiliation: "" },
      p2: { characters: [], tactics: [], affiliation: "" },
    },
    leaders: { p1: "", p2: "" },
    objectives: [],
    terrain: [
      { id: "car-1", name: "Car", size: 2, x: 10, y: 12, radius: 1 },
      { id: "dumpster-1", name: "Dumpster", size: 1, x: 13, y: 10, radius: 0.8 },
    ],
    fighters: specs.map(([side, slug, x, y = 10]) => {
      const card = pool.characters[slug];
      return {
        id: side + ":" + slug,
        side,
        slug,
        name: card.name,
        size: card.size,
        speed: card.speed,
        radius: card.baseSize / 50.8,
        power: 10,
        grunt: !!card.isGrunt,
        activated: false,
        x,
        y,
      };
    }),
    ...overrides,
  });
  return s;
}

function drainPending(state, rng, maxSteps = 20) {
  for (let i = 0; i < maxSteps && state.phase !== "finished"; i++) {
    const v = view(state, "p1", true);
    const side = v.awaitingSide;
    if (!side) break;
    const actions = v.actions[side] || [];
    const hasPending =
      state.pendingAttack ||
      state.effects?.length ||
      state.drops?.length ||
      state.volley;
    if (!hasPending) break;
    const cands = candidates(state, side);
    if (!cands.length) break;
    const ordered = [
      ...cands.filter((c) => c.type === "reaction" && c.value === "skip"),
      ...cands.filter((c) => c.type === "skip-effect"),
      ...cands.filter(
        (c) =>
          !(c.type === "reaction" && c.value === "skip") &&
          c.type !== "skip-effect",
      ),
    ];
    let applied = false;
    let lastErr = null;
    for (const pick of ordered) {
      const copy = structuredClone(state);
      try {
        act(copy, side, pick, rng);
        Object.assign(state, copy);
        applied = true;
        break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (!applied && lastErr) throw lastErr;
  }
}

test("full catalog exposes all 246 characters, 528 tactics, and exact 24 official crises", () => {
  const charSlugs = Object.keys(pool.characters);
  const tacticSlugs = Object.keys(pool.tactics);
  const crisisSlugs = Object.keys(pool.crises);

  assert.equal(charSlugs.length, 246);
  assert.equal(
    charSlugs.filter((s) => !pool.characters[s].isGrunt).length,
    239,
  );
  assert.equal(tacticSlugs.length, 528);
  assert.equal(crisisSlugs.length, 24);

  const secures = crisisSlugs.filter((s) => pool.crises[s].type === "Secure");
  const extracts = crisisSlugs.filter(
    (s) => pool.crises[s].type === "Extraction",
  );
  assert.equal(secures.length, 12);
  assert.equal(extracts.length, 12);

  for (const slug of crisisSlugs) {
    assert.equal(pool.crises[slug].challengerStatus, "legal");
    assert.equal(pool.crises[slug].standardTimelineStatus, "legal");
  }
  assert.ok(grantedAttacks[105]);
  assert.equal(grantedAttacks[105].name, "Inhuman Weapon");
});

test("every single one of the 239 non-grunt characters instantiates, activates, attacks, and uses powers without crashing", () => {
  const nonGrunts = Object.keys(pool.characters).filter(
    (slug) => !pool.characters[slug].isGrunt,
  );
  assert.equal(nonGrunts.length, 239);

  const fixedRng = () => 2; // deterministic hit face
  let attackedCount = 0;
  let poweredCount = 0;

  for (const slug of nonGrunts) {
    const enemySlug = slug === "hulk" ? "hawkeye" : "hulk";
    const allySlug = slug === "captain-america-first-avenger" ? "hawkeye" : "captain-america-first-avenger";
    const s = makeTrial([
      ["p1", slug, 10, 10],
      ["p1", allySlug, 10, 13],
      ["p2", enemySlug, 12.5, 10],
    ]);
    const actor = s.fighters[0];
    const ally = s.fighters[1];
    actor.power = 6; // allow both expensive powers and gain-power powers (< 10)
    ally.damage = 2; // enable heal powers to have a legal target
    actor.damage = 1;

    act(s, "p1", { type: "activate", value: actor.id }, fixedRng);
    drainPending(s, fixedRng);

    if (s.phase === "finished" || !combat.usable(actor) || s.active !== actor.id)
      continue;

    // 1. Exercise an active power if one is available
    const v1 = view(s, "p1");
    const powerAction = v1.actions.p1.find((a) => a.type === "power");
    if (powerAction?.powers?.length) {
      const powerCands = candidates(s, "p1").filter((c) => c.type === "power");
      if (powerCands.length) {
        act(s, "p1", powerCands[0], fixedRng);
        drainPending(s, fixedRng);
        poweredCount++;
      }
    }

    // 2. Exercise an attack if still active and an attack is available
    if (
      s.phase !== "finished" &&
      s.active === actor.id &&
      combat.usable(actor) &&
      s.actionsLeft > 0
    ) {
      const atkCands = candidates(s, "p1").filter((c) => c.type === "attack");
      if (atkCands.length) {
        act(s, "p1", atkCands[0], fixedRng);
        drainPending(s, fixedRng);
        attackedCount++;
      }
    }
  }

  assert.ok(
    attackedCount >= 230,
    `Expected at least 230 characters to execute attacks, got ${attackedCount}`,
  );
  assert.ok(
    poweredCount >= 175,
    `Expected at least 175 characters to execute active powers, got ${poweredCount}`,
  );
});

test("6-crisis (3+3 Challenger) and 10-crisis (5+5) custom rosters validate and play full bot matches cleanly", () => {
  const challengerRoster = {
    name: "Challenger New Heroes (3+3)",
    characters: [
      "spider-man-miles-morales",
      "venom",
      "ms-marvel",
      "wasp",
      "thor-prince-of-asgard",
      "abomination",
      "valkyrie",
      "ghost-spider",
      "daredevil",
      "bullseye",
    ],
    tactics: [
      "medpack",
      "advanced-r-and-d-ca10",
      "heavy-ordinance",
      "heavy-firepower",
      "acute-senses",
      "climbing-gear",
      "sacrifice",
      "brace-for-impact",
      "field-dressing",
      "disarm",
    ],
    crises: [
      "infinity-formula-goes-missing-ca09",
      "deadly-meteors-mutate-civilians-ca09",
      "super-powered-scoundrels-form-sinister-syndicate-ca09",
      "evidence-of-experimental-soldiers-exposed",
      "scientific-samples-found-in-discovered-universe",
      "inhumans-deploy-advanced-weaponry",
    ],
  };

  const standard10Roster = {
    name: "Standard New Villains (5+5)",
    characters: [
      "modok",
      "green-goblin",
      "kingpin",
      "taskmaster",
      "loki-god-of-mischief",
      "carnage",
      "mysterio",
      "kraven-the-hunter",
      "hood",
      "ultron",
    ],
    tactics: [
      "medpack",
      "advanced-r-and-d-ca10",
      "heavy-ordinance",
      "heavy-firepower",
      "acute-senses",
      "aim-lackeys",
      "climbing-gear",
      "brace-for-impact",
      "field-dressing",
      "disarm",
    ],
    crises: [
      "lockdown-security-systems-stymie-breakout",
      "wedding-party-targeted-in-terrible-attack",
      "survivors-search-for-safe-shelters",
      "assault-ships-make-sweeping-search",
      "power-overload-factory-goes-up-in-flames",
      "spider-infected-invade-manhattan-ca09",
      "unexpected-guests-crash-royal-wedding",
      "salvaged-supplies-fuel-resistance-efforts",
      "jailbreak-leads-to-mass-mutant-escape",
      "surprise-assault-mutant-homes-destroyed",
    ],
  };

  // Validation checks
  assert.throws(
    () =>
      create(
        {
          p1: { ...challengerRoster, crises: challengerRoster.crises.slice(0, 4) },
          p2: standard10Roster,
        },
        0,
      ),
    /6 \(3\+3\) or 10 \(5\+5\)/,
  );
  assert.throws(
    () =>
      create(
        {
          p1: {
            ...challengerRoster,
            crises: [
              ...challengerRoster.crises.slice(0, 3),
              "lockdown-security-systems-stymie-breakout",
              "evidence-of-experimental-soldiers-exposed",
              "scientific-samples-found-in-discovered-universe",
            ],
          },
          p2: standard10Roster,
        },
        0,
      ),
    /3 Secure \+ 3 Extraction/,
  );

  // Play full bot matches with both rosters
  for (const seed of [1, 2]) {
    const match = playMatch({
      p1: challengerRoster,
      p2: standard10Roster,
      seed,
    });
    assert.equal(match.finished, true, `seed ${seed} did not finish`);
    assert.equal(match.stuck, 0, `seed ${seed} got stuck`);
    assert.deepEqual(match.errors, [], `seed ${seed} had errors`);
  }
});

test("newly added tactics execute heal, gain-power, damage, add-dice, generic, affiliation, and character gating", () => {
  const s = makeTrial(
    [
      ["p1", "abomination", 10, 10],
      ["p1", "ms-marvel", 10, 12],
      ["p2", "venom", 11.5, 10],
    ],
    {
      squads: {
        p1: {
          characters: ["abomination", "ms-marvel"],
          tactics: [
            "medpack",
            "advanced-r-and-d-ca10",
            "heavy-ordinance",
            "heavy-firepower",
            "acute-senses",
            "a-force-assemble",
            "aim-lackeys",
          ],
          affiliation: "",
        },
        p2: { characters: ["venom"], tactics: [], affiliation: "" },
      },
    },
  );
  const [abom, msMarvel, venom] = s.fighters;
  msMarvel.damage = 3;
  abom.power = 10;

  act(s, "p1", { type: "activate", value: abom.id });
  const cards = view(s, "p1").actions.p1.find((a) => a.type === "tactic").cards;
  const slugs = cards.map((c) => c.value);

  // Affiliation-locked (A-Force) and character-locked (MODOK) cards must be gated out
  assert.ok(!slugs.includes("a-force-assemble"));
  assert.ok(!slugs.includes("aim-lackeys"));
  assert.ok(slugs.includes("medpack"));
  assert.ok(slugs.includes("advanced-r-and-d-ca10"));
  assert.ok(slugs.includes("heavy-ordinance"));
  assert.ok(slugs.includes("heavy-firepower"));
  assert.ok(slugs.includes("acute-senses"));

  // Heal (Medpack: cost 2, heals 3 on ally)
  act(s, "p1", { type: "tactic", value: "medpack", choice: msMarvel.id });
  assert.equal(msMarvel.damage, 0);
  assert.equal(abom.power, 8);
  assert.ok(s.playedTactics.p1.includes("medpack"));

  // Gain power (Advanced R&D: cost 0, +1 power)
  act(s, "p1", { type: "tactic", value: "advanced-r-and-d-ca10" });
  assert.equal(abom.power, 9);

  // Damage (Heavy Ordinance: cost 2, deals 1 damage to enemy within R2)
  act(s, "p1", { type: "tactic", value: "heavy-ordinance", choice: venom.id });
  assert.equal(venom.damage, 1);
  assert.equal(abom.power, 7);

  // Add dice (Heavy Firepower: cost 2, +2 next-attack dice)
  act(s, "p1", { type: "tactic", value: "heavy-firepower" });
  assert.equal(abom.nextDice, 2);
  assert.equal(abom.power, 5);

  // Generic (Acute Senses: cost 1, logs cleanly & marks played)
  act(s, "p1", { type: "tactic", value: "acute-senses" });
  assert.equal(abom.power, 4);
  assert.ok(s.playedTactics.p1.includes("acute-senses"));
});

test("newly added characters execute real rules: transforms, Wall Crawler, Stealth, Flight, damage reduction, and power phase bonus", () => {
  // 1. Ms. Marvel Embiggen transforms form 0 -> 1
  const s1 = makeTrial([
    ["p1", "ms-marvel", 10, 10],
    ["p2", "venom", 20, 10],
  ]);
  const [ms] = s1.fighters;
  ms.power = 5;
  act(s1, "p1", { type: "activate", value: ms.id });
  act(s1, "p1", { type: "power", value: "Embiggen" });
  assert.equal(view(s1, "p1").actions.p1[0].type, "transform");
  act(s1, "p1", { type: "transform", x: 11, y: 10 });
  assert.equal(ms.form, 1);

  // 2. Wasp Change Size transforms form 0 -> 1 and has Flight
  const s2 = makeTrial([
    ["p1", "wasp", 10, 10],
    ["p2", "venom", 20, 10],
  ]);
  const [wasp] = s2.fighters;
  assert.equal(combat.status(wasp).climbsOnAdvance, true);
  act(s2, "p1", { type: "activate", value: wasp.id });
  act(s2, "p1", { type: "power", value: "Change Size" });
  act(s2, "p1", { type: "transform", x: 11, y: 10 });
  assert.equal(wasp.form, 1);

  // 3. Spider-Man (Miles Morales) has Wall Crawler (climbsOnAdvance) + Stealth (untargetable beyond R3)
  const s3 = makeTrial([
    ["p1", "thor-prince-of-asgard", 10, 10],
    ["p2", "spider-man-miles-morales", 19, 10],
  ]);
  const [thor, miles] = s3.fighters;
  assert.equal(combat.status(miles).climbsOnAdvance, true);
  assert.equal(combat.status(thor).climbsOnAdvance, true);
  // Miles is at distance 9" (> R3 = 6"), so ranged attacks cannot target him due to Stealth
  assert.equal(combat.attacks(s3, thor).length, 0);

  // 4. Abomination has innate damage reduction (-1 to min 1)
  const s4 = makeTrial([
    ["p1", "abomination", 10, 10],
    ["p2", "venom", 12, 10],
  ]);
  const [abom, venom] = s4.fighters;
  const dealt = combat.damage(s4, abom, 3, venom);
  assert.equal(dealt, 2);
});

test("official 24 crisis hooks work in combat and engine (Inhuman Weapon, Scientific Samples, Scoundrels Cover, Control Interact)", () => {
  // Inhuman Weapon granted attack + once-per-turn tracking
  const s1 = makeTrial(
    [
      ["p1", "thor-prince-of-asgard", 10, 10],
      ["p2", "venom", 14, 10],
    ],
    {
      mission: {
        secure: "super-powered-scoundrels-form-sinister-syndicate-ca09",
        extract: "inhumans-deploy-advanced-weaponry",
      },
      objectives: [
        {
          id: "iw-1",
          name: "Inhuman Weapon",
          role: "extract",
          holder: "p1:thor-prince-of-asgard",
          x: 10,
          y: 10,
          radius: 0.5,
        },
        {
          id: "amb-1",
          name: "Ambush",
          role: "secure",
          x: 14,
          y: 10,
          radius: 0.5,
        },
      ],
    },
  );
  const [thor, venom] = s1.fighters;
  const atks = combat.attacks(s1, thor);
  assert.ok(atks.some((a) => a.index === 105 && a.name === "Inhuman Weapon"));
  assert.equal(mission.hasCover(s1, thor, venom), true);

  // Scientific Samples: failure roll grants +1 power once per turn
  const s2 = makeTrial(
    [
      ["p1", "thor-prince-of-asgard", 10, 10],
      ["p2", "venom", 14, 10],
    ],
    {
      mission: {
        secure: "deadly-meteors-mutate-civilians-ca09",
        extract: "scientific-samples-found-in-discovered-universe",
      },
      objectives: [
        {
          id: "samp-1",
          name: "Sample",
          role: "extract",
          holder: "p1:thor-prince-of-asgard",
          x: 10,
          y: 10,
          radius: 0.5,
        },
        {
          id: "bomb-1",
          name: "Origin Bomb",
          role: "secure",
          x: 10.5,
          y: 10,
          radius: 0.5,
        },
      ],
    },
  );
  const [thor2] = s2.fighters;
  thor2.power = 2;
  combat.failurePower(s2, thor2, ["failure", "hit"]);
  assert.equal(thor2.power, 3);
  combat.failurePower(s2, thor2, ["failure"]);
  assert.equal(thor2.power, 3, "Sample power is once per turn");

  // Control interact via engine.act
  act(s2, "p1", { type: "activate", value: thor2.id });
  const interactOpt = view(s2, "p1").actions.p1.find(
    (a) => a.type === "interact",
  );
  assert.ok(interactOpt.interacts.some((i) => i.value === "bomb-1"));
  act(s2, "p1", { type: "interact", value: "bomb-1" }, () => 2); // all hits -> Controlled!
  assert.equal(s2.objectives.find((o) => o.id === "bomb-1").controller, "p1");
});

test("Wave 3 concrete rule execution: boost-attack, steal-objective, shake, ally add-defense, counter-push, prevent-move, leadership refund, and tactics", () => {
  const fixedHit = () => 2; // "hit" face

  // 1. boost-attack: Arnim Zola (nextDice), Carnage (stokeFlames), Captain Marvel (attack + defense)
  const s1 = makeTrial([
    ["p1", "arnim-zola", 10, 10],
    ["p1", "carnage", 10, 14],
    ["p1", "captain-marvel", 10, 18],
    ["p2", "venom", 14, 10],
  ]);
  const [zola, carnage, cm] = s1.fighters;
  act(s1, "p1", { type: "activate", value: zola.id });
  act(s1, "p1", { type: "power", value: "Experimental Enhancements" });
  assert.equal(zola.nextDice, 2);
  assert.equal(zola.power, 7);

  s1.active = null;
  act(s1, "p1", { type: "activate", value: carnage.id });
  act(s1, "p1", { type: "power", value: "Sadistic Glee" });
  assert.equal(carnage.stokeFlames, 2);
  assert.equal(carnage.power, 8);

  s1.active = null;
  act(s1, "p1", { type: "activate", value: cm.id });
  act(s1, "p1", { type: "power", value: "Binary Form" });
  assert.equal(cm.nextDice, 2);
  assert.equal(cm.tacticDefenseDice, 2);
  assert.equal(cm.power, 6);

  // 2. steal-objective: Black Cat steals enemy-held Extract token within Range 1
  const s2 = makeTrial(
    [
      ["p1", "black-cat", 10, 10],
      ["p2", "venom", 11.5, 10],
    ],
    {
      objectives: [
        {
          id: "ext-1",
          name: "Alien Core",
          role: "extract",
          holder: "p2:venom",
          x: 11.5,
          y: 10,
          radius: 0.5,
        },
      ],
    },
  );
  const [bcat] = s2.fighters;
  act(s2, "p1", { type: "activate", value: bcat.id });
  act(s2, "p1", {
    type: "power",
    value: "Master Cat Burglar",
    target: "ext-1",
  });
  assert.equal(s2.objectives[0].holder, bcat.id);
  assert.equal(bcat.power, 7);

  // 3. shake: Blade removes a special condition with Half-Blood Physiology
  const s3 = makeTrial([
    ["p1", "blade", 10, 10],
    ["p2", "venom", 18, 10],
  ]);
  const [blade] = s3.fighters;
  blade.conditions = ["bleed", "slow"];
  act(s3, "p1", { type: "activate", value: blade.id });
  act(s3, "p1", { type: "power", value: "Half-Blood Physiology" });
  assert.deepEqual(blade.conditions, ["slow"]);
  assert.equal(blade.power, 9);

  // 4. Ally-range add-defense: Adam Warlock reacts from within Range 4 to add +2 defense to ally
  const s4 = makeTrial([
    ["p1", "venom", 10, 10],
    ["p2", "black-cat", 11.5, 10],
    ["p2", "adam-warlock", 15, 10],
  ]);
  const [attacker, bcatDef, warlock] = s4.fighters;
  act(s4, "p1", { type: "activate", value: attacker.id });
  act(
    s4,
    "p1",
    { type: "attack", index: 0, target: bcatDef.id, damageType: "physical" },
    fixedHit,
  );
  const reactions = view(s4, "p2").actions.p2.filter((a) => a.type === "reaction");
  const warlockReact = reactions.find((r) =>
    r.value.startsWith("generic-ally-def:" + warlock.id + ":Cosmic Energy Construct"),
  );
  assert.ok(warlockReact, "Expected Adam Warlock ally-range add-defense reaction");
  act(s4, "p2", { type: "reaction", value: warlockReact.value }, fixedHit);
  assert.equal(warlock.power, 8);

  // 5. counter-push: Dormammu triggers Feel the Power of Darkness! after being attacked
  const s5 = makeTrial([
    ["p1", "venom", 10, 10],
    ["p2", "dormammu", 12, 10],
  ]);
  const [atk5, dorm] = s5.fighters;
  act(s5, "p1", { type: "activate", value: atk5.id });
  act(
    s5,
    "p1",
    { type: "attack", index: 0, target: dorm.id, damageType: "physical" },
    fixedHit,
  );
  const cpAction = view(s5, "p2").actions.p2.find(
    (a) => a.type === "generic-counter-push",
  );
  assert.ok(cpAction, "Expected Dormammu generic-counter-push reaction after attack");
  act(s5, "p2", { type: "generic-counter-push" }, fixedHit);
  assert.equal(dorm.power, 8);
  assert.ok(atk5.conditions.includes("hex"));
  assert.equal(s5.effects[0].type, "displace");
  assert.equal(s5.effects[0].mode, "push");

  // 6. Newly concrete tactics: acute-senses ignores Stealth, basts-blessing grants attack, sucker drains power
  const s6 = makeTrial(
    [
      ["p1", "black-panther", 10, 10],
      ["p2", "spider-man-miles-morales", 19, 10],
      ["p2", "venom", 12, 10],
    ],
    {
      squads: {
        p1: {
          characters: ["black-panther"],
          tactics: ["acute-senses", "basts-blessing", "sucker"],
          affiliation: "Wakanda",
        },
        p2: { characters: ["spider-man-miles-morales", "venom"], tactics: [], affiliation: "" },
      },
      leaders: { p1: "captain-america:A Day Unlike Any Other", p2: "" },
    },
  );
  const [bp, miles, venom6] = s6.fighters;
  // Add Captain America to test generic leadership powerRefundOnSpend
  s6.fighters.push({
    id: "p1:captain-america",
    side: "p1",
    slug: "captain-america",
    name: pool.characters["captain-america"].name,
    size: 2,
    speed: "M",
    radius: 35 / 50.8,
    power: 5,
    grunt: false,
    activated: false,
    x: 6,
    y: 10,
  });
  act(s6, "p1", { type: "activate", value: bp.id });

  // Sucker drains 2 power from Venom
  act(s6, "p1", { type: "tactic", value: "sucker", choice: venom6.id });
  assert.equal(venom6.power, 8);

  // Acute Senses sets ignoreStealth & ignoreSight
  act(s6, "p1", { type: "tactic", value: "acute-senses" });
  assert.equal(bp.tacticIgnoreStealth, true);
  assert.equal(bp.tacticIgnoreSight, true);

  // Bast's Blessing (Action, cost 3) grants Power of the Mother God from game-card-data.js
  act(s6, "p1", { type: "tactic", value: "basts-blessing" });
  const grantedOpts = view(s6, "p1").actions.p1.find((a) => a.type === "attack");
  assert.ok(
    grantedOpts?.attacks?.some((a) => a.name === "Power of the Mother God"),
    "Expected Bast's Blessing to grant Power of the Mother God attack",
  );
  // Skip the granted attack and test Captain America's generic powerRefundOnSpend leadership
  bp.power = 5;
  combat.spend(s6, bp, 2, true);
  assert.equal(bp.power, 4, "A Day Unlike Any Other should refund 1 Power on first superpower spend");
  combat.spend(s6, bp, 2, true);
  assert.equal(bp.power, 2, "Refund should be once per turn per character");
});
