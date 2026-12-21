import React, { useEffect } from "react";
import { observer } from "mobx-react-lite";
import { tournaments as t } from "./stores/index.js";

export const ratingNumber = (value) =>
  value == null
    ? "—"
    : (value > 0.05 ? "+" : "") +
      (Math.abs(value) < 0.05 ? 0 : value).toLocaleString("en-US", {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      });

export function RatingValue({ rating, compact = false }) {
  const title = !rating?.appearances
    ? "No qualifying performances for the new rating"
    : `Experimental rating: ${ratingNumber(rating.value)} pp · ${rating.players} players, ${rating.switchers} switched this character in/out`;
  return (
    <span
      className={
        "at-adjusted-value" + (rating?.value < 0 ? " at-negative" : "")
      }
      title={title}
    >
      {compact ? "R " : ""}
      {ratingNumber(rating?.value)}
      {!compact && " pp"}
    </span>
  );
}

export const CharacterRatingPanel = observer(function CharacterRatingPanel() {
  const key = t.ratingKey,
    data = t.data;
  useEffect(() => {
    t.loadRating();
  }, [key, data]);
  const model = t.activeRating,
    rating = model?.ratings[t.selected];
  const failed = t.ratingForKey === key && t.ratingStatus === "error";
  return (
    <section
      className="at-adjusted-rating"
      aria-label="Player-adjusted rating"
      aria-busy={!model && !failed}
    >
      <div className="at-adjusted-heading">
        <strong>Player-adjusted rating</strong>
        <span>Experimental</span>
      </div>
      <p className="at-rating-status" role="status">
        {failed
          ? t.ratingError
          : !model
            ? "Calculating in background…"
            : `${model.diagnostics.performances} performances · ${model.diagnostics.players} players · ${model.diagnostics.events} events included`}
        {failed && (
          <>
            {" "}
            <button type="button" onClick={() => t.loadRating()}>
              Retry
            </button>
          </>
        )}
      </p>
      {model && !t.collectionMode && !t.playerMode && (
        <div
          className="at-adjusted-character"
          data-character-rating={t.selected}
        >
          <strong
            className="at-adjusted-character-name"
            title={t.index.characters.get(t.selected)?.name}
          >
            {t.index.characters.get(t.selected)?.name}
          </strong>
          <RatingValue rating={rating} />
          <span>
            {rating?.appearances ? (
              <>
                {rating.players} players · {rating.switchers} with &amp; without
                {rating.switchers < 10 && <em>Low switcher count</em>}
              </>
            ) : (
              "No qualifying performances"
            )}
          </span>
        </div>
      )}
      <p className="at-rating-scope">
        Across selected countries and affiliations, for all players.
        {t.selectedPlayer &&
          " Selecting a player filters rosters and legacy points; this rating remains an all-player comparison."}
      </p>
      <details data-ui-disclosure>
        <summary>How to read the new rating</summary>
        <p>
          0 is a neutral estimate for including the character in a roster;
          positive and negative values show the relative contribution to win
          rate in percentage points. This is a model estimate, not a measured
          boost to win probability.
        </p>
        <p>
          Within-player comparisons (same player with and without the character)
          carry weight 1. Between-player differences carry weight 0.15, so
          always-picked characters still receive a small bonus or penalty.
          Player skill, event context, and all 10 characters are estimated
          jointly; each player&apos;s influence is capped, and rare characters
          are shrunk more strongly toward zero. The 0.15 weight applies to the
          data, not the share of the final rating.
        </p>
        <p>
          Includes completed individual results, full 10-character rosters, and
          unambiguous event lists. Draws, list variants, team/pair results, and
          incomplete rosters are excluded. Legacy points and the +5% win bonus
          are not used here.
        </p>
        <p>
          Roster inclusion does not show who actually hit the table. Inseparable
          packages, top-player preferences, and opponent strength can bias the
          estimate. The number of players who switched the character in and out
          shows comparison volume, not a confidence interval.
        </p>
      </details>
    </section>
  );
});
