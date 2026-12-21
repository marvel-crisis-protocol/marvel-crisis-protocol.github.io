import React, { useLayoutEffect, useRef, useState } from "react";
import { observer } from "mobx-react-lite";
import { rosters, catalog, actions } from "./stores/index.js";
import { RoleIcons } from "./character-roles.jsx";
import { Avatar, count } from "./common.jsx";
import { UIIcon } from "./ui-icons.jsx";

const PlannerNumber = observer(function PlannerNumber({ field, label, max }) {
  return (
    <label className="squad-number">
      <span>{label}</span>
      <input
        type="number"
        min="1"
        max={max}
        value={rosters.squads[field]}
        onChange={(e) => rosters.setSquadField(field, e.target.value)}
        onBlur={() => rosters.normalizeSquadField(field)}
      />
    </label>
  );
});
export const RosterSquads = observer(function RosterSquads() {
  const [controlsOpen, setControlsOpen] = useState(
    () => matchMedia("(min-width: 1000px)").matches,
  );
  const controlsToggle = useRef(null);
  const toggleControls = () => {
    setControlsOpen((open) => !open);
  };
  const editConditions = () => {
    setControlsOpen(true);
    controlsToggle.current?.scrollIntoView({ block: "start" });
    controlsToggle.current?.focus({ preventScroll: true });
  };
  const plan = rosters.squads,
    options = rosters.squadOptions;
  const result = rosters.squadVariants,
    group = result?.groups.find((g) => g.threat === options.threat);
  const candidates = rosters.squadCandidates.filter(Boolean),
    required = new Set(plan.required),
    excluded = new Set(plan.excluded),
    available = candidates.filter((c) => !excluded.has(c.slug)).length;
  const nearest = result?.groups
    .filter((g) => g.squads.length)
    .sort(
      (a, b) =>
        Math.abs(a.threat - options.threat) -
          Math.abs(b.threat - options.threat) || a.threat - b.threat,
    )[0];
  const list = useRef(null);
  const resetKey = JSON.stringify([
    rosters.draft?.id,
    options.min,
    options.from,
    options.to,
    options.threat,
    [...required].sort(),
    [...excluded].sort(),
    candidates.map((c) => [c.slug, c.threatLevel, c.alterEgo]),
  ]);
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [resetKey]);
  return (
    <details
      data-ui-disclosure
      className="squad-planner"
      open={plan.open}
      onToggle={(e) => rosters.setSquadField("open", e.currentTarget.open)}
    >
      <summary>
        <span>Squad Planner</span>
        <small>
          {options.threat} Threat · min {options.min} · required{" "}
          {required.size} · excluded {excluded.size}
        </small>
      </summary>
      {plan.open && (
        <div className="squad-planner-body squad-layout">
          <section
            className="squad-controls"
            aria-label="Squad builder criteria"
          >
            <div className="squad-controls-head">
              <button
                ref={controlsToggle}
                type="button"
                className="quiet squad-controls-toggle"
                aria-expanded={controlsOpen}
                aria-controls="squad-controls-body"
                onClick={toggleControls}
              >
                <span>
                  <strong>Squad Criteria</strong>
                  <small>
                    Min {options.min} · {options.from}–{options.to} Threat
                  </small>
                </span>
                <UIIcon name="chevron" />
              </button>
              <button
                type="button"
                className="quiet squad-reset"
                onClick={rosters.resetSquadConditions}
              >
                Reset Criteria
              </button>
            </div>
            <div id="squad-controls-body" hidden={!controlsOpen}>
              <div className="squad-settings">
                <PlannerNumber
                  field="min"
                  label="Min characters"
                  max="10"
                />
                <PlannerNumber field="from" label="Threat: from" max="99" />
                <PlannerNumber field="to" label="Threat: to" max="99" />
              </div>
              <fieldset className="squad-required">
                <legend>Squad Characters</legend>
                <p>
                  Check a character to require them in every squad. Click
                  "Exclude" to leave them out of variants. Your roster won't be
                  changed.
                </p>
                {candidates.length ? (
                  <div className="squad-required-options">
                    {candidates.map((c) => (
                      <div
                        key={c.slug}
                        className={
                          "squad-candidate" +
                          (required.has(c.slug) ? " is-required" : "") +
                          (excluded.has(c.slug) ? " is-excluded" : "")
                        }
                      >
                        <label>
                          <input
                            type="checkbox"
                            checked={required.has(c.slug)}
                            data-squad-required={c.slug}
                            onChange={(e) =>
                              rosters.setSquadRequired(c.slug, e.target.checked)
                            }
                          />
                          <Avatar character={c} />
                          <span>
                            <strong>{c.name}</strong>
                            <small>{c.alterEgo}</small>
                          </span>
                          <b>{c.threatLevel} Threat</b>
                        </label>
                        <button
                          type="button"
                          className="squad-exclude"
                          data-squad-exclude={c.slug}
                          aria-label={
                            (excluded.has(c.slug)
                              ? "Include back in variants: "
                              : "Exclude from variants: ") + c.name
                          }
                          aria-pressed={excluded.has(c.slug)}
                          onClick={() =>
                            rosters.setSquadExcluded(
                              c.slug,
                              !excluded.has(c.slug),
                            )
                          }
                        >
                          {excluded.has(c.slug) ? "Include" : "Exclude"}
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted">
                    Add characters to the roster to see squad variants.
                  </p>
                )}
                {required.size > 0 && (
                  <button
                    type="button"
                    className="quiet"
                    onClick={rosters.clearSquadRequired}
                  >
                    Clear all required
                  </button>
                )}
                {excluded.size > 0 && (
                  <button
                    type="button"
                    className="quiet"
                    onClick={rosters.clearSquadExcluded}
                  >
                    Clear all excluded
                  </button>
                )}
              </fieldset>
            </div>
          </section>
          <section className="squad-results" aria-label="Matching squads">
            <div className="squad-results-heading">
              <h2>Matching Squads</h2>
              <button type="button" className="quiet" onClick={editConditions}>
                Edit Criteria
              </button>
            </div>
            {(required.size > 0 || excluded.size > 0) && (
              <div
                className="squad-active-constraints"
                aria-label="Active squad constraints"
              >
                {[
                  [
                    "Required",
                    required,
                    (slug) => rosters.setSquadRequired(slug, false),
                  ],
                  [
                    "Excluded",
                    excluded,
                    (slug) => rosters.setSquadExcluded(slug, false),
                  ],
                ].map(
                  ([label, slugs, clear]) =>
                    slugs.size > 0 && (
                      <div key={label}>
                        <span>{label}:</span>
                        {[...slugs].map((slug) => (
                          <button
                            key={slug}
                            type="button"
                            className="quiet"
                            aria-label={
                              (label === "Required"
                                ? "Remove required: "
                                : "Include back: ") +
                              catalog.byId.get(slug)?.name
                            }
                            onClick={() => clear(slug)}
                          >
                            {catalog.byId.get(slug)?.name}
                            <UIIcon name="close" />
                          </button>
                        ))}
                      </div>
                    ),
                )}
              </div>
            )}
            <p className="squad-explanation">
              Exact Threat total; minimum {options.min} characters. Required
              characters are included in every squad.
            </p>
            {result?.errors.length > 0 ? (
              <div className="squad-error" role="alert">
                {result.errors.map((error) => (
                  <p key={error}>{error}</p>
                ))}
                <button type="button" onClick={rosters.resetSquadConditions}>
                  Reset to Defaults
                </button>
              </div>
            ) : (
              <>
                <div
                  className="squad-threats"
                  role="group"
                  aria-label="Squad variants by Threat"
                >
                  {result?.groups.map((g) => (
                    <button
                      type="button"
                      key={g.threat}
                      data-squad-threat={g.threat}
                      aria-pressed={g.threat === options.threat}
                      onClick={() => rosters.setSquadField("threat", g.threat)}
                    >
                      <strong>{g.threat} Threat</strong>
                      <span>
                        {count(g.squads.length, "squad", "squads")}
                      </span>
                    </button>
                  ))}
                </div>
                <p
                  className="squad-result-count"
                  role="status"
                  aria-live="polite"
                >
                  {group
                    ? `${group.threat} Threat: ${count(group.squads.length, "squad", "squads")}`
                    : "Select a Threat value"}
                </p>
                {group?.squads.length ? (
                  <>
                    <ol
                      id="roster-squad-variants"
                      ref={list}
                      className="squad-variants"
                    >
                      {group.squads
                        .slice(0, options.limit)
                        .map((squad, index) => (
                          <li key={squad.key} data-squad-variant={squad.key}>
                            <div className="squad-variant-head">
                              <span className="squad-row-number">
                                {index + 1}
                              </span>
                              <strong>
                                {count(squad.count, "character", "characters")}
                              </strong>
                              <span>{squad.threat} Threat</span>
                            </div>
                            <RoleIcons
                              slugs={squad.slugs}
                              tactics={rosters.draft?.tactics}
                              context="squad"
                              owner={squad.key}
                              compact
                            />
                            <div className="squad-members">
                              {squad.slugs.map((slug) => {
                                const c = catalog.byId.get(slug);
                                return (
                                  <button
                                    type="button"
                                    key={slug}
                                    className={
                                      required.has(slug) ? "is-required" : ""
                                    }
                                    data-squad-member={slug}
                                    onClick={() => actions.openCharacter(slug)}
                                  >
                                    {required.has(slug) && (
                                      <span className="sr-only">
                                        Required:{" "}
                                      </span>
                                    )}
                                    {c.name}
                                    <b>{c.threatLevel}</b>
                                  </button>
                                );
                              })}
                            </div>
                          </li>
                        ))}
                    </ol>
                    {group.squads.length > options.limit && (
                      <button
                        type="button"
                        className="squad-more"
                        onClick={rosters.moreSquads}
                      >
                        Show{" "}
                        {Math.min(30, group.squads.length - options.limit)} more
                      </button>
                    )}
                  </>
                ) : (
                  <div className="squad-empty">
                    <h3>No matching squads</h3>
                    <p>
                      {available < options.min
                        ? excluded.size
                          ? `After exclusions, ${available} ${available === 1 ? "character is" : "characters are"} available, but the minimum is ${options.min}.`
                          : `The roster has ${candidates.length} ${candidates.length === 1 ? "character" : "characters"}, but the minimum is ${options.min}.`
                        : `No squads match these criteria at ${options.threat} Threat. Try a different Threat value, lower the minimum, or clear some required characters.`}
                    </p>
                    <div className="squad-empty-actions">
                      {!candidates.length && (
                        <button
                          type="button"
                          onClick={() => rosters.openPicker("characters")}
                        >
                          Add Characters
                        </button>
                      )}
                      {available > 0 && available < options.min && (
                        <button
                          type="button"
                          onClick={() =>
                            rosters.setSquadField("min", available)
                          }
                        >
                          Min {count(available, "character", "characters")}
                        </button>
                      )}
                      {nearest && (
                        <button
                          type="button"
                          onClick={() =>
                            rosters.setSquadField("threat", nearest.threat)
                          }
                        >
                          Show {nearest.threat} Threat ·{" "}
                          {count(nearest.squads.length, "squad", "squads")}
                        </button>
                      )}
                      {excluded.size > 0 && (
                        <button
                          type="button"
                          onClick={rosters.clearSquadExcluded}
                        >
                          Include all excluded
                        </button>
                      )}
                      {required.size > 0 && (
                        <button
                          type="button"
                          onClick={rosters.clearSquadRequired}
                        >
                          Clear required characters
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </details>
  );
});
