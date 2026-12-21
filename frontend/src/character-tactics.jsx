import React from "react";
import { observer } from "mobx-react-lite";
import { rosters, actions } from "./stores/index.js";
import { cardStatus } from "./stores/rosters.js";
import { GameCard } from "./cards.jsx";

const percent = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

export const CharacterTactics = observer(function CharacterTactics({
  character,
}) {
  const stats = rosters.insights?.statistics("tactics", {
    character: character.slug,
    record: { minWins: 3, maxLosses: 1 },
  });
  const cards = rosters.cards.tactics.filter((card) =>
    actions.relatedCard(card, character),
  );
  return (
    <section
      className="detail-section character-tactics"
      aria-label="Character Tactics Cards"
      data-character-tactics={character.slug}
    >
      <div className="section-title">
        <h3>
          Character Tactics Cards <span className="tag">{cards.length}</span>
        </h3>
      </div>
      {cards.length > 0 && stats && (
        <p className="character-tactics-coverage" data-tactics-coverage>
          Pick rate in rosters with {character.name} · 3+/≤1. Tactics parsed in{" "}
          {stats.covered} of {stats.total} rosters.
        </p>
      )}
      {rosters.cardError ? (
        <p className="notice">{rosters.cardError}</p>
      ) : cards.length ? (
        <div className="character-tactics-grid">
          {cards.map((card) => (
            <article
              key={card.slug}
              className="character-tactic-preview"
              data-card-slug={card.slug}
            >
              <button
                type="button"
                className="character-tactic-open"
                aria-label={"Open tactic card " + card.name}
                onClick={() => actions.showGameCard("tactics", card.slug)}
              >
                <strong>{card.name}</strong>
                <span aria-hidden="true">↗</span>
              </button>
              <p
                className="character-tactic-popularity"
                data-tactic-popularity
                title="Share of rosters with this card among rosters including this character: 3+ wins, at most 1 loss, completed performances with fully parsed tactics only. Variants of a single performance are weighted 1/M; different printings of the same card are combined."
              >
                <strong>
                  {stats?.covered
                    ? `${percent.format(stats.cards.get(card.slug)?.share ?? 0)}%`
                    : "—"}
                </strong>
                <span>
                  {stats?.covered
                    ? `of rosters · ${stats.cards.get(card.slug)?.count ?? 0} of ${stats.covered} lists`
                    : "No data for 3+/≤1 rosters"}
                </span>
              </p>
              <div className="gc-surface">
                <GameCard card={card} kind="tactics" />
              </div>
              <small className="character-tactic-status">
                {cardStatus(card)}
              </small>
            </article>
          ))}
        </div>
      ) : (
        <p className="muted">
          No character-specific Team Tactics cards in the catalog.
        </p>
      )}
    </section>
  );
});
