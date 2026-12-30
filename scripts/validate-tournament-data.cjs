const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path");
const core = require("../tournaments/core.js");
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(process.argv[2], "utf8"), ctx);
const data = JSON.parse(JSON.stringify(ctx.window.ROSTER_ATLAS)),
  root = process.argv[3];
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json")));
const source = JSON.parse(fs.readFileSync(path.join(root, "results.json")));
const sourceRosters = JSON.parse(
  fs.readFileSync(path.join(root, "rosters.json")),
);

function stableJson(value) {
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value && typeof value === "object") {
    return (
      "{" +
      Object.keys(value)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + stableJson(value[k]))
        .join(",") +
      "}"
    );
  }
  return JSON.stringify(value);
}

function sourceSignature(original) {
  const rawText =
    (original.text_lists || []).join("\n\n") ||
    (original.status === "restricted" ? original.text || "" : "");
  if (original.status === "encoded") {
    const chars = original.lists.flatMap((group) =>
      (group.Characters || []).map((c) => [c.name, c.gems || []]),
    );
    const tactics = original.lists.flatMap((group) =>
      (group["Team Tactics"] || []).map((x) => x.name),
    );
    const crises = original.lists.flatMap((group) =>
      (group.Crises || []).map((x) => x.name),
    );
    const gems = original.lists.flatMap((group) =>
      (group["Infinity Gems"] || []).map(stableJson),
    );
    return JSON.stringify([
      original.event_id,
      original.participant_id,
      original.status,
      chars,
      tactics,
      crises,
      gems,
      rawText,
    ]);
  }
  return JSON.stringify([
    original.event_id,
    original.participant_id,
    original.status,
    rawText,
  ]);
}

const expectedSourceRosters = [];
const expectedCounts = new Map();
const seenSignatures = new Set();
for (const original of sourceRosters) {
  const sig = sourceSignature(original);
  if (seenSignatures.has(sig)) continue;
  seenSignatures.add(sig);
  expectedSourceRosters.push(original);
  const key = original.event_id + ":" + original.participant_id;
  expectedCounts.set(key, (expectedCounts.get(key) || 0) + 1);
}

assert(manifest.complete);
assert.equal(manifest.errors, 0);
assert.equal(data.meta.end, manifest.end);
assert(expectedSourceRosters.length <= manifest.roster_variants);
assert.equal(data.meta.rosters, expectedSourceRosters.length);
assert.equal(data.rosters.length, expectedSourceRosters.length);
assert.equal(new Set(data.rosters.map((r) => r.id)).size, data.rosters.length);
const appearances = new Map();
for (const r of data.rosters) {
  const key = r.eventId + ":" + r.playerId;
  if (!appearances.has(key)) appearances.set(key, []);
  appearances.get(key).push(r);
  assert(r.date <= manifest.end);
  assert(
    r.characterIds.every((id) => data.characters.some((c) => c.id === id)),
  );
  const score = core.performanceScore(r);
  assert.equal(r.performancePoints, score?.points ?? null);
}
assert.equal(appearances.size, manifest.results);
assert.equal(new Set(data.rosters.map((r) => r.eventId)).size, manifest.events);
for (const r of source) {
  const key = r.event_id + ":" + r.player_id;
  const rows = appearances.get(key);
  assert(rows?.length);
  assert.equal(rows.length, expectedCounts.get(key));
  assert(rows.length <= r.roster_count);
  assert(rows.every((x) => x.variantCount === rows.length));
  assert.deepEqual(
    rows.map((x) => x.variant),
    rows.map((_, i) => i + 1),
  );
  if (rows[0].performancePoints !== null)
    assert(
      Math.abs(
        rows.reduce((s, x) => s + x.pointsShare, 0) - rows[0].performancePoints,
      ) < 1e-7,
    );
}
assert.deepEqual(
  data.players.map((p) => p.id).sort(),
  [...new Set(data.rosters.map((r) => String(r.playerId)))].sort(),
);
const byId = new Map(data.rosters.map((r) => [r.id, r]));
for (const original of expectedSourceRosters) {
  const row = byId.get(
    `${original.event_id}-${original.participant_id}-${original.list_id}`,
  );
  assert(row);
  if (original.status === "encoded")
    assert.deepEqual(
      row.characters.map((c) => c.name),
      original.lists.flatMap((group) =>
        (group.Characters || []).map((c) => c.name),
      ),
    );
  if (row.characters.some((c) => !c.id))
    assert.equal(row.inventoryComplete, false);
}
assert.equal(JSON.stringify(core.scoreData(data)), JSON.stringify(data));
const deduped = manifest.roster_variants - data.rosters.length;
console.log(
  `Validated ${manifest.events} events, ${manifest.results} performances, ${data.rosters.length} rosters (${deduped} exact duplicates removed), ${data.players.length} players, signed scoring and variant weights.`,
);
