/**
 * What it costs, in days of resin, to farm a piece that beats the one in a
 * slot: the same idea as Fribbels' "Estimated TBP" for Star Rail, built on
 * the drop simulation in ./percentile.
 *
 * A five-star domain drop has to be the right set (one of the two a domain
 * gives), the right slot, a main stat the build accepts, and then roll better
 * substats than the current piece once levelled. The first three are fixed
 * odds; the last is one minus the piece's percentile.
 */

import type { ArtifactSlot } from "../types/artifact";
import type { GenshinElement } from "../types/character";
import type { FightProp } from "../types/enka";
import { ELEMENT_DMG_MAP } from "./constants";
import { SAMPLES, scoreDistribution, shareBelow } from "./percentile";
import { checkMainStat } from "./scoring";

/** Main stat odds per slot: genshin-impact.fandom.com/wiki/Artifact/Distribution */
const MAIN_ODDS: Record<ArtifactSlot, Partial<Record<FightProp, number>>> = {
  FLOWER: { FIGHT_PROP_HP: 1 },
  PLUME: { FIGHT_PROP_ATTACK: 1 },
  SANDS: {
    FIGHT_PROP_HP_PERCENT: 0.2668,
    FIGHT_PROP_ATTACK_PERCENT: 0.2666,
    FIGHT_PROP_DEFENSE_PERCENT: 0.2666,
    FIGHT_PROP_CHARGE_EFFICIENCY: 0.1,
    FIGHT_PROP_ELEMENT_MASTERY: 0.1,
  },
  GOBLET: {
    FIGHT_PROP_HP_PERCENT: 0.1925,
    FIGHT_PROP_ATTACK_PERCENT: 0.1925,
    FIGHT_PROP_DEFENSE_PERCENT: 0.19,
    FIGHT_PROP_FIRE_ADD_HURT: 0.05,
    FIGHT_PROP_ELEC_ADD_HURT: 0.05,
    FIGHT_PROP_ICE_ADD_HURT: 0.05,
    FIGHT_PROP_WATER_ADD_HURT: 0.05,
    FIGHT_PROP_GRASS_ADD_HURT: 0.05,
    FIGHT_PROP_WIND_ADD_HURT: 0.05,
    FIGHT_PROP_ROCK_ADD_HURT: 0.05,
    FIGHT_PROP_PHYSICAL_ADD_HURT: 0.05,
    FIGHT_PROP_ELEMENT_MASTERY: 0.025,
  },
  CIRCLET: {
    FIGHT_PROP_HP_PERCENT: 0.22,
    FIGHT_PROP_ATTACK_PERCENT: 0.22,
    FIGHT_PROP_DEFENSE_PERCENT: 0.22,
    FIGHT_PROP_CRITICAL: 0.1,
    FIGHT_PROP_CRITICAL_HURT: 0.1,
    FIGHT_PROP_HEAL_ADD: 0.1,
    FIGHT_PROP_ELEMENT_MASTERY: 0.04,
  },
};

/** A domain drops two sets, and each of the five slots equally often. */
const SET_ODDS = 0.5;
const SLOT_ODDS = 0.2;
/**
 * Five-star pieces per run at domain level VI (AR 45): one, plus a second
 * 6.5% of the time. From the reward table on any Domain of Blessing page,
 * e.g. genshin-impact.fandom.com/wiki/Midsummer_Courtyard
 */
const DROPS_PER_RUN = 1.065;
const RESIN_PER_RUN = 20;
/** One resin every eight minutes. */
const RESIN_PER_DAY = 180;

export interface FarmCost {
  /** Days of resin by which half of players would have an upgrade. */
  days: number;
  /** The lucky and unlucky quarter: "usually between these". */
  low: number;
  high: number;
  /** Score points the upgrade adds on average, once it lands. */
  gain: number;
}

/** Past this many days a better piece is not worth chasing: say so instead of a number. */
export const LEAVE_IT_DAYS = 90;

/**
 * Days of stamina until a run has produced the piece, given the chance one
 * run does: the median, with the lucky and unlucky quarter either side.
 * Null when the chance is zero. Shared by the three games.
 */
export function daysToBeat(
  perRun: number,
  staminaPerRun: number,
  staminaPerDay: number,
): Pick<FarmCost, "days" | "low" | "high"> | null {
  if (!(perRun > 0)) return null;
  const daysAt = (quantile: number) =>
    ((Math.log(1 - quantile) / Math.log(1 - Math.min(perRun, 0.999999))) * staminaPerRun) /
    staminaPerDay;
  return { days: daysAt(0.5), low: daysAt(0.25), high: daysAt(0.75) };
}

/** A percentile as a drop count: 0.97 is "1 in 33". Null at the very top, where no sample beats it. */
export function oneInDrops(percentile: number): number | null {
  return percentile < 1 ? Math.round(1 / (1 - percentile)) : null;
}

/**
 * What a sorted sample of drops says about beating a score: the share of
 * drops that do, and the points they add, summed over the whole sample so
 * that gain / share is the average upgrade.
 */
export function upgradeOdds(scores: Float64Array, current: number) {
  const from = Math.round(shareBelow(scores, current) * scores.length);
  let gain = 0;
  for (let i = from; i < scores.length; i++) gain += scores[i] - current;
  return { share: (scores.length - from) / scores.length, gain: gain / scores.length };
}

/** A drop this rare or rarer earns a share card its extra line: the top 5% for its slot. */
export const LUCK_WORTH_SHOWING = 20;

/** The rarest of a build's pieces as "one in this many drops", when it is worth boasting about. */
export function luckiest<S>(
  pieces: { slot: S; percentile: number }[],
): { slot: S; n: number } | null {
  let best: { slot: S; n: number } | null = null;
  for (const piece of pieces) {
    // Nothing in the simulation beats it: at least as rare as the sample is large.
    const n = oneInDrops(piece.percentile) ?? SAMPLES;
    if (!best || n > best.n) best = { slot: piece.slot, n };
  }
  return best && best.n >= LUCK_WORTH_SHOWING ? best : null;
}

/**
 * Days of resin to farm a piece for this slot that scores above
 * `currentPercent` (0 for an empty slot), or null when the simulation holds
 * no better piece at all.
 *
 * Ignores the Strongbox, Sanctifying Elixir and off-set pieces, so it
 * overstates the cost; it also counts a candidate as known the moment it
 * drops, though finding out means levelling it.
 */
export function farmCost(
  avatarId: number,
  slot: ArtifactSlot,
  currentPercent: number,
  element?: GenshinElement,
): FarmCost | null {
  let better = 0;
  let gain = 0;
  for (const [main, odds] of Object.entries(MAIN_ODDS[slot]) as [FightProp, number][]) {
    // "Elemental DMG" in a build means the character's own element.
    const goblet = ELEMENT_DMG_MAP[main];
    if (goblet && element && goblet !== element) continue;
    if (!checkMainStat(slot, main, avatarId, element).isCorrect) continue;
    const upgrade = upgradeOdds(scoreDistribution(avatarId, main), currentPercent);
    better += odds * upgrade.share;
    gain += odds * upgrade.gain;
  }
  // shortcut: 1,500 samples cannot see past the top 0.07%, so the very best
  // pieces get no figure and callers say "3+ months"; raise SAMPLES if an
  // actual number of years should be shown.
  const days = daysToBeat(
    SET_ODDS * SLOT_ODDS * better * DROPS_PER_RUN,
    RESIN_PER_RUN,
    RESIN_PER_DAY,
  );
  return days && { ...days, gain: gain / better };
}

/** Whole days for display, never "0". */
export function wholeDays(days: number): number {
  return Math.max(1, Math.round(days));
}
