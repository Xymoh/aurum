import { describe, expect, it } from "vitest";
import fixture from "../fixtures/hsr-showcase.json";
import setBonusData from "../../src/hsr/data/set-bonuses.json";
import type { GuideFile, SetBonusFile } from "../../src/lib/buildTarget/guide";
import { parseHsrShowcase, type RawHsrResponse } from "../../src/hsr/parsing";
import type { HsrCharacter } from "../../src/hsr/types";
import { scoreCharacter } from "../../src/hsr/scoring";
import { readSpdRules, ruleStanding, spdRulesFor } from "../../src/hsr/spdRules";
import { guideSpdText, spdStanding, spdTargets } from "../../src/hsr/spdTarget";
import { baseSpeed } from "../../src/hsr/stats";

const SETS = setBonusData as unknown as SetBonusFile;
const GUIDES = Object.fromEntries(
  Object.entries(
    import.meta.glob<GuideFile>("../../src/hsr/data/guides/*.json", {
      eager: true,
      import: "default",
    }),
  ).map(([path, guide]) => [/(\d+)\.json$/.exec(path)![1], guide]),
);

const read = (value: string, base = 100) =>
  spdTargets(value, base)?.map((t) => t.text ?? "base") ?? null;

describe("SPD targets from guide text", () => {
  it("reads lists, ranges and base SPD, lowest first", () => {
    expect(read("Base Speed / 134 / 143")).toEqual(["base", "134", "143"]);
    expect(read("200 / 184")).toEqual(["184", "200"]);
    expect(read("160 - 200+ SPD")).toEqual(["160-200+"]);
    expect(read("160 SPD+")).toEqual(["160+"]);
  });

  it("drops what is not a figure to reach: a ceiling, or less than base", () => {
    expect(read("Base Speed / <95", 95)).toEqual(["base"]);
    expect(read("1", 107)).toEqual([]);
  });

  it("does not judge a line with conditions in it", () => {
    expect(read("150 / 164 (with Ruan Mei) / 178-188 (with The Dahlia)")).toBeNull();
    expect(read("180 with her signature, 160 without")).toBeNull();
  });

  it("follows the first source, but keeps every role when a guide splits by role", () => {
    const two = [
      { label: "SPD", value: "157" },
      { label: "Speed", value: "150 / 164" },
    ];
    expect(guideSpdText(two)).toBe("157");
    const roles = [
      { label: "SPD (Sub-DPS)", value: "140+ SPD (Before Combat)" },
      { label: "SPD (Main DPS)", value: "120+ SPD (Before Combat)" },
    ];
    expect(read(guideSpdText(roles)!)).toEqual(["120+", "140+"]);
    expect(guideSpdText([{ label: "ATK", value: "3000" }])).toBeNull();
  });
});

describe("where a build stands on the guide's figures", () => {
  const targets = spdTargets("101 / 134 / 160+", 101)!;

  it("names the last figure reached and the next", () => {
    expect(spdStanding(106.2, targets)).toMatchObject({ last: { spd: 101 }, next: { spd: 134 } });
    expect(spdStanding(98, targets).last).toBeNull();
    expect(spdStanding(171, targets).next).toBeNull();
  });

  it("counts the real breakpoint behind a rounded-up 134, and nothing short of 160", () => {
    expect(spdStanding(133.4, targets).last?.spd).toBe(134);
    expect(spdStanding(133.2, targets).last?.spd).toBe(101);
    expect(spdStanding(159.96, targets).last?.spd).toBe(134);
    expect(spdStanding(160 - 1e-9, targets).last?.spd).toBe(160);
  });
});

describe("the game's own SPD conditions", () => {
  it("reads each way the game words one", () => {
    const rule = (text: string) => readSpdRules(text)[0];
    expect(rule("When the wearer's SPD reaches **120** or higher, ATK increases")).toEqual({
      tiers: [120],
      below: false,
      strict: false,
    });
    expect(rule("When Cipher's SPD is higher than or equal to 140/170, CRIT")).toMatchObject({
      tiers: [140, 170],
      strict: false,
    });
    for (const text of [
      "When the wearer's SPD is equal to or higher than 135/160, the wearer deals",
      "if the wearer's SPD is greater than or equal to 135/160, increases",
      "When the wearer's SPD is 135/160 or higher, the wearer and their memosprite's",
      "When Aeon's SPD reaches 135/160 or higher, the Elation stat",
    ]) {
      expect(rule(text), text).toEqual({ tiers: [135, 160], below: false, strict: false });
    }
    expect(rule("When Hyacine's SPD exceeds 200, increases")).toMatchObject({ strict: true });
    expect(rule("SPD is greater than 160/240/320, the Joint ATK")).toMatchObject({ strict: true });
    expect(rule("if the wearer's SPD is lower than 110/95, increases")).toMatchObject({
      tiers: [110, 95],
      below: true,
    });
  });

  it("leaves alone SPD that is a buff, a summon's, or somebody else's", () => {
    for (const text of [
      "Increases SPD of all allies by 50 for 2 turn(s).",
      "summons Netherwing with an initial SPD of 165",
      "its SPD is lowered by 20%",
      "when the target's SPD is lower than 100, DMG increases",
    ]) {
      expect(readSpdRules(text), text).toEqual([]);
    }
  });

  it("says which tier is met and how far the next one is", () => {
    const glamoth = { source: "", tiers: [135, 160], below: false, strict: false };
    expect(ruleStanding(146.1, glamoth)).toMatchObject({ met: 135, next: 160 });
    expect(ruleStanding(146.1, glamoth).gap).toBeCloseTo(13.9, 5);
    expect(ruleStanding(160 - 1e-9, glamoth)).toMatchObject({ met: 160, next: null });

    const poet = { source: "", tiers: [110, 95], below: true, strict: false };
    expect(ruleStanding(120, poet)).toMatchObject({ met: null, next: 110 });
    expect(ruleStanding(100, poet)).toMatchObject({ met: 110, next: 95 });
    expect(ruleStanding(87, poet)).toMatchObject({ met: 95, next: null });

    const hyacine = { source: "", tiers: [200], below: false, strict: true };
    expect(ruleStanding(200, hyacine)).toMatchObject({ met: null, gap: 0.1 });
  });

  it("only counts what the build has: worn pieces, taken traces, owned Eidolons, its cone", () => {
    const rule = (n: number) => `When the wearer's SPD is ${n} or higher, ATK increases by 10%.`;
    const sets: SetBonusFile = {
      1: { name: "Set", bonuses: [{ pieces: 4, text: rule(120) }] },
    };
    const entry = (kind: string, n: number) => ({ kind, name: "x", text: rule(n), iconUrl: null });
    const guide = {
      kit: [
        { id: "traces", entries: [entry("A2", 130), entry("A6", 140)] },
        { id: "eidolons", entries: [entry("E6", 150)] },
      ],
      weapons: [{ id: "7", name: "Cone", passive: { name: "x", text: rule(170) } }],
    } as unknown as GuideFile;
    const any = scoreCharacter(parseHsrShowcase(fixture as RawHsrResponse).characters[0]);
    const tiers = (over: Partial<HsrCharacter>, pieces = 0) =>
      spdRulesFor(
        {
          ...any,
          traceNodes: [],
          eidolon: 0,
          lightCone: null,
          ...over,
          diagnostics: { ...any.diagnostics, sets: [{ setId: 1, name: "Set", pieces }] },
        },
        guide,
        sets,
      ).flatMap((r) => r.tiers);

    expect(tiers({}, 2)).toEqual([]);
    expect(tiers({}, 4)).toEqual([120]);
    // Reworked characters number their nodes with a prefix; the ending holds.
    expect(tiers({ traceNodes: [1409101] })).toEqual([130]);
    expect(tiers({ traceNodes: [11409103] })).toEqual([140]);
    expect(tiers({ eidolon: 5 })).toEqual([]);
    expect(tiers({ eidolon: 6 })).toEqual([150]);
    expect(tiers({ lightCone: { ...any.lightCone!, id: 7 } })).toEqual([170]);
    expect(tiers({ lightCone: { ...any.lightCone!, id: 8 } })).toEqual([]);
  });
});

/**
 * A look over the shipped data that warns and never fails. A refresh brings
 * in text nobody has seen yet, and a line the panel leaves out is no reason
 * to hold back everything else in it. `npm run refresh` ends by running the
 * tests, so the warning shows up there.
 */
describe("shipped game and guide text", () => {
  it("reports SPD text the panel cannot read", () => {
    const unread: string[] = [];
    const check = (where: string, text: string) => {
      for (const clause of text.replaceAll("**", "").split(/[.,;\n]/)) {
        const threshold =
          /\bSPD\b/.test(clause) &&
          /reach|exceed|higher|greater|lower than|less than|at least|above|below|or more/i.test(
            clause,
          ) &&
          /(?<![\d/])\d{2,3}(?![\d%])/.test(clause) &&
          // "For every 10 SPD that exceeds 100" is a scaling, with nothing to reach.
          !/for every/i.test(clause);
        if (threshold && readSpdRules(clause).length === 0) unread.push(`${where}: ${clause}`);
      }
    };
    for (const set of Object.values(SETS)) set.bonuses.forEach((b) => check(set.name, b.text));
    for (const [id, guide] of Object.entries(GUIDES)) {
      guide.kit.forEach((g) => g.entries.forEach((e) => check(`${id} ${e.kind}`, e.text)));
      guide.weapons.forEach((w) => w.passive && check(w.name, w.passive.text));
      const line = guideSpdText(guide.endgameStats);
      if (line !== null && spdTargets(line, baseSpeed(Number(id)))?.length === 0) {
        unread.push(`${id} guide: SPD "${line}"`);
      }
    }
    if (unread.length > 0) {
      console.warn(`SPD text the Star Rail panel leaves out:\n  ${unread.join("\n  ")}`);
    }
  });
});
