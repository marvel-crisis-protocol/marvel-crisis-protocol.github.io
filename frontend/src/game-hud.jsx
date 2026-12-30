import React, { useEffect, useId, useRef, useState } from "react";
import { Rule, StatSurface } from "./cards.jsx";
import { catalog as catalogStore } from "./stores/index.js";
import { UIIcon } from "./ui-icons.jsx";

// Card data marks a variable cost ("spend X power") as 100.
const xCost = (cost) =>
  cost === "X" || cost === "x" || Number(cost) === 100 ? "X" : cost;

const players = ["p1", "p2"];
const tabList = [
  ["fighter", "Character"],
  ["mission", "Mission"],
  ["tactics", "Tactics"],
  ["journal", "Log"],
];
const shortName = (name = "") => String(name).split(" · ")[0];
const fallbackPolicyShort = {
  greedy: "Fast",
  scripted: "Tactical",
  search: "Strong",
  "search-long": "Master",
};
function policyShortLabel(policyId, botPolicies) {
  const match = botPolicies?.find((item) => item.id === policyId);
  if (match?.label) return match.label.split(" (")[0];
  return fallbackPolicyShort[policyId] || policyId || "";
}
function playerModeLabel(state, p, botPolicies) {
  const controller = state.controllers?.[p];
  if (controller === "cli") return "CLI";
  if (controller === "bot") {
    const tier = policyShortLabel(state.bots?.[p], botPolicies);
    return tier ? "Bot · " + tier : "Bot";
  }
  return "Human";
}

export function Scoreboard({
  state,
  side,
  onSide,
  phase,
  disabled,
  botPolicies,
}) {
  return (
    <header className="game-scoreboard" aria-label="Match Score">
      {players.map((p) => {
        const modeLabel = playerModeLabel(state, p, botPolicies);
        const thinking = state.botThinking === p;
        return (
          <button
            key={p}
            type="button"
            className={"game-score-team " + p}
            data-thinking={thinking ? "true" : undefined}
            aria-pressed={side === p}
            aria-label={
              p.toUpperCase() +
              " · " +
              shortName(state.rosters?.[p]?.name || p.toUpperCase()) +
              " · " +
              modeLabel +
              (thinking ? " · Thinking" : "")
            }
            disabled={disabled}
            onClick={() => onSide(p)}
          >
            <span className="game-team-copy">
              <small>
                {p.toUpperCase()}
                <span className="game-player-mode"> · {modeLabel}</span>
                {thinking && (
                  <span className="game-thinking-indicator" aria-hidden="true">
                    <i />
                    Thinking
                  </span>
                )}
              </small>
              <strong>
                {shortName(state.rosters?.[p]?.name || p.toUpperCase())}
              </strong>
            </span>
            <span className="game-vp">
              <b>{state.score?.[p] ?? 0}</b>
              <small>VP</small>
            </span>
          </button>
        );
      })}
      <div className="game-score-center">
        <span className="game-eyebrow">
          {state.round ? "Round " + state.round : "Match Setup"}
        </span>
        <div className="game-rounds" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <i
              key={i}
              data-current={i + 1 === state.round}
              data-past={i + 1 < state.round}
            />
          ))}
        </div>
        <span className="game-score-priority">
          {state.priority
            ? "Priority · " + state.priority.toUpperCase()
            : phase}
        </span>
      </div>
    </header>
  );
}

export function GameTabs({ value, onChange, panels }) {
  return (
    <aside className="game-inspector" aria-label="Match Info">
      <div
        className="game-tabs"
        role="tablist"
        aria-label="Match Sections"
        onKeyDown={(event) => {
          const position = tabList.findIndex(([id]) => id === value);
          const index = {
            ArrowLeft: (position + 3) % 4,
            ArrowRight: (position + 1) % 4,
            Home: 0,
            End: 3,
          }[event.key];
          if (index === undefined) return;
          event.preventDefault();
          const [id] = tabList[index];
          onChange(id);
          event.currentTarget.querySelectorAll("button")[index].focus();
        }}
      >
        {tabList.map(([id, label]) => (
          <button
            key={id}
            type="button"
            id={"game-tab-" + id}
            role="tab"
            aria-controls={"game-pane-" + id}
            aria-selected={value === id}
            tabIndex={value === id ? 0 : -1}
            onClick={() => onChange(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {tabList.map(([id]) => (
        <section
          key={id}
          className="game-tab-panel"
          role="tabpanel"
          id={"game-pane-" + id}
          aria-labelledby={"game-tab-" + id}
          hidden={value !== id}
        >
          {value === id && panels[id]}
        </section>
      ))}
    </aside>
  );
}

export function Vitals({ fighter }) {
  const f = fighter;
  return (
    <div className="game-vitals">
      <span className="game-health" title="Stamina">
        <img src="assets/card-icons/damage.png" alt="" />
        <strong>
          {f.hp}
          <small>/{f.maxHp} HP</small>
        </strong>
        <i
          aria-hidden="true"
          style={{
            "--health":
              (f.maxHp > 0 ? Math.max(0, Math.min(1, f.hp / f.maxHp)) * 100 : 0) +
              "%",
          }}
        />
      </span>
      <span className="game-power" title="Power">
        <img src="assets/card-icons/power.png" alt="" />
        <strong>
          {f.power}
          <small> Power</small>
        </strong>
      </span>
      {f.ko ? (
        <span>KO</span>
      ) : f.dazed ? (
        <span title="Dazed">Dz</span>
      ) : f.activated ? (
        <span>Activated</span>
      ) : null}
      {f.flares > 0 && <span title="Flare">Flare {f.flares}</span>}
      {f.phoenix > 0 && <span title="Phoenix">Phoenix {f.phoenix}</span>}
      {f.herb && <span title="Herb">Herb</span>}
      {f.psychosis && <span title="Psychosis">Psychosis</span>}
      {f.daniel && <span title="Brother Daniel">Brother Daniel</span>}
      {f.killCount > 0 && <span title="Kill Count">Kill {f.killCount}</span>}
      {f.neural && <span title="Neural Connection">Neural</span>}
      {f.selfDiscovery && <span title="Self-Discovery">+3 Def</span>}
      {f.conditions?.map((name) => (
        <img
          key={name}
          className="game-condition"
          src={"assets/conditions/" + name + ".png"}
          alt={name}
          title={name}
        />
      ))}
    </div>
  );
}

const FighterCard = React.memo(function FighterCard({ fighter }) {
  const enlarged = useRef(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [flipped, setFlipped] = useState(false);
  const [altForm, setAltForm] = useState(false);
  useEffect(() => {
    setFlipped(false);
    setAltForm(false);
  }, [fighter.slug, fighter.form, fighter.injured]);
  useEffect(() => {
    let live = true;
    catalogStore
      .detail(fighter.slug)
      .then((detail) => {
        if (live) setData(detail);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [fighter.slug]);
  if (error) return <p role="status">{error}</p>;
  if (!data) return <p role="status">Loading card…</p>;
  const hasSecondForm = !!data.secondStatCard;
  const activeForm = fighter.form === 1 && hasSecondForm ? 1 : 0;
  const displayForm =
    hasSecondForm && altForm ? (activeForm === 1 ? 0 : 1) : activeForm;
  const card = displayForm === 1 ? data.secondStatCard : data.statCard;
  if (!card) return <p role="status">Card unavailable.</p>;
  const canFlip = !!card.backSide;
  const injured = !!fighter.injured && canFlip;
  const showingInjured = canFlip && flipped ? !injured : injured;
  const view = {
    key: "game:" + fighter.id + ":" + displayForm,
    slug: fighter.slug,
    detail: data,
    form: displayForm,
    side: showingInjured ? "back" : "front",
  };
  const label = fighter.name;
  const flipLabel = showingInjured
    ? "Show Healthy Side"
    : "Show Injured Side";
  const formLabel =
    displayForm === 1 ? "Show Base Form" : "Show Alternate Form";
  const formButton = hasSecondForm && (
    <button
      type="button"
      className="game-card-icon"
      style={{ bottom: canFlip ? "2.7rem" : "0.35rem" }}
      aria-label={formLabel}
      title={formLabel}
      onClick={() => setAltForm((value) => !value)}
    >
      <UIIcon name="compare" />
    </button>
  );
  const flipButton = canFlip && (
    <button
      type="button"
      className="game-card-icon game-card-flip"
      aria-label={flipLabel}
      title={flipLabel}
      onClick={() => setFlipped((value) => !value)}
    >
      <UIIcon name="flip" />
    </button>
  );
  return (
    <>
      <div className="game-card-frame">
        <StatSurface
          view={view}
          cardControls={
            <>
              <button
                type="button"
                className="game-card-icon game-card-open"
                onClick={() => enlarged.current?.showModal()}
                aria-label={"Expand card: " + label}
                title="Expand card"
              >
                <UIIcon name="search" />
              </button>
              {formButton}
              {flipButton}
            </>
          }
        />
      </div>
      <dialog className="game-full-card" ref={enlarged} aria-label={label}>
        <div className="game-full-card-head">
          <strong>{label}</strong>
          <button type="button" onClick={() => enlarged.current?.close()}>
            Close
          </button>
        </div>
        <StatSurface
          view={{ ...view, key: view.key + ":full" }}
          cardControls={
            <>
              {formButton}
              {flipButton}
            </>
          }
        />
      </dialog>
    </>
  );
});

const powerInfo = {
  active: {
    label: "Active",
    hint: "Used during the character's activation when conditions are met.",
  },
  reactive: {
    label: "Reactive",
    hint: "A prompt to use this superpower will appear when its trigger occurs.",
  },
  innate: {
    label: "Innate",
    hint: "Always active when the conditions in the text are met.",
  },
  leadership: {
    label: "Leadership",
    hint: "Applies to the squad if this Leadership was chosen during match setup.",
  },
};

function keywordRules(name = "") {
  if (!name) return [];
  const rules = [];
  if (/\b(?:Flight|Wall Crawler)\b/.test(name))
    rules.push("Counts as Size 5 when placing the movement tool for an Advance.");
  if (/\bStealth\b/.test(name))
    rules.push("Can only be targeted by attacks within Range 3.");
  const immunity = name.match(/Immunity \[([^\]]+)\]/);
  if (immunity) rules.push("Immunity to " + immunity[1] + ".");
  const healing = name.match(/Healing Factor \[(\d+)\]/);
  if (healing)
    rules.push(
      "At the end of its activation, this character may remove up to " +
        healing[1] +
        " damage.",
    );
  if (/\bPeerless\b/.test(name))
    rules.push("A squad may only include one character with Peerless.");
  const grunt = name.match(/Grunts \[([^\]]+)\]/);
  if (grunt)
    rules.push("Grunt linked to " + grunt[1] + "; activates before them.");
  return rules;
}

function extraAttack(name) {
  const data = window.MCP_GAME_CARD_DATA;
  return [
    ...Object.values(data?.crises || {}),
    ...Object.values(data?.tactics || {}),
  ]
    .flatMap((card) => card?.attacks || [])
    .find((attack) => attack.name === name);
}

function ActionEntry({
  type,
  name,
  icon,
  info,
  badge,
  available,
  pressed,
  onClick,
  onHover,
  hint,
  rules,
  children,
}) {
  const tooltipId = useId();
  const Heading = onClick ? "button" : "div";
  return (
    <article className="game-action-entry">
      <div
        className="game-action-heading"
        onPointerEnter={onHover ? () => onHover(true) : undefined}
        onPointerLeave={onHover ? () => onHover(false) : undefined}
      >
        <Heading
          className={"game-action-tile " + type}
          {...(onClick
            ? { type: "button", "aria-pressed": pressed, onClick }
            : { tabIndex: 0 })}
          aria-describedby={tooltipId}
          data-available={available}
        >
          <img src={"assets/card-icons/" + icon + ".png"} alt="" />
          <span>
            <strong>{name}</strong>
            {info && <small>{info}</small>}
          </span>
          <span className="game-action-badge">{badge}</span>
        </Heading>
        <span id={tooltipId} role="tooltip" className="game-action-tooltip">
          {hint}
        </span>
      </div>
      {rules.length > 0 && (
        <div className="game-action-rules">
          {rules.map((text, index) => (
            <p key={index}>
              <Rule text={text} />
            </p>
          ))}
        </div>
      )}
      {pressed && children}
    </article>
  );
}

export function FighterPanel({
  fighter,
  attackOptions,
  powers,
  aim,
  chosenPower,
  onAttack,
  onAttackHover,
  onPower,
  onPowerHover,
  children,
}) {
  if (!fighter)
    return (
      <div className="game-empty">
        <h3>Character Card</h3>
        <p>Select a portrait on the battlefield or in the squad.</p>
      </div>
    );
  const known = (fighter.attacks || []).map((attack, index) => ({
    ...attack,
    index,
  }));
  for (const a of attackOptions || [])
    if (!known.some((item) => item.index === a.index)) {
      known.push({
        ...a,
        ...extraAttack(a.name),
        type: a.types?.[0] || "physical",
        powerCost: a.cost,
      });
    }
  return (
    <>
      <div className="game-fighter-title">
        <span className={"game-side-tag " + fighter.side}>
          {fighter.side.toUpperCase()}
        </span>
        <h3>{fighter.name}</h3>
      </div>
      <Vitals fighter={fighter} />
      <FighterCard key={fighter.id} fighter={fighter} />
      <div className="game-action-list">
        <h4>Attacks</h4>
        {known.map((a) => {
          const option = (attackOptions || []).find(
            (item) => item.index === a.index,
          );
          const attackType = a.type || "physical";
          return (
            <ActionEntry
              key={a.index}
              type={"attack " + attackType}
              icon={"badge-attack-" + attackType}
              name={a.name}
              info={[
                a.range && String(a.range).replace(/^([0-9])/, "R$1"),
                a.strength != null && a.strength !== "" && a.strength + " dice",
                a.powerCost != null && xCost(a.powerCost) + " Power",
              ]
                .filter(Boolean)
                .join(" · ")}
              badge={option ? "Ready" : "Unavailable"}
              hint={
                option
                  ? "Click to see valid targets. Hold Shift to add movement to range."
                  : "Hover to preview range. Hold Shift to include movement."
              }
              rules={a.steps || []}
              available={!!option}
              pressed={aim?.index === a.index}
              onClick={() => onAttack(a, option)}
              onHover={(hovered) => onAttackHover(hovered ? a : null, option)}
            >
              {children}
            </ActionEntry>
          );
        })}
        <h4>Superpowers</h4>
        {(fighter.powers || []).map((power, powerIndex) => {
          const option = (powers || []).find((p) => p.value === power.name);
          const kind = powerInfo[power.type] || {
            label: power.type || "Power",
            hint: "",
          };
          const rawRange =
            option?.range ??
            power.range ??
            power.body?.match(
              /(?<!not )\bwithin\s+\|!range\|\s*([1-5])\b/i,
            )?.[1];
          const range =
            Number.isFinite(Number(rawRange)) && Number(rawRange) > 0
              ? Number(rawRange)
              : 0;
          const hint = option
            ? "Click to choose a target or use this superpower."
            : power.type === "active"
              ? "Currently unavailable. " + kind.hint
              : kind.hint;
          const displayCost = option?.variableCost
            ? "X"
            : xCost(option?.cost ?? power.powerCost);
          return (
            <ActionEntry
              key={(power.name || "power") + ":" + powerIndex}
              type="ability"
              icon={"badge-" + (power.type || "innate")}
              name={power.name}
              info={
                power.powerCost == null && !option?.variableCost
                  ? ""
                  : displayCost + " Power"
              }
              badge={
                option
                  ? "Ready"
                  : power.type === "active"
                    ? "Unavailable"
                    : kind.label
              }
              hint={
                range
                  ? (hint ? hint + " " : "") +
                    "Hold Shift to add movement to range."
                  : hint
              }
              rules={power.body ? [power.body] : keywordRules(power.name)}
              available={!!option}
              pressed={chosenPower?.value === power.name}
              onClick={option ? () => onPower(power) : undefined}
              onHover={
                range
                  ? (hovered) =>
                      onPowerHover(
                        hovered
                          ? {
                              range,
                              placement:
                                option?.mode === "place" || power.placement,
                            }
                          : null,
                      )
                  : undefined
              }
            >
              {children}
            </ActionEntry>
          );
        })}
      </div>
    </>
  );
}

export function TeamStrip({
  fighters,
  selected,
  active,
  catalog,
  ready,
  onFighter,
}) {
  if (!fighters.length) return null;
  return (
    <div className="game-team-strip" aria-label="Characters in Match">
      {players.map((side) => (
        <div className={"game-portraits " + side} key={side}>
          <span>{side.toUpperCase()}</span>
          {fighters
            .filter((f) => f.side === side)
            .map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onFighter(f.id)}
                aria-pressed={selected === f.id}
                aria-current={active === f.id ? "true" : undefined}
                aria-label={
                  (ready.includes(f.id) ? "Activate " : "Inspect ") +
                  f.name +
                  " · " +
                  side.toUpperCase() +
                  (active === f.id ? " · active" : "")
                }
                title={
                  f.name +
                  " · " +
                  f.hp +
                  "/" +
                  f.maxHp +
                  " HP · " +
                  f.power +
                  " Power" +
                  (f.ko ? " · KO" : f.dazed ? " · Dazed" : "")
                }
                data-acted={f.activated || f.ko || f.dazed}
              >
                {catalog.characters?.[f.slug]?.portrait && (
                  <img src={catalog.characters[f.slug].portrait} alt="" />
                )}
                {active === f.id && (
                  <span className="game-portrait-turn" aria-hidden="true">
                    Turn
                  </span>
                )}
                {(f.ko || f.dazed) && (
                  <span
                    className="game-portrait-status"
                    data-status={f.ko ? "ko" : "dazed"}
                  >
                    {f.ko ? "KO" : "Dz"}
                  </span>
                )}
                <i
                  style={{
                    "--health":
                      (f.maxHp > 0
                        ? Math.max(0, Math.min(1, f.hp / f.maxHp)) * 100
                        : 0) + "%",
                  }}
                />
              </button>
            ))}
        </div>
      ))}
    </div>
  );
}
