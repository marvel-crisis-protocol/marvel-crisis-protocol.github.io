/* global __GAME_WORKER_URL__ */

const SERVER_BASE = "/__mcp_game/";
const STORAGE_KEY = "mcp_companion_game_state_v1";

let mode = null;
let readyPromise = null;
let initialCatalog = null;
let worker = null;
let nextId = 1;
const pending = new Map();

function createAbortError() {
  if (typeof DOMException === "function") {
    return new DOMException("The operation was aborted.", "AbortError");
  }
  const error = new Error("The operation was aborted.");
  error.name = "AbortError";
  return error;
}

function isLocalHost() {
  return (
    typeof location !== "undefined" &&
    ["127.0.0.1", "localhost"].includes(location.hostname)
  );
}

function readSavedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeSavedState(state) {
  try {
    if (state == null) {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function waitWithAbort(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(createAbortError());
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(createAbortError());
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

function sendToWorker(payload, signal) {
  if (!worker) {
    return Promise.reject(new Error("Game engine worker is not running."));
  }
  if (signal?.aborted) {
    return Promise.reject(createAbortError());
  }
  const id = nextId++;
  return new Promise((resolve, reject) => {
    let onAbort = null;
    const cleanup = () => {
      if (signal && onAbort) {
        signal.removeEventListener("abort", onAbort);
      }
    };
    if (signal) {
      onAbort = () => {
        pending.delete(id);
        cleanup();
        reject(createAbortError());
      };
      signal.addEventListener("abort", onAbort, { once: true });
    }
    pending.set(id, { resolve, reject, cleanup });
    try {
      worker.postMessage({ id, ...payload });
    } catch (error) {
      pending.delete(id);
      cleanup();
      reject(error);
    }
  });
}

async function initBrowserWorker() {
  const url =
    typeof __GAME_WORKER_URL__ === "string"
      ? __GAME_WORKER_URL__
      : "game-worker.js";
  const instance = new Worker(url);
  worker = instance;

  instance.addEventListener("message", (event) => {
    const msg = event.data;
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "persist") {
      writeSavedState(msg.state);
      return;
    }
    if (msg.id != null && pending.has(msg.id)) {
      const entry = pending.get(msg.id);
      pending.delete(msg.id);
      entry.cleanup();
      if (msg.error || msg.ok === false) {
        entry.reject(new Error(msg.error || "Game engine request failed."));
      } else {
        entry.resolve(msg.data);
      }
    }
  });

  const handleFatal = (message) => {
    const error = new Error(message || "Game engine worker failed.");
    for (const entry of pending.values()) {
      entry.cleanup();
      entry.reject(error);
    }
    pending.clear();
    if (worker === instance) {
      worker.terminate();
      worker = null;
      mode = null;
      readyPromise = null;
    }
  };

  instance.addEventListener("error", (event) => {
    handleFatal(event.message || "Game engine worker error.");
  });
  instance.addEventListener("messageerror", () => {
    handleFatal("Game engine worker message error.");
  });

  try {
    await sendToWorker({ type: "init", state: readSavedState() });
    mode = "browser";
  } catch (error) {
    if (worker === instance) {
      worker.terminate();
      worker = null;
    }
    throw error;
  }
}

async function probeLocalServer() {
  try {
    const response = await fetch(SERVER_BASE + "catalog");
    const contentType = response.headers.get("Content-Type") || "";
    if (response.ok && contentType.includes("application/json")) {
      initialCatalog = await response.json();
      mode = "server";
      return true;
    }
  } catch {
    // Local server not available; fall back to browser worker.
  }
  return false;
}

function ensureReady() {
  if (!readyPromise) {
    readyPromise = (async () => {
      if (isLocalHost() && (await probeLocalServer())) {
        return;
      }
      await initBrowserWorker();
    })().catch((error) => {
      readyPromise = null;
      mode = null;
      throw error;
    });
  }
  return readyPromise;
}

async function serverRequest(route, body, signal) {
  const response = await fetch(SERVER_BASE + route, {
    signal,
    ...(body && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  if (
    !(response.headers.get("Content-Type") || "").includes("application/json")
  ) {
    throw Error("Start the local MCP Companion server via npm run serve.");
  }
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}

export function getMode() {
  return mode;
}

export async function request(route, body, signal) {
  if (signal?.aborted) throw createAbortError();
  await waitWithAbort(ensureReady(), signal);
  if (signal?.aborted) throw createAbortError();

  if (mode === "server") {
    if (!body && route === "catalog" && initialCatalog !== null) {
      const data = initialCatalog;
      initialCatalog = null;
      return data;
    }
    return serverRequest(route, body, signal);
  }
  return sendToWorker({ type: "request", route, body: body ?? null }, signal);
}
