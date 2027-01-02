import { makeAutoObservable, observableRef } from "mobx";
import { words } from "./catalog.js";
import { createRosterCodeCodec } from "../roster-code.js";
import { latestGems } from "../validation.js";
import {
  defaultSquadPlanner,
  squadSettings,
  enumerateSquads,
} from "../squad-planner.js";
export const normalizeRoster = (r) => ({
  ...r,
  affiliation: r.affiliation || "",
  characters: [...r.characters],
  tactics: [...(r.tactics || [])],
  crises: [...(r.crises || [])],
  gems: [...(r.gems || [])],
  groups: [...(r.groups || [])],
});
export const cardStatus = (c) =>
  ({
    legal: "Standard: Legal",
    restricted: "Standard: Restricted",
    banned: "Standard: Banned",
    rotated: "Outside Standard",
  })[c?.standardTimelineStatus] || "Status unlisted";
export class RosterStore {
  draft = null;
  base = "";
  wasSaved = false;
  conflict = false;
  tab = "characters";
  error = "";
  filters = { query: "", affiliation: "", group: "", owned: false };
  picker = null;
  dialog = null;
  leave = null;
  cards = { tactics: [], crises: [], gems: [] };
  cardIndex = new Map();
  cardError = "";
  insights = null;
  codec = null;
  archiveAffiliations = [];
  squads = defaultSquadPlanner();
  constructor(library, catalog, ui) {
    this.library = library;
    this.catalog = catalog;
    this.ui = ui;
    makeAutoObservable(
      this,
      {
        library: false,
        catalog: false,
        ui: false,
        cards: observableRef,
        cardIndex: false,
        insights: false,
        codec: false,
        archiveAffiliations: observableRef,
        leave: false,
      },
      { autoBind: true },
    );
  }
  configure({
    cards,
    index,
    error,
    insights,
    archiveAffiliations,
    codeCards = cards,
  }) {
    this.cards = {
      tactics: cards.tactics || [],
      crises: cards.crises || [],
      gems: cards.gems || latestGems(codeCards?.tactics || []),
    };
    this.cardIndex = index;
    this.cardError = error;
    this.insights = insights;
    this.archiveAffiliations = archiveAffiliations;
    this.codec = createRosterCodeCodec({
      characters: this.catalog.rows,
      cards: codeCards,
      canonical: (kind, slug) => this.canonical(kind, slug),
    });
  }
  showCode(id, format = "mct") {
    const source = id ? this.records.find((r) => r.id === id) : this.draft;
    if (!source || !this.codec) return;
    this.dialog = {
      type: "code-export",
      id,
      title: "Roster Code",
      description: source.name || "Current draft",
      source: normalizeRoster(source),
      format,
      code: "",
      error: "",
    };
    this.setCodeFormat(format);
  }
  setCodeFormat(format) {
    const dialog = this.dialog;
    if (
      dialog?.type !== "code-export" ||
      !["mct", "companion"].includes(format)
    )
      return;
    dialog.format = format;
    dialog.error = "";
    dialog.code = "";
    try {
      dialog.code = this.codec.encode(dialog.source, format);
    } catch (error) {
      dialog.error = error.message;
    }
  }
  showCodeImport() {
    this.dialog = {
      type: "code-import",
      title: "Import Roster Code",
      description:
        "Paste a Jarvis / Longshanks code, Jarvis URL, or MCP Companion code.",
      text: "",
      error: "",
    };
  }
  setCodeInput(text) {
    if (this.dialog?.type !== "code-import") return;
    this.dialog.text = text;
    this.dialog.error = "";
  }
  importCode() {
    if (this.dialog?.type !== "code-import" || !this.codec) return false;
    const importDialog = this.dialog;
    let value;
    try {
      value = this.codec.decode(this.dialog.text);
    } catch (error) {
      this.dialog.error = error.message;
      return false;
    }
    this.requestLeave(() => {
      this.dialog = null;
      this.setDraft({ ...value, id: crypto.randomUUID() }, false, "");
      this.ui.actions.showRosterList(true);
      this.ui.notify("Roster opened. Review the list and save it.");
    });
    // Keep the import overlay's URL while the save/discard command is pending.
    if (this.dialog?.type === "leave") this.dialog.codeImport = importDialog;
    return true;
  }
  card(kind, slug) {
    return (
      this.cardIndex.get(kind + ":" + slug) ||
      (kind === "gems" ? this.cardIndex.get("tactics:" + slug) : undefined)
    );
  }
  canonical(kind, slug) {
    return this.card(kind, slug)?.slug || slug;
  }
  get dirty() {
    return !!this.draft && JSON.stringify(this.draft) !== this.base;
  }
  get records() {
    return this.library.snapshot.rosters;
  }
  get groups() {
    return this.library.snapshot.groups;
  }
  get affiliations() {
    return this.catalog.affiliations;
  }
  get visible() {
    return this.records
      .filter(
        (r) =>
          words(this.filters.query).every((q) =>
            words(r.name).some((w) => w.startsWith(q)),
          ) &&
          (!this.filters.affiliation ||
            r.affiliation === this.filters.affiliation) &&
          (!this.filters.group ||
            (this.filters.group === "__none__"
              ? !r.groups.length
              : r.groups.includes(this.filters.group))) &&
          (!this.filters.owned || (r.characters.length && !this.missing(r))),
      )
      .slice()
      .sort(
        (a, b) =>
          String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")) ||
          a.name.localeCompare(b.name),
      );
  }
  missing(r) {
    return [...new Set(r.characters)].filter(
      (slug) => !this.library.owned.has(slug),
    ).length;
  }
  crisisCount(r, type) {
    return r.crises.filter((slug) => this.card("crises", slug)?.type === type)
      .length;
  }
  setFilter(name, value) {
    this.filters[name] = value;
  }
  resetFilters() {
    this.filters = { query: "", affiliation: "", group: "", owned: false };
  }
  reset() {
    this.draft = null;
    this.conflict = false;
    this.picker = null;
    this.resetFilters();
    this.squads = defaultSquadPlanner();
  }
  setField(name, value) {
    if (!this.draft) return;
    this.draft[name] = value;
    if (this.draft.name.trim()) this.error = "";
  }
  setGroup(id, include) {
    if (this.draft)
      this.draft.groups = include
        ? [...new Set([...this.draft.groups, id])]
        : this.draft.groups.filter((g) => g !== id);
  }
  syncMembership(saved, slug, include) {
    if (this.draft?.id !== saved.id) return;
    this.choose("characters", slug, include);
    this.draft.updatedAt = saved.updatedAt;
    this.base = JSON.stringify(normalizeRoster(saved));
  }
  setTab(tab) {
    this.tab = tab;
  }
  requestLeave(next) {
    if (!this.dirty) {
      next();
      return;
    }
    this.leave = next;
    this.dialog = {
      type: "leave",
      title: "Unsaved Changes",
      description: "Save the roster or leave without saving.",
    };
  }
  navigate() {
    this.requestLeave(() => {
      this.draft = null;
      this.ui.actions.showRosterList();
    });
  }
  open(id) {
    this.requestLeave(() => {
      const r = id ? this.records.find((r) => r.id === id) : null;
      if (id && !r) {
        this.ui.notify("Roster no longer exists.");
        return;
      }
      this.setDraft(
        r || { id: crypto.randomUUID(), name: "", characters: [] },
        !!r,
      );
      this.ui.actions.showRosterList(true);
    });
  }
  setDraft(r, saved = false, base = null) {
    this.draft = normalizeRoster(r);
    this.base = base ?? JSON.stringify(this.draft);
    this.wasSaved = saved;
    this.conflict = false;
    this.tab = "characters";
    this.error = "";
    this.squads = defaultSquadPlanner();
  }
  get squadOptions() {
    return squadSettings(this.squads);
  }
  get squadCandidates() {
    return this.draft
      ? this.draft.characters.map((slug) =>
          this.catalog.rows.find((c) => c.slug === slug),
        )
      : [];
  }
  get squadVariants() {
    if (!this.draft || !this.squads.open) return null;
    // Keep the expensive enumeration independent of the selected group/page.
    return enumerateSquads(this.squadCandidates, {
      min: this.squads.min,
      from: this.squads.from,
      to: this.squads.to,
      required: this.squads.required,
      excluded: this.squads.excluded,
    });
  }
  setSquadField(name, value) {
    if (
      !this.draft ||
      !["open", "min", "from", "to", "threat", "limit"].includes(name)
    )
      return;
    this.squads[name] = value;
    if (["min", "from", "to", "threat"].includes(name)) this.squads.limit = 30;
  }
  normalizeSquadField(name) {
    if (["min", "from", "to"].includes(name))
      this.squads[name] = this.squadOptions[name];
  }
  setSquadRequired(slug, include) {
    if (!this.draft?.characters.includes(slug)) return;
    this.squads.required = include
      ? [...new Set([...this.squads.required, slug])]
      : this.squads.required.filter((s) => s !== slug);
    if (include)
      this.squads.excluded = this.squads.excluded.filter((s) => s !== slug);
    this.squads.limit = 30;
  }
  clearSquadRequired() {
    this.squads.required = [];
    this.squads.limit = 30;
  }
  setSquadExcluded(slug, include) {
    if (!this.draft?.characters.includes(slug)) return;
    this.squads.excluded = include
      ? [...new Set([...this.squads.excluded, slug])]
      : this.squads.excluded.filter((s) => s !== slug);
    if (include)
      this.squads.required = this.squads.required.filter((s) => s !== slug);
    this.squads.limit = 30;
  }
  clearSquadExcluded() {
    this.squads.excluded = [];
    this.squads.limit = 30;
  }
  resetSquadConditions() {
    this.squads = { ...defaultSquadPlanner(), open: true };
  }
  moreSquads() {
    this.squads.limit = Math.min(1024, this.squadOptions.limit + 30);
  }
  externalChanged() {
    if (!this.draft) return;
    const saved = this.records.find((r) => r.id === this.draft.id);
    if (
      (saved && JSON.stringify(normalizeRoster(saved)) !== this.base) ||
      (!saved && this.wasSaved)
    )
      this.conflict = true;
  }
  save(force = false) {
    if (!this.draft) return false;
    if (!this.draft.name.trim()) {
      this.error = "Give the roster a name.";
      return false;
    }
    if (this.conflict && !force) {
      this.dialog = {
        type: "conflict",
        title: "Roster Modified in Another Tab",
        description:
          "You can open the latest version or save your changes over it.",
      };
      return false;
    }
    const saved = normalizeRoster({
        ...this.draft,
        name: this.draft.name.trim(),
        updatedAt: new Date().toISOString(),
      }),
      records = this.records.slice(),
      index = records.findIndex((r) => r.id === saved.id);
    if (index < 0) records.unshift(saved);
    else records[index] = saved;
    if (!this.library.commit({ ...this.library.snapshot, rosters: records })) {
      this.ui.notify(this.library.error);
      return false;
    }
    this.draft = null;
    this.conflict = false;
    this.ui.notify("Roster saved");
    return true;
  }
  duplicate(id) {
    const r = this.records.find((r) => r.id === id);
    if (!r) return;
    this.requestLeave(() => {
      const copy = normalizeRoster({
        ...r,
        id: crypto.randomUUID(),
        name: r.name + " · copy",
        updatedAt: new Date().toISOString(),
      });
      if (
        !this.library.commit({
          ...this.library.snapshot,
          rosters: [copy, ...this.records],
        })
      ) {
        this.ui.notify(this.library.error);
        return;
      }
      this.setDraft(copy, true);
      this.ui.actions.showRosterList(true);
      this.ui.notify("Roster copy created");
    });
  }
  remove(id) {
    const r = this.records.find((r) => r.id === id);
    if (r)
      this.dialog = {
        type: "delete",
        id,
        title: "Delete Roster?",
        description:
          r.name + " will be deleted. Your collection and other rosters will remain.",
      };
  }
  confirmRemove(id) {
    if (
      !this.library.commit({
        ...this.library.snapshot,
        rosters: this.records.filter((r) => r.id !== id),
      })
    ) {
      this.ui.notify(this.library.error);
      return;
    }
    this.draft = null;
    this.dialog = null;
    this.ui.actions.showRosterList();
    this.ui.notify("Roster deleted");
  }
  openPicker(kind = this.tab, relatedTo = null) {
    this.picker = {
      kind,
      query: "",
      affiliation: "",
      owned: false,
      type: "",
      available: false,
      challenger: kind === "crises",
      sort: kind === "characters" || kind === "gems" ? "name" : "popularity",
      statsAffiliation: "",
      statsCharacter: relatedTo || "",
      relatedTo,
      relatedOnly: !!relatedTo,
    };
  }
  closePicker() {
    this.picker = null;
  }
  resetPickerFilters() {
    if (!this.picker) return;
    Object.assign(this.picker, {
      query: "",
      affiliation: "",
      owned: false,
      type: "",
      available: false,
      challenger: this.picker.kind === "crises",
      relatedOnly: false,
    });
  }
  setPicker(name, value) {
    if (!this.picker) return;
    this.picker[name] = value;
    if (name === "relatedTo") this.picker.relatedOnly = !!value;
  }
  choose(kind, slug, include) {
    if (!this.draft) return;
    this.draft[kind] = include
      ? [...new Set([...this.draft[kind], slug])]
      : this.draft[kind].filter((s) =>
          kind === "characters" ? s !== slug : this.canonical(kind, s) !== slug,
        );
    if (kind === "characters") {
      this.squads.required = this.squads.required.filter((s) =>
        this.draft.characters.includes(s),
      );
      this.squads.excluded = this.squads.excluded.filter((s) =>
        this.draft.characters.includes(s),
      );
      this.squads.limit = 30;
    }
  }
  removeItem(kind, slug) {
    this.choose(kind, slug, false);
  }
  get coverage() {
    const p = this.picker;
    return p && (p.kind === "tactics" || p.kind === "crises")
      ? this.insights?.statistics(p.kind, {
          affiliation: p.statsAffiliation,
          character: p.statsCharacter,
        })
      : null;
  }
  get pickerItems() {
    const p = this.picker;
    if (!p || !this.draft) return [];
    const kind = p.kind,
      coverage = this.coverage;
    let rows = (
      kind === "characters"
        ? this.catalog.rows.filter((c) => !c.isGrunt)
        : this.cards[kind]
    ).filter(
      (c) =>
        words(p.query).every((q) =>
          words(c.name + " " + (c.alterEgo || "")).some((w) => w.startsWith(q)),
        ) &&
        (!p.affiliation ||
          (kind === "characters"
            ? c.affiliations.some((a) => a.name === p.affiliation)
            : c.affiliation?.name === p.affiliation)) &&
        (!p.owned || this.library.owned.has(c.slug)) &&
        (!p.type || c.type === p.type) &&
        (!p.available ||
          ["legal", "restricted"].includes(c.standardTimelineStatus)) &&
        (!p.challenger || c.challengerStatus === "legal") &&
        (!p.relatedOnly ||
          this.ui.actions.relatedCard(c, this.catalog.byId.get(p.relatedTo))),
    );
    if (kind !== "characters")
      rows = rows.slice().sort((a, b) => {
        const av = coverage?.cards.get(a.slug),
          bv = coverage?.cards.get(b.slug),
          metric =
            p.sort === "points"
              ? "points"
              : p.sort === "average"
                ? "average"
                : "share";
        return (
          (p.sort === "name" ? 0 : (bv?.[metric] || 0) - (av?.[metric] || 0)) ||
          a.name.localeCompare(b.name, "en") ||
          a.slug.localeCompare(b.slug)
        );
      });
    return rows.map((c) => ({
      card: c,
      chosen: this.draft[kind].some((s) =>
        kind === "characters"
          ? s === c.slug
          : this.canonical(kind, s) === c.slug,
      ),
      stats: coverage?.cards.get(c.slug),
      owners: kind === "tactics" ? this.insights?.owners(c.slug) || [] : [],
      status:
        kind === "characters" ? this.library.status(c.slug) : cardStatus(c),
    }));
  }
  get notes() {
    const r = this.draft;
    if (!r) return [];
    const notes = [];
    if (r.tournamentSource) {
      const s = r.tournamentSource;
      if (s.incomplete)
        notes.push(
          "The original list was not fully recognized. Verify the roster against the source.",
        );
      if (s.unresolved?.length)
        notes.push("Could not import: " + s.unresolved.join("; ") + ".");
      if (s.gems?.length)
        notes.push(
          "Infinity Gems from original: " +
            s.gems.map((c) => c.name + ": " + c.gems.join(", ")).join("; ") +
            ". Saved in source data.",
        );
    }
    if (
      r.characters.length > 10 ||
      r.tactics.length > 10 ||
      this.crisisCount(r, "Secure") > 5 ||
      this.crisisCount(r, "Extraction") > 5
    )
      notes.push("Roster has more entries than a standard roster.");
    const restricted = r.tactics
      .map((s) => this.card("tactics", s))
      .filter((c) => c?.standardTimelineStatus === "restricted");
    if (restricted.length)
      notes.push(
        "Restricted tactics: " +
          restricted.map((c) => c.name).join(", ") +
          ". Check the limits for your selected format.",
      );
    for (const kind of ["tactics", "crises", "gems"]) {
      const bad = r[kind]
        .map((s) => this.card(kind, s))
        .filter(
          (c) =>
            c && !["legal", "restricted"].includes(c.standardTimelineStatus),
        );
      if (bad.length)
        notes.push(
          (kind === "tactics"
            ? "Tactics"
            : kind === "crises"
              ? "Crises"
              : "Infinity Gems") +
            " outside Standard: " +
            bad.map((c) => c.name).join(", ") +
            ".",
        );
    }
    return notes;
  }
  showGroups() {
    this.dialog = {
      type: "groups",
      title: "Roster Groups",
      description: "A roster can belong to multiple groups.",
    };
  }
  groupForm(id) {
    const g = this.groups.find((g) => g.id === id);
    this.dialog = {
      returnToGroups: this.dialog?.type === "groups",
      type: "group",
      id,
      name: g?.name || "",
      title: g ? "Rename Group" : "New Group",
      description: "For example: tournament, testing, or favorites.",
    };
  }
  editGroupName(name) {
    if (this.dialog) this.dialog.name = name;
  }
  cancelGroup() {
    if (this.dialog?.returnToGroups) this.showGroups();
    else this.closeDialog();
  }
  saveGroup() {
    const { id, returnToGroups } = this.dialog,
      name = this.dialog.name.trim();
    if (!name) return;
    if (
      this.groups.some(
        (g) => g.id !== id && words(g.name).join(" ") === words(name).join(" "),
      )
    ) {
      this.ui.notify("A group with this name already exists.");
      return;
    }
    const group = { id: id || crypto.randomUUID(), name };
    const groups = id
      ? this.groups.map((g) => (g.id === id ? group : g))
      : [...this.groups, group];
    if (!this.library.commit({ ...this.library.snapshot, groups })) {
      this.ui.notify(this.library.error);
      return;
    }
    if (!id && this.draft) this.setGroup(group.id, true);
    if (returnToGroups) this.showGroups();
    else this.dialog = null;
    this.ui.notify(id ? "Group renamed" : "Group created");
  }
  removeGroup(id) {
    const g = this.groups.find((g) => g.id === id);
    if (g)
      this.dialog = {
        type: "delete-group",
        id,
        title: "Delete Group?",
        description:
          g.name + ". Rosters will remain; only this tag will be removed.",
      };
  }
  confirmRemoveGroup(id) {
    const next = {
      ...this.library.snapshot,
      groups: this.groups.filter((g) => g.id !== id),
      rosters: this.records.map((r) => ({
        ...r,
        groups: r.groups.filter((g) => g !== id),
      })),
    };
    if (!this.library.commit(next)) {
      this.ui.notify(this.library.error);
      return;
    }
    if (this.draft) this.setGroup(id, false);
    if (this.filters.group === id) this.filters.group = "";
    this.showGroups();
  }
  closeDialog() {
    this.dialog = null;
    this.leave = null;
  }
  leaveWith(save) {
    if (save && !this.save()) return;
    if (!save) this.draft = null;
    const next = this.leave;
    this.dialog = null;
    this.leave = null;
    next?.();
  }
  forceSave() {
    if (!this.save(true)) return;
    const next = this.leave;
    this.dialog = null;
    this.leave = null;
    if (next) next();
    else this.ui.actions.showRosterList();
  }
  reloadDraft() {
    const id = this.draft.id;
    this.draft = null;
    this.closeDialog();
    this.open(id);
  }
}
