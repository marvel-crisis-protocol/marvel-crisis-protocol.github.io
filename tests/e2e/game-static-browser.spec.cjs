const { test, expect } = require("@playwright/test");
const express = require("express");
const path = require("node:path");

const STORAGE_KEY = "mcp_companion_game_state_v1";

if (process.env.MCP_GAME_CHROME)
  test.use({ launchOptions: { executablePath: process.env.MCP_GAME_CHROME } });

async function startStaticServer() {
  const app = express();
  const apiRequests = [];
  app.use((req, _res, next) => {
    if (req.path.startsWith("/__mcp_game/")) {
      apiRequests.push(`${req.method} ${req.path}`);
    }
    next();
  });
  app.use("/", express.static(path.resolve(__dirname, "../..")));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;

  return {
    origin,
    apiRequests,
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

function trackPageErrors(page) {
  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    const url = msg.location()?.url || "";
    // On localhost static hosting, game-client probes /__mcp_game/catalog once
    // before falling back to the in-browser Web Worker; Chromium logs that 404.
    if (url.endsWith("/__mcp_game/catalog") && /404/.test(text)) return;
    consoleErrors.push(text);
  });
  page.on("pageerror", (error) => {
    pageErrors.push(String(error));
  });
  return { consoleErrors, pageErrors };
}

test("Game runs fully in Web Worker on static host with localStorage persistence", async ({
  page,
}) => {
  const errors = trackPageErrors(page);
  const env = await startStaticServer();
  try {
    await page.goto(env.origin + "/#screen=game");

    await expect(
      page.locator('nav button[data-action="game"]'),
    ).toBeVisible();

    const setupCard = page.getByRole("region", { name: "Match Setup" });
    await expect(setupCard).toBeVisible({ timeout: 15000 });

    const p1Roster = setupCard.getByLabel("Player 1 Roster");
    const p2Roster = setupCard.getByLabel("Player 2 Roster");
    await expect(p1Roster).toBeVisible();
    await expect(p2Roster).toBeVisible();
    await expect(p1Roster.locator("option")).toHaveCount(4);

    // Start a Watch Bot vs Bot match with Fast (Greedy) at Fast (150ms).
    const bvbButton = setupCard.getByRole("button", {
      name: "Watch Bot vs Bot",
    });
    await bvbButton.click();
    await expect(bvbButton).toHaveAttribute("aria-pressed", "true");

    await setupCard.getByLabel("Player 1 Control").selectOption("bot:greedy");
    await setupCard.getByLabel("Player 2 Control").selectOption("bot:greedy");
    await setupCard.getByLabel("Bot Pace").selectOption("150");
    await setupCard.getByRole("button", { name: "Start Match" }).click();

    await expect(page.locator(".game-score-team.p1")).toContainText(
      "Bot · Fast",
    );
    await expect(page.locator(".game-score-team.p2")).toContainText(
      "Bot · Fast",
    );

    // Wait for bots to advance automatically into Deployment or Activation inside the Web Worker.
    const postSquadPhases = new Set([
      "deployment",
      "leadership",
      "round-priority",
      "activation",
    ]);
    await expect
      .poll(
        async () => {
          const saved = await page.evaluate((key) => {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : null;
          }, STORAGE_KEY);
          return Boolean(
            saved &&
              saved.id &&
              saved.revision >= 3 &&
              postSquadPhases.has(saved.phase),
          );
        },
        { timeout: 20000, intervals: [200, 300] },
      )
      .toBe(true);

    const beforeReload = await page.evaluate((key) => {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    }, STORAGE_KEY);
    expect(beforeReload?.id).toBeTruthy();
    expect(postSquadPhases.has(beforeReload.phase)).toBe(true);
    await expect(page.locator(".game-stage-head h2")).toHaveText(
      /Deployment|Choose Leadership|Round 1 Priority|Activation/,
    );

    // Reload the page and confirm the in-progress match restores from localStorage.
    await page.reload();

    await expect(page.locator(".game-workspace")).toBeVisible({
      timeout: 15000,
    });
    await expect(setupCard).toBeHidden();
    await expect(page.locator(".game-score-team.p1")).toContainText(
      "Bot · Fast",
    );
    await expect(page.locator(".game-score-team.p2")).toContainText(
      "Bot · Fast",
    );

    const afterReload = await page.evaluate((key) => {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    }, STORAGE_KEY);
    expect(afterReload?.id).toBe(beforeReload.id);
    expect(afterReload?.revision).toBeGreaterThanOrEqual(beforeReload.revision);

    // Pause Bot -> End Match -> End Without Result -> verify Match Finished banner & Rematch.
    await page.getByRole("button", { name: "Pause Bot" }).click();
    const resumeButton = page.getByRole("button", { name: "Resume Bot" });
    await expect(resumeButton).toBeVisible();
    await expect(resumeButton).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".game-match-status")).toContainText(
      "Bot Paused",
    );

    await page.locator(".game-match-menu summary").click();
    await page.getByRole("button", { name: "End Match" }).click();
    await page.getByRole("button", { name: "End Without Result" }).click();

    const finishedBanner = page.getByRole("region", { name: "Match Result" });
    await expect(finishedBanner).toBeVisible();
    await expect(finishedBanner).toContainText("MATCH FINISHED");
    await expect(finishedBanner).toContainText("Match Ended Early");
    await expect(
      finishedBanner.getByRole("button", { name: "Rematch" }),
    ).toBeVisible();

    const finishedSaved = await page.evaluate((key) => {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    }, STORAGE_KEY);
    expect(finishedSaved?.phase).toBe("finished");

    // Only the initial /__mcp_game/catalog probe(s) should ever hit the static host.
    expect(
      env.apiRequests.filter((req) => req !== "GET /__mcp_game/catalog"),
    ).toEqual([]);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  } finally {
    await env.close();
  }
});
