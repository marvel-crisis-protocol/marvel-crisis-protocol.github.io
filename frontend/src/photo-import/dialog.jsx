import React, { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react-lite";
import { photoImport as scan, rosters, battle } from "../stores/index.js";
import { UIIcon } from "../ui-icons.jsx";
import { useDialogBackdrop } from "../dialog-backdrop.js";
import { PHOTO_LIMIT } from "./recognizer.js";
const labels = {
  characters: ["Characters", "characters"],
  tactics: ["Tactics", "tactics"],
  crises: ["Crises", "crises"],
};
export const PhotoButton = observer(function PhotoButton({
  type = "roster",
  kind,
  side = "opponent",
  mission = null,
  className = "",
  label = "From Photo",
}) {
  const actualKind = kind || rosters.tab;
  const unavailable =
    type === "battle" &&
    (!battle.current ||
      battle.current.status === "finished" ||
      (battle.activeNetwork &&
        battle.current.status === "preparing" &&
        side !== battle.ownSide &&
        actualKind !== "crises"));
  if (unavailable) return null;
  return (
    <button
      type="button"
      className={`photo-add-button ${className}`}
      data-photo-kind={actualKind}
      data-photo-target={type}
      data-photo-side={type === "battle" ? side : undefined}
      aria-label={`Add ${labels[actualKind][1]} from photo${type === "battle" ? " · " + battle.label(side) : " to roster"}`}
      onClick={(event) => {
        event.stopPropagation();
        type === "roster"
          ? scan.openRoster(actualKind)
          : scan.openBattle(side, actualKind, mission);
      }}
    >
      <UIIcon name="camera" />
      {label}
    </button>
  );
});
const ManualSearch = observer(function ManualSearch() {
  const [open, setOpen] = useState(false),
    [active, setActive] = useState(0),
    list = useRef(null);
  const items = scan.suggestions,
    disabled = scan.busy || scan.applying;
  useEffect(() => {
    const el = list.current,
      item = el?.children[active];
    if (!el || !item) return;
    if (item.offsetTop < el.scrollTop) el.scrollTop = item.offsetTop;
    else if (
      item.offsetTop + item.offsetHeight >
      el.scrollTop + el.clientHeight
    )
      el.scrollTop = item.offsetTop + item.offsetHeight - el.clientHeight;
  }, [active, scan.query]);
  const choose = (slug) => {
    scan.addManual(slug);
    setOpen(false);
    setActive(0);
  };
  return (
    <div
      className="photo-manual-search"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <label htmlFor="photo-card-search">
        Missing a card? Add from catalog
      </label>
      <div className="photo-search-input">
        <UIIcon name="search" />
        <input
          id="photo-card-search"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={open && !!scan.query.trim()}
          aria-controls="photo-card-suggestions"
          aria-activedescendant={
            open && items[active]
              ? `photo-option-${items[active].slug}`
              : undefined
          }
          placeholder="Start typing a name…"
          value={scan.query}
          disabled={disabled}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            scan.setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (["ArrowDown", "ArrowUp"].includes(e.key)) {
              e.preventDefault();
              setOpen(true);
              setActive(
                (n) =>
                  (n + (e.key === "ArrowDown" ? 1 : -1) + items.length) %
                  Math.max(1, items.length),
              );
            } else if (e.key === "Enter" && open && items[active]) {
              e.preventDefault();
              choose(items[active].slug);
            } else if (e.key === "Escape" && open) {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
            }
          }}
        />
      </div>
      <div
        id="photo-card-suggestions"
        ref={list}
        role="listbox"
        aria-label="Catalog cards"
        hidden={!open || !scan.query.trim()}
      >
        {items.map((c, i) => (
          <button
            type="button"
            role="option"
            aria-selected={i === active}
            id={`photo-option-${c.slug}`}
            key={c.slug}
            tabIndex={-1}
            onPointerDown={(e) => e.preventDefault()}
            onPointerMove={() => setActive(i)}
            onClick={() => choose(c.slug)}
          >
            <span>
              <strong>{c.name}</strong>
              {c.alterEgo && <small>{c.alterEgo}</small>}
            </span>
            {scan.rows.some((r) => r.slug === c.slug) && (
              <small>In list</small>
            )}
          </button>
        ))}
        {!items.length && (
          <p className="muted">No matches. Try a different name.</p>
        )}
      </div>
    </div>
  );
});
const RecognizedRow = observer(function RecognizedRow({ row }) {
  const c = scan.entry(row),
    problem = scan.problem(row),
    existing = scan.existing(row);
  return (
    <li
      className={`photo-result ${!row.exact || row.ambiguous ? "needs-review" : ""}`}
      data-photo-card={row.slug || row.key}
    >
      <label className="photo-result-choice">
        <input
          type="checkbox"
          checked={row.checked && !problem}
          disabled={!!problem || existing || scan.busy || scan.applying}
          aria-label={`Add ${row.name}`}
          onChange={(e) => scan.toggleRow(row.key, e.target.checked)}
        />
        {c?.portrait ? (
          <img className="photo-result-avatar" src={c.portrait} alt="" />
        ) : (
          <span
            className={`photo-card-kind kind-${scan.target.kind}`}
            aria-hidden="true"
          >
            {scan.target.kind === "tactics"
              ? "TT"
              : c?.type === "Secure"
                ? "S"
                : scan.target.kind === "crises"
                  ? "E"
                  : "?"}
          </span>
        )}
        <span className="photo-result-name">
          <strong>{row.name}</strong>
          <small>
            {c?.alterEgo ||
              (c?.type === "Secure"
                ? "Secure"
                : c?.type === "Extraction"
                  ? "Extract"
                  : "")}
            {c?.threat ? ` · Threat ${c.threat}` : ""}
          </small>
        </span>
      </label>
      <div className="photo-result-status">
        {existing ? (
          <span className="photo-already">Already added</span>
        ) : problem && !row.ambiguous ? (
          <span className="photo-warning">{problem}</span>
        ) : !row.exact || row.ambiguous ? (
          <span className="photo-warning">
            {row.ambiguous ? "Needs confirmation" : "Check card name"}
          </span>
        ) : (
          <span className="photo-exact">Exact match</span>
        )}
      </div>
      {(!row.exact || row.ambiguous) && (
        <label className="photo-correction">
          Matching card
          <select
            value={row.slug || ""}
            disabled={scan.busy || scan.applying}
            onChange={(e) => scan.chooseRow(row.key, e.target.value)}
            aria-label={`Confirm match: ${row.evidence[0]?.text || row.name}`}
          >
            <option value="" disabled>
              Select a card…
            </option>
            {row.options.map((o) => (
              <option key={o.slug} value={o.slug}>
                {o.name}
                {o.alterEgo ? ` · ${o.alterEgo}` : ""}
              </option>
            ))}
          </select>
          {row.evidence[0] && (
            <small>In photo: "{row.evidence[0].text}"</small>
          )}
        </label>
      )}
    </li>
  );
});
export const PhotoImportModal = observer(function PhotoImportModal() {
  const dialog = useRef(null),
    files = useRef(null),
    camera = useRef(null),
    first = useRef(null);
  const open = !!scan.target,
    choosing =
      !scan.photos.length &&
      !scan.rows.length &&
      !scan.busy &&
      !scan.manualOpen,
    backdrop = useDialogBackdrop(scan.close);
  useEffect(() => {
    const el = dialog.current;
    if (open && !el.open) {
      el.showModal();
      first.current?.focus({ preventScroll: true });
    } else if (!open && el.open) el.close();
  }, [open]);
  useEffect(() => {
    const el = dialog.current;
    if (!open) return;
    const heading = el.querySelector(".photo-heading"),
      footer = el.querySelector(".photo-footer");
    const update = () => {
      el.style.setProperty(
        "--photo-heading-height",
        `${heading.offsetHeight}px`,
      );
      el.style.setProperty(
        "--photo-footer-height",
        `${footer?.offsetHeight || 0}px`,
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(heading);
    if (footer) observer.observe(footer);
    return () => observer.disconnect();
  }, [open, choosing]);
  const kind = scan.target?.kind || "characters",
    disabled = scan.busy || scan.applying || scan.photos.length >= PHOTO_LIMIT;
  return (
    <dialog
      id="photo-import-dialog"
      ref={dialog}
      {...backdrop}
      className={`photo-import-dialog${choosing ? " photo-source-dialog" : ""}`}
      aria-labelledby="photo-import-title"
      aria-describedby="photo-import-description"
      onCancel={(e) => {
        e.preventDefault();
        scan.close();
      }}
      onClose={() => {
        if (scan.target) scan.close();
      }}
    >
      {open && (
        <>
          <div className="dialog-heading photo-heading">
            <div>
              <span className="eyebrow">{scan.state.title}</span>
              <h2 id="photo-import-title">{labels[kind][0]} · Photo Import</h2>
              <p id="photo-import-description">
                {choosing
                  ? "Take a photo of your cards or upload an existing image."
                  : "Review the recognized cards before adding."}
              </p>
            </div>
            <button
              type="button"
              className="quiet close"
              aria-label="Close photo import"
              disabled={scan.applying}
              onClick={scan.close}
            >
              <UIIcon name="close" />
            </button>
          </div>
          <div className="photo-dialog-body">
            {scan.state.error && (
              <div className="notice" role="alert">
                {scan.state.error}
              </div>
            )}
            <div className="photo-acquisition">
              <button
                ref={first}
                type="button"
                className="primary"
                disabled={disabled}
                onClick={() =>
                  scan.native
                    ? scan.chooseNative("camera")
                    : camera.current.click()
                }
              >
                <UIIcon name="camera" />
                Take Photo
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() =>
                  scan.native
                    ? scan.chooseNative("gallery")
                    : files.current.click()
                }
              >
                <UIIcon name="image" />
                Upload Photo
              </button>
              <input
                ref={camera}
                className="sr-only"
                tabIndex={-1}
                aria-label="Take photo of cards"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => {
                  scan.addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <input
                ref={files}
                className="sr-only"
                tabIndex={-1}
                aria-label="Card photos"
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => {
                  scan.addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>
            {scan.error && (
              <div className="notice photo-error" role="alert">
                {scan.error}
              </div>
            )}
            {!choosing && (
              <>
                <p className="photo-hint">
                  Photograph the side with the card title, avoiding glare;
                  smaller cards scan best 2–4 at a time. You can add multiple
                  photos — duplicates are merged automatically. Photos are
                  processed locally on this device, and card rules come from the
                  app catalog.
                </p>
                {scan.busy && (
                  <div
                    className="photo-progress"
                    role="status"
                    aria-live="polite"
                  >
                    <span>{scan.stage}</span>
                    <progress
                      max="1"
                      value={scan.progress}
                      aria-label="Recognizing photos"
                    />
                  </div>
                )}
                {!!scan.photos.length && (
                  <div
                    className="photo-sources"
                    aria-label="Added photos"
                  >
                    {scan.photos.map((p, i) => (
                      <article className="photo-source" key={p.id}>
                        <div className="photo-source-image">
                          {p.preview ? (
                            <img
                              src={p.preview}
                              alt={`Photo ${i + 1}: ${p.name}`}
                              style={{ transform: `rotate(${p.rotation}deg)` }}
                            />
                          ) : (
                            <UIIcon name="roster" />
                          )}
                        </div>
                        <strong>
                          {p.textOnly ? "Text" : `Photo ${i + 1}`}
                        </strong>
                        <small className={p.error ? "photo-warning" : ""}>
                          {p.error
                            ? "Failed to read"
                            : p.result
                              ? "Processed"
                              : "Processing…"}
                        </small>
                        {p.error && (
                          <p className="photo-source-error" role="alert">
                            {p.error}
                          </p>
                        )}
                        <div className="photo-source-actions">
                          {!p.textOnly && (
                            <>
                              <button
                                type="button"
                                disabled={scan.busy || scan.applying}
                                onClick={() => scan.rotate(p.id, -90)}
                                aria-label={`Rotate photo ${i + 1} left and rescan`}
                              >
                                ↶ 90°
                              </button>
                              <button
                                type="button"
                                disabled={scan.busy || scan.applying}
                                onClick={() => scan.rotate(p.id, 90)}
                                aria-label={`Rotate photo ${i + 1} right and rescan`}
                              >
                                ↷ 90°
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            className="quiet"
                            disabled={scan.busy || scan.applying}
                            onClick={() => scan.removePhoto(p.id)}
                            aria-label={`Remove photo ${i + 1}`}
                          >
                            <UIIcon name="close" />
                          </button>
                        </div>
                        {p.result && (
                          <details className="photo-raw">
                            <summary>Recognized text</summary>
                            <pre>
                              {String(p.result.text || "").slice(0, 12000) ||
                                "No text detected"}
                            </pre>
                          </details>
                        )}
                      </article>
                    ))}
                  </div>
                )}
                {scan.target.type === "battle" && (
                  <div className="photo-battle-note">
                    {kind === "crises"
                      ? "Select one Secure card and one Extract card for the battle. Selected crises will replace the current missions."
                      : `${scan.deps.battle.label(scan.target.side)}: adding to this battle's squad. Existing characters, HP, and played tactics will be kept.`}
                  </div>
                )}
                <div className="photo-result-heading">
                  <h3>Found: {scan.rows.length}</h3>
                  <span>
                    Selected {scan.selected.length} · new {scan.pendingCount}
                  </span>
                </div>
                {scan.rows.length ? (
                  <ul className="photo-results" aria-label="Recognized cards">
                    {scan.rows.map((row) => (
                      <RecognizedRow key={row.key} row={row} />
                    ))}
                  </ul>
                ) : (
                  <div className="photo-empty">
                    <UIIcon name="camera" />
                    <p>
                      {scan.photos.length && !scan.busy
                        ? "Couldn't confidently match any card names. Take a closer photo, rotate the image, or add missing cards via search."
                        : "Take a photo of your cards — recognized names will appear here."}
                    </p>
                  </div>
                )}
                {!!scan.missionChanges.length && (
                  <div className="notice">
                    <strong>Missions to be replaced:</strong>
                    {scan.missionChanges.map((text) => (
                      <p key={text}>{text}</p>
                    ))}
                  </div>
                )}
                <ManualSearch />
                <details
                  className="photo-text-import"
                  open={scan.manualOpen}
                  onToggle={(e) => {
                    if (e.currentTarget.open !== scan.manualOpen)
                      scan.toggleManual();
                  }}
                >
                  <summary>Paste recognized text</summary>
                  <label htmlFor="photo-recognized-text">
                    Card names, one per line
                  </label>
                  <textarea
                    id="photo-recognized-text"
                    rows="4"
                    maxLength="20000"
                    value={scan.manualText}
                    disabled={scan.busy || scan.applying}
                    onChange={(e) => scan.setManualText(e.target.value)}
                  />
                  <button
                    type="button"
                    disabled={
                      !scan.manualText.trim() || scan.busy || scan.applying
                    }
                    onClick={scan.recognizeText}
                  >
                    Find Card Names in Text
                  </button>
                </details>
              </>
            )}
          </div>
          {!choosing && (
            <div className="photo-footer">
              <div aria-live="polite">
                <strong>
                  {scan.pendingCount
                    ? `Add: ${scan.pendingCount}`
                    : "No new cards selected"}
                </strong>
                {scan.selected.length > 0 && scan.selectionProblem && (
                  <small className="photo-warning">
                    {scan.selectionProblem}
                  </small>
                )}
                {!!scan.rows.length && scan.uncertainCount > 0 && (
                  <small>Please review ambiguous matches.</small>
                )}
              </div>
              <div className="actions">
                <button
                  type="button"
                  disabled={scan.applying}
                  onClick={scan.close}
                >
                  {scan.busy ? "Cancel Scan" : "Cancel"}
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={
                    scan.busy ||
                    scan.applying ||
                    !scan.pendingCount ||
                    !!scan.selectionProblem
                  }
                  onClick={scan.apply}
                >
                  {scan.applying
                    ? "Adding…"
                    : scan.target.type === "roster"
                      ? "Add to Roster"
                      : "Add to Battle"}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </dialog>
  );
});
