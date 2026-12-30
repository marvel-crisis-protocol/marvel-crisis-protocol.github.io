# Headless bots, simulation and decision review

LLM players are slow (about 20 minutes a match). These tools play and review matches inside the engine process, with no server and no LLM.

## Parts

| File | What it does |
| --- | --- |
| `game/reach.cjs` | Legal points for movement, deployment and placement. Shared by the `/reach` endpoint and the bots |
| `game/ai/candidates.cjs` | Builds concrete candidate actions from the engine's action descriptions: attacks for every target and damage type, points near objectives, enemies and a retreat point, squads that fill the Threat, dice choices |
| `game/ai/bot.cjs` | Evaluation, `greedy` policy, rollout search, match runner |
| `scripts/sim.cjs` | Runs many bot matches and prints win rates, average VP and engine errors |
| `scripts/ai-review.cjs` | Rates every decision of a logged LLM match against the rollout search |

## Evaluation

The bot scores a state from one side's point of view, 12 points per VP:

- the current score difference ×12, and the projected Cleanup (`mission.points`) ×8;
- fighters' remaining health weighted by threat, penalties for Dazed, Injured and KO;
- a little Power;
- a pull towards objectives for fighters that hold nothing;
- a penalty for holders inside the reach of an enemy that can still activate this round;
- a finished match is the final score difference plus 10 VP for the win.

The features live in `features()` and the hand-set weights in `handWeights` (`game/ai/bot.cjs`). `scripts/tune-eval.cjs` fits weights by ridge regression of self-play positions on the final VP margin and saves them to `game/ai/weights.json`; `sim.cjs --weights tuned,hand` plays them against the hand weights.

Result so far (3 iterations × 240 matches, R² 0.37–0.61, weights unstable between iterations): the tuned weights lost 236 of 240 greedy matches to the hand weights, averaging 2–3 VP against 17–18. Regression learns what goes with winning, not what causes it: holders under threat and Dazed fighters show up more often on the winning side, so they got positive weights and the bot went looking for them. The hand weights stay the default.

`scripts/tune-wins.cjs` tunes by match results instead: change one weight by ±25–50%, play greedy bots against the current best over every pairing and both sides, keep the change at 58% or more of 48 matches. Two passes accepted nothing (best try 14/24) and the result tied the hand weights 24/48: the greedy bot barely changes its moves for such shifts.

## Policies

- **greedy** applies every candidate to a copy of the state and picks the best evaluation. About 1 s per match.
- **scripted** plays activations by simple role-card heuristics (objectives first, then highest-value attack, hold Secure points, or move safely toward objectives) and falls back to `greedy` for deployment, squad selection, dice, and reactions. Exposed in `bot.policies.scripted` alongside `greedy`, `search`, and `search-long`.
- **search** (Monte Carlo rollouts) takes the top 5 greedy candidates and plays each out with the greedy policy until the enemy's reply has finished (horizon `exchange`). Only the move's own dice are random: 16 samples, the same dice for every candidate (common random numbers), so thresholds such as "does this attack Daze him" count. Everything after the move uses **typical dice** (`typical()`: a golden-ratio sequence that spreads rolls evenly over the faces, no lucky or unlucky streaks), so a move that rolls nothing is valued with one playout and no noise. About 0.35 s per decision.
- **search-long** looks two exchanges ahead (`horizon: "exchange2"`).
- **sampled** is the previous search: random dice in the playouts too, 12 playouts per move and 32 for dice decisions. About 1.5 s per decision, and most rankings come out within the noise.

Results (one or two matches per preset pairing, both sides): search beat greedy in 41 of 46 matches (about 17:10 VP); against `sampled` it won 7 of 19, which is within the noise of an even result on so few matches. It is about 4 times faster and its rankings are not marked uncertain. The earlier 4000-step loop (Cabal vs Brotherhood, and also reproducible in `greedy` vs `greedy`) was fixed: see below.

## Commands

```bash
node scripts/sim.cjs --all --games 10                                   # every preset pairing, greedy vs greedy
node scripts/sim.cjs --all --games 2 --bots scripted,greedy             # scripted vs greedy across all presets
node scripts/sim.cjs --p1 avengers --p2 cabal --bots search,greedy --games 4
node scripts/sim.cjs --all --games 1 --bots search,sampled               # new search vs the previous one
node scripts/tune-wins.cjs --passes 2                                   # tune weights by win rate
node scripts/ai-review.cjs .runtime/ai-matches/<match id> --top 15      # needs snapshots.jsonl
```

`scripts/ai-player.cjs` saves the raw state before every LLM move to `snapshots.jsonl`. The review compares the move that was played with the best move the search finds. The loss is in expected VP of the bot's evaluation, so it is a guide, not a verdict.

## What the simulator already found

- The Pawns Go First left the match without a next round after Cleanup. Fixed: the engine now starts the next round once Cleanup effects resolve.
- Glory of Ultron called `shift()` inside `find`, so it skipped enemies whenever the target was not the first fighter in the list. Fixed.
- Random exploration in `tune-eval` found that when The Pawns Go First started the next round, that round's Cosmic Vault checks stayed unresolved and the next move crashed. Fixed, with a regression test.
- 120 greedy matches over every preset pairing finish with no engine errors. Wins out of 60 matches per roster: X-Men tournament 40, Cabal 28, Brotherhood tournament 28, Avengers 24.
- **4000-step activation-switching loop** (reproduced in `cabal` vs `brotherhood-tournament` `search` vs `greedy` and in `avengers` vs `brotherhood-tournament` `greedy` vs `greedy` seed 15839):
  1. `game/engine.cjs` `selectable()` filtered `f.id !== state.active` but not `f.id !== state.queuedParent`, so activating Ultron (or Multiple Man) with living grunts kept offering `{ type: "activate", value: parent.id }` as a no-op self-loop while the grunt was active.
  2. `game/ai/candidates.cjs` skipped `undo` but still included `activate` (and `pass`) once `state.active` was already set. Because ending an activation drops the threat/danger bonus of unactivated fighters in `evaluate()`, switching between two unlocked fighters (`activate A -> activate B -> activate A`) strictly outscored `end` in `greedy` and caused repeated no-op/ping-pong loops in `search` (and also caused `scripted` to fall back to `greedy` on step 1 of unlocked activations).
  3. Fixed in `game/engine.cjs` (`selectable()` excludes `state.queuedParent`; `beginActivation()` locks activation when start-of-activation effects fire) and `game/ai/candidates.cjs` (skips `activate` and `pass` when `state.active` is set), with regression tests in `tests/game-ai-bot.test.cjs`. Verified across all presets + mirrors: 48/48 `greedy,greedy`, 24/24 `scripted,greedy`, 16/16 mirror matches, and `cabal` vs `brotherhood-tournament` `search,greedy` all finish with 0 unfinished, 0 stuck, and 0 errors.
