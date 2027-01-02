import { navigateTabs, useEntryFocus } from "./keyboard.js";
import { UIIcon, EmptyIllustration } from "./ui-icons.jsx";
import { observer } from "mobx-react-lite";
import { useEffect, useRef, useState } from "react";
import {
  rosters,
  library,
  catalog,
  ui,
  actions,
  battle,
  photoImport,
  album,
} from "./stores/index.js";
import { cardStatus } from "./stores/rosters.js";
import { formatAlbumNumbers } from "./tactics-album.js";
import {
  evaluateRosterForGame,
  rosterStoreLookup,
} from "./game-roster-check.js";
import { RoleIcons } from "./character-roles.jsx";
import { useDialogBackdrop } from "./dialog-backdrop.js";
import { RosterSquads } from "./roster-squads.jsx";
import { RosterCodeFields } from "./roster-code-dialog.jsx";
import { PhotoButton } from "./photo-import/dialog.jsx";
import React, { memo } from "react";
import { Avatar, CollectionStatus, Control, number, count } from "./common.jsx";
const Options = ({ names, empty }) => (
  <>
    <option value="">{empty}</option>
    {names.map((name) => (
      <option key={name} value={name}>
        {name}
      </option>
    ))}
  </>
);
const RosterTile = memo(function RosterTile({
  roster: r,
  status,
  subtitle,
  missing,
  portraits,
  groups,
  gameCheck,
  onPlayGame,
}) {
  return (
    <article className="roster-tile">
      <div className="roster-tile-top">
        <span className="eyebrow">
          {r.affiliation || "No primary affiliation"}
        </span>
        <span className="tag">{status}</span>
      </div>
      <button
        className="roster-title"
        data-rs="edit"
        data-id={r.id}
        onClick={(event) => {
          event.stopPropagation();
          rosters.open(r.id);
        }}
      >
        {r.name}
      </button>
      <div className="roster-portraits">
        {portraits.map((c) => (
          <Avatar key={c.slug} character={c} />
        ))}
        {r.characters.length > 6 && (
          <span className="portrait-overflow">+{r.characters.length - 6}</span>
        )}
        {!r.characters.length && (
          <span className="muted">No characters selected yet</span>
        )}
      </div>
      <RoleIcons
        slugs={r.characters}
        tactics={r.tactics}
        context="roster"
        owner={r.id}
      />
      <p className="roster-subtitle">{subtitle}</p>
      <div className="roster-tags">
        {groups.map((g) => (
          <span className="tag" key={g.id}>
            {g.name}
          </span>
        ))}
        <span className={"tag" + (missing ? " missing-tag" : "")}>
          {!r.characters.length
            ? "Empty roster"
            : missing
              ? "Missing " + count(missing, "model", "models")
              : "All models owned"}
        </span>
        {gameCheck &&
          (gameCheck.playable ? (
            <button
              type="button"
              className="tag game-roster-tag ready"
              data-gm="play-tile"
              data-roster={r.id}
              onClick={(event) => {
                event.stopPropagation();
                onPlayGame(r.id);
              }}
            >
              Play in Game →
            </button>
          ) : (
            <span
              className="tag missing-tag game-roster-tag unavailable"
              data-gm="unavailable-tile"
              data-roster={r.id}
              title={"Unavailable in Game: " + gameCheck.summary}
            >
              Game unavailable
            </span>
          ))}
      </div>
      <div className="actions roster-tile-actions">
        <button
          className="primary"
          data-rs="edit"
          data-id={r.id}
          onClick={(event) => {
            event.stopPropagation();
            rosters.open(r.id);
          }}
        >
          Open<span className="roster-action-word"> Roster</span>
          <span className="roster-action-arrow"> →</span>
        </button>
        <button
          data-bt="prepare"
          data-roster={r.id}
          onClick={() => battle.prepare(r.id)}
        >
          Battle<span className="roster-action-arrow"> →</span>
        </button>
        <button
          data-rs="duplicate"
          data-id={r.id}
          onClick={(event) => {
            event.stopPropagation();
            rosters.duplicate(r.id);
          }}
        >
          Duplicate
        </button>
        <button data-rs="export-code" onClick={() => rosters.showCode(r.id)}>
          <span className="roster-action-word">Roster </span>Code
        </button>
        <button
          className="quiet"
          data-rs="delete"
          data-id={r.id}
          aria-label={"Delete roster " + r.name}
          onClick={(event) => {
            event.stopPropagation();
            rosters.remove(r.id);
          }}
        >
          ×
        </button>
      </div>
    </article>
  );
});
export const RosterList = observer(function RosterList({
  items,
  filters,
  affiliations,
  groups,
  total,
}) {
  return (
    <>
      <div className="heading">
        <div>
          <span className="eyebrow">04 / Rosters</span>
          <h1>My Rosters</h1>
          <p>Saved rosters, cards, and groups for different game plans.</p>
        </div>
        <div className="actions">
          <button data-rs="import-code" onClick={rosters.showCodeImport}>
            Import by Code
          </button>
          <button
            className="photo-add-button"
            onClick={() => {
              rosters.open();
              photoImport.openRoster("characters");
            }}
          >
            <UIIcon name="camera" /> Photo Import
          </button>
          <button
            data-rs="groups"
            onClick={(event) => {
              event.stopPropagation();
              rosters.showGroups();
            }}
          >
            Groups
          </button>
          <button
            className="primary"
            data-rs="new"
            onClick={(event) => {
              event.stopPropagation();
              rosters.open();
            }}
          >
            New Roster +
          </button>
        </div>
      </div>
      <div className="catalog-tools">
        <label className="search-label">
          <span className="sr-only">Search rosters</span>
          <Control
            id="roster-search"
            type="search"
            value={filters.query}
            placeholder="Search rosters by name…"
            autoComplete="off"
            onChange={(event) => {
              event.stopPropagation();
              rosters.setFilter("query", event.target.value);
            }}
          />
        </label>
        <div className="filter-row roster-filters">
          <label>
            Affiliation
            <Control
              as="select"
              id="roster-affiliation"
              aria-label="Roster affiliation"
              value={filters.affiliation}
              onChange={(event) => {
                event.stopPropagation();
                rosters.setFilter("affiliation", event.target.value);
              }}
            >
              <Options names={affiliations} empty="All affiliations" />
            </Control>
          </label>
          <label>
            Group
            <Control
              as="select"
              id="roster-group"
              aria-label="Roster group"
              value={filters.group}
              onChange={(event) => {
                event.stopPropagation();
                rosters.setFilter("group", event.target.value);
              }}
            >
              <option value="">All groups</option>
              <option value="__none">No group</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </Control>
          </label>
          <label className="check only-owned">
            <Control
              id="roster-owned"
              type="checkbox"
              checked={filters.owned}
              onChange={(event) => {
                event.stopPropagation();
                rosters.setFilter("owned", event.target.checked);
              }}
            />
            All models owned
          </label>
          <button
            className="quiet"
            data-rs="reset-filters"
            onClick={(event) => {
              event.stopPropagation();
              rosters.resetFilters();
            }}
          >
            Reset
          </button>
        </div>
      </div>
      <div className="list-heading">
        <span role="status" aria-live="polite">
          {count(items.length, "roster", "rosters")}
        </span>
        <span>Recently updated first</span>
      </div>
      {items.length ? (
        <div className="roster-grid">
          {items.map((item) => (
            <RosterTile key={item.roster.id} {...item} />
          ))}
        </div>
      ) : (
        <div className="empty roster-empty">
          <EmptyIllustration name="roster" />
          <h2>{total ? "Nothing found" : "Create your first roster"}</h2>
          <p>
            {total
              ? "Try changing your search query or clearing filters."
              : "Select characters and cards, name your roster, and save it."}
          </p>
          <button
            className="primary"
            data-rs={total ? "reset-filters" : "new"}
            onClick={(event) => {
              event.stopPropagation();
              total ? rosters.resetFilters() : rosters.open();
            }}
          >
            {total ? "Reset Filters" : "Create Roster +"}
          </button>
        </div>
      )}
    </>
  );
});
const SelectedItem = memo(function SelectedItem({ item, kind }) {
  const { slug, character: c, card, status, affiliated } = item;
  return (
    <div className="selected-row">
      {kind === "characters" ? (
        <>
          <div className="selected-character-main">
            <button
              className="selected-character"
              data-action="character"
              onClick={() => actions.openCharacter(slug)}
              data-slug={slug}
            >
              <Avatar character={c} />
              <span>
                <strong>{c.name}</strong>
                <small>{c.alterEgo}</small>
                <span className="selected-meta">
                  Threat {c.threatLevel} · <CollectionStatus status={status} />
                  {affiliated ? " · Affiliated" : ""}
                </span>
              </span>
            </button>
            <RoleIcons slug={slug} compact />
          </div>
          <div className="selected-row-actions">
            <button
              className="quiet character-card-picker"
              data-rs="character-cards"
              data-slug={slug}
              aria-label={"Add cards for " + c.name}
              onClick={(event) => {
                event.stopPropagation();
                rosters.openPicker("tactics", slug);
              }}
            >
              Add Cards
            </button>
            <button
              className="quiet"
              data-rs="remove-item"
              data-kind={kind}
              data-slug={slug}
              aria-label={"Remove " + c.name + " from roster"}
              onClick={(event) => {
                event.stopPropagation();
                rosters.removeItem(kind, slug);
              }}
            >
              Remove ×
            </button>
          </div>
        </>
      ) : (
        <>
          <button
            className="selected-card"
            data-rs="card"
            data-kind={kind}
            data-slug={slug}
            onClick={(event) => {
              event.stopPropagation();
              actions.showGameCard(kind, slug);
            }}
          >
            <span className="card-symbol">
              {kind === "tactics"
                ? "TT"
                : kind === "gems"
                  ? "IG"
                  : card?.type === "Secure"
                    ? "S"
                    : "E"}
            </span>
            <span>
              <strong>
                {item.albumNumber && (
                  <span className="picker-album-number" data-album-number>
                    {item.albumNumber}
                  </span>
                )}
                {card?.name || slug}
              </strong>
              <small>
                {kind === "crises"
                  ? `${card?.type === "Secure" ? "Secure" : "Extract"} · Threat ${card?.threatLevel ?? "—"} · Map ${card?.setup || "—"}`
                  : kind === "gems"
                    ? `Threat +${card?.threatLevel ?? 0}`
                    : card?.affiliation?.name || "Unaffiliated"}{" "}
                · {status}
              </small>
            </span>
          </button>
          <button
            className="quiet"
            data-rs="remove-item"
            data-kind={kind}
            data-slug={slug}
            onClick={(event) => {
              event.stopPropagation();
              rosters.removeItem(kind, slug);
            }}
          >
            Remove ×
          </button>
        </>
      )}
    </div>
  );
});
export const RosterEditor = observer(function RosterEditor({
  roster: r,
  saved,
  conflict,
  groups,
  affiliations,
  tab,
  items,
  notes,
  secure,
  extract,
  gameCheck,
  onPlayGame,
}) {
  const entryHeading = useRef(null),
    nameInput = useRef(null);
  useEntryFocus(entryHeading, r.id);
  const nameError = !!rosters.error && !r.name.trim();
  const focusName = () => {
    nameInput.current?.focus({ preventScroll: true });
    nameInput.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  useEffect(() => {
    if (nameError) focusName();
  }, [nameError]);
  const source = r.tournamentSource;
  return (
    <>
      <div className="heading">
        <div>
          <span className="eyebrow">05 / Roster Editor</span>
          <h1 ref={entryHeading} tabIndex={-1}>
            {saved ? "Edit Roster" : "New Roster"}
          </h1>
          <p>Changes are applied when you click "Save Roster".</p>
        </div>
        <div className="actions">
          <button data-rs="export-code" onClick={() => rosters.showCode()}>
            Roster Code
          </button>
          <button data-rs="import-code" onClick={rosters.showCodeImport}>
            Import by Code
          </button>
          <button
            data-rs="back"
            onClick={(event) => {
              event.stopPropagation();
              rosters.navigate();
            }}
          >
            ← Back to Rosters
          </button>
        </div>
      </div>
      {source && (
        <div className="notice roster-origin">
          <b>From tournament archive</b> · {source.player} · {source.record} ·
          place {source.place} / {source.fieldSize}
          <br />
          <a href={source.url} target="_blank" rel="noopener">
            {source.event} ↗
          </a>
        </div>
      )}
      {conflict && (
        <div className="notice">
          The saved roster was modified in another tab. Review the latest
          version before saving.
        </div>
      )}
      <div className="editor-info">
        <div className="editor-fields">
          <label className="field">
            Roster Name
            <Control
              id="editor-name"
              ref={nameInput}
              aria-invalid={nameError || undefined}
              aria-describedby={nameError ? "editor-name-error" : undefined}
              value={r.name}
              maxLength={100}
              placeholder="e.g. Web Warriors · Control"
              onChange={(event) => {
                event.stopPropagation();
                rosters.setField("name", event.target.value);
              }}
            />
            {nameError && (
              <span id="editor-name-error" className="field-error" role="alert">
                Enter a roster name.
              </span>
            )}
          </label>
          <label className="field">
            Primary Affiliation
            <Control
              as="select"
              id="editor-affiliation"
              aria-label="Primary affiliation"
              value={r.affiliation}
              onChange={(event) => {
                event.stopPropagation();
                rosters.setField("affiliation", event.target.value);
              }}
            >
              <Options names={affiliations} empty="No primary affiliation" />
            </Control>
          </label>
        </div>
        <div id="editor-error" className="editor-error" role="alert">
          {!nameError && rosters.error}
        </div>
        <div className="editor-groups">
          <span className="field-label">Groups</span>
          <div className="group-checks">
            {groups.map((g) => (
              <label key={g.id} className="check">
                <Control
                  type="checkbox"
                  data-editor-group={g.id}
                  checked={r.groups.includes(g.id)}
                  onChange={(event) => {
                    event.stopPropagation();
                    rosters.setGroup(g.id, event.target.checked);
                  }}
                />
                {g.name}
              </label>
            ))}
            {!groups.length && <span className="muted">No groups yet</span>}
            <button
              className="quiet"
              data-rs="new-group"
              onClick={(event) => {
                event.stopPropagation();
                rosters.groupForm();
              }}
            >
              + New Group
            </button>
          </div>
        </div>
      </div>
      <div className="roster-summary">
        <span>
          <b>{r.characters.length}</b> / 10 characters
        </span>
        <span>
          <b>{r.tactics.length}</b> / 10 tactics
        </span>
        <span>
          Secure <b>{secure}</b> / 5
        </span>
        <span>
          Extract <b>{extract}</b> / 5
        </span>
        {r.gems.length > 0 && (
          <span>
            <b>{r.gems.length}</b> {r.gems.length === 1 ? "gem" : "gems"}
          </span>
        )}
      </div>
      <RoleIcons
        slugs={r.characters}
        tactics={r.tactics}
        context="roster"
        owner={r.id}
      />
      <RosterSquads />
      <div
        className="editor-tabs"
        onKeyDown={navigateTabs}
        role="tablist"
        aria-label="Roster sections"
      >
        {[
          ["characters", "Characters"],
          ["tactics", "Tactics"],
          ["crises", "Crises"],
          ["gems", "Gems"],
        ].map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            tabIndex={tab === id ? 0 : -1}
            id={"roster-tab-" + id}
            aria-controls="roster-tab-panel"
            data-rs="tab"
            data-tab={id}
            className={tab === id ? "selected" : ""}
            onClick={(event) => {
              event.stopPropagation();
              rosters.setTab(id);
            }}
          >
            {label}
            <span>{r[id].length}</span>
          </button>
        ))}
      </div>
      <div
        id="roster-tab-panel"
        role="tabpanel"
        aria-labelledby={"roster-tab-" + tab}
      >
        <div className="section-title roster-section-title">
          <h2>
            {tab === "characters"
              ? "Characters"
              : tab === "tactics"
                ? "Team Tactics Cards"
                : tab === "gems"
                  ? "Infinity Gems"
                  : "Secure & Extract"}
          </h2>
          <div className="actions photo-section-actions">
            {tab !== "gems" && <PhotoButton kind={tab} />}
            {items.length > 0 && (
              <button
                data-rs="pick"
                className="primary"
                onClick={(event) => {
                  event.stopPropagation();
                  rosters.openPicker();
                }}
              >
                + Add
              </button>
            )}
          </div>
        </div>
        {items.length ? (
          <>
            {tab === "tactics" &&
              (() => {
                const numbered = items.filter(
                  (item) => item.albumNumbers?.length > 0,
                );
                if (!numbered.length) return null;
                const missingAlbum = items.length - numbered.length;
                return (
                  <div
                    className="roster-album-numbers"
                    data-roster-album-numbers
                  >
                    <span className="roster-album-label">
                      Album numbers:
                    </span>
                    <ol
                      className="roster-album-list"
                      aria-label="Tactics album numbers in order"
                    >
                      {numbered.map((item) => (
                        <li
                          key={item.slug}
                          className="roster-album-chip"
                          data-roster-album-item={item.albumNumbers[0]}
                          title={item.card?.name || item.slug}
                        >
                          {formatAlbumNumbers(item.albumNumbers)}
                        </li>
                      ))}
                    </ol>
                    {missingAlbum > 0 && (
                      <span className="roster-album-missing">
                        not in album: {missingAlbum}
                      </span>
                    )}
                  </div>
                );
              })()}
            <div className="selected-items">
              {items.map((item) => (
                <SelectedItem
                  key={tab + ":" + item.slug}
                  item={item}
                  kind={tab}
                />
              ))}
            </div>
          </>
        ) : (
          <div className="empty">
            <EmptyIllustration name="roster" />
            <h3>
              {tab === "characters"
                ? "No characters selected"
                : tab === "tactics"
                  ? "No tactics selected"
                  : tab === "gems"
                    ? "No Infinity Gems selected"
                    : "No crises selected"}
            </h3>
            <p>
              Add items from the catalog. Incomplete rosters can still be saved.
            </p>
            <button
              data-rs="pick"
              className="primary"
              onClick={(event) => {
                event.stopPropagation();
                rosters.openPicker();
              }}
            >
              + Add
            </button>
          </div>
        )}
      </div>
      {notes.length > 0 && (
        <div className="notice">
          {notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      )}
      <p className="roster-footnote">
        Counters are a guide for a standard roster. Card statuses are taken from
        Jarvis; this is not a full rules or tournament legality check.
      </p>
      <div className="editor-footer">
        <div className="actions">
          {saved && (
            <>
              <button data-bt="prepare-editor" onClick={battle.prepareEditor}>
                Start Battle →
              </button>
              {gameCheck &&
                (gameCheck.playable ? (
                  <button
                    type="button"
                    data-gm="play-editor"
                    onClick={onPlayGame}
                  >
                    Play in Game →
                  </button>
                ) : (
                  <button
                    type="button"
                    data-gm="play-editor"
                    disabled
                    title={"Unavailable in Game: " + gameCheck.summary}
                  >
                    Game Unavailable
                  </button>
                ))}
              <button
                className="quiet"
                data-rs="duplicate"
                data-id={r.id}
                onClick={(event) => {
                  event.stopPropagation();
                  rosters.duplicate(r.id);
                }}
              >
                Duplicate
              </button>
              <button
                className="quiet"
                data-rs="delete"
                data-id={r.id}
                onClick={(event) => {
                  event.stopPropagation();
                  rosters.remove(r.id);
                }}
              >
                Delete
              </button>
            </>
          )}
        </div>
        <div className="actions">
          <button
            data-rs="back"
            onClick={(event) => {
              event.stopPropagation();
              rosters.navigate();
            }}
          >
            Cancel
          </button>
          <button
            className="primary"
            data-rs="save"
            onClick={(event) => {
              event.stopPropagation();
              if (rosters.save()) actions.showRosterList();
              else if (!r.name.trim()) focusName();
            }}
          >
            Save Roster
          </button>
        </div>
      </div>
    </>
  );
});
const CardStats = memo(function CardStats({ stats, covered }) {
  if (!stats || !covered)
    return (
      <span className="picker-card-stats muted">
        No complete data in this context
      </span>
    );
  return (
    <span className="picker-card-stats">
      <span
        className="card-pick-rate"
        title="Share of fully parsed lists in the selected context; list variants for a single run are weighted 1/M"
      >
        <b>{number(stats.share)}%</b> pick rate
      </span>
      <span>{count(stats.count, "roster", "rosters")}</span>
      <span title="Total performance points for runs with this card">
        Σ {number(stats.points)}
      </span>
      <span title="Smoothed average points; 0 when fewer than 4 scored runs">
        avg {number(stats.average)}
      </span>
    </span>
  );
});
const CharacterOptions = ({ characters }) =>
  characters.map((c) => (
    <option key={c.slug} value={c.slug}>
      {c.name}
      {c.alterEgo ? " · " + c.alterEgo : ""}
    </option>
  ));
function CardInsights({
  picker: p,
  coverage,
  affiliations,
  characters,
  relatedName,
}) {
  return (
    <section
      className="card-insight-tools"
      aria-label="Popularity and points context"
    >
      <strong>Popularity &amp; Points</strong>
      <div className="card-insight-controls">
        <label>
          Roster affiliation
          <Control
            as="select"
            id="roster-picker-stats-affiliation"
            aria-label="Affiliation for card statistics"
            value={p.statsAffiliation}
            onChange={(event) => {
              event.stopPropagation();
              rosters.setPicker("statsAffiliation", event.target.value);
            }}
          >
            <Options names={affiliations} empty="All affiliations" />
          </Control>
        </label>
        <label>
          Character in roster
          <Control
            as="select"
            id="roster-picker-stats-character"
            aria-label="Character for card statistics"
            value={p.statsCharacter}
            onChange={(event) => {
              event.stopPropagation();
              rosters.setPicker("statsCharacter", event.target.value);
            }}
          >
            <option value="">Any character</option>
            <CharacterOptions characters={characters} />
          </Control>
        </label>
        <label>
          Sort by
          <Control
            as="select"
            id="roster-picker-sort"
            aria-label="Sort cards"
            value={p.sort}
            onChange={(event) => {
              event.stopPropagation();
              rosters.setPicker("sort", event.target.value);
            }}
          >
            {[
              ["popularity", "By pick rate"],
              ["points", "By total points"],
              ["average", "By average points"],
              ["name", "Alphabetically"],
            ].map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Control>
        </label>
      </div>
      {p.relatedTo && (
        <label className="check related-card-switch">
          <Control
            type="checkbox"
            id="roster-picker-related"
            checked={p.relatedOnly}
            onChange={(event) => {
              event.stopPropagation();
              rosters.setPicker("relatedOnly", event.target.checked);
            }}
          />
          Related cards only: {relatedName || "character"}
        </label>
      )}
      <p className="card-insight-coverage" role="status">
        Stats from {coverage.covered} of {coverage.total} lists in context
        {coverage.excluded ? ` · ${coverage.excluded} not fully parsed` : ""}.
      </p>
      <details data-ui-disclosure className="card-insight-method">
        <summary>How metrics are calculated</summary>
        <p>
          Pick rate is the share of lists including the card. Variants of a
          single run are weighted 1/M; different printings of a card are
          combined. Only fully parsed lists for the card type are counted in the
          denominator. Total and average points use scored completed runs and
          the standard tournament formula, including negative results; the
          average is smoothed and set to 0 below 4 scored runs. Affiliation and
          character filters apply together.
        </p>
      </details>
    </section>
  );
}
const PickerRow = memo(
  function PickerRow({ item, kind, covered, albumNumber }) {
    const { card: c, chosen, stats, owners, status } = item,
      isCard = kind !== "characters";
    return (
      <div
        className={"picker-result" + (chosen ? " chosen" : "")}
        data-card-slug={isCard ? c.slug : undefined}
        data-popularity={isCard ? stats?.share || 0 : undefined}
        data-points={isCard ? stats?.points || 0 : undefined}
      >
        <label className="check picker-check">
          <Control
            type="checkbox"
            data-pick-kind={kind}
            value={c.slug}
            checked={chosen}
            onChange={(event) => {
              event.stopPropagation();
              rosters.choose(kind, c.slug, event.target.checked);
            }}
          />
          {!isCard ? (
            <Avatar character={c} />
          ) : (
            <span className="card-symbol">
              {kind === "tactics"
                ? "TT"
                : kind === "gems"
                  ? "IG"
                  : c.type === "Secure"
                    ? "S"
                    : "E"}
            </span>
          )}
          <span>
            <strong>
              {albumNumber && (
                <span className="picker-album-number" data-album-number>
                  {albumNumber}
                </span>
              )}
              {c.name}
            </strong>
            <small>
              {!isCard ? (
                <>
                  {c.alterEgo} · Threat {c.threatLevel} ·{" "}
                  <CollectionStatus status={status} />
                </>
              ) : kind === "tactics" ? (
                `${c.affiliation?.name || "Unaffiliated"} · ${status}`
              ) : kind === "gems" ? (
                `Threat +${c.threatLevel ?? 0} · ${status}`
              ) : (
                `${c.type === "Secure" ? "Secure" : "Extract"} · Threat ${c.threatLevel} · ${status} · ${c.challengerStatus === "legal" ? "Challenger" : "Non-Challenger"}`
              )}
            </small>
            {owners?.length > 0 && (
              <span className="picker-card-owners">
                {owners.length === 1 ? "Character" : "Characters"}:{" "}
                {owners.join(", ")}
              </span>
            )}
            {isCard && kind !== "gems" && (
              <CardStats stats={stats} covered={covered} />
            )}
          </span>
        </label>
        {!isCard && <RoleIcons slug={c.slug} compact />}
        <button
          className="quiet"
          data-action={!isCard ? "character" : undefined}
          data-rs={isCard ? "card" : undefined}
          data-kind={isCard ? kind : undefined}
          data-slug={c.slug}
          aria-label={"View " + c.name}
          onClick={(event) => {
            event.stopPropagation();
            isCard
              ? actions.showGameCard(kind, c.slug)
              : actions.openCharacter(c.slug);
          }}
        >
          ↗
        </button>
      </div>
    );
  },
  (a, b) =>
    a.kind === b.kind &&
    a.covered === b.covered &&
    a.albumNumber === b.albumNumber &&
    a.item.card === b.item.card &&
    a.item.chosen === b.item.chosen &&
    a.item.stats === b.item.stats &&
    a.item.status?.kind === b.item.status?.kind &&
    (typeof a.item.status === "string"
      ? a.item.status === b.item.status
      : true) &&
    (a.item.owners || []).join("|") === (b.item.owners || []).join("|"),
);
export const RosterPicker = observer(function RosterPicker({
  picker: p,
  items,
  coverage,
  affiliations,
  archiveAffiliations,
  characters,
  relatedName,
  title,
  selectedCount,
  error,
}) {
  const kind = p.kind,
    isCard = kind !== "characters",
    filtered = !!(
      p.query ||
      p.affiliation ||
      p.owned ||
      p.type ||
      p.available ||
      p.relatedOnly ||
      (kind === "crises" && !p.challenger)
    );
  return (
    <>
      <div className="dialog-heading">
        <div>
          <h2>{title}</h2>
          <p>Select items to include in the current roster.</p>
        </div>
        <button
          className="quiet close"
          data-rs="close-picker"
          aria-label="Close picker"
          onClick={(event) => {
            event.stopPropagation();
            rosters.closePicker();
          }}
        >
          <UIIcon name="close" />
        </button>
      </div>
      <div className="picker-tools">
        <Control
          className="picker-search"
          id="roster-picker-search"
          type="search"
          value={p.query}
          placeholder="Search by word prefix…"
          aria-label="Search items to add"
          onChange={(event) => {
            event.stopPropagation();
            rosters.setPicker("query", event.target.value);
          }}
        />
        <div className="picker-filters">
          {(kind === "characters" || kind === "tactics") && (
            <Control
              as="select"
              id="roster-picker-affiliation"
              aria-label={
                isCard ? "Card affiliation" : "Character affiliation"
              }
              value={p.affiliation}
              onChange={(event) => {
                event.stopPropagation();
                rosters.setPicker("affiliation", event.target.value);
              }}
            >
              <Options
                names={affiliations}
                empty={isCard ? "Any card affiliation" : "All affiliations"}
              />
            </Control>
          )}
          {kind === "crises" && (
            <Control
              as="select"
              id="roster-picker-type"
              aria-label="Crisis type"
              value={p.type}
              onChange={(event) => {
                event.stopPropagation();
                rosters.setPicker("type", event.target.value);
              }}
            >
              <option value="">Secure &amp; Extract</option>
              <option value="Secure">Secure</option>
              <option value="Extraction">Extract</option>
            </Control>
          )}
          {kind === "tactics" && (
            <Control
              as="select"
              id="roster-picker-character"
              aria-label="Card character"
              value={p.relatedOnly ? p.relatedTo : ""}
              onChange={(event) => {
                event.stopPropagation();
                rosters.setPicker("relatedTo", event.target.value);
              }}
            >
              <option value="">Card character: any</option>
              <CharacterOptions characters={characters} />
            </Control>
          )}
          {kind === "crises" && (
            <label className="check">
              <Control
                id="roster-picker-challenger"
                type="checkbox"
                checked={p.challenger}
                onChange={(event) => {
                  event.stopPropagation();
                  rosters.setPicker("challenger", event.target.checked);
                }}
              />
              Challenger only
            </label>
          )}
          {kind === "characters" ? (
            <label className="check">
              <Control
                id="roster-picker-owned"
                type="checkbox"
                checked={p.owned}
                onChange={(event) => {
                  event.stopPropagation();
                  rosters.setPicker("owned", event.target.checked);
                }}
              />
              Owned
            </label>
          ) : (
            <label className="check">
              <Control
                id="roster-picker-available"
                type="checkbox"
                checked={p.available}
                onChange={(event) => {
                  event.stopPropagation();
                  rosters.setPicker("available", event.target.checked);
                }}
              />
              Legal in Standard
            </label>
          )}
        </div>
        {coverage && (
          <CardInsights
            picker={p}
            coverage={coverage}
            affiliations={archiveAffiliations}
            characters={characters}
            relatedName={relatedName}
          />
        )}
      </div>
      <div className="picker-summary">
        <span>{items.length} found</span>
        {filtered && (
          <button
            className="quiet picker-reset"
            onClick={(event) => {
              event.stopPropagation();
              rosters.resetPickerFilters();
            }}
          >
            Reset search &amp; filters
          </button>
        )}
        <span>Selected: {selectedCount}</span>
      </div>
      <div className="picker-results">
        {error && isCard && <div className="notice">{error}</div>}
        {items.length ? (
          items.map((item) => (
            <PickerRow
              key={kind + ":" + item.card.slug}
              item={item}
              kind={kind}
              covered={coverage?.covered || 0}
              albumNumber={
                kind === "tactics" || kind === "gems"
                  ? album.numbersOf(item.card)
                  : ""
              }
            />
          ))
        ) : (
          <div className="empty">
            <h3>Nothing found</h3>
            <p>
              {p.relatedOnly
                ? "No related cards match your search and filters. Resetting will show all cards while keeping the stats context."
                : "No items match your search and filters."}
            </p>
            {filtered && (
              <button
                onClick={(event) => {
                  event.stopPropagation();
                  rosters.resetPickerFilters();
                }}
              >
                Show {kind === "crises" ? "Challenger crises" : "all items"}
              </button>
            )}
          </div>
        )}
      </div>
      <div className="picker-footer">
        <span>Changes will be saved with the roster.</span>
        <button
          className="primary"
          data-rs="close-picker"
          onClick={(event) => {
            event.stopPropagation();
            rosters.closePicker();
          }}
        >
          Done
        </button>
      </div>
    </>
  );
});

const countText = (r) =>
  `${count(r.characters.length, "character", "characters")} · ${count(r.tactics.length, "tactic", "tactics")} · Secure ${rosters.crisisCount(r, "Secure")} / Extract ${rosters.crisisCount(r, "Extraction")}${r.gems?.length ? ` · ${count(r.gems.length, "gem", "gems")}` : ""}`;
export const RosterWorkspace = observer(function RosterWorkspace() {
  const gameLookup = rosterStoreLookup(catalog, rosters);
  const openInGame = (id) => {
    rosters.requestLeave(() => {
      ui.setPendingGameRoster(id);
      actions.navigate("game");
    });
  };
  const playDraftInGame = () => {
    const id = rosters.draft?.id;
    if (id && rosters.save()) {
      ui.setPendingGameRoster(id);
      actions.navigate("game");
    }
  };
  if (rosters.draft) {
    const r = rosters.draft,
      tab = rosters.tab;
    const items = r[tab].map((slug) => {
      if (tab === "characters")
        return {
          slug,
          character: catalog.byId.get(slug),
          status: library.status(slug),
          affiliated: catalog.byId
            .get(slug)
            ?.affiliations.some((a) => a.name === r.affiliation),
        };
      const card = rosters.card(tab, slug);
      const albumNumbers =
        tab === "tactics" || tab === "gems"
          ? album.numberListOf(card || { slug })
          : [];
      return {
        slug,
        card,
        status: cardStatus(card),
        albumNumbers,
        albumNumber: albumNumbers.length
          ? "#" + formatAlbumNumbers(albumNumbers)
          : "",
      };
    });
    if (tab === "tactics")
      items.sort(
        (a, b) =>
          (a.albumNumbers[0] ?? Infinity) - (b.albumNumbers[0] ?? Infinity),
      );
    return (
      <RosterEditor
        roster={r}
        saved={rosters.records.some((s) => s.id === r.id)}
        conflict={rosters.conflict}
        groups={rosters.groups}
        affiliations={rosters.affiliations}
        tab={tab}
        items={items}
        notes={rosters.notes}
        secure={rosters.crisisCount(r, "Secure")}
        extract={rosters.crisisCount(r, "Extraction")}
        gameCheck={gameLookup ? evaluateRosterForGame(r, gameLookup) : null}
        onPlayGame={playDraftInGame}
      />
    );
  }
  return (
    <RosterList
      items={rosters.visible.map((r) => ({
        roster: r,
        status:
          r.characters.length === 10 &&
          r.tactics.length === 10 &&
          rosters.crisisCount(r, "Secure") === 5 &&
          rosters.crisisCount(r, "Extraction") === 5
            ? "Complete"
            : "Draft",
        subtitle: countText(r),
        missing: rosters.missing(r),
        portraits: r.characters
          .slice(0, 6)
          .map((slug) => catalog.byId.get(slug)),
        groups: r.groups.map(
          (id) =>
            rosters.groups.find((g) => g.id === id) || { id, name: "Group" },
        ),
        gameCheck: gameLookup ? evaluateRosterForGame(r, gameLookup) : null,
        onPlayGame: openInGame,
      }))}
      filters={rosters.filters}
      affiliations={rosters.affiliations}
      groups={rosters.groups}
      total={rosters.records.length}
    />
  );
});
function Modal({ id, className, label, open, onClose, children }) {
  const ref = useRef(null);
  const backdrop = useDialogBackdrop(onClose);
  useEffect(() => {
    const el = ref.current;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);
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
export const RosterPickerModal = observer(function RosterPickerModal() {
  const p = rosters.picker,
    kind = p?.kind,
    coverage = rosters.coverage;
  const title = p?.relatedOnly
    ? `Character Cards · ${catalog.byId.get(p.relatedTo)?.name || ""}`
    : kind === "characters"
      ? "Add Characters"
      : kind === "tactics"
        ? "Add Tactics"
        : kind === "gems"
          ? "Add Infinity Gems"
          : "Add Crises";
  return (
    <Modal
      id="roster-picker-dialog"
      className={
        "roster-picker-dialog" +
        (p && (kind === "tactics" || kind === "crises")
          ? " card-insights-dialog"
          : "")
      }
      label="Add to roster"
      open={!!p}
      onClose={rosters.closePicker}
    >
      <div id="roster-picker-content">
        {p && rosters.draft && (
          <RosterPicker
            picker={p}
            items={rosters.pickerItems}
            coverage={
              coverage
                ? {
                    covered: coverage.covered,
                    total: coverage.total,
                    excluded: coverage.excluded,
                  }
                : null
            }
            affiliations={rosters.affiliations}
            archiveAffiliations={rosters.archiveAffiliations}
            characters={catalog.rows.filter((c) => !c.isGrunt)}
            relatedName={catalog.byId.get(p.relatedTo)?.name}
            title={title}
            selectedCount={rosters.draft[kind].length}
            error={rosters.cardError}
          />
        )}
      </div>
    </Modal>
  );
});
export const RosterActionModal = observer(function RosterActionModal() {
  const d = rosters.dialog;
  const [groupQuery, setGroupQuery] = useState("");
  const groupScroll = useRef(0);
  useEffect(() => {
    if (!d) {
      setGroupQuery("");
      groupScroll.current = 0;
    }
  }, [!!d]);
  const filteredGroups = rosters.groups.filter((g) =>
    g.name.toLocaleLowerCase().includes(groupQuery.trim().toLocaleLowerCase()),
  );
  return (
    <Modal
      id="roster-action-dialog"
      className="small-dialog"
      label="Roster actions"
      open={!!d}
      onClose={() => {
        if (!rosters.dialog) return;
        rosters.closeDialog();
      }}
    >
      <div id="roster-action-content">
        {d && (
          <>
            <div className="dialog-heading">
              <div>
                <h2>{d.title}</h2>
                <p>{d.description}</p>
              </div>
              <button
                className="quiet close"
                data-rs="close-action"
                aria-label="Close dialog"
                onClick={rosters.closeDialog}
              >
                <UIIcon name="close" />
              </button>
            </div>
            {["code-export", "code-import"].includes(d.type) && (
              <RosterCodeFields dialog={d} />
            )}
            {d.type === "leave" && (
              <div className="actions">
                <button
                  className="primary"
                  data-rs="save-leave"
                  onClick={() => rosters.leaveWith(true)}
                >
                  Save &amp; Leave
                </button>
                <button
                  data-rs="discard-leave"
                  onClick={() => rosters.leaveWith(false)}
                >
                  Leave Without Saving
                </button>
                <button
                  className="quiet"
                  data-rs="close-action"
                  onClick={rosters.closeDialog}
                >
                  Continue Editing
                </button>
              </div>
            )}
            {d.type === "conflict" && (
              <div className="actions">
                <button data-rs="reload-editor" onClick={rosters.reloadDraft}>
                  Load Latest
                </button>
                <button
                  className="primary"
                  data-rs="force-save"
                  onClick={rosters.forceSave}
                >
                  Save My Changes
                </button>
                <button data-rs="close-action" onClick={rosters.closeDialog}>
                  Cancel
                </button>
              </div>
            )}
            {d.type === "delete" && (
              <div className="actions">
                <button data-rs="close-action" onClick={rosters.closeDialog}>
                  Cancel
                </button>
                <button
                  className="primary"
                  data-rs="confirm-delete"
                  onClick={() => rosters.confirmRemove(d.id)}
                >
                  Delete Roster
                </button>
              </div>
            )}
            {d.type === "groups" && (
              <section
                className="group-manager"
                aria-label="Roster groups list"
              >
                <div className="group-tools">
                  <input
                    type="search"
                    aria-label="Search groups"
                    placeholder="Search groups…"
                    value={groupQuery}
                    onChange={(e) => {
                      groupScroll.current = 0;
                      setGroupQuery(e.target.value);
                    }}
                  />
                  <button
                    className="primary"
                    data-rs="new-group"
                    onClick={() => rosters.groupForm()}
                  >
                    + New Group
                  </button>
                </div>
                <p role="status">
                  Found {filteredGroups.length} of {rosters.groups.length}
                </p>
                <div
                  className="group-list"
                  ref={(el) => {
                    if (el) el.scrollTop = groupScroll.current;
                  }}
                  onScroll={(e) => {
                    groupScroll.current = e.currentTarget.scrollTop;
                  }}
                >
                  {filteredGroups.map((g) => (
                    <div key={g.id} className="group-row">
                      <span>
                        <strong>{g.name}</strong>
                        <small>
                          {count(
                            rosters.records.filter((r) =>
                              r.groups.includes(g.id),
                            ).length,
                            "roster",
                            "rosters",
                          )}
                        </small>
                      </span>
                      <div className="actions">
                        <button
                          data-rs="rename-group"
                          aria-label={"Rename group " + g.name}
                          onClick={() => rosters.groupForm(g.id)}
                        >
                          Rename
                        </button>
                        <button
                          className="quiet group-delete"
                          data-rs="delete-group"
                          aria-label={"Delete group " + g.name}
                          onClick={() => rosters.removeGroup(g.id)}
                        >
                          <UIIcon name="close" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {!filteredGroups.length && (
                    <div className="empty">
                      <p>
                        {rosters.groups.length
                          ? "Nothing found"
                          : "No groups yet"}
                      </p>
                      {groupQuery && (
                        <button
                          onClick={() => {
                            groupScroll.current = 0;
                            setGroupQuery("");
                          }}
                        >
                          Clear Search
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </section>
            )}
            {d.type === "group" && (
              <form
                id="roster-group-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  rosters.saveGroup();
                }}
              >
                <label className="field">
                  Group Name
                  <input
                    name="name"
                    maxLength={60}
                    required
                    value={d.name}
                    onChange={(e) => rosters.editGroupName(e.target.value)}
                    placeholder="Group name"
                  />
                </label>
                <div className="actions">
                  <button className="primary" type="submit">
                    {d.id ? "Save Name" : "Create Group"}
                  </button>
                  <button
                    type="button"
                    data-rs="close-action"
                    onClick={rosters.cancelGroup}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
            {d.type === "delete-group" && (
              <div className="actions">
                <button data-rs="groups" onClick={rosters.showGroups}>
                  Cancel
                </button>
                <button
                  className="primary"
                  data-rs="confirm-delete-group"
                  onClick={() => rosters.confirmRemoveGroup(d.id)}
                >
                  Delete Group
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
});
