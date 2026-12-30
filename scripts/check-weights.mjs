/**
 * check-weights.mjs
 * ──────────────────────────────────────────────────────────────────
 * Compares every character's published weights with the most trusted guide that ranks
 * their substats, and lists who disagrees:
 *
 *   Zenless, Star Rail  Prydwen, from .sources/ (see sources.mjs)
 *   Genshin             Prydwen, else KQM, from the last
 *                       audit-genshin-weights.mjs report. Game8 alone is not
 *                       enough: it lists ATK% above CRIT for many carries.
 *
 * Nothing here changes a weight. A guide gives an order, not amounts, so a
 * disagreement is for a person to settle: correct the weight, or mark it
 * reviewed. A reviewed line stays quiet until the guide or our weights change.
 *
 * Usage: npm run check-weights              list what is not reviewed yet
 *        npm run check-weights -- --accept=Name,Name   mark these as reviewed
 *
 * scripts/refresh.mjs prints the same list in its summary.
 * ──────────────────────────────────────────────────────────────────
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { compare, parsePriority, SHORT } from "./audit-genshin-weights.mjs";
import { ZZZ_LABELS } from "./consensus.mjs";
import { readSources } from "./sources.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REVIEWED = path.join(ROOT, "scripts", "reviewed-weights.json");

const readJSON = (file) => {
  try {
    return JSON.parse(fs.readFileSync(path.resolve(ROOT, file), "utf8"));
  } catch {
    return null;
  }
};

/** Star Rail's scorer keys, as its guides write them. */
const HSR_LABELS = {
  HPDelta: "HP",
  HPAddedRatio: "HP%",
  AttackDelta: "ATK",
  AttackAddedRatio: "ATK%",
  DefenceDelta: "DEF",
  DefenceAddedRatio: "DEF%",
  SpeedDelta: "SPD",
  CriticalChanceBase: "CRIT Rate",
  CriticalDamageBase: "CRIT DMG",
  BreakDamageAddedRatioBase: "Break Effect",
  StatusProbabilityBase: "Effect Hit Rate",
  StatusResistanceBase: "Effect RES",
};

export const LABELS = { ...ZZZ_LABELS, ...HSR_LABELS };
const label = (stat) => LABELS[stat] ?? stat;

// ── Comparisons ─────────────────────────────────────────────────────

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

/** Below this weight a tie moves the score too little to be worth a review. */
const TIE_FLOOR = 0.5;

/** CRIT Rate and CRIT DMG: players balance them, so every table weights them alike. */
const CRIT_PAIRS = [
  ["CriticalChanceBase", "CriticalDamageBase"],
  ["20103", "21103"],
  ["CRIT_RATE", "CRIT_DMG"],
];

/**
 * Pairs [a, b] the guide ranks a above b, while the weights hold them level.
 * SPD and ER are left out: a guide puts them first as a target to reach, which
 * the build panel reports, and a weight cannot say.
 */
export function tiedStats(tiers, weights) {
  const rank = new Map();
  tiers.forEach((tier, i) => {
    for (const stat of tier) if (!rank.has(stat)) rank.set(stat, i);
  });
  const stats = [...rank.keys()].filter(
    (s) => s !== "SpeedDelta" && s !== "ENERGY_RECHARGE" && weights[s] >= TIE_FLOOR,
  );
  const isCrit = (a, b) => CRIT_PAIRS.some((pair) => pair.includes(a) && pair.includes(b));
  return stats.flatMap((a) =>
    stats
      .filter((b) => rank.get(a) < rank.get(b) && weights[a] === weights[b] && !isCrit(a, b))
      .map((b) => [a, b]),
  );
}

/** Stats weighted near the top that the guide never names. Flats follow their percent. */
export function unlistedStats(tiers, weights) {
  const listed = new Set(tiers.flat());
  const flat = new Set(["ATK", "HP", "DEF"]);
  return Object.keys(weights).filter(
    (stat) => weights[stat] >= 0.75 && !listed.has(stat) && !flat.has(label(stat)),
  );
}

const tierLine = (tiers) => tiers.map((t) => t.map(label).join(" = ")).join(" > ");

/** { id: line } for the characters of a table whose weights contradict Prydwen. */
function againstPrydwen(game, table) {
  const guides = readSources(game).prydwen?.characters ?? {};
  const out = {};
  for (const [id, { name, stats }] of Object.entries(table)) {
    const tiers = guides[id]?.substats;
    if (!tiers?.length) continue;
    const named = tiers.flat();
    const twice = [...new Set(named.filter((s, i) => named.indexOf(s) !== i))];
    const reasons = [
      // A guide never ranks a stat against itself: the page was misread.
      ...twice.map((s) => `the guide line reads ${label(s)} twice, check how it was parsed`),
      ...orderConflicts(tiers, stats).map(
        ([a, b]) => `${label(a)} ${stats[a] ?? 0} below ${label(b)} ${stats[b]}`,
      ),
      ...tiedStats(tiers, stats).map(
        ([a, b]) => `${label(a)} level with ${label(b)} at ${stats[a]}`,
      ),
      ...unlistedStats(tiers, stats).map((s) => `${label(s)} ${stats[s]} is not in the guide`),
    ];
    if (reasons.length)
      out[id] = `${name}: Prydwen "${tierLine(tiers)}", ours ${reasons.join(", ")}`;
  }
  return out;
}

/** The same for Genshin, from the audit report's guide lines and today's weights. */
export function againstAudit(results, table) {
  const out = {};
  for (const { avatarId, sources } of results) {
    const own = table[avatarId];
    const lead = ["prydwen", "kqm"].find(
      (s) => sources[s]?.priority && parsePriority(sources[s].priority).tiers.length,
    );
    if (!own || !lead) continue;
    const { tiers, erThreshold } = parsePriority(sources[lead].priority);
    const flags = [
      ...compare(own.stats, tiers, erThreshold),
      ...tiedStats(tiers, own.stats).map(
        ([a, b]) => `guide ranks ${SHORT[a]} above ${SHORT[b]}, we weight both ${own.stats[a]}`,
      ),
    ];
    if (flags.length)
      out[avatarId] =
        `${own.name}: ${lead === "kqm" ? "KQM" : "Prydwen"} "${sources[lead].priority}", ${flags.join("; ")}`;
  }
  return out;
}

/**
 * Zenless agents whose flat stat outweighs its percent twin. No guide means
 * that: it is a misread page ("ATK/Flat ATK" once came out as flat twice).
 */
export function flatAbovePercent(characters) {
  return Object.entries(characters).flatMap(([id, { name, stats }]) =>
    Object.entries({ 11102: 11103, 12102: 12103, 13102: 13103 })
      .filter(([percent, flat]) => stats[percent] && (stats[flat] ?? 0) > stats[percent])
      .map(([percent, flat]) => `${name} (${id}): flat ${label(flat)} outweighs ${label(percent)}`),
  );
}

/** Characters in both tables whose weights differ, as lines. Each table is { id: { name, stats } }. */
export function weightChanges(before, after) {
  return Object.entries(after).flatMap(([id, { name, stats }]) => {
    const old = before[id]?.stats;
    if (!old || !stats) return [];
    const moved = [...new Set([...Object.keys(old), ...Object.keys(stats)])].filter(
      (stat) => (old[stat] ?? 0) !== (stats[stat] ?? 0),
    );
    if (!moved.length) return [];
    return [
      `${name} (${id}): ${moved.map((s) => `${label(s)} ${old[s] ?? 0} -> ${stats[s] ?? 0}`).join(", ")}`,
    ];
  });
}

// ── The three games ─────────────────────────────────────────────────

/** Every game's weights as { game: { id: { name, stats } } }, Star Rail's with our overrides on top. */
export function readWeights() {
  const table = (rows) =>
    Object.fromEntries(
      rows.filter(([id, , stats]) => id && stats).map(([id, name, stats]) => [id, { name, stats }]),
    );
  const scoring = (game) =>
    table(
      Object.entries(readJSON(`src/${game}/data/scoring-metadata.json`)?.characters ?? {}).map(
        ([id, c]) => [id, c.name ?? id, c.stats],
      ),
    );
  const overrides = readJSON("src/hsr/data/weight-overrides.json") ?? {};
  const starRail = scoring("hsr");
  for (const [id, { stats }] of Object.entries(overrides)) {
    if (starRail[id]) Object.assign(starRail[id].stats, stats);
  }
  return {
    Genshin: table(
      Object.values(readJSON("src/data/genshin-optimizer.json") ?? {}).map((c) => [
        c.avatar_id,
        c.display_name,
        c.substat_weights,
      ]),
    ),
    "Star Rail": starRail,
    Zenless: scoring("zzz"),
  };
}

/** Disagreements per game as { game: { open: { id: line }, reviewed: count } }. */
export function checkWeights(weights = readWeights()) {
  const found = {
    Genshin: againstAudit(
      readJSON("plans/genshin-weight-audit.json")?.results ?? [],
      weights.Genshin,
    ),
    "Star Rail": againstPrydwen("hsr", weights["Star Rail"]),
    Zenless: againstPrydwen("zzz", weights.Zenless),
  };
  const reviewed = readJSON(REVIEWED) ?? {};
  return Object.fromEntries(
    Object.entries(found).map(([game, lines]) => {
      const open = Object.entries(lines).filter(([id, line]) => reviewed[game]?.[id] !== line);
      return [
        game,
        { open: Object.fromEntries(open), reviewed: Object.keys(lines).length - open.length },
      ];
    }),
  );
}

function main() {
  const accept = (process.argv.find((a) => a.startsWith("--accept=")) ?? "")
    .slice(9)
    .split(",")
    .map((n) => n.trim().toLowerCase())
    .filter(Boolean);
  const weights = readWeights();
  const reviewed = readJSON(REVIEWED) ?? {};
  const unused = new Set(accept);
  for (const [game, { open, reviewed: quiet }] of Object.entries(checkWeights(weights))) {
    const lines = Object.entries(open);
    if (!accept.length) {
      console.log(`\n${game}: ${lines.length} to look at, ${quiet} reviewed before`);
      for (const [id, line] of lines) console.log(`  • (${id}) ${line}`);
      continue;
    }
    for (const [id, line] of lines) {
      const name = weights[game][id].name.toLowerCase();
      const by = [name, id].find((key) => accept.includes(key));
      if (!by) continue;
      (reviewed[game] ??= {})[id] = line;
      unused.delete(by);
      console.log(`  ✔ reviewed: ${line}`);
    }
  }
  if (!accept.length) return;
  fs.writeFileSync(REVIEWED, JSON.stringify(reviewed, null, 2) + "\n");
  if (unused.size) {
    console.log(`  ✖ not on the list: ${[...unused].join(", ")}`);
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
