import { latestGems } from "./validation.js";

const MAX_CODE_LENGTH = 20000;
const MAX_ITEMS = 200;
const kinds = ["characters", "tactics", "crises", "gems"];
const labels = {
  characters: "Character",
  tactics: "Tactic",
  crises: "Crisis",
  gems: "Infinity Gem",
};

// Exchange only roster membership and labels, never local IDs, groups or ownership.
export function createRosterCodeCodec({
  characters,
  cards,
  canonical = (_kind, slug) => slug,
}) {
  const bySlug = new Map();
  const byCode = new Map();
  const rawTactics = cards?.tactics || [];
  const rawGems = [
    ...(cards?.gems || []),
    ...rawTactics.filter((row) => row.isInfinityGem),
  ];
  const gemFamilies = new Map(
    latestGems(rawGems).map((row) => [row.cardFamily || row.name, row.slug]),
  );
  const rowsByKind = {
    characters: characters || [],
    tactics: rawTactics.filter((row) => !row.isInfinityGem),
    crises: cards?.crises || [],
    gems: rawGems,
  };
  const resolveSlug = (kind, row) => {
    if (kind === "characters") return row.slug;
    const mapped = canonical(kind, row.slug);
    if (mapped !== row.slug) return mapped;
    if (kind === "gems") {
      const viaTactics = canonical("tactics", row.slug);
      if (viaTactics !== row.slug) return viaTactics;
      return gemFamilies.get(row.cardFamily || row.name) || row.slug;
    }
    return row.slug;
  };
  for (const kind of kinds) {
    for (const row of rowsByKind[kind]) {
      const slug = resolveSlug(kind, row);
      bySlug.set(kind + ":" + row.slug, { ...row, slug });
      if (!/^\d{8}$/.test(row.exportCode ?? "")) continue;
      const entry = {
        kind,
        slug,
        name: row.name,
        unsupported: !!row.isGrunt,
      };
      const old = byCode.get(row.exportCode);
      if (old?.unsupported && entry.unsupported) continue;
      if (old && (old.kind !== kind || old.slug !== slug)) old.ambiguous = true;
      else if (!old) byCode.set(row.exportCode, entry);
    }
  }

  function normalize(roster) {
    if (
      !roster ||
      typeof roster !== "object" ||
      typeof roster.name !== "string" ||
      roster.name.length > 100 ||
      typeof roster.affiliation !== "string" ||
      roster.affiliation.length > 150
    )
      throw Error("Invalid roster name or affiliation in code.");
    const result = {
      name: roster.name,
      affiliation: roster.affiliation,
      groups: [],
    };
    for (const kind of kinds) {
      const ids =
        kind === "gems" && roster[kind] === undefined ? [] : roster[kind];
      if (
        !Array.isArray(ids) ||
        ids.length > MAX_ITEMS ||
        ids.some((id) => typeof id !== "string" || id.length > 150)
      )
        throw Error("Invalid roster contents in code.");
      result[kind] = [];
      for (const id of ids) {
        const row = bySlug.get(kind + ":" + id);
        if (!row) throw Error(`${labels[kind]} not found in catalog: ${id}`);
        if (row.isGrunt)
          throw Error(
            "This card is not supported in a roster: " + row.name,
          );
        if (result[kind].includes(row.slug)) {
          if (kind === "characters")
            throw Error("Duplicate character: " + row.name);
          continue; // Different printings of a tactic/crisis/gem are one roster member.
        }
        result[kind].push(row.slug);
      }
    }
    return result;
  }

  function encode(roster, format = "mct") {
    const value = normalize(roster);
    let code;
    if (format === "companion") {
      const payload = [
        value.name,
        value.affiliation,
        value.characters,
        value.tactics,
        value.crises,
      ];
      if (value.gems.length) payload.push(value.gems);
      const bytes = new TextEncoder().encode(JSON.stringify(payload));
      if (bytes.length > MAX_CODE_LENGTH)
        throw Error("Roster is too large for a code.");
      code =
        "MCP1." +
        btoa(String.fromCharCode(...bytes))
          .replace(/\+/g, "-")
          .replace(/\//g, "_")
          .replace(/=+$/, "");
    } else if (format === "mct") {
      const missing = [];
      const tokens = kinds.flatMap((kind) =>
        value[kind].map((slug) => {
          const row = bySlug.get(kind + ":" + slug);
          if (!row?.exportCode || byCode.get(row.exportCode)?.ambiguous)
            missing.push(row?.name || slug);
          return row?.exportCode;
        }),
      );
      if (missing.length)
        throw Error(
          "No Jarvis code for: " +
            missing.join(", ") +
            ". Choose the MCP Companion format.",
        );
      if (!tokens.length)
        throw Error("Add characters or cards to the roster first.");
      if (tokens.length > MAX_ITEMS)
        throw Error("Roster is too large for a Jarvis code.");
      code = tokens.join(",");
    } else throw Error("Unknown roster code format.");
    if (code.length > MAX_CODE_LENGTH)
      throw Error("Roster is too large for a code.");
    return code;
  }

  function decode(text) {
    if (typeof text !== "string" || text.length > MAX_CODE_LENGTH)
      throw Error("Roster code is too long.");
    let code = text.trim();
    if (!code) throw Error("Paste a roster code.");
    if (/^MCP\d+\./.test(code)) {
      if (!code.startsWith("MCP1."))
        throw Error("This roster code version is not supported yet.");
      let value;
      try {
        if (!/^MCP1\.[A-Za-z0-9_-]+$/.test(code)) throw Error();
        const binary = atob(
          code.slice(5).replace(/-/g, "+").replace(/_/g, "/"),
        );
        value = JSON.parse(
          new TextDecoder("utf-8", { fatal: true }).decode(
            Uint8Array.from(binary, (c) => c.charCodeAt(0)),
          ),
        );
      } catch {
        throw Error("MCP Companion code is corrupted. Copy the entire code.");
      }
      if (!Array.isArray(value) || (value.length !== 5 && value.length !== 6))
        throw Error("Invalid roster contents in code.");
      const [name, affiliation, characters, tactics, crises, gems = []] = value;
      return normalize({ name, affiliation, characters, tactics, crises, gems });
    }
    if (/^https?:\/\//i.test(code)) {
      try {
        const url = new URL(code);
        if (
          url.hostname !== "www.jarvis-protocol.com" &&
          url.hostname !== "jarvis-protocol.com"
        )
          throw Error();
        code = url.searchParams.get("mctCode") || "";
      } catch {
        throw Error("Paste a roster code or a Jarvis link with mctCode.");
      }
    }
    const tokens = code.split(",").map((token) => token.trim());
    if (
      tokens.length > MAX_ITEMS ||
      tokens.some((token) => !/^\d{8}(-\d{8})*$/.test(token))
    )
      throw Error(
        "A Jarvis code consists of comma-separated 8-digit card codes. Make sure the full code was copied.",
      );
    const partsList = tokens.map((token) => token.split("-"));
    const allParts = partsList.flat();
    if (allParts.length > MAX_ITEMS)
      throw Error("Roster is too large for a Jarvis code.");
    const unknown = allParts.filter((part) => !byCode.has(part));
    if (unknown.length)
      throw Error("Unknown card codes: " + [...new Set(unknown)].join(", "));
    const roster = {
      name: "Imported Roster",
      affiliation: "",
      characters: [],
      tactics: [],
      crises: [],
      gems: [],
    };
    for (let i = 0; i < partsList.length; i++) {
      const items = partsList[i].map((part) => {
        const item = byCode.get(part);
        if (item.ambiguous) throw Error("Ambiguous card code: " + part);
        if (item.unsupported)
          throw Error(
            "This card is not supported in a roster: " + item.name,
          );
        return item;
      });
      if (items.length === 1) {
        roster[items[0].kind].push(items[0].slug);
      } else {
        const [holder, ...attached] = items;
        if (
          holder.kind !== "characters" ||
          attached.some((item) => item.kind !== "gems")
        )
          throw Error("Invalid character-gem code: " + tokens[i]);
        roster.characters.push(holder.slug);
        for (const gem of attached) roster.gems.push(gem.slug);
      }
    }
    return normalize(roster);
  }
  return { encode, decode };
}
