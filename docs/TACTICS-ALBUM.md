# Tactics album

Screen `#screen=album&page=<n>&q=<text>` lays out every Team Tactics card from your purchased boxes for a physical binder: 20 double-sided sheets, 8 pockets per side (pages 1–40, odd = Side A, even = Side B).

- One slot per distinct artwork (Jarvis `artworkName`, else the card family's main art): the same card with different art keeps separate pockets, copies with the same picture share one. Pockets show the art from Jarvis' CDN (`card_backs/<artwork>.png`).
- Order: affiliation cards → character cards (placed in the character's affiliation that already holds most of the owner's affiliation cards) → `General Cards` last; within a group by character, name, box.
- Driven by your local collection (`library`): cards come from your `purchasedSets` (in Planned Purchases) plus any `looseTactics` (promo/trades) added via album search. Pocket numbers are frozen in `albumOrder` (stored in `localStorage` and included in collection exports): new cards always go to the end and never reorder existing pockets.
- Search matches card names and the characters a card names; choosing a result opens its page, highlights the pocket and clears the query. Cards not yet in the album appear under the search results so loose cards can be added by hand (and removed via `×`). Clicking a pocket opens the card.

Box contents come from `data/box-sets.json` → `sets[].tactics` (`slug`, `name`, `amount`, optional `artwork`), produced by `scripts/apply-jarvis-refresh.mjs` or, without refreshing rules, `node scripts/prepare-box-tactics.mjs <capture>` from `boxes/<CODE>.json` (`GET /api/box_sets/<CODE>`). A box Jarvis lists without cards yet may carry hand-entered `tactics` with `manualTactics: true` (currently MCP27 Weapon X Program, from its characters); both scripts keep them until Jarvis returns contents, then replace them. Logic: `frontend/src/tactics-album.js`, tests: `tests/tactics-album.test.cjs`.

