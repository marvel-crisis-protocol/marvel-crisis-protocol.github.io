const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  vm = require("node:vm"),
  { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");

function loadData(filePath) {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(filePath, "utf8"), ctx);
  return JSON.parse(JSON.stringify(ctx.window.ROSTER_ATLAS));
}

test("prepare-tournament-data deduplicates exact duplicate submissions per performance", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-dedup-"));
  const source = path.join(tmp, "source");
  const out = path.join(tmp, "out");
  fs.mkdirSync(source);
  try {
    const encodedA = {
      Characters: [{ name: "Wong", gems: [] }],
      "Team Tactics": [{ name: "Patch Up" }],
      Crises: [{ name: "Infinity Formula Goes Missing!" }],
      "Infinity Gems": [],
    };
    const encodedB = {
      Characters: [{ name: "Hulk (Bruce Banner)", gems: [] }],
      "Team Tactics": [{ name: "Patch Up" }],
      Crises: [{ name: "Infinity Formula Goes Missing!" }],
      "Infinity Gems": [],
    };
    const results = [
      {
        event_id: 1001,
        event: "Test Event",
        event_url: "https://mcp.longshanks.org/event/1001/",
        event_start_date: "2026-12-20",
        location: "Belgium",
        player_id: 1,
        player: "Exact Dupe",
        affiliations: ["Defenders"],
        wins: 3,
        losses: 1,
        draws: 0,
        place: 1,
        field_size: 16,
        shared_place_count: 1,
        place_stage: "individual",
        result_basis: "individual",
        team_name: null,
        place_provisional: false,
        performance_points: 200,
        roster_count: 2,
      },
      {
        event_id: 1001,
        event: "Test Event",
        event_url: "https://mcp.longshanks.org/event/1001/",
        event_start_date: "2026-12-20",
        location: "Belgium",
        player_id: 2,
        player: "Partial Dupe",
        affiliations: ["Avengers"],
        wins: 2,
        losses: 2,
        draws: 0,
        place: 8,
        field_size: 16,
        shared_place_count: 1,
        place_stage: "individual",
        result_basis: "individual",
        team_name: null,
        place_provisional: false,
        performance_points: 100,
        roster_count: 3,
      },
      {
        event_id: 1001,
        event: "Test Event",
        event_url: "https://mcp.longshanks.org/event/1001/",
        event_start_date: "2026-12-20",
        location: "Belgium",
        player_id: 3,
        player: "Text Dupe",
        affiliations: ["Defenders"],
        wins: 1,
        losses: 3,
        draws: 0,
        place: 14,
        field_size: 16,
        shared_place_count: 1,
        place_stage: "individual",
        result_basis: "individual",
        team_name: null,
        place_provisional: false,
        performance_points: -100,
        roster_count: 2,
      },
    ];
    const rosters = [
      { event_id: 1001, participant_id: 1, list_id: 10, variant: 1, status: "encoded", lists: [encodedA], text_lists: [] },
      { event_id: 1001, participant_id: 1, list_id: 11, variant: 2, status: "encoded", lists: [encodedA], text_lists: [] },
      { event_id: 1001, participant_id: 2, list_id: 20, variant: 1, status: "encoded", lists: [encodedA], text_lists: [] },
      { event_id: 1001, participant_id: 2, list_id: 21, variant: 2, status: "encoded", lists: [encodedA], text_lists: [] },
      { event_id: 1001, participant_id: 2, list_id: 22, variant: 3, status: "encoded", lists: [encodedB], text_lists: [] },
      { event_id: 1001, participant_id: 3, list_id: 30, variant: 1, status: "text", lists: [], text_lists: ["Wong 2"] },
      { event_id: 1001, participant_id: 3, list_id: 31, variant: 2, status: "text", lists: [], text_lists: ["Wong 2"] },
    ];
    const players = [
      { id: "1", countryCode: "belgium", country: "Belgium", countrySource: null },
      { id: "2", countryCode: "belgium", country: "Belgium", countrySource: null },
      { id: "3", countryCode: "belgium", country: "Belgium", countrySource: null },
    ];
    const manifest = {
      source: "https://mcp.longshanks.org/events/",
      start: "2026-12-20",
      end: "2026-12-20",
      generated_at: "2026-12-30T00:00:00+00:00",
      scope: "all_played_records",
      filters: { rated: "rated", irl: "on", list_required: 1, min_win: null, max_loss: null },
      events: 1,
      results: 3,
      roster_variants: 7,
      complete: true,
      errors: 0,
    };
    fs.writeFileSync(path.join(source, "results.json"), JSON.stringify(results));
    fs.writeFileSync(path.join(source, "rosters.json"), JSON.stringify(rosters));
    fs.writeFileSync(path.join(source, "player_countries.json"), JSON.stringify(players));
    fs.writeFileSync(path.join(source, "manifest.json"), JSON.stringify(manifest));

    execFileSync("python3", [path.join(root, "scripts/prepare-tournament-data.py"), "--source", source, "--output", out], {
      cwd: root,
    });
    execFileSync("node", [path.join(root, "scripts/validate-tournament-data.cjs"), path.join(out, "data.js"), source], {
      cwd: root,
    });

    const data = loadData(path.join(out, "data.js"));
    assert.equal(data.rosters.length, 4);
    const p1 = data.rosters.filter((r) => r.playerId === 1);
    assert.equal(p1.length, 1);
    assert.equal(p1[0].variant, 1);
    assert.equal(p1[0].variantCount, 1);
    assert.equal(p1[0].pointsShare, p1[0].performancePoints);

    const p2 = data.rosters.filter((r) => r.playerId === 2);
    assert.equal(p2.length, 2);
    assert.deepEqual(p2.map((r) => r.variant), [1, 2]);
    assert.deepEqual(p2.map((r) => r.variantCount), [2, 2]);
    assert(Math.abs(p2[0].pointsShare + p2[1].pointsShare - p2[0].performancePoints) < 1e-7);

    const p3 = data.rosters.filter((r) => r.playerId === 3);
    assert.equal(p3.length, 1);
    assert.equal(p3[0].variantCount, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("published tournament archive has no exact duplicate roster variants for a performance", () => {
  const data = loadData(path.join(root, "tournaments/data.js"));
  const seen = new Set();
  for (const r of data.rosters) {
    const sig = JSON.stringify([
      r.eventId,
      r.playerId,
      r.kind,
      r.characters.map((c) => [c.id, c.name, c.gems || []]),
      r.tactics,
      r.crises,
      r.gems,
      r.rawText,
    ]);
    assert(!seen.has(sig), `Duplicate roster variant found for ${r.id} (${r.player})`);
    seen.add(sig);
  }
});
