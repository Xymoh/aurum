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
import { scorePercentile } from "./percentile";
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
/** Five-star pieces per run at the top domain level: the community-measured average. */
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
  for (const [main, odds] of Object.entries(MAIN_ODDS[slot]) as [FightProp, number][]) {
    // "Elemental DMG" in a build means the character's own element.
    const goblet = ELEMENT_DMG_MAP[main];
    if (goblet && element && goblet !== element) continue;
    if (!checkMainStat(slot, main, avatarId, element).isCorrect) continue;
    better += odds * (1 - scorePercentile(avatarId, main, currentPercent));
  }
  const perRun = SET_ODDS * SLOT_ODDS * better * DROPS_PER_RUN;
  // shortcut: 1,500 samples cannot see past the top 0.07%, so the very best
  // pieces get no figure; raise SAMPLES if "years to beat" should be shown.
  if (perRun <= 0) return null;
  const daysAt = (quantile: number) =>
    ((Math.log(1 - quantile) / Math.log(1 - perRun)) * RESIN_PER_RUN) / RESIN_PER_DAY;
  return { days: daysAt(0.5), low: daysAt(0.25), high: daysAt(0.75) };
}

/** Whole days for display, never "0". */
export function wholeDays(days: number): number {
  return Math.max(1, Math.round(days));
}
