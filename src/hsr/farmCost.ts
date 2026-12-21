/**
 * What a relic's score means for its slot, and what it costs in Trailblaze
 * Power to farm a better one: ../lib/percentile and ../lib/farmCost on Star
 * Rail's drop model.
 *
 * Every constant here is the one Fribbels' "Estimated TBP" uses (MIT,
 * src/lib/relics/estTbp/estTbp.ts in fribbels/hsr-optimizer), so a figure
 * here and a figure there start from the same assumptions. They compute the
 * odds exactly; this samples them, which is what lets it score each drop with
 * the real scorer instead of a simplified one.
 */

import type { HsrSlot, HsrStatKey } from "./types";
import { contributionFor, HIGH_ROLL, mainStatWeight, optimalScore } from "./scoring";
import { tiersFor } from "./reroll";
import { getScoringMeta } from "./weights";
import { daysToBeat, upgradeOdds, type FarmCost } from "../lib/farmCost";
import { hash, mulberry32, SAMPLES, shareBelow } from "../lib/percentile";

/** How often each stat is drawn as a substat. The weights sum to 100. */
const POOL: Array<[HsrStatKey, number]> = [
  ["HPDelta", 10],
  ["AttackDelta", 10],
  ["DefenceDelta", 10],
  ["HPAddedRatio", 10],
  ["AttackAddedRatio", 10],
  ["DefenceAddedRatio", 10],
  ["SpeedDelta", 4],
  ["CriticalChanceBase", 6],
  ["CriticalDamageBase", 6],
  ["StatusProbabilityBase", 8],
  ["StatusResistanceBase", 8],
  ["BreakDamageAddedRatioBase", 8],
];

const ELEMENT = 0.64 / 7;
const ROPE = 0.8 / 3;

/** Main stat odds per slot. NECK is the Planar Sphere, OBJECT the Link Rope. */
const MAIN_ODDS: Record<HsrSlot, Partial<Record<HsrStatKey, number>>> = {
  HEAD: { HPDelta: 1 },
  HAND: { AttackDelta: 1 },
  BODY: {
    HPAddedRatio: 0.2,
    AttackAddedRatio: 0.2,
    DefenceAddedRatio: 0.2,
    CriticalChanceBase: 0.1,
    CriticalDamageBase: 0.1,
    HealRatioBase: 0.1,
    StatusProbabilityBase: 0.1,
  },
  FOOT: { HPAddedRatio: 0.3, AttackAddedRatio: 0.3, DefenceAddedRatio: 0.3, SpeedDelta: 0.1 },
  NECK: {
    HPAddedRatio: 0.12,
    AttackAddedRatio: 0.12,
    DefenceAddedRatio: 0.12,
    PhysicalAddedRatio: ELEMENT,
    FireAddedRatio: ELEMENT,
    IceAddedRatio: ELEMENT,
    ThunderAddedRatio: ELEMENT,
    WindAddedRatio: ELEMENT,
    QuantumAddedRatio: ELEMENT,
    ImaginaryAddedRatio: ELEMENT,
  },
  OBJECT: {
    HPAddedRatio: ROPE,
    AttackAddedRatio: ROPE,
    DefenceAddedRatio: ROPE,
    BreakDamageAddedRatioBase: 0.15,
    SPRatioBase: 0.05,
  },
};

/** A cavern or a simulated world drops two sets. */
const SET_ODDS = 0.5;
/** Four cavern slots, two ornament slots, each equally often. */
const SLOT_ODDS: Record<HsrSlot, number> = {
  HEAD: 0.25,
  HAND: 0.25,
  BODY: 0.25,
  FOOT: 0.25,
  NECK: 0.5,
  OBJECT: 0.5,
};
/** Five-star relics from one 40-power run at the top difficulty. */
const RELICS_PER_RUN = 2.1;
const POWER_PER_RUN = 40;
/** One Trailblaze Power every six minutes. */
const POWER_PER_DAY = 240;

/** One relic in five drops with all four substats; the rest spend an upgrade on the fourth. */
const FOUR_LINE_CHANCE = 0.2;

/** The substats of one random +15 five-star relic, as total value per stat in display units. */
function sampleSubstats(rand: () => number, mainKey: HsrStatKey): Array<[HsrStatKey, number]> {
  const pool = POOL.filter(([key]) => key !== mainKey);
  const subs: Array<[HsrStatKey, number]> = [];
  const roll = (key: HsrStatKey) => {
    const tiers = tiersFor(key);
    return HIGH_ROLL[key] * tiers[Math.floor(rand() * tiers.length)];
  };
  for (let i = 0; i < 4; i++) {
    // Drawn by weight, without replacement: a relic never repeats a substat.
    let r = rand() * pool.reduce((n, [, w]) => n + w, 0);
    let at = 0;
    while (at < pool.length - 1 && (r -= pool[at][1]) > 0) at++;
    const [key] = pool.splice(at, 1)[0];
    subs.push([key, roll(key)]);
  }
  const upgrades = rand() < FOUR_LINE_CHANCE ? 5 : 4;
  for (let i = 0; i < upgrades; i++) {
    const sub = subs[Math.floor(rand() * 4)];
    sub[1] += roll(sub[0]);
  }
  return subs;
}

const cache = new Map<string, Float64Array>();

/** Sorted scores of SAMPLES random +15 relics for this character, slot and main stat. */
function scoreDistribution(avatarId: number, slot: HsrSlot, mainKey: HsrStatKey): Float64Array {
  const key = `${avatarId}|${slot}|${mainKey}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const meta = getScoringMeta(avatarId);
  const contribution = contributionFor(meta, mainKey);
  const ideal = optimalScore(slot, mainKey, meta);
  const rand = mulberry32(hash(key));
  const scores = new Float64Array(SAMPLES);
  if (Number.isFinite(ideal) && ideal > 0) {
    for (let i = 0; i < SAMPLES; i++) {
      let weighted = 0;
      for (const [sub, value] of sampleSubstats(rand, mainKey)) {
        weighted += value * contribution(sub);
      }
      scores[i] = (weighted / ideal) * 200;
    }
    scores.sort();
  }
  cache.set(key, scores);
  return scores;
}

/** The share of random relics for this slot and main stat that a score beats, 0 to 1. */
export function hsrScorePercentile(
  avatarId: number,
  slot: HsrSlot,
  mainKey: HsrStatKey,
  percent: number,
): number {
  return shareBelow(scoreDistribution(avatarId, slot, mainKey), percent);
}

/**
 * Days of Trailblaze Power to farm a relic for this slot that scores above
 * `currentPercent`, or null when the simulation holds no better relic.
 * A drop counts when it is the right set and slot, carries a main stat the
 * character's build lists, and then out-rolls the current piece.
 *
 * Ignores relic synthesis and Self-Modeling Resin, so it overstates the cost.
 */
export function hsrFarmCost(
  avatarId: number,
  slot: HsrSlot,
  currentPercent: number,
): FarmCost | null {
  const meta = getScoringMeta(avatarId);
  let better = 0;
  let gain = 0;
  for (const [main, odds] of Object.entries(MAIN_ODDS[slot]) as [HsrStatKey, number][]) {
    if (mainStatWeight(slot, main, meta) < 1) continue;
    const upgrade = upgradeOdds(scoreDistribution(avatarId, slot, main), currentPercent);
    better += odds * upgrade.share;
    gain += odds * upgrade.gain;
  }
  const days = daysToBeat(
    SET_ODDS * SLOT_ODDS[slot] * better * RELICS_PER_RUN,
    POWER_PER_RUN,
    POWER_PER_DAY,
  );
  return days && { ...days, gain: gain / better };
}
