import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
const root = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.join(root, "..");
const gameCatalogPath = path.resolve(appRoot, "game/catalog.cjs");
const gameBrowserPlugin = {
  name: "game-browser",
  setup(build) {
    build.onResolve({ filter: /^(?:node:)?crypto$/ }, () => ({
      path: path.join(root, "src/game-browser-crypto.js"),
    }));
    build.onResolve({ filter: /^(?:node:)?(?:fs|path)$/ }, (args) => ({
      path: args.path,
      namespace: "game-empty-stub",
    }));
    build.onLoad({ filter: /.*/, namespace: "game-empty-stub" }, () => ({
      contents: "module.exports = {};",
      loader: "js",
    }));
    build.onResolve({ filter: /(?:^|\/)catalog\.cjs$/ }, (args) => {
      if (!args.resolveDir) return null;
      if (path.resolve(args.resolveDir, args.path) === gameCatalogPath) {
        return { path: path.join(root, "src/game-browser-catalog.js") };
      }
      return null;
    });
    build.onResolve({ filter: /^virtual:game-data$/ }, () => ({
      path: "virtual:game-data",
      namespace: "game-data",
    }));
    build.onLoad({ filter: /.*/, namespace: "game-data" }, () => {
      const { characters: allCharacters } = JSON.parse(
        fs.readFileSync(path.join(appRoot, "data/catalog.json"), "utf8"),
      );
      const { tactics: allTactics, crises: allCrises } = JSON.parse(
        fs.readFileSync(path.join(appRoot, "data/roster-cards.json"), "utf8"),
      );
      const { layouts } = JSON.parse(
        fs.readFileSync(path.join(appRoot, "data/map-layouts.json"), "utf8"),
      );
      const details = Object.fromEntries(
        allCharacters
          .map((card) => card.slug)
          .sort()
          .map((slug) => [
            slug,
            JSON.parse(
              fs.readFileSync(
                path.join(appRoot, "data/cards", slug + ".json"),
                "utf8",
              ),
            ),
          ]),
      );
      const presentationText = fs.readFileSync(
        path.join(appRoot, "game-card-data.js"),
        "utf8",
      );
      const presentation = JSON.parse(
        presentationText
          .split("window.MCP_GAME_CARD_DATA=")[1]
          .trim()
          .replace(/;$/, ""),
      );
      return {
        contents: JSON.stringify({
          allCharacters,
          allTactics,
          allCrises,
          layouts,
          details,
          presentation,
        }),
        loader: "json",
      };
    });
  },
};
const gameWorkerOutfile = path.join(appRoot, "game-worker.js");
await build({
  entryPoints: [path.join(root, "src/game-worker.js")],
  outfile: gameWorkerOutfile,
  bundle: true,
  minify: true,
  format: "iife",
  target: ["safari16", "chrome110"],
  plugins: [gameBrowserPlugin],
  legalComments: "eof",
});
const workerHash = crypto
  .createHash("sha256")
  .update(fs.readFileSync(gameWorkerOutfile))
  .digest("hex")
  .slice(0, 12);
const ratingWorker = await build({
  entryPoints: [path.join(root, "src/character-rating-worker.js")],
  bundle: true,
  minify: true,
  write: false,
  target: ["safari16", "chrome110"],
});
await build({
  entryPoints: [path.join(root, "src/main.jsx")],
  outfile: path.join(appRoot, "react-ui.js"),
  bundle: true,
  minify: true,
  format: "iife",
  target: ["safari16", "chrome110"],
  define: {
    "process.env.NODE_ENV": '"production"',
    __CHARACTER_RATING_WORKER__: JSON.stringify(
      ratingWorker.outputFiles[0].text,
    ),
    __GAME_WORKER_URL__: JSON.stringify("game-worker.js?v=" + workerHash),
  },
  legalComments: "eof",
});
const licenses = path.join(appRoot, "assets/licenses");
fs.mkdirSync(licenses, { recursive: true });
for (const name of ["react", "react-dom", "mobx", "mobx-react-lite"])
  fs.copyFileSync(
    path.join(root, "../node_modules", name, "LICENSE"),
    path.join(licenses, name + ".txt"),
  );
fs.copyFileSync(
  path.join(appRoot, "node_modules/@capacitor/core/LICENSE"),
  path.join(licenses, "capacitor-core.txt"),
);
