import sessionModule from "../../game/session.cjs";

const { createSession } = sessionModule;

let session = null;

function initSession(initialState = null) {
  if (session) {
    session.dispose();
  }
  session = createSession({
    load: () => initialState || null,
    save: (next) => self.postMessage({ type: "persist", state: next }),
  });
}

self.onmessage = ({ data: message }) => {
  if (!message || typeof message !== "object") return;
  const { id, type } = message;

  if (type === "init") {
    try {
      initSession(message.state ?? null);
      self.postMessage({ id, ok: true });
    } catch (err) {
      self.postMessage({
        id,
        ok: false,
        status: err?.status || 400,
        error: err?.message || String(err),
      });
    }
    return;
  }

  if (type === "request") {
    try {
      if (!session) {
        initSession(null);
      }
      const data = session.handle(message.route, message.body);
      self.postMessage({ id, ok: true, data });
    } catch (err) {
      self.postMessage({
        id,
        ok: false,
        status: err?.status || 400,
        error: err?.message || String(err),
      });
    }
    return;
  }

  if (type === "dispose") {
    if (session) {
      session.dispose();
      session = null;
    }
    if (id !== undefined) {
      self.postMessage({ id, ok: true });
    }
  }
};
