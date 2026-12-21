const { test, expect } = require("@playwright/test");
const express = require("express");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const redirectDir = path.join(root, "tools/legacy-redirect");

let appServer, appOrigin, legacyServer, legacyOrigin;

test.beforeAll(async () => {
  const app = express();
  app.use("/", express.static(root));
  appServer = http.createServer(app);
  await new Promise((r) => appServer.listen(0, "127.0.0.1", r));
  appOrigin = `http://127.0.0.1:${appServer.address().port}/`;

  const legacy = express();
  legacy.use("/mcp-companion", express.static(redirectDir));
  legacyServer = http.createServer(legacy);
  await new Promise((r) => legacyServer.listen(0, "127.0.0.1", r));
  legacyOrigin = `http://127.0.0.1:${legacyServer.address().port}/mcp-companion/`;
});

test.afterAll(async () => {
  for (const s of [appServer, legacyServer]) {
    if (s) {
      s.closeAllConnections();
      await new Promise((r) => s.close(r));
    }
  }
});

test("legacy redirect page forwards visitors without saved data and preserves hash", async ({
  page,
}) => {
  let redirectedTo = null;
  await page.route("https://marvel-crisis-protocol.github.io/**", async (route) => {
    redirectedTo = route.request().url();
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<html><body>new-site</body></html>",
    });
  });

  await page.goto(legacyOrigin + "#screen=rosters");
  await expect(page.locator("body")).toHaveText("new-site");
  expect(redirectedTo).toBe("https://marvel-crisis-protocol.github.io/");
  expect(page.url()).toBe(
    "https://marvel-crisis-protocol.github.io/#screen=rosters",
  );
});

test("legacy redirect page lets users with saved data export a backup that imports into the new app", async ({
  page,
}) => {
  const seedCatalog = {
    version: 1,
    manuallyOwned: ["hulk"],
    purchasedSets: [],
    owned: ["hulk"],
    wishlist: [],
    hobbyProgress: { hulk: "painted" },
    rosters: [
      {
        id: "legacy-roster-1",
        name: "Migrated Avengers",
        affiliation: "Avengers",
        characters: ["hulk"],
        tactics: ["fall-back"],
        crises: [],
        groups: [],
      },
    ],
    groups: [],
    albumOrder: [],
    looseTactics: [],
  };

  await page.addInitScript((catalog) => {
    if (
      window.location.pathname.startsWith("/mcp-companion") &&
      !localStorage.getItem("mcp-companion-catalog-v1")
    ) {
      localStorage.setItem("mcp-companion-catalog-v1", JSON.stringify(catalog));
    }
  }, seedCatalog);

  await page.goto(legacyOrigin);
  await expect(page.locator("#migrate")).toBeVisible();
  await expect(page.locator("#data-summary")).toContainText("1 owned model");
  await expect(page.locator("#data-summary")).toContainText("1 roster");
  await expect(page.locator("#import-link")).toHaveAttribute(
    "href",
    "https://marvel-crisis-protocol.github.io/#screen=catalog&data=1",
  );

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#download-btn").click(),
  ]);
  expect(download.suggestedFilename()).toBe("mcp-companion-catalog.json");
  const downloadPath = await download.path();
  const exported = JSON.parse(fs.readFileSync(downloadPath, "utf8"));
  expect(exported.owned).toEqual(["hulk"]);
  expect(exported.rosters[0].name).toBe("Migrated Avengers");

  // Verify the downloaded backup imports cleanly into the real app via #screen=catalog&data=1
  await page.goto(appOrigin + "#screen=catalog&data=1");
  await expect(page.locator('[aria-label="Data & Export"]')).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles(downloadPath);
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(page.locator('[aria-label="Data & Export"]')).toBeHidden();

  const restored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("mcp-companion-catalog-v1")),
  );
  expect(restored.owned).toEqual(["hulk"]);
  expect(restored.hobbyProgress).toEqual({ hulk: "painted" });
  expect(restored.rosters[0].name).toBe("Migrated Avengers");
});
