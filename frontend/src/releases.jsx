import React from "react";
import { observer } from "mobx-react-lite";
import { Control, count } from "./common.jsx";
import { releases as r } from "./stores/index.js";

const BOX_TYPES = {
  character_pack: "Character Pack",
  affiliation_pack: "Affiliation Pack",
  starter_pack: "Starter Pack",
  card_pack: "Card Pack",
  character_and_crisis_card_pack: "Character & Crisis Card Pack",
  terrain_pack: "Terrain Pack",
  terrain_and_ultimate_encounter: "Terrain & Ultimate Encounter",
  ultimate_encounter: "Ultimate Encounter",
  scenario_pack: "Scenario Pack",
  mcp_alliances: "Alliances",
  rival_panels: "Rival Panels",
  other: "Other",
};

const longDate = (value) =>
  value
    ? new Date(value + "T12:00:00").toLocaleDateString("en-US", {
        day: "2-digit",
        month: "long",
        year: "numeric",
      })
    : "date TBD";

const shortDate = (value) =>
  value
    ? new Date(value + "T12:00:00").toLocaleDateString("en-US", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";

const daysUntil = (value, today) =>
  Math.round(
    (new Date(value + "T12:00:00") - new Date(today + "T12:00:00")) / 86400000,
  );

const Model = React.memo(function Model({ model }) {
  return (
    <li className="rel-model" data-model={model.slug}>
      <span className="rel-model-name">
        <strong>{model.name}</strong>
        {model.alterEgo && model.alterEgo !== model.name ? (
          <small>{model.alterEgo}</small>
        ) : null}
      </span>
      <span className="rel-model-meta">
        {model.threat === null ? null : (
          <span className="rel-threat" title="Threat">
            {model.threat}
          </span>
        )}
        <span className="rel-affiliations">
          {model.affiliations.length
            ? model.affiliations.join(" · ")
            : "Unaffiliated"}
        </span>
      </span>
    </li>
  );
});

const BoxCard = observer(function BoxCard({ box, upcoming }) {
  return (
    <article
      className={upcoming ? "rel-box is-upcoming" : "rel-box"}
      data-box={box.code}
    >
      <header className="rel-box-head">
        <div>
          <h3>{box.name}</h3>
          <p className="rel-box-meta">
            {[
              box.code,
              BOX_TYPES[box.type] || box.type || "Box Set",
              longDate(box.releaseDate),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {upcoming && box.releaseDate ? (
          <span className="rel-countdown">
            {`in ${count(daysUntil(box.releaseDate, r.today), "day", "days")}`}
          </span>
        ) : null}
      </header>
      {box.models.length ? (
        <ul className="rel-models">
          {box.models.map((model) => (
            <Model key={model.slug} model={model} />
          ))}
        </ul>
      ) : (
        <p className="rel-empty">
          {box.total
            ? "Models in this box do not match the filter"
            : "Contents not announced yet"}
        </p>
      )}
      {box.models.length && box.total > box.models.length ? (
        <p className="rel-empty">{`${box.total - box.models.length} more outside filter`}</p>
      ) : null}
    </article>
  );
});

const Filters = observer(function Filters() {
  const { shown, all, boxes } = r.counts;
  return (
    <div className="rel-filters">
      <label className="rel-search">
        {"Search "}
        <Control
          id="rel-search"
          type="search"
          placeholder="Name or alter ego…"
          autoComplete="off"
          aria-label="Search models"
          value={r.query}
          onChange={(e) => r.setField("query", e.target.value)}
        />
      </label>
      <label>
        {"Affiliation "}
        <Control
          as="select"
          id="rel-affiliation"
          aria-label="Filter by affiliation"
          value={r.affiliation}
          onChange={(e) => r.setField("affiliation", e.target.value)}
        >
          <option value="">{`All affiliations (${all})`}</option>
          <option value="__none__">{"Unaffiliated"}</option>
          {r.affiliations.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Control>
      </label>
      <label>
        {"View "}
        <Control
          as="select"
          id="rel-view"
          aria-label="List view"
          value={r.view}
          onChange={(e) => r.setField("view", e.target.value)}
        >
          <option value="boxes">{"By box set"}</option>
          <option value="models">{"Model list"}</option>
        </Control>
      </label>
      <p className="rel-count" id="rel-count" role="status">
        {shown === all
          ? `${count(all, "model", "models")} across ${count(boxes, "box set", "box sets")}`
          : `${count(shown, "model", "models")} of ${all}`}
      </p>
      {r.affiliation || r.query ? (
        <button type="button" id="rel-reset" onClick={() => r.reset()}>
          {"Reset"}
        </button>
      ) : null}
    </div>
  );
});

const Upcoming = observer(function Upcoming() {
  const { upcoming } = r.timeline;
  if (!upcoming.length) return null;
  return (
    <section className="rel-section" aria-labelledby="rel-upcoming-title">
      <h2 id="rel-upcoming-title">
        {"Upcoming "}
        <span id="rel-upcoming-count">{upcoming.length}</span>
      </h2>
      <p className="rel-note">
        {
          "Box sets with an announced release date. Contents are pulled from the catalog: until announced, a box is shown without models."
        }
      </p>
      <div className="rel-grid" id="rel-upcoming">
        {upcoming.map((box) => (
          <BoxCard key={box.code} box={box} upcoming />
        ))}
      </div>
    </section>
  );
});

const Released = observer(function Released() {
  const years = r.years;
  if (!years.length)
    return (
      <p className="rel-empty" id="rel-no-results">
        {"Nothing found. Adjust your filter or search."}
      </p>
    );
  return (
    <section className="rel-section" aria-labelledby="rel-released-title">
      <h2 id="rel-released-title">{"Released Box Sets"}</h2>
      <div id="rel-released">
        {years.map(({ year, boxes, models }) => (
          <section key={year} className="rel-year" data-year={year}>
            <h3>
              {year}
              <small>
                {`${count(boxes.length, "box set", "box sets")} · ${count(models, "model", "models")}`}
              </small>
            </h3>
            <div className="rel-grid">
              {boxes.map((box) => (
                <BoxCard key={box.code} box={box} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </section>
  );
});

const ModelList = observer(function ModelList() {
  const models = r.models;
  if (!models.length)
    return (
      <p className="rel-empty" id="rel-no-results">
        {"Nothing found. Adjust your filter or search."}
      </p>
    );
  return (
    <section className="rel-section" aria-labelledby="rel-models-title">
      <h2 id="rel-models-title">{"Models by Release Date"}</h2>
      <table className="rel-table" id="rel-model-table">
        <thead>
          <tr>
            <th scope="col">{"Model"}</th>
            <th scope="col">{"Affiliations"}</th>
            <th scope="col">{"Box Set"}</th>
            <th scope="col">{"Date"}</th>
          </tr>
        </thead>
        <tbody>
          {models.map((model) => (
            <tr
              key={model.slug}
              data-model={model.slug}
              className={model.upcoming ? "is-upcoming" : undefined}
            >
              <th scope="row">
                <strong>{model.name}</strong>
                {model.threat === null ? null : (
                  <span className="rel-threat" title="Threat">
                    {model.threat}
                  </span>
                )}
              </th>
              <td>{model.affiliations.join(" · ") || "—"}</td>
              <td>
                {model.packages.length
                  ? model.packages
                      .map((p) => `${p.name} (${p.code})`)
                      .join(" · ")
                  : "—"}
              </td>
              <td>
                {shortDate(model.releaseDate)}
                {model.upcoming ? (
                  <span className="rel-soon">{"soon"}</span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
});

export const ReleasesWorkspace = observer(function ReleasesWorkspace() {
  if (r.error)
    return (
      <p className="rel-empty" id="rel-error">
        {`Failed to load releases: ${r.error}`}
      </p>
    );
  if (!r.data)
    return (
      <p className="rel-empty" id="rel-loading">
        {"Loading releases…"}
      </p>
    );
  return (
    <div className="rel-workspace">
      <header className="rel-head">
        <p className="at-eyebrow">{"CATALOG"}</p>
        <h1>{"Releases"}</h1>
        <p>
          {
            "When each model was released, which box set includes it, and what is coming next."
          }
        </p>
      </header>
      <Filters />
      <Upcoming />
      {r.view === "models" ? <ModelList /> : <Released />}
    </div>
  );
});
