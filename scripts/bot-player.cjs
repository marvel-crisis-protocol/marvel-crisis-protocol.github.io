// Plays one side of a server match with a bot policy (default: the search the
// advisor uses), so an AI player can face the bot directly.
//   PORT=4189 MCP_GAME_STATE=.runtime/ai-matches/game8.json node scripts/bot-player.cjs p2 [search]
// Decisions go to .runtime/ai-matches/<matchId>/decisions.jsonl like a player's.
const fs = require("node:fs");
const path = require("node:path");
const bot = require("../game/ai/bot.cjs");

const port = Number(process.env.PORT || 4173);
const base = "http://127.0.0.1:" + port + "/__mcp_game/";
const [side, policyName = "search"] = process.argv.slice(2);
const stateFile = path.resolve(process.env.MCP_GAME_STATE || ".runtime/game.json");
const logRoot = path.resolve(".runtime/ai-matches");
const policy = bot.policies[policyName];
if (!["p1", "p2"].includes(side) || !policy) throw Error("Usage: bot-player.cjs p1|p2 [policy]");

async function request(route, body) {
  const response = await fetch(
    base + route,
    body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
  );
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The engine state behind the view (the server keeps it in its state file).
async function raw(view) {
  for (let i = 0; i < 20; i++) {
    try {
      const s = JSON.parse(fs.readFileSync(stateFile, "utf8"));
      if (s.id === view.id && s.revision === view.revision) return s;
    } catch {}
    await sleep(100);
  }
  return null;
}

(async () => {
  // Take the side: the server accepts commands only from its controller.
  const first = await request("state?side=" + side);
  await request("command", { side, source: "cli", revision: first.revision, action: { type: "take" } });
  for (;;) {
    const view = await request("state?side=" + side);
    if (view.phase === "finished") {
      console.log("finished", JSON.stringify(view.score));
      return;
    }
    if (!view.actions?.[side]?.length) {
      await sleep(400);
      continue;
    }
    const state = await raw(view);
    if (!state) {
      await sleep(400);
      continue;
    }
    const random = bot.rng(state.revision);
    const started = Date.now();
    let action = policy(state, side, random);
    const tries = [action, bot.fallback(state, side, bot.rng(state.revision + 1))].filter(Boolean);
    let done = false;
    for (const a of tries) {
      try {
        await request("command", { side, source: "cli", revision: view.revision, action: a });
        action = a;
        done = true;
        break;
      } catch {}
    }
    const dir = path.join(logRoot, view.id);
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(
      path.join(dir, "decisions.jsonl"),
      JSON.stringify({
        at: new Date().toISOString(),
        side,
        revision: view.revision,
        phase: view.phase,
        round: view.round,
        score: view.score,
        active: view.active,
        action,
        why: `bot ${policyName} (${Date.now() - started} ms)`,
        ok: done,
      }) + "\n",
    );
    if (!done) await sleep(1000);
  }
})();
