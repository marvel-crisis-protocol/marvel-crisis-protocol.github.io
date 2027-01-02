import { validModelStage } from "./model-progress.js";
export function validateLibrary(data, characters) {
  if (
    data?.version !== 1 ||
    !Array.isArray(data.owned) ||
    !Array.isArray(data.rosters)
  )
    throw Error("File is not compatible with this app.");
  if (data.owned.some((slug) => !characters.has(slug)))
    throw Error("File contains unknown characters.");
  if (
    data.hobbyProgress !== undefined &&
    (!data.hobbyProgress ||
      typeof data.hobbyProgress !== "object" ||
      Array.isArray(data.hobbyProgress) ||
      Object.entries(data.hobbyProgress).some(
        ([slug, stage]) => !characters.has(slug) || !validModelStage(stage),
      ))
  )
    throw Error("Invalid model assembly/painting stages.");
  const ids = new Set();
  for (const r of data.rosters) {
    if (
      typeof r.id !== "string" ||
      ids.has(r.id) ||
      typeof r.name !== "string" ||
      (r.affiliation !== undefined && typeof r.affiliation !== "string") ||
      !Array.isArray(r.characters) ||
      r.characters.some((slug) => !characters.has(slug))
    )
      throw Error("Could not read rosters.");
    ids.add(r.id);
  }
  if (data.groups !== undefined && !Array.isArray(data.groups))
    throw Error("Could not read groups.");
  const groupIds = new Set();
  for (const g of data.groups || []) {
    if (
      typeof g.id !== "string" ||
      groupIds.has(g.id) ||
      typeof g.name !== "string"
    )
      throw Error("Invalid roster group.");
    groupIds.add(g.id);
  }
  for (const r of data.rosters) {
    for (const field of ["tactics", "crises", "gems", "groups"])
      if (
        r[field] !== undefined &&
        (!Array.isArray(r[field]) ||
          r[field].some((id) => typeof id !== "string"))
      )
        throw Error("Invalid roster contents.");
    if ((r.groups || []).some((id) => !groupIds.has(id)))
      throw Error("Roster references an unknown group.");
  }
  for (const field of ["wishlist", "purchasedSets"]) {
    const value = data[field];
    if (
      value !== undefined &&
      (!Array.isArray(value) ||
        value.length > 2000 ||
        value.some(
          (code) => typeof code !== "string" || !/^[A-Z0-9]{1,32}$/.test(code),
        ))
    )
      throw Error("Could not read planned purchases.");
  }
  if (
    data.albumOrder !== undefined &&
    (!Array.isArray(data.albumOrder) ||
      data.albumOrder.length > 5000 ||
      data.albumOrder.some(
        (key) => typeof key !== "string" || !/^[a-z0-9-]{1,120}$/.test(key),
      ))
  )
    throw Error("Could not read tactics album order.");
  if (
    data.looseTactics !== undefined &&
    (!Array.isArray(data.looseTactics) ||
      data.looseTactics.length > 2000 ||
      data.looseTactics.some(
        (slug) => typeof slug !== "string" || !/^[a-z0-9-]{1,120}$/.test(slug),
      ))
  )
    throw Error("Could not read loose tactics cards.");
  if (
    data.manuallyOwned !== undefined &&
    (!Array.isArray(data.manuallyOwned) ||
      data.manuallyOwned.length > 2000 ||
      data.manuallyOwned.some((slug) => !characters.has(slug)))
  )
    throw Error("Could not read collection ownership flags.");
}
function latestByFamily(rows, keep) {
  const families = new Map(),
    rank = (c) =>
      Number(!c.updatedBy && !c.replacedBy) * 8 +
      Number(!c.variantOf) * 4 +
      Number(c.setSymbol === c.latestSetSymbol);
  for (const c of rows) {
    if (!keep(c)) continue;
    const family = c.cardFamily || c.name,
      old = families.get(family);
    if (!old || rank(c) > rank(old)) families.set(family, c);
  }
  return [...families.values()].sort((a, b) =>
    a.name.localeCompare(b.name, "en"),
  );
}
export function latestCards(rows) {
  return latestByFamily(rows, (c) => !c.isInfinityGem);
}
export function latestGems(rows) {
  return latestByFamily(rows, (c) => !!c.isInfinityGem);
}
