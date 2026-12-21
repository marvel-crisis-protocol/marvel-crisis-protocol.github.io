const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const { autorun, configure } = require("mobx");
configure({ enforceActions: "always" });
const catalog = JSON.parse(fs.readFileSync("data/catalog.json")),
  sets = JSON.parse(fs.readFileSync("data/box-sets.json"));
const ui = () => ({
  actions: {
    showRosterList: () => {},
    showBattleScreen: () => {},
    relatedCard: () => false,
  },
  notify: () => {},
});
async function library(write = () => {}) {
  const { LibraryStore } = await import("../frontend/src/stores/library.js"),
    { validateLibrary } = await import("../frontend/src/validation.js");
  const store = new LibraryStore({
    write,
    validate: (v) =>
      validateLibrary(v, new Map(catalog.characters.map((c) => [c.slug, c]))),
  });
  store.configure({
    characters: new Map(catalog.characters.map((c) => [c.slug, c])),
    boxes: new Map(sets.sets.map((s) => [s.code, s])),
  });
  return store;
}
test("legacy library migrations preserve manual ownership, source provenance, unknown set codes and explicit serialization", async () => {
  const s = await library();
  s.replace({
    version: 1,
    owned: ["hulk"],
    rosters: [],
    wishlist: ["CP170", "CP170", "UNKNOWN99"],
    ui: { draft: 1 },
  });
  assert.deepEqual(s.serialize().wishlist, ["CP170", "UNKNOWN99"]);
  assert.equal(s.serialize().ui, undefined);
  assert.equal(s.status("silk").kind, "planned");
  assert.equal(s.owned.has("silk"), false);
  s.togglePurchased("CP170");
  assert.deepEqual([...s.owned.keys()].sort(), [
    "hulk",
    "silk",
    "spider-ham",
    "spider-man-noir",
  ]);
  assert.deepEqual(s.serialize().manuallyOwned, ["hulk"]);
  assert.deepEqual(s.serialize().wishlist, ["UNKNOWN99"]);
  s.togglePurchased("CP170");
  assert.deepEqual([...s.owned.keys()], ["hulk"]);
});
test("ownership reacts per character and publishes a complete transaction; failed disk writes publish nothing", async () => {
  let fail = false,
    writes = 0;
  const s = await library(() => {
      if (fail) throw Error("quota");
      writes++;
    }),
    silk = [],
    hulk = [];
  const dispose = autorun(() =>
      silk.push([s.owned.has("silk"), s.bought.has("CP170")]),
    ),
    other = autorun(() => hulk.push(s.owned.has("hulk")));
  s.togglePurchased("CP170");
  assert.deepEqual(silk, [
    [false, false],
    [true, true],
  ]);
  assert.deepEqual(hulk, [false]);
  const before = JSON.stringify(s.serialize());
  fail = true;
  assert.equal(s.togglePurchased("CP170"), false);
  assert.equal(JSON.stringify(s.serialize()), before);
  assert.equal(writes, 1);
  assert.equal(silk.length, 2);
  dispose();
  other();
});
test("overlapping box sources and manual ownership survive unbuying independently", async () => {
  const s = await library();
  s.configure({
    boxes: new Map([
      ["BOXA", { characters: [{ slug: "hulk" }, { slug: "silk" }] }],
      ["BOXB", { characters: [{ slug: "silk" }] }],
    ]),
  });
  s.setOwned("hulk", true);
  s.togglePurchased("BOXA");
  s.togglePurchased("BOXB");
  s.togglePurchased("BOXA");
  assert.deepEqual([...s.owned.keys()].sort(), ["hulk", "silk"]);
  s.togglePurchased("BOXB");
  assert.deepEqual([...s.owned.keys()], ["hulk"]);
});
test("corrupt library cannot be overwritten by an incidental action; a validated restore unlocks it", async () => {
  let writes = 0;
  const s = await library(() => writes++);
  s.blockWrites();
  assert.equal(s.setOwned("hulk", true), false);
  assert.equal(writes, 0);
  s.replace({ version: 1, owned: ["silk"], rosters: [] });
  assert.equal(s.setOwned("hulk", true), true);
});
test("invalid purchase fields, unknown manual characters and broken roster references are rejected", async () => {
  const { validateLibrary: validate } =
      await import("../frontend/src/validation.js"),
    characters = new Map(catalog.characters.map((c) => [c.slug, c])),
    base = { version: 1, owned: [], rosters: [] };
  for (const bad of [null, "CP170", [1], ["../../secret"], ["cp170"]])
    assert.throws(() => validate({ ...base, wishlist: bad }, characters));
  assert.throws(() =>
    validate({ ...base, manuallyOwned: ["unknown"] }, characters),
  );
  assert.throws(() =>
    validate(
      {
        ...base,
        rosters: [{ id: "x", name: "x", characters: [], groups: ["none"] }],
      },
      characters,
    ),
  );
});
test("roster save failures retain the draft; external changes require conflict resolution", async () => {
  let fail = false;
  const lib = await library(() => {
      if (fail) throw Error("quota");
    }),
    { RosterStore } = await import("../frontend/src/stores/rosters.js");
  const c = {
      affiliations: [],
      rows: catalog.characters,
      byId: new Map(catalog.characters.map((c) => [c.slug, c])),
    },
    r = new RosterStore(lib, c, ui());
  lib.replace({
    version: 1,
    owned: [],
    groups: [],
    rosters: [{ id: "r", name: "Original", characters: ["hulk"] }],
  });
  r.open("r");
  r.setField("name", "Draft");
  fail = true;
  assert.equal(r.save(), false);
  assert.equal(r.draft.name, "Draft");
  assert.equal(lib.snapshot.rosters[0].name, "Original");
  fail = false;
  lib.replace({
    ...lib.serialize(),
    rosters: [{ ...lib.snapshot.rosters[0], name: "Other tab" }],
  });
  r.externalChanged();
  assert.equal(r.conflict, true);
  assert.equal(r.save(), false);
  assert.equal(r.dialog.type, "conflict");
  assert.equal(r.save(true), true);
  assert.equal(lib.snapshot.rosters[0].name, "Draft");
});
async function battleFixture() {
  const lib = await library(),
    { CatalogStore } = await import("../frontend/src/stores/catalog.js"),
    { RosterStore } = await import("../frontend/src/stores/rosters.js"),
    { BattleStore } = await import("../frontend/src/stores/battle.js"),
    c = new CatalogStore(lib),
    view = ui();
  c.load(catalog);
  lib.replace({
    version: 1,
    owned: [],
    groups: [],
    rosters: [
      {
        id: "r",
        name: "Test",
        characters: ["captain-america"],
        tactics: [],
        crises: [],
      },
    ],
  });
  const r = new RosterStore(lib, c, view),
    storage = { setItem: () => {}, getItem: () => null },
    s = new BattleStore(
      lib,
      c,
      r,
      view,
      { showGame: () => {}, forget: () => {} },
      storage,
    );
  s.configure(
    {
      Core: require("../battle-core.js"),
      Geometry: require("../map-geometry.js"),
      Phase: require("../power-phase.js"),
      Summary: require("../battle-card-summary.js"),
    },
    null,
  );
  s.prepare("r");
  return { s, c };
}
test("the final async fighter load enables starting without a second input; late loads do not edit another match", async () => {
  const { s, c } = await battleFixture();
  let release;
  c.fetcher = () => new Promise((r) => (release = r));
  s.openPicker("mine", "characters");
  const pending = s.pick("captain-america", true);
  assert.equal(s.busy, 1);
  assert.equal(s.current.mine.fighters.length, 0);
  release({
    ok: true,
    json: async () =>
      JSON.parse(fs.readFileSync("data/cards/captain-america.json")),
  });
  await pending;
  assert.equal(s.busy, 0);
  assert.equal(s.current.mine.fighters.length, 1);
  s.start();
  assert.equal(s.current.status, "active");
  const f = s.current.mine.fighters[0];
  s.counter(f.id, "hp", -1);
  assert.equal(s.current.mine.fighters[0].hp, f.hp - 1);
  s.undo();
  assert.equal(s.current.mine.fighters[0].hp, f.hp);
});
test("map actions reject out-of-bounds coordinates and persist added, moved and deleted pins", async () => {
  const { s, c } = await battleFixture(),
    { MapStore } = await import("../frontend/src/stores/map.js"),
    map = new MapStore(s, c, ui());
  map.load(JSON.parse(fs.readFileSync("data/map-layouts.json")));
  s.setLocation("view", "map");
  map.add();
  const id = map.selected;
  assert.equal(map.points[0].id, id);
  map.setField("x", "40");
  map.setField("y", "10");
  map.applyCoordinates();
  assert.equal(map.points[0].x, 18);
  map.setField("x", "10");
  map.applyCoordinates();
  assert.equal(map.points[0].x, 10);
  assert.equal(map.remove(id), true);
  assert.equal(map.points.length, 0);
});

test("immediate roster membership saves update the draft baseline without discarding other unsaved edits", async () => {
  const lib = await library(),
    { RosterStore } = await import("../frontend/src/stores/rosters.js"),
    r = new RosterStore(lib, { affiliations: [] }, ui());
  lib.replace({
    version: 1,
    owned: [],
    rosters: [{ id: "r", name: "Saved", characters: [] }],
  });
  r.open("r");
  const saved = {
    ...lib.snapshot.rosters[0],
    characters: ["hulk"],
    updatedAt: "now",
  };
  lib.commit({ ...lib.snapshot, rosters: [saved] });
  r.syncMembership(saved, "hulk", true);
  assert.equal(r.dirty, false);
  r.setField("name", "Unsaved name");
  const next = { ...saved, characters: ["hulk", "silk"], updatedAt: "later" };
  lib.commit({ ...lib.snapshot, rosters: [next] });
  r.syncMembership(next, "silk", true);
  assert.equal(r.dirty, true);
  assert.equal(r.draft.name, "Unsaved name");
});

test("tactics album reflects local collection boxes, loose tactics, and frozen pocket order", async () => {
  const lib = await library(),
    { PurchaseStore } = await import("../frontend/src/stores/purchases.js"),
    { AlbumStore } = await import("../frontend/src/stores/album.js"),
    { validateLibrary: validate } = await import(
      "../frontend/src/validation.js"
    ),
    rawCards = JSON.parse(fs.readFileSync("data/roster-cards.json")).tactics,
    cardBySlug = new Map(rawCards.map((c) => [c.slug, c])),
    purchases = new PurchaseStore(lib);
  purchases.load(sets);
  const album = new AlbumStore(
    lib,
    purchases,
    { cards: { tactics: rawCards }, card: (_, slug) => cardBySlug.get(slug) },
    { rows: catalog.characters },
  );
  // Empty collection -> empty album.
  assert.deepEqual(album.slots, []);
  assert.equal(album.usedPages, 0);
  assert.deepEqual(album.added, []);
  // Buying a box populates the album and reports new keys to freeze.
  lib.togglePurchased("CP04");
  assert.equal(album.slots.length, 3);
  assert.equal(album.usedPages, 1);
  assert.equal(album.added.length, 3);
  assert.equal(lib.appendAlbum(album.added), true);
  assert.deepEqual(album.added, []);
  const initialNumbers = new Map(album.slots.map((s) => [s.key, s.number]));
  // Adding a loose card appends to the end without shifting existing numbers.
  assert.equal(album.addLoose("fall-back"), true);
  assert.equal(lib.appendAlbum(album.added), true);
  for (const [key, num] of initialNumbers)
    assert.equal(
      album.slots.find((s) => s.key === key)?.number,
      num,
    );
  assert.equal(album.slots.find((s) => s.slug === "fall-back")?.number, 4);
  // Removing the loose card and unbuying the box empties the album again.
  lib.setLooseTactic("fall-back", false);
  lib.togglePurchased("CP04");
  assert.deepEqual(album.slots, []);
  assert.equal(album.usedPages, 0);
  // Validation rejects malformed album fields.
  const chars = new Map(catalog.characters.map((c) => [c.slug, c])),
    base = { version: 1, owned: [], rosters: [] };
  for (const bad of [null, "a", [1], ["UPPER"], ["../bad"]]) {
    assert.throws(() => validate({ ...base, albumOrder: bad }, chars));
    assert.throws(() => validate({ ...base, looseTactics: bad }, chars));
  }
});

test("album store persists 2x2..4x4 layout and manages card, page, and all-card print selections", async () => {
  const lib = await library(),
    { PurchaseStore } = await import("../frontend/src/stores/purchases.js"),
    { AlbumStore } = await import("../frontend/src/stores/album.js"),
    rawCards = JSON.parse(fs.readFileSync("data/roster-cards.json")).tactics,
    cardBySlug = new Map(rawCards.map((c) => [c.slug, c])),
    purchases = new PurchaseStore(lib),
    mem = new Map(),
    storage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, v),
    };
  purchases.load(sets);
  lib.togglePurchased("CP01");
  const album = new AlbumStore(
    lib,
    purchases,
    { cards: { tactics: rawCards }, card: (_, slug) => cardBySlug.get(slug) },
    { rows: catalog.characters },
    storage,
  );
  assert.equal(album.cols, 4);
  assert.equal(album.rows, 2);
  assert.equal(album.pocketsPerPage, 8);
  // Switch to 2x2 (4 per page) and verify persistence + clamping.
  album.setPage(2);
  const firstOnPage2 = album.pageSlots[0].number;
  album.setLayout(2, 2);
  assert.equal(album.pocketsPerPage, 4);
  assert.equal(album.page, Math.ceil(firstOnPage2 / 4));
  // Reloading store restores 2x2 layout.
  const reloaded = new AlbumStore(
    lib,
    purchases,
    { cards: { tactics: rawCards }, card: (_, slug) => cardBySlug.get(slug) },
    { rows: catalog.characters },
    storage,
  );
  assert.equal(reloaded.cols, 2);
  assert.equal(reloaded.rows, 2);
  // Switch to 4x4 (16 per page).
  album.setLayout(4, 4);
  assert.equal(album.pocketsPerPage, 16);
  // Out-of-range values are ignored.
  album.setLayout(1, 5);
  assert.equal(album.cols, 4);
  assert.equal(album.rows, 4);
  // Print selection: open pre-selects current page, togglePage/toggleCard/all/clear work.
  album.setLayout(2, 2);
  album.setPage(1);
  album.openPrint();
  assert.equal(album.selectedPrintSlots.length, 4);
  album.togglePrintPage(2);
  assert.equal(album.selectedPrintSlots.length, 8);
  album.togglePrintCard(album.slots[0].number);
  assert.equal(album.selectedPrintSlots.length, 7);
  album.selectAllPrint();
  assert.equal(album.selectedPrintSlots.length, album.printableSlots.length);
  album.clearPrint();
  assert.equal(album.selectedPrintSlots.length, 0);
  assert.equal(album.startPrint(), false);
  // Start print builds alternating front/back sheets.
  album.selectCurrentPagePrint();
  assert.equal(album.startPrint(), true);
  assert.equal(album.printJob.pages.length, 2);
  assert.equal(album.printJob.pages[0].side, "front");
  assert.equal(album.printJob.pages[1].side, "back");
  assert.equal(album.printJob.showNumbers, true);
});
