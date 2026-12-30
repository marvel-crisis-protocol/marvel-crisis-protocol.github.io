export function isOfficialGameCrisis(card) {
  return (
    !!card &&
    card.challengerStatus === "legal" &&
    card.standardTimelineStatus === "legal"
  );
}

const plural = (n, one, many) => n + " " + (n === 1 ? one : many);

export function evaluateRosterForGame(roster, lookup) {
  if (!roster || !lookup) {
    return {
      playable: false,
      reasons: ["Game catalog not loaded"],
      summary: "Game catalog not loaded",
    };
  }
  const getCharacter =
    typeof lookup.getCharacter === "function"
      ? lookup.getCharacter
      : (id) =>
          lookup.characters && Object.hasOwn(lookup.characters, id)
            ? lookup.characters[id]
            : null;
  const getTactic =
    typeof lookup.getTactic === "function"
      ? lookup.getTactic
      : (id) =>
          lookup.tactics && Object.hasOwn(lookup.tactics, id)
            ? lookup.tactics[id]
            : null;
  const getCrisis =
    typeof lookup.getCrisis === "function"
      ? lookup.getCrisis
      : (id) =>
          lookup.crises && Object.hasOwn(lookup.crises, id)
            ? lookup.crises[id]
            : null;

  const reasons = [];
  const chars = Array.isArray(roster.characters) ? roster.characters : [];
  const tactics = Array.isArray(roster.tactics) ? roster.tactics : [];
  const crises = Array.isArray(roster.crises) ? roster.crises : [];

  const charCards = chars.map((id) => ({ id, card: getCharacter(id) }));
  const unavailableChars = charCards.filter(
    ({ card }) => !card || card.isGrunt,
  ).length;
  if (unavailableChars > 0) {
    reasons.push(
      plural(
        unavailableChars,
        "unavailable character",
        "unavailable characters",
      ),
    );
  }
  if (chars.length !== 10) {
    reasons.push(`needs 10 characters (has ${chars.length})`);
  } else if (
    new Set(chars).size !== 10 ||
    (unavailableChars === 0 &&
      new Set(
        charCards.map(
          ({ card }) => (card.name || "") + (card.alterEgo || ""),
        ),
      ).size !== 10)
  ) {
    reasons.push("duplicate character");
  }

  const tacticCards = tactics.map((id) => ({ id, card: getTactic(id) }));
  const unavailableTactics = tacticCards.filter(({ card }) => !card).length;
  if (unavailableTactics > 0) {
    reasons.push(
      plural(unavailableTactics, "unavailable tactic", "unavailable tactics"),
    );
  }
  if (tactics.length !== 10) {
    reasons.push(`needs 10 tactics (has ${tactics.length})`);
  } else if (
    new Set(tactics).size !== 10 ||
    (unavailableTactics === 0 &&
      new Set(tacticCards.map(({ card }) => card.name)).size !== 10)
  ) {
    reasons.push("duplicate tactic");
  }

  const crisisCards = crises.map((id) => ({ id, card: getCrisis(id) }));
  const unavailableCrises = crisisCards.filter(({ card }) => !card).length;
  if (unavailableCrises > 0) {
    reasons.push(
      plural(
        unavailableCrises,
        "unavailable/rotated crisis",
        "unavailable/rotated crises",
      ),
    );
  }
  const secureCount = crisisCards.filter(
    ({ card }) => card?.type === "Secure",
  ).length;
  const extractCount = crisisCards.filter(
    ({ card }) => card?.type === "Extraction",
  ).length;
  if (crises.length !== 6 && crises.length !== 10) {
    reasons.push(`needs 3+3 or 5+5 official crises (has ${crises.length})`);
  } else if (new Set(crises).size !== crises.length) {
    reasons.push("duplicate crisis");
  } else if (
    unavailableCrises === 0 &&
    (secureCount !== crises.length / 2 || extractCount !== crises.length / 2)
  ) {
    reasons.push(
      `needs ${crises.length / 2} Secure + ${crises.length / 2} Extract (has ${secureCount}+${extractCount})`,
    );
  }

  return {
    playable: reasons.length === 0,
    reasons,
    summary: reasons.join(" · "),
  };
}

export function rosterStoreLookup(catalogStore, rostersStore) {
  if (!catalogStore?.ready || !rostersStore?.cards?.crises?.length) return null;
  return {
    getCharacter: (id) => catalogStore.byId.get(id) || null,
    getTactic: (id) => rostersStore.card("tactics", id) || null,
    getCrisis: (id) => {
      const card = rostersStore.card("crises", id);
      return isOfficialGameCrisis(card) ? card : null;
    },
  };
}
