const { characters: allCharacters } = require("../data/catalog.json");
const {
  tactics: allTactics,
  crises: allCrises,
} = require("../data/roster-cards.json");
const { layouts } = require("../data/map-layouts.json");
const { missionPoints } = require("../map-geometry.js");

const core = allCharacters.filter(
  (card) => card.boxSets.includes("CP143") && !card.isGrunt,
);
const common = [
  "winter-soldier-operative",
  "spectacular-spider-man",
  "doc-ock-sinister-scientist",
];
const crisisIds = [
  "infinity-formula-goes-missing-ca09",
  "deadly-meteors-mutate-civilians-ca09",
  "mutant-madman-turns-city-into-lethal-amusement-park-ca09",
  "strike-team-secures-shield-relay",
  "super-powered-scoundrels-form-sinister-syndicate-ca09",
  "alien-ship-crashes-in-downtown-ca09",
  "mutant-extremists-target-us-senators-ca09",
  "evidence-of-experimental-soldiers-exposed",
  "scientific-samples-found-in-discovered-universe",
  "skrulls-infiltrate-world-leadership-ca09",
];
const genericTactics = [
  "battle-plan",
  "battle-bound",
  "going-all-out",
  "reposition",
  "survival",
];
const presets = [
  {
    id: "avengers",
    name: "Avengers · Earth’s Mightiest",
    characters: [
      ...core
        .filter((card) => card.affiliations.some((a) => a.name === "Avengers"))
        .map((card) => card.slug)
        .filter((slug) => !common.includes(slug)),
      ...common,
      "hulk",
      "vision",
      "hawkeye",
    ],
    tactics: [
      ...genericTactics,
      "stark-armory",
      "repulsor-refraction",
      "helios-laser-bombardment",
      "till-the-end-of-the-line-ca10",
      "go-get-em-tiger",
    ],
    crises: crisisIds,
  },
  {
    id: "cabal",
    name: "Cabal · Earth’s Mightiest",
    characters: [
      ...core
        .filter((card) => card.affiliations.some((a) => a.name === "Cabal"))
        .map((card) => card.slug)
        .filter((slug) => !common.includes(slug)),
      ...common,
      "mystique",
      "sabretooth",
      "mister-sinister",
    ],
    tactics: [
      ...genericTactics,
      "glory-of-ultron",
      "i-am-a-baron-after-all",
      "illicit-tech",
      "well-laid-plans-ca10",
      "heavy-firepower-ca10",
    ],
    crises: crisisIds,
  },
  // Tournament lists from tournaments/data.js (Longshanks, Aug–Nov 2026).
  {
    id: "x-men-tournament",
    name: "Uncanny X-Men · 4-0, 1st of 17",
    characters: [
      "cyclops",
      "colossus",
      "domino",
      "emma-frost",
      "gambit",
      "magik",
      "rogue",
      "shadowcat",
      "storm",
      "quicksilver",
    ],
    tactics: [
      "children-of-the-atom",
      "first-class",
      "headmistress",
      "journey-through-limbo",
      "patch-up-cp143",
      "to-me-my-x-men",
      "xaviers-dream",
      "pardon-me-sugah",
      "indomitable",
      "hold-still",
    ],
    crises: crisisIds,
  },
  {
    id: "brotherhood-tournament",
    name: "Brotherhood of Mutants · 4-0, 1st of 11",
    characters: [
      "magneto",
      "juggernaut",
      "scarlet-witch",
      "colossus",
      "rogue",
      "mystique",
      "the-blob",
      "pyro",
      "toad",
      "exodus",
    ],
    tactics: [
      "asteroid-m",
      "the-books-of-truth",
      "the-pawns-go-first",
      "genetic-superiority",
      "pyrotechnics",
      "no-more-mutants",
      "do-you-know-who-i-am",
      "magnetic-refraction",
      "sacrifice-ca10",
      "patch-up-cp143",
    ],
    crises: crisisIds,
  },
];

const characters = Object.fromEntries(
  allCharacters.map((card) => [card.slug, card]),
);
const tactics = Object.fromEntries(allTactics.map((card) => [card.slug, card]));
const officialCrises = allCrises.filter(
  (card) =>
    card.challengerStatus === "legal" &&
    card.standardTimelineStatus === "legal",
);
const crises = Object.fromEntries(
  officialCrises.map((card) => [card.slug, card]),
);
const allCrisesBySlug = Object.fromEntries(
  allCrises.map((card) => [card.slug, card]),
);
for (const roster of presets) {
  for (const [field, map] of [
    ["characters", characters],
    ["tactics", tactics],
    ["crises", crises],
  ]) {
    for (const id of roster[field]) {
      if (!map[id]) throw Error("Missing Game card " + id);
    }
  }
}
const details = Object.fromEntries(
  Object.keys(characters).map((slug) => [
    slug,
    require("../data/cards/" + slug + ".json"),
  ]),
);

const presentationText = require("node:fs").readFileSync(
  require("node:path").join(__dirname, "../game-card-data.js"),
  "utf8",
);
const presentation = JSON.parse(
  presentationText
    .split("window.MCP_GAME_CARD_DATA=")[1]
    .trim()
    .replace(/;$/, ""),
);
const grantedAttacks = {
  100: presentation.crises["the-montesi-formula-found-ca09"].attacks[0],
  101: presentation.tactics["helios-laser-bombardment"].attacks[0],
  102: presentation.tactics["repulsor-refraction"].attacks[0],
  103: presentation.tactics["illicit-tech"].attacks[0],
  104: presentation.tactics["hold-still"].attacks[0],
  105: {
    type: "energy",
    name: "Inhuman Weapon",
    range: "B3",
    strength: "6",
    powerCost: 0,
    steps: [],
    noModify: true,
    noAddDice: true,
    oncePerTurn: true,
  },
};

const pool = {
  presets,
  characters: Object.fromEntries(
    Object.entries(characters).map(([slug, card]) => [
      slug,
      {
        ...card,
        peerless: (details[slug].statCard.frontSide.superPowers || []).some(
          (power) => /(?:^|,\s*)Peerless(?:,|$)/.test(power.name),
        ),
        leaderships: (details[slug].statCard.frontSide.superPowers || [])
          .filter((power) => power.type === "leadership")
          .map((power) => ({
            name: power.name.split(" (Affiliation:")[0],
            affiliation:
              power.name.match(/\(Affiliation: (.+)\)/)?.[1] ||
              (card.affiliations || [])[0]?.name,
          })),
      },
    ]),
  ),
  tactics,
  crises,
};

function objectives(mission, priorityEdge) {
  return ["secure", "extract"].flatMap((kind) =>
    missionPoints(
      crises[mission[kind]] || allCrisesBySlug[mission[kind]],
      kind,
      layouts,
    ).map((point) => {
      const { x, y } = point;
      const oriented = {
        south: { x, y },
        west: { x: 36 - y, y: x },
        north: { x: 36 - x, y: 36 - y },
        east: { x: y, y: 36 - x },
      }[priorityEdge];
      return { ...point, ...oriented };
    }),
  );
}

module.exports = { pool, details, objectives, grantedAttacks };
