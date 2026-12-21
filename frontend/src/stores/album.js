import { makeAutoObservable, observable, observableRef } from "mobx";
import {
  ALBUM_DEFAULT_COLS,
  ALBUM_DEFAULT_ROWS,
  ALBUM_PAGES,
  clampGridDim,
  collectTactics,
  formatAlbumNumbers,
  matchesQuery,
  numberAlbum,
  searchAlbum,
} from "../tactics-album.js";
import { buildPrintSheets } from "../album-print.js";
const LAYOUT_KEY = "mcp-companion-album-layout-v1";
function readLayout(storage) {
  try {
    const raw = storage?.getItem?.(LAYOUT_KEY);
    if (!raw) return { cols: ALBUM_DEFAULT_COLS, rows: ALBUM_DEFAULT_ROWS };
    const parsed = JSON.parse(raw);
    return {
      cols: clampGridDim(parsed?.cols, ALBUM_DEFAULT_COLS),
      rows: clampGridDim(parsed?.rows, ALBUM_DEFAULT_ROWS),
    };
  } catch {
    return { cols: ALBUM_DEFAULT_COLS, rows: ALBUM_DEFAULT_ROWS };
  }
}
export class AlbumStore {
  page = 1;
  query = "";
  highlight = null;
  cols = ALBUM_DEFAULT_COLS;
  rows = ALBUM_DEFAULT_ROWS;
  printOpen = false;
  printSelected = observable.set([], { deep: false });
  printPaper = "a4";
  printFlip = "long";
  printNumbers = true;
  printFilter = "";
  printJob = null;
  constructor(library, purchases, rosters, catalog, storage = null) {
    this.library = library;
    this.purchases = purchases;
    this.rosters = rosters;
    this.catalog = catalog;
    this.storage = storage;
    const saved = readLayout(storage);
    this.cols = saved.cols;
    this.rows = saved.rows;
    makeAutoObservable(
      this,
      {
        library: false,
        purchases: false,
        rosters: false,
        catalog: false,
        storage: false,
        printJob: observableRef,
      },
      { autoBind: true },
    );
  }
  get pocketsPerPage() {
    return this.cols * this.rows;
  }
  setLayout(cols, rows) {
    const nextCols = clampGridDim(cols, this.cols),
      nextRows = clampGridDim(rows, this.rows);
    if (nextCols === this.cols && nextRows === this.rows) return;
    const anchor = this.pageSlots[0]?.number || null;
    this.cols = nextCols;
    this.rows = nextRows;
    try {
      this.storage?.setItem?.(
        LAYOUT_KEY,
        JSON.stringify({ cols: nextCols, rows: nextRows }),
      );
    } catch {}
    if (anchor != null) {
      this.page = Math.ceil(anchor / this.pocketsPerPage);
    } else {
      this.page = Math.min(this.lastPage, Math.max(1, this.page));
    }
    this.highlight = null;
  }
  collect(includeManual = true) {
    return collectTactics(
      [...this.library.bought.keys()],
      (code) => {
        const set = this.purchases.byCode.get(code);
        return includeManual || !set?.manualTactics ? set : null;
      },
      (slug) => this.rosters.card("tactics", slug),
      this.catalog.rows,
      includeManual ? this.library.looseTactics : [],
    );
  }
  get layout() {
    // cardIndex is not observable; `cards` is replaced together with it on load.
    if (!this.rosters.cards.tactics.length)
      return { slots: [], order: this.library.albumOrder, added: [] };
    // Hand-entered box contents arrived after album numbers existed: never let them reshuffle a first layout.
    const order = this.library.albumOrder.length
      ? this.library.albumOrder
      : numberAlbum(this.collect(false), [], this.pocketsPerPage).order;
    return numberAlbum(this.collect(), order, this.pocketsPerPage);
  }
  get slots() {
    return this.layout.slots;
  }
  /** Cards that have no saved pocket yet; bootstrap persists them at the end. */
  get added() {
    // With no saved order yet, the whole first layout must be saved, not only new cards.
    return this.library.albumOrder.length
      ? this.layout.added
      : this.layout.order;
  }
  /** Album pocket numbers by every slug a slot answers to (printing, family, artwork). */
  get numberIndex() {
    const index = new Map();
    const add = (k, n) => {
      if (!k) return;
      const list = index.get(k) || [];
      if (!list.includes(n)) list.push(n);
      index.set(k, list);
    };
    for (const s of this.slots)
      for (const k of [s.key, s.slug, s.card?.slug, s.card?.cardFamily])
        add(k, s.number);
    return index;
  }
  /** Sorted album pocket numbers for a Team Tactics card, [] when not in the album. */
  numberListOf(card) {
    if (!card) return [];
    const found = new Set([
      ...(this.numberIndex.get(card.slug) || []),
      ...(this.numberIndex.get(card.cardFamily) || []),
    ]);
    return [...found].sort((a, b) => a - b);
  }
  /** "#12" (or "#12, 40" / "#185–189" for several artworks) for a Team Tactics card, "" when not in the album. */
  numbersOf(card) {
    const list = this.numberListOf(card);
    return list.length ? "#" + formatAlbumNumbers(list) : "";
  }
  get pageSlots() {
    return this.slots.filter((s) => s.page === this.page);
  }
  get results() {
    return searchAlbum(this.slots, this.query);
  }
  /** Cards matching the search that are not in the album yet and can be added by hand. */
  get addable() {
    if (!this.query.trim()) return [];
    const inAlbum = new Set(this.slots.map((s) => s.key));
    return this.rosters.cards.tactics
      .filter(
        (c) =>
          !inAlbum.has(c.cardFamily || c.slug) &&
          matchesQuery(c.name, this.query),
      )
      .slice(0, 12);
  }
  addLoose(slug) {
    if (!this.library.setLooseTactic(slug, true)) return false;
    const slot = this.slots.find((s) => s.slug === slug && s.loose);
    if (slot) this.jump(slot.number);
    return true;
  }
  get usedPages() {
    return this.slots.length
      ? Math.ceil(this.layout.order.length / this.pocketsPerPage)
      : 0;
  }
  get lastPage() {
    return Math.max(ALBUM_PAGES, this.usedPages);
  }
  setPage(page) {
    this.page = Math.min(this.lastPage, Math.max(1, Number(page) || 1));
    this.highlight = null;
  }
  setQuery(query) {
    this.query = query;
  }
  jump(number) {
    const slot = this.slots.find((s) => s.number === number);
    if (!slot) return;
    this.query = "";
    this.page = slot.page;
    this.highlight = number;
  }
  get printableSlots() {
    return this.slots.filter((s) => s.card);
  }
  get selectedPrintSlots() {
    return this.printableSlots.filter((s) => this.printSelected.has(s.number));
  }
  openPrint() {
    this.printOpen = true;
    this.printFilter = "";
    const pageCards = this.pageSlots.filter((s) => s.card);
    const initial = pageCards.length ? pageCards : this.printableSlots;
    this.printSelected.replace(initial.map((s) => s.number));
  }
  closePrint() {
    this.printOpen = false;
    if (this.printJob?.status === "loading") this.printJob = null;
  }
  togglePrintCard(number) {
    if (this.printSelected.has(number)) this.printSelected.delete(number);
    else this.printSelected.add(number);
  }
  togglePrintPage(page) {
    const cards = this.printableSlots.filter((s) => s.page === page);
    const allChecked =
      cards.length > 0 && cards.every((s) => this.printSelected.has(s.number));
    for (const s of cards) {
      if (allChecked) this.printSelected.delete(s.number);
      else this.printSelected.add(s.number);
    }
  }
  selectAllPrint() {
    this.printSelected.replace(this.printableSlots.map((s) => s.number));
  }
  selectCurrentPagePrint() {
    this.printSelected.replace(
      this.pageSlots.filter((s) => s.card).map((s) => s.number),
    );
  }
  clearPrint() {
    this.printSelected.clear();
  }
  setPrintPaper(paper) {
    if (paper === "a4" || paper === "letter") this.printPaper = paper;
  }
  setPrintFlip(flip) {
    if (flip === "long" || flip === "short") this.printFlip = flip;
  }
  setPrintNumbers(value) {
    this.printNumbers = Boolean(value);
  }
  setPrintFilter(query) {
    this.printFilter = query;
  }
  startPrint() {
    const chosen = this.selectedPrintSlots;
    if (!chosen.length) return false;
    const pages = buildPrintSheets(chosen, { flipEdge: this.printFlip });
    this.printJob = {
      pages,
      paper: this.printPaper,
      showNumbers: this.printNumbers,
      status: "loading",
    };
    return true;
  }
  markPrintReady() {
    if (!this.printJob) return;
    this.printJob = { ...this.printJob, status: "ready" };
    this.printOpen = false;
  }
  finishPrint() {
    this.printJob = null;
  }
}
