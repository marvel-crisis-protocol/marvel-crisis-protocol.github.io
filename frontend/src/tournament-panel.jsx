import { UIIcon } from "./ui-icons.jsx";
import React, { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react-lite";
import { tournaments as t, ui, actions } from "./stores/index.js";
import {
  TournamentCharacters,
  TournamentAffiliations,
  TournamentPlayers,
  TournamentOverview,
  TournamentRosters,
} from "./tournaments.jsx";
import { CharacterRatingPanel } from "./character-rating.jsx";
import { useDialogBackdrop } from "./dialog-backdrop.js";
import {
  AffiliationWorkspace,
  TournamentViewTabs,
} from "./tournament-affiliations.jsx";
function ArchiveDialog({ openState, children, ...props }) {
  const ref = useRef(null);
  const backdrop = useDialogBackdrop(() => t.closeDialog());
  useEffect(() => {
    const el = ref.current;
    if (openState && !el.open) el.showModal();
    else if (!openState && el.open) el.close();
  }, [openState]);
  return (
    <dialog
      {...props}
      {...backdrop}
      ref={ref}
      onClose={(event) => {
        if (event.currentTarget.open) return;
        if (t.dialog) t.closeDialog();
      }}
    >
      {children}
    </dialog>
  );
}
function archiveDateRange(meta) {
  if (!meta?.start || !meta?.end) return "2026";
  const start = new Date(meta.start + "T12:00:00");
  const end = new Date(meta.end + "T12:00:00");
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()))
    return `${meta.start} – ${meta.end}`;
  const sameYear = start.getFullYear() === end.getFullYear();
  const startLabel = start.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
  const endLabel = end.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return `${startLabel} – ${endLabel}`.toUpperCase();
}
const ArchiveSection0 = observer(function ArchiveSection0() {
  return (
    <section className={"at-intro"}>
      <div>
        <p className={"at-eyebrow"} id={"at-archive-range"}>
          {`TOURNAMENT ARCHIVE / ${archiveDateRange(t.data.meta)}`}
        </p>
        <h1>{"Tournament Rosters"}</h1>
        <p className={"at-intro-copy"}>
          {"Rosters and all results by characters, players, and affiliations."}
        </p>
      </div>
      <div
        className={"at-snapshot-counts"}
        role="group"
        aria-label={"Archive summary"}
      >
        <div>
          <strong id={"at-total-rosters"}>{t.data.meta.rosters}</strong>
          <span>{"rosters"}</span>
        </div>
        <div>
          <strong id={"at-total-events"}>{t.data.meta.events}</strong>
          <span>{"events"}</span>
        </div>
        <div>
          <strong id={"at-total-characters"}>{t.data.characters.length}</strong>
          <span>{"characters"}</span>
        </div>
      </div>
    </section>
  );
});
const ArchiveSection1 = observer(function ArchiveSection1() {
  return (
    <section
      className={"at-affiliation-bar"}
      aria-label={"Filter tournaments by affiliation"}
    >
      <div className={"at-affiliation-heading"}>
        <strong>{"Affiliations"}</strong>
        <small>{"Select one or more"}</small>
      </div>
      <button
        id={"at-affiliation-picker"}
        className={"at-affiliation-picker"}
        type={"button"}
        aria-haspopup={"dialog"}
        aria-controls={"at-affiliation-dialog"}
        onClick={() => {
          t.openDialog("affiliation");
        }}
      >
        <span id={"at-affiliation-label"}>
          {t.selectedAffiliations.length
            ? t.selectedAffiliations.join(" · ")
            : "All affiliations"}
        </span>
        <UIIcon name="chevron" className="ui-chevron" />
      </button>
      <ArchiveDialog
        id={"at-affiliation-dialog"}
        className={"at-affiliation-dialog"}
        aria-labelledby={"at-affiliation-title"}
        openState={t.dialog === "affiliation"}
      >
        <div className={"at-affiliation-dialog-head"}>
          <div>
            <p className={"at-eyebrow"}>{"ALL RESULTS"}</p>
            <h2 id={"at-affiliation-title"}>{"Affiliations"}</h2>
          </div>
          <button
            id={"at-affiliation-close"}
            type={"button"}
            aria-label={"Close affiliation picker"}
            onClick={() => {
              t.closeDialog();
            }}
          >
            <UIIcon name="close" />
          </button>
        </div>
        <p className={"at-affiliation-description"}>
          {
            "Points across scored results for the selected countries, including negative finishes. The average is smoothed with one zero result; fewer than four results give 0. Select one or more affiliations to view character points and rosters matching any of them."
          }
        </p>
        <div className={"at-affiliation-tools"}>
          <label>
            {"Sort "}
            <select
              id={"at-affiliation-sort"}
              aria-label={"Sort affiliations"}
              value={t.affiliationSort}
              onChange={(e) => t.setField("affiliationSort", e.target.value)}
            >
              <option value={"points"}>{"By total points"}</option>
              <option value={"average"}>{"By average points"}</option>
              <option value={"name"}>{"Alphabetical"}</option>
            </select>
          </label>
          <button
            id={"at-affiliation-clear"}
            type={"button"}
            onClick={() => {
              t.clearAffiliations();
            }}
            disabled={!t.affiliations.size}
          >
            {"Clear"}
          </button>
        </div>
        <div className={"at-affiliation-columns"} aria-hidden={"true"}>
          <span>{"#"}</span>
          <span>{"Affiliation / results"}</span>
          <span>{"Total"}</span>
          <span>{"Smoothed avg"}</span>
        </div>
        <div
          id={"at-affiliation-options"}
          className={"at-affiliation-options"}
          role={"group"}
          aria-label={"Roster affiliations"}
        >
          <TournamentAffiliations
            rows={t.affiliationRows}
            selected={[...t.affiliations]}
          />
        </div>
        <div className={"at-affiliation-dialog-foot"}>
          <span
            id={"at-affiliation-selected-count"}
            role={"status"}
            aria-live={"polite"}
          >
            {t.affiliations.size
              ? "Selected: " + t.affiliations.size
              : "All affiliations"}
          </span>
          <button
            id={"at-affiliation-done"}
            type={"button"}
            onClick={() => {
              t.closeDialog();
            }}
          >
            {"Done"}
          </button>
        </div>
      </ArchiveDialog>
      <div
        id={"at-affiliation-chips"}
        className={"at-affiliation-chips"}
        aria-label={"Selected affiliations"}
        hidden={!t.affiliations.size}
      >
        {t.selectedAffiliations.map((name) => (
          <button
            key={name}
            className="at-affiliation-chip"
            data-remove-affiliation={name}
            aria-label={"Remove affiliation " + name}
            onClick={() => t.toggleAffiliation(name, false)}
          >
            {name} ×
          </button>
        ))}
      </div>
    </section>
  );
});
const TournamentCountries = observer(function TournamentCountries() {
  return (
    <section
      className="at-affiliation-bar at-country-bar"
      aria-label="Filter tournaments by country"
    >
      <div className="at-affiliation-heading">
        <strong>Countries</strong>
        <small>Events and players</small>
      </div>
      <label className="at-country-field">
        Event Country
        <select
          id="at-event-country"
          aria-label="Event country"
          value={t.eventCountry}
          onChange={(e) => t.setField("eventCountry", e.target.value)}
        >
          <option value="">All event countries</option>
          {t.geography.options.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name} · {c.count} events
            </option>
          ))}
          <option value="__unknown__">
            Country not listed · {t.geography.unknownEvents} events
          </option>
        </select>
      </label>
      <label className="at-country-field">
        Player Country
        <select
          id="at-roster-country"
          aria-label="Player country in tournaments"
          value={t.rosterCountry}
          onChange={(e) => t.setField("rosterCountry", e.target.value)}
        >
          <option value="">All player countries</option>
          {t.countries.map(([code, c]) => (
            <option key={code} value={code}>
              {c.name} · {c.count} players
            </option>
          ))}
          <option value="__unknown__">
            Country not listed ·{" "}
            {t.allPlayers.filter((p) => !p.countryCode).length} players
          </option>
        </select>
      </label>
      <div className="at-country-actions">
        <button
          type="button"
          className="quiet"
          disabled={!t.eventCountry && !t.rosterCountry}
          onClick={t.clearCountries}
        >
          Clear Countries
        </button>
        <details data-ui-disclosure className="at-country-help">
          <summary
            aria-label="How country filters apply"
            title="How country filters apply"
          >
            <UIIcon name="info" />
          </summary>
          <p className="at-country-description">
            Both filters apply together to rosters, character and affiliation
            points, and results in the player picker.
          </p>
        </details>
      </div>
    </section>
  );
});
const ArchiveSection2 = observer(function ArchiveSection2() {
  return (
    <section
      className={"at-affiliation-bar at-player-bar"}
      aria-label={"Filter tournaments by player"}
    >
      <div className={"at-affiliation-heading"}>
        <strong>{"Tournament Player"}</strong>
        <small>{"Choose a player or view all"}</small>
      </div>
      <button
        id={"at-player-picker"}
        className={"at-affiliation-picker"}
        type={"button"}
        aria-haspopup={"dialog"}
        aria-controls={"at-player-dialog"}
        onClick={() => {
          t.openDialog("player");
        }}
      >
        <span id={"at-player-label"}>
          {t.selectedPlayer
            ? t.playersById.get(t.selectedPlayer).name
            : "All players"}
        </span>
        <UIIcon name="chevron" className="ui-chevron" />
      </button>
      <div
        id={"at-player-actions"}
        className={"at-player-actions"}
        hidden={!t.selectedPlayer}
      >
        <button
          id={"at-player-all"}
          type={"button"}
          onClick={() => {
            t.choosePlayer(t.selectedPlayer, true);
          }}
          hidden={!t.selectedPlayer}
        >
          {"All Player Rosters"}
        </button>
        <button
          id={"at-player-clear"}
          type={"button"}
          onClick={() => {
            t.choosePlayer(null);
          }}
          disabled={!t.selectedPlayer}
        >
          {"Clear Player"}
        </button>
      </div>
      <ArchiveDialog
        id={"at-player-dialog"}
        className={"at-affiliation-dialog at-player-dialog"}
        aria-labelledby={"at-player-title"}
        openState={t.dialog === "player"}
      >
        <div className={"at-affiliation-dialog-head"}>
          <div>
            <p className={"at-eyebrow"}>{"PLAYERS / TOURNAMENT ARCHIVE"}</p>
            <h2 id={"at-player-title"}>{"Choose Player"}</h2>
          </div>
          <button
            id={"at-player-close"}
            type={"button"}
            aria-label={"Close player picker"}
            onClick={() => {
              t.closeDialog();
            }}
          >
            <UIIcon name="close" />
          </button>
        </div>
        <p
          id={"at-player-score-scope"}
          className={"at-affiliation-description"}
        >{`Points and results: ${t.playerAffiliation ? (t.playerAffiliation === "__none__" ? "no affiliation listed" : t.playerAffiliation) : "all player affiliations"}. Selected event and player countries apply. Average is smoothed; fewer than 2 scored results in this selection give 0.`}</p>
        <label className={"at-search-box at-player-search"}>
          <input
            id={"at-player-search"}
            type={"search"}
            placeholder={"Name, ID, country, or affiliation…"}
            aria-label={"Search players"}
            autoComplete={"off"}
            value={t.playerQuery}
            onChange={(e) => t.setField("playerQuery", e.target.value)}
          />
        </label>
        <div className={"at-affiliation-tools at-player-tools"}>
          <label>
            {"Affiliation "}
            <select
              id={"at-player-affiliation"}
              aria-label={"Player affiliation"}
              value={t.playerAffiliation}
              onChange={(e) => t.setField("playerAffiliation", e.target.value)}
            >
              <option value={""}>{"All affiliations"}</option>
              {t.affiliationNames.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
              <option value="__none__">No affiliation listed</option>
            </select>
          </label>
          <label>
            {"Country "}
            <select
              id={"at-player-country"}
              aria-label={"Player country"}
              value={t.playerCountry}
              onChange={(e) => t.setField("playerCountry", e.target.value)}
            >
              <option value={""}>{"All countries"}</option>
              {t.countries.map(([code, c]) => (
                <option key={code} value={code}>
                  {c.name} · {c.count}
                </option>
              ))}
              <option value="__unknown__">
                Country not listed ·{" "}
                {t.allPlayers.filter((p) => !p.countryCode).length}
              </option>
            </select>
          </label>
          <label>
            {"Sort "}
            <select
              id={"at-player-sort"}
              aria-label={"Sort players"}
              value={t.playerSort}
              onChange={(e) => t.setField("playerSort", e.target.value)}
            >
              <option value={"points"}>{"By total points"}</option>
              <option value={"average"}>{"By average points"}</option>
              <option value={"name"}>{"By name"}</option>
              <option value={"affiliation"}>{"By affiliations"}</option>
            </select>
          </label>
        </div>
        <p className={"at-player-sort-note"}>
          {
            "Country comes from the player's Longshanks flag. Tags show affiliations across the entire archive. When filtering by affiliation, points, average, and result count reflect only that affiliation; sorting by points uses those same values."
          }
        </p>
        <div className={"at-player-columns"} aria-hidden={"true"}>
          <span>{"#"}</span>
          <span>{"Player / affiliations"}</span>
          <span>{"Total"}</span>
          <span>{"Smoothed avg"}</span>
        </div>
        <div
          id={"at-player-options"}
          className={"at-player-options"}
          role={"group"}
          aria-label={"Tournament players"}
        >
          <TournamentPlayers
            rows={t.playerRows.slice(0, t.playerLimit)}
            selected={t.selectedPlayer}
          />
        </div>
        <button
          id={"at-player-more"}
          className={"at-player-more"}
          type={"button"}
          onClick={() => {
            t.morePlayers();
          }}
          hidden={t.playerRows.length <= t.playerLimit}
        >{`Show ${Math.min(60, t.playerRows.length - t.playerLimit)} more players`}</button>
        <div className={"at-affiliation-dialog-foot"}>
          <span
            id={"at-player-status"}
            role={"status"}
            aria-live={"polite"}
          >{`${t.playerRows.length} / ${t.allPlayers.length} players${t.selectedPlayer ? " · selected: " + t.playersById.get(t.selectedPlayer).name : ""}`}</span>
          <button
            id={"at-player-done"}
            type={"button"}
            onClick={() => {
              t.closeDialog();
            }}
          >
            {"Done"}
          </button>
        </div>
      </ArchiveDialog>
    </section>
  );
});
const ArchiveSection3 = observer(function ArchiveSection3() {
  return (
    <section className={"at-collection-bar"}>
      <div>
        <strong>{"Shared Collection"}</strong>
        <p
          id={"at-collection-status"}
          role={"status"}
        >{`My collection · ${t.readyRows.length} available rosters`}</p>
      </div>
      <div className={"at-collection-actions"}>
        <button
          id={"at-available-rosters"}
          type={"button"}
          onClick={() => {
            t.chooseCollection();
          }}
          disabled={!ui.ready}
        >
          {"Rosters From My Characters"}
        </button>
        <button
          type="button"
          data-action="mine"
          onClick={() => actions.navigate("mine")}
        >
          {"Edit Collection"}
        </button>
      </div>
      <small hidden={!t.collectionMode}>
        {
          "Matches character versions. Tactics and Crises are not checked for ownership."
        }
      </small>
    </section>
  );
});
const RatingDisclosure = observer(function RatingDisclosure() {
  const ratingDisclosure = useRef(null);
  useEffect(() => {
    if (t.ratingStatus === "error" && ratingDisclosure.current)
      ratingDisclosure.current.open = true;
  }, [t.ratingStatus]);
  return (
    <details
      data-ui-disclosure
      className="at-rating-disclosure"
      ref={ratingDisclosure}
    >
      <summary>Player-Adjusted Rating · details</summary>
      <CharacterRatingPanel />
    </details>
  );
});
const ArchiveSection4 = observer(function ArchiveSection4() {
  return (
    <>
      <div className={"at-archive-layout"}>
        <aside className={"at-character-panel"} aria-label={"Choose character"}>
          <div className={"at-panel-top"}>
            <h2>
              {"Characters "}
              <span
                id={"at-character-total"}
              >{`${t.characterRows.length} / ${t.data.characters.length}`}</span>
            </h2>
            <label className={"at-search-box"}>
              <svg viewBox={"0 0 24 24"} aria-hidden={"true"}>
                <circle cx={"10.5"} cy={"10.5"} r={"6.5"} />
                <path d={"m16 16 4 4"} />
              </svg>
              <input
                id={"at-character-search"}
                type={"search"}
                placeholder={"Name or alter ego…"}
                autoComplete={"off"}
                aria-label={"Search characters"}
                value={t.characterQuery}
                onChange={(e) => t.setField("characterQuery", e.target.value)}
              />
            </label>
            <div className={"at-character-toolbar"}>
              <label className={"at-checkbox"}>
                <input
                  id={"at-only-used"}
                  type={"checkbox"}
                  checked={t.onlyUsed}
                  onChange={(e) => t.setField("onlyUsed", e.target.checked)}
                />
                {" With rosters only"}
              </label>
              <select
                id={"at-character-sort"}
                aria-label={"Sort characters"}
                value={t.characterSort}
                onChange={(e) => t.setField("characterSort", e.target.value)}
              >
                <option value={"points"}>{"By total points"}</option>
                <option value={"average"}>{"By average points"}</option>
                <option value={"rating"}>{"By Rating R"}</option>
                <option value={"frequency"}>{"Most played first"}</option>
                <option value={"name"}>{"By name"}</option>
              </select>
            </div>
          </div>
          <div
            id={"at-character-list"}
            role="region"
            className={"at-character-list"}
            aria-label={"Characters"}
          >
            <TournamentCharacters
              rows={t.characterRows}
              selected={t.selected}
              collectionMode={t.collectionMode}
              playerMode={t.playerMode}
            />
          </div>
          <div className={"at-sidebar-foot"}>
            <span className={"at-tiny-square"} />
            <span>{"Right side — total, average, and new Rating R"}</span>
          </div>
        </aside>
        <section
          className={"at-results-panel"}
          aria-label={
            t.purchaseBox ? "Purchase rosters" : "Rosters for selected character"
          }
        >
          <div id={"at-character-overview"} className={"at-character-overview"}>
            {t.overview && <TournamentOverview {...t.overview} />}
          </div>
          <div className={"at-results-toolbar"}>
            <label className={"at-search-box at-result-search"}>
              <svg viewBox={"0 0 24 24"} aria-hidden={"true"}>
                <circle cx={"10.5"} cy={"10.5"} r={"6.5"} />
                <path d={"m16 16 4 4"} />
              </svg>
              <input
                id={"at-result-search"}
                type={"search"}
                placeholder={"Player, event, affiliation…"}
                aria-label={"Search rosters"}
                value={t.resultQuery}
                onChange={(e) => t.setField("resultQuery", e.target.value)}
              />
            </label>
            <label className={"at-select-box"}>
              <span>{"Sort"}</span>
              <select
                id={"at-result-sort"}
                aria-label={"Sort rosters"}
                value={t.resultSort}
                onChange={(e) => t.setField("resultSort", e.target.value)}
              >
                <option value={"recent"}>{"Most recent"}</option>
                <option value={"wins"}>{"Most wins"}</option>
                <option value={"player"}>{"By player"}</option>
              </select>
            </label>
          </div>
          <div className={"at-results-heading"}>
            <p
              id={"at-result-count"}
              aria-live={"polite"}
            >{`${t.rosterRows.length} rosters${t.resultQuery || t.affiliations.size ? " of " + t.total : ""}`}</p>
            <span>{"W / L / D"}</span>
          </div>
          <div id={"at-roster-list"} className={"at-roster-list"}>
            <TournamentRosters
              items={t.rosterRows
                .slice(0, t.limit)
                .map((row) => ({ row, availability: t.availability(row) }))}
              total={t.total}
              selectedPlayer={t.selectedPlayer}
            />
          </div>
          <button
            id={"at-show-more"}
            className={"at-show-more"}
            type={"button"}
            onClick={() => {
              t.moreRosters();
            }}
            hidden={t.rosterRows.length <= t.limit}
          >{`Show ${Math.min(20, t.rosterRows.length - t.limit)} more · ${t.rosterRows.length - t.limit} left`}</button>
        </section>
      </div>
    </>
  );
});
const ArchiveSection5 = observer(function ArchiveSection5() {
  return (
    <details data-ui-disclosure className={"at-about-data at-score-method"}>
      <summary>
        {"How points are calculated "}
        <span>{"Wins +5% · losses negative"}</span>
      </summary>
      <div>
        <p>
          {
            "Points for a completed result depend on W/L/D, field size, and placement. Having more losses than wins always produces a negative score. Draws give 0. Equal wins and losses get a small bonus for wins."
          }
        </p>
        <p>
          <b>{"R = W − L + min(0.05 × W, 0.5)"}</b>
          {
            ". Up to 10 wins, this is 1.05 × W − L. Capping the bonus at half a win keeps losing records negative even in long leagues. For example: 2/3 → −0.90; 3/3 → +0.15; 4/2 → +2.20 before tournament multipliers."
          }
        </p>
        <p>
          <b>{"F = √(log₂(max(N, 2)) / log₂(16))"}</b>
          {
            " — positive field-size weight. At 16 players F = 1, scaling smoothly. For doubles, N is the number of pairs."
          }
        </p>
        <p>
          <b>{"k̄ = k + (t − 1)/2; z = (N + 1 − 2k̄)/(N − 1)"}</b>
          {
            ", where k is placement and t is the number of players tied at that placement. When N = 1, z = 0. "
          }
          <b>{"P = 1 + 0.25 × sign(R) × z"}</b>
          {
            ". The placement multiplier lies between 0.75 and 1.25: finishing higher improves both positive and negative scores."
          }
        </p>
        <p>
          <b>{"B = 100 × R × F × P"}</b>
          {
            ". Both multipliers are positive, so they preserve the sign of R. This is an experimental metric; field size and placement do not replace opponent strength ratings."
          }
        </p>
        <p>
          {
            "If a single player submitted M list variants at an event, each receives a contribution of B/M and weight 1/M. A character's or affiliation's total is the sum of matching contributions. Each roster is counted once across the union of selected affiliations."
          }
        </p>
        <p>
          <b>{"Smoothed average = Σ(B/M) / (Σ(1/M) + 1)"}</b>
          {
            ". The +1 acts as one zero-point result: for the same positive performance, a larger sample scores slightly higher. Player averages require at least 2 distinct scored results; characters and affiliations require at least 4. Below the threshold, the average is 0. Ongoing events do not add to the sum or weight."
          }
        </p>
        <p>
          {
            "Character totals and averages are calculated within the selected roster affiliations. Team events use individual results; doubles are clearly labeled as pair results. Main stage and Top Cut are shown separately. Average points is not a win rate."
          }
        </p>
        <p
          id={"at-scoring-coverage"}
        >{`Placements matched for ${t.data.meta.placesMatched} results. Points calculated for ${t.data.meta.scoredResults} completed results. ${t.data.meta.unrankedResults || 0} results without published placement receive no points; ${t.data.meta.provisionalResults} are ongoing events.`}</p>
      </div>
    </details>
  );
});
const ArchiveSection6 = observer(function ArchiveSection6() {
  return (
    <details data-ui-disclosure className={"at-about-data"}>
      <summary>
        {"What's in the archive "}
        <span>{"Ranked · in-person · all results"}</span>
      </summary>
      <div>
        <p
          id={"at-archive-summary"}
        >{`${t.data.meta.results} played results with a submitted list, with no win/loss cutoff. Ranked in-person events; singles, doubles, and team formats. ${t.data.meta.rosters} roster variants. Multiple lists from the same player at one event remain a single result.`}</p>
        <p
          id={"at-coverage-note"}
        >{`The archive contains ${t.data.meta.encoded} encoded and ${t.data.meta.text} text lists. Text lists are marked in the results; the original text is shown when expanded. ${t.data.meta.unindexed} list contains only a title with no roster. Prime Sentinel is merged into a single entry.`}</p>
        <p
          id={"at-data-period"}
        >{`Period: ${t.data.meta.start} – ${t.data.meta.end} inclusive. Start date is rounded by Longshanks to August 5. Snapshot: ${new Date(t.data.meta.snapshot).toLocaleString("en-US")}.`}</p>
        <details data-ui-disclosure id={"at-unindexed-lists"}>
          <summary>{"Lists without a recognized roster"}</summary>
          <div id={"at-unindexed-content"}>
            {t.data.rosters
              .filter((r) => !r.characterIds.length)
              .map((r) => (
                <p key={r.id}>
                  <b>{r.player}</b> ·{" "}
                  <a
                    href={r.eventUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {r.event} ↗
                  </a>
                  <br />
                  List #{r.listId}: {r.rawText}
                </p>
              ))}
          </div>
        </details>
        <a
          id={"at-source-results"}
          href={`https://mcp.longshanks.org/events/history/?date_from=${t.data.meta.start}&date_to=${t.data.meta.end}`}
          target={"_blank"}
          rel={"noopener noreferrer"}
        >
          {"Events on Longshanks ↗"}
        </a>
      </div>
    </details>
  );
});
const ArchiveSection7 = observer(function ArchiveSection7() {
  return (
    <footer>
      <span>{"MCP ROSTER ATLAS"}</span>
      <span>{"Select a character → tournament rosters"}</span>
    </footer>
  );
});
const ArchiveFilters = observer(function ArchiveFilters() {
  const compactQuery =
    "(min-width: 701px) and (max-width: 1199px) and (max-height: 900px)";
  const [open, setOpen] = useState(
    () => !window.matchMedia(compactQuery).matches,
  );
  useEffect(() => {
    const query = window.matchMedia(compactQuery);
    const change = () => {
      if (!t.dialog) setOpen(!query.matches);
    };
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  const selected = [...t.selectedAffiliations];
  if (t.eventCountry)
    selected.push(
      t.geography.options.find((c) => c.code === t.eventCountry)?.name ||
        "Event country not listed",
    );
  if (t.rosterCountry)
    selected.push(
      t.countries.find(([code]) => code === t.rosterCountry)?.[1].name ||
        "Player country not listed",
    );
  if (t.selectedPlayer)
    selected.push(t.playersById.get(t.selectedPlayer)?.name);
  if (t.collectionMode) selected.push("From my collection");
  return (
    <details
      data-ui-disclosure
      className="at-filter-panel"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>
        <strong>Tournament Filters</strong>
        <span>
          {selected.filter(Boolean).join(" · ") ||
            "Countries, affiliations, players, and collection"}
        </span>
      </summary>
      <div className="at-filter-grid">
        <TournamentCountries />
        <ArchiveSection1 />
        <ArchiveSection2 />
      </div>
      <ArchiveSection3 />
    </details>
  );
});
export const TournamentPanel = observer(function TournamentPanel() {
  return t.data ? (
    <>
      {" "}
      <ArchiveSection0 />
      <div className="at-workspace-tools">
        <ArchiveFilters />
        <RatingDisclosure />
      </div>
      <TournamentViewTabs />
      {t.view === "affiliations" ? (
        <AffiliationWorkspace />
      ) : (
        <ArchiveSection4 />
      )}
      <ArchiveSection5 />
      <ArchiveSection6 />
      <ArchiveSection7 />{" "}
    </>
  ) : null;
});
