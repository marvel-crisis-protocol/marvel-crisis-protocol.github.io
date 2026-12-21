// 2-sided print sheet pagination for Team Tactics cards (3x3 = 9 cards per A4/Letter sheet).
export const PRINT_COLS = 3,
  PRINT_ROWS = 3,
  PRINT_PER_SHEET = PRINT_COLS * PRINT_ROWS;

/**
 * Arranges selected album slots into alternating Front (rules) and Back (artwork)
 * 3x3 pages for 2-sided duplex printing.
 *
 * - `flipEdge === "long"` (portrait long-edge duplex, standard): mirrors each row horizontally
 *   so column 0 aligns with column 2 on the back side.
 * - `flipEdge === "short"` (portrait short-edge duplex): mirrors rows vertically
 *   so row 0 aligns with row 2 on the back side.
 */
export function buildPrintSheets(slots, { flipEdge = "long" } = {}) {
  const ordered = [...(slots || [])]
    .filter(Boolean)
    .sort((a, b) => a.number - b.number);
  const pages = [];
  for (let i = 0; i < ordered.length; i += PRINT_PER_SHEET) {
    const chunk = ordered.slice(i, i + PRINT_PER_SHEET),
      sheet = Math.floor(i / PRINT_PER_SHEET) + 1,
      front = Array.from({ length: PRINT_PER_SHEET }, (_, k) => chunk[k] || null),
      back = [];
    for (let r = 0; r < PRINT_ROWS; r++) {
      for (let c = 0; c < PRINT_COLS; c++) {
        const srcIndex =
          flipEdge === "short"
            ? (PRINT_ROWS - 1 - r) * PRINT_COLS + c
            : r * PRINT_COLS + (PRINT_COLS - 1 - c);
        back.push(front[srcIndex]);
      }
    }
    pages.push({ sheet, side: "front", cells: front });
    pages.push({ sheet, side: "back", cells: back });
  }
  return pages;
}

/** Groups album slots by their current album page number in ascending order. */
export function groupSlotsByPage(slots) {
  const byPage = new Map();
  for (const slot of slots || []) {
    const list = byPage.get(slot.page) || [];
    list.push(slot);
    byPage.set(slot.page, list);
  }
  return [...byPage.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([page, items]) => ({ page, slots: items }));
}

/** Waits for document fonts and every <img> inside `root` to finish loading (or fail). */
export async function waitForPrintAssets(root, timeoutMs = 8000) {
  const fonts = document.fonts?.ready
    ? document.fonts.ready.catch(() => {})
    : Promise.resolve();
  const images = root
    ? [...root.querySelectorAll("img")].map(
        (img) =>
          new Promise((resolve) => {
            if (img.complete) return resolve();
            const done = () => {
              img.removeEventListener("load", done);
              img.removeEventListener("error", done);
              resolve();
            };
            img.addEventListener("load", done);
            img.addEventListener("error", done);
          }),
      )
    : [];
  const all = Promise.all([fonts, ...images]);
  if (!timeoutMs) return all;
  let timer;
  try {
    await Promise.race([
      all,
      new Promise((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
