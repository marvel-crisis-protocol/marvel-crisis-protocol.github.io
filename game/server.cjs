const express = require("express");
const fs = require("node:fs");
const path = require("node:path");
const { createSession } = require("./session.cjs");

function gameRouter(file) {
  const api = express.Router();
  const session = createSession({
    load: () =>
      fs.existsSync(file)
        ? JSON.parse(fs.readFileSync(file, "utf8"))
        : null,
    save: (next) => {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const temp = file + ".tmp";
      fs.writeFileSync(temp, JSON.stringify(next), { mode: 0o600 });
      fs.renameSync(temp, file);
    },
  });

  function respond(res, fn) {
    try {
      res.json(fn());
    } catch (error) {
      res.status(error?.status || 400).json({ error: error.message });
    }
  }

  api.use((req, res, next) => {
    const host = req.get("host");
    const origin = req.get("origin");
    if (
      !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host || "") ||
      (origin && origin !== "http://" + host)
    ) {
      return res
        .status(403)
        .json({ error: "Game is available only through the local server." });
    }
    res.set("Cache-Control", "no-store");
    next();
  });
  api.use(express.json({ limit: "32kb" }));

  api.get("/catalog", (_req, res) =>
    respond(res, () => session.getCatalog()),
  );
  api.get("/character/:slug", (req, res) =>
    respond(res, () => session.getCharacter(req.params.slug)),
  );
  api.get("/state", (req, res) =>
    respond(res, () =>
      session.getState(
        req.query.side === "p2" ? "p2" : "p1",
        req.query.full === "1",
      ),
    ),
  );
  api.get("/reach", (req, res) =>
    respond(res, () =>
      session.getReach(req.query.side === "p2" ? "p2" : "p1", {
        type: req.query.type,
        fighter: req.query.fighter,
        value: req.query.value,
      }),
    ),
  );
  api.post("/new", (req, res) =>
    respond(res, () => session.newMatch(req.body)),
  );
  api.post("/finish", (req, res) =>
    respond(res, () => session.finishMatch(req.body)),
  );
  api.post("/bot", (req, res) =>
    respond(res, () => session.botControl(req.body)),
  );
  api.post("/command", (req, res) =>
    respond(res, () => session.command(req.body)),
  );

  api.dispose = () => session.dispose();
  return api;
}

module.exports = { gameRouter };
