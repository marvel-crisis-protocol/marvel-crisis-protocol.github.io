"use strict";
const { test, expect } = require("@playwright/test");
const http = require("node:http"),
  path = require("node:path"),
  express = require("express");
let server, origin;
test.beforeAll(async () => {
  if (process.env.MCP_CARD_TEST_ORIGIN) {
    origin = process.env.MCP_CARD_TEST_ORIGIN;
    return;
  }
  const app = express();
  app.use("/", express.static(path.resolve(__dirname, "../..")));
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${server.address().port}/`;
});
test.afterAll(async () => {
  if (server) {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});
test("tactics album switches grid layouts from 2x2 to 4x4 and persists across reloads", async ({
  browser,
}) => {
  const context = await browser.newContext({
      viewport: { width: 1100, height: 900 },
    }),
    page = await context.newPage(),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.addInitScript(() => {
      if (!localStorage.getItem("mcp-companion-catalog-v1")) {
        localStorage.setItem(
          "mcp-companion-catalog-v1",
          JSON.stringify({
            version: 1,
            owned: [],
            purchasedSets: ["CP01"],
            groups: [],
            rosters: [],
          }),
        );
      }
    });
    await page.goto(origin);
    await expect(page.locator('nav [data-action="album"]')).toBeEnabled();
    await page.locator('nav [data-action="album"]').click();
    // Default layout is 4x2 (8 pockets per page).
    await expect(page.locator("#album-layout")).toHaveValue("4x2");
    await expect(page.locator("#album-screen .album-pocket")).toHaveCount(8);
    // Switch to 2x2 (4 pockets per page).
    await page.locator("#album-layout").selectOption("2x2");
    await expect(page.locator("#album-screen .album-pockets")).toHaveAttribute(
      "data-album-cols",
      "2",
    );
    await expect(page.locator("#album-screen .album-pockets")).toHaveAttribute(
      "data-album-rows",
      "2",
    );
    await expect(page.locator("#album-screen .album-pocket")).toHaveCount(4);
    // Switch to 4x4 (16 pockets per page) and reload to verify persistence.
    await page.locator("#album-layout").selectOption("4x4");
    await expect(page.locator("#album-screen .album-pocket")).toHaveCount(16);
    await page.reload();
    await expect(page.locator('nav [data-action="album"]')).toBeEnabled();
    await expect(page.locator("#album-layout")).toHaveValue("4x4");
    await expect(page.locator("#album-screen .album-pocket")).toHaveCount(16);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test("print PDF dialog selects cards, pages or all cards and builds mirrored 2-sided PDF pages with card numbers", async ({
  browser,
}) => {
  const context = await browser.newContext({
      viewport: { width: 1100, height: 900 },
    }),
    page = await context.newPage(),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.addInitScript(() => {
      window.__printCalls = 0;
      window.print = () => {
        window.__printCalls++;
      };
      if (!localStorage.getItem("mcp-companion-catalog-v1")) {
        localStorage.setItem(
          "mcp-companion-catalog-v1",
          JSON.stringify({
            version: 1,
            owned: [],
            purchasedSets: ["CP01"],
            groups: [],
            rosters: [],
          }),
        );
      }
    });
    await page.goto(origin);
    await expect(page.locator('nav [data-action="album"]')).toBeEnabled();
    await page.locator('nav [data-action="album"]').click();
    // Use 2x2 so we have multiple pages to toggle in the print modal.
    await page.locator("#album-layout").selectOption("2x2");
    await page.locator('[data-action="album-print"]').click();
    const dialog = page.locator("#album-print-dialog");
    await expect(dialog).toBeVisible();
    // Each page group keeps its full intrinsic height inside the scrollable modal body.
    const firstGroupHeight = await dialog
      .locator("[data-print-page-group]")
      .first()
      .evaluate((el) => el.getBoundingClientRect().height);
    expect(firstGroupHeight).toBeGreaterThan(70);
    // Opens with current page (4 cards) selected.
    await expect(dialog.locator("[data-print-summary]")).toContainText(
      "4 cards · 1 sheet (2 PDF pages",
    );
    // Check Page 2 via its page checkbox -> 8 cards.
    await dialog.locator('[data-print-page="2"]').check();
    await expect(dialog.locator("[data-print-summary]")).toContainText(
      "8 cards · 1 sheet (2 PDF pages",
    );
    // Click All cards -> selects every card in CP01 (20 cards -> 3 sheets = 6 PDF pages).
    await dialog.locator('[data-print-select="all"]').click();
    await expect(dialog.locator("[data-print-summary]")).toContainText(
      "20 cards · 3 sheets (6 PDF pages",
    );
    // Clear, then check 2 individual cards (#1 and #2).
    await dialog.locator('[data-print-select="none"]').click();
    await expect(
      dialog.locator('[data-action="album-print-confirm"]'),
    ).toBeDisabled();
    await dialog.locator('[data-print-card="1"]').check();
    await dialog.locator('[data-print-card="2"]').check();
    await expect(dialog.locator("[data-print-summary]")).toContainText(
      "2 cards · 1 sheet (2 PDF pages",
    );
    // Trigger Print / Save PDF.
    await dialog.locator('[data-action="album-print-confirm"]').click();
    await page.waitForFunction(() => window.__printCalls === 1);
    await expect(dialog).not.toBeVisible();
    await expect(page.locator("body")).toHaveClass(/album-printing/);
    // Verify 2 duplex pages: Front has [1, 2, empty...] and Back mirrors row 0 to [empty, 2, 1, empty...].
    const frontCells = await page
      .locator('#album-print-root [data-print-side="front"] .album-print-cell')
      .evaluateAll((els) => els.map((e) => e.dataset.printCell || null));
    const backCells = await page
      .locator('#album-print-root [data-print-side="back"] .album-print-cell')
      .evaluateAll((els) => els.map((e) => e.dataset.printCell || null));
    expect(frontCells).toEqual(["1", "2", null, null, null, null, null, null, null]);
    expect(backCells).toEqual([null, "2", "1", null, null, null, null, null, null]);
    // Verify album numbers are rendered on both front and back cards.
    await expect(
      page.locator('#album-print-root [data-print-side="front"] [data-print-number]'),
    ).toHaveText(["#1", "#2"]);
    await expect(
      page.locator('#album-print-root [data-print-side="back"] [data-print-number]'),
    ).toHaveText(["#2", "#1"]);
    // Verify empty print cells stay completely transparent (zero ink in dark theme too).
    await page.emulateMedia({ media: "print" });
    const emptyBg = await page
      .locator('#album-print-root [data-print-side="front"] .album-print-blank')
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(emptyBg).toBe("rgba(0, 0, 0, 0)");
    // Generate an actual Chromium PDF and confirm it produces valid PDF bytes.
    const pdfBuffer = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
    });
    expect(pdfBuffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(pdfBuffer.length).toBeGreaterThan(5000);
    // Dispatching afterprint cleans up print mode and restores the screen.
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    await expect(page.locator("#album-print-root")).toHaveCount(0);
    await expect(page.locator("body")).not.toHaveClass(/album-printing/);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
