const { test } = require("node:test");
const assert = require("node:assert/strict");
const catalog = require("../data/catalog.json");
const rawCards = require("../data/roster-cards.json");
let codec, cardIndex, cards, create;
test.before(async () => {
  create = (await import("../frontend/src/roster-code.js"))
    .createRosterCodeCodec;
  const { latestCards, latestGems } = await import("../frontend/src/validation.js");
  cards = {
    tactics: latestCards(rawCards.tactics),
    crises: latestCards(rawCards.crises),
    gems: latestGems(rawCards.tactics),
  };
  cardIndex = new Map();
  for (const kind of ["tactics", "crises"]) {
    const families = new Map(
      cards[kind].map((c) => [c.cardFamily || c.name, c]),
    );
    for (const row of rawCards[kind])
      cardIndex.set(
        kind + ":" + row.slug,
        families.get(row.cardFamily || row.name) || row,
      );
  }
  const gemFamilies = new Map(
    cards.gems.map((c) => [c.cardFamily || c.name, c]),
  );
  for (const row of rawCards.tactics) {
    if (!row.isInfinityGem) continue;
    const canonicalGem = gemFamilies.get(row.cardFamily || row.name) || row;
    cardIndex.set("gems:" + row.slug, canonicalGem);
    cardIndex.set("tactics:" + row.slug, canonicalGem);
  }
  codec = create({
    characters: catalog.characters,
    cards: rawCards,
    canonical: (kind, slug) => cardIndex.get(kind + ":" + slug)?.slug || slug,
  });
});
const roster = () => ({
  id: "private-local-id",
  name: "Мой ростер · Халк 🟢",
  affiliation: "Avengers",
  characters: ["hulk", "iron-man"],
  tactics: ["gamma-launch"],
  crises: ["infinity-formula-goes-missing"],
  groups: ["private-group"],
  tournamentSource: { player: "private provenance" },
});

test("MCT codes use public exchange identifiers and canonicalize old printings; Jarvis URLs and whitespace are accepted", () => {
  const decoded = codec.decode(" 00040101,\n00010201, 00010302 ");
  assert.deepEqual(decoded.characters, ["hulk"]);
  assert.deepEqual(decoded.tactics, ["avengers-assemble-ca10"]);
  assert.deepEqual(decoded.crises, ["infinity-formula-goes-missing-ca09"]);
  assert.equal(codec.encode(decoded), "00040101,00010201,00010302");
  assert.deepEqual(
    codec.decode(
      "https://www.jarvis-protocol.com/roster-validator?mctCode=00040101%2C00010201%2C00010302",
    ),
    decoded,
  );
  const duplicatePrinting = codec.decode("00040101,00010201,00010201");
  assert.equal(duplicatePrinting.tactics.length, 1);
});

test("a real Longshanks roster with ten characters, ten tactics and ten crises imports completely", () => {
  const sample =
    "00010102,00380101,00010103,00040101,00010107,00690101,00470101,01580101,10040102,01680102,00010201,00690201,00520202,00010213,00010214,00570202,00050203,01580205,01430201,01680201,00010302,20230303,20230310,20130307,20130302,20130305,20230308,20230307,20230306,00050301";
  const value = codec.decode(sample);
  assert.equal(value.characters.length, 10);
  assert.equal(value.tactics.length, 10);
  assert.equal(value.crises.length, 10);
  assert(value.characters.includes("hulk"));
  assert.deepEqual(codec.decode(codec.encode(value)), value);
});

test("Companion codes preserve Unicode names, affiliation and membership across devices without local data", () => {
  const source = roster();
  const code = codec.encode(source, "companion");
  assert.match(code, /^MCP1\.[\w-]+$/);
  const value = codec.decode(code);
  assert.equal(value.name, source.name);
  assert.equal(value.affiliation, source.affiliation);
  assert.deepEqual(value.characters, source.characters);
  assert.deepEqual(value.tactics, ["gamma-launch-ca10"]);
  assert.deepEqual(value.crises, ["infinity-formula-goes-missing-ca09"]);
  assert.deepEqual(value.groups, []);
  assert.equal(value.id, undefined);
  assert.equal(value.tournamentSource, undefined);
  assert.equal(codec.encode(value, "companion"), code);
});

test("Infinity Gems decode from standalone and hyphenated Jarvis codes and round-trip in both formats", () => {
  const standalone = codec.decode("00150101,00250103");
  assert.deepEqual(standalone.characters, ["corvus-glaive"]);
  assert.deepEqual(standalone.gems, ["infinity-gem-reality-ca10"]);
  assert.equal(codec.encode(standalone), "00150101,00250103");

  const hyphenated = codec.decode("00150101-00250103");
  assert.deepEqual(hyphenated, standalone);

  const multiGem = codec.decode("01910101-01910104-00250101");
  assert.deepEqual(multiGem.characters, ["adam-warlock"]);
  assert.deepEqual(multiGem.gems, [
    "infinity-gem-bonded-soul",
    "infinity-gem-mind-ca10",
  ]);
  assert.equal(codec.encode(multiGem), "01910101,01910104,00250101");

  const realLongshanksWithGems = codec.decode(
    "https://www.jarvis-protocol.com/roster-validator?mctCode=00480101%2C01440101%2C00230101%2C00650101%2C02450103%2C01860102%2C00150101-00250103%2C00150102%2C00740101%2C00940101%2C00480202%2C00480203%2C00570202%2C01430202%2C01860202%2C00150202%2C00010215%2C00050203%2C01070202%2C00470203%2C20230303%2C00010301%2C20130302%2C20230302%2C20130310%2C20230307%2C20130309%2C20130303%2C00420301%2C00010304",
  );
  assert.equal(realLongshanksWithGems.characters.length, 10);
  assert.equal(realLongshanksWithGems.tactics.length, 10);
  assert.equal(realLongshanksWithGems.crises.length, 10);
  assert.deepEqual(realLongshanksWithGems.gems, ["infinity-gem-reality-ca10"]);
  assert.deepEqual(
    codec.decode(codec.encode(realLongshanksWithGems)),
    realLongshanksWithGems,
  );

  const companion = codec.encode(
    { ...roster(), gems: ["infinity-gem-reality", "infinity-gem-power"] },
    "companion",
  );
  const fromCompanion = codec.decode(companion);
  assert.deepEqual(fromCompanion.gems, [
    "infinity-gem-reality-ca10",
    "infinity-gem-power-cp222",
  ]);
  assert.equal(codec.encode(fromCompanion, "companion"), companion);

  // Even without a custom gem canonicalizer, duplicate printings sharing an exportCode stay unambiguous.
  const defaultCanonicalCodec = create({
    characters: catalog.characters,
    cards: rawCards,
  });
  assert.deepEqual(defaultCanonicalCodec.decode("00250103,00250102").gems, [
    "infinity-gem-reality-ca10",
    "infinity-gem-power-cp222",
  ]);
});

test("separate Prime Sentinel copies remain distinct; unsupported grunts, invalid gem attachments, unknown IDs and malformed codes fail without partial lists", () => {
  assert.deepEqual(codec.decode("20230101,20230102").characters, [
    "prime-sentinel-1",
    "prime-sentinel-2",
  ]);
  for (const text of [
    "",
    "0004010",
    "00040101,",
    "00040101 garbage",
    "00040101,99999999",
    "00040101,00040101",
    "00040101-00010201",
    "00010201-00250103",
    "00150101-99999999",
    "00150101-",
    "MCP2.abc",
    "MCP1.%bad",
    "MCP1.YQ",
    "x".repeat(20001),
    "https://example.com/?mctCode=00040101",
  ])
    assert.throws(() => codec.decode(text), Error, text.slice(0, 40));
  const payload = (value) =>
    "MCP1." + Buffer.from(JSON.stringify(value)).toString("base64url");
  assert.throws(
    () => codec.decode(payload(["Name", "", ["unknown"], [], []])),
    /not found/,
  );
  assert.throws(
    () => codec.decode(payload(["Name", "", ["hand-ninjas-grunts"], [], []])),
    /not supported in a roster/,
  );
  assert.throws(
    () => codec.decode(payload(["Name", "", ["hulk"], "not-an-array", []])),
    /Invalid/,
  );
  assert.throws(
    () => codec.decode(payload(["x".repeat(101), "", [], [], []])),
    /name/,
  );
  assert.throws(
    () => codec.decode(payload(["Name", "", ["hulk"], [], [], ["unknown-gem"]])),
    /Infinity Gem not found/,
  );
});

test("cards without a public exchange code still round-trip through Companion format", () => {
  const crisis = cards.crises.find((c) => !c.exportCode);
  assert(crisis);
  const value = { ...roster(), crises: [crisis.slug] };
  assert.throws(() => codec.encode(value), /Choose the MCP Companion format/);
  assert.deepEqual(codec.decode(codec.encode(value, "companion")).crises, [
    crisis.slug,
  ]);
});
test("ambiguous public identifiers fail only that exchange and leave Companion codes usable", () => {
  const local = create({
    characters: [
      { slug: "a", name: "A", exportCode: "12345678" },
      { slug: "b", name: "B", exportCode: "12345678" },
    ],
    cards: { tactics: [], crises: [] },
  });
  const value = {
    name: "Example",
    affiliation: "",
    characters: ["a"],
    tactics: [],
    crises: [],
  };
  assert.throws(() => local.decode("12345678"), /Ambiguous card code/);
  assert.throws(() => local.encode(value), /Choose the MCP Companion format/);
  assert.deepEqual(local.decode(local.encode(value, "companion")).characters, [
    "a",
  ]);
});

async function stores(write = () => {}) {
  const { LibraryStore } = await import("../frontend/src/stores/library.js");
  const { RosterStore } = await import("../frontend/src/stores/rosters.js");
  const { validateLibrary } = await import("../frontend/src/validation.js");
  const byId = new Map(catalog.characters.map((c) => [c.slug, c]));
  const library = new LibraryStore({
    write,
    validate: (value) => validateLibrary(value, byId),
  });
  library.configure({ characters: byId });
  library.replace({
    version: 1,
    owned: ["hulk"],
    groups: [{ id: "private-group", name: "Local" }],
    rosters: [roster()],
  });
  const ui = { notify() {}, actions: { showRosterList() {} } };
  const store = new RosterStore(
    library,
    { rows: catalog.characters, byId, affiliations: [] },
    ui,
  );
  store.configure({
    cards,
    codeCards: rawCards,
    index: cardIndex,
    archiveAffiliations: [],
  });
  return { library, store };
}

test("import creates a fresh unsaved draft, preserves the library, and failed saves keep the imported draft", async () => {
  let fail = true;
  const { library, store } = await stores(() => {
    if (fail) throw Error("quota");
  });
  const before = JSON.stringify(library.snapshot);
  store.showCodeImport();
  store.setCodeInput("00040101,99999999");
  assert.equal(store.importCode(), false);
  assert.match(store.dialog.error, /Unknown card codes/);
  assert.equal(store.draft, null);
  store.setCodeInput(codec.encode(roster(), "companion"));
  assert.equal(store.importCode(), true);
  assert.equal(store.dialog, null);
  assert.notEqual(store.draft.id, "private-local-id");
  assert.deepEqual([...store.draft.groups], []);
  assert.equal(JSON.stringify(library.snapshot), before);
  assert.equal(store.save(), false);
  assert.equal(store.draft.name, roster().name);
  fail = false;
  assert.equal(store.save(), true);
  assert.equal(library.snapshot.rosters.length, 2);
  assert.deepEqual(library.snapshot.owned, ["hulk"]);
  assert.equal(
    library.snapshot.rosters.find((r) => r.id === "private-local-id").name,
    roster().name,
  );
});

test("export includes unsaved edits; importing another roster uses the existing save/discard guard", async () => {
  const { library, store } = await stores();
  store.open("private-local-id");
  store.setField("name", "Unsaved changes");
  store.showCode(undefined, "companion");
  assert.equal(codec.decode(store.dialog.code).name, "Unsaved changes");
  store.closeDialog();
  store.showCodeImport();
  store.setCodeInput("00040101");
  store.importCode();
  assert.equal(store.dialog.type, "leave");
  store.closeDialog();
  assert.equal(store.draft.name, "Unsaved changes");
  store.showCodeImport();
  store.setCodeInput("00040101");
  store.importCode();
  store.leaveWith(false);
  assert.equal(store.draft.name, "Imported Roster");
  assert.equal(store.dirty, true);
  assert.equal(library.snapshot.rosters.length, 1);
  assert.equal(library.snapshot.rosters[0].name, roster().name);
});

test("RosterStore imports, persists and re-exports rosters with Infinity Gems", async () => {
  const { library, store } = await stores();
  store.showCodeImport();
  store.setCodeInput("00150101,00250103");
  assert.equal(store.importCode(), true);
  assert.deepEqual([...store.draft.characters], ["corvus-glaive"]);
  assert.deepEqual([...store.draft.gems], ["infinity-gem-reality-ca10"]);
  store.setField("name", "Corvus Reality");
  assert.equal(store.save(), true);
  const saved = library.snapshot.rosters.find((r) => r.name === "Corvus Reality");
  assert.deepEqual(saved.gems, ["infinity-gem-reality-ca10"]);
  store.showCode(saved.id, "mct");
  assert.equal(store.dialog.code, "00150101,00250103");
  store.setCodeFormat("companion");
  assert.deepEqual(codec.decode(store.dialog.code).gems, [
    "infinity-gem-reality-ca10",
  ]);
});
