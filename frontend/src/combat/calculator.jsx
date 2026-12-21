import { UIIcon, EmptyIllustration } from "../ui-icons.jsx";
import React, { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react-lite";
import { catalog, cardViews, ui } from "../stores/index.js";
import { Avatar } from "../common.jsx";
import { CONDITIONS, contextFields, immunities, profile } from "./profile.js";
import { calculate } from "./client.js";
const types = {
  physical: "Physical",
  energy: "Energy",
  mystic: "Mystic",
};
const digits = (n) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
function CharacterSettings({ character, detail, value, onChange }) {
  if (!character) return null;
  const card = (value.form && detail?.secondStatCard) || detail?.statCard,
    fields = contextFields(character.slug),
    face = (value.side === "back" && card?.backSide) || card?.frontSide,
    immune = immunities(face),
    maxDamage = Math.max(0, Number(face?.stamina || 41) - 1);
  const set = (key, v) => onChange({ ...value, [key]: v });
  return (
    <section className="combat-character">
      <div className="combat-identity">
        <Avatar character={character} />
        <div>
          <strong>{character.name}</strong>
          <small>{character.alterEgo}</small>
        </div>
      </div>
      <div className="combat-controls">
        {detail?.secondStatCard && (
          <label className="field">
            Form
            <select
              aria-label={`Form for ${character.name}`}
              value={value.form}
              onChange={(e) =>
                onChange({ ...value, form: +e.target.value, side: "front" })
              }
            >
              <option value={0}>
                {detail.statCard.frontSide?.nameOverride ||
                  detail.statCard.name}
              </option>
              <option value={1}>
                {detail.secondStatCard.frontSide?.nameOverride ||
                  detail.secondStatCard.name}
              </option>
            </select>
          </label>
        )}
        <label className="field">
          Side
          <select
            aria-label={`Side for ${character.name}`}
            value={value.side}
            onChange={(e) => set("side", e.target.value)}
          >
            <option value="front">
              {card?.frontSide?.type === "injured" ? "Injured" : "Healthy"}
            </option>
            {card?.backSide && <option value="back">Injured</option>}
          </select>
        </label>
        <label className="field">
          Damage taken
          <input
            aria-label={`Damage on ${character.name}`}
            type="number"
            min="0"
            max={maxDamage}
            value={Math.min(value.damage, maxDamage)}
            onChange={(e) =>
              set("damage", Math.min(maxDamage, +e.target.value))
            }
          />
        </label>
        {fields.stance && (
          <label className="field">
            Stance
            <select
              value={value.stance}
              onChange={(e) => set("stance", e.target.value)}
            >
              {fields.stance.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <details data-ui-disclosure className="combat-context">
        <summary>Conditions &amp; abilities</summary>
        <div className="combat-checks">
          {[
            ["cover", "Has Cover (Range >2)"],
            ["moved", "Already moved / Placed"],
            ["attacked", "Already attacked this target"],
            ["objective", "Holding / contesting an objective"],
            ...(fields.special ? [["special", fields.special]] : []),
          ].map(([k, label]) => (
            <label className="check" key={k}>
              <input
                type="checkbox"
                checked={value[k]}
                onChange={(e) => set(k, e.target.checked)}
              />
              {label}
            </label>
          ))}
        </div>
        {fields.tokens && (
          <label className="field">
            {fields.tokens}
            <input
              type="number"
              min="0"
              max="10"
              value={value.tokens}
              onChange={(e) => set("tokens", +e.target.value)}
            />
          </label>
        )}
        <div
          className="combat-conditions"
          aria-label={`Conditions for ${character.name}`}
        >
          {CONDITIONS.map((key) => (
            <label className="check" key={key}>
              <input
                type="checkbox"
                checked={
                  value.conditions.includes(key) && !immune.includes(key)
                }
                disabled={immune.includes(key)}
                title={
                  immune.includes(key) ? "Immune to this condition" : undefined
                }
                onChange={(e) =>
                  set(
                    "conditions",
                    e.target.checked
                      ? [...value.conditions, key]
                      : value.conditions.filter((x) => x !== key),
                  )
                }
              />
              {key}
            </label>
          ))}
        </div>
      </details>
    </section>
  );
}
function Outcome({ value }) {
  return (
    <div className="combat-outcome">
      <strong title={`Expected damage: ${value.mean.toPrecision(12)}`}>
        {digits(value.mean)}
      </strong>
      <small>Damage ≥1: {Math.round(value.chance * 100)}%</small>
    </div>
  );
}
function RuleList({ label, entries }) {
  const unique = [...new Map(entries.map((e) => [e.name, e])).values()];
  return (
    <div>
      <b>{label}</b>
      {unique.length ? (
        <ul>
          {unique.map((e) => (
            <li key={e.name}>
              {e.name}
              {e.cost ? ` · ${e.cost} Power` : " · innate / free"}
            </li>
          ))}
        </ul>
      ) : (
        <p>No additional rules apply to this roll.</p>
      )}
    </div>
  );
}
function Direction({ value, attacker, defender, index }) {
  return (
    <section
      className="combat-direction"
      data-attacker={attacker.slug}
      data-combat-slot={index === 0 ? "first" : "second"}
    >
      <p className="eyebrow">
        {index === 0 ? "First → Second" : "Second → First"}
      </p>
      <h2>
        {attacker.name} <span aria-hidden="true">→</span> {defender.name}
      </h2>
      <div className="combat-result-head">
        <span>Attack</span>
        <span>No extra Power</span>
        <span>Full Power</span>
      </div>
      {value.attacks.map((a) => (
        <article className="combat-attack" key={a.id}>
          <div className="combat-result-row">
            <div>
              <strong>{a.name}</strong>
              <small>
                {types[a.type]} · Strength {a.strength} · Range {a.range} · Cost{" "}
                {a.cost}
              </small>
            </div>
            {a.unavailable ? (
              <p className="combat-unavailable">{a.unavailable}</p>
            ) : (
              <>
                <Outcome value={a.base} />
                <Outcome value={a.full} />
              </>
            )}
          </div>
          <details data-ui-disclosure className="combat-explanation">
            <summary>
              {a.warnings.length ? "Partial calculation · " : ""}Abilities &amp;
              notes
            </summary>
            {a.warnings.length > 0 && (
              <div className="combat-warning">
                <b>Not accounted for:</b>
                <ul>
                  {a.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
            {a.notes.length > 0 && (
              <ul className="muted">
                {a.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}
            <div className="combat-rule-columns">
              <RuleList label="Attacker" entries={a.rules.attacker} />
              <RuleList label="Defender" entries={a.rules.defender} />
            </div>
            <p className="muted">
              Paid superpowers are used only when enough Power remains. Dice pool
              boosts apply first, followed by Cloak / Probability Manipulation,
              rerolls, and damage reduction. Unsuccessful dice are rerolled; a
              full reroll is used when it increases expected successes. The
              calculation is exact for this order of superpower resolution.
            </p>
          </details>
        </article>
      ))}
      {!value.attacks.length && (
        <p className="empty">This card side has no attacks.</p>
      )}
    </section>
  );
}
const CharacterPicker = observer(function CharacterPicker({
  field,
  label,
  value,
}) {
  const [query, setQuery] = useState(null),
    [open, setOpen] = useState(false),
    [active, setActive] = useState(0),
    list = useRef(null);
  const selected = catalog.byId.get(value),
    id = `combat-${field}-picker`,
    normalize = (text) =>
      text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim(),
    words = normalize(query || "")
      .split(/\s+/)
      .filter(Boolean);
  const candidates = catalog.rows
    .filter((c) => {
      const text = normalize(`${c.name} ${c.alterEgo || ""}`);
      return words.every((word) => text.includes(word));
    })
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name) ||
        String(a.alterEgo || "").localeCompare(String(b.alterEgo || "")),
    );
  const close = () => {
    setOpen(false);
    setQuery(null);
  };
  const choose = (slug) => {
    close();
    cardViews.setCalculator(field, slug);
  };
  useEffect(() => {
    close();
  }, [value]);
  useEffect(() => {
    const option = list.current?.children[active];
    if (!open || !option) return;
    const top = option.offsetTop,
      bottom = top + option.offsetHeight,
      container = list.current;
    if (top < container.scrollTop) container.scrollTop = top;
    else if (bottom > container.scrollTop + container.clientHeight)
      container.scrollTop = bottom - container.clientHeight;
  }, [open, active, query]);
  return (
    <div
      className="combat-character-picker"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <label className="field" htmlFor={id}>
        {label}
      </label>
      <div className="combat-picker-input">
        <input
          id={id}
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-activedescendant={
            open && candidates[active]
              ? `${id}-${candidates[active].slug}`
              : undefined
          }
          placeholder="Character name or alter ego…"
          value={query ?? selected?.name ?? ""}
          onFocus={(e) => {
            setOpen(true);
            setActive(
              Math.max(
                0,
                candidates.findIndex((c) => c.slug === value),
              ),
            );
            e.currentTarget.select();
          }}
          onClick={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const step = e.key === "ArrowDown" ? 1 : -1;
              setActive(
                open
                  ? (active + step + candidates.length) %
                      Math.max(1, candidates.length)
                  : step > 0
                    ? 0
                    : Math.max(0, candidates.length - 1),
              );
              setOpen(true);
            } else if (e.key === "Enter" && open) {
              e.preventDefault();
              if (candidates[active]) choose(candidates[active].slug);
            } else if (e.key === "Escape" && open) {
              e.preventDefault();
              e.stopPropagation();
              close();
            }
          }}
        />
        {(value || query) && (
          <button
            type="button"
            className="combat-picker-clear"
            aria-label={`Clear: ${label}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose("")}
          >
            <UIIcon name="close" />
          </button>
        )}
        <span className="combat-picker-chevron">
          <UIIcon name="chevron" />
        </span>
      </div>
      {open && (
        <div className="combat-picker-menu">
          <div ref={list} id={`${id}-list`} role="listbox" aria-label={label}>
            {candidates.map((c) => (
              <button
                type="button"
                role="option"
                id={`${id}-${c.slug}`}
                key={c.slug}
                aria-selected={c.slug === value}
                className={
                  c.slug === candidates[active]?.slug ? "is-active" : ""
                }
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onPointerMove={() => setActive(candidates.indexOf(c))}
                onClick={() => choose(c.slug)}
              >
                <Avatar character={c} />
                <span className="combat-picker-name">
                  <strong>{c.name}</strong>
                  <small>{c.alterEgo || "Grunt"}</small>
                </span>
                <span className="combat-picker-threat">{c.threatLevel}</span>
              </button>
            ))}
          </div>
          {!candidates.length && <p role="status">No characters found</p>}
        </div>
      )}
    </div>
  );
});
const CalculatorContent = observer(function CalculatorContent({ config }) {
  const [outcome, setOutcome] = useState(null),
    [failure, setFailure] = useState(null),
    [retry, setRetry] = useState(0);
  const first = catalog.byId.get(config.source),
    second = catalog.byId.get(config.opponent);
  const firstDetail = catalog.details.get(config.source),
    secondDetail = catalog.details.get(config.opponent);
  const serialized = JSON.stringify(config),
    result = outcome?.key === serialized ? outcome.value : null,
    error = failure?.key === serialized ? failure.message : "";
  useEffect(() => {
    let live = true,
      job,
      timer;
    setOutcome(null);
    setFailure(null);
    Promise.all([
      first ? catalog.detail(config.source) : null,
      second ? catalog.detail(config.opponent) : null,
    ])
      .then(([a, b]) => {
        if (!live) return;
        if ((first && !a?.statCard) || (second && !b?.statCard))
          throw Error("Could not load full stat cards");
        if (!first || !second) return;
        timer = setTimeout(() => {
          try {
            job = calculate(
              profile(first, a, config.first),
              profile(second, b, config.second),
              { distance: config.distance },
            );
            job.promise.then(
              (value) => {
                if (live) setOutcome({ key: serialized, value });
              },
              (e) => {
                if (live) setFailure({ key: serialized, message: e.message });
              },
            );
          } catch (e) {
            if (live) setFailure({ key: serialized, message: e.message });
          }
        }, 150);
      })
      .catch((e) => {
        if (live) setFailure({ key: serialized, message: e.message });
      });
    return () => {
      live = false;
      clearTimeout(timer);
      job?.cancel();
    };
  }, [serialized, retry]);
  return (
    <>
      <header className="heading">
        <div>
          <span className="eyebrow">07 / CALCULATOR</span>
          <h1>Combat Calculator</h1>
          <p>
            Choose two characters and compare expected direct damage for each
            attack in both directions.
          </p>
        </div>
        <label className="field combat-distance">
          Range
          <select
            aria-label="Range"
            value={config.distance}
            onChange={(e) =>
              cardViews.setCalculator("distance", e.target.value)
            }
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                Range {n}
              </option>
            ))}
          </select>
        </label>
      </header>

      <div className="combat-characters">
        <div role="group" aria-label="First character: selection and settings">
          <CharacterPicker
            field="source"
            label="First character"
            value={config.source}
          />
          <CharacterSettings
            character={first}
            detail={firstDetail}
            value={config.first}
            onChange={(v) => cardViews.setCalculator("first", v)}
          />
        </div>
        <div role="group" aria-label="Second character: selection and settings">
          <CharacterPicker
            field="opponent"
            label="Second character"
            value={config.opponent}
          />
          <CharacterSettings
            character={second}
            detail={secondDetail}
            value={config.second}
            onChange={(v) => cardViews.setCalculator("second", v)}
          />
        </div>
      </div>
      <details data-ui-disclosure className="combat-assumptions">
        <summary>Power modes</summary>
        <div className="combat-assumptions-body">
          <p>
            <b>No extra Power:</b> the attack's Power cost is already paid,
            leaving the attacker with 0 Power and the defender with 0 Power.
            Free and innate superpowers still apply.
          </p>
          <p>
            <b>Full Power:</b> both characters start with 10 Power; the attack
            cost and superpowers spend from this pool. Each row resets to full
            Power. Power gained during the attack is not added.
          </p>
        </div>
      </details>
      {error ? (
        <div className="empty" role="alert">
          <p>{error}</p>
          <button onClick={() => setRetry((v) => v + 1)}>
            Retry calculation
          </button>
        </div>
      ) : !first || !second ? (
        <div className="empty combat-empty">
          <EmptyIllustration name="compare" />
          <p>Choose two characters to compare.</p>
        </div>
      ) : !result ? (
        <p className="loading" role="status">
          {firstDetail && secondDetail
            ? "Calculating dice rolls and superpowers…"
            : "Loading stat cards…"}
        </p>
      ) : (
        result.map((value, index) => (
          <Direction
            key={index}
            value={value}
            index={index}
            attacker={index === 0 ? first : second}
            defender={index === 0 ? second : first}
          />
        ))
      )}
      <details data-ui-disclosure className="combat-method">
        <summary>What is calculated</summary>
        <p>
          Probabilities of all dice outcomes are calculated directly and merged
          across equivalent states. No random sampling is used. Expected damage
          and the chance to deal damage are rounded for display.
        </p>
        <p>
          Single attack roll against a single target; excludes allies,
          leaderships, Team Tactic Cards, Infinity Gems, external auras,
          collisions, counterattacks, follow-up attacks, and subsequent
          condition damage. Damage is not capped by remaining Stamina.
          Unsupported special rules are flagged on the specific attack. Context
          such as damage taken or prior attacks can be set above.
        </p>
      </details>
    </>
  );
});
export const CalculatorPage = observer(function CalculatorPage() {
  // Unmount the worker-owning component on navigation; inputs remain in the store.
  if (ui.screen !== "calculator") return null;
  if (!ui.ready || !cardViews.calculator)
    return <p className="loading">Loading calculator…</p>;
  return (
    <div id="combat-calculator" className="combat-page">
      <CalculatorContent config={cardViews.calculator} />
    </div>
  );
});
