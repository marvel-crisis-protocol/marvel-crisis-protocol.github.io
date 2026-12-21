import { UIIcon } from "./ui-icons.jsx";
import React, { useEffect, useRef, useMemo } from "react";
import { observer } from "mobx-react-lite";
import {
  catalog,
  library,
  purchases,
  rosters,
  ui,
  actions,
} from "./stores/index.js";
import { CharacterDetail } from "./catalog.jsx";
import { ConnectedBoxDetail } from "./purchases.jsx";
import { StatControls, StatSurface } from "./cards.jsx";
import { useDialogBackdrop } from "./dialog-backdrop.js";
export function Dialog({
  id,
  className,
  label,
  open,
  resetKey,
  onClose,
  children,
}) {
  const ref = useRef(null);
  const backdrop = useDialogBackdrop(onClose);
  useEffect(() => {
    const el = ref.current;
    if (open) {
      if (!el.open) el.showModal();
      el.querySelector("[data-dialog-initial-focus]")?.focus({
        preventScroll: true,
      });
      el.scrollTop = 0;
    } else if (!open && el.open) el.close();
  }, [open, resetKey]);
  return (
    <dialog
      {...backdrop}
      ref={ref}
      id={id}
      className={className}
      aria-label={label}
      onClose={(event) => {
        if (!event.currentTarget.open) onClose?.(event);
      }}
    >
      {children}
    </dialog>
  );
}
const CharacterCard = observer(function CharacterCard() {
  const slug = catalog.selected,
    detail = catalog.details.get(slug);
  const view = useMemo(
    () => ({
      key: "catalog",
      slug,
      detail,
      form: catalog.selectedForm,
      side: catalog.selectedSide,
    }),
    [slug, detail, catalog.selectedForm, catalog.selectedSide],
  );
  if (catalog.detailError || !detail?.statCard)
    return catalog.detailError ? (
      <div className="empty">
        <h3>Stat card failed to load</h3>
        <p>{catalog.detailError}</p>
        <div className="actions">
          <button data-action="retry-card" onClick={catalog.retryDetail}>
            Retry
          </button>
          <a
            href={catalog.byId.get(slug).sourceUrl}
            target="_blank"
            rel="noopener"
          >
            Open on Jarvis ↗
          </a>
        </div>
      </div>
    ) : (
      <div
        className="loading card-loading-placeholder"
        style={{
          aspectRatio: catalog.byId.get(slug)?.isGrunt ? "550 / 950" : "3 / 2",
        }}
        role="status"
      >
        Loading full stat card…
      </div>
    );
  return (
    <StatSurface
      view={view}
      onSideSwitch={(side) => catalog.selectFace("side", side)}
    >
      <StatControls view={view} onSwitch={catalog.selectFace} />
    </StatSurface>
  );
});
export const CharacterModal = observer(function CharacterModal() {
  const c = catalog.byId.get(catalog.selected);
  return (
    <Dialog
      id="character-dialog"
      className="character-dialog"
      label="Character stat card"
      open={!!c}
      resetKey={catalog.selected}
      onClose={catalog.close}
    >
      <div id="character-content">
        {c && (
          <CharacterDetail
            character={c}
            owned={library.owned.has(c.slug)}
            boxOwned={library.boxOwned.has(c.slug)}
            card={<CharacterCard />}
            boxes={(c.boxSets || [])
              .map((code) => purchases.byCode.get(code))
              .filter(Boolean)
              .map((set) => ({ set }))}
            boxError={purchases.error}
            rosters={library.snapshot.rosters.filter((r) =>
              r.characters.includes(c.slug),
            )}
            sourceDate={new Date(catalog.fetchedAt).toLocaleDateString("en-US")}
          />
        )}
      </div>
    </Dialog>
  );
});
export const BoxModal = observer(function BoxModal() {
  return (
    <Dialog
      id="box-set-dialog"
      className="box-set-dialog"
      label="Box set"
      open={!!purchases.selected}
      onClose={() => purchases.select(null)}
    >
      <div id="box-set-content">
        <ConnectedBoxDetail />
      </div>
    </Dialog>
  );
});
export const MembershipModal = observer(function MembershipModal() {
  const c = catalog.byId.get(catalog.selected);
  return (
    <Dialog
      id="roster-dialog"
      className="small-dialog"
      label="Rosters"
      open={ui.membership && !!c}
      onClose={() => ui.setMembership(false)}
    >
      <div id="roster-content">
        {c && (
          <>
            <div className="dialog-heading">
              <div>
                <h2>Add to Roster</h2>
                <p>{c.name} · you can select multiple.</p>
              </div>
              <button
                className="quiet close"
                data-action="close-roster"
                aria-label="Close roster picker"
                onClick={() => ui.setMembership(false)}
              >
                <UIIcon name="close" />
              </button>
            </div>
            {rosters.records.length ? (
              rosters.records.map((r) => (
                <label key={r.id} className="check roster-pick">
                  <input
                    type="checkbox"
                    data-roster={r.id}
                    checked={r.characters.includes(c.slug)}
                    onChange={(e) =>
                      actions.membership(r.id, c.slug, e.target.checked)
                    }
                  />
                  {r.name}
                </label>
              ))
            ) : (
              <p className="muted">
                No saved rosters yet. Create your first one.
              </p>
            )}
            <form
              id="create-roster"
              className="create-roster"
              onSubmit={(e) => {
                e.preventDefault();
                actions.createMembershipRoster(c.slug);
              }}
            >
              <label className="field">
                New roster name
                <input
                  name="name"
                  maxLength={100}
                  placeholder="e.g., Avengers · Main"
                  required
                  value={ui.rosterName}
                  onChange={(e) => ui.setRosterName(e.target.value)}
                />
              </label>
              <div className="actions">
                <button className="primary" type="submit">
                  Create and Add
                </button>
                <button
                  type="button"
                  data-action="close-roster"
                  onClick={() => ui.setMembership(false)}
                >
                  Done
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </Dialog>
  );
});
export const DataModal = observer(function DataModal() {
  const file = useRef(null);
  const imported = ui.pendingImport
    ? { ...ui.pendingImport, ...library.normalize(ui.pendingImport) }
    : null;
  return (
    <Dialog
      id="data-dialog"
      resetKey={ui.dataDialog}
      className="small-dialog"
      label="Data & Export"
      open={!!ui.dataDialog}
      onClose={ui.closeData}
    >
      <div id="data-content">
        {ui.dataDialog === "confirm" ? (
          <>
            <div className="dialog-heading">
              <h2>Restore data?</h2>
              <button
                className="quiet close"
                aria-label="Close restore dialog"
                data-dialog-initial-focus
                onClick={ui.closeData}
              >
                <UIIcon name="close" />
              </button>
            </div>
            <p className="import-file-name">{ui.importFileName}</p>
            {imported && (
              <dl className="import-summary" aria-label="File contents">
                {[
                  ["Characters", imported.owned.length],
                  ["Rosters", imported.rosters.length],
                  ["Groups", imported.groups?.length || 0],
                  ["Planned box sets", imported.wishlist?.length || 0],
                  ["Purchased box sets", imported.purchasedSets?.length || 0],
                  [
                    "Local matches",
                    imported.battles
                      ? imported.battles.matches.length
                      : "keep current",
                  ],
                ].map(([name, value]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <p>
              Your collection, rosters, groups, planned and purchased box sets
              will be replaced with the contents of this file. Older exports
              without box set lists will leave those lists empty. If the file
              includes matches, they will also be restored.
            </p>
            <div className="actions">
              <button
                id="confirm-import"
                className="primary"
                onClick={() => actions.restore()}
              >
                Restore
              </button>
              <button data-action="close-data" onClick={ui.closeData}>
                Cancel
              </button>
              <button className="quiet" onClick={ui.cancelImport}>
                Choose another file
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="dialog-heading">
              <div>
                <h2>Data & Export</h2>
                <p>
                  Your collection, rosters, groups, and matches are stored in
                  this browser.
                </p>
              </div>
              <button
                className="quiet close"
                data-action="close-data"
                aria-label="Close Data & Export"
                data-dialog-initial-focus
                onClick={ui.closeData}
              >
                <UIIcon name="close" />
              </button>
            </div>
            <p>
              Full stat cards and portraits are loaded from Jarvis. Use JSON
              export and import here to transfer your data.
            </p>
            {ui.importError && (
              <p role="alert" className="notice import-error">
                {ui.importError}
              </p>
            )}
            <div className="actions">
              <button
                className="primary"
                data-action="export"
                onClick={() => actions.export()}
              >
                Export JSON
              </button>
              <button
                data-action="import"
                onClick={() => file.current?.click()}
              >
                Import JSON
              </button>
            </div>
            <input
              ref={file}
              id="import-file"
              type="file"
              accept="application/json"
              hidden
              onChange={(e) => {
                const f = e.target.files[0];
                e.target.value = "";
                if (f) actions.readImport(f);
              }}
            />
            <p className="notice">
              Export includes ownership flags, rosters, groups, planned and
              purchased box sets, and local matches. Shared online matches are
              not included. Unsaved edits and UI state are not exported.
            </p>
          </>
        )}
      </div>
    </Dialog>
  );
});
