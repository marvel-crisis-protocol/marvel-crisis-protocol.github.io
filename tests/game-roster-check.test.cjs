const test = require("node:test");
const assert = require("node:assert/strict");
const { pool } = require("../game/catalog.cjs");

async function loadHelper() {
  return import("../frontend/src/game-roster-check.js");
}

test("evaluateRosterForGame accepts complete 6-crisis (3+3) and 10-crisis (5+5) rosters", async () => {
  const { evaluateRosterForGame } = await loadHelper();
  const base = pool.presets[0];
  const full10 = evaluateRosterForGame(base, pool);
  assert.equal(full10.playable, true);
  assert.deepEqual(full10.reasons, []);

  const secure3 = base.crises
    .filter((id) => pool.crises[id].type === "Secure")
    .slice(0, 3);
  const extract3 = base.crises
    .filter((id) => pool.crises[id].type === "Extraction")
    .slice(0, 3);
  const challenger6 = evaluateRosterForGame(
    { ...base, crises: [...secure3, ...extract3] },
    pool,
  );
  assert.equal(challenger6.playable, true);
  assert.deepEqual(challenger6.reasons, []);
});

test("evaluateRosterForGame marks unavailable characters, tactics, and rotated crises with clear reasons", async () => {
  const { evaluateRosterForGame } = await loadHelper();
  const base = pool.presets[0];

  const badChar = evaluateRosterForGame(
    { ...base, characters: ["nonexistent-hero", ...base.characters.slice(1)] },
    pool,
  );
  assert.equal(badChar.playable, false);
  assert.match(badChar.summary, /1 unavailable character/);

  const gruntChar = evaluateRosterForGame(
    { ...base, characters: ["ultron-drones-grunts", ...base.characters.slice(1)] },
    pool,
  );
  assert.equal(gruntChar.playable, false);
  assert.match(gruntChar.summary, /1 unavailable character/);

  const badTactic = evaluateRosterForGame(
    { ...base, tactics: ["fake-tactic", ...base.tactics.slice(1)] },
    pool,
  );
  assert.equal(badTactic.playable, false);
  assert.match(badTactic.summary, /1 unavailable tactic/);

  const rotatedCrisis = evaluateRosterForGame(
    {
      ...base,
      crises: [
        "gamma-wave-sweeps-across-midwest-ca09",
        ...base.crises.slice(1),
      ],
    },
    pool,
  );
  assert.equal(rotatedCrisis.playable, false);
  assert.match(rotatedCrisis.summary, /1 unavailable\/rotated crisis/);

  const incomplete = evaluateRosterForGame(
    { ...base, characters: base.characters.slice(0, 7), tactics: [], crises: [] },
    pool,
  );
  assert.equal(incomplete.playable, false);
  assert.match(incomplete.summary, /needs 10 characters \(has 7\)/);
  assert.match(incomplete.summary, /needs 10 tactics \(has 0\)/);
  assert.match(incomplete.summary, /needs 3\+3 or 5\+5 official crises/);
});
