"use strict";

let fs = null;
let path = null;
try {
  fs = require("node:fs");
  path = require("node:path");
} catch {}

const CONDITIONS = [
  "bleed",
  "hex",
  "incinerate",
  "judgment",
  "poison",
  "root",
  "shock",
  "slow",
  "stagger",
  "stun",
];

const CONDITION_SET = new Set(CONDITIONS);

const NUMBER_WORDS = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

const attackCache = new Map();
const characterCache = new Map();
const tacticCache = new Map();
let tacticCardDataCache = null;

function getTacticCardData() {
  if (globalThis.__MCP_GAME_CARD_DATA__?.tactics) {
    return globalThis.__MCP_GAME_CARD_DATA__.tactics;
  }
  if (tacticCardDataCache) return tacticCardDataCache;
  try {
    if (
      typeof fs?.readFileSync !== "function" ||
      typeof path?.resolve !== "function"
    ) {
      tacticCardDataCache = {};
      return tacticCardDataCache;
    }
    const raw = fs.readFileSync(
      path.resolve(__dirname, "../game-card-data.js"),
      "utf8",
    );
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    const parsed = JSON.parse(raw.slice(start, end + 1));
    tacticCardDataCache = parsed && parsed.tactics ? parsed.tactics : {};
  } catch {
    tacticCardDataCache = {};
  }
  return tacticCardDataCache;
}

function clearCaches() {
  attackCache.clear();
  characterCache.clear();
  tacticCache.clear();
}

function normalizeText(text) {
  if (!text) return "";
  return String(text)
    .replace(/\|\\\|/g, " ")
    .replace(/\|~\s*/g, " ")
    .replace(/&!(\w+)&/g, "|!$1|")
    .replace(/&\*([^&]+)&/g, "|*$1|")
    .replace(/[‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\r?\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripMarkup(text) {
  return normalizeText(text)
    .replace(/\|§[a-z]+§([^|]+)\|/gi, "$1")
    .replace(/\|<[^>]+>([^|]+)\|/g, "$1")
    .replace(/\|\*([^|]+)\|/g, "$1")
    .replace(/\|!([a-z_]+)\|/gi, (_, tok) => {
      switch (tok.toLowerCase()) {
        case "movement_small":
        case "range_small":
          return "S";
        case "movement_medium":
        case "range_medium":
          return "M";
        case "movement_large":
        case "range_large":
          return "L";
        default:
          return tok.replace(/_/g, " ");
      }
    })
    .replace(/\s+/g, " ")
    .trim();
}

function parseNumberToken(token) {
  if (token == null) return null;
  const s = String(token).trim().toLowerCase();
  if (/^\d+$/.test(s)) return Number(s);
  if (Object.prototype.hasOwnProperty.call(NUMBER_WORDS, s)) {
    return NUMBER_WORDS[s];
  }
  return null;
}

function parseSpeed(text) {
  if (!text) return null;
  if (/\|!(?:movement|range)_large\|/i.test(text)) return "L";
  if (/\|!(?:movement|range)_medium\|/i.test(text)) return "M";
  if (/\|!(?:movement|range)_small\|/i.test(text)) return "S";
  if (/\bLarge\b/.test(text)) return "L";
  if (/\bMedium\b/.test(text)) return "M";
  if (/\bSmall\b/.test(text)) return "S";
  return null;
}

function parseDiceTrigger(stepText) {
  const colonIdx = stepText.indexOf(":");
  if (colonIdx === -1) return "";
  const prefix = stepText.slice(0, colonIdx);
  // Only treat as a die trigger prefix if it's short and precedes a rule header
  if (prefix.length > 90) return "";
  const faces = [];
  for (const m of prefix.matchAll(
    /\|!(critical|wild|hit|block|failure|blank)\|/gi,
  )) {
    faces.push(m[1].toLowerCase());
  }
  return faces.join(" ");
}

function extractConditions(text) {
  if (!text) return [];
  const found = [];
  const seen = new Set();
  for (const m of text.matchAll(/\|§([a-z]+)§[^|]+\|/gi)) {
    const c = m[1].toLowerCase();
    if (CONDITION_SET.has(c) && !seen.has(c)) {
      seen.add(c);
      found.push(c);
    }
  }
  const plain = stripMarkup(text);
  const re =
    /\b(bleed|hex|incinerate|judgment|poison|root|shock|slow|stagger|stun)\b/gi;
  for (const m of plain.matchAll(re)) {
    const c = m[1].toLowerCase();
    if (CONDITION_SET.has(c) && !seen.has(c)) {
      seen.add(c);
      found.push(c);
    }
  }
  return found;
}

function parseRangeValue(text) {
  if (!text) return null;
  const m = text.match(
    /(?:within\s+)?(?:\|!range\||Range)\s+(\d+|one|two|three|four|five)/i,
  );
  return m ? parseNumberToken(m[1]) : null;
}

function parseSizeLimit(text) {
  if (!text) return null;
  const m = text.match(
    /(?:\|!size\||Size)\s+(\d+|one|two|three|four|five)\s+or\s+less/i,
  );
  return m ? parseNumberToken(m[1]) : null;
}

function parsePowerCost(rawCost, body) {
  const s = rawCost == null ? "" : String(rawCost).trim();
  if (s === "100" || s.toUpperCase() === "X") {
    const maxMatch = body
      ? body.match(/(?:1\s*(?:to|-)\s*|up\s+to\s+)(\d+)\s*\|!power\|/i)
      : null;
    return {
      cost: 1,
      variableCost: true,
      ...(maxMatch ? { maxCost: Number(maxMatch[1]) } : {}),
    };
  }
  if (/^\d+$/.test(s)) {
    return { cost: Number(s), variableCost: false };
  }
  return { cost: 0, variableCost: false };
}

function parseDamageTypes(text) {
  const types = [];
  if (/\|!physical\|/i.test(text)) types.push("physical");
  if (/\|!energy\|/i.test(text)) types.push("energy");
  if (/\|!mystic\|/i.test(text)) types.push("mystic");
  return types;
}

function addMove(profile, timingKey, spec) {
  if (!profile[timingKey]) {
    profile[timingKey] = spec;
  } else if (Array.isArray(profile[timingKey])) {
    profile[timingKey].push(spec);
  } else {
    profile[timingKey] = [profile[timingKey], spec];
  }
}

function parseAttackMoveStep(step, trigger) {
  const plain = stripMarkup(step);
  // Skip follow-up attacks or AoE pushes (where multiple other characters are pushed/thrown)
  if (
    /\b(?:make an? (?:additional )?.*attack|additional .* attack)\b/i.test(
      plain,
    ) ||
    /\b(?:each\s+)?other\s+(?:enemy\s+)?characters?\s+within\s+[^.]*\b(?:Pushed|Thrown|Push|Throw)\b/i.test(
      plain,
    )
  ) {
    return null;
  }

  // Must mention one of the four displacement verbs in a movement context
  const hasThrow = /\bThrow(?:n|s)?\b/i.test(plain);
  const hasPush = /\bPush(?:ed|es)?\b/i.test(plain);
  const hasPlace = /\bPlace(?:d|s)?\b/i.test(plain);
  const hasAdvance = /\bAdvance(?:d|s)?\b/i.test(plain);

  if (!hasThrow && !hasPush && !hasPlace && !hasAdvance) return null;

  // Exclude conditional checks like "if this character was Placed" or "cannot be Pushed"
  if (
    /\bcannot be (?:Pushed|Thrown|Placed|Advanced)\b/i.test(plain) &&
    !/,\s*(?:this character )?(?:may )?(?:Push|Throw|Place|Advance)\b/i.test(
      plain,
    )
  ) {
    return null;
  }

  // Isolate the movement clause (after the colon if there is a header)
  const colonIdx = step.indexOf(":");
  const body = colonIdx !== -1 && colonIdx < 90 ? step.slice(colonIdx + 1) : step;
  const bodyPlain = stripMarkup(body);

  // Determine timing: before damage vs after resolved
  const isBefore = /\bBefore\s+(?:\|!damage\||damage)\s+is\s+dealt\b/i.test(
    body,
  );
  const isAfter =
    /\bAfter\s+(?:this|each|the|all)\s+attacks?\b/i.test(body) || !isBefore;
  const timingKey = isBefore ? "beforeMove" : isAfter ? "afterMove" : "afterMove";

  // Determine mode (prefer the verb that is actually an action command)
  let mode = null;
  if (
    /\b(?:may\s+|is\s+)?Throw(?:n)?\b/i.test(bodyPlain) &&
    parseSpeed(body)
  ) {
    mode = "throw";
  } else if (
    /\b(?:may\s+|is\s+)?Push(?:ed|es)?\b/i.test(bodyPlain) &&
    parseSpeed(body)
  ) {
    mode = "push";
  } else if (/\b(?:may\s+)?Place\b/i.test(bodyPlain)) {
    mode = "place";
  } else if (/\b(?:may\s+)?Advance(?:s)?\b/i.test(bodyPlain)) {
    mode = "advance";
  } else if (hasThrow) {
    mode = "throw";
  } else if (hasPush) {
    mode = "push";
  } else if (hasPlace) {
    mode = "place";
  } else if (hasAdvance) {
    mode = "advance";
  }
  if (!mode) return null;

  // Determine who moves
  let who = "defender";
  if (
    /\b(?:Place|Push|Throw)\s+this\s+character\b/i.test(bodyPlain) ||
    /\bthis\s+character\s+(?:may\s+)?(?:Advance|Advances|is\s+Thrown|is\s+Pushed|is\s+Placed)\b/i.test(
      bodyPlain,
    )
  ) {
    who = "actor";
  } else if (
    /\b(?:Advance|Push|Throw|Place)\s+(?:the\s+)?(?:defender|target\s+character|defending\s+character|it)\b/i.test(
      bodyPlain,
    ) ||
    /\b(?:defender|target\s+character)\s+(?:is\s+)?(?:Pushed|Thrown|Placed|Advanced)\b/i.test(
      bodyPlain,
    )
  ) {
    who = "defender";
  } else if (mode === "advance" || mode === "place") {
    who = "actor";
  }

  const spec = { mode, who };

  if (mode === "place") {
    const r = parseRangeValue(body);
    if (r == null) return null;
    spec.range = r;
    if (who === "actor" && /\bof\s+its\s+current\s+position\b/i.test(bodyPlain)) {
      spec.self = true;
    }
  } else {
    const speed = parseSpeed(body);
    if (speed) {
      spec.speed = speed;
    } else if (mode === "advance" && /\b(?:its\s+speed|defender's\s+speed)\b/i.test(bodyPlain)) {
      spec.targetSpeed = true;
    } else {
      return null;
    }
  }

  if (/\bAway\b/i.test(bodyPlain)) {
    spec.direction = "away";
  } else if (/\bToward\b/i.test(bodyPlain)) {
    spec.direction = "toward";
  }

  const limit = parseSizeLimit(body);
  if (limit != null) {
    spec.limit = limit;
  }

  if (trigger) {
    spec.on = trigger;
  } else if (
    /\bif\s+the\s+(?:defender|target\s+character)\s+(?:was|is)\s+Dazed\s+or\s+KO/i.test(
      bodyPlain,
    )
  ) {
    spec.on = "down";
  }

  if (/\bif\s+(?:it|this\s+attack)\s+dealt\s+(?:\|!damage\||damage\b)/i.test(body)) {
    spec.damageRequired = true;
  }

  // Mandatory unless "may" appears before the movement verb
  const isOptional =
    /\b(?:may|you\s+may)\s+(?:Push|Throw|Place|Advance)\b/i.test(bodyPlain) ||
    /\bthis\s+character\s+may\s+(?:Push|Throw|Place|Advance)\b/i.test(bodyPlain);
  if (!isOptional) {
    spec.required = true;
  }

  return { timingKey, spec };
}

/**
 * Parse a Jarvis-Protocol attack object into a game/combat.cjs-compatible profile.
 * Cached O(1) by step text signature.
 */
function parseAttackProfile(attack) {
  if (!attack || typeof attack !== "object") return {};
  const rawSteps = Array.isArray(attack.steps) ? attack.steps : [];
  const cacheKey =
    (attack.type || "") + "\0" + rawSteps.map((s) => String(s || "")).join("\n");
  if (attackCache.has(cacheKey)) {
    return attackCache.get(cacheKey);
  }

  const profile = {};
  const conditions = [];
  const beforeConditions = [];
  const selfConditions = [];

  let hasDamageBuilder = false;
  let hasNoDamageFallback = false;
  let hasOnDamageOneBuilder = false;
  let flatPowerGain = 0;

  for (const rawStep of rawSteps) {
    const step = normalizeText(rawStep);
    if (!step) continue;
    const plain = stripMarkup(step);
    const trigger = parseDiceTrigger(step);
    const colonIdx = step.indexOf(":");
    const header = colonIdx !== -1 && colonIdx < 90 ? step.slice(0, colonIdx) : "";
    const body = colonIdx !== -1 && colonIdx < 90 ? step.slice(colonIdx + 1) : step;
    const bodyPlain = stripMarkup(body);

    // 0. Attack damage type choice ("chooses whether this attack's type is |!physical| or |!energy|")
    if (
      /chooses?\s+(?:whether\s+this\s+attack's\s+type|this\s+attack's\s+type|a\s+type\s+for\s+this\s+attack)/i.test(
        plain,
      )
    ) {
      const types = parseDamageTypes(step);
      if (types.length > 1) profile.types = types;
    }

    // 1. Builder (power generation)
    if (
      /this\s+character\s+gains\s+\|!power\|\s+equal\s+to\s+(?:the\s+)?\|!damage\|\s+dealt/i.test(
        step,
      )
    ) {
      hasDamageBuilder = true;
    } else if (
      /if\s+(?:it|this\s+attack)\s+did\s+not\s+deal\s+\|!damage\|,?\s*this\s+character\s+gains\s+1\s+\|!power\|/i.test(
        step,
      )
    ) {
      hasNoDamageFallback = true;
    } else if (
      /if\s+(?:it|this\s+attack)\s+dealt\s+(?:at\s+least\s+1\s+)?\|!damage\|,?\s*this\s+character\s+gains\s+1\s+\|!power\|/i.test(
        step,
      )
    ) {
      hasOnDamageOneBuilder = true;
    } else if (
      !trigger &&
      !/(?:for\s+each|that\s+amount|if\s+a\s+die|defender\s+does\s+not)/i.test(
        step,
      ) &&
      /(?:After\s+(?:this|each|all)\s+attacks?.*resolved|Before\s+\|!damage\|\s+is\s+dealt),?\s*this\s+character\s+gains\s+(\d+|one|two|three)\s+\|!power\|/i.test(
        step,
      )
    ) {
      const m = step.match(
        /this\s+character\s+gains\s+(\d+|one|two|three)\s+\|!power\|/i,
      );
      const amt = m ? parseNumberToken(m[1]) : null;
      if (amt && amt > flatPowerGain) flatPowerGain = amt;
    }

    // 2. Defender gains no power from damage
    if (
      /(?:defender|target\s+character|defending\s+character)\s+does\s+not\s+gain\s+\|!power\|\s+for\s+\|!damage\|\s+dealt\s+by\s+this\s+attack/i.test(
        step,
      )
    ) {
      profile.noPower = true;
    }

    // 3. Pierce
    if (
      /\|\*Pierce\|/i.test(step) ||
      /Change\s+(?:1|one)\s+of\s+the\s+(?:defender|defending\s+character)'s\s+\|!critical\|,\s*\|!wild\|,?\s+or\s+\|!block\|\s+results\s+to\s+a\s+Blank/i.test(
        step,
      )
    ) {
      profile.pierce = !trigger || trigger === "wild" ? true : trigger;
    }

    // 4. Rapid Fire
    if (/\|\*Rapid\s+Fire\|/i.test(step)) {
      profile.rapidFire = true;
      profile.extra = "rapid";
      if (trigger) profile.rapidOn = trigger;
    }

    // 5. Flurry
    if (/\|\*Flurry(?:\s+of\s+[^|]+)?\|/i.test(step)) {
      profile.flurry = true;
      if (trigger) profile.flurryOn = trigger;
    }

    // 6. Explosive / Explosive Force
    if (/\|\*Explosive(?:\s+Force)?\|/i.test(step)) {
      profile.explosive = true;
      if (trigger && trigger !== "wild") profile.explosiveOn = trigger;
    }

    // 7. Ignore LOS (on the main attack, not only on a follow-up attack)
    if (
      !/(?:additional|follow-up)\s+.*attack.*ignores/i.test(plain) &&
      /(?:does\s+not\s+require\s+(?:\|\*)?LOS(?:\|)?|ignores\s+(?:range\s+and\s+)?(?:\|\*)?LOS(?:\|)?)/i.test(
        step,
      )
    ) {
      profile.ignoreSight = true;
    }

    // 8. Ignore Cover
    if (
      /(?:does\s+not\s+benefit\s+from\s+(?:\|\*)?Cover(?:\|)?|ignores\s+(?:\|\*)?Cover(?:\|)?)/i.test(
        step,
      )
    ) {
      profile.ignoreCover = true;
    }

    // 9. Ignore defense criticals / lockDefense / fixedPool
    if (
      /defender\s+does\s+not\s+add\s+\|!critical\|\s+results\s+in\s+its\s+defense\s+roll/i.test(
        step,
      )
    ) {
      profile.ignoreDefenseCritical = true;
    }
    if (
      /defender\s+cannot\s+(?:add\s+additional\s+dice\s+to\s+its\s+defense\s+roll|modify\s+its\s+defense\s+dice)/i.test(
        step,
      )
    ) {
      profile.lockDefense = true;
    }
    if (
      /(?:attacker|attacking\s+character|this\s+character)\s+cannot\s+(?:add\s+additional\s+dice|modify|reroll)|(?:attack\s+)?dice\s+cannot\s+be\s+modified|cannot\s+add\s+additional\s+dice\s+to\s+(?:this|its)\s+attack/i.test(
        plain,
      )
    ) {
      profile.fixedPool = true;
    }

    // 10. Drain / Sap Power
    if (/\|\*Sap\s+Power\|/i.test(step)) {
      profile.drain = "sap";
    } else if (
      /(?:defender|target\s+character|defending\s+character)\s+loses\s+(\d+|one|two|three)\s+\|!power\|\s+for\s+each\s+\|!wild\|/i.test(
        step,
      )
    ) {
      if (/this\s+character\s+gains\s+that\s+amount/i.test(step)) {
        profile.drain = "sap";
      } else {
        profile.drain = "each";
      }
    } else if (
      /for\s+each\s+\|!wild\|\s+in\s+the\s+attack\s+roll,?\s*(?:the\s+)?(?:defender|target\s+character)\s+loses\s+1\s+\|!power\|/i.test(
        step,
      )
    ) {
      profile.drain = "each";
    } else if (
      /(?:defender|target\s+character|defending\s+character)\s+loses\s+(\d+|one|two|three)\s+\|!power\|/i.test(
        step,
      ) &&
      !/for\s+each\s+\|!damage\|/i.test(step)
    ) {
      const m = step.match(
        /(?:defender|target\s+character|defending\s+character)\s+loses\s+(\d+|one|two|three)\s+\|!power\|/i,
      );
      const amt = m ? parseNumberToken(m[1]) : 1;
      profile.drain = trigger === "wild" && amt === 1 ? "wild" : amt;
    }

    // 11. Self Heal
    const healMatch =
      step.match(
        /this\s+character\s+removes?\s+(?:up\s+to\s+)?(\d+|one|two|three|four)\s+\|!damage\|/i,
      ) ||
      step.match(
        /removes?\s+(?:up\s+to\s+)?(\d+|one|two|three|four)\s+\|!damage\|\s+from\s+(?:this\s+character|itself)/i,
      );
    if (healMatch) {
      const amt = parseNumberToken(healMatch[1]);
      if (amt) {
        if (/for\s+each\s+(?:1\s+)?\|!damage\|\s+(?:dealt|inflicted)/i.test(step)) {
          profile.healOnDamage = amt;
          profile.healPerDamage = true;
        } else if (
          /if\s+(?:it|this\s+attack)\s+dealt\s+(?:\|!damage\||damage\b)/i.test(
            step,
          )
        ) {
          profile.healOnDamage = amt;
        } else if (!/for\s+each/i.test(step)) {
          profile.heal = amt;
        }
      }
    }

    // 12. Conditions (defender before/after, and self)
    if (/\|§[a-z]+§|special\s+condition/i.test(step)) {
      const isBeforeCond = /\bBefore\s+(?:\|!damage\||damage\b)\s+is\s+dealt\b/i.test(
        body,
      );
      const isDamageCond = /\bif\s+(?:it|this\s+attack)\s+dealt\s+(?:\|!damage\||damage\b)/i.test(
        body,
      );
      const condTrigger = trigger || (isDamageCond ? "damage" : "");

      // Self-inflicted condition
      const selfGainMatch = body.match(
        /this\s+character\s+gains\s+(?:the\s+)?([^.]+?)\s+special\s+conditions?/i,
      );
      if (selfGainMatch) {
        for (const c of extractConditions(selfGainMatch[1])) {
          selfConditions.push([condTrigger, c]);
        }
      }

      // Defender condition choice listed after a colon ("gains 1 of the following special conditions: Bleed, Poison...")
      const defChoiceColonMatch = body.match(
        /(?:defender|target\s+character|defending\s+character)\s+gains\s+(?:1|one)\s+of\s+the\s+following\s+special\s+conditions?\s*:\s*([^.]+)/i,
      );
      if (defChoiceColonMatch) {
        const foundConds = extractConditions(defChoiceColonMatch[1]);
        if (foundConds.length > 0) {
          profile.conditionChoice = foundConds;
          if (condTrigger) profile.conditionTrigger = condTrigger;
        }
      } else {
        // Defender condition(s)
        const defGainMatch = body.match(
          /(?:defender|target\s+character|defending\s+character)\s+gains\s+([^.]+?)\s+special\s+conditions?/i,
        );
        if (defGainMatch) {
          const clause = defGainMatch[1];
          const foundConds = extractConditions(clause);
          if (
            foundConds.length > 1 &&
            /\b(?:either|one\s+of\s+the\s+following|\bor\b)\b/i.test(clause)
          ) {
            profile.conditionChoice = foundConds;
            if (condTrigger) profile.conditionTrigger = condTrigger;
          } else {
            for (const c of foundConds) {
              if (isBeforeCond) beforeConditions.push([condTrigger, c]);
              else conditions.push([condTrigger, c]);
            }
          }
        }
      }
    }

    // 13. Movement (beforeMove / afterMove)
    if (!/\|\*Explosive\s+Force\|/i.test(header)) {
      const parsedMove = parseAttackMoveStep(step, trigger);
      if (parsedMove) {
        addMove(profile, parsedMove.timingKey, parsedMove.spec);
      }
    }
  }

  // Finalize builder
  if (hasDamageBuilder && hasNoDamageFallback) {
    profile.builder = "at-least-one";
  } else if (hasDamageBuilder) {
    profile.builder = "damage";
  } else if (hasOnDamageOneBuilder) {
    profile.builder = "at-least-one";
  } else if (flatPowerGain > 0) {
    profile.builder = flatPowerGain;
  }

  if (conditions.length) profile.conditions = conditions;
  if (beforeConditions.length) profile.before = beforeConditions;
  if (selfConditions.length) profile.selfConditions = selfConditions;

  attackCache.set(cacheKey, profile);
  return profile;
}

// ============================================================================
// Character Rules Parser
// ============================================================================

function parseKeywordListString(nameStr, kwState) {
  // Split top-level commas (not inside [...])
  const parts = [];
  let depth = 0;
  let current = "";
  for (const ch of nameStr) {
    if (ch === "[") depth++;
    else if (ch === "]") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());

  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (/^Flight$/i.test(part)) {
      kwState.flight = true;
      kwState.listSet.add("Flight");
    } else if (/^Wall\s*crawler$/i.test(part)) {
      kwState.wallCrawler = true;
      kwState.listSet.add("Wall Crawler");
    } else if (/^Stealth$/i.test(part)) {
      kwState.stealth = true;
      kwState.listSet.add("Stealth");
    } else if (/^Peerless$/i.test(part)) {
      kwState.peerless = true;
      kwState.listSet.add("Peerless");
    } else if (/^Reserve$/i.test(part)) {
      kwState.reserve = true;
      kwState.listSet.add("Reserve");
    } else {
      const hf = part.match(/^Healing\s+Factor\s*\[\s*(\d+)\s*\]$/i);
      if (hf) {
        kwState.healingFactor = Math.max(kwState.healingFactor, Number(hf[1]));
        kwState.listSet.add("Healing Factor");
        continue;
      }
      const imm = part.match(/^Immun(?:ity|e)\s*\[\s*([^\]]+)\s*\]$/i);
      if (imm) {
        kwState.listSet.add("Immunity");
        const items = imm[1].split(",").map((x) => x.trim());
        for (const item of items) {
          if (/^Special\s+Conditions$/i.test(item)) {
            for (const c of CONDITIONS) kwState.immunitySet.add(c);
          } else {
            const lc = item.toLowerCase();
            if (CONDITION_SET.has(lc)) kwState.immunitySet.add(lc);
          }
        }
        continue;
      }
      const gem = part.match(/^Gem\s+Bearer\s*\[\s*([^\]]+)\s*\]$/i);
      if (gem) {
        kwState.listSet.add("Gem Bearer");
        for (const g of gem[1].split(",").map((x) => x.trim()).filter(Boolean)) {
          kwState.gemSet.add(g);
        }
        continue;
      }
      const grunts = part.match(/^Grunts\s*\[\s*([^\]]+)\s*\]$/i);
      if (grunts) {
        kwState.listSet.add("Grunts");
        kwState.gruntSet.add(grunts[1].trim());
        continue;
      }
    }
  }
}

function parseActivePower(sp) {
  const name = sp.name || "";
  const body = normalizeText(sp.body);
  const plain = stripMarkup(body);
  const costInfo = parsePowerCost(sp.powerCost, body);

  const oncePerTurn =
    /once\s+per\s+turn|only\s+once\s+per\s+round/i.test(plain);
  const actionCost =
    /\|\*Action\|\s*:|\bAction\s*:|spend\s+an\s+action/i.test(body);

  const base = {
    name,
    cost: costInfo.cost,
    ...(costInfo.variableCost ? { variableCost: true } : {}),
    ...(costInfo.maxCost != null ? { maxCost: costInfo.maxCost } : {}),
    oncePerTurn,
    actionCost,
  };

  // 1. Transform (secondStatCard / second form)
  if (/\btransforms?\s+into\b/i.test(plain)) {
    const isNormal = /\(Normal\)/i.test(plain);
    return {
      ...base,
      kind: "transform",
      targetForm: isNormal ? 0 : 1,
    };
  }

  // 2. Charge / Hit and Run (action sequence)
  if (
    /makes?\s+a\s+move\s+action\s+followed\s+by\s+(?:an?\s+|[^.]+\s+)attack/i.test(
      plain,
    )
  ) {
    return {
      ...base,
      kind: "advance",
      who: "self",
      speed: null,
      charge: true,
    };
  }
  if (
    /makes?\s+an\s+attack\s+action\s+(?:immediately\s+)?followed\s+(?:immediately\s+)?by\s+a\s+move\s+action/i.test(
      plain,
    )
  ) {
    return {
      ...base,
      kind: "advance",
      who: "self",
      speed: null,
      hitAndRun: true,
    };
  }

  // 3. Throw terrain and/or character (including self-throw like Pounce / Have at Thee!)
  if (/\bThrow(?:n|s)?\b/i.test(plain) && parseSpeed(body)) {
    const speed = parseSpeed(body);
    const range = parseRangeValue(body) ?? 2;
    const size = parseSizeLimit(body) ?? (costInfo.maxCost || 4);
    const mentionsTerrain = /\bterrain\s+feature\b/i.test(plain);
    const mentionsEnemy = /\benemy\s+character\b/i.test(plain);
    const mentionsAlly = /\ballied\s+character\b/i.test(plain);
    const mentionsOther = /\banother\s+character\b/i.test(plain);

    if (
      /\b(?:Throw\s+this\s+character|Throws?\s+itself|this\s+character\s+is\s+Thrown)\b/i.test(
        plain,
      )
    ) {
      return {
        ...base,
        kind: "advance",
        who: "self",
        speed,
      };
    }
    if (mentionsTerrain && !mentionsEnemy && !mentionsAlly && !mentionsOther) {
      return {
        ...base,
        kind: "throw-terrain",
        size,
        range,
        speed,
      };
    }
    if (mentionsEnemy || mentionsAlly || mentionsOther) {
      return {
        ...base,
        kind: "throw-character",
        size,
        range,
        speed,
        enemy: mentionsEnemy || mentionsOther,
        ally: mentionsAlly || mentionsOther,
        ...(mentionsTerrain ? { terrain: true } : {}),
      };
    }
  }

  // 4. Push
  if (/\bPush(?:ed|es)?\b/i.test(plain) && parseSpeed(body)) {
    const speed = parseSpeed(body);
    const range = parseRangeValue(body) ?? 3;
    const size = parseSizeLimit(body) ?? 4;
    const direction = /\bAway\b/i.test(plain)
      ? "away"
      : /\bToward\b/i.test(plain)
        ? "toward"
        : "any";
    const mentionsAlly = /\ballied\s+character\b/i.test(plain);
    const mentionsEnemy =
      /\benemy\s+character\b/i.test(plain) || !mentionsAlly;
    return {
      ...base,
      kind: "push",
      size,
      range,
      speed,
      direction,
      enemy: mentionsEnemy,
      ally: mentionsAlly,
    };
  }

  // 5. Place (self, ally, enemy, or any character — case-insensitive & "Place it")
  const isTokenOrSummonPlace =
    /\bPlace\s+(?:a|an)\s+(?:[^.]*token|\|\*)/i.test(body) ||
    /\bPlace\s+it\s+in\s+play\b/i.test(plain);
  if (
    !isTokenOrSummonPlace &&
    (/\bPlace\s+(?:this\s+character|the\s+chosen\s+character|that\s+character|an?\s+(?:allied|enemy)\s+character|it)\b/i.test(
      plain,
    ) ||
      /\bthis\s+character[^.]*?\bis\s+Placed\s+within\b/i.test(plain))
  ) {
    let who = "self";
    let includeSelf = false;
    if (
      /Choose\s+this\s+character\s+or\s+(?:another|a)\s+character\b/i.test(plain)
    ) {
      who = "any";
      includeSelf = true;
    } else if (
      /Choose\s+this\s+character\s+or\s+another\s+allied\s+character/i.test(
        plain,
      )
    ) {
      who = "ally";
      includeSelf = true;
    } else if (/Choose\s+(?:another|an)\s+allied\s+character/i.test(plain)) {
      who = "ally";
    } else if (/Choose\s+an\s+enemy\s+character/i.test(plain)) {
      who = "enemy";
    }
    const ranges = [...body.matchAll(/\|!range\|\s*(\d+|X)/gi)].map((m) =>
      m[1].toUpperCase() === "X" ? "X" : Number(m[1]),
    );
    let targetRange;
    let placeRange;
    if (who !== "self" && ranges.length >= 2) {
      targetRange = ranges[0];
      placeRange = ranges[1];
    } else if (
      who === "self" &&
      /\bis\s+Placed\s+within\s+\|!range\|\s*(\d+)/i.test(body)
    ) {
      const pm = body.match(/\bis\s+Placed\s+within\s+\|!range\|\s*(\d+)/i);
      placeRange = Number(pm[1]);
    } else {
      placeRange = ranges[0] ?? (costInfo.variableCost ? "X" : 2);
    }
    return {
      ...base,
      kind: "place",
      who,
      range: placeRange,
      ...(includeSelf ? { includeSelf: true } : {}),
      ...(targetRange != null ? { targetRange } : {}),
    };
  }

  // 6. Advance (self or ally, including "makes a Move action")
  if (
    (/\bAdvances?\b/i.test(plain) && parseSpeed(body)) ||
    /\bmakes?\s+a\s+Move\s+action\b/i.test(plain)
  ) {
    const speed = parseSpeed(body);
    const isAlly =
      /Choose\s+(?:this\s+character\s+or\s+)?(?:another\s+)?allied\s+character/i.test(
        plain,
      ) || /each\s+(?:other\s+)?allied\s+character/i.test(plain);
    return {
      ...base,
      kind: "advance",
      who: isAlly ? "ally" : "self",
      speed,
    };
  }

  // 7. Shake (pure condition removal / Shake action without damage heal)
  const healMatch = body.match(
    /removes?\s+(?:up\s+to\s+)?(\d+|one|two|three|four|five)\s+\|!damage\|/i,
  );
  const healVarMatch =
    !healMatch &&
    /removes?\s+\|!damage\|\s+from\s+(?:itself|this\s+character)/i.test(body);
  if (
    !healMatch &&
    !healVarMatch &&
    (/(?:makes?|performs?)\s+a\s+Shake\s+action/i.test(plain) ||
      /removes?\s+(?:1|one|all|\d+)\s+special\s+conditions?\s+from\s+this\s+character/i.test(
        plain,
      ))
  ) {
    return {
      ...base,
      kind: "shake",
      selfOnly: !/allied\s+character/i.test(plain),
    };
  }

  // 8. Heal (remove damage / combined heal + shake)
  if (healMatch || healVarMatch) {
    const amount = healMatch ? parseNumberToken(healMatch[1]) : 2;
    const range = parseRangeValue(body) ?? 0;
    const selfOnly =
      !/allied\s+character/i.test(plain) &&
      (/from\s+(?:this\s+character|itself)/i.test(plain) ||
        /this\s+character\s+(?:removes?|immediately\s+(?:makes?|performs?)\s+a\s+Shake)/i.test(
          plain,
        ));
    const removeCondition =
      /removes?\s+(?:1|one|all|\d+)\s+special\s+condition|Shake\s+action/i.test(
        plain,
      );
    return {
      ...base,
      kind: "heal",
      amount: amount || 0,
      range: selfOnly ? 0 : range,
      selfOnly,
      ...(removeCondition ? { removeCondition: true } : {}),
    };
  }

  // 9. Steal / Move / Drop Objective token
  if (
    /Move\s+(?:1|one)\s+(?:objective|Asset|Civilian)(?:\s+or\s+(?:Asset|Civilian))?\s+tokens?/i.test(
      plain,
    ) ||
    /chosen\s+character\s+drops\s+(?:1|one|all)\s+(?:Asset|Civilian|objective)\s+tokens?/i.test(
      plain,
    )
  ) {
    const dropOnly = /\bdrops\s+(?:1|one|all)\s+(?:Asset|Civilian|objective)/i.test(
      plain,
    );
    const range = parseRangeValue(body) ?? (dropOnly ? 2 : 1);
    const toAlly = /to\s+another\s+allied\s+character/i.test(plain);
    const from = /enemy\s+character/i.test(plain)
      ? "enemy"
      : /allied\s+character/i.test(plain) && !toAlly
        ? "ally"
        : "self";
    return {
      ...base,
      kind: "steal-objective",
      range,
      from,
      to: toAlly ? "ally" : "self",
      ...(dropOnly ? { dropOnly: true } : {}),
    };
  }

  // 10. Boost Attack (add dice to next attack / next attack action / ally aura)
  const boostDiceMatch =
    plain.match(
      /add(?:s)?\s+(\d+|one|two|three|four|five)\s+(?:additional\s+)?di(?:e|ce)\s+to\s+(?:its\s+|the\s+)?attack(?:\s+and\s+defense)?\s+rolls?/i,
    ) ||
    plain.match(
      /rolls?\s+(\d+|one|two|three|four|five)\s+additional\s+attack\s+di(?:e|ce)/i,
    );
  const boostDynamic =
    !boostDiceMatch &&
    /add(?:s)?\s+dice\s+to\s+(?:its\s+|the\s+)?attack\s+roll\s+equal\s+to/i.test(
      plain,
    );
  const boostCoverSight =
    !boostDiceMatch &&
    !boostDynamic &&
    /ignores\s+(?:\|\*)?LOS\|?[^.]*does\s+not\s+benefit\s+from\s+(?:\|\*)?Cover\|?/i.test(
      body,
    );
  const boostModifyHit =
    !boostDiceMatch &&
    !boostDynamic &&
    !boostCoverSight &&
    /During\s+the\s+next\s+attack[^.]*change\s+(\d+|one|two)\s+die\s+to\s+a\s+\|!hit\|/i.test(
      body,
    );
  if (boostDiceMatch || boostDynamic || boostCoverSight || boostModifyHit) {
    const dice = boostDiceMatch
      ? parseNumberToken(boostDiceMatch[1]) || 2
      : boostDynamic
        ? 2
        : boostModifyHit
          ? 1
          : 0;
    const fullAction = /next\s+attack\s+action/i.test(plain);
    const alsoDefense = /attack\s+and\s+defense\s+rolls?/i.test(plain);
    const targetEnemyAura =
      /Choose\s+an\s+enemy\s+character\.\s+Allied\s+characters\s+roll/i.test(
        plain,
      );
    return {
      ...base,
      kind: "boost-attack",
      dice,
      ...(fullAction ? { fullAction: true } : {}),
      ...(alsoDefense ? { alsoDefense: true } : {}),
      ...(targetEnemyAura ? { targetEnemyAura: true } : {}),
      ...(boostCoverSight ? { ignoreSight: true, ignoreCover: true } : {}),
      ...(boostDynamic ? { dynamic: true } : {}),
    };
  }

  // 11. Reroll Attack (active turn buff)
  const rerollAtkMatch = plain.match(
    /re-?roll\s+(?:up\s+to\s+)?(\d+|one|two|three|four|five|any\s+number\s+of|all)\s+(?:of\s+)?(?:its\s+)?attack\s+di(?:e|ce)/i,
  );
  if (rerollAtkMatch) {
    const tok = rerollAtkMatch[1].toLowerCase();
    const count =
      tok === "all" || tok.startsWith("any")
        ? 99
        : parseNumberToken(tok) || 2;
    return {
      ...base,
      kind: "reroll-attack",
      count,
    };
  }

  // 12. Extra Attack (perform an attack via active superpower)
  if (
    /this\s+character\s+(?:may\s+)?(?:immediately\s+)?(?:perform|make)s?\s+an?\s+(?:[^.]*\s+)?attack/i.test(
      plain,
    )
  ) {
    const range = parseRangeValue(body);
    return {
      ...base,
      kind: "extra-attack",
      zeroCostOnly: /cost\s+of\s+0/i.test(plain),
      ...(range != null ? { range } : {}),
    };
  }

  // 13. Damage / Condition AoE or Targeted
  const dmgMatch =
    body.match(
      /suffers?\s+(\d+|one|two|three|four)\s+\|!damage\|/i,
    ) ||
    body.match(
      /deal\s+(\d+|one|two|three|four)\s+\|!damage\|/i,
    );
  const powerDrainMatch = body.match(
    /loses?\s+(\d+|one|two|three|four)\s+\|!power\|/i,
  );
  const conds = extractConditions(body);
  const appliesCondition =
    conds.length > 0 &&
    /\bgains?\s+(?:the\s+)?[^.]*special\s+condition/i.test(plain);
  const allInRange =
    /\b(?:each|all)\s+(?:other\s+)?(?:enemy\s+)?characters?\s+within\b/i.test(
      plain,
    ) || /\bother\s+characters?\s+within\b/i.test(plain);

  if (appliesCondition) {
    const range = parseRangeValue(body) ?? 2;
    const dmgAmt = dmgMatch ? parseNumberToken(dmgMatch[1]) : null;
    const drainAmt = powerDrainMatch ? parseNumberToken(powerDrainMatch[1]) : null;
    return {
      ...base,
      kind: "condition",
      condition: conds[0],
      ...(conds.length > 1 ? { conditions: conds } : {}),
      range,
      ...(dmgAmt ? { damage: dmgAmt } : {}),
      ...(drainAmt ? { powerDrain: drainAmt } : {}),
      ...(allInRange ? { allInRange: true } : {}),
    };
  }

  if (
    dmgMatch &&
    /(?:enemy|chosen|other)\s+character/i.test(plain) &&
    !/this\s+character\s+suffers/i.test(plain.slice(0, plain.indexOf("suffer") + 10))
  ) {
    const amount = parseNumberToken(dmgMatch[1]);
    const range = parseRangeValue(body) ?? 2;
    const drainAmt = powerDrainMatch ? parseNumberToken(powerDrainMatch[1]) : null;
    return {
      ...base,
      kind: "damage",
      amount,
      range,
      ...(allInRange ? { allInRange: true } : {}),
      ...(drainAmt ? { powerDrain: drainAmt } : {}),
    };
  }

  // 14. Drain Power (targeted enemy power loss)
  if (powerDrainMatch && /(?:enemy|chosen)\s+character/i.test(plain)) {
    const amount = parseNumberToken(powerDrainMatch[1]) || 1;
    const range = parseRangeValue(body) ?? 3;
    return {
      ...base,
      kind: "drain-power",
      amount,
      range,
    };
  }

  // 15. Gain Power
  const gainPowerMatch = body.match(
    /gains?\s+(\d+|one|two|three|four)\s+\|!power\|/i,
  );
  if (gainPowerMatch && !/loses?\s+\d+\s+\|!power\|/i.test(body)) {
    const amount = parseNumberToken(gainPowerMatch[1]);
    const range = parseRangeValue(body);
    const selfOnly =
      !/allied\s+character/i.test(plain) &&
      /this\s+character\s+gains/i.test(plain);
    return {
      ...base,
      kind: "gain-power",
      amount,
      ...(range != null ? { range } : {}),
      selfOnly,
    };
  }

  // 16. Generic fallback (preserves cost, oncePerTurn, actionCost, summary)
  return {
    ...base,
    kind: "generic",
    summary: plain.slice(0, 180),
  };
}

function parseReactivePower(sp) {
  const name = sp.name || "";
  const body = normalizeText(sp.body);
  const plain = stripMarkup(body);
  const costInfo = parsePowerCost(sp.powerCost, body);

  const base = {
    name,
    cost: costInfo.cost,
    ...(costInfo.variableCost ? { variableCost: true } : {}),
    ...(costInfo.maxCost != null ? { maxCost: costInfo.maxCost } : {}),
  };

  // 1. Bodyguard (becomes the target of the attack)
  if (/become(?:s)?\s+the\s+(?:new\s+)?target\s+of\s+the\s+attack/i.test(plain)) {
    const range = parseRangeValue(body) ?? 2;
    return {
      ...base,
      kind: "bodyguard",
      range,
    };
  }

  // 2. Add defense dice (self or ally within range)
  const addDefMatch = body.match(
    /add(?:s)?\s+(\d+|one|two|three|four|five)\s+(?:additional\s+)?di(?:e|ce)\s+to\s+(?:(?:this|that|the\s+target|the\s+defending|the\s+allied)\s+character's\s+|the\s+defender's\s+|its\s+|their\s+|the\s+)?defense/i,
  );
  if (addDefMatch) {
    const dice = parseNumberToken(addDefMatch[1]);
    const types = parseDamageTypes(body);
    const hasAllyTarget =
      /(?:another|an)\s+allied\s+character\s+within/i.test(plain);
    const allyRange = hasAllyTarget ? (parseRangeValue(body) ?? 3) : null;
    const canSelf = !/^When\s+another\s+allied\s+character/i.test(plain);
    const oncePerTurn = /once\s+per\s+turn/i.test(plain);
    return {
      ...base,
      kind: "add-defense",
      dice,
      types: types.length ? types : ["physical", "energy", "mystic"],
      ...(allyRange != null ? { allyRange, canSelf } : {}),
      ...(oncePerTurn ? { oncePerTurn: true } : {}),
    };
  }

  // 3. Fixed defense + counter ("Martial Prowess" / "Quick Draw" / "Coiled Serpent")
  const fixedDefMatch = plain.match(
    /Instead\s+of\s+rolling\s+dice\s+equal\s+to\s+its\s+Defense,?\s+it\s+rolls\s+(\d+|one|two|three|four|five|six)\s+defense\s+dice/i,
  );
  if (fixedDefMatch) {
    const dice = parseNumberToken(fixedDefMatch[1]) || 5;
    const dmgM = body.match(/attacker\s+suffers\s+(\d+|one|two|three)\s+\|!damage\|/i);
    return {
      ...base,
      kind: "fixed-defense",
      dice,
      counterDamage: dmgM ? parseNumberToken(dmgM[1]) || 2 : 2,
      range: parseRangeValue(body) ?? 2,
      farRange: /not\s+within/i.test(plain),
    };
  }

  // 4. Reduce damage
  const redMatch = body.match(
    /reduce(?:s)?\s+the\s+amount\s+(?:of\s+\|!damage\|\s+)?suffered\s+by\s+(\d+|one|two|three|four)/i,
  );
  if (redMatch) {
    const amount = parseNumberToken(redMatch[1]);
    const minMatch = plain.match(/to\s+a\s+minimum\s+of\s+(\d+)/i);
    const min = minMatch ? Number(minMatch[1]) : 0;
    return {
      ...base,
      kind: "reduce-damage",
      amount,
      min,
    };
  }

  // 5. Prevent movement (Polarity Shielding, Shield Mind, Built to Take It, Burning Resolve, Supreme Control)
  if (
    /(?:this\s+character|the\s+allied\s+character|that\s+character)\s+is\s+not\s+(?:Advanced|Placed|Pushed|Thrown)/i.test(
      plain,
    )
  ) {
    const modes = [];
    if (/\bAdvanced\b/i.test(plain)) modes.push("advance");
    if (/\bPlaced\b/i.test(plain)) modes.push("place");
    if (/\bPushed\b/i.test(plain)) modes.push("push");
    if (/\bThrown\b/i.test(plain)) modes.push("throw");
    const hasAlly = /allied\s+character/i.test(plain);
    const allyRange = hasAlly ? (parseRangeValue(body) ?? 3) : null;
    const canSelf = !/^When\s+another\s+allied\s+character/i.test(plain);
    return {
      ...base,
      kind: "prevent-move",
      modes: modes.length ? modes : ["push", "throw"],
      ...(allyRange != null ? { allyRange, canSelf } : {}),
    };
  }

  // 6. Add attack dice (reactive pool boost, e.g. Energy Boost, Death's Decree, Ferocity, Talons)
  const addAtkMatch = plain.match(
    /add(?:s)?\s+(\d+|one|two|three|four|five)\s+(?:additional\s+)?di(?:e|ce)\s+to\s+(?:its\s+|the\s+)?attack\s+roll/i,
  );
  if (addAtkMatch && !/Dazes?\s+or\s+KO/i.test(plain)) {
    const dice = parseNumberToken(addAtkMatch[1]) || 1;
    const hasAlly = /allied\s+character/i.test(plain);
    const allyRange = hasAlly ? (parseRangeValue(body) ?? 4) : null;
    const canSelf = !/^When\s+another\s+allied\s+character/i.test(plain);
    const oncePerTurn = /once\s+per\s+turn/i.test(plain);
    return {
      ...base,
      kind: "add-attack",
      dice,
      ...(allyRange != null ? { allyRange, canSelf } : {}),
      ...(oncePerTurn ? { oncePerTurn: true } : {}),
    };
  }

  // 7. Reroll defense (own defense/dodge dice)
  if (
    /re-?roll/i.test(plain) &&
    /defend|defense|dodge/i.test(plain) &&
    !/opposing\s+defense/i.test(plain) &&
    !/attacker's|attacking\s+character's|in\s+the\s+attack\s+roll/i.test(plain)
  ) {
    let count = 1;
    if (/any\s+number\s+of/i.test(plain)) {
      count = 99;
    } else if (costInfo.variableCost && costInfo.maxCost) {
      count = costInfo.maxCost;
    } else {
      const rm = plain.match(
        /re-?rolls?\s+(?:up\s+to\s+)?(\d+|one|two|three|four|five|all)\b/i,
      );
      if (rm) {
        count = rm[1].toLowerCase() === "all" ? 99 : parseNumberToken(rm[1]) || 1;
      }
    }
    return {
      ...base,
      kind: "reroll-defense",
      count,
      ...(plain.match(/including\s+failure/i) ? { includeFailures: true } : {}),
    };
  }

  // 8. Reroll opponent dice (Witty Banter, Disruption Field, Distracting Illusions, Madness, Telepathic Suggestion)
  if (
    /re-?rolls?/i.test(plain) &&
    /(?:attacker's|attacking\s+character's|opposing\s+defense|in\s+the\s+attack\s+roll)/i.test(
      plain,
    )
  ) {
    const rm = plain.match(
      /re-?rolls?\s+(?:up\s+to\s+)?(\d+|one|two|three|four|five|any\s+number\s+of|all)\b/i,
    );
    const tok = rm ? rm[1].toLowerCase() : "1";
    const count =
      tok === "all" || tok.startsWith("any")
        ? 99
        : parseNumberToken(tok) || 1;
    return {
      ...base,
      kind: "reroll-opponent",
      count,
      roll: /opposing\s+defense/i.test(plain) ? "defense" : "attack",
      range: parseRangeValue(body) ?? 3,
      ...(/once\s+per\s+turn/i.test(plain) ? { oncePerTurn: true } : {}),
    };
  }

  // 9. Reroll attack (own or ally attack dice, e.g. Prowler, Steve Rogers, J.A.R.V.I.S., MODOK SS)
  if (/re-?rolls?/i.test(plain) && /\battack\b/i.test(plain)) {
    let count = 1;
    if (/any\s+number\s+of|\ball\s+of\s+its\s+attack/i.test(plain)) {
      count = 99;
    } else if (costInfo.variableCost && costInfo.maxCost) {
      count = costInfo.maxCost;
    } else {
      const rm = plain.match(
        /re-?rolls?\s+(?:up\s+to\s+)?(\d+|one|two|three|four|five|all)\b/i,
      );
      if (rm) {
        count = rm[1].toLowerCase() === "all" ? 99 : parseNumberToken(rm[1]) || 1;
      }
    }
    const hasAlly = /another\s+allied\s+character/i.test(plain);
    return {
      ...base,
      kind: "reroll-attack",
      count,
      ...(/including\s+failure/i.test(plain) ? { includeFailures: true } : {}),
      ...(hasAlly ? { allyRange: parseRangeValue(body) ?? 4 } : {}),
    };
  }

  // 10. Counter-Push / Counter-Throw (Push/Throw attacker or defender when targeted, after attack, or on enemy move)
  if (
    (/\b(?:Push|Pushed|Throw|Thrown)\b/i.test(plain) && parseSpeed(body)) &&
    !/(?:this\s+character\s+is\s+Pushed|Pushes\s+or\s+Throws\s+this\s+character)/i.test(
      plain,
    )
  ) {
    const timing =
      /targeted\s+by\s+an\s+attack|targets\s+[^.]*with\s+an\s+attack/i.test(plain)
        ? "targeted"
        : /ends?\s+(?:its|an)\s+(?:Activation|Advance|movement)/i.test(plain)
          ? "on-move"
          : /begins?\s+a\s+move\s+action/i.test(plain)
            ? "move-escort"
            : /When\s+this\s+character\s+makes\s+an?/i.test(plain)
              ? "on-attack"
              : "after-attack";
    const mode = /\bThrow(?:n|s)?\b/i.test(plain) ? "throw" : "push";
    const direction = /\bAway\b/i.test(plain)
      ? "away"
      : /\bToward\b/i.test(plain)
        ? "toward"
        : "any";
    const targetWho = /Push\s+the\s+defender/i.test(plain)
      ? "defender"
      : "attacker";
    const noDamageOnly =
      /did\s+not\s+suffer\s+(?:\|!damage\||damage)|suffered?\s+no\s+(?:\|!damage\||damage)/i.test(
        plain,
      );
    const conds = extractConditions(body);
    const cond =
      conds.length && /gains?\s+(?:the\s+)?[^.]*special\s+condition/i.test(plain)
        ? conds[0]
        : null;
    return {
      ...base,
      kind: "counter-push",
      timing,
      mode,
      speed: parseSpeed(body),
      direction,
      range: parseRangeValue(body) ?? 3,
      targetWho,
      ...(noDamageOnly ? { noDamageOnly: true } : {}),
      ...(cond ? { condition: cond } : {}),
    };
  }

  // 11. Counter-damage / Counter-advance / Counter-attack
  if (
    /After\s+(?:an\s+)?attack\s+(?:targeting|against|made\s+by)\s+[^.]*is\s+resolved/i.test(
      plain,
    ) ||
    /When\s+this\s+character\s+is\s+damaged\s+by\s+an\s+enemy\s+attack/i.test(
      plain,
    ) ||
    /When\s+an\s+enemy\s+character\s+ends\s+(?:a\s+movement|an\s+Advance)/i.test(
      plain,
    ) ||
    /(?:When|If)\s+(?:an|another|this)\s+(?:allied\s+)?(?:non-Grunt\s+)?character[^.]*(?:is\s+Dazed\s+or\s+KO'd|Dazes\s+or\s+KO's)/i.test(
      plain,
    ) ||
    /When\s+an\s+enemy\s+character\s+Pushes\s+or\s+Throws\s+this\s+character/i.test(
      plain,
    ) ||
    /When\s+this\s+character\s+would\s+be\s+removed\s+from\s+the\s+battlefield/i.test(
      plain,
    ) ||
    (/When\s+this\s+character\s+is\s+targeted\s+by\s+an\s+attack/i.test(plain) &&
      (/\bmake(?:s)?\s+an?\s+(?:[^.]*\s+)?(?:Advance|attack)\b/i.test(plain)))
  ) {
    const range = parseRangeValue(body) ?? 3;
    const rollMatch = plain.match(
      /roll\s+(\d+|one|two|three|four|five|six)\s+dice/i,
    );
    const dmgMatch = body.match(
      /(?:deal|suffers?)\s+(\d+|one|two|three)\s+\|!damage\|/i,
    );
    const speed = parseSpeed(body);

    if (
      speed &&
      /\b(?:Advances?|makes?\s+a\s+(?:S|M|L)\s+Advance)\b/i.test(plain)
    ) {
      return {
        ...base,
        kind: "counter-advance",
        range,
        speed,
      };
    }
    if (rollMatch || dmgMatch) {
      return {
        ...base,
        kind: "counter-damage",
        range,
        ...(rollMatch ? { dice: parseNumberToken(rollMatch[1]) } : {}),
        ...(dmgMatch ? { damage: parseNumberToken(dmgMatch[1]) } : {}),
      };
    }
    if (/\bsuffers?\s+a\s+collision\b/i.test(plain)) {
      return {
        ...base,
        kind: "counter-damage",
        range,
        collision: true,
      };
    }
    if (/\bmake(?:s)?\s+an?\s+(?:[^.]*\s+)?attack\b/i.test(plain)) {
      return {
        ...base,
        kind: "counter-damage",
        range,
        counterAttack: true,
      };
    }
    if (/\bPlace\s+this\s+character\b/i.test(plain)) {
      return {
        ...base,
        kind: "counter-advance",
        range: parseRangeValue(body) ?? 2,
        mode: "place",
      };
    }
  }

  // 12. Reactive counter-advance / place when Pushed / targeted / damaged / deals damage
  if (
    /\bthis\s+character\s+(?:may\s+)?Advances?\b/i.test(plain) &&
    parseSpeed(body)
  ) {
    return {
      ...base,
      kind: "counter-advance",
      range: parseRangeValue(body) ?? 3,
      speed: parseSpeed(body),
    };
  }
  if (/\bPlace\s+this\s+character\s+within\b/i.test(plain)) {
    return {
      ...base,
      kind: "counter-advance",
      range: parseRangeValue(body) ?? 2,
      mode: "place",
    };
  }

  // 13. Modify dice (blanks/failures succeed, failure->crit, change die face, blocks as hits)
  if (
    /adds?\s+(?:Blanks|\|!failure\|)\s+(?:results?\s+)?in\s+its\s+[^.]*to\s+(?:its\s+|the\s+)?total\s+(?:number\s+of\s+)?successes/i.test(
      body,
    ) ||
    /add\s+up\s+to\s+\d+\s+of\s+their\s+\|!failure\|\s+results\s+to\s+its\s+total\s+successes/i.test(
      body,
    ) ||
    /treat\s+(?:1|one|each)\s+\|!failure\|\s+(?:result\s+)?(?:currently\s+in\s+the\s+roll\s+)?as\s+a\s+\|!(?:critical|wild)\|/i.test(
      body,
    ) ||
    /choose\s+(?:1|one)\s+\|!failure\|\s+to\s+treat\s+as\s+a\s+\|!critical\|/i.test(
      body,
    ) ||
    /change\s+1\s+(?:of\s+its\s+attack\s+dice|\|!hit\||\|!wild\|)/i.test(body) ||
    /count(?:s)?\s+\|!block\|\s+results\s+(?:as\s+successes+?\s+)?\|\*instead\|\s+of\s+\|!hit\|/i.test(
      body,
    )
  ) {
    const mode = /Blanks/i.test(plain)
      ? "blanks-succeed"
      : /treat[^.]*as\s+a\s+\|!(?:critical|wild)\|/i.test(body)
        ? "failure-to-crit"
        : /\|!block\|/i.test(body)
          ? "blocks-as-hits"
          : /\|!failure\|/i.test(body)
            ? "failures-succeed"
            : "change-face";
    return {
      ...base,
      kind: "modify-dice",
      mode,
    };
  }

  // 14. Reactive Transform (Pym Particle Control, Diamond Form, etc.)
  if (/\btransforms?\s+into\b/i.test(plain)) {
    return {
      ...base,
      kind: "transform",
      targetForm: /\(Normal\)/i.test(plain) ? 0 : 1,
    };
  }

  // 15. Counter condition (Judgment, Curse)
  const reactConds = extractConditions(body);
  if (
    reactConds.length > 0 &&
    /gains?\s+(?:the\s+)?[^.]*special\s+condition/i.test(plain)
  ) {
    return {
      ...base,
      kind: "counter-condition",
      condition: reactConds[0],
      range: parseRangeValue(body) ?? 3,
    };
  }

  // 16. Reactive Heal / Shake
  const reactHeal = body.match(
    /removes?\s+(?:up\s+to\s+)?(\d+|one|two|three|all)\s+\|!damage\|/i,
  );
  if (reactHeal && !/would\s+remove/i.test(plain)) {
    return {
      ...base,
      kind: "heal",
      amount:
        reactHeal[1].toLowerCase() === "all"
          ? 99
          : parseNumberToken(reactHeal[1]) || 1,
      ...(/special\s+condition/i.test(plain) ? { removeCondition: true } : {}),
    };
  }

  // 17. Partner Activate (Corvus/Proxima, Sin/Crossbones)
  if (/may\s+Activate\s+before\s+your\s+Turn\s+ends/i.test(plain)) {
    return {
      ...base,
      kind: "partner-activate",
      range: parseRangeValue(body) ?? 3,
    };
  }

  // 18. Move Escort (Air Lift, Ice Slide, Need a Lift?, Abduct)
  if (
    /begins?\s+a\s+move\s+action\s+within/i.test(plain) &&
    /\bPlace\s+(?:that|the)\s+(?:allied|enemy)\s+character\b/i.test(plain)
  ) {
    return {
      ...base,
      kind: "move-escort",
      range: parseRangeValue(body) ?? 2,
      hostile: /enemy\s+character/i.test(plain),
    };
  }

  // 19. Generic reactive fallback
  return {
    ...base,
    kind: "generic",
    summary: plain.slice(0, 180),
  };
}

function parseLeadership(sp) {
  const rawName = sp.name || "";
  const body = normalizeText(sp.body);
  const plain = stripMarkup(body);

  let name = rawName;
  let affiliation = null;
  const affMatch = rawName.match(/^(.+?)\s*\(\s*Affiliation:\s*([^)]+)\)\s*$/i);
  if (affMatch) {
    name = affMatch[1].trim();
    affiliation = affMatch[2].trim();
  }

  const hooks = {};

  // Power on dealing or taking damage
  if (
    /(?:deals?\s+\|!damage\|.*gains?\s+1\s+\|!power\||damages?\s+an\s+enemy\s+character.*gains?\s+1\s+\|!power\||is\s+damaged\s+by\s+an\s+enemy\s+effect.*gains?\s+1\s+\|!power\|)/i.test(
      body,
    )
  ) {
    hooks.powerOnDamage = 1;
  }

  // Power on Daze/KO
  if (/Dazed\s+or\s+KO'd.*gains?\s+(\d+|one|two)\s+\|!power\|/i.test(body)) {
    const m = body.match(/gains?\s+(\d+|one|two)\s+\|!power\|/i);
    hooks.powerOnKo = m ? parseNumberToken(m[1]) || 1 : 1;
  }

  // Power Phase bonus (both "During the Power Phase ... gains N power" and "gains N additional power during the Power Phase")
  if (
    /During\s+the\s+(?:\|\*)?Power\s+Phase\|?,?.*gains?\s+(\d+|one|two)\s+(?:additional\s+)?\|!power\|/i.test(
      body,
    ) ||
    /gains?\s+(\d+|one|two)\s+(?:additional\s+)?\|!power\|\s+during\s+the\s+(?:\|\*)?Power\s+Phase\|?/i.test(
      body,
    )
  ) {
    const m = body.match(
      /gains?\s+(\d+|one|two)\s+(?:additional\s+)?\|!power\|/i,
    );
    hooks.powerPhaseBonus = m ? parseNumberToken(m[1]) || 1 : 1;
  }

  // Reroll per turn (matches both "reroll" and "rerolls")
  if (/re-?rolls?\s+(?:up\s+to\s+)?(\d+|one|two|a\s+number\s+of)/i.test(plain)) {
    const m = plain.match(/re-?rolls?\s+(?:up\s+to\s+)?(\d+|one|two)/i);
    hooks.rerollPerTurn = m ? parseNumberToken(m[1]) || 1 : 1;
  }

  // Heal on activation / start of turn
  if (
    /(?:start\s+of.*(?:activation|Turns?).*removes?\s+(\d+|one|two)\s+\|!damage\||removes?\s+(\d+|one|two)\s+\|!damage\|.*start\s+of.*activation)/i.test(
      body,
    )
  ) {
    const m = body.match(/removes?\s+(\d+|one|two)\s+\|!damage\|/i);
    hooks.healOnActivation = m ? parseNumberToken(m[1]) || 1 : 1;
  }

  // Power refund / cost reduction on spend (A Day Unlike Any Other, Xavier's School, Army of Evil)
  if (
    /first\s+time\s+each\s+Turn[^.]*spends?\s+[^.]*\|!power\|[^.]*(?:reduce\s+(?:the\s+)?(?:cost|amount)[^.]*by\s+1|gains?\s+1\s+\|!power\|)/i.test(
      body,
    ) ||
    /spends?\s+1\s+or\s+more\s+\|!power\|[^.]*gains?\s+1\s+\|!power\|/i.test(
      body,
    ) ||
    /pay\s+\|!power\|\s+to\s+play\s+a\s+Team\s+Tactic\s+Card[^.]*gains?\s+1\s+\|!power\|/i.test(
      body,
    )
  ) {
    hooks.powerRefundOnSpend = 1;
  }

  // Remove special condition at start of activation (Unbreakable Red Line)
  if (
    /start\s+of\s+an\s+allied\s+character's\s+activation[^.]*remove\s+(\d+|one|two)\s+special\s+condition/i.test(
      plain,
    )
  ) {
    hooks.removeConditionOnActivation = 1;
  }

  // Power on attacked / crit / terrain destroyed / interact / flip / transfer
  if (
    /after\s+an\s+attack\s+targeting\s+an\s+allied\s+character\s+is\s+resolved[^.]*gains?\s+(\d+|one|two)\s+\|!power\|/i.test(
      body,
    )
  ) {
    hooks.powerOnAttacked = 1;
  }
  if (
    /gains?\s+(\d+|one|two)\s+\|!power\|\s+if\s+it\s+rolled\s+at\s+least\s+1\s+\|!critical\|/i.test(
      body,
    )
  ) {
    hooks.powerOnCrit = 1;
  }
  if (
    /terrain\s+feature\s+is\s+destroyed[^.]*gains?\s+(\d+|one|two)\s+\|!power\|/i.test(
      body,
    )
  ) {
    hooks.powerOnTerrainDestroyed = 1;
  }
  if (
    /Interacts?\s+with\s+an\s+Extract[^.]*gains?\s+(\d+|one|two)\s+\|!power\|/i.test(
      body,
    )
  ) {
    hooks.powerOnInteract = 1;
  }
  if (
    /flips\s+its\s+Stat\s+Card\s+to\s+the\s+Injured\s+side[^.]*gains?\s+(\d+|one|two|three)\s+\|!power\|/i.test(
      body,
    )
  ) {
    const m = body.match(/gains?\s+(\d+|one|two|three)\s+\|!power\|/i);
    hooks.powerOnFlip = m ? parseNumberToken(m[1]) || 1 : 1;
  }
  if (
    /(?:spend\s+1\s+\|!power\|[^.]*Activating\s+character\s+gains\s+1\s+\|!power\||gain\s+1\s+\|!power\|\s+less[^.]*chosen\s+character\s+gains\s+1\s+\|!power\|)/i.test(
      body,
    )
  ) {
    hooks.powerTransfer = 1;
  }

  // After attack dealt damage -> inflict or transfer special condition (Judgment of the Vishanti, Hydra High Council)
  if (
    /after\s+an\s+attack\s+made\s+by\s+an\s+allied\s+character\s+is\s+resolved[^.]*dealt\s+\|!damage\|[^.]*special\s+condition/i.test(
      body,
    )
  ) {
    const conds = extractConditions(body);
    hooks.conditionOnAttack = conds[0] || "transfer";
  }

  // Modify die result per turn (Earth's Mightiest Heroes, Blessed by Ghekre, Advanced Idea Mechanics, My Cabal)
  if (
    /changes?\s+1\s+(?:of\s+its\s+)?(?:die|dice|results?)/i.test(plain) ||
    /treat\s+1\s+\|!failure\|\s+result/i.test(body)
  ) {
    hooks.modifyDiePerTurn = 1;
  }

  // Allied character Dazed or KO'd (All New All Different, Mass Mind Control, Black Market Entrepreneur, Last Line of Defense)
  if (
    /when\s+(?:an|another)\s+allied\s+(?:non-Grunt\s+)?character\s+is\s+Dazed\s+or\s+KO'd|first\s+time\s+each\s+Round\s+an\s+allied\s+character\s+is\s+Dazed\s+or\s+KO'd/i.test(
      plain,
    )
  ) {
    hooks.onAllyDazeKo = {
      ...(body.match(/removes?\s+1\s+\|!damage\|/i) ? { heal: 1 } : {}),
      ...(plain.match(/removes?\s+1\s+special\s+condition/i)
        ? { removeCondition: 1 }
        : {}),
      ...(plain.match(/Advance/i) ? { advance: parseSpeed(body) || "S" } : {}),
      ...(plain.match(/score\s+1\s+VP/i) ? { vp: 1 } : {}),
      ...(body.match(/gains?\s+\|!power\|\s+equal\s+to/i)
        ? { powerByThreat: true }
        : {}),
    };
  }

  // Enemy character Dazed or KO'd (The Dark Council, Death's Agenda)
  if (
    /(?:Dazes?\s+or\s+KO's\s+an\s+enemy|enemy\s+(?:non-Grunt\s+)?character\s+is\s+(?:Dazed\s+or\s+)?KO'd)/i.test(
      plain,
    )
  ) {
    hooks.onEnemyDazeKo = {
      ...(body.match(/remove\s+1\s+\|!damage\|/i) ? { heal: 1 } : {}),
      ...(body.match(/gain\s+1\s+\|!power\|/i) ? { power: 1 } : {}),
      ...(plain.match(/advance/i) ? { advance: parseSpeed(body) || "S" } : {}),
      ...(plain.match(/scores?\s+1\s+VP/i) ? { vp: 1 } : {}),
    };
  }

  // Activation utility hooks (Bump in the Night, Friendly Neighborhood, Illicit Network, Operation Zero Tolerance, Strength of the Ancestors)
  const placeHook = body.match(
    /spend\s+1\s+\|!power\|[^!]*Place\s+that\s+character\s+within\s+\|!range\|\s*(\d+)/i,
  );
  if (placeHook) hooks.placePerTurn = Number(placeHook[1]) || 1;

  if (
    /spend\s+1\s+\|!power\|[^!]*gains?\s+the\s+([^.]+?)\s+special\s+condition/i.test(
      body,
    )
  ) {
    const conds = extractConditions(body);
    if (conds[0]) hooks.conditionPerTurn = conds[0];
  }
  if (/defender\s+gains\s+(\d+)\s+less\s+\|!power\|/i.test(body)) {
    hooks.reduceDefenderPower = 1;
  }
  if (/counts?\s+as\s+2\s+Healthy\s+characters/i.test(plain)) {
    hooks.secureWeight = 2;
  }
  if (
    /Pushes\s+an\s+enemy\s+character[^.]*contacts?\s+a\s+terrain[^.]*suffers?\s+1\s+\|!damage\|/i.test(
      body,
    )
  ) {
    hooks.collisionDamage = 1;
  }
  if (
    /when\s+an\s+allied\s+character\s+targets\s+a\s+character\s+with\s+an\s+attack[^.]*pay\s+1\s+\|!power\|/i.test(
      body,
    )
  ) {
    hooks.attackPayBuff = 1;
  }
  if (
    /During\s+the\s+(?:\|\*)?Cleanup\s+Phase\|?[^.]*Push\s+each\s+enemy/i.test(
      body,
    )
  ) {
    hooks.cleanupPush = true;
  }

  return {
    name,
    affiliation,
    hooks,
    summary: plain.slice(0, 200),
  };
}

/**
 * Parse a frontSide or backSide object from data/cards/<slug>.json.
 * Cached O(1) by superpower signature.
 */
function parseCharacterRules(sideCard) {
  if (!sideCard || typeof sideCard !== "object") {
    return {
      keywords: {
        list: [],
        flight: false,
        wallCrawler: false,
        stealth: false,
        peerless: false,
        reserve: false,
        healingFactor: 0,
        immunities: [],
        gems: [],
        grunts: [],
      },
      innates: {
        powerPhaseBonus: 0,
        damageReduction: null,
        defenseBonus: null,
        cover: false,
      },
      activePowers: [],
      reactivePowers: [],
      leaderships: [],
    };
  }

  const sps = Array.isArray(sideCard.superPowers) ? sideCard.superPowers : [];
  const cacheKey = sps
    .map((sp) => `${sp.type}|${sp.name}|${sp.powerCost}|${sp.body || ""}`)
    .join("\n");
  if (characterCache.has(cacheKey)) {
    return characterCache.get(cacheKey);
  }

  const kwState = {
    listSet: new Set(),
    flight: false,
    wallCrawler: false,
    stealth: false,
    peerless: false,
    reserve: false,
    healingFactor: 0,
    immunitySet: new Set(),
    gemSet: new Set(),
    gruntSet: new Set(),
  };

  let powerPhaseBonus = 0;
  let damageReduction = null;
  let defenseBonus = null;
  let cover = false;
  let unpushable = false;

  const activePowers = [];
  const reactivePowers = [];
  const leaderships = [];

  for (const sp of sps) {
    if (!sp) continue;
    if (sp.type === "innate") {
      const spName = sp.name || "";
      const body = normalizeText(sp.body);
      const plain = stripMarkup(body);

      // Parse keyword-style innate names (whether body is null or present)
      parseKeywordListString(spName, kwState);

      if (!body) continue;

      // Body-defined Stealth
      if (
        /Characters\s+must\s+be\s+within\s+\|!range\|\s+3\s+of\s+this\s+character\s+to\s+target\s+it\s+with\s+attacks/i.test(
          body,
        )
      ) {
        kwState.stealth = true;
        kwState.listSet.add("Stealth");
      }

      // Body-defined Immunities
      const immBody = body.match(
        /cannot\s+gain\s+the\s+([^.]+?)\s+special\s+conditions?/i,
      );
      if (immBody) {
        for (const c of extractConditions(immBody[1])) {
          kwState.immunitySet.add(c);
          kwState.listSet.add("Immunity");
        }
      }

      // Body-defined Healing Factor
      const hfBody = body.match(
        /At\s+the\s+start\s+of\s+this\s+character's\s+activation,?\s*(?:it|this\s+character)\s+removes?\s+(\d+|one|two|three)\s+\|!damage\|/i,
      );
      if (hfBody) {
        const amt = parseNumberToken(hfBody[1]);
        if (amt) {
          kwState.healingFactor = Math.max(kwState.healingFactor, amt);
          kwState.listSet.add("Healing Factor");
        }
      }

      // Power Phase bonus
      const ppMatch = body.match(
        /During\s+the\s+(?:\|\*)?Power\s+Phase\|?,?\s*this\s+character\s+gains\s+(\d+|one|two|three)\s+additional\s+\|!power\|/i,
      );
      if (ppMatch) {
        powerPhaseBonus += parseNumberToken(ppMatch[1]) || 0;
      }

      // Damage reduction (exclude collision-only reduction)
      if (
        /When\s+this\s+character\s+would\s+suffer\s+(?:1\s+or\s+more\s+)?\|!damage\|\s+from\s+an\s+enemy\s+effect/i.test(
          body,
        )
      ) {
        const redMatch = body.match(
          /reduce\s+the\s+amount\s+(?:of\s+\|!damage\|\s+)?suffered\s+by\s+(\d+|one|two|three)/i,
        );
        if (redMatch) {
          const amount = parseNumberToken(redMatch[1]) || 1;
          const minMatch = plain.match(/to\s+a\s+minimum\s+of\s+(\d+)/i);
          const min = minMatch ? Number(minMatch[1]) : 0;
          if (!damageReduction || amount > damageReduction.amount) {
            damageReduction = { amount, min };
          }
        }
      }

      // Defense bonus (unconditional or type-specific)
      const defAll = body.match(
        /add\s+(\d+|one|two|three)\s+(?:additional\s+)?di(?:e|ce)\s+to\s+(?:all\s+of\s+)?its\s+defense/i,
      );
      if (defAll && !/chooses?\s+a\s+/i.test(plain)) {
        const amt = parseNumberToken(defAll[1]);
        if (amt) {
          const types = parseDamageTypes(body);
          defenseBonus = defenseBonus || {};
          if (types.length) {
            for (const t of types) defenseBonus[t] = (defenseBonus[t] || 0) + amt;
          } else {
            defenseBonus.all = (defenseBonus.all || 0) + amt;
          }
        }
      }

      // Innate self Cover
      if (
        /this\s+character\s+always\s+benefits\s+from\s+Cover/i.test(plain)
      ) {
        cover = true;
      }

      // Unpushable
      if (/this\s+character\s+cannot\s+be\s+Pushed/i.test(plain)) {
        unpushable = true;
      }
    } else if (sp.type === "active") {
      activePowers.push(parseActivePower(sp));
    } else if (sp.type === "reactive") {
      reactivePowers.push(parseReactivePower(sp));
    } else if (sp.type === "leadership") {
      leaderships.push(parseLeadership(sp));
    }
  }

  const result = {
    keywords: {
      list: [...kwState.listSet],
      flight: kwState.flight,
      wallCrawler: kwState.wallCrawler,
      stealth: kwState.stealth,
      peerless: kwState.peerless,
      reserve: kwState.reserve,
      healingFactor: kwState.healingFactor,
      immunities: [...kwState.immunitySet],
      gems: [...kwState.gemSet],
      grunts: [...kwState.gruntSet],
    },
    innates: {
      powerPhaseBonus,
      damageReduction,
      defenseBonus,
      cover,
      ...(unpushable ? { unpushable: true } : {}),
    },
    activePowers,
    reactivePowers,
    leaderships,
  };

  characterCache.set(cacheKey, result);
  return result;
}

// ============================================================================
// Team Tactics Card Parser
// ============================================================================

function parseTacticTiming(card, body) {
  const rawType = String(card.type || "").toLowerCase();
  if (
    /During\s+the\s+(?:\|\*)?(?:Power|Cleanup)\s+Phase\|?|during\s+(?:\|\*)?Deployment\|?/i.test(
      body,
    ) &&
    !/During\s+(?:a|an|this|its|his|her|their)\s+.*Activation/i.test(body)
  ) {
    return "phase";
  }
  if (rawType.startsWith("reactive")) return "reactive";
  if (rawType.startsWith("active") || rawType === "both") return "active";
  return "active";
}

function parseTacticCost(body) {
  // Look in the activation / payment preamble (typically before the first |\| or first sentence)
  const parts = String(body || "").split("|\\|");
  const preamble = normalizeText(parts[0] || body);

  // Check explicit variable cost ("spend up to N |!power|", "spend any amount of |!power|", "spend X |!power|", "spend |!power| equal to", "may spend |!power| to play")
  if (
    /spend\s+(?:up\s+to\s+\d+|any\s+(?:amount|number)\s+of|X)\s*\|!power\|/i.test(
      preamble,
    ) ||
    /spend\s+\|!power\|\s+(?:equal\s+to|to\s+play)/i.test(preamble)
  ) {
    const maxMatch = preamble.match(/spend\s+up\s+to\s+(\d+)\s*\|!power\|/i);
    return {
      cost: 0,
      variableCost: true,
      ...(maxMatch ? { maxCost: Number(maxMatch[1]) } : {}),
    };
  }

  // Fixed cost: "spend N |!power| (each)? to play this card" or "spend N |!power|"
  const fixedMatch =
    preamble.match(
      /spend\s+(\d+|one|two|three|four|five|six)\s+\|!power\|(?:\s+each)?\s+to\s+play/i,
    ) ||
    preamble.match(
      /may\s+(?:each\s+)?spend\s+(\d+|one|two|three|four|five|six)\s+\|!power\|/i,
    );
  if (fixedMatch) {
    return {
      cost: parseNumberToken(fixedMatch[1]) ?? 0,
      variableCost: false,
    };
  }

  return { cost: 0, variableCost: false };
}

function parseTacticRequirements(reqItems) {
  const required = [];
  if (!reqItems || typeof reqItems !== "object") return required;
  for (const key of [
    "mandatory_character",
    "mandatory_alter_ego",
    "mandatory_character_with_alter_ego",
  ]) {
    const val = reqItems[key];
    if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === "string") required.push(item);
        else if (item && typeof item === "object") {
          required.push(item.slug || item.character || item.alterEgo || String(item));
        }
      }
    }
  }
  return required;
}

function detectTacticTarget(clausePlain, isEnemyContext = false) {
  if (isEnemyContext) {
    if (/\b(?:each|all)\s+(?:other\s+)?enemy\s+characters?\b/i.test(clausePlain)) {
      return "all-enemies";
    }
    return "enemy";
  }
  if (
    /\b(?:each|all)\s+(?:other\s+)?allied\s+characters?\b/i.test(clausePlain) ||
    /\ballied\s+characters?\s+(?:within|in\s+your\s+Squad)\b/i.test(clausePlain)
  ) {
    return "all-allies";
  }
  if (
    /\b(?:chosen|target|other|another|an)\s+allied\s+character\b/i.test(
      clausePlain,
    ) ||
    /\bthat\s+allied\s+character\b/i.test(clausePlain)
  ) {
    return "ally";
  }
  return "self";
}

function parseTacticEffects(rawBody, card = null) {
  const parts = String(rawBody || "").split("|\\|");
  // The effect text is after the first |\| when present, otherwise the whole body
  const effectRaw = parts.length > 1 ? parts.slice(1).join(" ") : rawBody || "";
  const body = normalizeText(effectRaw);
  const plain = stripMarkup(body);
  const effects = [];

  if (!body) {
    return [{ kind: "generic", summary: "" }];
  }

  const cardData = card?.slug ? getTacticCardData()[card.slug] : null;

  // 1. Heal (remove damage)
  const healMatch = body.match(
    /removes?\s+(?:a\s+Dazed\s+token\s+and\s+)?(?:up\s+to\s+)?(\d+|one|two|three|four|five|all)\s+(?:\|!damage\||damage\b)/i,
  );
  const healEqualMatch = !healMatch
    ? body.match(
        /removes?\s+\|!damage\|\s+(?:from\s+[^.]*?)?equal\s+to\s+(?:the\s+)?(?:\|!power\||Round\s+number)/i,
      )
    : null;
  if (healMatch || healEqualMatch) {
    const amount = healMatch
      ? healMatch[1].toLowerCase() === "all"
        ? "all"
        : parseNumberToken(healMatch[1])
      : "variable";
    const range = parseRangeValue(body);
    effects.push({
      kind: "heal",
      amount: amount ?? 1,
      ...(range != null ? { range } : {}),
      target: detectTacticTarget(plain, false),
    });
  }

  // 2. Remove conditions
  const remCondMatch = plain.match(
    /removes?\s+(?:up\s+to\s+)?(\d+|one|two|three|all)\s+special\s+conditions?/i,
  );
  if (remCondMatch) {
    const count =
      remCondMatch[1].toLowerCase() === "all"
        ? "all"
        : parseNumberToken(remCondMatch[1]) || 1;
    effects.push({
      kind: "remove-conditions",
      count,
      target: detectTacticTarget(plain, false),
    });
  }

  // 3. Gain power (fixed or variable "equal to" / "that much")
  const powerMatch = body.match(
    /gains?\s+(?:up\s+to\s+)?(\d+|one|two|three|four|five)\s+(?:additional\s+)?\|!power\|/i,
  );
  const powerVarMatch =
    !powerMatch &&
    /gains?\s+(?:that\s+much\s+\|!power\||\|!power\|\s+equal\s+to)/i.test(body);
  if ((powerMatch || powerVarMatch) && !/does\s+not\s+gain\s+\|!power\|/i.test(body)) {
    effects.push({
      kind: "gain-power",
      amount: powerMatch ? parseNumberToken(powerMatch[1]) || 1 : 2,
      target: detectTacticTarget(plain, false),
    });
  }

  // 4. Add dice (fixed, "roll N additional dice", or "adds dice ... equal to")
  const addDiceMatch =
    plain.match(
      /add(?:s)?\s+(?:up\s+to\s+)?(\d+|one|two|three|four|five)\s+(?:additional\s+)?di(?:e|ce)\s+to\s+([^.]+)/i,
    ) ||
    plain.match(
      /roll(?:s)?\s+(?:up\s+to\s+)?(\d+|one|two|three|four|five)\s+additional\s+([^.]*?)di(?:e|ce)/i,
    );
  const addDiceEqualMatch =
    !addDiceMatch &&
    plain.match(
      /add(?:s)?\s+(?:a\s+number\s+of\s+)?dice\s+(?:to\s+([^.]*?))?equal\s+to/i,
    );
  if (addDiceMatch || addDiceEqualMatch) {
    const amount = addDiceMatch ? parseNumberToken(addDiceMatch[1]) || 1 : 2;
    const ctx = addDiceMatch ? addDiceMatch[2] : addDiceEqualMatch[1] || plain;
    const roll = /defense/i.test(ctx)
      ? "defense"
      : /next\s+.*attack/i.test(plain)
        ? "next-attack"
        : "attack";
    effects.push({
      kind: "add-dice",
      amount,
      roll,
    });
  }

  // 5. Reroll / Change dice (exclude "cannot reroll")
  const rerollMatch = plain.match(
    /(?<!cannot\s+)re-?rolls?\s+(?:up\s+to\s+)?(\d+|one|two|three|four|five|any\s+number\s+of|all)\s+([^.]*?)di(?:e|ce)/i,
  );
  const rerollVarMatch =
    !rerollMatch &&
    /(?<!cannot\s+)may\s+re-?roll\s+a\s+number\s+of\s+([^.]*?)di(?:e|ce)/i.test(
      plain,
    );
  const changeDieMatch =
    !rerollMatch &&
    !rerollVarMatch &&
    plain.match(
      /change\s+(?:up\s+to\s+)?(\d+|one|two|three)\s+(?:of\s+[^.]*?)?(?:di(?:e|ce)|results?)/i,
    );
  const failuresSucceedMatch =
    !rerollMatch &&
    !rerollVarMatch &&
    !changeDieMatch &&
    /counts?\s+\|!failure\|\s+results?\s+in\s+its\s+roll\s+as\s+successes/i.test(
      body,
    );
  if (rerollMatch && !/cannot\s+re-?roll/i.test(plain)) {
    const rawAmt = rerollMatch[1].toLowerCase();
    const amount =
      rawAmt === "all" || rawAmt.startsWith("any")
        ? "all"
        : parseNumberToken(rawAmt) || 1;
    const ctx = rerollMatch[2] + " " + plain;
    const hasAtk = /\battack\b/i.test(ctx);
    const hasDef = /\bdefense|defending|dodge\b/i.test(ctx);
    const roll =
      hasAtk && hasDef ? "any" : hasDef ? "defense" : hasAtk ? "attack" : "any";
    effects.push({
      kind: "reroll",
      amount,
      roll,
    });
  } else if (rerollVarMatch) {
    const hasDef = /\bdefense|defending|dodge\b/i.test(plain);
    const hasAtk = /\battack\b/i.test(plain);
    effects.push({
      kind: "reroll",
      amount: 2,
      roll: hasAtk && hasDef ? "any" : hasDef ? "defense" : "attack",
    });
  } else if (changeDieMatch) {
    const amount = parseNumberToken(changeDieMatch[1]) || 1;
    const hasDef = /\bdefense|defending|dodge\b/i.test(plain);
    const hasAtk = /\battack\b/i.test(plain);
    effects.push({
      kind: "reroll",
      amount,
      roll: hasAtk && hasDef ? "any" : hasDef ? "defense" : "attack",
    });
  } else if (failuresSucceedMatch) {
    effects.push({
      kind: "reroll",
      amount: 2,
      roll: "any",
    });
  }

  // 6. Reduce damage (including collision damage immunity & Invulnerability)
  const redByMatch = body.match(
    /reduce(?:s)?\s+the\s+amount\s+(?:of\s+(?:\|!damage\||damage)\s+)?(?:(?:the\s+allied\s+character|it|he|she|they)\s+(?:would\s+)?)?suffer(?:ed|s)?\s+by\s+(\d+|one|two|three|four)/i,
  );
  const redToMatch = body.match(
    /reduce(?:s)?\s+the\s+amount\s+of\s+(?:\|!damage\||damage)\s+suffered\s+to\s+(\d+|one|two)/i,
  );
  if (redByMatch) {
    const amount = parseNumberToken(redByMatch[1]) || 1;
    const minMatch = plain.match(/to\s+a\s+minimum\s+of\s+(\d+)/i);
    effects.push({
      kind: "reduce-damage",
      amount,
      min: minMatch ? Number(minMatch[1]) : 0,
    });
  } else if (redToMatch) {
    effects.push({
      kind: "reduce-damage",
      amount: "all",
      min: parseNumberToken(redToMatch[1]) ?? 1,
    });
  } else if (
    /do(?:es)?\s+not\s+suffer\s+(?:\|!damage\||damage)\s+from\s+this\s+collision/i.test(
      body,
    )
  ) {
    effects.push({
      kind: "reduce-damage",
      amount: "all",
      min: 0,
      collision: true,
    });
  } else if (/gain\s+the\s+(?:\|\*)?Invulnerability\|?/i.test(body)) {
    effects.push({
      kind: "reduce-damage",
      amount: 1,
      min: 1,
    });
  }

  // 7. Throw (terrain or character, including "is thrown")
  const isPreventMove =
    /\bis\s+not\s+(?:thrown|pushed|placed|advanced)|cannot\s+be\s+(?:thrown|pushed|placed|advanced)/i.test(
      plain,
    );
  if (!isPreventMove && /\bThrow(?:n|s)?\b/i.test(plain) && parseSpeed(body)) {
    const speed = parseSpeed(body);
    const range = parseRangeValue(body) ?? 2;
    const size = parseSizeLimit(body) ?? 4;
    const isTerrain = /\bterrain\s+feature\b/i.test(plain);
    const isChar = /\b(?:enemy|allied|chosen)\s+character\b/i.test(plain);
    const isSelfThrow =
      /\bthis\s+character\s+is\s+thrown\b|\bthrows?\s+(?:itself|himself|herself)\b/i.test(
        plain,
      );
    if (isSelfThrow) {
      effects.push({
        kind: "move",
        mode: "advance",
        speed,
        target: "self",
      });
    } else {
      effects.push({
        kind: "throw",
        throwKind: isTerrain && !isChar ? "terrain" : "character",
        size,
        range,
        speed,
      });
    }
  }

  // 8. Move (advance, place, push, move action, or "Advance its Speed")
  const hasPlace =
    /\bPlace\b/i.test(plain) &&
    !/\bPlace\s+(?:a|an)\s+[^.]*token\b/i.test(plain);
  const hasAdvance =
    (/\bAdvances?\b/i.test(plain) || /\bmoves?\s+(?:S|M|L)\b/.test(plain)) &&
    parseSpeed(body);
  const hasMoveAction =
    /(?:perform|make)s?\s+a\s+move\s+action|\badvance\s+[^.]*?(?:its|his|her|their)\s+Speed\b/i.test(
      plain,
    );
  const hasPush =
    !isPreventMove && /\bPush(?:ed|es)?\b/i.test(plain) && parseSpeed(body);
  if (hasAdvance) {
    effects.push({
      kind: "move",
      mode: "advance",
      speed: parseSpeed(body),
      target: detectTacticTarget(plain, false),
    });
  } else if (hasPlace) {
    const range = parseRangeValue(body);
    if (range != null) {
      effects.push({
        kind: "move",
        mode: "place",
        range,
        target: detectTacticTarget(plain, false),
      });
    }
  } else if (hasPush) {
    const isEnemyPush = /\benemy\s+character|target\s+character\b/i.test(plain);
    effects.push({
      kind: "move",
      mode: "push",
      speed: parseSpeed(body),
      direction: /\bAway\b/i.test(plain)
        ? "away"
        : /\bToward\b/i.test(plain)
          ? "toward"
          : "any",
      target: detectTacticTarget(plain, isEnemyPush),
    });
  } else if (hasMoveAction) {
    const isEnemyMove = /\benemy\s+character\b/i.test(plain);
    effects.push({
      kind: "move",
      mode: "advance",
      speed: null,
      target: detectTacticTarget(plain, isEnemyMove),
    });
  }

  // 9. Damage to enemies (direct or dice-roll damage)
  const dmgMatch =
    body.match(
      /(?:enemy\s+characters?|chosen\s+character|Pushed\s+character|attacker|defender)[^.]*?suffers?\s+(\d+|one|two|three|four)\s+(?:\|!damage\||damage\b)/i,
    ) ||
    body.match(
      /deal(?:s)?\s+(\d+|one|two|three|four)\s+\|!damage\|\s+to\s+([^.]+)/i,
    );
  if (dmgMatch) {
    const amount = parseNumberToken(dmgMatch[1]) || 1;
    const range = parseRangeValue(body) ?? 2;
    effects.push({
      kind: "damage",
      amount,
      range,
      target: detectTacticTarget(plain, true),
    });
  }

  // 10. Inflict Condition on enemies
  const condGainMatch = body.match(
    /(?:enemy\s+characters?|chosen\s+(?:enemy\s+)?character|attacker|defender)[^.]*?gains?\s+(?:one\s+of\s+the\s+following\s+|the\s+)?([^.]+?)\s+special\s+conditions?(?:\s*:\s*([^.]+))?/i,
  );
  if (condGainMatch) {
    const conds = extractConditions(
      condGainMatch[1] + " " + (condGainMatch[2] || ""),
    );
    const range = parseRangeValue(body) ?? 2;
    for (const cond of conds) {
      effects.push({
        kind: "condition",
        condition: cond,
        range,
        target: detectTacticTarget(plain, true),
      });
    }
  }

  // 11. Granted Attack shown above (from game-card-data.js)
  if (
    effects.length === 0 &&
    (/attack\s+(?:shown|listed)\s+above/i.test(plain) ||
      cardData?.attacks?.length > 0)
  ) {
    effects.push({
      kind: "granted-attack",
      attack: cardData?.attacks?.[0] || null,
    });
  }

  // 12. Extra Attack ("immediately perform/make an attack with a power cost of 0")
  if (
    effects.length === 0 &&
    /(?:immediately\s+)?(?:perform|make)s?\s+an?\s+(?:[^.]*\s+)?attack\b/i.test(
      plain,
    )
  ) {
    effects.push({
      kind: "extra-attack",
      zeroCostOnly: /cost\s+of\s+0/i.test(plain),
      target: detectTacticTarget(plain, false),
    });
  }

  // 13. Drain Power (enemy loses power)
  if (
    effects.length === 0 &&
    /(?:enemy|chosen)\s+character[^.]*loses?\s+(?:up\s+to\s+)?(\d+|one|two|three|four|five|\|!power\|)/i.test(
      body,
    )
  ) {
    const m = body.match(/loses?\s+(?:up\s+to\s+)?(\d+|one|two|three|four|five)/i);
    effects.push({
      kind: "drain-power",
      amount: m ? parseNumberToken(m[1]) || 2 : 2,
      range: parseRangeValue(body) ?? 3,
      target: detectTacticTarget(plain, true),
    });
  }

  // 14. Ignore Stealth / Cover / LOS buff
  if (
    effects.length === 0 &&
    /do\s+not\s+benefit\s+from\s+(?:the\s+)?(?:\|\*)?(?:Stealth|Cover)\|?|ignores?\s+(?:\|\*)?(?:Stealth|Cover|LOS)\|?|do\s+not\s+require\s+(?:\|\*)?LOS\|?|cannot\s+benefit\s+from\s+(?:\|\*)?Cover\|?|loses\s+and\s+cannot\s+gain\s+Stealth/i.test(
      body,
    )
  ) {
    effects.push({
      kind: "buff",
      ignoreStealth: /Stealth/i.test(plain),
      ignoreCover: /Cover/i.test(plain),
      ignoreSight: /LOS/i.test(plain),
    });
  }

  // 15. Remaining high-value concrete tactics (only when no other effect matched)
  if (effects.length === 0) {
    if (
      /Move\s+(?:1|one)\s+(?:Asset|Civilian|objective)\s+token/i.test(plain)
    ) {
      effects.push({
        kind: "steal-objective",
        range: parseRangeValue(body) ?? 2,
      });
    } else if (/becomes?\s+the\s+(?:new\s+)?target\s+of\s+the\s+attack/i.test(plain)) {
      effects.push({
        kind: "bodyguard",
        range: parseRangeValue(body) ?? 2,
      });
    } else if (isPreventMove) {
      effects.push({ kind: "prevent-move" });
    } else if (
      /Remove\s+the\s+Activated\s+token|do\s+not\s+gain\s+an\s+activated\s+token/i.test(
        plain,
      )
    ) {
      effects.push({ kind: "reactivate" });
    } else if (/roll\s+(\d+|one|two)\s+less\s+di(?:e|ce)/i.test(plain)) {
      const m = plain.match(/roll\s+(\d+|one|two)\s+less\s+di(?:e|ce)/i);
      effects.push({
        kind: "add-dice",
        amount: -(parseNumberToken(m[1]) || 1),
        roll: "enemy",
      });
    } else if (
      /Reduce\s+the\s+\|!power\|\s+cost/i.test(body)
    ) {
      effects.push({
        kind: "gain-power",
        amount: 2,
        target: "self",
      });
    } else if (
      cardData?.superPowers?.length > 0 ||
      /gains?\s+the\s+(?:following|\|\*[^|]+\|)\s+[^.]*superpower/i.test(body)
    ) {
      effects.push({
        kind: "grant-superpower",
        powerName: cardData?.superPowers?.[0]?.name || "",
      });
    } else if (card?.secondaryBody) {
      const secEffects = parseTacticEffects(card.secondaryBody, null);
      if (secEffects.some((e) => e.kind !== "generic")) {
        return secEffects;
      }
    }
  }

  if (effects.length === 0) {
    effects.push({
      kind: "generic",
      summary: plain.slice(0, 200),
    });
  }

  return effects;
}

/**
 * Parse any Team Tactics card from data/roster-cards.json.
 * Cached O(1) by card slug (or name+body fallback).
 */
function parseTacticRule(card) {
  if (!card || typeof card !== "object") {
    return {
      slug: "",
      name: "",
      affiliation: null,
      timing: "active",
      cost: 0,
      requiredCharacters: [],
      isAction: false,
      effects: [{ kind: "generic", summary: "" }],
    };
  }

  const cacheKey =
    card.slug || `${card.name || ""}\0${card.type || ""}\0${card.body || ""}`;
  if (tacticCache.has(cacheKey)) {
    return tacticCache.get(cacheKey);
  }

  const body = normalizeText(card.body || "");
  const costInfo = parseTacticCost(card.body || "");
  const timing = parseTacticTiming(card, body);
  const isAction =
    String(card.type || "").toLowerCase() === "active_action" ||
    /\|\*Action\|\s*:|\bAction\s*:/i.test(body);

  const affiliation =
    typeof card.affiliation === "string"
      ? card.affiliation
      : card.affiliation && typeof card.affiliation.name === "string"
        ? card.affiliation.name
        : null;

  const rule = {
    slug: card.slug || "",
    name: card.name || "",
    affiliation,
    timing,
    cost: costInfo.cost,
    ...(costInfo.variableCost ? { variableCost: true } : {}),
    ...(costInfo.maxCost != null ? { maxCost: costInfo.maxCost } : {}),
    requiredCharacters: parseTacticRequirements(card.requirementsItems),
    isAction,
    effects: parseTacticEffects(card.body || "", card),
  };

  tacticCache.set(cacheKey, rule);
  return rule;
}

module.exports = {
  CONDITIONS,
  parseAttackProfile,
  parseCharacterRules,
  parseTacticRule,
  normalizeText,
  clearCaches,
};
