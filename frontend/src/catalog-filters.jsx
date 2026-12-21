import React, { useState } from "react";
import { observer } from "mobx-react-lite";
import { catalog, actions } from "./stores/index.js";
import { CHARACTER_ROLES } from "./character-roles.js";
import { MODEL_STAGES } from "./model-progress.js";
import { RoleFilterChoices } from "./character-roles.jsx";
import {
  CONDITIONS,
  TRAITS,
  EFFECTS,
  COMPARATORS,
  compactFilters,
  defaultFilters,
} from "./catalog-filters.js";

// Keep restrictions visible even when the large advanced panel is closed.
export const CatalogActiveFilters = observer(function CatalogActiveFilters() {
  const chips = [];
  const add = (id, label, remove) => chips.push({ id, label, remove });
  if (catalog.query)
    add("query", `Search: ${catalog.query}`, () =>
      catalog.setFilter("query", ""),
    );
  if (catalog.affiliation)
    add("affiliation", catalog.affiliation, () =>
      catalog.setFilter("affiliation", ""),
    );
  if (catalog.threat)
    add("threat", `Threat: ${catalog.threat}`, () =>
      catalog.setFilter("threat", ""),
    );
  if (catalog.onlyOwned)
    add("owned", "Owned", () => {
      catalog.setFilter("onlyOwned", false);
      actions.catalogMode(false);
    });
  const labels = {
    affiliations: "Affiliation",
    roles: "Role",
    tags: "Trait",
    hobbyStage: "Model stage",
    minThreat: "Threat min",
    maxThreat: "Threat max",
    minStamina: "Stamina min",
    physicalDefense: "Physical min",
    energyDefense: "Energy min",
    mysticDefense: "Mystic min",
    sizes: "Size",
    speeds: "Speed",
    baseSizes: "Base, mm",
    timeline: "Timeline",
    leaders: "Leaders only",
    hideUnreleased: "Released only",
    missing: "Not owned",
    allRoles: "All selected roles",
    allAffiliations: "All selected affiliations",
    allAttacks: "All attack blocks",
  };
  const names = new Map([
    ...TRAITS,
    ...EFFECTS,
    ...MODEL_STAGES,
    ...CHARACTER_ROLES.map((r) => [r.id, r.label]),
  ]);
  const defaults = defaultFilters();
  for (const [key, value] of Object.entries(compactFilters(catalog.filters))) {
    if (["sort", "descending"].includes(key)) continue;
    if (key === "attacks") {
      add(key, `Attacks: ${value.length}`, () =>
        catalog.setAdvanced(key, defaults.attacks),
      );
    } else if (Array.isArray(value)) {
      for (const item of value)
        add(
          `${key}-${item}`,
          `${labels[key]}: ${names.get(item) || item}`,
          () => catalog.toggleAdvanced(key, item),
        );
    } else {
      const text =
        key === "hobbyStage" && value === "unset"
          ? "Unset"
          : names.get(value) || value;
      add(
        key,
        typeof value === "boolean" ? labels[key] : `${labels[key]}: ${text}`,
        () => catalog.setAdvanced(key, defaults[key]),
      );
    }
  }
  return chips.length ? (
    <div
      className="active-filters"
      role="group"
      aria-label="Active character filters"
    >
      {chips.map(({ id, label, remove }) => (
        <button
          type="button"
          key={id}
          title={label}
          aria-label={`Remove filter: ${label}`}
          onClick={remove}
        >
          <span>{label}</span>
          <span aria-hidden="true">×</span>
        </button>
      ))}
    </div>
  ) : null;
});

function Choices({ label, choices, selected, onToggle }) {
  return (
    <fieldset className="catalog-choice-field">
      <legend>{label}</legend>
      <div className="catalog-choices">
        {choices.map((choice) => {
          const [value, text] = Array.isArray(choice)
            ? choice
            : [choice, choice];
          return (
            <button
              type="button"
              key={value}
              aria-pressed={selected.includes(value)}
              onClick={() => onToggle(value)}
            >
              {text}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
function Check({ children, checked, onChange }) {
  return (
    <label className="check catalog-filter-check">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {children}
    </label>
  );
}
function NumberField({ label, value, onChange, max = 99 }) {
  return (
    <label className="catalog-number-field">
      <span>{label}</span>
      <input
        type="number"
        min="0"
        max={max}
        placeholder="Any"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
function Group({ title, children, open = false }) {
  return (
    <details
      data-ui-disclosure
      className="catalog-filter-group"
      open={open || undefined}
    >
      <summary>{title}</summary>
      <div className="catalog-filter-group-body">{children}</div>
    </details>
  );
}
function ConditionChoices({ immune, selected, onToggle }) {
  return (
    <fieldset className="catalog-choice-field">
      <legend>{immune ? "Immune to" : "Inflicts conditions"}</legend>
      <div className="catalog-choices">
        {CONDITIONS.map((condition) => {
          const name = condition[0].toUpperCase() + condition.slice(1),
            key = immune ? "immuneTo" + name : condition;
          return (
            <button
              type="button"
              key={key}
              aria-pressed={selected.includes(key)}
              onClick={() => onToggle(key)}
            >
              <img
                src={`assets/conditions/${condition}.png`}
                alt=""
                width="24"
                height="24"
              />
              {name}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
function AttackFilter({ attack: a, index, update, remove }) {
  return (
    <fieldset className="catalog-attack-filter" data-attack-matcher={a.id}>
      <legend>Attack {index + 1}</legend>
      <div className="catalog-attack-numbers">
        {[
          ["range", "Range"],
          ["strength", "Strength"],
        ].map(([key, label]) => (
          <div className="catalog-attack-number" key={key}>
            <NumberField
              label={label}
              value={a[key]}
              onChange={(value) => update(key, value)}
            />
            <label>
              <span className="sr-only">{label}: comparison</span>
              <select
                aria-label={`${label}: comparison`}
                value={a[key + "Op"]}
                onChange={(e) => update(key + "Op", e.target.value)}
              >
                {COMPARATORS.map(([op, text]) => (
                  <option key={op} value={op}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ))}
      </div>
      <Choices
        label="Attack type"
        choices={[
          ["physical", "Physical"],
          ["energy", "Energy"],
          ["mystic", "Mystic"],
        ]}
        selected={a.types}
        onToggle={(value) =>
          update(
            "types",
            a.types.includes(value)
              ? a.types.filter((t) => t !== value)
              : [...a.types, value],
          )
        }
      />
      <Choices
        label="Attack shape"
        choices={[
          ["area", "Area"],
          ["beam", "Beam"],
        ]}
        selected={[a.shape]}
        onToggle={(value) => update("shape", a.shape === value ? "" : value)}
      />
      <button
        type="button"
        className="quiet catalog-remove-attack"
        onClick={remove}
      >
        Remove block {index + 1}
      </button>
    </fieldset>
  );
}
export const CatalogFilters = observer(function CatalogFilters() {
  const f = catalog.filters,
    [tag, setTag] = useState("");
  const change = catalog.setAdvanced;
  const toggle = (key, value) => catalog.toggleAdvanced(key, value);
  const toggleTag = (value) => toggle("tags", value);
  const knownTags = [
    ...new Set([
      ...catalog.tags,
      ...TRAITS.map((t) => t[0]),
      ...EFFECTS.map((t) => t[0]),
    ]),
  ].sort();
  const selectedAffiliations = catalog.selectedAffiliations;
  return (
    <details
      data-ui-disclosure
      className="catalog-advanced"
      open={catalog.filtersOpen}
      onToggle={(e) => catalog.setFilter("filtersOpen", e.currentTarget.open)}
    >
      <summary>
        Character Filters{" "}
        {catalog.activeFilterCount > 0 && (
          <span className="catalog-filter-count">
            {catalog.activeFilterCount}
          </span>
        )}
      </summary>
      <div className="catalog-filter-sections">
        <p className="muted">
          Filters across different sections combine (AND). Multiple values in
          one row match any selected option (OR).
        </p>
        <Group title="Roles" open>
          <RoleFilterChoices
            selected={f.roles}
            onToggle={(id) => toggle("roles", id)}
          />
          <Check checked={f.allRoles} onChange={(v) => change("allRoles", v)}>
            Match all selected roles
          </Check>
          {f.roles.length > 0 && (
            <button
              type="button"
              className="quiet"
              onClick={() => change("roles", [])}
            >
              Clear roles
            </button>
          )}
        </Group>
        <Group title="Affiliations">
          <Choices
            label="Character affiliations"
            choices={catalog.affiliations}
            selected={selectedAffiliations}
            onToggle={catalog.toggleAffiliation}
          />
          <Check
            checked={f.allAffiliations}
            onChange={(v) => change("allAffiliations", v)}
          >
            Belongs to all selected affiliations
          </Check>
          <Check checked={f.leaders} onChange={(v) => change("leaders", v)}>
            Leaders only, including leadership via Team Tactics
          </Check>
        </Group>
        <Group title="Stats">
          <div className="catalog-filter-numbers">
            <NumberField
              label="Threat min"
              value={f.minThreat}
              max={20}
              onChange={(v) => change("minThreat", v)}
            />
            <NumberField
              label="Threat max"
              value={f.maxThreat}
              max={20}
              onChange={(v) => change("maxThreat", v)}
            />
            <NumberField
              label="Stamina min"
              value={f.minStamina}
              onChange={(v) => change("minStamina", v)}
            />
          </div>
          <Choices
            label="Character Size"
            choices={[1, 2, 3, 4, 5]}
            selected={f.sizes}
            onToggle={(v) => toggle("sizes", v)}
          />
          <Choices
            label="Speed"
            choices={["S", "M", "L"]}
            selected={f.speeds}
            onToggle={(v) => toggle("speeds", v)}
          />
          <p className="muted">
            Defense at least the specified value. Stats from the primary Healthy
            side.
          </p>
          <div className="catalog-filter-numbers">
            {[
              ["physicalDefense", "Physical min"],
              ["energyDefense", "Energy min"],
              ["mysticDefense", "Mystic min"],
            ].map(([key, label]) => (
              <NumberField
                key={key}
                label={label}
                value={f[key]}
                max={20}
                onChange={(v) => change(key, v)}
              />
            ))}
          </div>
        </Group>
        <Group title="Attacks">
          <p className="muted">
            All conditions within a block must match a single attack. Includes
            both sides and all forms of the card.
          </p>
          <Check
            checked={f.allAttacks}
            onChange={(v) => change("allAttacks", v)}
          >
            Must match every attack block
          </Check>
          <div className="catalog-attack-filters">
            {f.attacks.map((a, index) => (
              <AttackFilter
                key={a.id}
                attack={a}
                index={index}
                update={(key, value) => catalog.updateAttack(a.id, key, value)}
                remove={() => catalog.removeAttack(a.id)}
              />
            ))}
          </div>
          <button
            type="button"
            disabled={f.attacks.length >= 20}
            onClick={catalog.addAttack}
          >
            Add attack block
          </button>
        </Group>
        <Group title="Abilities & Innate Traits">
          <Choices
            label="Must have all selected traits"
            choices={TRAITS}
            selected={f.tags}
            onToggle={toggleTag}
          />
        </Group>
        <Group title="Game Mechanics & Effects">
          <Choices
            label="Must have all selected effects"
            choices={EFFECTS}
            selected={f.tags}
            onToggle={toggleTag}
          />
        </Group>
        <Group title="Special Conditions & Immunities">
          <ConditionChoices selected={f.tags} onToggle={toggleTag} />
          <ConditionChoices immune selected={f.tags} onToggle={toggleTag} />
        </Group>
        <Group title="Other Filters">
          <Choices
            label="Base size"
            choices={[
              [35, "35 mm"],
              [50, "50 mm"],
              [65, "65 mm"],
            ]}
            selected={f.baseSizes}
            onToggle={(v) => toggle("baseSizes", v)}
          />
          <Choices
            label="Format / Timeline"
            choices={[
              ["standard", "Standard"],
              ["extended", "Extended"],
              ["2024", "2024"],
              ["2025", "2025"],
              ["2026", "2026"],
            ]}
            selected={[f.timeline]}
            onToggle={(v) => change("timeline", v)}
          />
          <Check
            checked={f.hideUnreleased}
            onChange={(v) => change("hideUnreleased", v)}
          >
            Hide unreleased
          </Check>
          <Check checked={f.missing} onChange={(v) => change("missing", v)}>
            Not in my collection
          </Check>
        </Group>
        <Group title="All Tags">
          <p className="muted">
            Selected tags are combined (AND). You can also type #flight or
            !#flight in the search box.
          </p>
          <form
            className="catalog-tag-add"
            onSubmit={(e) => {
              e.preventDefault();
              if (knownTags.includes(tag) && !f.tags.includes(tag))
                toggleTag(tag);
              setTag("");
            }}
          >
            <label>
              <span className="sr-only">Find tag</span>
              <input
                list="catalog-tag-options"
                placeholder="Find tag…"
                value={tag}
                onChange={(e) => setTag(e.target.value)}
              />
            </label>
            <datalist id="catalog-tag-options">
              {knownTags.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
            <button
              type="submit"
              disabled={!knownTags.includes(tag) || f.tags.includes(tag)}
            >
              Add tag
            </button>
          </form>
          <div className="catalog-choices">
            {f.tags.map((t) => (
              <button
                type="button"
                key={t}
                aria-label={`Remove tag ${t}`}
                onClick={() => toggleTag(t)}
              >
                {t} ×
              </button>
            ))}
          </div>
        </Group>
        <div className="catalog-sort-fields">
          <label>
            Sort by
            <select
              aria-label="Sort characters"
              value={f.sort}
              onChange={(e) => change("sort", e.target.value)}
            >
              <option value="name">Alphabetical</option>
              <option value="threat">Threat</option>
              <option value="releaseDate">Release date</option>
              <option value="boxSet">Box set</option>
            </select>
          </label>
          <Check
            checked={f.descending}
            onChange={(v) => change("descending", v)}
          >
            Descending
          </Check>
        </div>
      </div>
    </details>
  );
});
