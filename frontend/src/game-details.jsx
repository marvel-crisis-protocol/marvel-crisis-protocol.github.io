import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { GameCard } from "./cards.jsx";

function clean(text = "") {
  return String(text)
    .replace(/\|\\\|/g, " ")
    .replace(/\|=([^=|]+)=[^|]*\|/g, "$1")
    .replace(/\|\$[A-Z]-([^|]+)\|/g, "$1")
    .replace(/\|~([^|]+)\|/g, "$1")
    .replace(/\|[!*!]([^|]+)\|/g, "$1")
    .replace(/\|§[^§]+§([^|]+)\|/g, "$1")
    .replace(/\|£[^£]+£([^|]+)\|/g, "$1")
    .replace(/\|<[^>]+>([^|]+)\|/g, "$1")
    .replace(/[|&*]/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

const title = (text) => clean(text).replace(/\\/g, " ").replace(/\s+/g, " ");
const current = (values, key) =>
  values.find((v) => v.value === key) || values[0];

function cardPreviewPosition(button) {
  const rect = button.getBoundingClientRect();
  const margin = 12;
  const ratio = 640 / 446;
  const width = Math.min(
    328,
    innerWidth - margin * 2,
    (innerHeight - margin * 2) / ratio,
  );
  const height = width * ratio;
  const left = rect.left - width - margin;
  const right = rect.right + margin;
  if (left >= margin || right + width <= innerWidth - margin) {
    return {
      width,
      left: left >= margin ? left : right,
      top: Math.max(margin, Math.min(rect.top, innerHeight - height - margin)),
    };
  }

  const above = rect.top - margin * 2;
  const below = innerHeight - rect.bottom - margin * 2;
  const fittedWidth = Math.min(width, Math.max(above, below) / ratio);
  return {
    width: fittedWidth,
    left: Math.max(
      margin,
      Math.min(rect.left, innerWidth - fittedWidth - margin),
    ),
    top:
      above > below
        ? rect.top - fittedWidth * ratio - margin
        : rect.bottom + margin,
  };
}

export function DecisionButton({ card, disabled, onClick, children }) {
  const [preview, setPreview] = useState(null);
  const open = !!(preview && card && !disabled);
  useEffect(() => {
    if (!open) return;
    const close = () => setPreview(null);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onPointerEnter={(event) => {
          if (card && event.pointerType !== "touch")
            setPreview(cardPreviewPosition(event.currentTarget));
        }}
        onPointerLeave={() => setPreview(null)}
        onFocus={(event) => {
          if (card && event.currentTarget.matches(":focus-visible"))
            setPreview(cardPreviewPosition(event.currentTarget));
        }}
        onBlur={() => setPreview(null)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setPreview(null);
        }}
        onClick={() => {
          setPreview(null);
          onClick();
        }}
      >
        {children}
      </button>
      {open &&
        createPortal(
          <div
            className="game-decision-card-preview gc-surface"
            style={preview}
            inert
          >
            <GameCard card={card} kind="tactics" />
          </div>,
          document.body,
        )}
    </>
  );
}

function objectiveStatus(objective, fighters) {
  const parts = [];
  if (objective.role === "zone") parts.push("Zone");
  if (objective.controller)
    parts.push("Controlled by " + String(objective.controller).toUpperCase());
  if (objective.exhausted) parts.push("Exhausted");
  if (objective.damage > 0)
    parts.push("Inactive (" + objective.damage + " damage)");
  if (objective.holder) {
    const holder = fighters?.find((f) => f.id === objective.holder);
    parts.push("Held by " + (holder?.name || objective.holder));
  }
  return parts.join(" · ");
}

export function MissionDetails({ catalog, state }) {
  const cards = [
    ...new Set([
      ...Object.values(state.mission || {}),
      ...(state.offers || []),
    ]),
  ];
  if (!cards.length) return null;
  return (
    <section className="game-details">
      <h3>Mission</h3>
      {cards.map((id) => {
        const card = catalog.crises?.[id];
        if (!card) return null;
        const kind = card.type === "Secure" ? "secure" : "extract";
        const isActive = state.mission?.[kind] === id;
        const objectives = isActive
          ? (state.objectives || []).filter((o) =>
              kind === "secure"
                ? o.role === "secure" || o.role === "zone"
                : o.role === "extract",
            )
          : [];
        const statusRows = objectives
          .map((o, index) => ({
            id: o.id || kind + ":" + index,
            label: (o.name || card.name) + (objectives.length > 1 ? " #" + (index + 1) : ""),
            status: objectiveStatus(o, state.fighters),
          }))
          .filter((row) => row.status);
        const paragraphs = (card.paragraphs || []).filter(
          (paragraph) => paragraph && paragraph !== ".",
        );
        return (
          <details key={id}>
            <summary>
              {card.type} · {card.name} · {card.threatLevel} Threat
            </summary>
            {card.setupDescription && <p>{title(card.setupDescription)}</p>}
            {card.scoringDescription && (
              <p>
                <strong>Scoring.</strong> {title(card.scoringDescription)}
              </p>
            )}
            {paragraphs.map((paragraph, index) => (
              <p key={index}>{title(paragraph)}</p>
            ))}
            {card.body && <p>{title(card.body)}</p>}
            {statusRows.length > 0 && (
              <ul>
                {statusRows.map((row) => (
                  <li key={row.id}>
                    <strong>{row.label}:</strong> {row.status}
                  </li>
                ))}
              </ul>
            )}
          </details>
        );
      })}
    </section>
  );
}

export function ActionFeed({ state }) {
  const active = state.fighters.find((f) => f.id === state.active);
  const log = state.log.slice(-10).reverse();
  const pending = state.pendingAttack;
  const pendingTarget = state.fighters.find((f) => f.id === pending?.target);
  return (
    <section className="game-details">
      <h3>Activity</h3>
      <div role="status" aria-live="polite" aria-atomic="true">
        {state.phase === "finished" ? (
          <p>
            {state.winner && state.finishReason !== "stopped"
              ? "Player " + (state.winner === "p1" ? 1 : 2) + " Wins"
              : "Match ended early"}
          </p>
        ) : (
          <p>
            {active && (
              <strong>
                {active.side.toUpperCase()} · {active.name}.{" "}
              </strong>
            )}
            {state.botPaused &&
            state.awaitingSide &&
            state.controllers?.[state.awaitingSide] === "bot"
              ? "Bot (" + state.awaitingSide.toUpperCase() + ") is paused."
              : state.botThinking
                ? "Bot (" + state.botThinking.toUpperCase() + ") is thinking…"
                : pendingTarget
                  ? pendingTarget.name + " is reacting to an attack."
                  : state.drops?.length && !state.effects?.length
                    ? "Waiting to place a dropped token."
                    : state.effects?.length
                      ? "Waiting on an attack effect decision."
                      : active
                        ? "Actions left: " + state.actionsLeft + "."
                        : state.awaitingSide
                          ? "Waiting on " +
                            state.awaitingSide.toUpperCase() +
                            "."
                          : "Both players are making a choice."}
          </p>
        )}
        {log[0] && (
          <p>
            {log[0].side && log[0].side.toUpperCase() + " · "}
            {log[0].text}
          </p>
        )}
      </div>
      <DiceLog state={state} />
      <details>
        <summary>Recent Events</summary>
        <ol className="game-log">
          {log.map((entry, i) => (
            <li key={i}>
              {entry.side && entry.side.toUpperCase() + " · "}
              {entry.text}
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}

function DiceLog({ state }) {
  const history = state.log
    .map((entry, index) => {
      const pools =
        entry.rolls ||
        (entry.rolled
          ? [
              {
                label: "Attack",
                faces: entry.rolled,
                successes: entry.rollSummary?.attackHits,
              },
              {
                label: "Defense",
                faces: entry.defense,
                successes: entry.rollSummary?.defenseHits,
              },
            ]
          : Object.entries(entry.dice || {}).map(([side, faces]) => ({
              label: side.toUpperCase(),
              faces,
            })));
      return { entry, index, pools };
    })
    .filter(({ pools }) => pools.length)
    .reverse();
  const pending = state.effects?.[0]?.resume;
  const currentAttack = pending?.rolls?.rolled || pending?.initial;
  const currentPools = currentAttack
    ? [
        {
          label: "Attack",
          faces: currentAttack,
          successes: state.attackRoll?.attackHits,
        },
        {
          label: "Defense",
          faces: pending.rolls?.defense,
          successes: state.attackRoll?.defenseHits,
        },
      ]
    : [];

  return (
    <section className="game-dice-log" aria-label="Dice Rolls">
      <h3>Dice Rolls</h3>
      {currentPools.length > 0 && (
        <div className="game-dice-log-entry">
          <strong>Current Attack</strong>
          <LoggedDice pools={currentPools} />
          <AttackDamage incoming={state.attackRoll?.incoming} />
        </div>
      )}
      {history.length > 0 ? (
        <ol
          className="game-dice-log-list"
          tabIndex={0}
          aria-label="Roll History"
        >
          {history.map(({ entry, index, pools }) => (
            <li key={index} className="game-dice-log-entry">
              <small>
                {entry.round ? "Round " + entry.round : "Setup"}
                {entry.side && " · " + entry.side.toUpperCase()}
              </small>
              <strong>
                {entry.dealt == null
                  ? entry.text
                  : entry.text.replace(/ · \d+ damage$/, "")}
              </strong>
              <LoggedDice pools={pools} />
              <AttackDamage
                incoming={entry.rollSummary?.incoming}
                dealt={entry.dealt}
              />
            </li>
          ))}
        </ol>
      ) : (
        !currentPools.length && <p>No rolls yet.</p>
      )}
    </section>
  );
}

function AttackDamage({ incoming, dealt }) {
  if (incoming == null && dealt == null) return null;
  return (
    <div className="game-damage-total">
      {dealt != null && <strong>Dealt {dealt} damage</strong>}
      {incoming != null && incoming !== dealt && (
        <span>Damage from dice · {incoming}</span>
      )}
    </div>
  );
}

function dicePoolLabel(label, successes) {
  return successes == null ? label : `${label} · ${successes} successes`;
}

function LoggedDice({ pools }) {
  return (
    <div className="game-dice-line">
      {pools
        .filter(({ faces }) => faces?.length)
        .map(({ label, faces, successes }) => (
          <div key={label} role="group" aria-label={label}>
            <strong>{dicePoolLabel(label, successes)}</strong>
            {faces.map((value, index) => (
              <GameDie key={index} value={value} />
            ))}
          </div>
        ))}
    </div>
  );
}

export function InteractMenu({ interacts, disabled, onCommand }) {
  const [id, setId] = useState("");
  const [target, setTarget] = useState("");
  if (!interacts?.length) return null;
  const objective = current(interacts, id);
  if (!objective) return null;
  const recipient = objective.targets && current(objective.targets, target);
  const labelCounts = interacts.reduce((counts, item) => {
    counts[item.label] = (counts[item.label] || 0) + 1;
    return counts;
  }, {});
  const seenLabels = {};
  const costLabel =
    objective.cost === 0
      ? "Free"
      : (objective.cost ?? 1) + " Power";
  const hint =
    objective.kind === "control"
      ? "Roll dice to take control of this secure objective."
      : objective.kind === "source"
        ? "Search this source token to claim an objective token and flip it Exhausted."
        : null;
  return (
    <fieldset className="game-options">
      <legend>Interact · {costLabel}</legend>
      <label>
        Target{" "}
        <select
          value={objective.value}
          onChange={(event) => setId(event.target.value)}
        >
          {interacts.map((o) => {
            seenLabels[o.label] = (seenLabels[o.label] || 0) + 1;
            const suffix =
              labelCounts[o.label] > 1 ? " #" + seenLabels[o.label] : "";
            return (
              <option key={o.value} value={o.value}>
                {o.label + suffix}
              </option>
            );
          })}
        </select>
      </label>
      {hint && <p>{hint}</p>}
      {recipient && (
        <label>
          Heal{" "}
          <select
            value={recipient.value}
            onChange={(event) => setTarget(event.target.value)}
          >
            {objective.targets.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        type="button"
        disabled={disabled}
        onClick={() =>
          onCommand({
            type: "interact",
            value: objective.value,
            target: recipient?.value,
          })
        }
      >
        Interact
      </button>
    </fieldset>
  );
}

export function VolleyMenu({ action, disabled, onCommand }) {
  const [sample, setSample] = useState(false);
  const choosingOrder = action.options.length > 1;
  return (
    <fieldset className="game-options">
      <legend>{choosingOrder ? "Target Order" : "Single-Target Attack"}</legend>
      {action.sampleBoost && (
        <label>
          <input
            type="checkbox"
            checked={sample}
            onChange={(event) => setSample(event.target.checked)}
          />{" "}
          Spend Genetic Sample
        </label>
      )}
      {action.options.map((option) => (
        <button
          key={option.value}
          disabled={disabled}
          onClick={() =>
            onCommand({
              type: "volley-target",
              value: option.value,
              sample: action.sampleBoost && sample,
            })
          }
        >
          {choosingOrder ? option.label : "Attack · " + option.label}
        </button>
      ))}
    </fieldset>
  );
}

export function GameDie({ value }) {
  return (
    <span
      className="game-die-face"
      role="img"
      aria-label={value}
      title={value}
      data-face={value}
    >
      {value !== "blank" && (
        <img src={"assets/card-icons/" + value + ".png"} alt="" />
      )}
    </span>
  );
}

export function DiceMenu({ action, rolls, summary, disabled, onCommand }) {
  const [indices, setIndices] = useState([]);
  const [face, setFace] = useState("critical");
  const [amount, setAmount] = useState(1);
  const selected = indices
    .filter((index) => action.eligible?.includes(index))
    .slice(0, action.max);
  const selectionRole = action.role || "rolled";
  const defenseReroll = action.id === "defense-power";
  return (
    <fieldset className="game-options game-dice-prompt">
      <legend>{action.label}</legend>
      <p>
        {action.kind === "reduce"
          ? "Reduce incoming damage."
          : defenseReroll
            ? "This superpower can be used once per attack. Select all dice to reroll at once."
            : "Select dice for the effect."}
        {action.cost > 0 && " · " + action.cost + " Power"}
        {action.variable && " · 1 Power per die"}
      </p>
      {[
        ["rolled", "Attack", summary?.attackHits],
        ["defense", "Defense", summary?.defenseHits],
      ].map(([role, label, successes]) => {
        const selectable = action.kind !== "reduce" && role === selectionRole;
        const dice = selectable ? action.dice : rolls?.[role];
        if (!dice?.length) return null;
        return (
          <div
            key={role}
            className="game-dice-pool"
            role="group"
            aria-label={label}
          >
            <strong>{dicePoolLabel(label, successes)}</strong>
            <div className="game-dice-faces">
              {dice.map((value, index) =>
                selectable ? (
                  <label key={index} className="game-die-pick">
                    <input
                      type="checkbox"
                      aria-label={value + " · die " + (index + 1)}
                      checked={selected.includes(index)}
                      disabled={
                        disabled ||
                        !action.eligible.includes(index) ||
                        (selected.length >= action.max &&
                          !selected.includes(index))
                      }
                      onChange={(event) =>
                        setIndices(
                          event.target.checked
                            ? [...selected, index]
                            : selected.filter((i) => i !== index),
                        )
                      }
                    />
                    <GameDie value={value} />
                  </label>
                ) : (
                  <GameDie key={index} value={value} />
                ),
              )}
            </div>
          </div>
        );
      })}
      <AttackDamage incoming={summary?.incoming} />
      {action.kind === "reduce" && (
        <label>
          Reduce damage by
          <input
            type="number"
            min="1"
            max={action.max}
            value={amount}
            onChange={(event) => setAmount(Number(event.target.value))}
          />
        </label>
      )}
      {action.kind === "change" && (
        <label>
          New face
          <select
            value={face}
            onChange={(event) => setFace(event.target.value)}
          >
            {["critical", "wild", "hit", "block", "failure", "blank"].map(
              (name) => (
                <option key={name}>{name}</option>
              ),
            )}
          </select>
        </label>
      )}
      <button
        disabled={disabled || (action.kind !== "reduce" && !selected.length)}
        onClick={() =>
          onCommand({ type: "modify-dice", indices: selected, face, amount })
        }
      >
        {defenseReroll ? "Reroll Selected" : "Apply"}
      </button>
    </fieldset>
  );
}
