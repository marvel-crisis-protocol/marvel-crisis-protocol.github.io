const { pool, details } = require("./catalog.cjs");
const engine = require("./engine.cjs");
const geometry = require("./geometry.cjs");
const bot = require("./ai/bot.cjs");
const { gridStep } = geometry;
const { reachPoints } = require("./reach.cjs");

const DEFAULT_BOT_DELAY_MS = 450;
const DEFAULT_BOT_POLICY = "search";

const BOT_POLICIES = [
  { id: "greedy", label: "Fast (Greedy)", description: "Instant 1-step evaluation" },
  { id: "scripted", label: "Tactical (Scripted)", description: "Objective & combat heuristics" },
  { id: "search", label: "Strong (Search)", description: "Monte Carlo rollout search" },
  { id: "search-long", label: "Master (Deep Search)", description: "2-exchange rollout search" },
];

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function resolvePolicy(name) {
  if (typeof name !== "string" || !name) return null;
  if (Object.hasOwn(bot.policies, name)) return bot.policies[name];
  if (name === "scripted" && typeof bot.scripted === "function") return bot.scripted;
  return null;
}

function clampDelay(value, fallback = DEFAULT_BOT_DELAY_MS) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(5000, Math.round(value)));
}

function normalizeState(s) {
  if (!s || typeof s !== "object") return null;
  const rawControllers =
    s.controllers && typeof s.controllers === "object" ? s.controllers : {};
  s.controllers = {
    p1: ["browser", "bot", "cli"].includes(rawControllers.p1)
      ? rawControllers.p1
      : "browser",
    p2: ["browser", "bot", "cli"].includes(rawControllers.p2)
      ? rawControllers.p2
      : "browser",
  };
  const rawBots = s.bots && typeof s.bots === "object" ? s.bots : {};
  s.bots = {
    p1:
      typeof rawBots.p1 === "string" && resolvePolicy(rawBots.p1)
        ? rawBots.p1
        : s.controllers.p1 === "bot"
          ? DEFAULT_BOT_POLICY
          : null,
    p2:
      typeof rawBots.p2 === "string" && resolvePolicy(rawBots.p2)
        ? rawBots.p2
        : s.controllers.p2 === "bot"
          ? DEFAULT_BOT_POLICY
          : null,
  };
  s.botPaused = Boolean(s.botPaused);
  s.botDelayMs = clampDelay(s.botDelayMs, DEFAULT_BOT_DELAY_MS);
  return s;
}

function createSession({ load, save } = {}) {
  let state = typeof load === "function" ? normalizeState(load()) : null;
  let botTimer = null;
  let botThinking = null;
  let botError = null;
  let disposed = false;

  function persist(next) {
    if (typeof save === "function") save(next);
    state = next;
  }

  function clearBotTimer() {
    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }
  }

  function viewFor(side, full = false) {
    const base = engine.view(state, side, full);
    if (!base) return null;
    return {
      ...base,
      bots: {
        p1: state.bots?.p1 || null,
        p2: state.bots?.p2 || null,
      },
      botPaused: Boolean(state.botPaused),
      botDelayMs:
        typeof state.botDelayMs === "number"
          ? state.botDelayMs
          : DEFAULT_BOT_DELAY_MS,
      botThinking,
      botError,
    };
  }

  function botDecider(current, preferredSide = null) {
    if (!current || current.phase === "finished") return null;
    const order =
      preferredSide && engine.sides.includes(preferredSide)
        ? [preferredSide, ...engine.sides.filter((s) => s !== preferredSide)]
        : engine.sides;
    for (const s of order) {
      if (current.controllers?.[s] !== "bot") continue;
      const actions = engine.view(current, s)?.actions?.[s];
      if (Array.isArray(actions) && actions.length > 0) return s;
    }
    return null;
  }

  function runOneBotTurn(preferredSide = null) {
    const side = botDecider(state, preferredSide);
    if (!side) return false;
    const matchId = state.id;
    const rev = state.revision;
    const policyName = state.bots?.[side] || DEFAULT_BOT_POLICY;
    const policyFn = resolvePolicy(policyName);
    const hasSeed = typeof state.botSeed === "number" && Number.isFinite(state.botSeed);
    const policyRng = hasSeed
      ? bot.rng(((state.botSeed ^ Math.imul(rev + 1, 2654435761)) >>> 0) || 1)
      : bot.rng(((Date.now() ^ Math.imul(rev + 1, 7919)) >>> 0) || 1);
    const actRng = hasSeed
      ? bot.rng(((state.botSeed ^ Math.imul(rev + 1, 1597334677)) >>> 0) || 1)
      : undefined;

    botThinking = side;
    try {
      if (!policyFn) {
        throw new Error(`Unknown bot policy: ${policyName}`);
      }
      const snapshot = structuredClone(state);
      let action = null;
      try {
        action = policyFn(snapshot, side, policyRng);
      } catch {
        action = null;
      }

      let next = structuredClone(state);
      try {
        if (!action) throw new Error("Bot produced no action.");
        engine.act(next, side, action, actRng);
      } catch {
        const fb = bot.fallback(structuredClone(state), side, policyRng);
        if (!fb) throw new Error("Bot could not find a legal action.");
        next = structuredClone(state);
        engine.act(next, side, fb, actRng);
      }

      if (!state || state.id !== matchId || state.revision !== rev) {
        return false;
      }

      next.revision += 1;
      botError = null;
      persist(next);
      return true;
    } catch (error) {
      if (state && state.id === matchId && state.revision === rev) {
        botError = error?.message || "Bot turn failed.";
        const paused = structuredClone(state);
        paused.botPaused = true;
        paused.revision += 1;
        persist(paused);
      }
      botThinking = null;
      return false;
    }
  }

  function scheduleBot() {
    clearBotTimer();
    if (disposed || !state || state.phase === "finished" || state.botPaused) {
      botThinking = null;
      return;
    }
    const side = botDecider(state);
    if (!side) {
      botThinking = null;
      return;
    }
    botThinking = side;
    const delay = clampDelay(state.botDelayMs, DEFAULT_BOT_DELAY_MS);
    botTimer = setTimeout(() => {
      botTimer = null;
      if (disposed) {
        botThinking = null;
        return;
      }
      runOneBotTurn();
      scheduleBot();
    }, delay);
    if (typeof botTimer.unref === "function") botTimer.unref();
  }

  function getCatalog() {
    return { ...pool, botPolicies: BOT_POLICIES };
  }

  function getCharacter(slug) {
    if (!Object.hasOwn(details, slug)) {
      throw httpError(404, "This character is not in Game.");
    }
    return {
      character: pool.characters[slug],
      statCard: details[slug].statCard,
    };
  }

  function getState(side = "p1", full = false) {
    const resolvedSide = side === "p2" ? "p2" : "p1";
    return viewFor(resolvedSide, Boolean(full));
  }

  function getReach(side = "p1", query = {}) {
    const resolvedSide = side === "p2" ? "p2" : "p1";
    const points =
      state &&
      reachPoints(state, resolvedSide, query?.type, {
        fighter: query?.fighter,
        value: query?.value,
      });
    if (!points) {
      throw httpError(400, "Movement is not available now.");
    }
    return { revision: state.revision, step: gridStep, points };
  }

  function newMatch(body = {}) {
    const payload = body || {};
    if (state && state.phase !== "finished" && payload.replace !== state.id) {
      throw httpError(409, "A match is already in progress.");
    }

    const reqControllers =
      payload.controllers && typeof payload.controllers === "object"
        ? payload.controllers
        : {};
    const reqBots =
      payload.bots && typeof payload.bots === "object" ? payload.bots : {};

    const controllers = {};
    const bots = {};
    for (const s of engine.sides) {
      const hasController = reqControllers[s] !== undefined;
      if (hasController && !["browser", "bot"].includes(reqControllers[s])) {
        throw httpError(400, `Invalid controller for ${s}.`);
      }
      const rawBot = reqBots[s];
      const hasBot = rawBot !== undefined && rawBot !== null && rawBot !== "";
      if (hasBot && !resolvePolicy(rawBot)) {
        throw httpError(400, `Unknown bot policy: ${rawBot}`);
      }
      controllers[s] = hasController
        ? reqControllers[s]
        : hasBot
          ? "bot"
          : "browser";
      bots[s] = hasBot
        ? rawBot
        : controllers[s] === "bot"
          ? DEFAULT_BOT_POLICY
          : null;
    }

    if (
      payload.botDelayMs !== undefined &&
      (typeof payload.botDelayMs !== "number" ||
        !Number.isFinite(payload.botDelayMs))
    ) {
      throw httpError(400, "Invalid botDelayMs value.");
    }
    if (
      payload.botPaused !== undefined &&
      typeof payload.botPaused !== "boolean"
    ) {
      throw httpError(400, "Invalid botPaused value.");
    }

    let next;
    try {
      next = engine.create(payload, (state?.revision || 0) + 1);
    } catch (error) {
      throw httpError(error?.status || 400, error.message);
    }
    next.controllers = controllers;
    next.bots = bots;
    next.botPaused = Boolean(payload.botPaused);
    next.botDelayMs = clampDelay(payload.botDelayMs, DEFAULT_BOT_DELAY_MS);
    if (typeof payload.botSeed === "number" && Number.isFinite(payload.botSeed)) {
      next.botSeed = payload.botSeed >>> 0;
    }

    clearBotTimer();
    botError = null;
    persist(next);
    scheduleBot();
    return viewFor("p1");
  }

  function finishMatch(body = {}) {
    if (!state || body?.id !== state.id) {
      throw httpError(409, "The active match changed.");
    }
    if (state.phase !== "finished") {
      clearBotTimer();
      const next = structuredClone(state);
      engine.finish(next);
      next.revision += 1;
      botError = null;
      persist(next);
    }
    scheduleBot();
    return viewFor("p1");
  }

  function botControl(body = {}) {
    const { id, side, mode, policy, paused, delayMs, step, perspective } =
      body || {};
    if (!state || (id && id !== state.id)) {
      throw httpError(409, "The active match changed.");
    }
    if (side !== undefined && !engine.sides.includes(side)) {
      throw httpError(400, "Specify a valid side.");
    }
    if (perspective !== undefined && !engine.sides.includes(perspective)) {
      throw httpError(400, "Specify a valid perspective.");
    }
    if (mode !== undefined) {
      if (!["browser", "bot"].includes(mode)) {
        throw httpError(400, "Invalid controller mode.");
      }
      if (!side) {
        throw httpError(400, "Specify the side to update mode.");
      }
    }
    if (policy !== undefined) {
      if (!resolvePolicy(policy)) {
        throw httpError(400, `Unknown bot policy: ${policy}`);
      }
      if (!side) {
        throw httpError(400, "Specify the side to update policy.");
      }
    }
    if (paused !== undefined && typeof paused !== "boolean") {
      throw httpError(400, "Invalid paused value.");
    }
    if (
      delayMs !== undefined &&
      (typeof delayMs !== "number" || !Number.isFinite(delayMs))
    ) {
      throw httpError(400, "Invalid delayMs value.");
    }

    clearBotTimer();
    const next = structuredClone(state);
    if (!next.bots || typeof next.bots !== "object") {
      next.bots = { p1: null, p2: null };
    }
    if (mode === "browser") {
      next.controllers[side] = "browser";
      if (policy) next.bots[side] = policy;
    } else if (mode === "bot") {
      next.controllers[side] = "bot";
      next.bots[side] = policy || next.bots?.[side] || DEFAULT_BOT_POLICY;
    } else if (policy) {
      next.bots[side] = policy;
    }
    if (typeof paused === "boolean") next.botPaused = paused;
    if (typeof delayMs === "number") {
      next.botDelayMs = clampDelay(delayMs, next.botDelayMs);
    }

    next.revision += 1;
    botError = null;
    persist(next);

    if (step === true && state.phase !== "finished") {
      runOneBotTurn(side || null);
    }
    scheduleBot();

    return viewFor(perspective || side || "p1");
  }

  function command(body = {}) {
    const { side, source, revision, action } = body || {};
    if (!engine.sides.includes(side) || !["cli", "browser"].includes(source)) {
      throw httpError(400, "Specify the side and command source.");
    }
    if (!state || revision !== state.revision) {
      throw httpError(409, "The match changed. Refresh the state.");
    }
    const next = structuredClone(state);
    if (action?.type === "take") {
      if (state.phase === "finished") {
        throw httpError(409, "The match is finished.");
      }
      next.controllers[side] = source;
    } else {
      if (state.controllers[side] !== source) {
        throw httpError(409, "This side is controlled elsewhere.");
      }
      try {
        engine.act(next, side, action);
      } catch (error) {
        throw httpError(error?.status || 400, error.message);
      }
    }
    next.revision += 1;
    botError = null;
    persist(next);
    scheduleBot();
    return viewFor(side);
  }

  function handle(route, body) {
    const raw = String(route || "").replace(/^\/+/, "");
    const qIdx = raw.indexOf("?");
    const pathname = qIdx === -1 ? raw : raw.slice(0, qIdx);
    const params =
      qIdx === -1 ? new URLSearchParams() : new URLSearchParams(raw.slice(qIdx + 1));

    if (pathname === "catalog") {
      return getCatalog();
    }
    if (pathname.startsWith("character/")) {
      const slug = decodeURIComponent(pathname.slice("character/".length));
      return getCharacter(slug);
    }
    if (pathname === "state") {
      const rawSide = params.has("side") ? params.get("side") : body?.side;
      const rawFull = params.has("full") ? params.get("full") : body?.full;
      return getState(
        rawSide === "p2" ? "p2" : "p1",
        rawFull === "1" || rawFull === true,
      );
    }
    if (pathname === "reach") {
      const rawSide = params.has("side") ? params.get("side") : body?.side;
      return getReach(rawSide === "p2" ? "p2" : "p1", {
        type: params.has("type") ? params.get("type") : body?.type,
        fighter: params.has("fighter") ? params.get("fighter") : body?.fighter,
        value: params.has("value") ? params.get("value") : body?.value,
      });
    }
    if (pathname === "new") {
      return newMatch(body);
    }
    if (pathname === "finish") {
      return finishMatch(body);
    }
    if (pathname === "command") {
      return command(body);
    }
    if (pathname === "bot") {
      return botControl(body);
    }
    throw httpError(404, "Unknown game route.");
  }

  function dispose() {
    disposed = true;
    clearBotTimer();
    botThinking = null;
  }

  if (state?.volley?.remaining.length === 1) {
    const next = structuredClone(state);
    if (engine.continueSingleTarget(next)) {
      next.revision += 1;
      persist(next);
    }
  }

  if (state && !state.botPaused) {
    scheduleBot();
  }

  return {
    viewFor,
    getCatalog,
    getCharacter,
    getState,
    getReach,
    newMatch,
    finishMatch,
    command,
    botControl,
    handle,
    dispose,
  };
}

module.exports = {
  createSession,
  BOT_POLICIES,
  DEFAULT_BOT_DELAY_MS,
  DEFAULT_BOT_POLICY,
  resolvePolicy,
  clampDelay,
  normalizeState,
  httpError,
};
