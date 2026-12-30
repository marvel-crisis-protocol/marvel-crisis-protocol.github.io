import React, { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react-lite";
import { library, ui } from "./stores/index.js";
import { Board } from "./game-battlefield.jsx";
import { FighterPanel, GameTabs, Scoreboard, TeamStrip } from "./game-hud.jsx";
import { useGameFeedback } from "./game-feedback.js";
import { GameTactics } from "./game-tactics.jsx";
import { request as gameRequest } from "./game-client.js";
import { evaluateRosterForGame } from "./game-roster-check.js";
import {
  ActionFeed,
  DecisionButton,
  DiceMenu,
  GameDie,
  InteractMenu,
  MissionDetails,
  VolleyMenu,
} from "./game-details.jsx";

const sides = ["p1", "p2"];
const fallbackBotPolicies = [
  {
    id: "greedy",
    label: "Fast (Greedy)",
    description: "Instant 1-step evaluation",
  },
  {
    id: "scripted",
    label: "Tactical (Scripted)",
    description: "Objective & combat heuristics",
  },
  {
    id: "search",
    label: "Strong (Search)",
    description: "Monte Carlo rollout search",
  },
  {
    id: "search-long",
    label: "Master (Deep Search)",
    description: "2-exchange rollout search",
  },
];
const botPaces = [
  { value: 150, label: "Fast (150ms)" },
  { value: 450, label: "Normal (450ms)" },
  { value: 900, label: "Slow (900ms)" },
];
const shortName = (name = "") => String(name).split(" · ")[0];
const hasBotSide = (state) =>
  sides.some((p) => state?.controllers?.[p] === "bot");
function canBotAct(state) {
  if (!state || state.phase === "finished" || !hasBotSide(state)) return false;
  if (state.botThinking) return true;
  if (state.awaitingSide)
    return state.controllers?.[state.awaitingSide] === "bot";
  return sides.some(
    (p) => state.controllers?.[p] === "bot" && !state.committed?.[p],
  );
}
const isBotActive = (state) => !state?.botPaused && canBotAct(state);
function sameStateSnapshot(current, next) {
  if (!current || !next) return current === next;
  return (
    current.id === next.id &&
    current.revision === next.revision &&
    current.perspective === next.perspective &&
    current.botThinking === next.botThinking &&
    current.botPaused === next.botPaused &&
    current.botError === next.botError &&
    current.botDelayMs === next.botDelayMs &&
    current.controllers?.p1 === next.controllers?.p1 &&
    current.controllers?.p2 === next.controllers?.p2 &&
    current.bots?.p1 === next.bots?.p1 &&
    current.bots?.p2 === next.bots?.p2
  );
}
const attackRange = (card, option) => {
  const raw = option?.range ?? String(card?.range || "").replace(/^[AB]/, "");
  const value = Number(raw);
  return Number.isFinite(value) ? value : 0;
};
const tacticAffiliation = (card) =>
  typeof card?.affiliation === "string"
    ? card.affiliation
    : card?.affiliation?.name || "";
const phases = {
  priority: "Priority Roll",
  "crisis-type": "Choose Crisis Type",
  "first-crisis": "Choose First Crisis",
  "second-crisis": "Choose Second Crisis",
  threat: "Threat Level",
  edge: "Choose Deployment Edge",
  squad: "Build Squads",
  deployment: "Deployment",
  leadership: "Choose Leadership",
  "round-priority": "Round 1 Priority",
  activation: "Activation",
  finished: "Match Finished",
};
const decisionLabels = {
  "modify-dice": "Modify Dice",
  "choose-condition": "Choose Condition",
  "granted-attack": "Choose Attack",
  "bonus-attack": "Choose Bonus Attack",
  "granted-move": "Move Character",
  "bonus-move": "Bonus Move",
  "grunt-deploy": "Deploy Character",
  "throw-terrain": "Throw Terrain",
  transform: "Transform Character",
  "spawn-drones": "Place Drones",
  "place-construct": "Place Metal Construct",
  "move-reaction": "Reaction Before Move",
  "strike-order": "Dash & Velocity Order",
  "magnetic-crush": "Choose Terrain · Magnetic Crush",
  "from-the-ruins": "Choose Power Recipient · From the Ruins",
  "xavier-school": "Choose Power Recipient · Xavier's School",
  frenzy: "Frenzy · Advance & Adamantium Slash",
  "phase-tactic": "Play Tactic",
};

function matchStatus(state) {
  if (!state) return "Match Setup";
  const { phase, awaitingSide, decisionSide, active, pendingAttack } = state;
  if (phase === "finished") {
    if (state.winner && state.finishReason !== "stopped") {
      return "Player " + (state.winner === "p1" ? 1 : 2) + " Wins";
    }
    return phases.finished;
  }

  const effect = state.effects?.[0];
  let activity = phases[phase];
  if (pendingAttack) activity = "Attack Reaction";
  else if (effect) {
    activity =
      decisionLabels[effect.type] ||
      (effect.type === "displace" ? "Move Character" : "Choose Effect");
  } else if (state.drops?.length) activity = "Place Token";
  else if (state.volley) activity = "Choose Target";
  else if (phase === "activation") {
    const fighter = state.fighters.find((item) => item.id === active);
    activity = fighter ? "Activation: " + fighter.name : "Choose Character";
  }

  if (state.botPaused && canBotAct(state)) return "Bot Paused · " + activity;
  if (state.botThinking) {
    return "Bot (" + state.botThinking.toUpperCase() + ") · Thinking…";
  }
  if (!awaitingSide) {
    return canBotAct(state) ? "Bot · " + activity : activity;
  }
  if (state.controllers?.[awaitingSide] === "bot") {
    return "Bot (" + awaitingSide.toUpperCase() + ") · " + activity;
  }
  const player = awaitingSide === "p1" ? 1 : 2;
  const prefix =
    phase !== "activation"
      ? "Player " + player
      : awaitingSide === decisionSide
        ? "Player " + player + " Turn"
        : "Player " + player + " Decision";
  return prefix + " · " + activity;
}

function turnBadgeText(state) {
  if (!state) return "";
  if (state.phase === "finished") return "Match Closed";
  if (state.botPaused && canBotAct(state)) return "Bot Paused";
  if (state.botThinking) {
    return "Bot (" + state.botThinking.toUpperCase() + ") · Thinking…";
  }
  if (state.awaitingSide) {
    const tag = state.awaitingSide.toUpperCase();
    if (state.controllers?.[state.awaitingSide] === "bot") {
      return "Bot (" + tag + ") Turn";
    }
    if (
      state.phase === "activation" &&
      state.decisionSide &&
      state.awaitingSide !== state.decisionSide
    ) {
      return tag + " Decision";
    }
    return tag + " Turn";
  }
  return "Both Players";
}

const labels = {
  roll: "Roll Dice",
  advance: "Advance",
  climb: "Climb",
  undo: "Undo Action",
  end: "End Activation",
  pass: "Pass",
  shake: "Shake Condition",
  secure: "Secure",
  extract: "Extraction",
  north: "North",
  south: "South",
  east: "East",
  west: "West",
};
const request = gameRequest;

function MatchFinishedBanner({ state, disabled, onRematch }) {
  const stopped = state.finishReason === "stopped" || !state.winner;
  const winnerRoster = state.winner
    ? shortName(state.rosters?.[state.winner]?.name || state.winner.toUpperCase())
    : "";
  const headline = stopped
    ? "Match Ended Early"
    : "Player " + (state.winner === "p1" ? 1 : 2) + " Wins · " + winnerRoster;
  const p1Score = state.score?.p1 ?? 0;
  const p2Score = state.score?.p2 ?? 0;
  const roundsText = state.round
    ? state.round + (state.round === 1 ? " Round" : " Rounds")
    : "Ended in Setup";
  return (
    <section
      className="game-finished-banner"
      aria-label="Match Result"
      data-winner={stopped ? undefined : state.winner}
    >
      <div className="game-finished-copy">
        <span className="game-eyebrow">MATCH FINISHED</span>
        <h2>{headline}</h2>
        <div className="game-finished-meta">
          <span
            className="game-finished-score"
            aria-label={`Final score Player 1 ${p1Score}, Player 2 ${p2Score}`}
          >
            <strong className="p1">P1 {p1Score}</strong>
            <span aria-hidden="true">–</span>
            <strong className="p2">{p2Score} P2</strong>
          </span>
          <span className="game-finished-rounds">{roundsText}</span>
        </div>
      </div>
      <div className="game-finished-actions">
        <button
          type="button"
          className="game-primary"
          disabled={disabled}
          onClick={onRematch}
        >
          Rematch
        </button>
      </div>
    </section>
  );
}

function RosterSetup({
  catalog,
  records,
  botPolicies,
  disabled,
  pendingRosterId,
  onConsumePendingRoster,
  onStart,
}) {
  const defaultP1 = catalog.presets.some((r) => r.id === "avengers")
    ? "avengers"
    : catalog.presets[0]?.id || "";
  const defaultP2 = catalog.presets.some((r) => r.id === "cabal")
    ? "cabal"
    : catalog.presets[1]?.id || defaultP1;
  const defaultPolicy = botPolicies.some((p) => p.id === "search")
    ? "search"
    : botPolicies[0]?.id || "search";
  const [selected, setSelected] = useState({ p1: defaultP1, p2: defaultP2 });
  const [control, setControl] = useState({
    p1: "human",
    p2: "bot:" + defaultPolicy,
  });
  const [botDelayMs, setBotDelayMs] = useState(450);
  const savedRecords = Array.isArray(records) ? records : [];
  const evaluated = savedRecords.map((roster) => ({
    roster,
    check: evaluateRosterForGame(roster, catalog),
  }));
  const available = evaluated
    .filter((entry) => entry.check.playable)
    .map((entry) => entry.roster);
  const unavailable = evaluated.filter((entry) => !entry.check.playable);
  useEffect(() => {
    if (!pendingRosterId) return;
    if (available.some((r) => r.id === pendingRosterId)) {
      setSelected((current) => ({ ...current, p1: "saved:" + pendingRosterId }));
    }
    onConsumePendingRoster?.();
  }, [pendingRosterId, available.map((r) => r.id).join("|")]);
  const effectiveSelected = {
    p1:
      selected.p1.startsWith("saved:") &&
      !available.some((r) => "saved:" + r.id === selected.p1)
        ? defaultP1
        : selected.p1,
    p2:
      selected.p2.startsWith("saved:") &&
      !available.some((r) => "saved:" + r.id === selected.p2)
        ? defaultP2
        : selected.p2,
  };
  const isBotControl = (value) => value.startsWith("bot:");
  const anyBot = isBotControl(control.p1) || isBotControl(control.p2);
  const modePreset =
    !isBotControl(control.p1) && isBotControl(control.p2)
      ? "hvb"
      : !isBotControl(control.p1) && !isBotControl(control.p2)
        ? "hvh"
        : isBotControl(control.p1) && isBotControl(control.p2)
          ? "bvb"
          : "custom";

  function handleStart() {
    const controllers = {
      p1: isBotControl(control.p1) ? "bot" : "browser",
      p2: isBotControl(control.p2) ? "bot" : "browser",
    };
    const bots = {
      p1: isBotControl(control.p1) ? control.p1.slice(4) : null,
      p2: isBotControl(control.p2) ? control.p2.slice(4) : null,
    };
    const rosters = Object.fromEntries(
      sides.map((p) => [
        p,
        available.find((r) => "saved:" + r.id === effectiveSelected[p]) ||
          effectiveSelected[p],
      ]),
    );
    onStart({
      ...rosters,
      controllers,
      bots,
      botDelayMs,
    });
  }

  return (
    <section className="game-setup-card" aria-label="Match Setup">
      <div className="game-setup-head">
        <div>
          <span className="game-eyebrow">NEW MATCH</span>
          <h2>Configure Matchup</h2>
        </div>
        <div
          className="game-action-chips"
          role="group"
          aria-label="Match Mode Presets"
        >
          <button
            type="button"
            aria-pressed={modePreset === "hvb"}
            onClick={() =>
              setControl({
                p1: "human",
                p2: isBotControl(control.p2)
                  ? control.p2
                  : "bot:" + defaultPolicy,
              })
            }
          >
            Human vs Bot
          </button>
          <button
            type="button"
            aria-pressed={modePreset === "hvh"}
            onClick={() => setControl({ p1: "human", p2: "human" })}
          >
            Local 2-Player
          </button>
          <button
            type="button"
            aria-pressed={modePreset === "bvb"}
            onClick={() =>
              setControl({
                p1: isBotControl(control.p1)
                  ? control.p1
                  : "bot:" + defaultPolicy,
                p2: isBotControl(control.p2)
                  ? control.p2
                  : "bot:" + defaultPolicy,
              })
            }
          >
            Watch Bot vs Bot
          </button>
        </div>
      </div>

      <div className="game-setup-grid">
        {sides.map((p) => {
          const playerLabel = p === "p1" ? "Player 1" : "Player 2";
          const policyId = isBotControl(control[p]) ? control[p].slice(4) : "";
          const policy = policyId
            ? botPolicies.find((item) => item.id === policyId)
            : null;
          return (
            <div key={p} className={"game-setup-side " + p}>
              <div className="game-setup-side-head">
                <span className={"game-side-tag " + p}>{p.toUpperCase()}</span>
                <strong>{playerLabel}</strong>
              </div>
              <label className="game-setup-field">
                <span>Roster</span>
                <select
                  aria-label={playerLabel + " Roster"}
                  value={effectiveSelected[p]}
                  onChange={(event) =>
                    setSelected({ ...selected, [p]: event.target.value })
                  }
                >
                  {evaluated.length > 0 ? (
                    <>
                      <optgroup label="Presets">
                        {catalog.presets.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="04 Rosters">
                        {evaluated.map(({ roster: r, check }) => (
                          <option
                            key={r.id}
                            value={"saved:" + r.id}
                            disabled={!check.playable}
                          >
                            {check.playable
                              ? r.name
                              : `${r.name} (Unavailable — ${check.summary})`}
                          </option>
                        ))}
                      </optgroup>
                    </>
                  ) : (
                    catalog.presets.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))
                  )}
                </select>
              </label>
              <label className="game-setup-field">
                <span>Player Control</span>
                <select
                  aria-label={playerLabel + " Control"}
                  value={control[p]}
                  onChange={(event) =>
                    setControl({ ...control, [p]: event.target.value })
                  }
                >
                  <option value="human">Human</option>
                  {botPolicies.map((item) => (
                    <option key={item.id} value={"bot:" + item.id}>
                      Bot: {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <p className="game-setup-hint">
                {policy ? policy.description : "Controlled in browser"}
              </p>
            </div>
          );
        })}
      </div>

      {unavailable.length > 0 && (
        <details className="game-setup-unavailable">
          <summary>
            04 Rosters: {available.length} available, {unavailable.length}{" "}
            unavailable
          </summary>
          <ul>
            {unavailable.map(({ roster: r, check }) => (
              <li key={r.id}>
                <strong>{r.name}</strong> — Unavailable ({check.summary})
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="game-setup-footer">
        {anyBot ? (
          <label className="game-setup-pace">
            <span>Bot Pace</span>
            <select
              aria-label="Bot Pace"
              value={botDelayMs}
              onChange={(event) => setBotDelayMs(Number(event.target.value))}
            >
              {botPaces.map((pace) => (
                <option key={pace.value} value={pace.value}>
                  {pace.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="game-setup-hint">
            Switch sides anytime from the scoreboard.
          </p>
        )}
        <button
          type="button"
          className="game-primary"
          disabled={disabled}
          onClick={handleStart}
        >
          Start Match
        </button>
      </div>
    </section>
  );
}

function SquadForm({ roster, catalog, maximum, onSubmit }) {
  const [characters, setCharacters] = useState([]);
  const [tactics, setTactics] = useState([]);
  const [affiliation, setAffiliation] = useState("");
  const toggle = (ids, id) =>
    ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id];
  const threat = characters.reduce(
    (sum, slug) => sum + (catalog.characters?.[slug]?.threatLevel || 0),
    0,
  );
  const affiliations = [
    ...new Set(
      characters.flatMap((id) =>
        (catalog.characters?.[id]?.affiliations || []).map((a) => a.name),
      ),
    ),
  ].filter(
    (name) =>
      characters.filter((id) =>
        (catalog.characters?.[id]?.affiliations || []).some(
          (a) => a.name === name,
        ),
      ).length *
        2 >
      characters.length,
  );
  const selectedAffiliation = affiliations.includes(affiliation)
    ? affiliation
    : "";
  const visibleTactics = (roster?.tactics || []).filter((id) => {
    const card = catalog.tactics?.[id];
    if (!card) return false;
    const cardAffiliation = tacticAffiliation(card);
    return !cardAffiliation || cardAffiliation === selectedAffiliation;
  });
  const selectedTactics = tactics.filter((id) => visibleTactics.includes(id));
  return (
    <div className="game-squad">
      <fieldset>
        <legend>
          Characters · {threat}/{maximum} Threat
        </legend>
        {(roster?.characters || []).map((id) => {
          const card = catalog.characters?.[id];
          if (!card) return null;
          const picked = characters.includes(id);
          const duplicate = characters.some((slug) => {
            const pickedCard = catalog.characters?.[slug];
            return (
              pickedCard &&
              ((card.alterEgo && pickedCard.alterEgo === card.alterEgo) ||
                (pickedCard.peerless && card.peerless))
            );
          });
          return (
            <label key={id}>
              <input
                type="checkbox"
                checked={picked}
                disabled={
                  !picked && (threat + card.threatLevel > maximum || duplicate)
                }
                onChange={() => setCharacters(toggle(characters, id))}
              />
              {card.name} · {card.threatLevel}
            </label>
          );
        })}
      </fieldset>
      <fieldset>
        <legend>Affiliation & Tactics · {selectedTactics.length}/5</legend>
        <select
          aria-label="Affiliation"
          value={selectedAffiliation}
          onChange={(event) => setAffiliation(event.target.value)}
        >
          <option value="">Unaffiliated</option>
          {affiliations.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        {visibleTactics.map((id) => {
          const card = catalog.tactics?.[id];
          if (!card) return null;
          return (
            <label key={id}>
              <input
                type="checkbox"
                checked={selectedTactics.includes(id)}
                disabled={
                  !selectedTactics.includes(id) && selectedTactics.length === 5
                }
                onChange={() => setTactics(toggle(selectedTactics, id))}
              />
              {card.name}
            </label>
          );
        })}
      </fieldset>
      <button
        disabled={!characters.length}
        onClick={() =>
          onSubmit({
            type: "squad",
            characters,
            tactics: selectedTactics,
            affiliation: selectedAffiliation,
          })
        }
      >
        Confirm Selection
      </button>
    </div>
  );
}

function GamePanel({ records, pendingRosterId, onConsumePendingRoster }) {
  const undoButton = useRef(null);
  const matchMenu = useRef(null);
  const [catalog, setCatalog] = useState(null);
  const [side, setSide] = useState("p1");
  const [state, setState] = useState(null);
  const [lastMatchConfig, setLastMatchConfig] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState("");
  const [inspected, setInspected] = useState("");
  const [aim, setAim] = useState(null);
  const [rangePreview, setRangePreview] = useState(null);
  const [chosenPower, setChosenPower] = useState(null);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [moveMode, setMoveMode] = useState("advance");
  const [tab, setTab] = useState("fighter");
  const [damageType, setDamageType] = useState("");
  const [payer, setPayer] = useState("");
  const [powerSpend, setPowerSpend] = useState("");
  const [boost, setBoost] = useState("");
  const [flares, setFlares] = useState("");
  const [decree, setDecree] = useState(false);
  const feedback = useGameFeedback(state);
  useEffect(() => {
    function onUndoShortcut(event) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.ctrlKey === event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        (event.code !== "KeyZ" &&
          !["z", "\u001a"].includes(event.key.toLowerCase()))
      )
        return;
      const button = undoButton.current;
      const target = event.target;
      if (
        !button ||
        button.disabled ||
        target.isContentEditable ||
        target.closest?.("input, textarea, select") ||
        document.querySelector("dialog[open]")
      )
        return;
      event.preventDefault();
      button.click();
    }
    window.addEventListener("keydown", onUndoShortcut, true);
    return () => window.removeEventListener("keydown", onUndoShortcut, true);
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    request("catalog", null, abort.signal)
      .then(setCatalog)
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      });
    return () => abort.abort();
  }, []);
  useEffect(() => {
    if (!catalog) return;
    const abort = new AbortController();
    let timer;
    async function poll() {
      let nextDelay = 700;
      try {
        const next = await request("state?side=" + side, null, abort.signal);
        if (!abort.signal.aborted) {
          setState((current) => {
            if (!next) return next;
            if (current?.id === next.id && current.revision > next.revision)
              return current;
            if (sameStateSnapshot(current, next)) return current;
            return next;
          });
          if (isBotActive(next)) nextDelay = 350;
        }
      } catch (e) {
        if (!abort.signal.aborted) setError(e.message);
      }
      if (!abort.signal.aborted) timer = setTimeout(poll, nextDelay);
    }
    poll();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [catalog, side]);

  async function mutate(route, payload) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await request(route, payload);
      setState(next);
      setChosenPower(null);
      setAim(null);
      setConfirmFinish(false);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const command = (action) =>
    mutate("command", {
      side,
      action,
      source: "browser",
      revision: state.revision,
    });
  const botPolicies = catalog?.botPolicies?.length
    ? catalog.botPolicies
    : fallbackBotPolicies;
  const hasBot = hasBotSide(state);
  const botCanAct = canBotAct(state);
  const closeMatchMenu = () => {
    if (matchMenu.current) matchMenu.current.open = false;
    setConfirmFinish(false);
  };
  const updateBot = (patch) =>
    mutate("bot", {
      id: state.id,
      perspective: side,
      ...patch,
    });
  const startMatch = (config) => {
    setLastMatchConfig(config);
    const nextSide =
      config.controllers?.p1 !== "browser" &&
      config.controllers?.p2 === "browser"
        ? "p2"
        : "p1";
    setSide(nextSide);
    setSelected("");
    setInspected("");
    clearSelection();
    mutate("new", { ...config, replace: state?.id });
  };
  const handleRematch = () => {
    if (lastMatchConfig) {
      startMatch(lastMatchConfig);
      return;
    }
    if (!state || !catalog) return;
    const resolveRoster = (p) => {
      const roster = state.rosters?.[p];
      if (!roster) return p === "p1" ? "avengers" : "cabal";
      const preset = catalog.presets.find(
        (item) => item.id === roster.id || item.name === roster.name,
      );
      return preset ? preset.id : roster;
    };
    const controllers = {
      p1: state.controllers?.p1 === "bot" ? "bot" : "browser",
      p2: state.controllers?.p2 === "bot" ? "bot" : "browser",
    };
    const bots = {
      p1: controllers.p1 === "bot" ? state.bots?.p1 || "search" : null,
      p2: controllers.p2 === "bot" ? state.bots?.p2 || "search" : null,
    };
    startMatch({
      p1: resolveRoster("p1"),
      p2: resolveRoster("p2"),
      controllers,
      bots,
      botDelayMs: state.botDelayMs ?? 450,
    });
  };
  const ownActions =
    state?.controllers?.[side] === "browser" ? state.actions[side] || [] : [];
  const deploy = ownActions.find((action) => action.type === "deploy");
  const deployFighter = deploy?.fighters.includes(selected)
    ? selected
    : deploy?.fighters[0];
  const attack = ownActions.find((a) => a.type === "attack");
  const volley = ownActions.find((a) => a.type === "volley-target");
  const modifier = ownActions.find((a) => a.type === "modify-dice");
  const interact = ownActions.find((a) => a.type === "interact");
  const shake = ownActions.find((a) => a.type === "shake");
  const powers = ownActions.find((a) => a.type === "power")?.powers || [];
  const selectedPower =
    chosenPower && chosenPower.fighter === state?.active
      ? powers.find((p) => p.value === chosenPower.value)
      : undefined;
  const fighters = state?.fighters || [];
  const focused =
    fighters.find((f) => f.id === inspected) ||
    fighters.find((f) => f.id === state?.active) ||
    fighters.find((f) => f.side === side);
  const ready = ownActions
    .filter((a) => a.type === "activate")
    .map((a) => a.value);
  const attackOption =
    aim && aim.fighter === state?.active
      ? attack?.attacks.find((item) => item.index === aim.index)
      : undefined;
  const powerTargets = selectedPower?.targets?.filter(
    (target) =>
      !selectedPower.variableCost ||
      !powerSpend ||
      target.minPower <= Number(powerSpend),
  );
  const selectedType = attackOption?.types?.includes(damageType)
    ? damageType
    : attackOption?.types?.[0];
  const attackTargets = attackOption?.targets?.filter(
    (target) => !target.types || target.types.includes(selectedType),
  );
  const targetIds =
    attackTargets?.map((t) => t.value) ||
    powerTargets?.map((t) => t.value) ||
    volley?.options?.map((t) => t.value) ||
    [];
  const currentPayers = attackOption?.payers || selectedPower?.payers || [];
  const currentPayer = currentPayers.some((p) => p.value === payer)
    ? payer
    : undefined;
  const clearSelection = () => {
    setAim(null);
    setChosenPower(null);
    setPayer("");
    setPowerSpend("");
  };
  function inspect(id) {
    setInspected(id);
    setTab("fighter");
    setRangePreview(null);
    if (id !== state.active) clearSelection();
  }
  function chooseAttack(card, option, fighterId) {
    inspect(fighterId);
    clearSelection();
    const rangeText = String(card.range || "");
    setAim({
      ...option,
      name: card.name,
      index: card.index,
      fighter: fighterId,
      shape:
        option?.shape || { A: "area", B: "beam" }[rangeText[0]] || "single",
      range: attackRange(card, option),
      angle: 0,
    });
  }
  function choosePower(value, fighterId) {
    inspect(fighterId);
    clearSelection();
    setChosenPower({ value, fighter: fighterId });
  }
  function activate(id) {
    if (ready.includes(id)) command({ type: "activate", value: id });
  }
  function fire(target, angle) {
    if (!attackOption) return;
    command({
      type: "attack",
      index: attackOption.index,
      target,
      angle,
      damageType: selectedType,
      payer: currentPayer,
      ...(attackOption.boostMax > 0 && boost && { boost: Number(boost) }),
      ...(attackOption.flareMax > 0 && flares && { flares: Number(flares) }),
      ...(attackOption.decree && decree && { decree: true }),
    });
  }
  function hitTarget(id) {
    if (attackOption) {
      if (attackOption.shape === "beam") fire(undefined, aim.angle);
      else fire(attackOption.shape === "single" ? id : undefined);
    } else if (powerTargets?.some((t) => t.value === id)) {
      command({
        type: "power",
        value: selectedPower.value,
        target: id,
        payer: currentPayer,
        ...(selectedPower.variableCost &&
          powerSpend && { amount: Number(powerSpend) }),
      });
    } else if (
      volley?.options.some((t) => t.value === id) &&
      !volley.sampleBoost
    ) {
      command({ type: "volley-target", value: id });
    }
  }
  const tactics = ownActions.find((a) => a.type === "tactic");
  const grantedMove = ownActions.find((a) => a.type === "granted-move");
  const displacement = ownActions.find(
    (a) => a.type === "displace" || a.type === "throw-terrain",
  );
  const positionEffect =
    displacement && ["place", "advance"].includes(displacement.mode)
      ? displacement
      : null;
  const direction = displacement && !positionEffect ? displacement : null;
  const bonusMove = ownActions.some((a) => a.type === "bonus-move");
  const position =
    positionEffect ||
    ownActions.find((a) =>
      [
        "drop-objective",
        "transform",
        "spawn-drones",
        "place-construct",
      ].includes(a.type),
    ) ||
    (grantedMove
      ? { ...grantedMove, moveMode }
      : bonusMove
        ? { type: "bonus-move", speed: "S" }
        : selectedPower &&
          ["advance", "place"].includes(selectedPower.mode) && {
            ...selectedPower,
            payer: currentPayer,
            type: "power",
          });
  const mode =
    aim || selectedPower?.mode === "target"
      ? null
      : position
        ? position.type
        : deploy
          ? "deploy"
          : ownActions.some((a) => a.type === moveMode)
            ? moveMode
            : null;
  const phase = phases[state?.phase];
  const pending = state?.pendingAttack;
  const effect = state?.effects?.[0];
  const latest = state?.log.at(-1);
  const commandButtons = ownActions.flatMap(
    ({ type, value, label, options }) => {
      if (
        [
          "squad",
          "deploy",
          "attack",
          "volley-target",
          "modify-dice",
          "transform",
          "spawn-drones",
          "place-construct",
          "displace",
          "throw-terrain",
          "granted-move",
          "tactic",
          "interact",
          "power",
          "bonus-move",
          "drop-objective",
          "activate",
          "shake",
          "advance",
          "climb",
          "undo",
          "pass",
          "end",
        ].includes(type)
      )
        return [];
      return (options || [{ value, label: label || labels[type] }]).map(
        (opt) => {
          const cardId =
            type === "phase-choice" && effect?.type === "phase-tactic"
              ? effect.card
              : type === "go-get-em"
                ? "go-get-em-tiger"
                : type === "hydra-tactic"
                  ? opt.value
                  : null;
          return (
            <DecisionButton
              key={type + ":" + opt.value}
              card={cardId ? catalog.tactics?.[cardId] : undefined}
              disabled={busy}
              onClick={() => command({ type, value: opt.value })}
            >
              {type === "shake"
                ? "Remove " + opt.label
                : labels[opt.value] || opt.label}
            </DecisionButton>
          );
        },
      );
    },
  );
  const selectable = aim || chosenPower;
  const boardAim =
    (aim && { ...aim, damageType: selectedType }) ||
    (selectedPower?.mode === "target" &&
      Number.isFinite(Number(selectedPower.range)) &&
      Number(selectedPower.range) > 0 && {
        shape: "single",
        range: Number(selectedPower.range),
        fighter: state.active,
      });
  const control = selectable && (
    <div className="game-aim-panel">
      <div>
        <strong>{aim?.name || chosenPower?.value}</strong>
        <button className="game-quiet" onClick={clearSelection}>
          Clear
        </button>
      </div>
      <p>
        {aim
          ? !attackOption
            ? "No valid target available or not enough Power."
            : attackOption.shape === "beam"
              ? "Aim the beam on the battlefield and click to lock direction."
              : "Select a highlighted target on the battlefield."
          : !selectedPower
            ? "This superpower is currently unavailable."
            : position
              ? "Select a highlighted point on the battlefield."
              : selectedPower.effect === "transfer-extract"
                ? "Select a token held by an ally."
                : selectedPower.targets
                  ? "Select a highlighted target."
                  : "Confirm superpower use."}
      </p>
      {attackOption?.types.length > 1 && (
        <div className="game-action-chips" aria-label="Attack Type">
          {attackOption.types.map((type) => (
            <button
              key={type}
              aria-pressed={selectedType === type}
              onClick={() => setDamageType(type)}
            >
              {type}
            </button>
          ))}
        </div>
      )}
      {attackOption?.boostMax > 0 && (
        <label>
          Extra Power{" "}
          <select value={boost} onChange={(e) => setBoost(e.target.value)}>
            <option value="">0</option>
            {Array.from({ length: attackOption.boostMax }, (_, i) => i + 1).map(
              (amount) => (
                <option key={amount} value={amount}>
                  {amount} · +{amount} dice
                </option>
              ),
            )}
          </select>
        </label>
      )}
      {attackOption?.decree && (
        <label>
          <input
            type="checkbox"
            checked={decree}
            onChange={(e) => setDecree(e.target.checked)}
          />{" "}
          Ally bonus: Death‘s Decree / Talons / Ferocity
        </label>
      )}
      {attackOption?.flareMax > 0 && (
        <label>
          Thermokinesis · Flare{" "}
          <select value={flares} onChange={(e) => setFlares(e.target.value)}>
            <option value="">0</option>
            {Array.from({ length: attackOption.flareMax }, (_, i) => i + 1).map(
              (amount) => (
                <option key={amount} value={amount}>
                  {amount} · +{amount} dice
                </option>
              ),
            )}
          </select>
        </label>
      )}
      {currentPayers.length > 0 && (
        <label>
          Paid by{" "}
          <select
            value={currentPayer || ""}
            onChange={(e) => setPayer(e.target.value)}
          >
            <option value="">Active character</option>
            {currentPayers.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {attackOption?.shape === "beam" && (
        <div className="game-action-chips">
          <label>
            Angle{" "}
            <input
              type="number"
              min="0"
              max="359"
              aria-label="Beam angle"
              value={Math.round(aim.angle)}
              onChange={(event) =>
                setAim({ ...aim, angle: Number(event.target.value) })
              }
            />
          </label>
          <button disabled={busy} onClick={() => fire(undefined, aim.angle)}>
            Fire Beam
          </button>
        </div>
      )}
      {attackOption?.shape === "area" && (
        <button disabled={busy} onClick={() => fire()}>
          Fire Area Attack
        </button>
      )}
      {attackOption?.shape === "single" && (
        <div className="game-action-chips" aria-label="Attack targets">
          {(attackTargets || []).map((t) => (
            <button key={t.value} disabled={busy} onClick={() => fire(t.value)}>
              {t.label}
            </button>
          ))}
        </div>
      )}
      {selectedPower?.variableCost && (
        <label>
          Power{" "}
          <select
            value={powerSpend}
            onChange={(event) => setPowerSpend(event.target.value)}
          >
            <option value="">
              {selectedPower.targets
                ? "Minimum for target"
                : 1 + (selectedPower.tax ?? 0) + " Power"}
            </option>
            {Array.from(
              { length: selectedPower.maxPower || 0 },
              (_, i) => i + 1,
            ).map((amount) => (
              <option key={amount} value={amount}>
                {amount + (selectedPower.tax ?? 0)}
              </option>
            ))}
          </select>
        </label>
      )}
      {selectedPower && !position && !selectedPower.targets && (
        <button
          disabled={busy}
          onClick={() =>
            command({
              type: "power",
              value: selectedPower.value,
              payer: currentPayer,
              ...(selectedPower.variableCost &&
                powerSpend && { amount: Number(powerSpend) }),
            })
          }
        >
          Use
        </button>
      )}
      {selectedPower?.targets && (
        <div className="game-action-chips" aria-label="Superpower targets">
          {(powerTargets || []).map((t) => (
            <button
              key={t.value}
              disabled={busy}
              onClick={() => hitTarget(t.value)}
            >
              {t.label}
              {selectedPower.variableCost &&
                !powerSpend &&
                " · " + (t.minPower + (selectedPower.tax ?? 0)) + " Power"}
            </button>
          ))}
        </div>
      )}
    </div>
  );
  const setup =
    state && state.phase !== "activation" && state.phase !== "finished";
  const humanReaction = !!(
    state &&
    state.phase === "activation" &&
    state.controllers?.[side] === "browser" &&
    state.awaitingSide === side &&
    (pending || (state.decisionSide && state.decisionSide !== side))
  );
  const currentBotDelay = state?.botDelayMs ?? 450;
  const paceOptions = botPaces.some((p) => p.value === currentBotDelay)
    ? botPaces
    : [...botPaces, { value: currentBotDelay, label: currentBotDelay + "ms" }];
  return (
    <div className="game-panel">
      <header className="game-titlebar">
        <div>
          <span className="game-eyebrow">MARVEL CRISIS PROTOCOL</span>
          <h1>Game</h1>
          <p
            className="game-match-status"
            role="status"
            data-side={state?.botThinking || state?.awaitingSide}
          >
            {matchStatus(state)}
          </p>
        </div>
        <div className="game-title-tools">
          {state && state.phase !== "finished" && hasBot && (
            <>
              <button
                type="button"
                className="game-bot-pause"
                aria-pressed={!!state.botPaused}
                disabled={busy}
                onClick={() => updateBot({ paused: !state.botPaused })}
              >
                {state.botPaused ? "Resume Bot" : "Pause Bot"}
              </button>
              {state.botPaused && botCanAct && (
                <button
                  type="button"
                  disabled={busy}
                  title="Execute a single bot action"
                  onClick={() => updateBot({ step: true })}
                >
                  Step
                </button>
              )}
            </>
          )}
          <button
            type="button"
            aria-pressed={feedback.sound}
            onClick={feedback.toggleSound}
          >
            Sound {feedback.sound ? "On" : "Off"}
          </button>
          {state && state.phase !== "finished" && (
            <details
              ref={matchMenu}
              className="game-match-menu"
              onToggle={(event) => {
                if (!event.currentTarget.open) setConfirmFinish(false);
              }}
            >
              <summary>Match</summary>
              <div className="game-match-menu-list">
                {state.controllers?.[side] !== "browser" ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      closeMatchMenu();
                      command({ type: "take" });
                    }}
                  >
                    Take Control ({side.toUpperCase()})
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      closeMatchMenu();
                      updateBot({
                        side,
                        mode: "bot",
                        policy: state.bots?.[side] || "search",
                      });
                    }}
                  >
                    Hand to Bot ({side.toUpperCase()})
                  </button>
                )}
                {state.controllers?.[side] === "bot" && (
                  <label className="game-match-menu-field">
                    <span>{side.toUpperCase()} Bot Strength</span>
                    <select
                      aria-label={side.toUpperCase() + " Bot Strength"}
                      disabled={busy}
                      value={state.bots?.[side] || "search"}
                      onChange={(event) =>
                        updateBot({
                          side,
                          mode: "bot",
                          policy: event.target.value,
                        })
                      }
                    >
                      {botPolicies.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {hasBot && (
                  <label className="game-match-menu-field">
                    <span>Bot Pace</span>
                    <select
                      aria-label="Bot Pace"
                      disabled={busy}
                      value={currentBotDelay}
                      onChange={(event) =>
                        updateBot({ delayMs: Number(event.target.value) })
                      }
                    >
                      {paceOptions.map((pace) => (
                        <option key={pace.value} value={pace.value}>
                          {pace.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {confirmFinish ? (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        closeMatchMenu();
                        mutate("finish", { id: state.id });
                      }}
                    >
                      End Without Result
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmFinish(false)}
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => setConfirmFinish(true)}>
                    End Match
                  </button>
                )}
              </div>
            </details>
          )}
        </div>
      </header>
      {(error || state?.botError) && (
        <div className="game-alert" role="alert">
          {error && <p>{error}</p>}
          {state?.botError && <p>Bot error: {state.botError}</p>}
        </div>
      )}
      {!catalog && !error && <p>Loading game engine…</p>}
      {state?.phase === "finished" && catalog && (
        <MatchFinishedBanner
          state={state}
          disabled={busy}
          onRematch={handleRematch}
        />
      )}
      {pendingRosterId && state && state.phase !== "finished" && (
        <div className="game-roster-notice" role="status">
          <span>
            Selected{" "}
            <strong>
              {records.find((r) => r.id === pendingRosterId)?.name || "roster"}
            </strong>{" "}
            from 04 Rosters. End the current match to start a new game with it.
          </span>
          <button
            type="button"
            className="game-quiet"
            onClick={onConsumePendingRoster}
          >
            Dismiss
          </button>
        </div>
      )}
      {catalog && (!state || state.phase === "finished") && (
        <RosterSetup
          catalog={catalog}
          records={records}
          botPolicies={botPolicies}
          disabled={busy}
          pendingRosterId={pendingRosterId}
          onConsumePendingRoster={onConsumePendingRoster}
          onStart={startMatch}
        />
      )}
      {state && (
        <div className="game-workspace">
          <Scoreboard
            state={state}
            side={side}
            phase={phase}
            botPolicies={botPolicies}
            disabled={busy}
            onSide={(value) => {
              setSide(value);
              clearSelection();
            }}
          />
          <div className="game-layout">
            <section className="game-stage" aria-label="Battlefield">
              <div className="game-stage-head">
                <div>
                  <span className="game-eyebrow">
                    {state.threat ? state.threat + " THREAT" : "36 × 36"}
                  </span>
                  <h2>{phase}</h2>
                </div>
                <span
                  className="game-turn-badge"
                  data-side={state.botThinking || state.awaitingSide}
                  data-bot-thinking={state.botThinking ? "true" : undefined}
                  data-paused={state.botPaused && botCanAct ? "true" : undefined}
                >
                  {turnBadgeText(state)}
                </span>
              </div>
              <Board
                state={state}
                catalog={catalog}
                aim={direction ? null : boardAim}
                rangePreview={
                  rangePreview?.fighter === focused?.id ? rangePreview : null
                }
                direction={busy ? null : direction}
                onDirection={(angle) =>
                  command({ type: direction.type, angle })
                }
                frames={feedback.frames}
                quickActions={
                  !busy && (attack?.attacks.length || powers.length)
                    ? { attacks: attack?.attacks || [], powers }
                    : null
                }
                onQuickAttack={(option, id) => chooseAttack(option, option, id)}
                onQuickPower={(power, id) => choosePower(power.value, id)}
                targetIds={targetIds}
                onTarget={hitTarget}
                onAngle={(angle) => {
                  if (aim?.shape === "beam")
                    setAim((current) =>
                      current?.shape === "beam" &&
                      Math.round(current.angle) !== Math.round(angle)
                        ? { ...current, angle }
                        : current,
                    );
                }}
                onFire={(angle) => {
                  if (attackOption?.shape === "beam") fire(undefined, angle);
                }}
                onInspect={inspect}
                onActivate={activate}
                position={busy ? null : position}
                side={side}
                mode={busy ? null : mode}
                selected={deployFighter || position?.mover || state.active}
                onDrop={command}
              />
            </section>
            <div className="game-sideboard">
              <section
                className="game-prompt game-turn-controls"
                aria-label="Turn Controls"
              >
                <div
                  className="game-last-action"
                  role="status"
                  aria-live="polite"
                >
                  <span className="game-eyebrow">
                    {latest?.side
                      ? latest.side.toUpperCase() + " · EVENT"
                      : "EVENT"}
                  </span>
                  <strong>
                    {pending
                      ? "Attack Reaction · " +
                        (fighters.find((f) => f.id === pending.target)?.name ||
                          "")
                      : latest?.text || phase}
                  </strong>
                </div>
                <div className="game-action-chips">
                  {state.active && (
                    <output className="game-action-count">
                      Actions left <strong>{state.actionsLeft}</strong>
                    </output>
                  )}
                  {["advance", "climb"]
                    .filter(
                      (type) =>
                        grantedMove || ownActions.some((a) => a.type === type),
                    )
                    .map((type) => (
                      <button
                        key={type}
                        disabled={busy}
                        aria-pressed={moveMode === type && !selectable}
                        onClick={() => {
                          clearSelection();
                          setMoveMode(type);
                        }}
                      >
                        {labels[type]}
                      </button>
                    ))}
                  {ownActions.some((a) => a.type === "undo") && (
                    <button
                      ref={undoButton}
                      aria-keyshortcuts="Control+Z Meta+Z"
                      disabled={busy}
                      onClick={() => command({ type: "undo" })}
                    >
                      Undo
                    </button>
                  )}
                  {state.active &&
                    state.decisionSide === side &&
                    (shake?.options.length > 1 ? (
                      <details className="game-shake-menu">
                        <summary>Shake</summary>
                        {shake.options.map(({ value, label }) => (
                          <button
                            key={value}
                            disabled={busy}
                            onClick={() => command({ type: "shake", value })}
                          >
                            Remove {label}
                          </button>
                        ))}
                      </details>
                    ) : (
                      <button
                        disabled={busy || !shake}
                        onClick={() =>
                          command({
                            type: "shake",
                            value: shake.options[0].value,
                          })
                        }
                      >
                        Shake
                      </button>
                    ))}
                  {ownActions.some((a) => a.type === "pass") && (
                    <button
                      disabled={busy}
                      title="Pass turn while keeping character activation"
                      onClick={() => command({ type: "pass" })}
                    >
                      {labels.pass}
                    </button>
                  )}
                  {ownActions.some((a) => a.type === "end") && (
                    <button
                      className="game-primary"
                      disabled={busy}
                      onClick={() => command({ type: "end" })}
                    >
                      End Activation
                    </button>
                  )}
                </div>
                <TeamStrip
                  fighters={fighters}
                  selected={focused?.id}
                  active={state.active}
                  catalog={catalog}
                  ready={ready}
                  onFighter={(id) => {
                    inspect(id);
                    activate(id);
                  }}
                />
              </section>
              {(setup ||
                commandButtons.length > 0 ||
                modifier ||
                volley ||
                interact ||
                (displacement && !positionEffect) ||
                (position && !selectedPower)) && (
                <section
                  className="game-prompt game-match-prompt"
                  aria-label="Match Actions"
                  data-attention={humanReaction ? "true" : undefined}
                >
                  <span className="game-eyebrow">
                    {setup
                      ? "SETUP"
                      : humanReaction
                        ? "YOUR REACTION"
                        : "DECISION"}
                  </span>
                  {state.committed[side] && (
                    <p>Selection submitted. Waiting for the other player.</p>
                  )}
                  {setup && state.roll && (
                    <div className="game-dice-line">
                      {sides.map((p) => (
                        <div key={p}>
                          <strong>{p.toUpperCase()}</strong>
                          {state.roll.dice[p].map((value, i) => (
                            <GameDie key={i} value={value} />
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                  {commandButtons.length > 0 && (
                    <div className="game-action-chips">{commandButtons}</div>
                  )}
                  {deploy && (
                    <label>
                      Deploy{" "}
                      <select
                        value={deployFighter}
                        onChange={(event) => setSelected(event.target.value)}
                      >
                        {deploy.fighters.map((id) => (
                          <option key={id} value={id}>
                            {fighters.find((f) => f.id === id)?.name || id}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {ownActions.some((action) => action.type === "squad") && (
                    <SquadForm
                      key={state.id + side}
                      roster={state.rosters[side]}
                      catalog={catalog}
                      maximum={state.threat}
                      onSubmit={command}
                    />
                  )}
                  {direction && (
                    <p>
                      {direction.mode === "push" ? "Push" : "Throw"} ·{" "}
                      {direction.name}. Choose a direction on the battlefield.
                    </p>
                  )}
                  {modifier && (
                    <DiceMenu
                      key={modifier.id}
                      action={modifier}
                      rolls={effect?.resume?.rolls}
                      summary={state.attackRoll}
                      disabled={busy}
                      onCommand={command}
                    />
                  )}
                  {volley && (
                    <VolleyMenu
                      action={volley}
                      disabled={busy}
                      onCommand={command}
                    />
                  )}
                  {interact && (
                    <InteractMenu
                      key={"interact:" + state.active}
                      interacts={interact.interacts}
                      disabled={busy}
                      onCommand={command}
                    />
                  )}
                  {position && !selectedPower && (
                    <p>Select a highlighted point on the battlefield.</p>
                  )}
                </section>
              )}
              <GameTabs
                value={tab}
                onChange={(value) => {
                  setRangePreview(null);
                  setTab(value);
                }}
                panels={{
                  fighter: (
                    <FighterPanel
                      fighter={focused}
                      attackOptions={
                        focused?.id === state.active
                          ? attack?.attacks || []
                          : []
                      }
                      powers={focused?.id === state.active ? powers : []}
                      aim={aim}
                      chosenPower={chosenPower}
                      onAttack={(card, option) =>
                        chooseAttack(card, option, focused.id)
                      }
                      onAttackHover={(card, option) =>
                        setRangePreview(
                          card
                            ? {
                                fighter: focused.id,
                                range: attackRange(card, option),
                                origin: option?.origin || focused.projection,
                              }
                            : null,
                        )
                      }
                      onPower={(card) => choosePower(card.name, focused.id)}
                      onPowerHover={(preview) =>
                        setRangePreview(
                          preview && {
                            ...preview,
                            fighter: focused.id,
                            origin: focused.projection,
                          },
                        )
                      }
                    >
                      {control}
                    </FighterPanel>
                  ),
                  mission: <MissionDetails catalog={catalog} state={state} />,
                  tactics: (
                    <GameTactics
                      key={state.id}
                      state={state}
                      catalog={catalog}
                      side={side}
                      playable={tactics?.cards || []}
                      busy={busy}
                      onCommand={command}
                    />
                  ),
                  journal: <ActionFeed state={state} />,
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export const GameWorkspace = observer(function GameWorkspace() {
  return ui.screen === "game" ? (
    <GamePanel
      records={library.snapshot.rosters}
      pendingRosterId={ui.pendingGameRoster}
      onConsumePendingRoster={() => ui.setPendingGameRoster("")}
    />
  ) : null;
});
