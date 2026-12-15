/**
 * check-weights.mjs
 * ──────────────────────────────────────────────────────────────────
 * What a person should look at after the weights were regenerated:
 *
 *   - Zenless agents whose weights put two stats in the opposite order to
 *     Prydwen's ranking. Equal weights are fine: the scale has four steps.
 *   - Every character whose weights moved, in any game, old -> new.
 *
 * Only Zenless has an order to check against. Star Rail's weights come from
 * Fribbels as numbers, and KQM's Genshin lists open with "ER until the
 * requirement", which is not a ranking by value.
 *
 * Used by scripts/refresh.mjs for its summary.
 * ──────────────────────────────────────────────────────────────────
 */

import { readSources } from "./sources.mjs";

/** Pairs [a, b] the guide ranks a above b, while the weights say the reverse. */
export function orderConflicts(tiers, weights) {
  // A stat named twice counts once, at its best tier, as in the vote.
  const rank = new Map();
  tiers.forEach((tier, i) => {
    for (const stat of tier) if (!rank.has(stat)) rank.set(stat, i);
  });
  const stats = [...rank.keys()];
  return stats.flatMap((a) =>
    stats
      .filter((b) => rank.get(a) < rank.get(b) && (weights[a] ?? 0) < (weights[b] ?? 0))
      .map((b) => [a, b]),
  );
}

/** Zenless agents out of step with Prydwen, as lines for the summary. */
export function prydwenConflicts(characters, labels) {
  const prydwen = readSources("zzz").prydwen?.characters ?? {};
  const label = (stat) => labels[stat] ?? stat;
  return Object.entries(characters).flatMap(([id, { name, stats }]) => {
    const tiers = prydwen[id]?.substats;
    if (!tiers?.length) return [];
    const pairs = orderConflicts(tiers, stats);
    if (!pairs.length) return [];
    return [
      `${name} (${id}): Prydwen ranks ${pairs.map(([a, b]) => `${label(a)} above ${label(b)}`).join(", ")}; our weights say the reverse`,
    ];
  });
}

const PERCENT_TO_FLAT = { 11102: 11103, 12102: 12103, 13102: 13103 };

/**
 * Zenless agents whose flat stat outweighs its percent twin. No guide means
 * that: it is a misread page ("ATK/Flat ATK" once came out as flat twice).
 */
export function flatAbovePercent(characters, labels) {
  return Object.entries(characters).flatMap(([id, { name, stats }]) =>
    Object.entries(PERCENT_TO_FLAT)
      .filter(([percent, flat]) => stats[percent] && (stats[flat] ?? 0) > stats[percent])
      .map(
        ([percent, flat]) => `${name} (${id}): flat ${labels[flat]} outweighs ${labels[percent]}`,
      ),
  );
}

/** Characters in both tables whose weights differ, as lines. Each table is { id: { name, stats } }. */
export function weightChanges(before, after, labels = {}) {
  return Object.entries(after).flatMap(([id, { name, stats }]) => {
    const old = before[id]?.stats;
    if (!old || !stats) return [];
    const moved = [...new Set([...Object.keys(old), ...Object.keys(stats)])].filter(
      (stat) => (old[stat] ?? 0) !== (stats[stat] ?? 0),
    );
    if (!moved.length) return [];
    return [
      `${name} (${id}): ${moved.map((s) => `${labels[s] ?? s} ${old[s] ?? 0} -> ${stats[s] ?? 0}`).join(", ")}`,
    ];
  });
}
