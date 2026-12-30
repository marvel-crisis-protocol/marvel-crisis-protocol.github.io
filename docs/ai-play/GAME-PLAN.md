# Game plan: how to decide what you are playing for

Use this together with the role cards of your roster (for Uncanny X-Men:
`docs/ai-play/roles/x-men-tournament.md`). The role cards tell you what each
character is for, with numbers measured in the engine; this file tells you how
to turn them into a plan, and how to keep it during the match.

## 1. Before the squad: the plan (write it in the `why` of your squad choice)

Answer these five, in this order, in one short paragraph each:

1. **What scores.** Read `mission`. How many objectives of each crisis, where, and
   how many VP per round you can realistically hold vs the enemy. Extract tokens
   score only while held; Secure points score in every Cleanup.
2. **Scoring or attrition.** Scoring if the crises have many objectives or far
   ones (2-VP shelters, 5–6 tokens) or your roster has fast carriers and tough
   holders. Attrition if objectives are few and central and you out-damage the
   enemy. Mixed is fine — but say which side breaks ties.
3. **Squad and leader.** Start from the table "Примеры составов" in the role cards
   for this threat, then apply the "Поправки под кризисы" for these crises. Say
   why each fighter is worth its threat. Leader: X-Men Blue (Cyclops) by default
   (+~10% damage when the hitters stay within 5 of each other); X-Men Gold (Storm)
   only for a scoring plan that needs relocations.
4. **Jobs.** One line per fighter: `fighter → job (objective / target / who it
   protects)`. Use each card's "Роли" and "Как играть". Example: `Colossus → holds
   the central canister, Big Brother over Cyclops`.
5. **Win condition and switch.** How you reach 16 VP (e.g. "hold 2 points from
   round 2, 3 VP/round, plus Power Cores") and when you switch plan (e.g. "if we
   are 4+ VP behind after round 2, go for their holders").

## 2. Every round (write it in the `why` of your first action of the round)

One or two lines:
- `scoreForecast`: are we on track to the win condition?
- Who is Dazed / hurt on both sides; which enemy holders are exposed.
- Keep or change the jobs. Change only for a reason you can name.

## 3. Every activation

- **Job check — start the `why` of the activation with it:** `<fighter>: job =
  <its job from the plan>; this activation does it by <…>`. If the action does
  not serve the job (shooting instead of standing on its point, chasing a kill
  far from its objective), say which plan change justifies it — or do the job.
- Pick the fighter whose job is most urgent this turn (an objective about to be
  lost or taken, a holder that can be removed, a fighter in danger).
- **Duels follow the profiles** (the "Бьёт / Терпит" line of every role card):
  fight alone only an enemy you beat on at least one line and do not lose to on
  the other — never a fragile controller (Storm) against a tank that hits hard
  (Emma).
  Send a tank against a fragile hitter, a hard hitter against a hurt or fragile
  target, and two fighters against a tank.
- Play it the way its card says ("Как играть", "Энергия"), and check its
  "Не делать" before you end the activation: most of the roster dies in about two
  enemy activations, so do not end next to two enemies that have not activated.
- Energy: spend it where the card says it matters (Cyclops, Rogue, Gambit,
  Magik turn energy into damage; Colossus and Emma into survival).
