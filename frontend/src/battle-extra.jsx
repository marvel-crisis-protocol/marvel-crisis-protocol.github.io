import { useEntryFocus } from "./keyboard.js";
import { PhotoButton } from "./photo-import/dialog.jsx";
import { useDialogBackdrop } from "./dialog-backdrop.js";
import { RoleIcons } from "./character-roles.jsx";
import React, { useEffect, useRef, useMemo, useState } from "react";
import { observer } from "mobx-react-lite";
import {
  battle as b,
  rosters,
  catalog,
  cardViews,
  ui,
  actions,
} from "./stores/index.js";
import { conditions } from "./stores/battle.js";
import { Counter, StateCycle } from "./battle.jsx";
import { Avatar, count } from "./common.jsx";
import {
  GameCard,
  StatSurface,
  StatControls,
  ConditionReference,
  Icon,
} from "./cards.jsx";
import { PeerSetup } from "./peer.jsx";
export function Priority({ value, onChange, id, disabled = false }) {
  return (
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
    >
      <option value="unknown">Not set</option>
      <option value="mine">{b.label("mine")}</option>
      <option value="opponent">{b.label("opponent")}</option>
    </select>
  );
}
export const MissionGrid = observer(function MissionGrid({ setup = false }) {
  const m = b.current;
  return (
    <div className="mission-grid">
      {[
        ["secure", "Secure"],
        ["extract", "Extract"],
      ].map(([kind, label]) => (
        <div key={kind} className="mission-choice" data-kind={kind}>
          <span className="eyebrow">{label}</span>
          {m[kind] ? (
            <>
              <button
                className="mission-title"
                data-bt="mission-card"
                data-kind={kind}
                onClick={() => b.mission(kind)}
              >
                {m[kind].name} ↗
              </button>
              <small>
                Threat {m[kind].threatLevel} · map {m[kind].setup || "—"}
              </small>
            </>
          ) : (
            <p className="muted">Not set</p>
          )}
          {setup && (
            <div className="actions">
              <PhotoButton
                type="battle"
                side={b.ownSide}
                kind="crises"
                mission={kind}
              />
              <button
                data-bt="missions"
                data-kind={kind}
                onClick={() => b.openPicker("opponent", "crises", kind)}
              >
                {m[kind] ? "Replace" : "Choose"}
              </button>
              {m[kind] && (
                <button
                  className="quiet"
                  data-bt="clear-mission"
                  data-kind={kind}
                  onClick={() => b.clearMission(kind)}
                >
                  Remove ×
                </button>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
});
export const Squad = observer(function Squad({ team, side }) {
  return (
    <div className="setup-squad">
      {team.fighters.map((f) => (
        <div key={f.id} className="setup-fighter">
          <div className="selected-character-main">
            <button
              className="selected-character"
              data-bt="fighter-card"
              data-id={f.id}
              onClick={() => b.fighterCard(f.id)}
            >
              <Avatar character={catalog.byId.get(f.slug)} />
              <span>
                <strong>{f.name}</strong>
                <small>
                  {f.alterEgo} · Threat {f.threat}
                  {f.affiliations.some((a) => a.name === team.affiliation)
                    ? " · Affiliated"
                    : ""}
                </small>
              </span>
            </button>
            <RoleIcons slug={f.slug} compact />
          </div>
          <button
            className="quiet"
            data-bt="remove-fighter"
            data-id={f.id}
            data-side={side}
            aria-label={"Remove " + f.name}
            onClick={() => b.removeFighter(f.id, side)}
          >
            ×
          </button>
        </div>
      ))}
      {!team.fighters.length && (
        <div className="empty">
          <p>
            {side === b.ownSide
              ? "Choose fighters from your roster."
              : "You can play without tracking the opponent's fighters."}
          </p>
        </div>
      )}
    </div>
  );
});
export const TacticStrip = observer(function TacticStrip({
  team,
  side,
  readonly = false,
  compact = false,
  scope = "play",
}) {
  if (!team.tactics.length)
    return <p className="muted battle-small">No tactics selected.</p>;
  return (
    <div
      className={"battle-tactics" + (compact ? "" : " battle-tactics-strip")}
      role={compact ? undefined : "region"}
      aria-label={b.label(side) + " tactics · horizontal strip"}
      tabIndex={compact ? undefined : 0}
    >
      {team.tactics.map((t) => {
        const card =
            t.card ||
            rosters.card("tactics", rosters.canonical("tactics", t.slug)) ||
            rosters.card("tactics", t.slug),
          action = t.played ? "Return to hand" : "Mark as played";
        if (compact)
          return (
            <div
              key={t.slug}
              className={"battle-tactic" + (t.played ? " played" : "")}
            >
              <button
                className="quiet tactic-name"
                data-bt="tactic-card"
                data-side={side}
                data-slug={t.slug}
                onClick={() => b.tactic(side, t.slug)}
              >
                {t.name} ↗
              </button>
              <button
                className="quiet"
                data-bt="remove-tactic"
                data-side={side}
                data-slug={t.slug}
                aria-label={"Remove tactic " + t.name}
                onClick={() => b.removeTactic(side, t.slug)}
              >
                ×
              </button>
            </div>
          );
        const corner = (
          <button
            type="button"
            className="battle-tactic-flip"
            data-bt="flip-tactic"
            data-side={side}
            data-slug={t.slug}
            aria-label={action + ": " + t.name}
            aria-pressed={!!t.played}
            title={action}
            disabled={readonly}
            onClick={() => b.flipTactic(side, t.slug)}
          >
            <span aria-hidden="true">{t.played ? "↶" : "↻"}</span>
          </button>
        );
        return (
          <article
            key={t.slug}
            id={`battle-tactic-${scope}-${side}-${t.slug}`}
            className={
              "battle-tactic battle-tactic-card" + (t.played ? " played" : "")
            }
            aria-label={t.name + " · " + (t.played ? "played" : "in hand")}
          >
            <div className="battle-tactic-card-top">
              <span className="battle-tactic-status">
                {t.played ? "✓ Played" : "In hand"}
              </span>
              <button
                type="button"
                className="quiet battle-tactic-enlarge"
                data-bt="tactic-card"
                data-side={side}
                data-slug={t.slug}
                aria-label={"View full size: " + t.name}
                title="View full size"
                onClick={() => b.tactic(side, t.slug)}
              >
                ↗
              </button>
            </div>
            <div className="gc-surface battle-tactic-surface">
              {card ? (
                <GameCard
                  card={card}
                  kind="tactics"
                  side={t.played ? "back" : "front"}
                  corner={corner}
                />
              ) : (
                <div className="battle-tactic-unavailable">
                  <strong>{t.name}</strong>
                  <p>Card text unavailable.</p>
                  {corner}
                </div>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
});
export const SetupTeam = observer(function SetupTeam({ side }) {
  const m = b.current,
    team = m[side],
    n = team.fighters.filter((f) =>
      f.affiliations.some((a) => a.name === team.affiliation),
    ).length;
  return (
    <section className="setup-team">
      <div className="section-title">
        <h2>{b.label(side)}</h2>
        <span
          className={
            "tag" +
            (team.fighters.reduce((n, f) => n + f.threat, 0) > m.threat
              ? " missing-tag"
              : "")
          }
        >
          Threat {team.fighters.reduce((n, f) => n + f.threat, 0)} / {m.threat}
        </span>
      </div>
      <button
        className="squad-add"
        data-bt="pick"
        data-side={side}
        data-kind="characters"
        onClick={() => b.openPicker(side, "characters")}
      >
        {side === b.ownSide
          ? "Choose from my roster"
          : "Quick-pick fighters & cards"}{" "}
        +
      </button>
      <PhotoButton
        type="battle"
        side={side}
        kind="characters"
        label="Add fighters from photo"
      />
      <RoleIcons
        slugs={team.fighters}
        tactics={team.tactics}
        leaderSlug={team.fighters.find((f) => f.id === team.leader)?.slug || ""}
        context="squad"
        owner={side}
      />
      <Squad team={team} side={side} />
      <label className="field">
        Squad affiliation
        <select
          data-battle-aff={side}
          value={team.affiliation}
          onChange={(e) => b.setAffiliation(side, e.target.value)}
        >
          <option value="">No affiliation</option>
          {catalog.affiliations.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <small>
          {team.affiliation
            ? `${n} of ${team.fighters.length} · ${n > team.fighters.length / 2 ? "majority met" : "needs majority"}`
            : "No affiliation selected"}
        </small>
      </label>
      <label className="field">
        Leader
        <select
          data-battle-leader={side}
          value={team.leader || ""}
          onChange={(e) => b.setLeader(side, e.target.value)}
        >
          <option value="">No leadership</option>
          {team.fighters
            .filter((f) =>
              f.affiliations.some(
                (a) => a.name === team.affiliation && a.isLeader,
              ),
            )
            .map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} · {f.alterEgo}
              </option>
            ))}
        </select>
      </label>
      <div className="section-title">
        <h3>Tactics · {team.tactics.length} / 5</h3>
        <PhotoButton type="battle" side={side} kind="tactics" />
        <button
          data-bt="pick"
          data-side={side}
          data-kind="tactics"
          onClick={() => b.openPicker(side, "tactics")}
        >
          + Choose
        </button>
      </div>
      <TacticStrip team={team} side={side} compact />
    </section>
  );
});
export const BattleSetup = observer(function BattleSetup() {
  const m = b.current;
  const entryHeading = useRef(null);
  useEntryFocus(entryHeading, m.id);
  if (b.activeNetwork) return <PeerSetup />;
  const problems = b.domain.Core.errors(m);
  return (
    <>
      <div className="heading">
        <div>
          <span className="eyebrow">09 / Battle setup</span>
          <h1 ref={entryHeading} tabIndex={-1}>
            Build squad
          </h1>
          <p>{m.name} · setup saves automatically.</p>
        </div>
        <div className="actions">
          <button data-bt="map" onClick={() => actions.openBattleMap()}>
            Map &amp; distances
          </button>
          <button data-bt="home" onClick={b.home}>
            ← Battles
          </button>
        </div>
      </div>
      <div className="setup-fields">
        <label className="field">
          Battle name
          <input
            id="battle-name"
            maxLength={100}
            value={m.name}
            onChange={(e) => b.setName(e.target.value)}
          />
        </label>
        <label className="field">
          Opponent
          <input
            id="battle-opponent-name"
            maxLength={60}
            placeholder="Name or squad"
            value={m.opponent.name}
            onChange={(e) => b.setName(e.target.value, true)}
          />
        </label>
        <label className="field">
          Threat limit
          <input
            id="battle-threat"
            type="number"
            min="1"
            max="99"
            value={m.threat}
            onChange={(e) => b.setThreat(e.target.value)}
          />
        </label>
        <label className="field">
          Priority
          <Priority
            id="battle-priority"
            value={m.priority}
            onChange={b.setPriority}
          />
        </label>
      </div>
      <div className="section-title">
        <h3>Crisis</h3>
      </div>
      <MissionGrid setup />
      <div className="setup-columns">
        <SetupTeam side="mine" />
        <SetupTeam side="opponent" />
      </div>
      {problems.length > 0 && (
        <div className="notice" role="alert">
          {problems.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
      )}
      <p className="battle-rule-note">
        Choose fighters and cards for this battle. Power starts at 0; the Power
        Phase calculates fixed Power gains for each fighter. Proxies and
        incomplete squads are allowed.
      </p>
      <div className="editor-footer">
        <span className="battle-small">Setup saved</span>
        <button
          className="primary"
          data-bt="start"
          disabled={!!problems.length || !!b.busy}
          onClick={b.start}
        >
          Start battle →
        </button>
      </div>
    </>
  );
});
function Modal({ id, className, open, onClose, children, label }) {
  const ref = useRef(null);
  const backdrop = useDialogBackdrop(onClose);
  useEffect(() => {
    const el = ref.current;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog
      {...backdrop}
      id={id}
      className={className}
      aria-label={label}
      ref={ref}
      onClose={(event) => {
        if (!event.currentTarget.open) onClose?.(event);
      }}
    >
      {children}
    </dialog>
  );
}
export const BattlePickerModal = observer(function BattlePickerModal() {
  const p = b.picker,
    m = b.current,
    rows = b.pickerRows;
  return (
    <Modal
      id="battle-picker-dialog"
      className="roster-picker-dialog"
      label="Battle picker"
      open={!!p && !!m}
      onClose={() => {
        if (b.picker) b.closePicker();
      }}
    >
      <div id="battle-picker-content">
        {p && m && (
          <>
            <div className="dialog-heading">
              <div>
                <h2>
                  {p.mission
                    ? "Choose " +
                      (p.mission === "secure" ? "Secure" : "Extract")
                    : p.side === b.ownSide
                      ? "From my roster"
                      : "Opponent's fighters & cards"}
                </h2>
                <p>
                  {p.mission
                    ? "Select the actual crisis card for this battle. You can pick from either player's cards."
                    : "Check multiple items in a row. Changes save immediately."}
                </p>
              </div>
              <button
                className="quiet close"
                data-bt="close-picker"
                aria-label="Close battle picker"
                onClick={b.closePicker}
              >
                ×
              </button>
            </div>
            {!p.mission && (
              <div className="editor-tabs">
                {[
                  ["characters", "Characters"],
                  ["tactics", "Tactics"],
                ].map(([kind, label]) => (
                  <button
                    key={kind}
                    data-bt="picker-tab"
                    data-kind={kind}
                    className={p.kind === kind ? "selected" : ""}
                    onClick={() => b.pickerTab(kind)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <div className="picker-tools">
              <input
                id="battle-picker-search"
                className="picker-search"
                type="search"
                placeholder="Search by word prefix…"
                aria-label="Search for battle"
                value={p.query}
                onChange={(e) => b.setPicker("query", e.target.value)}
              />
              <div className="picker-filters">
                {p.kind !== "crises" && (
                  <select
                    id="battle-picker-aff"
                    aria-label="Battle affiliation filter"
                    value={p.affiliation}
                    onChange={(e) => b.setPicker("affiliation", e.target.value)}
                  >
                    <option value="">All affiliations</option>
                    {catalog.affiliations.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                )}
                {p.kind === "characters" ? (
                  <label className="check">
                    <input
                      id="battle-picker-owned"
                      type="checkbox"
                      checked={p.owned}
                      onChange={(e) => b.setPicker("owned", e.target.checked)}
                    />
                    Owned
                  </label>
                ) : (
                  <label className="check">
                    <input
                      id="battle-picker-available"
                      type="checkbox"
                      checked={p.available}
                      onChange={(e) =>
                        b.setPicker("available", e.target.checked)
                      }
                    />
                    Standard legal
                  </label>
                )}
              </div>
            </div>
            <div className="picker-summary">
              <span>{rows.length} found</span>
              <span>
                {p.mission
                  ? ""
                  : `Threat ${m[p.side].fighters.reduce((n, f) => n + f.threat, 0)} / ${m.threat} · tactics ${m[p.side].tactics.length} / 5`}
              </span>
            </div>
            <div className="picker-results">
              {rows.map((c) => {
                const pendingKey = p.side + ":" + p.kind + ":" + c.slug;
                const checked = b.pendingPicks.has(pendingKey)
                  ? b.pendingPicks.get(pendingKey)
                  : p.mission
                    ? m[p.mission]?.slug === c.slug
                    : p.kind === "characters"
                      ? m[p.side].fighters.some((f) => f.slug === c.slug)
                      : m[p.side].tactics.some((t) => t.slug === c.slug);
                return (
                  <div
                    key={c.slug}
                    className={"picker-result" + (checked ? " chosen" : "")}
                  >
                    <label className="check picker-check">
                      <input
                        type={p.mission ? "radio" : "checkbox"}
                        name="battle-mission"
                        data-battle-pick={c.slug}
                        checked={checked}
                        disabled={!!b.busy}
                        onChange={(e) => b.pick(c.slug, e.target.checked)}
                      />
                      {p.kind === "characters" ? (
                        <Avatar character={c} />
                      ) : (
                        <span className="card-symbol">
                          {p.kind === "tactics"
                            ? "TT"
                            : p.mission === "secure"
                              ? "S"
                              : "E"}
                        </span>
                      )}
                      <span>
                        <strong>{c.name}</strong>
                        <small>
                          {p.kind === "characters"
                            ? `${c.alterEgo} · Threat ${c.threatLevel} · ${b.library.owned.has(c.slug) ? "Owned" : "Not in collection"}`
                            : p.kind === "tactics"
                              ? c.affiliation?.name || "Unaffiliated"
                              : `Threat ${c.threatLevel} · map ${c.setup || "—"}`}
                        </small>
                      </span>
                    </label>
                    <button
                      className="quiet"
                      data-bt="picker-card"
                      data-slug={c.slug}
                      aria-label={"View " + c.name}
                      onClick={() =>
                        p.kind === "characters"
                          ? actions.openCharacter(c.slug)
                          : b.game(c, p.kind)
                      }
                    >
                      ↗
                    </button>
                  </div>
                );
              })}
              {!rows.length && (
                <div className="empty">
                  <p>
                    {p.side === "mine" && !p.query
                      ? "No matching items in this roster. Add them in the roster editor before setting up a new battle."
                      : "Nothing found. Try changing your search or filters."}
                  </p>
                </div>
              )}
            </div>
            <div className="picker-footer">
              <span>
                {b.busy
                  ? "Loading card…"
                  : "Selections are saved to this battle."}
              </span>
              <button
                className="primary"
                data-bt="close-picker"
                disabled={!!b.busy}
                onClick={b.closePicker}
              >
                Done
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
});
const PowerPreview = observer(function PowerPreview({ match }) {
  const preview = b.domain.Phase.calculate(match).rows;
  return (
    <div className="power-preview">
      {["mine", "opponent"].map((side) => (
        <section key={side} className="power-preview-team">
          <h3>{b.label(side)}</h3>
          {preview
            .filter((row) => row.side === side)
            .map((row) => {
              const f = b.domain.Core.allFighters(match).find(
                (f) => f.id === row.id,
              );
              return (
                <div key={row.id} className="power-preview-row">
                  <Avatar character={catalog.byId.get(f.slug)} />
                  <div className="power-preview-copy">
                    <strong>{row.name}</strong>
                    <div className="power-reasons">
                      {row.steps.map((step, i) => (
                        <span key={i}>
                          {step.label}{" "}
                          <b>
                            {step.amount > 0 ? "+" : ""}
                            {step.amount}
                          </b>
                        </span>
                      ))}
                    </div>
                    {row.notes.map((note, i) => (
                      <small key={i}>{note}</small>
                    ))}
                  </div>
                  <span
                    className="power-result"
                    aria-label={row.name + " Power"}
                  >
                    {row.before} → <b>{row.after}</b>
                  </span>
                </div>
              );
            })}
        </section>
      ))}
    </div>
  );
});
const FighterDetail = observer(function FighterDetail() {
  const d = b.dialog,
    m = b.current,
    f = b.fighter(d.id),
    state = b.domain.State.describe(m, f),
    form = d.followActual ? f.form : d.form,
    side = d.followActual ? f.face : d.side,
    live = form === f.form && side === f.face,
    team = m.mine.fighters.some((item) => item.id === f.id)
      ? "mine"
      : "opponent",
    model = b.model(m, f),
    own = b.ownSide,
    sides = [own, own === "mine" ? "opponent" : "mine"];
  const view = useMemo(
    () => ({
      key: "battle",
      slug: f.slug,
      detail: m.references[f.slug],
      form,
      side,
      battle: live ? state : null,
      controlsOutside: true,
    }),
    [m, f, form, side, live],
  );
  const strip = useRef(null);
  useEffect(() => {
    const el = strip.current,
      selected = el?.querySelector(".battle-character-portrait.selected");
    if (!el || !selected) return;
    const rect = selected.getBoundingClientRect(),
      bounds = el.getBoundingClientRect();
    if (rect.left < bounds.left) el.scrollLeft += rect.left - bounds.left;
    else if (rect.right > bounds.right)
      el.scrollLeft += rect.right - bounds.right;
  }, [f.id]);
  return (
    <>
      <div className="dialog-heading battle-character-heading">
        <div>
          <h2>{f.name}</h2>
          <p>
            {f.alterEgo} · {b.label(team)}
          </p>
        </div>
        <button
          className="calculator-open"
          onClick={() => {
            actions.openCalculator(f.slug, {
              form,
              side,
              damage: Math.max(0, f.maxHp - f.hp),
              conditions: f.conditions || [],
            });
          }}
        >
          <i className="fa-solid fa-calculator" aria-hidden="true" />{" "}
          Calculator
        </button>
        <div className="battle-card-header-controls" data-card-view="battle">
          <StatControls
            view={view}
            onSwitch={(field, value) =>
              b.preview(
                field === "form" ? value : form,
                field === "form" ? "front" : value,
              )
            }
          />
        </div>
        <button
          className="quiet close"
          data-bt="close-dialog"
          aria-label="Close battle dialog"
          onClick={b.closeDialog}
        >
          ×
        </button>
      </div>
      <section
        className="battle-character-state"
        aria-label="Current character status"
      >
        <div className="battle-character-resources">
          <span
            className={"battle-resource" + (f.hp !== f.maxHp ? " changed" : "")}
          >
            HP{" "}
            <b>
              {f.hp}/{f.maxHp}
            </b>
          </span>
          <span className="battle-resource">
            <Icon name="power" />
            <b>{f.power}</b>
          </span>
          <StateCycle
            fighter={f}
            plan={model.plan}
            disabled={m.status !== "active"}
          />
          {model.forms.length > 0 && (
            <label className="fighter-form-control">
              <span>Form</span>
              <select
                data-battle-fighter-form={f.id}
                aria-label={"Active form for " + f.name}
                value={f.form}
                disabled={m.status !== "active"}
                onChange={(e) => b.changeForm(f.id, Number(e.target.value))}
              >
                {model.forms.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {model.reverse.length > 0 && (
            <label className="fighter-form-control">
              <span>Side</span>
              <select
                data-battle-fighter-face={f.id}
                aria-label={"Active side for " + f.name}
                value={f.face}
                disabled={m.status !== "active"}
                onChange={(e) => b.changeForm(f.id, null, e.target.value)}
              >
                {model.reverse.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {f.acted && <span className="tag">✓ Activated</span>}
          {m.status === "finished" && <span className="tag">Battle finished</span>}
        </div>
        <div className="battle-character-conditions">
          {f.conditions.map((condition) => (
            <ConditionReference
              key={condition}
              condition={condition.toLowerCase()}
              className={
                "battle-condition-chip" +
                (state.immuneConditions.includes(condition) ? " immune" : "")
              }
            >
              {condition}
              {state.immuneConditions.includes(condition) ? " · immune" : ""}
            </ConditionReference>
          ))}
          {!f.conditions.length && (
            <span className="battle-small">No Special Conditions</span>
          )}
        </div>
      </section>
      <div key={f.id} className="battle-character-scroll">
        <div className="battle-character-view" data-fighter={f.id}>
          {!live && (
            <div className="battle-card-preview-note">
              <span>Viewing another side or form</span>
              <button
                type="button"
                data-bt="fighter-current"
                onClick={b.followFighter}
              >
                Back to current card
              </button>
            </div>
          )}
          <StatSurface view={view} />
          <p className="stat-card-view-note">
            {live
              ? "Red highlights modified HP, stats, and costs. Hover over a value to see why."
              : "Showing printed values for the selected card."}{" "}
            Flipping to preview does not change the fighter.
          </p>
          <div className="source-line">
            <a
              href={catalog.byId.get(f.slug).sourceUrl}
              target="_blank"
              rel="noopener"
            >
              Card on Jarvis ↗
            </a>
          </div>
        </div>
      </div>
      <nav className="battle-fighter-strip" aria-label="Battle characters">
        <div className="battle-fighter-strip-scroll" ref={strip}>
          {sides.map((side) => (
            <section
              key={side}
              className="battle-portrait-team"
              data-side={side}
              data-own={side === own}
              aria-label={b.label(side)}
            >
              <h3>{b.label(side)}</h3>
              <div className="battle-portrait-row">
                {m[side].fighters.map((other) => (
                  <button
                    key={other.id}
                    type="button"
                    id={"battle-portrait-" + other.id}
                    className={
                      "battle-character-portrait" +
                      (f.id === other.id ? " selected" : "")
                    }
                    data-bt="fighter-card"
                    data-id={other.id}
                    aria-pressed={f.id === other.id}
                    aria-label={b.label(side) + ": " + other.name}
                    title={`${other.name} · ${other.alterEgo} · HP ${other.hp}/${other.maxHp}`}
                    onClick={() => b.fighterCard(other.id)}
                  >
                    <Avatar character={catalog.byId.get(other.slug)} />
                    <span className="battle-portrait-name">{other.name}</span>
                    {other.status !== "ready" && (
                      <span
                        className={"battle-portrait-status " + other.status}
                      >
                        {other.status === "ko" ? "KO" : "D"}
                      </span>
                    )}
                  </button>
                ))}
                {!m[side].fighters.length && (
                  <span className="battle-small">No fighters</span>
                )}
              </div>
            </section>
          ))}
        </div>
      </nav>
    </>
  );
});
function BattleLog({ match }) {
  const [query, setQuery] = useState("");
  const [round, setRound] = useState("");
  const entries = match.log
    .slice()
    .reverse()
    .filter(
      (e) =>
        (!round || String(e.round) === round) &&
        String(e.text || "")
          .toLocaleLowerCase()
          .includes(query.trim().toLocaleLowerCase()),
    );
  const rounds = [...new Set(match.log.map((e) => e.round))].sort(
    (a, b) => b - a,
  );
  return (
    <section className="battle-log" aria-label="Battle events">
      <div className="log-tools">
        <input
          type="search"
          aria-label="Search battle log"
          placeholder="Find an event or character…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label="Log round filter"
          value={round}
          onChange={(e) => setRound(e.target.value)}
        >
          <option value="">All rounds</option>
          {rounds.map((r) => (
            <option key={r} value={r}>
              Round {r}
            </option>
          ))}
        </select>
      </div>
      <p role="status">
        Showing {entries.length} of {match.log.length} events
      </p>
      <div
        className="battle-log-list"
        tabIndex={0}
        role="region"
        aria-label="Battle event list"
      >
        {entries.map((entry, i) => (
          <p key={i}>
            <small>
              Round {entry.round} ·{" "}
              {new Date(entry.at).toLocaleTimeString("en-US", {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </small>
            <span>{entry.text}</span>
          </p>
        ))}
        {!entries.length && (
          <div className="empty">
            <p>{match.log.length ? "Nothing found" : "No events yet"}</p>
            {(query || round) && (
              <button
                onClick={() => {
                  setQuery("");
                  setRound("");
                }}
              >
                Reset search &amp; round
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
export const BattleDialogModal = observer(function BattleDialogModal() {
  const d = b.dialog,
    m = b.current,
    f = d?.id && m ? b.fighter(d.id) : null;
  const titles = {
    "choose-roster": "My roster",
    conditions: "Special Conditions",
    objectives: "Objectives held",
    missions: "Crisis & tactics",
    log: "Battle log",
    round: `Start Round ${(m?.round || 0) + 1}?`,
    power: "Power Phase · Round " + m?.round,
    remove: "Remove fighter from battle?",
    finish: "Finish battle?",
  };
  const descriptions = {
    "choose-roster":
      "Choose a saved roster. Incomplete rosters also work.",
    conditions: (f?.name || "") + " · toggle condition tokens.",
    objectives: f?.name,
    missions: "Cards and fighters apply to this battle only.",
    log: "Last 200 events. ↶ undoes the last 30 actions.",
    round: "Check Cleanup and scored VP before advancing.",
    power: "Power is calculated individually for each fighter.",
    remove:
      (f?.name || "") +
      " · their current HP, Power, and conditions will be removed from the squad.",
    finish: m
      ? `${m.name} · ${m.score.mine} : ${m.score.opponent} · Round ${m.round}`
      : "",
  };
  const preview = useMemo(() => {
    if (d?.type !== "round" || !m) return null;
    const next = b.domain.Core.clone(m);
    b.domain.Core.nextRound(next);
    return next;
  }, [d?.type, m]);
  const already =
    m && (m.powerPhaseRound === m.round || m.basePowerRound === m.round);
  return (
    <Modal
      id="battle-dialog"
      className={
        "battle-dialog" +
        (d?.type === "fighter" ? " battle-character-dialog" : "")
      }
      label="Battle"
      open={!!d && (d.type === "choose-roster" || !!m)}
      onClose={() => {
        if (b.dialog) b.closeDialog();
      }}
    >
      <div id="battle-dialog-content">
        {d &&
          (d.type === "fighter" && f ? (
            <FighterDetail />
          ) : (
            <>
              <div className="dialog-heading">
                <div>
                  <h2>{titles[d.type]}</h2>
                  <p>{descriptions[d.type]}</p>
                </div>
                <button
                  className="quiet close"
                  data-bt="close-dialog"
                  aria-label="Close battle dialog"
                  onClick={b.closeDialog}
                >
                  ×
                </button>
              </div>
              {d.type === "choose-roster" &&
                (rosters.records.length ? (
                  <div className="battle-roster-choices">
                    {rosters.records.map((r) => (
                      <button
                        key={r.id}
                        data-bt="prepare"
                        data-roster={r.id}
                        onClick={() => b.prepare(r.id)}
                      >
                        <span>
                          <strong>{r.name}</strong>
                          <small>
                            {r.affiliation || "Unaffiliated"} ·{" "}
                            {count(r.characters.length, "character", "characters")} ·{" "}
                            {count(r.tactics.length, "tactic", "tactics")}
                          </small>
                        </span>
                        <span>→</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="empty">
                    <h3>Create a roster first</h3>
                    <p>
                      Build a roster in the "Rosters" section, then select a
                      squad for battle.
                    </p>
                    <button
                      className="primary"
                      data-bt="make-roster"
                      onClick={() => {
                        b.closeDialog();
                        rosters.open();
                      }}
                    >
                      Create roster →
                    </button>
                  </div>
                ))}
              {d.type === "conditions" && f && (
                <>
                  <div className="condition-grid">
                    {conditions.map(([name, label]) => (
                      <button
                        key={name}
                        data-bt="condition"
                        data-id={f.id}
                        data-condition={name}
                        aria-pressed={f.conditions.includes(name)}
                        className={
                          f.conditions.includes(name) ? "selected" : ""
                        }
                        onClick={() => b.condition(f.id, name)}
                      >
                        {f.conditions.includes(name) ? "✓" : "○"} {name}
                        <small>{label}</small>
                      </button>
                    ))}
                  </div>
                  <div className="fighter-immunities">
                    <span>Immune:</span>
                    {b.domain.Phase.immunities(m, f).map((name) => (
                      <span key={name} className="tag">
                        {name === "Special Conditions"
                          ? "All Special Conditions"
                          : name}
                      </span>
                    ))}
                  </div>
                  <form
                    id="battle-condition-form"
                    data-id={f.id}
                    onSubmit={(e) => {
                      e.preventDefault();
                      b.addCondition(f.id);
                    }}
                  >
                    <label className="field">
                      Custom condition
                      <input
                        name="condition"
                        maxLength={40}
                        placeholder="Token name"
                        value={b.customCondition}
                        onChange={(e) => b.setCustomCondition(e.target.value)}
                      />
                    </label>
                    <button type="submit">Add</button>
                  </form>
                  <div className="fighter-conditions">
                    {f.conditions
                      .filter((c) => !conditions.some(([name]) => name === c))
                      .map((c) => (
                        <button
                          key={c}
                          data-bt="condition"
                          data-id={f.id}
                          data-condition={c}
                          onClick={() => b.condition(f.id, c)}
                        >
                          {c} ×
                        </button>
                      ))}
                  </div>
                  <p className="battle-rule-note">
                    In the Power Phase, Poison, Stun, and immunities are applied
                    automatically.
                  </p>
                </>
              )}
              {d.type === "objectives" && f && (
                <>
                  <p className="battle-rule-note">
                    Number of objective tokens this character is holding. VP is
                    tracked separately.
                  </p>
                  <Counter
                    value={f.objectives}
                    label={f.name + " objectives"}
                    action="objective-counter"
                    attributes={{ "data-id": f.id }}
                    minusDisabled={f.objectives === 0}
                    plusDisabled={f.objectives === 20}
                  />
                  <button
                    className="primary"
                    data-bt="close-dialog"
                    onClick={b.closeDialog}
                  >
                    Done
                  </button>
                </>
              )}
              {d.type === "missions" && m && (
                <>
                  <MissionGrid setup={m.status !== "finished"} />
                  {["mine", "opponent"].map((side) => (
                    <React.Fragment key={side}>
                      <h3>{b.label(side)}: tactics</h3>
                      <TacticStrip
                        team={m[side]}
                        side={side}
                        readonly={m.status === "finished"}
                        scope="missions"
                      />
                    </React.Fragment>
                  ))}
                  {m.status !== "finished" && (
                    <button
                      data-bt="pick"
                      data-side="opponent"
                      data-kind="tactics"
                      onClick={() => b.openPicker("opponent", "tactics")}
                    >
                      Edit opponent's cards +
                    </button>
                  )}
                </>
              )}
              {d.type === "log" && m && <BattleLog match={m} />}
              {d.type === "round" && m && (
                <>
                  {b.domain.Core.allFighters(m).some(
                    (f) => f.status === "ready" && !f.acted,
                  ) && (
                    <div className="notice">
                      Still unactivated:{" "}
                      {b.domain.Core.allFighters(m)
                        .filter((f) => f.status === "ready" && !f.acted)
                        .map((f) => f.name)
                        .join(", ")}
                      .
                    </div>
                  )}
                  <ul className="round-plan">
                    <li>Clear "Activated" status on all fighters.</li>
                    {b.domain.Core.roundPlan(m).map((p, i) => (
                      <li key={i}>
                        {p.name}:{" "}
                        {p.action === "injured"
                          ? `Injured, HP ${p.hp}, clear conditions`
                          : "KO · no Injured side available"}
                        .
                      </li>
                    ))}
                    <li>Keep remaining HP, conditions, objectives, and tactics.</li>
                  </ul>
                  <label className="field">
                    Next round Priority
                    <Priority
                      id="round-priority"
                      value={b.roundPriority}
                      onChange={b.setRoundPriority}
                    />
                  </label>
                  <label className="check">
                    <input
                      id="round-power"
                      type="checkbox"
                      checked={b.roundPower}
                      onChange={(e) => b.setRoundPower(e.target.checked)}
                    />
                    Calculate Power Phase for the new round
                  </label>
                  <div id="round-power-preview" hidden={!b.roundPower}>
                    {preview && <PowerPreview match={preview} />}
                  </div>
                  <p className="battle-rule-note">
                    Fixed bonuses, Poison, Stun, and immunities are included in
                    the calculation. You select Priority manually.
                  </p>
                  <div className="actions">
                    <button data-bt="close-dialog" onClick={b.closeDialog}>
                      Back to battle
                    </button>
                    <button
                      className="primary"
                      data-bt="confirm-round"
                      data-round={m.round}
                      onClick={b.advance}
                    >
                      Start Round {m.round + 1}
                    </button>
                  </div>
                </>
              )}
              {d.type === "power" && m && (
                <>
                  {already && (
                    <div className="notice">
                      Power has already been applied this round. Applying again
                      will grant Power a second time.
                    </div>
                  )}
                  <PowerPreview match={m} />
                  <p className="battle-rule-note">
                    Includes fixed bonuses on the current card side, active
                    fixed leaderships, Poison, Stun, and immunities.
                  </p>
                  {already && (
                    <label className="check">
                      <input
                        id="power-repeat"
                        type="checkbox"
                        checked={b.powerRepeat}
                        onChange={(e) => b.setPowerRepeat(e.target.checked)}
                      />
                      Apply again this round
                    </label>
                  )}
                  <div className="actions">
                    <button data-bt="close-dialog" onClick={b.closeDialog}>
                      Cancel
                    </button>
                    <button
                      className="primary"
                      data-bt="confirm-power"
                      data-round={m.round}
                      disabled={already && !b.powerRepeat}
                      onClick={b.power}
                    >
                      Apply Power Phase
                    </button>
                  </div>
                </>
              )}
              {d.type === "remove" && f && (
                <div className="actions">
                  <button data-bt="close-dialog" onClick={b.closeDialog}>
                    Cancel
                  </button>
                  <button
                    className="primary"
                    data-bt="confirm-remove"
                    data-id={f.id}
                    data-side={d.side}
                    onClick={() => b.removeFighter(f.id, d.side, true)}
                  >
                    Remove fighter
                  </button>
                </div>
              )}
              {d.type === "finish" && m && (
                <>
                  <p className="battle-rule-note">
                    This battle will stay in history with its fighters, cards,
                    and log.
                  </p>
                  <p id="battle-finish-error" role="alert">
                    {b.error}
                  </p>
                  <div className="actions">
                    <button data-bt="close-dialog" onClick={b.closeDialog}>
                      Continue battle
                    </button>
                    <button
                      className="primary"
                      data-bt="confirm-finish"
                      onClick={b.finish}
                    >
                      Finish &amp; save
                    </button>
                  </div>
                </>
              )}
            </>
          ))}
      </div>
    </Modal>
  );
});
