/**
 * The game's own SPD conditions on a build: "when the wearer's SPD reaches
 * 120 or higher" on a set, a trace, an Eidolon or a Light Cone.
 *
 * Read out of the game text the guide refresh already brings in, not kept as
 * a list, so a new set or character is covered the day its text arrives. The
 * wording is regular enough for that. A condition worded some new way is left
 * out of the panel, and the unit tests print a warning naming it.
 */

import type { GuideFile, SetBonusFile } from "../lib/buildTarget/guide";
import type { HsrCharacter } from "./types";

export interface SpdRule {
  /** What it belongs to: a set, "A6 Tempestuous Halt", a Light Cone. */
  source: string;
  /** The thresholds in the order the text gives them, weakest effect first. */
  tiers: number[];
  /** Wants SPD under the threshold, as Poet of Mourning Collapse does. */
  below: boolean;
  /** "Exceeds 200" is not met at 200 itself. */
  strict: boolean;
}

/** Summed stats carry floating-point dust, and 120 has to count as 120. */
const EPSILON = 1e-6;

const CONDITION =
  /(\S+\s+)?\bSPD (?:is|reaches|(exceeds))\s+(?:(equal to or higher|higher than or equal to|greater than or equal to|higher|greater|lower|less)\s+)?(?:than\s+|to\s+)?(\d+(?:\/\d+)*)(?![\d/%])/g;

/** Every SPD condition a piece of game text puts on its owner. */
export function readSpdRules(text: string): Omit<SpdRule, "source">[] {
  return [...text.replaceAll("**", "").matchAll(CONDITION)]
    .filter(([, owner]) => !/^(target|enem|ally|allies|teammate)/i.test(owner ?? ""))
    .map(([, , exceeds, comparison, tiers]) => ({
      tiers: tiers.split("/").map(Number),
      below: comparison === "lower" || comparison === "less",
      strict: Boolean(exceeds) || comparison === "higher" || comparison === "greater",
    }));
}

/** The conditions this build has switched on: worn sets, taken traces, owned Eidolons, its cone. */
export function spdRulesFor(
  character: HsrCharacter,
  guide: GuideFile | null,
  setBonuses: SetBonusFile,
): SpdRule[] {
  const texts: { source: string; text: string }[] = [];

  for (const set of character.diagnostics.sets) {
    for (const bonus of setBonuses[set.setId]?.bonuses ?? []) {
      if (set.pieces >= bonus.pieces) texts.push({ source: set.name, text: bonus.text });
    }
  }

  // Major traces are nodes 101 to 103 on every character, in A2, A4, A6 order.
  const taken = new Set(character.traceNodes.map((id) => id % 1000));
  const traceNode: Record<string, number> = { A2: 101, A4: 102, A6: 103 };
  for (const group of guide?.kit ?? []) {
    for (const entry of group.entries) {
      if (group.id === "traces" && !taken.has(traceNode[entry.kind])) continue;
      if (group.id === "eidolons" && Number(entry.kind.slice(1)) > character.eidolon) continue;
      texts.push({ source: `${entry.kind} ${entry.name}`, text: entry.text });
    }
  }

  const cone = guide?.weapons.find((w) => w.id === String(character.lightCone?.id));
  if (cone?.passive) texts.push({ source: cone.name, text: cone.passive.text });

  return texts.flatMap(({ source, text }) =>
    readSpdRules(text).map((rule) => ({ source, ...rule })),
  );
}

/** The best tier a build meets, the next one up, and the SPD between here and there. */
export function ruleStanding(spd: number, { tiers, below, strict }: SpdRule) {
  const met = tiers.filter((tier) =>
    below ? spd < tier - EPSILON : strict ? spd > tier + EPSILON : spd >= tier - EPSILON,
  );
  const next = tiers[met.length] ?? null;
  return {
    met: met.at(-1) ?? null,
    next,
    // Rounded up, and never "0.0": a strict threshold is missed at the number itself.
    gap: next === null ? 0 : Math.max(0.1, Math.ceil((Math.abs(next - spd) - EPSILON) * 10) / 10),
  };
}
