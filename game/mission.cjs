const { within, range } = require("./geometry.cjs");
const { pool, details } = require("./catalog.cjs");
const combat = require("./combat.cjs");
const log = require("./log.cjs");

const cards = {
  // Official 12 Secure crises (Challenger + Standard legal)
  assaultShips: "assault-ships-make-sweeping-search",
  meteors: "deadly-meteors-mutate-civilians-ca09",
  guardians: "guardians-save-shiar-empress-in-style",
  serum: "infinity-formula-goes-missing-ca09",
  lockdown: "lockdown-security-systems-stymie-breakout",
  madman: "mutant-madman-turns-city-into-lethal-amusement-park-ca09",
  powerOverload: "power-overload-factory-goes-up-in-flames",
  strikeTeam: "strike-team-secures-shield-relay",
  scoundrels: "super-powered-scoundrels-form-sinister-syndicate-ca09",
  shelters: "survivors-search-for-safe-shelters",
  wedding: "wedding-party-targeted-in-terrible-attack",
  xmenFacility: "x-men-infiltrate-secret-weapons-facility",

  // Official 12 Extraction crises (Challenger + Standard legal)
  cores: "alien-ship-crashes-in-downtown-ca09",
  evidence: "evidence-of-experimental-soldiers-exposed",
  inhumans: "inhumans-deploy-advanced-weaponry",
  jailbreak: "jailbreak-leads-to-mass-mutant-escape",
  senators: "mutant-extremists-target-us-senators-ca09",
  supplies: "salvaged-supplies-fuel-resistance-efforts",
  samples: "scientific-samples-found-in-discovered-universe",
  sentinelSchematics: "sentinel-schematics-sabotaged",
  skrulls: "skrulls-infiltrate-world-leadership-ca09",
  spiderInfected: "spider-infected-invade-manhattan-ca09",
  surpriseAssault: "surprise-assault-mutant-homes-destroyed",
  unexpectedGuests: "unexpected-guests-crash-royal-wedding",

  // Legacy crises retained for backwards compatibility with existing tests
  gamma: "gamma-wave-sweeps-across-midwest-ca09",
  cosmic: "cosmic-invasion-black-order-descends-on-earth-ca09",
  demons: "demons-downtown-has-our-comeuppance-come-due-ca09",
  cubes: "struggle-for-the-cube-continues-ca09",
  extremis: "riots-spark-over-extremis-30-ca09",
  hammers: "fear-grips-world-as-worthy-terrorize-cities-ca09",
  montesi: "the-montesi-formula-found-ca09",
};

const officialSecureSlugs = [
  cards.assaultShips,
  cards.meteors,
  cards.guardians,
  cards.serum,
  cards.lockdown,
  cards.madman,
  cards.powerOverload,
  cards.strikeTeam,
  cards.scoundrels,
  cards.shelters,
  cards.wedding,
  cards.xmenFacility,
];

const officialExtractSlugs = [
  cards.cores,
  cards.evidence,
  cards.inhumans,
  cards.jailbreak,
  cards.senators,
  cards.supplies,
  cards.samples,
  cards.sentinelSchematics,
  cards.skrulls,
  cards.spiderInfected,
  cards.surpriseAssault,
  cards.unexpectedGuests,
];

const officialCrisisSlugs = [...officialSecureSlugs, ...officialExtractSlugs];

// Pay/Roll-to-Control Secure crisis configs
const controlConfigs = {
  [cards.meteors]: {
    stat: "energy",
    label: "Origin Bomb",
    damageOnFailure: true,
  },
  [cards.guardians]: {
    dice: 3,
    label: "Security Terminal",
    rerollWithExtract: true,
  },
  [cards.madman]: {
    stat: "physical",
    label: "Trap",
  },
  [cards.strikeTeam]: {
    stat: "physical",
    label: "Generator",
  },
  [cards.xmenFacility]: {
    stat: "energy",
    label: "Grid",
  },
};

// Source-token Extraction crisis configs
const sourceConfigs = {
  [cards.evidence]: {
    sourceName: "Server",
    tokenName: "Evidence",
    tokenKind: "asset",
    cleanupName: "Upload",
  },
  [cards.jailbreak]: {
    sourceName: "Cell",
    tokenName: "Prisoner",
    tokenKind: "civilian",
    cleanupName: "Escape",
  },
  [cards.sentinelSchematics]: {
    sourceName: "Factory",
    tokenName: "Nanite",
    tokenKind: "asset",
    cleanupName: "Disintegrate",
  },
  [cards.surpriseAssault]: {
    sourceName: "Haven",
    tokenName: "Mutant",
    tokenKind: "civilian",
    cleanupName: "Flee!",
  },
};

const INHUMAN_WEAPON_ATTACK = Object.freeze({
  type: "energy",
  name: "Inhuman Weapon",
  range: "B3",
  strength: "6",
  powerCost: 0,
  steps: [],
  noModify: true,
  noAddDice: true,
  oncePerTurn: true,
});

// Mapping from die face to Prison Block index (0..3) for Lockdown! Security Systems Stymie Breakout.
// Each of the 4 blocks matches 2 of the 8 die faces (equal 25% probability); index 3 is unmarked (Blank).
const LOCKDOWN_FACES = Object.freeze({
  critical: 0,
  wild: 0,
  hit: 1,
  block: 2,
  failure: 2,
  blank: 3,
});

const DIE_FACES = [
  "critical",
  "wild",
  "hit",
  "hit",
  "block",
  "failure",
  "blank",
  "blank",
];

const BOARD_SIZE = 36;
const EPSILON = 1e-8;

const other = (side) => (side === "p1" ? "p2" : "p1");
const defaultRandom = (n) => Math.floor(Math.random() * n);
const onBoard = (o) => !o.holder;
const held = (state, f) =>
  (state.objectives || []).filter((o) => o.holder === f.id);
const isSecureObjective = (o) => o.role === "secure" || o.role === "zone";
const isControlCrisis = (slug) => Boolean(controlConfigs[slug]);
const isSourceCrisis = (slug) => Boolean(sourceConfigs[slug]);
const isSourceToken = (state, o) =>
  !o.spawned &&
  o.role === "extract" &&
  isSourceCrisis(state.mission?.extract);

function defenseStat(fighter, stat) {
  if (fighter.slug && details[fighter.slug]) {
    const val = Number(combat.face(fighter)?.[stat + "Defense"]);
    if (Number.isFinite(val)) return val;
  }
  const fallback = Number(
    fighter.defenses?.[stat] ?? fighter[stat + "Defense"] ?? 3,
  );
  return Number.isFinite(fallback) ? fallback : 3;
}

function contestRange(state, objective) {
  if (
    state.mission?.secure === cards.lockdown &&
    isSecureObjective(objective)
  )
    return 2;
  return 1;
}

function contesting(state, fighter, objective) {
  if (!objective || objective.damage > 0) return false;
  return (
    !fighter.grunt &&
    combat.usable(fighter) &&
    !combat.isPower(fighter, "Anklebiter") &&
    !combat.isPower(fighter, "Assassin") &&
    !fighter.psychosis &&
    within(fighter, objective, contestRange(state, objective))
  );
}

function healthyEnemyContesters(state, side, objective) {
  return (state.fighters || []).filter(
    (f) =>
      f.side !== side &&
      contesting(state, f, objective) &&
      (!f.injured || combat.isPower(f, "All Right, Now it‘s Serious...")),
  ).length;
}

function maxHold(state, objective) {
  const extract = state.mission?.extract;
  if (officialExtractSlugs.includes(extract)) return 1;
  if (
    objective &&
    ["Power Core", "Senator", "Spellbook"].includes(objective.name)
  )
    return 1;
  return Infinity;
}

function canHold(state, actor, objective) {
  if (!objective || objective.role !== "extract") return false;
  if (!combat.canHoldExtract(state, actor, objective)) return false;

  const limit = maxHold(state, objective);
  if (limit < Infinity) {
    const current = held(state, actor).filter((o) =>
      isSourceCrisis(state.mission?.extract) ? o.spawned : o.role === "extract",
    );
    if (current.length >= limit) return false;
  }

  // Salvaged Supplies: requires another allied non-Grunt character Contesting these Supplies.
  if (state.mission?.extract === cards.supplies) {
    const allyContesting = (state.fighters || []).some(
      (f) =>
        f.id !== actor.id &&
        f.side === actor.side &&
        !f.grunt &&
        contesting(state, f, objective),
    );
    if (!allyContesting) return false;
  }

  return true;
}

function canTransfer(state, objective) {
  if (
    state.mission?.extract === cards.supplies &&
    objective?.role === "extract"
  )
    return false;
  return true;
}

// First Class: an allied Uncanny X-Men character's first Interact this round is free.
function freeInteract(state, actor) {
  return (
    state.firstClass?.[actor.side] === state.round &&
    !state.firstClassUsed?.includes(actor.id) &&
    pool.characters[actor.slug]?.affiliations.some(
      (a) => a.name === "Uncanny X-Men",
    )
  );
}

function interacts(state, actor) {
  const workforce =
    combat.isPower(actor, "X-Factor Investigations Workforce") ||
    freeInteract(state, actor);
  if (
    (actor.grunt && !workforce) ||
    (actor.power < 1 && !workforce) ||
    combat.isPower(actor, "Wild Rage") ||
    combat.isPower(actor, "Assassin") ||
    actor.psychosis
  )
    return [];
  return (state.objectives || []).flatMap((o) => {
    if (
      !onBoard(o) ||
      o.damage > 0 ||
      (isSecureObjective(o) && combat.isPower(actor, "Anklebiter")) ||
      (combat.isPower(actor, "Like Herding Cats") &&
        !state.fighters.some(
          (f) =>
            f.id !== actor.id &&
            f.side === actor.side &&
            !f.grunt &&
            combat.usable(f) &&
            within(f, o, 1),
        )) ||
      !within(actor, o, combat.interactRange(actor)) ||
      state.interacted?.includes(o.id)
    )
      return [];

    // Source-token Extraction crises (Server, Cell, Factory, Haven)
    if (isSourceToken(state, o)) {
      if (o.exhausted || !canHold(state, actor, o)) return [];
      const cfg = sourceConfigs[state.mission.extract];
      return [
        {
          value: o.id,
          label: "Search " + cfg.sourceName + " (" + cfg.tokenName + ")",
          kind: "source",
          objective: o.id,
        },
      ];
    }

    // Standard & dropped spawned Extraction tokens
    if (o.role === "extract") {
      if (!canHold(state, actor, o)) return [];
      return [{ value: o.id, label: "Pick up " + o.name }];
    }

    // Pay/Roll-to-Control Secure crises
    if (isSecureObjective(o) && isControlCrisis(state.mission?.secure)) {
      if (o.controller === actor.side) return [];
      const cfg = controlConfigs[state.mission.secure];
      return [
        {
          value: o.id,
          label: "Control · " + cfg.label,
          kind: "control",
          objective: o.id,
        },
      ];
    }

    // Standard Secure crises (Freedom Force / Extremis Console)
    if (
      isSecureObjective(o) &&
      combat.leadership(state, actor.side, "Freedom Force")
    )
      return [
        { value: "freedom|" + o.id, label: "Freedom Force · " + o.name },
        ...(o.name === "Extremis Console" ? consoleOptions(state, o) : []),
      ];
    if (o.name === "Extremis Console") return consoleOptions(state, o);
    return [];
  });
}

function consoleOptions(state, o) {
  const targets = state.fighters
    .filter((f) => combat.usable(f) && f.damage > 0 && within(f, o, 2))
    .map((f) => ({ value: f.id, label: f.name }));
  return targets.length
    ? [{ value: o.id, label: "Use " + o.name, targets }]
    : [];
}

function controlRoll(state, actor, objective, random = defaultRandom) {
  const cfg = controlConfigs[state.mission?.secure];
  if (!cfg) return null;
  const diceCount = cfg.dice ?? defenseStat(actor, cfg.stat);
  const rolled = combat.rawDice(diceCount, random);
  let rerolled = false;

  // Guardians Save Shi'ar Empress: holding 1+ Extract tokens grants 1 die reroll.
  if (cfg.rerollWithExtract && held(state, actor).length > 0) {
    const idx = rolled.findIndex(
      (d) => !["critical", "wild", "hit", "failure"].includes(d),
    );
    if (idx >= 0) {
      rolled[idx] = DIE_FACES[random(8)];
      rerolled = true;
    }
  }

  combat.failurePower(state, actor, rolled);
  onDiceRoll(state, actor, rolled);

  const successes = rolled.filter((d) =>
    ["critical", "wild", "hit"].includes(d),
  ).length;
  const enemies = healthyEnemyContesters(state, actor.side, objective);
  const controlled = successes > enemies;
  if (controlled) objective.controller = actor.side;

  let selfDamage = 0;
  if (cfg.damageOnFailure && rolled.includes("failure")) {
    selfDamage = combat.damage(state, actor, 1);
  }

  log(
    state,
    actor.name +
      " · " +
      cfg.label +
      (controlled ? " (Controlled)" : " (Failed)"),
    {
      side: actor.side,
      fighter: actor.id,
      rolls: [{ label: cfg.label, faces: rolled }],
    },
  );

  return {
    rolled,
    rerolled,
    successes,
    enemies,
    controlled,
    damage: selfDamage,
  };
}

function resolveInteract(
  state,
  actor,
  option,
  random = defaultRandom,
  options = {},
) {
  const value = typeof option === "string" ? option : option?.value;
  if (!value) return { ok: false, reason: "missing-option" };
  const freedom = value.startsWith("freedom|");
  const objectiveId = freedom ? value.split("|")[1] : value;
  const objective = (state.objectives || []).find((o) => o.id === objectiveId);
  if (!objective) return { ok: false, reason: "missing-objective" };

  if (!options.skipCost) {
    if (freeInteract(state, actor))
      (state.firstClassUsed ||= []).push(actor.id);
    else if (!combat.isPower(actor, "X-Factor Investigations Workforce"))
      actor.power = Math.max(0, (actor.power || 0) - 1);
    (state.interacted ||= []).push(objective.id);
  }

  // Freedom Force
  if (freedom) {
    for (const o of state.objectives.filter((o) => o.freedom === actor.side))
      delete o.freedom;
    objective.freedom = actor.side;
    log(state, actor.name + " · Freedom Force · " + objective.name, {
      side: actor.side,
      fighter: actor.id,
    });
    return { ok: true, kind: "freedom", objective };
  }

  // Extremis Console
  if (objective.name === "Extremis Console" && option?.target) {
    const target = state.fighters.find((f) => f.id === option.target);
    if (target) combat.heal(state, target, 1);
    log(
      state,
      actor.name + " · " + objective.name + " heals " + (target?.name || ""),
      { side: actor.side, fighter: actor.id },
    );
    return { ok: true, kind: "console", objective, target };
  }

  // Pay/Roll-to-Control Secure objective
  if (isSecureObjective(objective) && isControlCrisis(state.mission?.secure)) {
    const roll = controlRoll(state, actor, objective, random);
    return { ok: true, kind: "control", objective, ...roll };
  }

  // Source-token Extraction (flip Source + spawn & pick up token)
  if (isSourceToken(state, objective)) {
    const cfg = sourceConfigs[state.mission.extract];
    objective.exhausted = true;
    const spawned = {
      id: objective.id + ":" + cfg.tokenName.toLowerCase(),
      code: (objective.code || "E") + "T",
      name: cfg.tokenName,
      kind: "objective",
      role: "extract",
      spawned: true,
      tokenKind: cfg.tokenKind,
      sourceId: objective.id,
      holder: actor.id,
      x: actor.x,
      y: actor.y,
      radius: objective.radius || 0.5,
      mission: objective.mission,
    };
    state.objectives.push(spawned);
    grantFreedomPickupPower(state, actor);
    log(
      state,
      actor.name + " flips " + cfg.sourceName + " and picks up " + cfg.tokenName,
      { side: actor.side, fighter: actor.id },
    );
    return { ok: true, kind: "source", objective, spawned };
  }

  // Standard / Special Extraction pickup
  if (objective.role === "extract") {
    objective.holder = actor.id;
    grantFreedomPickupPower(state, actor);
    log(state, actor.name + " picks up " + objective.name, {
      side: actor.side,
      fighter: actor.id,
    });

    // Skrulls Infiltrate World Leadership: roll Physical Defense; without Crit or Wild, opponent Pushes Short.
    if (state.mission?.extract === cards.skrulls) {
      const rolled = combat.rawDice(defenseStat(actor, "physical"), random);
      combat.failurePower(state, actor, rolled);
      onDiceRoll(state, actor, rolled);
      const safe = rolled.some((d) => d === "critical" || d === "wild");
      log(state, "Skrull Agent · " + actor.name, {
        side: actor.side,
        fighter: actor.id,
        rolls: [{ label: "Physical Defense", faces: rolled }],
      });
      let pushEvent = null;
      if (!safe) {
        pushEvent = {
          type: "displace",
          mode: "push",
          speed: "S",
          side: other(actor.side),
          mover: actor.id,
          source: actor.id,
          name: "Skrull Agent",
          required: true,
        };
        (state.effects ||= []).push(pushEvent);
      }
      return {
        ok: true,
        kind: "pickup",
        objective,
        rolled,
        pushed: !safe,
        pushEvent,
      };
    }

    return { ok: true, kind: "pickup", objective };
  }

  return { ok: false, reason: "unsupported-interact" };
}

function grantFreedomPickupPower(state, actor) {
  if (
    combat.leadership(state, actor.side, "Freedom Force") &&
    !state.leadershipUses?.[actor.side]?.includes("freedom")
  ) {
    combat.gain(actor, 1);
    (state.leadershipUses ||= { p1: [], p2: [] })[actor.side].push("freedom");
  }
}

function secureSide(state, objective) {
  if (!objective || objective.damage > 0) return null;
  if (isSecureObjective(objective) && isControlCrisis(state.mission?.secure)) {
    return objective.controller || null;
  }
  const nearby = (state.fighters || []).filter((f) =>
    contesting(state, f, objective),
  );
  const healthy = nearby.filter(
    (f) => !f.injured || combat.isPower(f, "All Right, Now it‘s Serious..."),
  );
  const eligible = healthy.length ? healthy : nearby;
  if (objective.freedom && !nearby.some((f) => f.side !== objective.freedom))
    return objective.freedom;
  const balance = eligible.reduce(
    (sum, f) => sum + (f.side === "p1" ? 1 : -1),
    0,
  );
  return balance === 0 ? null : balance > 0 ? "p1" : "p2";
}

// Grid Zone Arc check for X-Men Infiltrate Secret Weapons Facility.
// Defaults to Range 2 and 180° arc facing battlefield center (18, 18) unless grid.facing (degrees) is specified.
function inGridArc(grid, fighter) {
  if (!grid || !fighter || grid.x == null || fighter.x == null) return false;
  const arcRange = grid.arcRange ?? 2;
  if (!within(fighter, grid, arcRange)) return false;
  const dx = fighter.x - grid.x;
  const dy = fighter.y - grid.y;
  if (Math.hypot(dx, dy) < EPSILON) return true;
  const facing =
    grid.facing != null
      ? (grid.facing * Math.PI) / 180
      : Math.atan2(BOARD_SIZE / 2 - grid.y, BOARD_SIZE / 2 - grid.x);
  const angle = Math.atan2(dy, dx);
  return Math.cos(angle - facing) >= -EPSILON;
}

function points(state) {
  const score = { p1: 0, p2: 0 };
  const secure = state.mission?.secure;
  const extract = state.mission?.extract;
  const secures = (state.objectives || []).filter(isSecureObjective);
  const securedBySide = { p1: [], p2: [] };

  for (const objective of secures) {
    const side = secureSide(state, objective);
    if (!side) continue;
    securedBySide[side].push(objective);
    if (secure === cards.wedding) {
      score[side] += 2;
    } else if (secure === cards.gamma) {
      const distance = {
        north: objective.y,
        south: BOARD_SIZE - objective.y,
        west: objective.x,
        east: BOARD_SIZE - objective.x,
      }[state.deployment[side]];
      score[side] += distance > 18 ? 2 : 1;
    } else {
      score[side] += 1;
    }
  }

  // Power Overload bonus VP: securing 2+ Conduits with at least 2 not within Range 5 of each other.
  if (secure === cards.powerOverload) {
    for (const side of ["p1", "p2"]) {
      const owned = securedBySide[side];
      if (owned.length < 2) continue;
      let farPair = false;
      for (let i = 0; i < owned.length && !farPair; i++) {
        for (let j = i + 1; j < owned.length; j++) {
          if (!within(owned[i], owned[j], 5)) {
            farPair = true;
            break;
          }
        }
      }
      if (farPair) score[side] += 1;
    }
  }

  // X-Men Infiltrate bonus VP: controlling 2+ Grids that each have at least 1 enemy character in their Arc.
  if (secure === cards.xmenFacility) {
    for (const side of ["p1", "p2"]) {
      const enemySide = other(side);
      const enemies = (state.fighters || []).filter(
        (f) => f.side === enemySide && combat.usable(f),
      );
      const activeGrids = securedBySide[side].filter((grid) =>
        enemies.some((e) => inGridArc(grid, e)),
      );
      if (activeGrids.length >= 2) score[side] += 1;
    }
  }

  // Extraction scoring
  const holdersBySide = { p1: [], p2: [] };
  for (const f of (state.fighters || []).filter(combat.usable)) {
    const tokens = held(state, f);
    if (!tokens.length) continue;
    holdersBySide[f.side].push(f);
    if (extract === cards.supplies) {
      score[f.side] += 2;
    } else if (
      officialExtractSlugs.includes(extract) ||
      tokens.some((o) => o.name === "Power Core" || o.name === "Senator")
    ) {
      score[f.side] += 1;
    } else {
      score[f.side] += tokens.length;
    }
  }

  // Scientific Samples bonus VP: if all of a player's characters holding Extract tokens
  // (requiring at least 1 holder) are within Range 2 of one or more Secure objectives.
  if (extract === cards.samples && secures.length) {
    for (const side of ["p1", "p2"]) {
      const holders = holdersBySide[side];
      if (
        holders.length > 0 &&
        holders.every((f) => secures.some((s) => within(f, s, 2)))
      ) {
        score[side] += 1;
      }
    }
  }

  return score;
}

function powerPhase(state) {
  for (const f of (state.fighters || []).filter(combat.usable)) {
    if (f.conditions?.includes("poison")) f.power = Math.max(0, f.power - 1);
    const near = (state.objectives || []).some(
      (o) => isSecureObjective(o) && within(f, o, 1),
    );
    if (!near || combat.isPower(f, "Anklebiter")) continue;
    if (state.mission?.secure === cards.serum) combat.gain(f, 1);
    if (state.mission?.secure === cards.demons)
      combat.condition(f, "incinerate");
  }
}

function cosmicEffects(state) {
  if (state.mission?.secure !== cards.cosmic) return [];
  const side = state.priority || "p1";
  const enemy = other(side);
  return [side, enemy].flatMap((p) =>
    (state.fighters || [])
      .filter(
        (f) =>
          f.side === p &&
          combat.usable(f) &&
          (state.objectives || []).some(
            (o) => o.name === "Cosmic Vault" && within(f, o, 1),
          ),
      )
      .map((f) => ({ type: "cosmic-check", side: p, target: f.id })),
  );
}

function resolveSpiderInfected(state, fighter, random = defaultRandom) {
  if (!fighter || !combat.usable(fighter)) return null;
  const rolled = combat.rawDice(1, random);
  combat.failurePower(state, fighter, rolled);
  onDiceRoll(state, fighter, rolled);
  const triggered = ["critical", "wild", "hit"].includes(rolled[0]);
  log(state, "Spider-Infected · " + fighter.name, {
    side: fighter.side,
    fighter: fighter.id,
    rolls: [{ label: "Spider-Infected", faces: rolled }],
  });
  if (!triggered) return null;
  return {
    type: "displace",
    mode: "advance",
    speed: "S",
    side: other(fighter.side),
    mover: fighter.id,
    source: fighter.id,
    name: "Spider-Infected",
    required: true,
  };
}

function resolveGuestPush(state, moverId, secureObjectiveId) {
  const mover = (state.fighters || []).find((f) => f.id === moverId);
  const ref = (state.objectives || []).find(
    (o) => o.id === secureObjectiveId && isSecureObjective(o),
  );
  if (!mover || !ref) return null;
  return {
    type: "displace",
    mode: "push",
    speed: "S",
    direction: "toward",
    side: other(mover.side),
    mover: mover.id,
    source: mover.id,
    reference: { x: ref.x, y: ref.y, radius: ref.radius || 0.5 },
    name: "Unexpected Guests",
    required: true,
  };
}

function powerPhaseEffects(state, random) {
  const effects = [...cosmicEffects(state)];
  const side = state.priority || "p1";
  const order = [side, other(side)];

  if (state.mission?.extract === cards.spiderInfected) {
    for (const p of order) {
      for (const f of (state.fighters || []).filter(
        (f) => f.side === p && combat.usable(f) && held(state, f).length > 0,
      )) {
        if (typeof random === "function") {
          const event = resolveSpiderInfected(state, f, random);
          if (event) effects.push(event);
        } else {
          effects.push({
            type: "spider-infected",
            side: other(p),
            owner: p,
            mover: f.id,
            name: "Spider-Infected",
          });
        }
      }
    }
  }

  if (state.mission?.extract === cards.unexpectedGuests) {
    const secures = (state.objectives || []).filter(isSecureObjective);
    if (secures.length) {
      for (const p of order) {
        for (const f of (state.fighters || []).filter(
          (f) =>
            f.side === p &&
            combat.usable(f) &&
            held(state, f).length > 0 &&
            !secures.some((s) => within(f, s, 2)),
        )) {
          effects.push({
            type: "guest-push",
            side: other(p),
            owner: p,
            mover: f.id,
            speed: "S",
            direction: "toward",
            targets: secures.map((s) => s.id),
            name: "Unexpected Guests",
          });
        }
      }
    }
  }

  return effects;
}

function placeObjective(state, objectiveId, point, maxRange = 2) {
  const objective = (state.objectives || []).find((o) => o.id === objectiveId);
  if (!objective || !point) return false;
  const r = objective.radius || 0.5;
  if (
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y) ||
    point.x < r - EPSILON ||
    point.y < r - EPSILON ||
    point.x > BOARD_SIZE - r + EPSILON ||
    point.y > BOARD_SIZE - r + EPSILON
  )
    return false;
  const target = { x: point.x, y: point.y, radius: r };
  if (!within(objective, target, maxRange)) return false;
  objective.x = point.x;
  objective.y = point.y;
  objective.placedRound = state.round;
  log(state, objective.name + " placed", { objective: objective.id });
  return true;
}

function resolveTrap(state, trapId, targetId) {
  const trap = (state.objectives || []).find((o) => o.id === trapId);
  const target = (state.fighters || []).find((f) => f.id === targetId);
  if (
    !trap ||
    !trap.controller ||
    !target ||
    !combat.usable(target) ||
    target.side === trap.controller ||
    !within(target, trap, 2)
  )
    return false;
  combat.damage(state, target, 1);
  combat.gain(target, 1);
  log(state, "Trap · " + target.name + " suffers 1 damage & gains 1 Power", {
    side: trap.controller,
    fighter: target.id,
  });
  return true;
}

function weddingPowerDrain(state) {
  if (state.mission?.secure !== cards.wedding) return;
  const vips = (state.objectives || []).filter(isSecureObjective);
  for (const f of (state.fighters || []).filter(combat.usable)) {
    if (vips.some((v) => within(f, v, 2)) && (f.power || 0) > 0) {
      f.power = Math.max(0, f.power - 1);
      log(state, "VIP · " + f.name + " loses 1 Power", {
        side: f.side,
        fighter: f.id,
      });
    }
  }
}

function cleanupEffects(state) {
  const effects = [];
  const side = state.priority || "p1";
  const order = [side, other(side)];
  const secures = (state.objectives || []).filter(isSecureObjective);

  // Wedding Party: priority player first, each player Places all VIPs Secured by opponent within Range 2 (once/round).
  if (state.mission?.secure === cards.wedding) {
    for (const p of order) {
      const opp = other(p);
      for (const vip of secures) {
        if (vip.placedRound === state.round) continue;
        if (secureSide(state, vip) === opp) {
          effects.push({
            type: "place-objective",
            side: p,
            objective: vip.id,
            range: 2,
            name: "VIP Flees",
          });
        }
      }
    }
  }

  // X-Men Infiltrate: each player Places up to 1 Grid they Control within Range 1.
  if (state.mission?.secure === cards.xmenFacility) {
    for (const p of order) {
      const controlled = secures.filter((g) => g.controller === p);
      if (controlled.length) {
        effects.push({
          type: "place-objective",
          side: p,
          optional: true,
          objectives: controlled.map((g) => g.id),
          range: 1,
          name: "Relocate Grid",
        });
      }
    }
  }

  // Mutant Madman Traps: each player controlling a Trap chooses an enemy within Range 2.
  if (state.mission?.secure === cards.madman) {
    for (const p of order) {
      for (const trap of secures.filter((t) => t.controller === p)) {
        const targets = (state.fighters || [])
          .filter(
            (f) =>
              f.side !== p && combat.usable(f) && within(f, trap, 2),
          )
          .map((f) => f.id);
        if (targets.length) {
          effects.push({
            type: "trap-damage",
            side: p,
            trap: trap.id,
            targets,
            name: "Trap",
          });
        }
      }
    }
  }

  return effects;
}

function cleanup(state, random = defaultRandom, options = {}) {
  for (const f of (state.fighters || []).filter(combat.usable)) {
    if (
      combat.isPower(
        f,
        "I‘m the Spirit of Vengeance, Bearer of the Power Cosmic, and Just A Bit Unstable",
      )
    ) {
      f.psychosis = false;
      const rolled = combat.rawDice(5, random);
      combat.gain(
        f,
        rolled.filter((d) => ["critical", "wild", "hit"].includes(d)).length,
      );
      if (f.power >= 5) {
        f.psychosis = true;
        combat.dropObjectives(state, f);
      }
      log(state, "Spirit of Vengeance · " + f.name, {
        side: f.side,
        fighter: f.id,
        rolls: [{ label: "Psychosis", faces: rolled }],
      });
    }
    if (f.herb) {
      f.herb = false;
      combat.damage(state, f, 1);
      combat.gain(f, 1);
    }
    if (combat.isPower(f, "Overload") && f.power >= 8) {
      combat.damage(state, f, 1);
      log(state, "Overload · " + f.name, { side: f.side, fighter: f.id });
    }
    if (
      state.mission?.secure === cards.gamma &&
      !(state.objectives || []).some(
        (o) => isSecureObjective(o) && within(f, o, 2),
      )
    )
      combat.damage(state, f, 1);
    if (state.mission?.extract === cards.cubes) {
      const amount = held(state, f).length;
      combat.gain(
        f,
        combat.damage(state, f, amount, undefined, { gainIfDeferred: f.id }),
      );
    }
    if (
      state.mission?.extract === cards.cores &&
      f.power >= 3 &&
      held(state, f).length &&
      combat.usable(f)
    ) {
      const rolled = combat.rawDice(3, random);
      combat.failurePower(state, f, rolled);
      const amount = rolled.filter(
        (die) => die === "wild" || die === "failure",
      ).length;
      log(state, "Power Core · " + f.name, {
        side: f.side,
        fighter: f.id,
        rolls: [{ label: "Roll", faces: rolled }],
      });
      const origin = { ...f };
      for (const target of state.fighters.filter(
        (t) => t.id === f.id || within(t, origin, 2),
      ))
        combat.damage(state, target, amount);
    }
  }

  // Official Secure Cleanup effects
  const secure = state.mission?.secure;
  const secures = (state.objectives || []).filter(isSecureObjective);

  // Lockdown: remove all damage tokens on Prison Blocks, roll 1 die, damage matching Prison Block.
  if (secure === cards.lockdown && secures.length) {
    for (const block of secures) block.damage = 0;
    const [face] = combat.rawDice(1, random);
    const index = LOCKDOWN_FACES[face];
    const target = secures[index];
    if (target) target.damage = 1;
    log(
      state,
      "Lockdown · " + face + (target ? " locks " + (target.code || target.id) : ""),
      { rolls: [{ label: "Lockdown", faces: [face] }] },
    );
  }

  // Mutant Madman Traps: if not deferred to UI choice, resolve each Controlled Trap deterministically.
  if (secure === cards.madman && !options.deferChoices) {
    const side = state.priority || "p1";
    for (const p of [side, other(side)]) {
      for (const trap of secures.filter((t) => t.controller === p)) {
        const enemy = (state.fighters || []).find(
          (f) => f.side !== p && combat.usable(f) && within(f, trap, 2),
        );
        if (enemy) resolveTrap(state, trap.id, enemy.id);
      }
    }
  }

  // Power Overload: for each Power Conduit with 3+ characters within Range 1, each suffers 1 damage.
  if (secure === cards.powerOverload) {
    for (const conduit of secures) {
      const crowded = (state.fighters || []).filter(
        (f) => combat.usable(f) && within(f, conduit, 1),
      );
      if (crowded.length >= 3) {
        for (const f of crowded) combat.damage(state, f, 1);
        log(state, "Power Overload · " + (conduit.code || conduit.name), {
          objective: conduit.id,
        });
      }
    }
  }

  // Wedding Party: characters within Range 2 of a VIP lose 1 Power.
  if (secure === cards.wedding && !options.deferChoices) {
    weddingPowerDrain(state);
  }

  // Official Extraction Source-token Cleanup (Upload / Escape / Disintegrate / Flee!):
  // Remove all spawned tokens from the game and flip each Exhausted Source back to Unexhausted.
  const extract = state.mission?.extract;
  if (isSourceCrisis(extract)) {
    const cfg = sourceConfigs[extract];
    const removedIds = new Set(
      (state.objectives || []).filter((o) => o.spawned).map((o) => o.id),
    );
    if (removedIds.size) {
      state.objectives = state.objectives.filter((o) => !removedIds.has(o.id));
      if (state.drops?.length) {
        state.drops = state.drops.filter((d) => !removedIds.has(d.id));
      }
    }
    for (const o of state.objectives || []) {
      if (isSourceToken(state, o) && o.exhausted) o.exhausted = false;
    }
    log(state, cfg.cleanupName + " · " + cfg.sourceName + "s reset");
  }
}

function edgeDistance(fighter) {
  const r = fighter.radius || 0;
  return Math.max(
    0,
    Math.min(
      fighter.x,
      BOARD_SIZE - fighter.x,
      fighter.y,
      BOARD_SIZE - fighter.y,
    ) - r,
  );
}

// End-of-Activation mission checks (Jailbreak Prisoner drop, Salvaged Supplies drop).
function endActivation(state, actor) {
  if (!actor || !combat.usable(actor)) return [];
  const dropped = [];
  const extract = state.mission?.extract;

  if (extract === cards.jailbreak) {
    const prisoners = held(state, actor).filter((o) => o.spawned);
    if (prisoners.length) {
      const cells = (state.objectives || []).filter((o) =>
        isSourceToken(state, o),
      );
      const nearEdge = edgeDistance(actor) <= range[5] + EPSILON;
      const nearCell = cells.some((c) => within(actor, c, 1));
      if (nearEdge && !nearCell) {
        for (const p of prisoners) {
          combat.dropObjectives(state, actor, p.id);
          dropped.push(p.id);
        }
        log(state, actor.name + " drops Prisoner (too close to edge)", {
          side: actor.side,
          fighter: actor.id,
        });
      }
    }
  }

  if (extract === cards.supplies) {
    const supplies = held(state, actor).filter((o) => o.role === "extract");
    if (supplies.length) {
      const hasAlly = (state.fighters || []).some(
        (f) =>
          f.id !== actor.id &&
          f.side === actor.side &&
          combat.usable(f) &&
          within(actor, f, 2),
      );
      if (!hasAlly) {
        for (const s of supplies) {
          combat.dropObjectives(state, actor, s.id);
          dropped.push(s.id);
        }
        log(state, actor.name + " drops Supplies (no ally within Range 2)", {
          side: actor.side,
          fighter: actor.id,
        });
      }
    }
  }

  return dropped;
}

function resetTurn(state) {
  state.sampleUsed = [];
  state.spotlightUsed = [];
  state.shelterUsed = [];
  state.inhumanWeaponUsed = [];
}

// Super-Powered Scoundrels: Cover while contesting an Ambush from attackers not contesting the same Ambush.
function hasCover(state, attacker, defender) {
  if (state.mission?.secure !== cards.scoundrels || !attacker || !defender)
    return false;
  return (state.objectives || []).some(
    (o) =>
      isSecureObjective(o) &&
      contesting(state, defender, o) &&
      !contesting(state, attacker, o),
  );
}

// Defense dice rerolls granted by active crises:
// - Evidence: +1 defense reroll while holding Evidence
// - Strike Team: +1 defense reroll while within Range 2 of a Generator you Control
function defenseRerolls(state, defender) {
  if (!defender || !combat.usable(defender)) return 0;
  let rerolls = 0;
  if (
    state.mission?.extract === cards.evidence &&
    held(state, defender).some((o) => o.spawned)
  )
    rerolls += 1;
  if (
    state.mission?.secure === cards.strikeTeam &&
    (state.objectives || []).some(
      (o) =>
        isSecureObjective(o) &&
        o.controller === defender.side &&
        within(defender, o, 2),
    )
  )
    rerolls += 1;
  return rerolls;
}

// Assault Ships Spotlight: once per turn during activation, if defender is within R2 of a Spotlight, reroll 1 attack die.
function attackRerolls(state, attacker, defender) {
  if (
    state.mission?.secure !== cards.assaultShips ||
    !attacker ||
    !defender ||
    state.spotlightUsed?.includes(attacker.id)
  )
    return 0;
  if (state.active != null && state.active !== attacker.id) return 0;
  return (state.objectives || []).some(
    (o) => isSecureObjective(o) && within(defender, o, 2),
  )
    ? 1
    : 0;
}

function useAttackReroll(state, attacker) {
  if (!attacker) return;
  (state.spotlightUsed ||= []).push(attacker.id);
}

// Sentinel Schematics Nanite: +1 attack die when attacking a character within Range 2.
function attackBonusDice(state, attacker, defender) {
  if (
    state.mission?.extract !== cards.sentinelSchematics ||
    !attacker ||
    !defender
  )
    return 0;
  return held(state, attacker).some((o) => o.spawned) &&
    within(attacker, defender, 2)
    ? 1
    : 0;
}

// Survivors Search for Safe Shelters: allied character contesting the same Shelter may spend 1 Power for +1 defense die (once/turn).
function shelterHelpers(state, defender) {
  if (
    state.mission?.secure !== cards.shelters ||
    !defender ||
    state.shelterUsed?.includes(defender.id)
  )
    return [];
  const shelters = (state.objectives || []).filter(
    (o) => isSecureObjective(o) && contesting(state, defender, o),
  );
  if (!shelters.length) return [];
  return (state.fighters || []).filter(
    (f) =>
      f.id !== defender.id &&
      f.side === defender.side &&
      (f.power || 0) >= 1 &&
      shelters.some((s) => contesting(state, f, s)),
  );
}

function useShelter(state, defender, helper) {
  if (!defender || !helper) return 0;
  const eligible = shelterHelpers(state, defender);
  if (!eligible.some((f) => f.id === helper.id)) return 0;
  helper.power -= 1;
  (state.shelterUsed ||= []).push(defender.id);
  log(state, "Shelter · " + helper.name + " aids " + defender.name + " (+1 def die)", {
    side: defender.side,
    fighter: helper.id,
    target: defender.id,
  });
  return 1;
}

// Scientific Samples: once per turn, when a character holding a Sample rolls 1+ Failure, it gains 1 Power.
function onDiceRoll(state, roller, rolled) {
  if (
    state.mission?.extract !== cards.samples ||
    !roller ||
    !combat.usable(roller) ||
    !Array.isArray(rolled) ||
    !rolled.includes("failure") ||
    state.sampleUsed?.includes(roller.id) ||
    !held(state, roller).length
  )
    return 0;
  combat.gain(roller, 1);
  (state.sampleUsed ||= []).push(roller.id);
  log(state, "Sample · " + roller.name + " +1 Power", {
    side: roller.side,
    fighter: roller.id,
  });
  return 1;
}

// Inhumans Deploy Advanced Weaponry: once per turn granted attack for character holding an Inhuman Weapon.
function grantedAttack(state, actor) {
  if (
    state.mission?.extract !== cards.inhumans ||
    !actor ||
    !combat.usable(actor) ||
    state.inhumanWeaponUsed?.includes(actor.id) ||
    !held(state, actor).length
  )
    return null;
  return INHUMAN_WEAPON_ATTACK;
}

function useGrantedAttack(state, actor) {
  if (!actor) return;
  (state.inhumanWeaponUsed ||= []).push(actor.id);
}

// Mutant Extremists Target U.S. Senators: max 1 move action per turn while holding a Senator.
function moveActionLimit(state, actor) {
  if (!actor) return null;
  const holdsSenator =
    (state.mission?.extract === cards.senators && held(state, actor).length > 0) ||
    held(state, actor).some((o) => o.name === "Senator");
  return holdsSenator ? 1 : null;
}

function onDefense(state, attacker, defender) {
  return {
    cover: hasCover(state, attacker, defender),
    rerolls: defenseRerolls(state, defender),
    shelterHelpers: shelterHelpers(state, defender),
  };
}

function onAttack(state, attacker, defender) {
  return {
    bonusDice: attackBonusDice(state, attacker, defender),
    rerolls: attackRerolls(state, attacker, defender),
    grantedAttack: grantedAttack(state, attacker),
  };
}

module.exports = {
  // Legacy exports (preserved 100% backwards-compatible)
  interacts,
  held,
  points,
  powerPhase,
  cosmicEffects,
  cleanup,
  secureSide,
  freeInteract,

  // Official 24 Crises exports
  cards,
  officialSecureSlugs,
  officialExtractSlugs,
  officialCrisisSlugs,
  LOCKDOWN_FACES,
  INHUMAN_WEAPON_ATTACK,
  isSecureObjective,
  isControlCrisis,
  isSourceCrisis,
  isSourceToken,
  contestRange,
  contesting,
  maxHold,
  canHold,
  canTransfer,
  controlRoll,
  resolveInteract,
  endActivation,
  resetTurn,
  powerPhaseEffects,
  resolveSpiderInfected,
  resolveGuestPush,
  cleanupEffects,
  placeObjective,
  resolveTrap,
  weddingPowerDrain,
  inGridArc,
  hasCover,
  defenseRerolls,
  attackRerolls,
  useAttackReroll,
  attackBonusDice,
  shelterHelpers,
  useShelter,
  onDiceRoll,
  grantedAttack,
  useGrantedAttack,
  moveActionLimit,
  onDefense,
  onAttack,
};
