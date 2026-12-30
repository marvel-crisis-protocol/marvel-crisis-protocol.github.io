const { test, expect } = require("@playwright/test");
const express = require("express");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { gameRouter } = require("../../game/server.cjs");

if (process.env.MCP_GAME_CHROME)
  test.use({ launchOptions: { executablePath: process.env.MCP_GAME_CHROME } });

async function startTestServer() {
  const dir = mkdtempSync(path.join(tmpdir(), "mcp-game-bot-"));
  const save = path.join(dir, "game.json");
  const router = gameRouter(save);
  const app = express();
  app.use("/__mcp_game", router);
  app.use("/", express.static(path.resolve(__dirname, "../..")));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;

  return {
    origin,
    async close() {
      router.dispose?.();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

function trackPageErrors(page) {
  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (error) => {
    pageErrors.push(String(error));
  });
  return { consoleErrors, pageErrors };
}

test("Human vs Bot match setup, automated P2 setup decisions, and squad to deployment flow", async ({
  page,
}) => {
  const errors = trackPageErrors(page);
  const env = await startTestServer();
  try {
    await page.goto(env.origin + "/#screen=game");

    const setupCard = page.getByRole("region", { name: "Match Setup" });
    await expect(setupCard).toBeVisible();

    const p1Roster = setupCard.getByLabel("Player 1 Roster");
    const p2Roster = setupCard.getByLabel("Player 2 Roster");
    const p1Control = setupCard.getByLabel("Player 1 Control");
    const p2Control = setupCard.getByLabel("Player 2 Control");
    const botPace = setupCard.getByLabel("Bot Pace");

    await expect(p1Roster).toBeVisible();
    await expect(p2Roster).toBeVisible();
    await expect(p1Control).toHaveValue("human");
    await expect(p2Control).toHaveValue(/^bot:/);
    await expect(
      setupCard.getByRole("button", { name: "Human vs Bot" }),
    ).toHaveAttribute("aria-pressed", "true");

    await p2Control.selectOption("bot:greedy");
    await botPace.selectOption("150");

    const startResponse = page.waitForResponse(
      (res) =>
        res.url().endsWith("/__mcp_game/new") &&
        res.request().method() === "POST",
      { timeout: 7000 },
    );
    await setupCard.getByRole("button", { name: "Start Match" }).click();
    expect((await startResponse).ok()).toBe(true);

    await expect(page.locator(".game-score-team.p1")).toContainText("Human");
    await expect(page.locator(".game-score-team.p2")).toContainText(
      "Bot · Fast",
    );

    const stageHeading = page.locator(".game-stage-head h2");
    const prompt = page.locator(".game-match-prompt");
    const squadForm = page.locator(".game-squad");
    const decisionButton = prompt.locator(".game-action-chips button").first();

    const deadline = Date.now() + 25000;
    while (Date.now() < deadline) {
      if (await squadForm.isVisible()) break;
      if (
        (await decisionButton.isVisible()) &&
        (await decisionButton.isEnabled())
      ) {
        const headingBefore = (await stageHeading.textContent())?.trim() || "";
        const commandResponse = page.waitForResponse(
          (res) =>
            res.url().endsWith("/__mcp_game/command") &&
            res.request().method() === "POST",
          { timeout: 7000 },
        );
        await decisionButton.click();
        expect((await commandResponse).ok()).toBe(true);
        await expect(stageHeading).not.toHaveText(headingBefore, {
          timeout: 7000,
        });
      } else {
        await page.waitForTimeout(100);
      }
    }

    await expect(squadForm).toBeVisible({ timeout: 10000 });
    await expect(stageHeading).toHaveText("Build Squads");

    // Wait for P2 Bot to auto-commit its squad so P1 has the latest revision.
    await expect(page.locator(".game-turn-badge")).toHaveText("P1 Turn", {
      timeout: 10000,
    });

    const characterBoxes = squadForm
      .locator("fieldset")
      .first()
      .locator('input[type="checkbox"]');
    const boxCount = await characterBoxes.count();
    expect(boxCount).toBeGreaterThan(0);

    let picked = 0;
    for (let i = 0; i < boxCount && picked < 3; i += 1) {
      const box = characterBoxes.nth(i);
      if (await box.isEnabled()) {
        await box.check();
        picked += 1;
      }
    }
    expect(picked).toBeGreaterThan(0);

    const squadResponse = page.waitForResponse(
      (res) =>
        res.url().endsWith("/__mcp_game/command") &&
        res.request().method() === "POST",
      { timeout: 7000 },
    );
    await squadForm.getByRole("button", { name: "Confirm Selection" }).click();
    expect((await squadResponse).ok()).toBe(true);

    await expect(stageHeading).toHaveText("Deployment", { timeout: 10000 });
    const deployState = await (
      await page.request.get(env.origin + "/__mcp_game/state?side=p1")
    ).json();
    expect(deployState.phase).toBe("deployment");
    expect(deployState.fighters.some((f) => f.side === "p1")).toBe(true);
    expect(deployState.fighters.some((f) => f.side === "p2")).toBe(true);

    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  } finally {
    await env.close();
  }
});

test("Bot vs Bot live progression, Pause, Step, Take Control, Match Finished, and Rematch", async ({
  page,
}) => {
  const errors = trackPageErrors(page);
  const env = await startTestServer();
  try {
    await page.goto(env.origin + "/#screen=game");

    const setupCard = page.getByRole("region", { name: "Match Setup" });
    await expect(setupCard).toBeVisible();

    const bvbButton = setupCard.getByRole("button", {
      name: "Watch Bot vs Bot",
    });
    await bvbButton.click();
    await expect(bvbButton).toHaveAttribute("aria-pressed", "true");

    await setupCard.getByLabel("Player 1 Control").selectOption("bot:greedy");
    await setupCard.getByLabel("Player 2 Control").selectOption("bot:greedy");
    await setupCard.getByLabel("Bot Pace").selectOption("150");

    const startResponse = page.waitForResponse(
      (res) =>
        res.url().endsWith("/__mcp_game/new") &&
        res.request().method() === "POST",
      { timeout: 7000 },
    );
    await setupCard.getByRole("button", { name: "Start Match" }).click();
    expect((await startResponse).ok()).toBe(true);

    await expect(page.locator(".game-score-team.p1")).toContainText(
      "Bot · Fast",
    );
    await expect(page.locator(".game-score-team.p2")).toContainText(
      "Bot · Fast",
    );

    // Verify bots advance automatically.
    await expect
      .poll(
        async () => {
          const state = await (
            await page.request.get(env.origin + "/__mcp_game/state?side=p1")
          ).json();
          return (state?.revision || 0) >= 3 && (state?.log?.length || 0) >= 2;
        },
        { timeout: 10000, intervals: [150, 250] },
      )
      .toBe(true);

    // Pause Bot and verify paused status + Step button.
    const pauseResponse = page.waitForResponse(
      (res) =>
        res.url().endsWith("/__mcp_game/bot") &&
        res.request().method() === "POST",
      { timeout: 7000 },
    );
    await page.getByRole("button", { name: "Pause Bot" }).click();
    expect((await pauseResponse).ok()).toBe(true);

    const resumeButton = page.getByRole("button", { name: "Resume Bot" });
    const stepButton = page.getByRole("button", { name: "Step", exact: true });
    await expect(resumeButton).toBeVisible();
    await expect(resumeButton).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".game-match-status")).toContainText(
      "Bot Paused",
    );
    await expect(page.locator(".game-turn-badge")).toHaveText("Bot Paused");
    await expect(stepButton).toBeVisible();
    await expect(stepButton).toBeEnabled();

    const pausedState = await (
      await page.request.get(env.origin + "/__mcp_game/state?side=p1")
    ).json();
    expect(pausedState.botPaused).toBe(true);

    // Confirm paused bots do not advance on their own.
    await page.waitForTimeout(350);
    const stillPausedState = await (
      await page.request.get(env.origin + "/__mcp_game/state?side=p1")
    ).json();
    expect(stillPausedState.revision).toBe(pausedState.revision);

    // Step advances state by one bot action while staying paused.
    const stepResponse = page.waitForResponse(
      (res) =>
        res.url().endsWith("/__mcp_game/bot") &&
        res.request().method() === "POST",
      { timeout: 7000 },
    );
    await stepButton.click();
    expect((await stepResponse).ok()).toBe(true);

    const afterStepState = await (
      await page.request.get(env.origin + "/__mcp_game/state?side=p1")
    ).json();
    expect(afterStepState.botPaused).toBe(true);
    expect(afterStepState.revision).toBeGreaterThan(pausedState.revision);
    const progressed =
      afterStepState.log.length > pausedState.log.length ||
      afterStepState.phase !== pausedState.phase ||
      afterStepState.committed?.p1 !== pausedState.committed?.p1 ||
      afterStepState.committed?.p2 !== pausedState.committed?.p2;
    expect(progressed).toBe(true);

    // Open Match menu and Take Control of P1.
    const matchMenuSummary = page.locator(".game-match-menu summary");
    await matchMenuSummary.click();
    const takeButton = page.getByRole("button", { name: "Take Control (P1)" });
    await expect(takeButton).toBeVisible();

    const takeResponse = page.waitForResponse(
      (res) =>
        res.url().endsWith("/__mcp_game/command") &&
        res.request().method() === "POST",
      { timeout: 7000 },
    );
    await takeButton.click();
    expect((await takeResponse).ok()).toBe(true);

    await expect(page.locator(".game-score-team.p1")).toContainText("Human");
    await expect(page.locator(".game-score-team.p2")).toContainText(
      "Bot · Fast",
    );
    const takenState = await (
      await page.request.get(env.origin + "/__mcp_game/state?side=p1")
    ).json();
    expect(takenState.controllers.p1).toBe("browser");
    expect(takenState.controllers.p2).toBe("bot");

    // End Match -> End Without Result -> verify Match Finished banner & Rematch.
    await matchMenuSummary.click();
    await page.getByRole("button", { name: "End Match" }).click();
    const finishResponse = page.waitForResponse(
      (res) =>
        res.url().endsWith("/__mcp_game/finish") &&
        res.request().method() === "POST",
      { timeout: 7000 },
    );
    await page.getByRole("button", { name: "End Without Result" }).click();
    expect((await finishResponse).ok()).toBe(true);

    const finishedBanner = page.getByRole("region", { name: "Match Result" });
    await expect(finishedBanner).toBeVisible();
    await expect(finishedBanner).toContainText("MATCH FINISHED");
    await expect(finishedBanner).toContainText("Match Ended Early");
    const rematchButton = finishedBanner.getByRole("button", {
      name: "Rematch",
    });
    await expect(rematchButton).toBeVisible();

    const finishedState = await (
      await page.request.get(env.origin + "/__mcp_game/state?side=p1")
    ).json();
    expect(finishedState.phase).toBe("finished");

    // Click Rematch and verify a brand new match starts cleanly.
    const rematchResponse = page.waitForResponse(
      (res) =>
        res.url().endsWith("/__mcp_game/new") &&
        res.request().method() === "POST",
      { timeout: 7000 },
    );
    await rematchButton.click();
    expect((await rematchResponse).ok()).toBe(true);

    await expect(finishedBanner).toBeHidden();
    const rematchState = await (
      await page.request.get(env.origin + "/__mcp_game/state?side=p1")
    ).json();
    expect(rematchState.id).not.toBe(finishedState.id);
    expect(rematchState.phase).not.toBe("finished");
    expect(rematchState.botPaused).toBe(false);
    expect(rematchState.controllers).toEqual({ p1: "bot", p2: "bot" });
    expect(rematchState.bots).toEqual({ p1: "greedy", p2: "greedy" });
    await expect(page.locator(".game-score-team.p1")).toContainText(
      "Bot · Fast",
    );
    await expect(page.locator(".game-score-team.p2")).toContainText(
      "Bot · Fast",
    );

    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  } finally {
    await env.close();
  }
});
