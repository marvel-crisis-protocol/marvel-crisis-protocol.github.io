import { navigateTabs, useEntryFocus } from "./keyboard.js";
import { PhotoButton } from "./photo-import/dialog.jsx";
import { EmptyIllustration } from "./ui-icons.jsx";
import { RoleIcons } from "./character-roles.jsx";
import { BattleMapView } from "./map.jsx";
import { observer } from "mobx-react-lite";
import { battle as b, catalog, actions } from "./stores/index.js";
import { Rule } from "./cards.jsx";
import {
  TacticStrip,
  BattleSetup,
  BattlePickerModal,
  BattleDialogModal,
} from "./battle-extra.jsx";
import { PeerHome, PeerHeader } from "./peer.jsx";
import React, { memo, useRef } from "react";
import { Avatar, Control, count } from "./common.jsx";
const counterAction = (action, a, delta) =>
  action === "score"
    ? b.score(a["data-side"], Number(delta))
    : b.counter(
        a["data-id"],
        action === "objective-counter" ? "objectives" : a["data-field"],
        Number(delta),
      );
const battleToolbar = {
  round: () => b.openDialog("round"),
  power: () => b.openDialog("power"),
  map: () => actions.openBattleMap(),
  missions: () => b.openDialog("missions"),
  log: () => b.openDialog("log"),
  finish: () => b.openDialog("finish"),
};
const iconLabels = {
  physical: "Physical",
  energy: "Energy",
  mystic: "Mystic",
  speed: "Speed",
  power: "Power",
  range: "Range",
  strength: "Strength",
  innate: "Innate",
  active: "Active",
  reactive: "Reactive",
  leadership: "Leadership",
};
const Icon = memo(function Icon({ name, badge = false, decorative = false }) {
  const plain = name.replace(/^badge-(attack-)?/, "");
  return (
    <img
      className={"sc-icon" + (badge ? " sc-badge-icon" : "")}
      src={"assets/card-icons/" + name + ".png"}
      alt={decorative ? "" : iconLabels[plain] || plain}
      aria-hidden={decorative || undefined}
      title={iconLabels[plain] || plain}
      width={24}
      height={24}
    />
  );
});
export function Counter({
  value,
  label,
  action,
  attributes,
  minusDisabled,
  plusDisabled,
}) {
  return (
    <div className="battle-counter">
      <button
        data-bt={action}
        data-delta="-1"
        {...attributes}
        aria-label={"Decrease " + label}
        disabled={minusDisabled}
        onClick={(event) => {
          event.stopPropagation();
          counterAction(action, attributes, "-1");
        }}
      >
        −
      </button>
      <strong role="status" aria-label={label} aria-atomic="true">
        {value}
      </strong>
      <button
        data-bt={action}
        data-delta="1"
        {...attributes}
        aria-label={"Increase " + label}
        disabled={plusDisabled}
        onClick={(event) => {
          event.stopPropagation();
          counterAction(action, attributes, "1");
        }}
      >
        +
      </button>
    </div>
  );
}
export const StateCycle = memo(function StateCycle({
  fighter: f,
  plan,
  disabled,
  showNext = false,
}) {
  return (
    <button
      type="button"
      className={"fighter-state-cycle state-" + plan.current}
      data-bt="cycle-status"
      data-id={f.id}
      data-next-status={plan.next}
      aria-label={`Status of ${f.name}: ${plan.label}. Switch to ${plan.nextLabel}`}
      title={`${plan.label} → ${plan.nextLabel}. Use ↶ to undo`}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        b.cycle(f.id);
      }}
    >
      <span>
        {plan.label}
        {showNext ? " → " + plan.nextLabel : ""}
      </span>
      <span aria-hidden="true">↻</span>
    </button>
  );
});
function EnergyBadge({ energy: e }) {
  if (e.kind === "none") return null;
  if (e.kind === "variable")
    return (
      <span
        className="fighter-energy-badge variable"
        aria-label={"Variable Power cost: " + e.cost}
        title="Variable Power cost — see rule text"
      >
        <Icon name="power" />
        <b>{e.cost}</b>
      </span>
    );
  const missing = e.missing > 0,
    label = `Card cost: ${e.cost} Power. ${e.cost === 0 ? "Costs no Power." : missing ? `Has ${e.power} of ${e.cost}; needs ${e.missing} more Power.` : `Enough Power: has ${e.power}, needs ${e.cost}.`}`;
  return (
    <span
      className={
        "fighter-energy-badge " +
        (missing ? "missing" : e.cost ? "enough" : "free")
      }
      data-energy-missing={e.missing}
      aria-label={label}
      title={label}
    >
      <Icon name="power" />
      <b>{missing ? `${e.power}/${e.cost}` : e.cost}</b>
    </span>
  );
}
const Ability = memo(function Ability({ ability: a }) {
  return (
    <details
      className="fighter-ability"
      id={"ability-" + a.key}
      data-ability-name={a.name}
    >
      <summary>
        <Icon
          name={"badge-" + (a.kind === "attack" ? "attack-" : "") + a.type}
          badge
        />
        <span className="fighter-ability-name" lang="en" title={a.name}>
          {a.name}
        </span>
        {a.kind === "attack" && (
          <span className="fighter-attack-stats">
            <span title="Range" aria-label={"Range: " + a.range}>
              <Icon name="range" />
              <b>{a.range}</b>
            </span>
            <span title="Attack Strength" aria-label={"Attack Strength: " + a.strength}>
              <Icon name="strength" />
              <b>{a.strength}</b>
            </span>
          </span>
        )}
        <EnergyBadge energy={a.energy} />
      </summary>
      <div className="fighter-ability-description" lang="en">
        {a.kind === "attack" ? (
          a.steps?.length ? (
            <ul className="fighter-attack-rules">
              {a.steps.map((text, i) => (
                <li key={i}>
                  <Rule text={text} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">This attack has no additional effects.</p>
          )
        ) : a.body ? (
          <p>
            <Rule text={a.body} />
          </p>
        ) : (
          <>
            {b.domain.Summary.keywords(a.name).map((item, i) => (
              <p key={i}>
                <strong>{item.name}</strong>
                {item.body && (
                  <>
                    {" "}
                    — <Rule text={item.body} />
                  </>
                )}
              </p>
            ))}
            <a
              href="https://www.atomicmassgames.com/mcp-rules/"
              target="_blank"
              rel="noopener"
            >
              Core Rules · keywords ↗
            </a>
          </>
        )}
      </div>
    </details>
  );
});
const Fighter = memo(function Fighter({ model }) {
  const {
    fighter: f,
    character,
    plan,
    summary,
    readonly,
    immunities,
    forms,
    reverse,
  } = model;
  return (
    <article
      className={
        "battle-fighter" +
        (f.acted ? " acted" : "") +
        (f.status !== "ready" ? " unavailable" : "")
      }
      data-fighter={f.id}
      data-status={f.status}
    >
      <div className="fighter-heading">
        <button
          className="fighter-portrait"
          data-bt="fighter-card"
          data-id={f.id}
          aria-label={"Stat card for " + f.name}
          onClick={(event) => {
            event.stopPropagation();
            b.fighterCard(f.id);
          }}
        >
          <Avatar character={character} />
        </button>
        <div className="fighter-name">
          <h3>{f.name}</h3>
          <small>
            {f.alterEgo} · Threat {f.threat}
          </small>
          <RoleIcons slug={f.slug} compact />
          <StateCycle fighter={f} plan={plan} disabled={readonly} />
        </div>
      </div>
      {summary && (
        <dl
          className="fighter-card-stats"
          aria-label="Current card side stats"
        >
          {[
            ["speed", "move", "Move"],
            ["physical", "physical", "Physical defense"],
            ["energy", "energy", "Energy defense"],
            ["mystic", "mystic", "Mystic defense"],
          ].map(([icon, key, label]) => (
            <div key={key} data-fighter-stat={key}>
              <dt>
                <Icon name={"badge-" + icon} badge decorative />
                <span className="sr-only">{label}</span>
              </dt>
              <dd>{summary.stats[key] ?? "—"}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="fighter-counters">
        <div>
          <span>HP · remaining / {f.maxHp}</span>
          <Counter
            value={f.hp}
            label={f.name + " HP"}
            action="counter"
            attributes={{ "data-id": f.id, "data-field": "hp" }}
            minusDisabled={readonly || f.hp === 0}
            plusDisabled={readonly || f.hp === f.maxHp}
          />
        </div>
        <div>
          <span>Power</span>
          <Counter
            value={f.power}
            label={f.name + " Power"}
            action="counter"
            attributes={{ "data-id": f.id, "data-field": "power" }}
            minusDisabled={readonly || f.power === 0}
            plusDisabled={readonly || f.power === 10}
          />
        </div>
      </div>
      <div className="hpbar" aria-hidden="true">
        <i style={{ width: (100 * f.hp) / f.maxHp + "%" }} />
      </div>
      {f.hp === 0 && f.status === "ready" && (
        <div className="fighter-zero">
          <span>Out of HP</span>
          <StateCycle fighter={f} plan={plan} disabled={readonly} showNext />
        </div>
      )}
      <div className="fighter-conditions">
        {f.conditions.length ? (
          f.conditions.map((c) => (
            <span key={c} className="tag">
              {c}
            </span>
          ))
        ) : (
          <small>No conditions</small>
        )}
        <button
          className="quiet"
          data-bt="conditions"
          data-id={f.id}
          disabled={readonly}
          onClick={(event) => {
            event.stopPropagation();
            b.openDialog("conditions", f.id);
          }}
        >
          Conditions +
        </button>
      </div>
      <div className="fighter-immunities">
        <span>Immune:</span>
        {immunities.length ? (
          immunities.map((name) => (
            <span key={name} className="tag">
              {name === "Special Conditions" ? "All Special Conditions" : name}
            </span>
          ))
        ) : (
          <small>None</small>
        )}
      </div>
      <button
        className={"activation" + (f.acted ? " selected" : "")}
        data-bt="activate"
        data-id={f.id}
        disabled={readonly || f.status !== "ready"}
        onClick={(event) => {
          event.stopPropagation();
          b.activate(f.id);
        }}
      >
        {f.status !== "ready"
          ? "Cannot activate"
          : f.acted
            ? "✓ Activated · undo"
            : "○ Unactivated"}
      </button>
      {summary && (
        <div className="fighter-abilities">
          {[
            ["attack", "Attacks"],
            ["power", "Superpowers"],
          ].map(([kind, label]) => {
            const abilities = summary.abilities.filter((a) => a.kind === kind);
            return abilities.length ? (
              <section
                className="fighter-ability-group"
                aria-label={f.name + " " + label}
                key={kind}
              >
                <h4>{label}</h4>
                {abilities.map((a) => (
                  <Ability key={a.key} ability={a} />
                ))}
              </section>
            ) : null;
          })}
        </div>
      )}
      <div className="fighter-bottom">
        <button
          className="quiet"
          data-bt="fighter-card"
          data-id={f.id}
          onClick={(event) => {
            event.stopPropagation();
            b.fighterCard(f.id);
          }}
        >
          Stat card ↗
        </button>
        {(forms.length || reverse.length) > 0 && (
          <span className="fighter-form-controls">
            {forms.length > 0 && (
              <label className="fighter-form-control">
                <span>Form</span>
                <Control
                  as="select"
                  data-battle-fighter-form={f.id}
                  onChange={(event) => {
                    event.stopPropagation();
                    b.changeForm(f.id, Number(event.target.value));
                  }}
                  aria-label={"Active form for " + f.name}
                  value={String(f.form)}
                  disabled={readonly}
                >
                  {forms.map((c) => (
                    <option value={c.value} key={c.value}>
                      {c.label}
                    </option>
                  ))}
                </Control>
              </label>
            )}
            {reverse.length > 0 && (
              <label className="fighter-form-control">
                <span>Side</span>
                <Control
                  as="select"
                  data-battle-fighter-face={f.id}
                  onChange={(event) => {
                    event.stopPropagation();
                    b.changeForm(f.id, null, event.target.value);
                  }}
                  aria-label={"Active side for " + f.name}
                  value={f.face}
                  disabled={readonly}
                >
                  {reverse.map((c) => (
                    <option value={c.value} key={c.value}>
                      {c.label}
                    </option>
                  ))}
                </Control>
              </label>
            )}
          </span>
        )}
        <span>Objectives {f.objectives}</span>
        <button
          className="quiet"
          data-bt="objectives"
          data-id={f.id}
          disabled={readonly}
          onClick={(event) => {
            event.stopPropagation();
            b.openDialog("objectives", f.id);
          }}
        >
          Edit
        </button>
      </div>
    </article>
  );
});
const MatchTile = memo(function MatchTile({ match: m, portraits }) {
  const done = m.status === "finished",
    preparing = m.status === "preparing";
  return (
    <article className="match-tile">
      <div className="roster-tile-top">
        <span className="eyebrow">
          {preparing ? "Setup" : done ? "Finished" : "In progress"}
        </span>
        <span className="tag">Threat {m.threat}</span>
      </div>
      <h3>{m.name}</h3>
      <p>
        {m.opponent.name} · {new Date(m.updatedAt).toLocaleDateString("en-US")}
      </p>
      <div className="roster-portraits">
        {portraits.map((c, i) => (
          <Avatar character={c} key={c.slug + ":" + i} />
        ))}
      </div>
      <div className="match-tile-bottom">
        <span>
          {preparing
            ? `${count(m.mine.fighters.length, "fighter", "fighters")} selected`
            : `Round ${m.round} · ${m.score.mine} : ${m.score.opponent}`}
        </span>
        <button
          className={done ? "" : "primary"}
          data-bt="open"
          data-id={m.id}
          onClick={(event) => {
            event.stopPropagation();
            b.open(m.id);
          }}
        >
          {preparing
            ? "Continue setup"
            : done
              ? "View"
              : "Continue battle →"}
        </button>
      </div>
    </article>
  );
});
export function BattleHome({ pending, history, readError }) {
  return (
    <>
      <div className="heading">
        <div>
          <span className="eyebrow">08 / Battle</span>
          <h1>At the table</h1>
          <p>Continue a battle or assemble a squad for a new one.</p>
        </div>
        <button
          className="primary"
          data-bt="choose-roster"
          disabled={readError}
          onClick={(event) => {
            event.stopPropagation();
            b.chooseRoster();
          }}
        >
          New battle +
        </button>
      </div>
      <PeerHome />
      {readError && (
        <div className="notice">
          Saved battles could not be read. Original data is not overwritten;
          restore a JSON backup via "Data".
        </div>
      )}
      <h2 className="sr-only">Local battles</h2>
      {pending.length ? (
        <div className="match-grid">
          {pending.map((item) => (
            <MatchTile key={item.match.id} {...item} />
          ))}
        </div>
      ) : (
        <div className="empty roster-empty">
          <EmptyIllustration name="battle" />
          <h3>No active battles yet</h3>
          <p>
            Choose your roster, pick fighters, and start. You can add the
            opponent later.
          </p>
          <button
            className="primary"
            data-bt="choose-roster"
            onClick={(event) => {
              event.stopPropagation();
              b.chooseRoster();
            }}
          >
            Choose roster →
          </button>
        </div>
      )}
      <div className="section-title battle-history-title">
        <h2>Battle history</h2>
        <span className="muted">{history.length}</span>
      </div>
      {history.length ? (
        <div className="match-grid">
          {history.map((item) => (
            <MatchTile key={item.match.id} {...item} />
          ))}
        </div>
      ) : (
        <p className="muted">Finished battles will appear here.</p>
      )}
    </>
  );
}
export function BattlePlay({
  match: m,
  teamSide,
  ownSide,
  labels,
  fighters,
  canUndo,
  network,
}) {
  const readonly = m.status === "finished",
    team = m[teamSide],
    showingMine = teamSide === ownSide,
    ready = team.fighters.filter(
      (f) => f.status === "ready" && !f.acted,
    ).length;
  const entryHeading = useRef(null);
  useEntryFocus(entryHeading, m.id);
  return (
    <>
      <button
        id="battle-side-switch"
        className="battle-side-switch"
        data-bt="team"
        data-side={teamSide === "mine" ? "opponent" : "mine"}
        aria-label={
          showingMine ? "Show opponent squad" : "Show my squad"
        }
        title={showingMine ? "Show opponent squad" : "Show my squad"}
        onClick={(event) => {
          event.stopPropagation();
          b.selectTeam(teamSide === "mine" ? "opponent" : "mine");
        }}
      >
        <span className={showingMine ? "current" : ""}>Me</span>
        <span aria-hidden="true">⇄</span>
        <span className={!showingMine ? "current" : ""}>Opponent</span>
      </button>
      <PeerHeader />
      <div className="heading">
        <div>
          <span className="eyebrow">
            11 / {readonly ? "Finished battle" : "Battle"}
          </span>
          <h1 ref={entryHeading} tabIndex={-1}>
            {m.name}
          </h1>
          <p>
            {m[network && ownSide === "opponent" ? "mine" : "opponent"].name} ·
            Threat {m.threat}
            {readonly ? " · snapshot when finished" : ""}
          </p>
        </div>
        <button
          data-bt="home"
          onClick={(event) => {
            event.stopPropagation();
            b.home();
          }}
        >
          ← Battles
        </button>
      </div>
      <div className="battle-dashboard">
        <div className="round-label">
          <span>Round</span>
          <b>{m.round}</b>
        </div>
        {["mine", "opponent"].map((side) => (
          <div className="score-box" key={side}>
            <span>{labels[side]} VP</span>
            <Counter
              value={m.score[side]}
              label={labels[side] + " VP"}
              action="score"
              attributes={{ "data-side": side }}
              minusDisabled={readonly || m.score[side] === 0}
              plusDisabled={readonly}
            />
          </div>
        ))}
        <label className="field">
          Priority
          <Control
            as="select"
            id="battle-priority"
            onChange={(event) => {
              event.stopPropagation();
              b.setPriority(event.target.value);
            }}
            value={m.priority}
            disabled={readonly}
          >
            <option value="unknown">Not set</option>
            <option value="mine">{labels.mine}</option>
            <option value="opponent">{labels.opponent}</option>
          </Control>
        </label>
        <button
          className="quiet battle-undo"
          data-bt="undo"
          disabled={readonly || !canUndo}
          onClick={(event) => {
            event.stopPropagation();
            b.undo();
          }}
        >
          ↶ Undo
        </button>
      </div>
      <div className="battle-toolbar">
        {[
          ["round", "Next round →"],
          ["power", "Power Phase"],
          ["map", "Map & distances"],
          ["missions", "Crisis & tactics"],
          ["log", "Log"],
          ["finish", "Finish"],
        ].map(([action, label]) => (
          <button
            key={action}
            className={
              action === "round"
                ? "primary"
                : action === "finish"
                  ? "quiet"
                  : undefined
            }
            data-bt={action}
            disabled={readonly && ["round", "power", "finish"].includes(action)}
            onClick={(event) => {
              event.stopPropagation();
              battleToolbar[action]();
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div
        className="battle-side-tabs"
        onKeyDown={navigateTabs}
        role="tablist"
        aria-label="Battle side"
      >
        {["mine", "opponent"].map((side) => (
          <button
            role="tab"
            aria-selected={teamSide === side}
            tabIndex={teamSide === side ? 0 : -1}
            id={"battle-tab-" + side}
            aria-controls="battle-team-panel"
            data-bt="team"
            data-side={side}
            className={teamSide === side ? "selected" : ""}
            key={side}
            onClick={(event) => {
              event.stopPropagation();
              b.selectTeam(side);
            }}
          >
            {labels[side]}
            <span>{m[side].fighters.length}</span>
          </button>
        ))}
      </div>
      <div
        id="battle-team-panel"
        role="tabpanel"
        aria-labelledby={"battle-tab-" + teamSide}
      >
        <div className="section-title">
          <div>
            <h2>{showingMine ? "My squad" : team.name}</h2>
            <RoleIcons
              slugs={team.fighters}
              tactics={team.tactics}
              leaderSlug={
                team.fighters.find((f) => f.id === team.leader)?.slug || ""
              }
              context="squad"
              owner={teamSide}
            />
            <p className="battle-small">
              {ready} unactivated · {team.affiliation || "Unaffiliated"}
              {team.leader
                ? " · leader " +
                  (team.fighters.find((f) => f.id === team.leader)?.name || "—")
                : ""}
            </p>
          </div>
          {!readonly && (
            <PhotoButton type="battle" side={teamSide} kind="characters" />
          )}
          {(teamSide === "opponent" || network) && !readonly && (
            <button
              data-bt="pick"
              data-side={teamSide}
              data-kind="characters"
              onClick={(event) => {
                event.stopPropagation();
                b.openPicker(teamSide, "characters");
              }}
            >
              Edit squad +
            </button>
          )}
        </div>
        <div className="fighter-grid">
          {fighters.length ? (
            fighters.map((model) => (
              <Fighter key={model.fighter.id} model={model} />
            ))
          ) : (
            <div className="empty roster-empty">
              <h3>Opponent not set</h3>
              <p>
                You can already track their score. Add fighters and cards once
                they are revealed.
              </p>
              {!readonly && (
                <button
                  className="primary"
                  data-bt="pick"
                  data-side="opponent"
                  data-kind="characters"
                  onClick={(event) => {
                    event.stopPropagation();
                    b.openPicker(teamSide, "characters");
                  }}
                >
                  Choose fighters &amp; cards +
                </button>
              )}
            </div>
          )}
        </div>
        <div className="section-title battle-tactics-title">
          <h3>
            Tactics · {team.tactics.filter((t) => !t.played).length} in hand
          </h3>
          {!readonly && (
            <PhotoButton type="battle" side={teamSide} kind="tactics" />
          )}
          {(teamSide === "opponent" || network) && !readonly && (
            <button
              data-bt="pick"
              data-side={teamSide}
              data-kind="tactics"
              onClick={(event) => {
                event.stopPropagation();
                b.openPicker(teamSide, "tactics");
              }}
            >
              Edit cards +
            </button>
          )}
        </div>
        <TacticStrip team={team} side={teamSide} readonly={readonly} />
      </div>
      <p className="battle-rule-note">
        You manage HP, Power, objectives, and conditions manually. Suffering
        damage does not add Power automatically. Battle changes are saved
        immediately; ↶ undoes the last edit.
      </p>
    </>
  );
}

export const BattleWorkspace = observer(function BattleWorkspace() {
  const m = b.current;
  if (b.view === "home" || !m) {
    const tile = (match) => ({
      match,
      portraits: match.mine.fighters
        .slice(0, 6)
        .map((f) => catalog.byId.get(f.slug)),
    });
    return (
      <BattleHome
        pending={b.rows.filter((m) => m.status !== "finished").map(tile)}
        history={b.rows.filter((m) => m.status === "finished").map(tile)}
        readError={b.readError}
      />
    );
  }
  if (b.view === "map") return <BattleMapView />;
  if (m.status === "preparing") return <BattleSetup />;
  return (
    <BattlePlay
      match={m}
      teamSide={b.team}
      ownSide={b.ownSide}
      labels={{ mine: b.label("mine"), opponent: b.label("opponent") }}
      network={b.activeNetwork}
      fighters={m[b.team].fighters.map((f) => b.model(m, f))}
      canUndo={b.canUndo}
    />
  );
});
