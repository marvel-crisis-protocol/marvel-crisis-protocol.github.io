# Legacy URL Redirect & Data Migration Page

This standalone `index.html` is meant to be published in a placeholder repository at `https://github.com/aslanator-toloka/mcp-companion` after transferring the main repository to `https://github.com/marvel-crisis-protocol/marvel-crisis-protocol.github.io`.

## What it does
- **Visitors with no saved browser data** at `https://aslanator-toloka.github.io/mcp-companion/` are redirected immediately to `https://marvel-crisis-protocol.github.io/` (preserving any `#screen=...` hash).
- **Visitors with saved `localStorage` data** (collection, boxes, rosters, battles) are shown a migration screen where they can:
  1. Download a compatible `mcp-companion-catalog.json` backup in one click.
  2. Open `https://marvel-crisis-protocol.github.io/#screen=catalog&data=1` directly to the **Data & Export** dialog to import it.

## Deploy to the old URL
1. After transferring the main repository to `marvel-crisis-protocol` and renaming it to `marvel-crisis-protocol.github.io`, create a new **public** repository named `mcp-companion` under `aslanator-toloka`.
2. Copy `tools/legacy-redirect/index.html` to the root of that new repository as `index.html` and push to `main`.
3. In that placeholder repository's **Settings → Pages**, enable **Deploy from a branch** → `main` / `/ (root)`.
