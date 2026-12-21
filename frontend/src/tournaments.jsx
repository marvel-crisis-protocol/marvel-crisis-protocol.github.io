import { UIIcon } from "./ui-icons.jsx";
import React, { memo, useState } from "react";
import { Control, number, count } from "./common.jsx";
import { observer } from "mobx-react-lite";
import { tournaments as t, purchases, actions } from "./stores/index.js";
import { RatingValue } from "./character-rating.jsx";
const mean = (value) => (value === null ? "—" : number(value));
const initials = (name) =>
  name
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
const link = (value) => {
  try {
    const u = new URL(value);
    return u.protocol === "https:" ? u.href : "#";
  } catch {
    return "#";
  }
};
const date = (value) =>
  new Date(value + "T12:00:00").toLocaleDateString("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
const ArchiveCharacter = memo(function ArchiveCharacter({
  character: c,
  index,
  selected,
}) {
  return (
    <div className="at-character-entry">
      <button
        className={"at-character-button" + (c.count ? "" : " at-zero")}
        type="button"
        data-character={c.id}
        aria-pressed={selected}
        aria-label={`${c.name} (${c.alterEgo}), total ${number(c.points)} points, average ${mean(c.average)}, ${count(c.count, "roster", "rosters")}, affiliations: ${c.affiliations.join(", ") || "not listed in catalog"}`}
        onClick={(event) => {
          event.stopPropagation();
          t.chooseCharacter(c.id, false);
        }}
      >
        <span className="at-row-index" aria-hidden="true">
          {index + 1}
        </span>
        <span className="at-character-avatar" aria-hidden="true">
          {initials(c.name)}
        </span>
        <span className="at-character-name">
          <strong>{c.name}</strong>
          <small>
            {c.alterEgo} · {c.count}
          </small>
          <span className="at-character-affiliations">
            {c.affiliations.join(" · ") || "Not listed in catalog"}
          </span>
        </span>
        <span className="at-character-frequency">
          <span
            className={c.points < 0 ? "at-negative" : ""}
            title="Total points"
          >
            Σ {number(c.points)}
          </span>
          <small
            className={c.average < 0 ? "at-negative" : ""}
            title="Smoothed average with one zero result; 0 if fewer than 4 results"
          >
            Ø {mean(c.average)}
          </small>
          <small>
            <RatingValue rating={c.rating} compact />
          </small>
        </span>
      </button>
      <button
        type="button"
        className="at-character-catalog-arrow"
        data-action="catalog-character"
        data-slug={(c.inventoryIds || [c.id])[0]}
        aria-label={"Open " + c.name + " in Characters"}
        title="Open in Characters"
        onClick={(event) => {
          event.stopPropagation();
          actions.openCatalogCharacter((c.inventoryIds || [c.id])[0]);
        }}
      >
        <UIIcon name="external" />
      </button>
    </div>
  );
});
export function TournamentCharacters({
  rows,
  selected,
  collectionMode,
  playerMode,
}) {
  return rows.length ? (
    rows.map((c, i) => (
      <ArchiveCharacter
        key={c.id}
        character={c}
        index={i}
        selected={!collectionMode && !playerMode && c.id === selected}
      />
    ))
  ) : (
    <div className="at-empty-character">
      Nothing found.
      <br />
      Try another name.
    </div>
  );
}
export function TournamentAffiliations({ rows, selected }) {
  return rows.map((a, i) => (
    <label key={a.name} className="at-affiliation-option">
      <span className="at-row-index" aria-hidden="true">
        {i + 1}
      </span>
      <Control
        type="checkbox"
        value={a.name}
        checked={selected.includes(a.name)}
        onChange={(event) => t.toggleAffiliation(a.name, event.target.checked)}
      />
      <span className="at-affiliation-name">
        <strong>{a.name}</strong>
        <small>
          {count(a.scoredResults, "result", "results")}
        </small>
      </span>
      <span
        className={
          "at-affiliation-score " + (a.points < 0 ? "at-negative" : "")
        }
        role="status"
        aria-live="off"
        aria-label={`Total ${number(a.points)} points`}
      >
        {number(a.points)}
      </span>
      <span
        className={
          "at-affiliation-score " + (a.average < 0 ? "at-negative" : "")
        }
        role="status"
        aria-live="off"
        aria-label={`Smoothed average ${mean(a.average)}`}
      >
        {mean(a.average)}
      </span>
    </label>
  ));
}
export function TournamentPlayers({ rows, selected }) {
  return rows.length ? (
    rows.map((p, i) => (
      <label className="at-player-option" key={p.id}>
        <span className="at-row-index" aria-hidden="true">
          {i + 1}
        </span>
        <Control
          type="radio"
          name="at-player-choice"
          value={p.id}
          checked={selected === p.id}
          onChange={() => t.choosePlayer(p.id)}
        />
        <span className="at-player-name">
          <strong>{p.name}</strong>
          <small>
            #{p.id} · {p.country || "Country not listed"} ·{" "}
            {count(p.resultsCount, "result", "results")}{" "}
            · scored: {p.scoredResults}
          </small>
          <span className="at-player-affiliations">
            {p.affiliationCounts.length ? (
              p.affiliationCounts.map((a) => (
                <span className="at-affiliation-tag" key={a.name}>
                  {a.name} · {a.appearances}
                </span>
              ))
            ) : (
              <span className="at-affiliation-empty">
                No affiliation listed
              </span>
            )}
          </span>
        </span>
        <span
          className={"at-player-score " + (p.points < 0 ? "at-negative" : "")}
          role="status"
          aria-live="off"
          aria-label={`Total ${number(p.points)} points`}
        >
          {number(p.points)}
        </span>
        <span
          className={"at-player-score " + (p.average < 0 ? "at-negative" : "")}
          role="status"
          aria-live="off"
          aria-label={`Smoothed average ${mean(p.average)}`}
        >
          {mean(p.average)}
        </span>
      </label>
    ))
  ) : (
    <div className="at-player-empty">
      No players found. Try changing the search, country, or affiliation.
    </div>
  );
}
function Ownership({ status }) {
  return status ? (
    <small className={"at-ownership-tag at-" + status.kind}>
      {status.kind === "owned" ? "✓ " : ""}
      {status.label}
    </small>
  ) : (
    <small className="at-ownership-unknown">Collection not connected</small>
  );
}
function CatalogArrow({ slug, name }) {
  return (
    <button
      className="at-roster-catalog-arrow"
      type="button"
      data-action="catalog-character"
      data-slug={slug}
      aria-label={"Open " + name + " in Characters"}
      title="Open card in Characters"
      onClick={(event) => {
        event.stopPropagation();
        actions.openCatalogCharacter(slug);
      }}
    >
      <UIIcon name="external" />
    </button>
  );
}
function Placement({ row: r }) {
  return (
    <div className="at-placement-line">
      <span>
        {r.place === null ? (
          "Placement not published"
        ) : (
          <>
            {r.provisional
              ? "Current place"
              : r.resultBasis === "doubles_pair"
                ? "Pair place"
                : "Place"}{" "}
            <b>
              {r.place} / {r.fieldSize}
            </b>
          </>
        )}
        {r.sharedPlaceCount > 1
          ? ` · tied with ${count(r.sharedPlaceCount - 1, "player", "players")}`
          : ""}
        {r.stage === "main" ? " · main stage" : ""}
      </span>
      {r.performancePoints !== null ? (
        <span
          className={
            "at-points-badge " + (r.performancePoints < 0 ? "at-negative" : "")
          }
        >
          {number(r.performancePoints)} points
        </span>
      ) : (
        <span className="at-provisional-badge">
          {r.provisional ? "Event in progress" : "No final points"}
        </span>
      )}
    </div>
  );
}
const TournamentRosterCard = observer(function TournamentRosterCard({
  row: r,
  availability: a,
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="at-roster-card"
      data-roster={r.id}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="at-roster-summary">
        <span className="at-rank-mark" aria-hidden="true">
          {r.wins}W
        </span>
        <div className="at-roster-info">
          <div className="at-player-line">
            <h3>{r.player}</h3>
            {r.kind === "text" ? (
              <span className="at-text-badge">Text list</span>
            ) : r.kind === "restricted" ? (
              <span className="at-text-badge">List unavailable</span>
            ) : null}
            {r.variantCount > 1 && (
              <span className="at-variant-badge">Variant {r.variant}</span>
            )}
          </div>
          <div className="at-event-line">
            <time dateTime={r.date}>{date(r.date)}</time>
            <span className="at-event-name">{r.event}</span>
          </div>
          <div className="at-roster-affiliations">
            {r.affiliations.map((aff) => (
              <span className="at-affiliation-tag" key={aff}>
                {aff}
              </span>
            ))}
          </div>
          {r.resultBasis === "doubles_pair" && (
            <span className="at-text-badge">Pair result</span>
          )}
          <Placement row={r} />
          <div className="at-availability-line">
            {a && (
              <span
                className={"at-availability-tag" + (a.ready ? " at-ready" : "")}
              >
                {a.ready
                  ? "✓ All characters owned"
                  : a.complete
                    ? `Owned ${a.have} / ${a.total} · missing ${a.missing.length}`
                    : `Recognized ${a.total} characters · incomplete list`}
              </span>
            )}
          </div>
        </div>
        <div
          className="at-record"
          role="group"
          aria-label={`${r.wins} wins, ${r.losses} losses, ${r.draws} draws`}
        >
          <span className="at-win">{r.wins}</span>
          <span className="at-slash">/</span>
          <span className="at-loss">{r.losses}</span>
          <span className="at-slash">/</span>
          <span className="at-draw">{r.draws}</span>
        </div>
        <UIIcon name="chevron" className="at-chevron" />
      </summary>
      <div className="at-roster-body">
        {open && <TournamentRosterBody {...t.body(r)} />}
      </div>
    </details>
  );
});
export function TournamentRosters({ items, total, selectedPlayer }) {
  return items.length ? (
    items.map((item) => <TournamentRosterCard key={item.row.id} {...item} />)
  ) : (
    <div className="at-empty-state">
      <strong>
        {total ? "No rosters found" : "No rosters in this selection yet"}
      </strong>
      {total
        ? "Try another player name, event, or affiliation."
        : selectedPlayer
          ? 'This player has no rosters with the selected character. Choose another character or click "All Player Rosters".'
          : "Choose another character. The archive includes played results with published rosters."}
    </div>
  );
}
export function TournamentRosterBody({
  row: r,
  characters,
  selected,
  hasCollection,
}) {
  const scoring = r.scoringComponents;
  return (
    <>
      {scoring && (
        <p className="at-text-note">
          Points: 100 × {number(scoring.base, 2)} for W/L ×{" "}
          {scoring.field.toFixed(3)} for field size ×{" "}
          {scoring.placeFactor.toFixed(3)} for placement ≈{" "}
          {number(r.performancePoints)}. Draws are neutral; win bonus is capped
          at +0.5.
        </p>
      )}
      {r.resultBasis === "doubles_pair" && (
        <p className="at-text-note">
          Doubles event: W/L/D and placement apply to pair {r.teamName || ""};
          field size is the number of pairs. Shown is this player's published
          roster.
        </p>
      )}
      <div className="at-roster-actions">
        <button
          type="button"
          data-tournament-import={r.id}
          onClick={(event) => {
            event.stopPropagation();
            actions.openTournamentDraft(r);
          }}
        >
          Open in My Builder →
        </button>
      </div>
      <RosterBoxNeeds roster={r} />
      <div className="at-detail-caption">
        <span>
          {r.location} · List #{r.listId}
        </span>
        <a href={link(r.eventUrl)} target="_blank" rel="noopener noreferrer">
          Open Event ↗
        </a>
      </div>
      {r.topCutPlace && (
        <p className="at-text-note">
          Top Cut: place {r.topCutPlace} / {r.topCutFieldSize}; record{" "}
          {r.topCutRecord.wins}/{r.topCutRecord.losses}/{r.topCutRecord.draws}.
          This roster's points come from the main stage matching the W/L/D
          record shown.
        </p>
      )}
      {r.variantCount > 1 && r.pointsShare !== null && (
        <p className="at-text-note">
          {number(r.performancePoints)} points for this result are split across{" "}
          {r.variantCount} list variants: this variant's share is{" "}
          {number(r.pointsShare)}.
        </p>
      )}
      {r.kind !== "encoded" ? (
        <>
          <p className="at-text-note">
            {r.kind === "restricted"
              ? "List contents are not available in public view."
              : "Text list. Recognized character names are included in search; the full original is below."}
          </p>
          <div className="at-text-characters">
            {characters.map((c) => (
              <React.Fragment key={c.entry.id}>
                <button
                  className="at-co-chip"
                  data-character={c.entry.id}
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    t.chooseCharacter(c.entry.id, true);
                  }}
                >
                  {c.info.name}
                </button>
                <CatalogArrow slug={c.inventorySlug} name={c.info.name} />
                <Ownership status={c.status} />
              </React.Fragment>
            ))}
          </div>
          <pre className="at-raw-text">{r.rawText}</pre>
        </>
      ) : (
        <>
          <div className="at-roster-columns">
            <div className="at-roster-column">
              <h4>
                Characters <span>{r.characters.length}</span>
              </h4>
              <ul>
                {characters.map((c, i) => (
                  <li
                    key={(c.entry.id || c.entry.name) + ":" + i}
                    className={c.entry.id === selected ? "at-selected" : ""}
                  >
                    {c.entry.id ? (
                      <>
                        <span className="at-roster-character-name">
                          <button
                            className="at-roster-character-button"
                            data-character={c.entry.id}
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              t.chooseCharacter(c.entry.id, true);
                            }}
                          >
                            {c.info.name}
                          </button>
                          <CatalogArrow
                            slug={c.inventorySlug}
                            name={c.info.name}
                          />
                        </span>
                        <small>{c.info.alterEgo}</small>
                        <small className="at-roster-character-affiliations">
                          {c.info.affiliations.join(" · ") ||
                            "Not listed in catalog"}
                        </small>
                      </>
                    ) : (
                      c.entry.name
                    )}
                    {hasCollection && <Ownership status={c.status} />}{" "}
                    {(c.entry.gems || []).length > 0 && (
                      <small className="at-gems">
                        {c.entry.gems.join(" · ")}
                      </small>
                    )}
                  </li>
                ))}
              </ul>
            </div>
            <div className="at-roster-column">
              <h4>
                Team Tactics <span>{r.tactics.length}</span>
              </h4>
              <ul>
                {r.tactics.map((t, i) => (
                  <li key={t + ":" + i}>{t}</li>
                ))}
              </ul>
            </div>
            <div className="at-roster-column">
              <h4>
                Crises <span>{r.crises.length}</span>
              </h4>
              <ul>
                {r.crises.map((t, i) => (
                  <li key={t + ":" + i}>{t}</li>
                ))}
              </ul>
            </div>
          </div>
          {r.jarvisUrl && (
            <div className="at-roster-actions">
              <a
                href={link(r.jarvisUrl)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open in Jarvis Protocol ↗
              </a>
            </div>
          )}
        </>
      )}
    </>
  );
}
const RosterBoxNeeds = observer(function RosterBoxNeeds({ roster }) {
  const needs = purchases.rosterNeeds(roster);
  if (!needs) return null;
  const openBox = (box) => (
    <button
      key={box.code}
      type="button"
      data-needed-box={box.code}
      onClick={(e) => {
        e.stopPropagation();
        actions.openBoxSet(box.code);
      }}
    >
      {box.code} · {box.name} ↗
    </button>
  );
  const plan = (value, i) => (
    <div className="at-box-plan" key={value.boxes.map((b) => b.code).join("|")}>
      {needs.plans.length > 1 && <strong>Option {i + 1}</strong>}
      <ul>
        {value.boxes.map((box) => (
          <li key={box.code}>
            {openBox(box)}
            <small>Needed: {box.needed.map((c) => c.name).join(" · ")}</small>
          </li>
        ))}
      </ul>
    </div>
  );
  return (
    <section
      className="at-roster-box-needs"
      data-roster-box-needs={roster.id}
      aria-label="Boxes needed for this roster"
    >
      <h4>Missing Boxes</h4>
      {!needs.complete ? (
        <p>
          Roster was not fully recognized — a complete purchase list cannot be
          determined yet.
        </p>
      ) : needs.minimum === 0 ? (
        <p className="at-ready">
          All characters are already owned — no boxes needed.
        </p>
      ) : (
        <>
          <p>
            Missing:{" "}
            {needs.missing
              .map((c) => c.name + (c.count > 1 ? ` ×${c.count}` : ""))
              .join(" · ")}
          </p>
          {needs.minimum !== null ? (
            <>
              <p>
                <b>
                  Minimum {count(needs.minimum, "box", "boxes")}
                </b>{" "}
                from the current catalog
              </p>
              {plan(needs.plans[0], 0)}
              {needs.plans.length > 1 && (
                <details data-ui-disclosure>
                  <summary>Other minimal options</summary>
                  {needs.plans.slice(1).map((p, i) => plan(p, i + 1))}
                </details>
              )}
            </>
          ) : (
            <>
              <p>Box options for missing characters:</p>
              <ul>
                {needs.choices.map((c) => (
                  <li key={c.id}>
                    <b>{c.name}</b>
                    {c.boxes.length ? (
                      c.boxes.map(openBox)
                    ) : (
                      <small>No box set with this character in the catalog.</small>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          <small>
            Based on characters in your collection. Tactics and Crises are not
            checked.
          </small>
        </>
      )}
    </section>
  );
});
function ScoreContext({ affiliations, playerName, suffix = "all results" }) {
  return (
    <p className="at-score-context">
      {affiliations.length ? (
        <>
          Points in rosters: <b>{affiliations.join(" · ")}</b>
        </>
      ) : (
        "Points across all affiliations"
      )}
      {playerName ? (
        <>
          {" "}
          · player <b>{playerName}</b>
        </>
      ) : null}{" "}
      · {suffix}
    </p>
  );
}
function ProfileAffiliations({ affiliations }) {
  return (
    <div
      className="at-profile-affiliations"
      role="group"
      aria-label="Character affiliations"
    >
      {affiliations.length ? (
        affiliations.map((a) => (
          <span
            key={typeof a === "string" ? a : a.name}
            className="at-affiliation-tag"
          >
            {typeof a === "string" ? a : a.name + " · " + a.appearances}
          </span>
        ))
      ) : (
        <span className="at-affiliation-empty">Not listed in catalog</span>
      )}
    </div>
  );
}
export function TournamentOverview({
  mode,
  character: c,
  stats: s,
  profileAffiliations,
  affiliations,
  playerName,
  inventorySlug,
  ownership,
  peers,
  available,
  purchase,
}) {
  if (mode === "purchase")
    return (
      <div className="at-purchase-filter" data-purchase-filter>
        <div className="at-version-label">PURCHASE ROSTERS · 3+/≤1</div>
        <h2>
          {purchase.code} · {purchase.name}
        </h2>
        <p>
          {purchase.kind === "unlocked"
            ? "Buying this box unlocks these rosters by characters."
            : purchase.extra
              ? `After buying this box, these rosters will still need ${purchase.extra}.`
              : "After buying this box, each of these rosters will only need one more box."}
        </p>
        <p>
          Found: <strong>{purchase.count}</strong>. Calculated against your
          current collection.
        </p>
        {purchase.missing.length > 0 && (
          <p>Missing: {purchase.missing.join(" · ")}</p>
        )}
        <button
          type="button"
          className="at-co-chip"
          onClick={() => t.clearPurchaseFilter()}
        >
          Clear Purchase Filter
        </button>
      </div>
    );
  if (mode === "collection")
    return (
      <>
        <div className="at-overview-title">
          <span className="at-selected-icon" aria-hidden="true">
            ✓
          </span>
          <div>
            <div className="at-version-label">MY COLLECTION</div>
            <h2>Rosters From My Characters</h2>
            <p>
              Full character matches.{" "}
              {affiliations.length
                ? "Affiliations: " + affiliations.join(" · ") + "."
                : "All archive affiliations."}
              {playerName ? (
                <>
                  {" "}
                  · player <b>{playerName}</b>
                </>
              ) : null}
            </p>
          </div>
        </div>
        <div className="at-overview-stats">
          {[
            [available.count, "available rosters"],
            [available.events, "events"],
            [available.players, "players"],
          ].map(([n, label]) => (
            <div className="at-overview-stat" key={label}>
              <strong>{n}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
      </>
    );
  if (mode === "player")
    return (
      <>
        <div className="at-overview-title">
          <span className="at-selected-icon" aria-hidden="true">
            {initials(s.name)}
          </span>
          <div>
            <div className="at-version-label">
              PLAYER · #{s.id} · {s.country || "Country not listed"}
            </div>
            <h2>{s.name}</h2>
            <p>
              All rosters by this player. Choose a character on the left to
              filter their rosters and points.
            </p>
            <ProfileAffiliations affiliations={profileAffiliations} />
          </div>
        </div>
        <ScoreContext
          affiliations={affiliations}
          suffix="all player results"
        />
        <div className="at-overview-stats at-scored-stats">
          <div className="at-overview-stat">
            <strong className={s.points < 0 ? "at-negative" : ""}>
              {number(s.points)}
            </strong>
            <span>total points</span>
          </div>
          <div className="at-overview-stat">
            <strong className={s.average < 0 ? "at-negative" : ""}>
              {mean(s.average)}
            </strong>
            <span title="For players, requires at least 2 scored results">
              smoothed avg · scored: {s.scoredResults}
            </span>
          </div>
          {[
            [s.resultsCount, "results"],
            [s.events, "events"],
            [s.count, "roster variants"],
          ].map(([n, label]) => (
            <div className="at-overview-stat" key={label}>
              <strong>{n}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
      </>
    );
  return (
    <>
      <div className="at-overview-top">
        <div className="at-overview-title">
          <span className="at-selected-icon" aria-hidden="true">
            {initials(c.name)}
          </span>
          <div>
            <div className="at-version-label">
              {c.grunt ? "GRUNT" : "CHARACTER"} · {c.threat ?? "—"} THREAT
            </div>
            <h2>{c.name}</h2>
            <p className="at-character-meta">
              {c.alterEgo} <Ownership status={ownership} />
            </p>
            <ProfileAffiliations affiliations={c.affiliations} />
          </div>
        </div>
        <div className="at-overview-actions">
          <CatalogArrow slug={inventorySlug} name={c.name} />
          <button
            className="at-share-button"
            type="button"
            id="at-share-character"
            aria-label="Copy link to character"
            onClick={(event) => {
              event.stopPropagation();
              t.share();
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="m10 14 4-4M8 16l-1 1a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0M16 8l1-1a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0"
                transform="translate(1 0) scale(.9)"
              />
            </svg>
            <span>Link</span>
          </button>
        </div>
      </div>
      <ScoreContext affiliations={affiliations} playerName={playerName} />
      <div className="at-overview-stats at-scored-stats">
        <div
          className="at-overview-stat at-point-total"
          title="Sum of points from W/L/D, field size, and placement; variants split points"
        >
          <strong className={s.points < 0 ? "at-negative" : ""}>
            {number(s.points)}
          </strong>
          <span>total points</span>
        </div>
        <div
          className="at-overview-stat at-point-average"
          title="Sum of contributions / (sum of weights + 1); 0 if fewer than 4 results"
        >
          <strong className={s.average < 0 ? "at-negative" : ""}>
            {mean(s.average)}
          </strong>
          <span>
            avg · {count(s.scoredResults, "result", "results")}
          </span>
        </div>
        <div className="at-overview-stat">
          <strong>{s.count}</strong>{" "}
          <small>{s.share.toFixed(1)}%</small>
          <span>rosters shown</span>
        </div>
        <div className="at-overview-stat">
          <strong>{s.events}</strong>
          <span>
            {count(s.events, "event", "events").replace(/^\d+ /, "")}
          </span>
        </div>
        <div className="at-overview-stat">
          <strong>{s.players}</strong>
          <span>
            {count(s.players, "player", "players").replace(/^\d+ /, "")}
          </span>
        </div>
      </div>
      {peers?.length > 0 && (
        <details data-ui-disclosure className="at-cooccurrence">
          <summary>Frequently paired with · {peers.length}</summary>
          <div className="at-cooccurrence-options">
            {peers.map((p) => (
              <button
                key={p.id}
                className="at-co-chip"
                type="button"
                data-character={p.id}
                onClick={(event) => {
                  event.stopPropagation();
                  t.chooseCharacter(p.id, true);
                }}
              >
                {p.name}
                <small>{p.count}</small>
              </button>
            ))}
          </div>
        </details>
      )}
    </>
  );
}
