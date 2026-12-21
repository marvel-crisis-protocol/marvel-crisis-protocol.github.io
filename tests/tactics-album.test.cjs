const { test } = require("node:test"),
  assert = require("node:assert/strict");
let A, P;
test.before(async () => {
  A = await import("../frontend/src/tactics-album.js");
  P = await import("../frontend/src/album-print.js");
});
const characters = [
  { slug: "carnage", name: "Carnage", affiliations: [{ name: "Spider Foes" }, { name: "Cabal" }] },
  { slug: "loki", name: "Loki, God of Mischief", alterEgo: "Loki Laufeyson", affiliations: [{ name: "Asgard" }] },
];
const cards = {
  "foes-plan": { name: "Foes Plan", affiliation: { name: "Spider Foes" } },
  "carnage-rules": { name: "Carnage Rules", requirementsItems: { mandatory_character: ["carnage"] } },
  "trick": { name: "Trick", requirementsItems: { mandatory_alter_ego: ["Loki Laufeyson"] } },
  "dig-in": { name: "Dig In", requirementsItems: {} },
};
const boxes = {
  A: { name: "Box A", tactics: [{ slug: "dig-in", name: "Dig In", amount: 1 }, { slug: "carnage-rules", name: "Carnage Rules", amount: 1 }] },
  B: { name: "Box B", tactics: [{ slug: "foes-plan", name: "Foes Plan", amount: 2 }, { slug: "trick", name: "Trick", amount: 1 }, { slug: "dig-in", name: "Dig In", amount: 1, artwork: "dig-in-2" }] },
};
const build = (codes) => A.buildTacticsAlbum(codes, (c) => boxes[c], (s) => cards[s], characters);
test("each distinct artwork gets its own number, grouped by affiliation", () => {
  boxes.E = { name: "Box E", tactics: [{ slug: "dig-in", name: "Dig In", amount: 1 }] };
  const album = build(["A", "B", "E"]);
  assert.deepEqual(
    album.map((s) => [s.number, s.group, s.name, s.box]),
    [
      [1, "Asgard", "Trick", "B"],
      [2, "Spider Foes", "Foes Plan", "B"],
      [3, "Spider Foes", "Carnage Rules", "A"],
      [4, A.GENERAL_GROUP, "Dig In", "A"],
      [5, A.GENERAL_GROUP, "Dig In", "B"],
    ],
  );
  assert.equal(album[4].artwork, "dig-in-2");
  assert.match(album[4].art, /card_backs\/dig-in-2\.png$/);
  assert.match(album[3].art, /card_backs\/dig-in\.png$/);
  assert.equal(album[2].character, "Carnage");
});
test("pages hold eight pockets, two pages per sheet", () => {
  boxes.C = {
    name: "Big",
    tactics: Array.from({ length: 17 }, (_, i) => ({ slug: "dig-in", name: "Dig In", amount: 1, artwork: "dig-in-" + (i + 10) })),
  };
  const album = build(["C"]);
  assert.deepEqual(
    [album[0], album[7], album[8], album[16]].map((s) => [s.page, s.sheet, s.side, s.pocket]),
    [[1, 1, "A", 1], [1, 1, "A", 8], [2, 1, "B", 1], [3, 2, "A", 1]],
  );
  assert.equal(A.pageLabel(4), "Sheet 2 · Side B");
});
test("search matches names case-insensitively and ignores curly quotes", () => {
  cards["giants"] = { name: "Giant‘s Blood", affiliation: { name: "Asgard" } };
  boxes.D = { name: "D", tactics: [{ slug: "giants", name: "Giant‘s Blood", amount: 1 }] };
  const album = build(["A", "D"]);
  assert.deepEqual(A.searchAlbum(album, "CARN").map((s) => s.name), ["Carnage Rules"]);
  assert.deepEqual(A.searchAlbum(album, "giant's").map((s) => s.name), ["Giant‘s Blood"]);
  assert.deepEqual(A.searchAlbum(album, "  "), []);
});
test("saved order keeps numbers; new cards go to the end, missing ones leave holes", () => {
  const sorted = (codes) => A.collectTactics(codes, (c) => boxes[c], (s) => cards[s], characters);
  const first = A.numberAlbum(sorted(["B"]));
  assert.deepEqual(first.added, first.order);
  const later = A.numberAlbum(sorted(["A", "B"]), first.order);
  assert.deepEqual(
    later.slots.map((s) => [s.number, s.name, s.box]),
    [
      [1, "Trick", "B"],
      [2, "Foes Plan", "B"],
      [3, "Dig In", "B"],
      [4, "Carnage Rules", "A"],
      [5, "Dig In", "A"],
    ],
  );
  assert.deepEqual(later.added, ["carnage-rules", "dig-in"]);
  const without = A.numberAlbum(sorted(["A"]), later.order);
  assert.deepEqual(without.slots.map((s) => s.number), [4, 5]);
  assert.deepEqual(without.added, []);
});
test("search also finds cards by the characters they name", () => {
  cards["fan"] = {
    name: "Fan Club",
    requirementsItems: { mandatory_character_with_alter_ego: ["carnage|Cletus Kasady"] },
  };
  boxes.F = { name: "F", tactics: [{ slug: "fan", name: "Fan Club", amount: 1 }] };
  const album = build(["F"]);
  assert.deepEqual(A.searchAlbum(album, "cletus").map((s) => s.name), ["Fan Club"]);
  assert.deepEqual(A.searchAlbum(album, "carnage").map((s) => s.name), ["Fan Club"]);
});
test("cards owned without a box join like any other card", () => {
  const sorted = A.collectTactics(["A"], (c) => boxes[c], (s) => cards[s], characters, ["foes-plan", "dig-in"]);
  const loose = sorted.filter((s) => s.loose);
  assert.deepEqual(loose.map((s) => [s.slug, s.boxName]), [["foes-plan", A.LOOSE_BOX]]);
});
test("formatAlbumNumbers compacts runs of three or more consecutive numbers", () => {
  assert.equal(A.formatAlbumNumbers([]), "");
  assert.equal(A.formatAlbumNumbers([7]), "7");
  assert.equal(A.formatAlbumNumbers([18, 19]), "18, 19");
  assert.equal(A.formatAlbumNumbers([185, 186, 187, 188, 189]), "185–189");
  assert.equal(A.formatAlbumNumbers([3, 18, 19, 40, 41, 42, 99]), "3, 18, 19, 40–42, 99");
});
test("numberAlbum reflows pages and pockets for custom grid sizes from 2x2 to 4x4 without changing numbers", () => {
  boxes.G = {
    name: "Grid",
    tactics: Array.from({ length: 17 }, (_, i) => ({
      slug: "dig-in",
      name: "Dig In",
      amount: 1,
      artwork: "grid-" + String(i + 1).padStart(2, "0"),
    })),
  };
  const sorted = A.collectTactics(["G"], (c) => boxes[c], (s) => cards[s], characters);
  const g2x2 = A.numberAlbum(sorted, [], 4).slots;
  assert.deepEqual(
    [g2x2[0], g2x2[3], g2x2[4], g2x2[16]].map((s) => [s.number, s.page, s.pocket]),
    [[1, 1, 1], [4, 1, 4], [5, 2, 1], [17, 5, 1]],
  );
  const g4x4 = A.numberAlbum(sorted, [], 16).slots;
  assert.deepEqual(
    [g4x4[0], g4x4[15], g4x4[16]].map((s) => [s.number, s.page, s.pocket]),
    [[1, 1, 1], [16, 1, 16], [17, 2, 1]],
  );
});
test("buildPrintSheets creates alternating front/back 3x3 pages mirrored for long-edge and short-edge duplex", () => {
  const slots = [5, 2, 1, 10, 4, 3, 6, 7, 8, 9, 11].map((n) => ({ number: n, name: "Card " + n }));
  const longPages = P.buildPrintSheets(slots, { flipEdge: "long" });
  assert.equal(longPages.length, 4);
  // Sheet 1 front: 1..9 in order
  assert.deepEqual(
    longPages[0].cells.map((c) => c?.number ?? null),
    [1, 2, 3, 4, 5, 6, 7, 8, 9],
  );
  // Sheet 1 back (long-edge): each row reversed horizontally
  assert.deepEqual(
    longPages[1].cells.map((c) => c?.number ?? null),
    [3, 2, 1, 6, 5, 4, 9, 8, 7],
  );
  // Sheet 2 front: 10, 11 + 7 empty cells
  assert.deepEqual(
    longPages[2].cells.map((c) => c?.number ?? null),
    [10, 11, null, null, null, null, null, null, null],
  );
  // Sheet 2 back (long-edge): empty cell on left, 11 in middle, 10 on right
  assert.deepEqual(
    longPages[3].cells.map((c) => c?.number ?? null),
    [null, 11, 10, null, null, null, null, null, null],
  );
  // Short-edge: rows reversed vertically, columns preserved
  const shortPages = P.buildPrintSheets(slots.slice(0, 2), { flipEdge: "short" });
  assert.deepEqual(
    shortPages[0].cells.map((c) => c?.number ?? null),
    [2, 5, null, null, null, null, null, null, null],
  );
  assert.deepEqual(
    shortPages[1].cells.map((c) => c?.number ?? null),
    [null, null, null, null, null, null, 2, 5, null],
  );
  assert.deepEqual(P.buildPrintSheets([]), []);
});
