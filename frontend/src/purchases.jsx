import { UIIcon, EmptyIllustration } from "./ui-icons.jsx";
import { observer } from "mobx-react-lite";
import { library, purchases, catalog, actions } from "./stores/index.js";
import React, { memo, useId, useState } from "react";
import { Avatar, CollectionStatus, Control, count } from "./common.jsx";
const summary = (set) =>
  (set.characters || [])
    .map((c) => c.name + (c.amount > 1 ? " ×" + c.amount : ""))
    .join(" · ") ||
  (set.missing ? "No box contents data" : "No character miniatures");
const BoxImage = memo(function BoxImage({ set, large = false }) {
  const [failed, setFailed] = useState(false);
  return set.image && !failed ? (
    <img
      className={"box-set-image" + (large ? " large" : "")}
      src={set.image}
      onError={() => setFailed(true)}
      alt={`Box ${set.name} · ${set.code}`}
      loading={large ? undefined : "lazy"}
      decoding="async"
    />
  ) : (
    <span className="box-set-image-placeholder">Box image unavailable</span>
  );
});
export const BoxActions = observer(function BoxActions({ set }) {
  const planned =
      library.wishlist.has(set.code) && !library.bought.has(set.code),
    bought = library.bought.has(set.code);
  return (
    <div className="box-set-actions">
      <button
        type="button"
        className={"purchase-wishlist-button" + (planned ? " is-planned" : "")}
        data-wishlist-code={set.code}
        onClick={(event) => {
          event.stopPropagation();
          if (!library.toggleWishlist(set.code) && library.error)
            actions.notify(library.error);
        }}
        disabled={bought}
        title={bought ? "Box set already purchased" : undefined}
        aria-pressed={planned}
        aria-label={`${planned ? "Remove from planned purchases" : "Add to planned purchases"}: ${set.name}`}
      >
        {planned ? "★ Planned" : "☆ Plan"}
      </button>
      <button
        type="button"
        className={"purchase-bought-button" + (bought ? " is-purchased" : "")}
        data-purchased-code={set.code}
        onClick={(event) => {
          event.stopPropagation();
          if (!library.togglePurchased(set.code) && library.error)
            actions.notify(library.error);
        }}
        aria-pressed={bought}
        aria-label={`${bought ? "Unmark box set as purchased" : "Mark box set as purchased"}: ${set.name}`}
      >
        {bought ? "✓ Purchased" : "Mark purchased"}
      </button>
    </div>
  );
});
const BoxOpportunities = observer(function BoxOpportunities({
  code,
  expanded = false,
}) {
  const [open, setOpen] = useState(expanded);
  const optionsId = useId();
  const stats = purchases.opportunities?.get(code);
  if (!stats) return null;
  const extras = [...stats.complements].sort(
    (a, b) =>
      b[1].length - a[1].length ||
      purchases.box(a[0]).name.localeCompare(purchases.box(b[0]).name),
  );
  return (
    <section
      className="box-opportunities"
      data-box-opportunities={code}
      aria-label={"Rosters unlocked by purchasing " + code}
    >
      <button
        className="box-opportunity-link"
        data-show-unlocks
        type="button"
        disabled={!stats.unlocked.length}
        onClick={() => actions.showPurchaseRosters(code)}
      >
        Unlocks: <strong data-box-unlocks>{stats.unlocked.length}</strong>{" "}
        {count(stats.unlocked.length, "roster", "rosters").replace(
          /^\d+ /,
          "",
        )}{" "}
        {stats.unlocked.length > 0 ? "→" : ""}
      </button>
      <button
        className="box-opportunity-link"
        data-show-almost
        type="button"
        disabled={!stats.almost.length}
        aria-expanded={open && stats.almost.length > 0}
        aria-controls={optionsId}
        onClick={() => setOpen((value) => !value)}
      >
        One more box: <strong data-box-almost>{stats.almost.length}</strong>{" "}
        {count(stats.almost.length, "roster", "rosters").replace(/^\d+ /, "")}{" "}
        {stats.almost.length > 0 && (
          <UIIcon
            name="chevron"
            className={open ? "ui-chevron is-open" : "ui-chevron"}
          />
        )}
      </button>
      <small title="Completed performances: 3+ wins / ≤1 loss. Counts published full rosters by characters; tactics and crises are not checked. Already playable rosters are excluded.">
        Based on your collection · 3+/≤1
      </small>
      {extras.length > 0 && (
        <details
          data-ui-disclosure
          id={optionsId}
          open={open}
          onToggle={(e) => setOpen(e.currentTarget.open)}
        >
          <summary>Final box options · {extras.length}</summary>
          {open && (
            <button
              type="button"
              className="box-opportunity-link"
              data-show-almost-rosters
              onClick={() => actions.showPurchaseRosters(code, "almost")}
            >
              View all {count(stats.almost.length, "roster", "rosters")} →
            </button>
          )}
          {open && (
            <ul>
              {extras.map(([extra, ids]) => {
                const box = purchases.box(extra);
                const missing = [
                  ...stats.missingByComplement.get(extra).values(),
                ].sort((a, b) => a.name.localeCompare(b.name));
                return (
                  <li key={extra}>
                    <button
                      type="button"
                      data-complement-box={extra}
                      onClick={(e) => {
                        e.stopPropagation();
                        actions.openBoxSet(extra);
                      }}
                    >
                      {box.code} · {box.name}
                    </button>
                    <small data-missing-from-box={extra}>
                      Missing:{" "}
                      {missing.map((character, i) => (
                        <React.Fragment key={character.id}>
                          {i > 0 ? " · " : ""}
                          {character.name}
                          {ids.length > 1
                            ? ` (${count(character.rosters.length, "roster", "rosters")})`
                            : ""}
                        </React.Fragment>
                      ))}
                    </small>
                    <button
                      type="button"
                      data-show-complement={extra}
                      onClick={() =>
                        actions.showPurchaseRosters(code, "almost", extra)
                      }
                    >
                      {count(ids.length, "roster", "rosters")} →
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {open && (
            <small>
              A single roster may match multiple boxes; it is counted only once
              in the total.
            </small>
          )}
        </details>
      )}
    </section>
  );
});
export const BoxTile = memo(function BoxTile({
  set,
  planned,
  bought,
  compact = false,
}) {
  return (
    <article
      className={"box-set-tile" + (compact ? " compact" : "")}
      data-box-set={set.code}
    >
      <button
        className="box-set-open"
        type="button"
        data-box-code={set.code}
        onClick={(event) => {
          event.stopPropagation();
          actions.openBoxSet(set.code);
        }}
        aria-label={"View box set " + set.code}
      >
        <div className="box-set-cover">
          <BoxImage set={set} />
        </div>
        <div className="box-set-copy">
          <small>{set.code}</small>
          <strong>{set.name}</strong>
          <p>{summary(set)}</p>
        </div>
        <span className="box-set-arrow">
          <UIIcon name="external" />
        </span>
      </button>
      <BoxOpportunities code={set.code} />
      <BoxActions set={set} planned={planned} bought={bought} />
    </article>
  );
});
export function CharacterBoxes({ items, error }) {
  return (
    <section className="detail-section character-box-sets">
      <div className="section-title">
        <h3>Included in Box Sets</h3>
        <button
          className="quiet"
          type="button"
          data-action="purchases"
          onClick={(event) => {
            event.stopPropagation();
            actions.navigate("purchases");
          }}
        >
          Planned Purchases →
        </button>
      </div>
      {error && <p className="purchase-data-note">{error}</p>}
      {items.length ? (
        <div className="character-box-set-list">
          {items.map((item) => (
            <BoxTile key={item.set.code} {...item} compact />
          ))}
        </div>
      ) : (
        <p className="muted">
          No box set information for this character in the catalog yet.
        </p>
      )}
    </section>
  );
}
export function PurchasesPage({
  items,
  count,
  boughtCount,
  total,
  tab,
  query,
  error,
}) {
  return (
    <>
      <div className="heading">
        <div>
          <span className="eyebrow">09 / Box Wishlist</span>
          <h1>Planned Purchases</h1>
          <p>Box sets you want to add to your collection.</p>
        </div>
        <span className="purchase-count">{count} planned</span>
      </div>
      <div className="purchase-toolbar">
        <div className="purchase-tabs" role="group" aria-label="Box set list">
          {[
            ["wishlist", "My Wishlist", count],
            ["purchased", "Purchased", boughtCount],
            ["all", "All Box Sets", total],
          ].map(([id, label, n]) => (
            <button
              key={id}
              type="button"
              data-purchase-tab={id}
              onClick={(event) => {
                event.stopPropagation();
                purchases.setTab(id);
              }}
              aria-pressed={tab === id}
              className={tab === id ? "selected" : ""}
            >
              {label} · {n}
            </button>
          ))}
        </div>
        <label className="purchase-search">
          <span className="sr-only">Search box sets</span>
          <Control
            id="purchase-search"
            type="search"
            value={query}
            onChange={(event) => {
              event.stopPropagation();
              purchases.setQuery(event.target.value);
            }}
            placeholder="Name, box code, or character…"
          />
        </label>
      </div>
      {error && (
        <p className="notice">
          {error}{" "}
          <button
            type="button"
            data-box-retry
            onClick={() => actions.retryBoxes()}
          >
            Retry
          </button>
        </p>
      )}
      <p className="purchase-results-count" role="status">
        Found: {items.length}
      </p>
      {items.length ? (
        <div className="purchase-grid">
          {items.map((item) => (
            <BoxTile key={item.set.code} {...item} />
          ))}
        </div>
      ) : (
        <div className="empty purchase-empty">
          <EmptyIllustration name="collection" />
          <h2>
            {query
              ? "Nothing found"
              : tab === "purchased"
                ? "No purchased box sets yet"
                : "No planned purchases yet"}
          </h2>
          <p>
            {query
              ? "Try a different name, code, or character name."
              : "Mark box sets on character cards or browse all box sets."}
          </p>
          {!query && (
            <button
              type="button"
              className="primary"
              data-purchase-tab="all"
              onClick={(event) => {
                event.stopPropagation();
                purchases.setTab("all");
              }}
            >
              Browse Box Sets →
            </button>
          )}
        </div>
      )}
    </>
  );
}
const BoxMember = observer(function BoxMember({ item, character }) {
  const status = library.status(item.slug);
  const content = (
    <>
      {character ? (
        <Avatar character={character} />
      ) : (
        <span className="box-set-member-placeholder">◇</span>
      )}
      <span>
        <strong>
          {item.name}
          {item.amount > 1 ? " ×" + item.amount : ""}
        </strong>
        <small>
          {character
            ? character.alterEgo || ""
            : "This character version is not in the catalog yet"}{" "}
          · <CollectionStatus status={status} />
        </small>
      </span>
      {character && <span aria-hidden="true">↗</span>}
    </>
  );
  const entry = character ? (
    <button
      type="button"
      className="box-set-member"
      data-action="catalog-character"
      onClick={(event) => {
        event.stopPropagation();
        actions.openCatalogCharacter(item.slug);
      }}
      data-slug={item.slug}
    >
      {content}
    </button>
  ) : (
    <div className="box-set-member">{content}</div>
  );
  return <div className="box-set-member-row">{entry}</div>;
});
export function BoxDetail({ set, planned, bought, members }) {
  return (
    <>
      <div className="dialog-heading">
        <div>
          <span className="eyebrow">{set.code}</span>
          <h2>{set.name}</h2>
        </div>
        <button
          type="button"
          className="quiet close"
          data-box-close
          onClick={(event) => {
            event.stopPropagation();
            actions.closeBoxSet();
          }}
          aria-label="Close box set"
        >
          ×
        </button>
      </div>
      <div className="box-set-detail">
        <div className="box-set-detail-cover">
          <BoxImage set={set} large />
          <BoxActions set={set} planned={planned} bought={bought} />
        </div>
        <section className="box-set-members">
          <h3>Characters in This Box</h3>
          {members.length ? (
            members.map((member) => (
              <BoxMember key={member.item.slug} {...member} />
            ))
          ) : (
            <p className="muted">
              {set.missing
                ? "No box contents data."
                : "This box set contains no character miniatures."}
            </p>
          )}
        </section>
      </div>
      <BoxOpportunities key={set.code} code={set.code} expanded />
      <p className="purchase-data-note">
        Box contents from the Jarvis catalog. Marking as Purchased adds all
        characters from the box to your collection.
      </p>
    </>
  );
}

export const ConnectedPurchases = observer(function ConnectedPurchases() {
  return (
    <PurchasesPage
      items={purchases.filtered.map((set) => ({ set }))}
      count={library.wishlist.size}
      boughtCount={library.bought.size}
      total={purchases.rows.length}
      tab={purchases.tab}
      query={purchases.query}
      error={purchases.error}
    />
  );
});
export const ConnectedBoxDetail = observer(function ConnectedBoxDetail() {
  if (!purchases.selected) return null;
  const set = purchases.box(purchases.selected);
  return (
    <BoxDetail
      set={set}
      members={set.characters.map((item) => ({
        item,
        character: catalog.byId.get(item.slug),
      }))}
    />
  );
});
