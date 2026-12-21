import React, { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react-lite";
import { album, library, ui, actions } from "./stores/index.js";
import {
  ALBUM_LAYOUTS,
  ALBUM_SHEETS,
  artUrl,
  matchesQuery,
  pageLabel,
} from "./tactics-album.js";
import {
  PRINT_PER_SHEET,
  groupSlotsByPage,
  waitForPrintAssets,
} from "./album-print.js";
import { GameCard } from "./cards.jsx";
import { fitNativeGameCards } from "./card-layout.js";
import { useDialogBackdrop } from "./dialog-backdrop.js";
import { count } from "./common.jsx";
function AlbumCard({ slot, compact = false }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={"album-card" + (compact ? " compact" : "")}>
      {slot.art && !failed && (
        <img
          className="album-card-art"
          src={slot.art}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      )}
      <span className="album-card-text">
        <span className="album-card-number">{slot.number}</span>
        <span className="album-card-name">{slot.name}</span>
        {!compact && (
          <span className="album-card-meta">
            {[slot.character, (slot.box + " " + slot.boxName).trim()]
              .filter(Boolean)
              .join(" · ")}
          </span>
        )}
      </span>
    </span>
  );
}
const AlbumSearch = observer(function AlbumSearch() {
  const results = album.results,
    open = album.query.trim() !== "";
  return (
    <div className="album-search">
      <label className="search-label">
        <span className="sr-only">Search Team Tactics card by name</span>
        <input
          id="album-search"
          type="search"
          placeholder="Card name or character…"
          autoComplete="off"
          value={album.query}
          aria-controls="album-results"
          onChange={(e) => album.setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") album.setQuery("");
            if (e.key === "Enter" && results[0]) album.jump(results[0].number);
          }}
        />
      </label>
      <div
        id="album-results"
        className="album-results"
        hidden={!open}
        role="list"
        aria-label="Matching cards"
      >
        {results.map((slot) => (
          <button
            key={slot.number}
            type="button"
            role="listitem"
            className="album-hit"
            data-album-hit={slot.number}
            onClick={() => album.jump(slot.number)}
          >
            <AlbumCard slot={slot} compact />
            <span className="album-hit-where">
              <b>#{slot.number}</b>
              p. {slot.page} · {pageLabel(slot.page)}
            </span>
          </button>
        ))}
        {!results.length && (
          <p className="album-empty">
            No cards in album matching “{album.query.trim()}”
          </p>
        )}
        {album.addable.length > 0 && (
          <>
            <p className="album-add-title">
              Have a card without its box? Add it — it will go to the end of the
              album.
            </p>
            {album.addable.map((card) => (
              <button
                key={card.slug}
                type="button"
                role="listitem"
                className="album-hit add"
                data-album-add={card.slug}
                onClick={() => {
                  if (!album.addLoose(card.slug) && library.error)
                    actions.notify(library.error);
                }}
              >
                <AlbumCard
                  slot={{
                    name: card.name,
                    number: "+",
                    art: artUrl(card.cardFamily || card.slug),
                  }}
                  compact
                />
                <span className="album-hit-where">
                  <b>Add</b>to album
                </span>
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  );
});
const AlbumTabs = observer(function AlbumTabs() {
  const ref = useRef(null);
  useEffect(() => {
    const strip = ref.current,
      current = strip?.querySelector('[aria-current="page"]');
    if (!strip || !current) return;
    const frame = strip.getBoundingClientRect(),
      item = current.getBoundingClientRect();
    // Scroll only the tab strip, never the page.
    if (item.right > frame.right || item.left < frame.left)
      strip.scrollLeft +=
        item.left - frame.left - frame.width / 2 + item.width / 2;
  }, [album.page]);
  return (
    <nav ref={ref} className="album-tabs" aria-label="Album pages">
      {Array.from({ length: album.lastPage }, (_, i) => i + 1).map((page) => (
        <button
          key={page}
          type="button"
          className={
            "album-tab" +
            (page <= album.usedPages ? " used" : "") +
            (page === album.page ? " selected" : "")
          }
          aria-current={page === album.page ? "page" : undefined}
          title={pageLabel(page)}
          onClick={() => album.setPage(page)}
        >
          {page}
        </button>
      ))}
    </nav>
  );
});
const AlbumPage = observer(function AlbumPage() {
  const slots = album.pageSlots,
    groups = [...new Set(slots.map((s) => s.group))],
    ref = useRef(null);
  useEffect(() => {
    if (album.highlight == null) return;
    ref.current
      ?.querySelector(`[data-album-number="${album.highlight}"]`)
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [album.highlight, album.page]);
  return (
    <section
      ref={ref}
      className={"album-page" + (album.page % 2 ? "" : " back-side")}
      aria-label={"Page " + album.page}
    >
      <div className="album-page-head">
        <div>
          <h2>
            Page {album.page}
            <small>{pageLabel(album.page)}</small>
          </h2>
          <p>
            {groups.length ? groups.join(" · ") : "Empty page"}
            {slots.length
              ? ` · cards ${slots[0].number}–${slots[slots.length - 1].number}`
              : ""}
          </p>
        </div>
        <div className="album-page-nav">
          <button
            type="button"
            data-action="album-prev"
            disabled={album.page === 1}
            onClick={() => album.setPage(album.page - 1)}
          >
            ← Previous
          </button>
          <button
            type="button"
            data-action="album-next"
            disabled={album.page === album.lastPage}
            onClick={() => album.setPage(album.page + 1)}
          >
            Next →
          </button>
        </div>
      </div>
      <div
        className="album-pockets"
        data-album-cols={album.cols}
        data-album-rows={album.rows}
        style={{ "--album-cols": album.cols, "--album-rows": album.rows }}
      >
        {Array.from({ length: album.pocketsPerPage }, (_, i) => {
          const slot = slots.find((s) => s.pocket === i + 1);
          return slot ? (
            <button
              key={i}
              type="button"
              className={
                "album-pocket" +
                (slot.loose ? " loose" : "") +
                (album.highlight === slot.number ? " highlighted" : "")
              }
              data-album-number={slot.number}
              disabled={!slot.card}
              title={slot.card ? "Open card" : undefined}
              onClick={() => actions.showGameCard("tactics", slot.slug)}
            >
              <AlbumCard slot={slot} />
              {slot.loose && (
                <span
                  role="button"
                  tabIndex={0}
                  className="album-remove"
                  aria-label={"Remove from album: " + slot.name}
                  title="Remove card outside box sets"
                  onClick={(e) => {
                    e.stopPropagation();
                    library.setLooseTactic(slot.slug, false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" && e.key !== " ") return;
                    e.preventDefault();
                    e.stopPropagation();
                    library.setLooseTactic(slot.slug, false);
                  }}
                >
                  ×
                </span>
              )}
            </button>
          ) : (
            <span key={i} className="album-pocket empty">
              empty
            </span>
          );
        })}
      </div>
    </section>
  );
});
const PrintPageGroup = observer(function PrintPageGroup({ page, slots, filter }) {
  const visible = filter
    ? slots.filter(
        (s) =>
          matchesQuery(s.searchText || s.name, filter) ||
          String(s.number) === filter.replace(/^#/, "").trim(),
      )
    : slots;
  const selectedInPage = slots.filter((s) =>
      album.printSelected.has(s.number),
    ).length,
    allChecked = slots.length > 0 && selectedInPage === slots.length,
    someChecked = selectedInPage > 0 && selectedInPage < slots.length,
    checkboxRef = useRef(null);
  useEffect(() => {
    if (checkboxRef.current) checkboxRef.current.indeterminate = someChecked;
  }, [someChecked]);
  if (!visible.length) return null;
  return (
    <section
      className="album-print-group"
      data-print-page-group={page}
    >
      <label className="album-print-page-toggle">
        <input
          ref={checkboxRef}
          type="checkbox"
          data-print-page={page}
          checked={allChecked}
          onChange={() => album.togglePrintPage(page)}
        />
        <span>
          <strong>Page {page}</strong>
          <small>{pageLabel(page)}</small>
        </span>
        <span className="album-print-page-count">
          {selectedInPage}/{slots.length}
        </span>
      </label>
      <div className="album-print-card-list">
        {visible.map((slot) => (
          <label
            key={slot.number}
            className={
              "album-print-card-option" +
              (album.printSelected.has(slot.number) ? " checked" : "")
            }
          >
            <input
              type="checkbox"
              data-print-card={slot.number}
              checked={album.printSelected.has(slot.number)}
              onChange={() => album.togglePrintCard(slot.number)}
            />
            <span className="album-print-card-num">#{slot.number}</span>
            <span className="album-print-card-title">{slot.name}</span>
          </label>
        ))}
      </div>
    </section>
  );
});
export const AlbumPrintModal = observer(function AlbumPrintModal() {
  const ref = useRef(null),
    backdrop = useDialogBackdrop(album.closePrint),
    open = album.printOpen;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);
  const printable = album.printableSlots,
    selected = album.selectedPrintSlots,
    sheets = Math.ceil(selected.length / PRINT_PER_SHEET),
    pageGroups = groupSlotsByPage(printable),
    loading = album.printJob?.status === "loading",
    currentPageCards = album.pageSlots.filter((s) => s.card).length,
    filter = album.printFilter.trim();
  return (
    <dialog
      {...backdrop}
      ref={ref}
      id="album-print-dialog"
      className="album-print-dialog"
      aria-labelledby="album-print-title"
      onClose={(e) => {
        if (!e.currentTarget.open && album.printOpen) album.closePrint();
      }}
    >
      {open && (
        <div className="album-print-shell">
          <div className="album-print-head">
            <div>
              <h2 id="album-print-title">Print Tactics Cards (2-Sided PDF)</h2>
              <p className="album-print-summary" data-print-summary>
                {selected.length
                  ? `${count(selected.length, "card", "cards")} · ${count(sheets, "sheet", "sheets")} (${sheets * 2} PDF pages, 3×3 per sheet)`
                  : "Select cards, pages, or all cards to print"}
              </p>
            </div>
            <button
              type="button"
              className="close"
              aria-label="Close print dialog"
              onClick={album.closePrint}
            >
              ×
            </button>
          </div>
          <div className="album-print-controls">
            <div className="album-print-quick">
              <button
                type="button"
                data-print-select="all"
                onClick={album.selectAllPrint}
              >
                All cards ({printable.length})
              </button>
              <button
                type="button"
                data-print-select="page"
                disabled={!currentPageCards}
                onClick={album.selectCurrentPagePrint}
              >
                Page {album.page} ({currentPageCards})
              </button>
              <button
                type="button"
                data-print-select="none"
                disabled={!selected.length}
                onClick={album.clearPrint}
              >
                Clear
              </button>
            </div>
            <input
              type="search"
              className="album-print-filter"
              placeholder="Filter cards by name, character, or #…"
              aria-label="Filter printable cards"
              value={album.printFilter}
              onChange={(e) => album.setPrintFilter(e.target.value)}
            />
            <div className="album-print-options">
              <label>
                <span>Paper</span>
                <select
                  aria-label="Paper size"
                  value={album.printPaper}
                  onChange={(e) => album.setPrintPaper(e.target.value)}
                >
                  <option value="a4">A4 (210 × 297 mm)</option>
                  <option value="letter">US Letter (8.5 × 11 in)</option>
                </select>
              </label>
              <label>
                <span>2-sided flip</span>
                <select
                  aria-label="Duplex flip edge"
                  value={album.printFlip}
                  onChange={(e) => album.setPrintFlip(e.target.value)}
                >
                  <option value="long">Long edge (standard)</option>
                  <option value="short">Short edge</option>
                </select>
              </label>
              <label className="album-print-check">
                <input
                  type="checkbox"
                  data-print-numbers
                  checked={album.printNumbers}
                  onChange={(e) => album.setPrintNumbers(e.target.checked)}
                />
                <span>Show album # on cards</span>
              </label>
            </div>
          </div>
          <div className="album-print-body">
            {pageGroups.map((group) => (
              <PrintPageGroup
                key={group.page}
                page={group.page}
                slots={group.slots}
                filter={filter}
              />
            ))}
          </div>
          <div className="album-print-foot">
            <p className="album-print-tip">
              In the print dialog choose <strong>Save as PDF</strong> (or print
              double-sided, flip on{" "}
              {album.printFlip === "short" ? "short" : "long"} edge, 100% scale,
              background graphics on).
            </p>
            <div className="album-print-foot-actions">
              <button type="button" onClick={album.closePrint}>
                Cancel
              </button>
              <button
                type="button"
                className="primary"
                data-action="album-print-confirm"
                disabled={!selected.length || loading}
                onClick={album.startPrint}
              >
                {loading ? "Preparing PDF…" : "Print / Save PDF"}
              </button>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
});
export const AlbumPrintSheet = observer(function AlbumPrintSheet() {
  const job = album.printJob,
    rootRef = useRef(null);
  useEffect(() => {
    if (!job || job.status !== "loading") return;
    let cancelled = false;
    (async () => {
      await waitForPrintAssets(rootRef.current);
      if (cancelled) return;
      if (rootRef.current) fitNativeGameCards(rootRef.current);
      album.markPrintReady();
    })();
    return () => {
      cancelled = true;
    };
  }, [job]);
  useEffect(() => {
    if (!job || job.status !== "ready") return;
    document.body.classList.add("album-printing");
    let frame1 = 0,
      frame2 = 0,
      cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      document.body.classList.remove("album-printing");
      window.removeEventListener("afterprint", cleanup);
      album.finishPrint();
    };
    window.addEventListener("afterprint", cleanup);
    frame1 = requestAnimationFrame(() => {
      if (rootRef.current) fitNativeGameCards(rootRef.current);
      frame2 = requestAnimationFrame(() => {
        window.print();
      });
    });
    return () => {
      cancelAnimationFrame(frame1);
      cancelAnimationFrame(frame2);
      document.body.classList.remove("album-printing");
      window.removeEventListener("afterprint", cleanup);
    };
  }, [job]);
  if (!job) return null;
  const pageSize = job.paper === "letter" ? "letter portrait" : "A4 portrait";
  return (
    <div
      id="album-print-root"
      ref={rootRef}
      className={"album-print-root paper-" + job.paper}
      data-print-status={job.status}
      aria-hidden="true"
    >
      <style>{`@media print { @page { size: ${pageSize}; margin: 0; } }`}</style>
      {job.pages.map((p) => (
        <section
          key={`${p.sheet}-${p.side}`}
          className={`album-print-page ${p.side}`}
          data-print-sheet={p.sheet}
          data-print-side={p.side}
        >
          <div className="album-print-grid">
            {p.cells.map((slot, idx) =>
              slot ? (
                <div
                  key={slot.number}
                  className="album-print-cell"
                  data-print-cell={slot.number}
                >
                  <GameCard
                    card={slot.card}
                    kind="tactics"
                    side={p.side}
                    artUrl={slot.art}
                    corner={
                      job.showNumbers ? (
                        <span
                          className={"album-print-badge " + p.side}
                          data-print-number={slot.number}
                        >
                          #{slot.number}
                        </span>
                      ) : null
                    }
                  />
                </div>
              ) : (
                <div
                  key={"empty-" + idx}
                  className="album-print-cell album-print-blank"
                />
              ),
            )}
          </div>
        </section>
      ))}
    </div>
  );
});
export const AlbumWorkspace = observer(function AlbumWorkspace() {
  const total = album.slots.length,
    overflow = total > album.pocketsPerPage * ALBUM_SHEETS * 2;
  return (
    <>
      <div className="heading">
        <div>
          <span className="eyebrow">11 / Album</span>
          <h1>Tactics Album</h1>
          <p>
            Your numbered Team Tactics binder: {ALBUM_SHEETS} double-sided
            sheets with {album.pocketsPerPage} pockets each ({album.cols}×
            {album.rows}).
          </p>
        </div>
        <div className="album-heading-actions">
          <span className="stage-label">
            {count(total, "card", "cards")} · {album.usedPages} of{" "}
            {ALBUM_SHEETS * 2} pp.
          </span>
          <div className="album-action-row">
            <label className="album-layout-control">
              <span>Layout</span>
              <select
                id="album-layout"
                aria-label="Album page layout"
                value={`${album.cols}x${album.rows}`}
                onChange={(e) => {
                  const [c, r] = e.target.value.split("x").map(Number);
                  album.setLayout(c, r);
                }}
              >
                {ALBUM_LAYOUTS.map(({ cols, rows }) => (
                  <option key={`${cols}x${rows}`} value={`${cols}x${rows}`}>
                    {cols}×{rows} ({cols * rows}/page)
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="album-print-btn"
              data-action="album-print"
              disabled={!album.printableSlots.length}
              onClick={album.openPrint}
            >
              Print PDF
            </button>
          </div>
        </div>
      </div>
      {!ui.ready ? null : !total ? (
        <>
          <div className="album-tools">
            <AlbumSearch />
          </div>
          <div className="empty">
            <h3>No cards in your album yet</h3>
            <p>
              Mark box sets as purchased in Planned Purchases — their Team
              Tactics cards will appear here. You can also search above to add
              loose cards.
            </p>
          </div>
        </>
      ) : (
        <>
          <div className="album-tools">
            <AlbumSearch />
            <AlbumTabs />
          </div>
          {overflow && (
            <p className="notice" role="status">
              Cards exceed {ALBUM_SHEETS} sheets: overflow cards appear after
              page {ALBUM_SHEETS * 2}.
            </p>
          )}
          <AlbumPage />
          <p className="album-note">
            Slot numbers are fixed: cards from new sets are always appended to
            the end of the album. Different artworks of the same card get
            separate pockets; duplicates with the same artwork share one pocket.
          </p>
        </>
      )}
    </>
  );
});
