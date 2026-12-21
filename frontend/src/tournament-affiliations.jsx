import React from "react";
import { observer } from "mobx-react-lite";
import { Control, number, count } from "./common.jsx";
import { tournaments as t } from "./stores/index.js";

const mean = (value) =>
  value === null || value === undefined ? "—" : number(value);
const percent = (value) =>
  value === null || value === undefined ? "—" : number(value) + "%";
const date = (value) =>
  new Date(value + "T12:00:00").toLocaleDateString("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
const signed = (value) => (value > 0 ? "+" + number(value) : number(value));
const COHORTS = [
  ["", "All players"],
  ["25", "p25 and above"],
  ["50", "p50 and above"],
  ["75", "p75 and above"],
  ["90", "p90 and above"],
  ["95", "p95 and above"],
];
const PERCENTILES = ["p25", "p50", "p75", "p90", "p95"];

export const TournamentViewTabs = observer(function TournamentViewTabs() {
  const tabs = [
    ["characters", "Characters", "at-view-characters"],
    ["affiliations", "Affiliations", "at-view-affiliations"],
  ];
  return (
    <div className="at-view-tabs" role="tablist" aria-label="Archive view">
      {tabs.map(([value, label, id]) => (
        <button
          key={value}
          id={id}
          type="button"
          role="tab"
          aria-selected={t.view === value}
          className={t.view === value ? "at-view-tab is-active" : "at-view-tab"}
          onClick={() => t.setField("view", value)}
        >
          {label}
        </button>
      ))}
    </div>
  );
});

const FactionTable = observer(function FactionTable() {
  const rows = t.affiliationTableRows;
  return (
    <aside className="at-faction-panel" aria-label="Choose affiliation">
      <div className="at-panel-top">
        <h2>
          {"Affiliations "}
          <span id="at-faction-total">{rows.length}</span>
        </h2>
        <label>
          {"Sort "}
          <Control
            as="select"
            id="at-faction-sort"
            aria-label="Sort affiliations"
            value={t.affiliationTableSort}
            onChange={(e) => t.setField("affiliationTableSort", e.target.value)}
          >
            <option value="points">By total points</option>
            <option value="average">By average</option>
            <option value="p90">By player p90</option>
            <option value="winRate">By win rate</option>
            <option value="results">By results</option>
            <option value="name">By name</option>
          </Control>
        </label>
      </div>
      <div className="at-faction-scroll">
        <table className="at-faction-table" id="at-faction-table">
          <thead>
            <tr>
              <th scope="col">{"Affiliation"}</th>
              <th scope="col">{"Results"}</th>
              <th scope="col">{"Win Rate"}</th>
              <th scope="col">{"Average"}</th>
              <th scope="col" title="90th percentile of player rating">
                {"p90"}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.name}
                data-faction={row.name}
                className={
                  row.name === t.activeAffiliation ? "is-selected" : undefined
                }
              >
                <th scope="row">
                  <button
                    type="button"
                    aria-pressed={row.name === t.activeAffiliation}
                    onClick={() => t.setField("affiliation", row.name)}
                  >
                    {row.name}
                  </button>
                </th>
                <td>{row.results}</td>
                <td>{percent(row.winRate)}</td>
                <td className={row.average < 0 ? "at-negative" : undefined}>
                  {mean(row.average)}
                </td>
                <td>{mean(row.playerPercentiles.p90)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </aside>
  );
});

const Percentiles = observer(function Percentiles({ profile }) {
  return (
    <section className="at-faction-block" aria-labelledby="at-percentile-title">
      <h3 id="at-percentile-title">{"Affiliation Player Rating"}</h3>
      <p className="at-faction-note">
        {`Distribution of smoothed player ratings for this affiliation. A player's rating is their points divided by their result count plus ${t.core.ratingPrior} prior results: one lucky event won't shoot a player to the top, while for players with ten or more results the factor barely shifts. Percentiles are computed across all players in the affiliation, not just the selected cohort.`}
      </p>
      <dl className="at-percentile-grid" id="at-faction-percentiles">
        {PERCENTILES.map((key) => (
          <div key={key} data-percentile={key}>
            <dt>{key}</dt>
            <dd
              className={
                profile.playerPercentiles[key] < 0 ? "at-negative" : undefined
              }
            >
              {mean(profile.playerPercentiles[key])}
            </dd>
          </div>
        ))}
      </dl>
      {t.affiliationPercentile ? (
        <p className="at-faction-note" id="at-cohort-note">
          {`Showing ${count(profile.cohortPlayers, "player", "players")} with rating at least ${mean(profile.cohortThreshold)}.`}
        </p>
      ) : null}
    </section>
  );
});

const Leaderships = observer(function Leaderships({ profile }) {
  if (t.leadershipStatus !== "ready")
    return (
      <section
        className="at-faction-block"
        aria-labelledby="at-leadership-title"
      >
        <h3 id="at-leadership-title">{"Leadership"}</h3>
        <p className="at-faction-note" id="at-leadership-missing">
          {
            "Leadership is chosen per game and only published in event game records, which have not been collected yet. Roster affiliations are available, but chosen Leaderships are not."
          }
        </p>
      </section>
    );
  const rows = profile.leaderships;
  return (
    <section className="at-faction-block" aria-labelledby="at-leadership-title">
      <h3 id="at-leadership-title">{"Leadership"}</h3>
      <p className="at-faction-note">
        {
          "Leadership is chosen per game, so counts are per game rather than per event result. Games without a declared Leadership are grouped in a separate row."
        }
      </p>
      <table className="at-leadership-table" id="at-leadership-table">
        <thead>
          <tr>
            <th scope="col">{"Leadership"}</th>
            <th scope="col">{"Games"}</th>
            <th scope="col">{"W/L/D"}</th>
            <th scope="col">{"Win Rate"}</th>
            <th scope="col" title="Average VP margin per game">
              {"VP"}
            </th>
            <th scope="col">{"Players"}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={(row.leadership || "") + row.faction}
              data-leadership={row.leadership || ""}
            >
              <th scope="row">{row.leadership || "No Leadership"}</th>
              <td>{row.games}</td>
              <td>{`${row.wins}/${row.losses}/${row.draws}`}</td>
              <td>{percent(row.winRate)}</td>
              <td className={row.vpMargin < 0 ? "at-negative" : undefined}>
                {signed(row.vpMargin)}
              </td>
              <td>{row.players}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
});

const TopPlayers = observer(function TopPlayers({ profile }) {
  return (
    <section
      className="at-faction-block"
      aria-labelledby="at-faction-players-title"
    >
      <h3 id="at-faction-players-title">{"Top Players"}</h3>
      <ol className="at-faction-players" id="at-faction-players">
        {profile.topPlayers.map((player, position) => (
          <li key={player.id} data-player={player.id}>
            <details>
              <summary>
                <span className="at-row-index" aria-hidden="true">
                  {position + 1}
                </span>
                <span className="at-faction-player-name">
                  <strong>{player.name}</strong>
                  <small>
                    {[
                      player.country,
                      count(player.results, "result", "results"),
                      `${player.wins}/${player.losses}/${player.draws}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
                <span
                  className={
                    "at-faction-player-score" +
                    (player.rating < 0 ? " at-negative" : "")
                  }
                  aria-label={`Smoothed rating ${mean(player.rating)}`}
                >
                  {mean(player.rating)}
                </span>
              </summary>
              <ul className="at-faction-rosters">
                {player.rosters.map((roster) => (
                  <li key={roster.id} data-roster={roster.id}>
                    <div className="at-faction-roster-head">
                      <strong>{roster.event}</strong>
                      <span>{date(roster.date)}</span>
                    </div>
                    <div className="at-faction-roster-result">
                      <span>{`${roster.wins}/${roster.losses}/${roster.draws}`}</span>
                      <span>
                        {roster.place === null
                          ? "placement not published"
                          : `place ${roster.place} of ${roster.fieldSize}`}
                      </span>
                      <span
                        className={
                          roster.performancePoints < 0
                            ? "at-negative"
                            : undefined
                        }
                      >
                        {roster.performancePoints === null
                          ? "no points"
                          : `${number(roster.performancePoints)} points`}
                      </span>
                      {roster.variantCount > 1 ? (
                        <span>{`variant ${roster.variant} of ${roster.variantCount}`}</span>
                      ) : null}
                    </div>
                    {roster.characters.length ? (
                      <p className="at-faction-roster-characters">
                        {roster.characters.map((c) => c.name).join(" · ")}
                      </p>
                    ) : (
                      <p className="at-faction-roster-characters">
                        {"Roster not recognized"}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ol>
    </section>
  );
});

const FactionDetail = observer(function FactionDetail() {
  const profile = t.affiliationProfile;
  if (!profile)
    return (
      <section className="at-faction-detail" aria-live="polite">
        <p id="at-faction-empty">
          {"No results match the selected countries and filters."}
        </p>
      </section>
    );
  const stats = [
    ["Results", profile.results],
    ["Rosters", profile.rosters],
    ["Players", profile.players],
    ["Events", profile.events],
    ["W/L/D", `${profile.wins}/${profile.losses}/${profile.draws}`],
    ["Win Rate", percent(profile.winRate)],
    ["Points", mean(profile.points)],
    ["Average", mean(profile.average)],
  ];
  return (
    <section className="at-faction-detail" aria-labelledby="at-faction-title">
      <div className="at-faction-head">
        <h2 id="at-faction-title">{profile.name}</h2>
        <div className="at-faction-controls">
          <label>
            {"Player Cohort "}
            <Control
              as="select"
              id="at-faction-cohort"
              aria-label="Player cohort by percentile"
              value={t.affiliationPercentile}
              onChange={(e) =>
                t.setField("affiliationPercentile", e.target.value)
              }
            >
              {COHORTS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Control>
          </label>
          {t.leadershipStatus === "ready" ? (
            <label>
              {"Leadership "}
              <Control
                as="select"
                id="at-faction-leadership"
                aria-label="Leadership"
                value={t.affiliationLeadership}
                onChange={(e) =>
                  t.setField("affiliationLeadership", e.target.value)
                }
              >
                <option value="">{"Any Leadership"}</option>
                {t.leadershipOptions.map((row) => (
                  <option key={row.leadership} value={row.leadership}>
                    {`${row.leadership} (${row.games})`}
                  </option>
                ))}
              </Control>
            </label>
          ) : null}
        </div>
      </div>
      <dl className="at-faction-summary" id="at-faction-summary">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <Percentiles profile={profile} />
      <Leaderships profile={profile} />
      <TopPlayers profile={profile} />
    </section>
  );
});

export const AffiliationWorkspace = observer(function AffiliationWorkspace() {
  return (
    <div className="at-archive-layout at-faction-layout">
      <FactionTable />
      <FactionDetail />
    </div>
  );
});
