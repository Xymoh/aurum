/**
 * Where a build's SPD sits against the figures its guide lists.
 *
 * Speed only pays off at breakpoints: the extra turn comes at 134, and the
 * points between there and the last one do next to nothing. The score cannot
 * say so, because it weighs every SPD roll alike, so this puts the guide's
 * own figures next to the real one.
 */

import type { GuideStat } from "../lib/buildTarget/guide";

export interface SpdTarget {
  /** The SPD to reach: for a range, its lower end. */
  spd: number;
  /** The figure as the guide writes it ("160-200", "134+"), or null for base SPD. */
  text: string | null;
}

/**
 * Two breakpoints that guides round up: a second turn in the first cycle
 * takes 133.33 SPD and a fifth by the third takes 142.86, so 133.4 is not
 * short of "134".
 */
const EXACT: Record<number, number> = { 134: 10000 / 75, 143: 10000 / 70 };

/** Summed stats carry floating-point dust, and 160 has to count as 160. */
const EPSILON = 1e-6;

/** The guide's SPD line as written, or null when it has none. */
export function guideSpdText(stats: GuideStat[]): string | null {
  const listed = stats.filter((s) => /^(spd|speed)\b/i.test(s.label));
  // Sources are merged heaviest first and disagree on wording, so the first
  // one speaks. Only a guide that splits SPD by role has no plain entry.
  const plain = listed.find((s) => /^(spd|speed)$/i.test(s.label.trim()));
  const values = (plain ? [plain] : listed).map((s) => s.value);
  return values.length > 0 ? values.join(" / ") : null;
}

/**
 * The SPD figures in a guide's line, lowest first. They are written by hand
 * ("Base Speed / 134+", "160 - 200+ SPD", "<95"), so anything that is not a
 * figure to reach is dropped: ceilings, and numbers below the character's own
 * base.
 *
 * Null when the line says more than figures ("164 with Ruan Mei"): the
 * condition matters and cannot be judged here, so callers quote it instead.
 */
export function spdTargets(line: string, baseSpd: number): SpdTarget[] | null {
  const figures = line.replace(/\(before combat\)/gi, "");
  if (/[^\d\s/+<\-–]/.test(figures.replace(/\b(base|spd|speed)\b/gi, ""))) return null;

  const found = new Map<number, SpdTarget>();
  for (const part of figures.split("/")) {
    const figure = /(<\s*)?(\d+)(?:\s*[-–]\s*(\d+))?[^+\d]*(\+)?/.exec(part);
    if (figure) {
      const [, ceiling, from, to, plus] = figure;
      const spd = Number(from);
      if (ceiling || spd < baseSpd) continue;
      found.set(spd, { spd, text: `${from}${to ? `-${to}` : ""}${plus ?? ""}` });
    } else if (/base/i.test(part)) {
      found.set(baseSpd, { spd: baseSpd, text: null });
    }
  }
  return [...found.values()].sort((a, b) => a.spd - b.spd);
}

/** The last target a build reaches and the next one it does not. */
export function spdStanding(spd: number, targets: SpdTarget[]) {
  const reached = targets.filter((t) => spd + EPSILON >= (EXACT[t.spd] ?? t.spd));
  return { last: reached.at(-1) ?? null, next: targets[reached.length] ?? null };
}
