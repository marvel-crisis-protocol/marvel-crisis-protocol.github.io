const test = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { IncomingMessage, ServerResponse } = require("node:http");
const { Duplex } = require("node:stream");
const express = require("express");
const engine = require("../game/engine.cjs");
const { gameRouter } = require("../game/server.cjs");

function createHarness(t, initialState = null) {
  const dir = mkdtempSync(join(tmpdir(), "mcp-game-bot-"));
  const file = join(dir, "state.json");
  if (initialState) {
    writeFileSync(file, JSON.stringify(initialState));
  }
  const router = gameRouter(file);
  const app = express();
  app.use(router);
  t.after(() => {
    router.dispose?.();
    rmSync(dir, { recursive: true, force: true });
  });

  function request(method, url, body) {
    return new Promise((resolve, reject) => {
      const payload =
        body === undefined ? null : Buffer.from(JSON.stringify(body), "utf8");
      const socket = new Duplex({
        read() {},
        write(_chunk, _enc, cb) {
          cb();
        },
      });
      socket.remoteAddress = "127.0.0.1";
      const req = new IncomingMessage(socket);
      req.method = method;
      req.url = url;
      req.headers = {
        host: "127.0.0.1:4173",
        ...(payload
          ? {
              "content-type": "application/json",
              "content-length": String(payload.length),
            }
          : {}),
      };
      const res = new ServerResponse(req);
      const chunks = [];
      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);
      res.write = (chunk, enc, cb) => {
        if (chunk) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc));
        }
        return origWrite(chunk, enc, cb);
      };
      res.end = (chunk, enc, cb) => {
        if (chunk) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc));
        }
        return origEnd(chunk, enc, cb);
      };
      res.assignSocket(socket);
      res.on("finish", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let json = null;
        try {
          json = text ? JSON.parse(text) : null;
        } catch {}
        resolve({ status: res.statusCode, body: json, text });
      });
      res.on("error", reject);
      app(req, res);
      if (payload) req.push(payload);
      req.push(null);
    });
  }

  return {
    file,
    router,
    get: (url) => request("GET", url),
    post: (url, body) => request("POST", url, body),
  };
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForState(get, predicate, { side = "p1", timeoutMs = 15000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    const res = await get(`/state?side=${side}`);
    assert.equal(res.status, 200);
    last = res.body;
    if (predicate(last)) return last;
    await delay(10);
  }
  throw new Error(
    `Timed out waiting for state (phase=${last?.phase}, rev=${last?.revision}, awaiting=${last?.awaitingSide}, thinking=${last?.botThinking}, error=${last?.botError})`,
  );
}

test("GET /catalog exposes botPolicies alongside pool data", async (t) => {
  const { get } = createHarness(t);
  const res = await get("/catalog");
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body.presets));
  assert.deepEqual(res.body.botPolicies, [
    { id: "greedy", label: "Fast (Greedy)", description: "Instant 1-step evaluation" },
    { id: "scripted", label: "Tactical (Scripted)", description: "Objective & combat heuristics" },
    { id: "search", label: "Strong (Search)", description: "Monte Carlo rollout search" },
    { id: "search-long", label: "Master (Deep Search)", description: "2-exchange rollout search" },
  ]);
});

test("POST /new validates bot options, applies defaults, and preserves backwards compatibility", async (t) => {
  const { post } = createHarness(t);

  // Backwards-compatible Human vs Human
  const hvh = await post("/new", { p1: "avengers", p2: "cabal" });
  assert.equal(hvh.status, 200);
  assert.deepEqual(hvh.body.controllers, { p1: "browser", p2: "browser" });
  assert.deepEqual(hvh.body.bots, { p1: null, p2: null });
  assert.equal(hvh.body.botPaused, false);
  assert.equal(hvh.body.botDelayMs, 450);
  assert.equal(hvh.body.botThinking, null);
  assert.equal(hvh.body.botError, null);

  // Unknown policy rejected with 400
  const badPolicy = await post("/new", {
    p1: "avengers",
    p2: "cabal",
    replace: hvh.body.id,
    bots: { p2: "not-a-policy" },
  });
  assert.equal(badPolicy.status, 400);

  // Invalid controller rejected with 400
  const badCtrl = await post("/new", {
    p1: "avengers",
    p2: "cabal",
    replace: hvh.body.id,
    controllers: { p2: "cli" },
  });
  assert.equal(badCtrl.status, 400);

  // bots[s] without controllers[s] auto-sets controllers[s] = "bot"
  const autoCtrl = await post("/new", {
    p1: "avengers",
    p2: "cabal",
    replace: hvh.body.id,
    bots: { p2: "scripted" },
    botDelayMs: 99999,
    botPaused: true,
  });
  assert.equal(autoCtrl.status, 200);
  assert.deepEqual(autoCtrl.body.controllers, { p1: "browser", p2: "bot" });
  assert.deepEqual(autoCtrl.body.bots, { p1: null, p2: "scripted" });
  assert.equal(autoCtrl.body.botDelayMs, 5000);
  assert.equal(autoCtrl.body.botPaused, true);

  // controllers[s] === "bot" without bots[s] defaults to "search"
  const defaultPolicy = await post("/new", {
    p1: "avengers",
    p2: "cabal",
    replace: autoCtrl.body.id,
    controllers: { p1: "browser", p2: "bot" },
    botDelayMs: -50,
  });
  assert.equal(defaultPolicy.status, 200);
  assert.deepEqual(defaultPolicy.body.controllers, { p1: "browser", p2: "bot" });
  assert.deepEqual(defaultPolicy.body.bots, { p1: null, p2: "search" });
  assert.equal(defaultPolicy.body.botDelayMs, 0);
});

test("older saved state without bot fields is normalized on load", async (t) => {
  const legacy = engine.create({ p1: "avengers", p2: "cabal" }, 1);
  // Ensure legacy save lacks bot fields
  delete legacy.bots;
  delete legacy.botPaused;
  delete legacy.botDelayMs;

  const { get } = createHarness(t, legacy);
  const res = await get("/state?side=p1");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.controllers, { p1: "browser", p2: "browser" });
  assert.deepEqual(res.body.bots, { p1: null, p2: null });
  assert.equal(res.body.botPaused, false);
  assert.equal(res.body.botDelayMs, 450);
  assert.equal(res.body.botThinking, null);
  assert.equal(res.body.botError, null);
});

test("Human vs Bot: p2 bot acts automatically through setup, simultaneous squad, deployment, leadership, and activation", async (t) => {
  const { get, post } = createHarness(t);

  const opened = await post("/new", {
    p1: "avengers",
    p2: "cabal",
    controllers: { p1: "browser", p2: "bot" },
    bots: { p2: "greedy" },
    botDelayMs: 0,
    botSeed: 7,
  });
  assert.equal(opened.status, 200);
  assert.equal(opened.body.phase, "priority");
  assert.equal(opened.body.botThinking, null);

  async function sendP1(action) {
    const cur = (await get("/state?side=p1")).body;
    const res = await post("/command", {
      side: "p1",
      source: "browser",
      revision: cur.revision,
      action,
    });
    assert.equal(res.status, 200, `p1 action ${JSON.stringify(action)} failed: ${res.text}`);
    return res.body;
  }

  // Step through setup phases until squad phase
  let state = opened.body;
  for (let guard = 0; guard < 20 && state.phase !== "squad"; guard++) {
    state = await waitForState(
      get,
      (s) => s.phase === "squad" || (s.actions.p1 && s.actions.p1.length > 0),
    );
    if (state.phase === "squad") break;
    const opt = state.actions.p1[0];
    if (opt.type === "roll") {
      state = await sendP1({ type: "roll" });
    } else if (["crisis-type", "crisis", "threat", "edge"].includes(opt.type)) {
      state = await sendP1({ type: opt.type, value: opt.options[0].value });
    } else {
      throw new Error(`Unexpected setup action for p1: ${JSON.stringify(opt)}`);
    }
  }
  assert.equal(state.phase, "squad");

  // Simultaneous squad phase: p2 bot must commit WITHOUT waiting for p1, and stay hidden from p1
  state = await waitForState(get, (s) => s.committed.p2 === true);
  assert.equal(state.committed.p1, false);
  assert.equal(state.committed.p2, true);
  assert.deepEqual(state.squads, {});

  // Now p1 commits a valid squad
  const p1Chars = state.rosters.p1.characters.slice(0, 2);
  state = await sendP1({ type: "squad", characters: p1Chars, tactics: [] });
  assert.equal(state.phase, "deployment");
  assert.ok(state.squads.p2.characters.length > 0);

  // Deployment: p1 deploys whenever prompted; p2 bot deploys automatically
  let deployCount = 0;
  for (let guard = 0; guard < 30 && state.phase === "deployment"; guard++) {
    state = await waitForState(
      get,
      (s) => s.phase !== "deployment" || (s.actions.p1 && s.actions.p1.length > 0),
    );
    if (state.phase !== "deployment") break;
    const deployAction = state.actions.p1.find((a) => a.type === "deploy");
    assert.ok(deployAction, "Expected deploy action for p1");
    const fighter = deployAction.fighters[0];
    const reachRes = await get(
      `/reach?side=p1&type=deploy&fighter=${encodeURIComponent(fighter)}`,
    );
    assert.equal(reachRes.status, 200);
    const point = reachRes.body.points[0];
    assert.ok(point, "Expected at least one legal deploy point");
    const [x, y] = point;
    state = await sendP1({ type: "deploy", fighter, x, y });
    deployCount++;
  }
  assert.ok(deployCount >= 2);
  assert.equal(state.phase, "leadership");

  // Simultaneous leadership phase: p2 bot commits without blocking on p1
  state = await waitForState(get, (s) => s.committed.p2 === true);
  assert.equal(state.committed.p1, false);
  state = await sendP1({ type: "leadership", value: "" });
  assert.equal(state.phase, "round-priority");

  // Wait for any p2 pre-round effects to finish, then roll round priority
  state = await waitForState(get, (s) => s.actions.p1 && s.actions.p1.length > 0);
  if (state.actions.p1.some((a) => a.type === "roll")) {
    state = await sendP1({ type: "roll" });
  }
  assert.equal(state.phase, "activation");

  // Play until p2 bot completes at least one activation (or acts in activation)
  let p2ActedInActivation = false;
  for (let guard = 0; guard < 20; guard++) {
    const before = (await get("/state?side=p1")).body;
    state = await waitForState(
      get,
      (s) =>
        s.phase === "finished" ||
        s.fighters.some((f) => f.side === "p2" && f.activated) ||
        (s.actions.p1 && s.actions.p1.length > 0 && s.botThinking === null),
    );
    if (state.fighters.some((f) => f.side === "p2" && f.activated)) {
      p2ActedInActivation = true;
      break;
    }
    if (state.phase === "finished") break;
    const acts = state.actions.p1;
    const end = acts.find((a) => a.type === "end");
    const pass = acts.find((a) => a.type === "pass");
    const skip = acts.find((a) => a.type === "skip-effect");
    const react = acts.find((a) => a.type === "reaction");
    const activate = acts.find((a) => a.type === "activate");
    if (skip) await sendP1({ type: "skip-effect" });
    else if (react) await sendP1({ type: "reaction", value: "skip" });
    else if (end) await sendP1({ type: "end" });
    else if (pass) await sendP1({ type: "pass" });
    else if (activate) await sendP1({ type: "activate", value: activate.value });
    else if (acts[0]?.type === "roll") await sendP1({ type: "roll" });
    else {
      assert.ok(before, "Unhandled p1 action: " + JSON.stringify(acts));
      break;
    }
  }
  assert.equal(p2ActedInActivation, true, "Expected p2 bot to complete an activation");
});

test("Bot vs Bot runs automatically to finished with a winner", async (t) => {
  const { get, post } = createHarness(t);

  const opened = await post("/new", {
    p1: "avengers",
    p2: "cabal",
    controllers: { p1: "bot", p2: "bot" },
    bots: { p1: "greedy", p2: "greedy" },
    botDelayMs: 0,
    botSeed: 11,
  });
  assert.equal(opened.status, 200);
  assert.equal(opened.body.botThinking, "p1");

  const finalState = await waitForState(get, (s) => s.phase === "finished", {
    timeoutMs: 25000,
  });
  assert.equal(finalState.phase, "finished");
  assert.ok(["p1", "p2"].includes(finalState.winner), `Expected winner, got ${finalState.winner}`);
  assert.equal(finalState.botThinking, null);
  assert.equal(finalState.botError, null);
});

test("POST /bot supports pause, step, resume, mode/policy switches, and /command take from bot", async (t) => {
  const { get, post } = createHarness(t);

  // Calling /bot with no active match returns 409
  const noMatch = await post("/bot", { paused: true });
  assert.equal(noMatch.status, 409);

  // Start paused Bot vs Bot match
  const opened = await post("/new", {
    p1: "avengers",
    p2: "cabal",
    controllers: { p1: "bot", p2: "bot" },
    bots: { p1: "greedy", p2: "greedy" },
    botDelayMs: 20,
    botPaused: true,
    botSeed: 3,
  });
  assert.equal(opened.status, 200);
  assert.equal(opened.body.botPaused, true);
  assert.equal(opened.body.botThinking, null);
  const initialRev = opened.body.revision;

  // Should remain idle while paused
  await delay(60);
  assert.equal((await get("/state")).body.revision, initialRev);

  // Wrong match id rejected with 409
  assert.equal((await post("/bot", { id: "wrong-id", paused: false })).status, 409);
  // Validation errors return 400
  assert.equal((await post("/bot", { id: opened.body.id, side: "p3" })).status, 400);
  assert.equal((await post("/bot", { id: opened.body.id, side: "p1", mode: "cli" })).status, 400);
  assert.equal((await post("/bot", { id: opened.body.id, side: "p1", policy: "bogus" })).status, 400);
  assert.equal((await post("/bot", { id: opened.body.id, mode: "bot" })).status, 400);

  // Step executes exactly ONE bot action synchronously even while paused
  const stepped = await post("/bot", { id: opened.body.id, step: true });
  assert.equal(stepped.status, 200);
  assert.equal(stepped.body.botPaused, true);
  assert.equal(stepped.body.botThinking, null);
  assert.equal(stepped.body.phase, "crisis-type");
  assert.ok(stepped.body.revision > initialRev);
  const afterStepRev = stepped.body.revision;

  // Still paused after step
  await delay(60);
  assert.equal((await get("/state")).body.revision, afterStepRev);

  // Change policy without changing mode (also verify "scripted" works)
  const scriptedUpdate = await post("/bot", {
    id: opened.body.id,
    side: "p2",
    policy: "scripted",
  });
  assert.equal(scriptedUpdate.status, 200);
  assert.equal(scriptedUpdate.body.perspective, "p2");
  assert.equal(scriptedUpdate.body.controllers.p2, "bot");
  assert.equal(scriptedUpdate.body.bots.p2, "scripted");

  // Switch p1 to browser with explicit perspective override
  const toBrowser = await post("/bot", {
    id: opened.body.id,
    side: "p1",
    mode: "browser",
    perspective: "p2",
  });
  assert.equal(toBrowser.status, 200);
  assert.equal(toBrowser.body.perspective, "p2");
  assert.equal(toBrowser.body.controllers.p1, "browser");

  // Switch p1 back to bot (preserves existing policy)
  const backToBot = await post("/bot", {
    id: opened.body.id,
    side: "p1",
    mode: "bot",
  });
  assert.equal(backToBot.status, 200);
  assert.equal(backToBot.body.controllers.p1, "bot");
  assert.equal(backToBot.body.bots.p1, "greedy");

  // Take over p2 from bot using POST /command { type: "take" }
  const taken = await post("/command", {
    side: "p2",
    source: "browser",
    revision: backToBot.body.revision,
    action: { type: "take" },
  });
  assert.equal(taken.status, 200);
  assert.equal(taken.body.controllers.p2, "browser");

  // Hand p2 back to bot, set delayMs = 0, and resume
  const resumed = await post("/bot", {
    id: opened.body.id,
    side: "p2",
    mode: "bot",
    policy: "scripted",
    delayMs: 0,
    paused: false,
  });
  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.botPaused, false);
  assert.equal(resumed.body.botDelayMs, 0);

  // Match should advance automatically after resume
  const advanced = await waitForState(
    get,
    (s) => s.revision > resumed.body.revision + 3,
  );
  assert.ok(advanced.revision > resumed.body.revision + 3);

  // POST /finish stops the match cleanly
  const finished = await post("/finish", { id: opened.body.id });
  assert.equal(finished.status, 200);
  assert.equal(finished.body.phase, "finished");
  assert.equal(finished.body.botThinking, null);
  const finRev = finished.body.revision;
  await delay(40);
  assert.equal((await get("/state")).body.revision, finRev);
});

test("router.dispose() cancels pending bot timers cleanly", async (t) => {
  const { get, post, router } = createHarness(t);

  const opened = await post("/new", {
    p1: "avengers",
    p2: "cabal",
    controllers: { p1: "bot", p2: "bot" },
    bots: { p1: "greedy", p2: "greedy" },
    botDelayMs: 30,
    botSeed: 5,
  });
  assert.equal(opened.status, 200);
  assert.equal(opened.body.botThinking, "p1");
  const revAtDispose = opened.body.revision;

  router.dispose();
  await delay(90);

  const after = await get("/state");
  assert.equal(after.body.revision, revAtDispose);
  assert.equal(after.body.botThinking, null);
});

test("router automatically schedules bot turn on startup for saved unpaused match", async (t) => {
  const saved = engine.create({ p1: "avengers", p2: "cabal" }, 1);
  saved.controllers = { p1: "bot", p2: "browser" };
  saved.bots = { p1: "greedy", p2: null };
  saved.botPaused = false;
  saved.botDelayMs = 0;
  saved.botSeed = 9;

  const { get } = createHarness(t, saved);
  const advanced = await waitForState(get, (s) => s.revision > 1);
  assert.ok(advanced.revision > 1);
  assert.notEqual(advanced.phase, "priority");
});
