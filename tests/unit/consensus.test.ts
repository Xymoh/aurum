import { describe, expect, it } from "vitest";
// prettier-ignore
// @ts-expect-error - plain ESM script, no type declarations
import { consensusPicks, leadWith, medianTarget, priorityLine, rankedVote, voteMainStats, voteSubstats } from "../../scripts/consensus.mjs";
import {
  againstAudit,
  flatAbovePercent,
  orderConflicts,
  readWeights,
  tiedStats,
  unlistedStats,
  weightChanges,
  // @ts-expect-error - plain ESM script, no type declarations
} from "../../scripts/check-weights.mjs";
// @ts-expect-error - plain ESM script, no type declarations
import { guideDate, hsrSetPicks, hsrSubstats } from "../../scripts/fetch-prydwen-sets.mjs";
// @ts-expect-error - plain ESM script, no type declarations
import { collapsedFields } from "../../scripts/sources.mjs";

const entry = (fields: Record<string, unknown>) => ({
  name: "Test",
  url: "",
  updated: null,
  role: null,
  weapons: [],
  teams: [],
  synergies: [],
  mainStats: null,
  substats: null,
  endgameStats: [],
  skillPriority: null,
  tracePriority: null,
  erTarget: null,
  sets: [],
  ...fields,
});

const items = (ranked: Array<{ item: unknown }>) => ranked.map((r) => r.item);

describe("rankedVote", () => {
  it("lets the heavier source lead but not override two lighter ones that agree", () => {
    const ranked = rankedVote([
      { weight: 3, items: ["A", "B", "C"] },
      { weight: 2, items: ["B", "A", "D"] },
      { weight: 1, items: ["B", "D"] },
    ]);
    // A: 3 + 1 = 4; B: 1.5 + 2 + 1 = 4.5; D: 0.67 + 0.5; C: 1.
    expect(items(ranked)).toEqual(["B", "A", "D", "C"]);
  });

  it("breaks a tie for the heavier source", () => {
    expect(
      items(
        rankedVote([
          { weight: 1, items: ["X"] },
          { weight: 2, items: ["Y", "X"] },
        ]),
      ),
    ).toEqual(["Y", "X"]);
  });

  it("counts the same pick from two sites once, keeping the heavier site's copy", () => {
    const ranked = rankedVote(
      [
        { weight: 2, items: [{ id: "1", refinement: 5 }] },
        { weight: 3, items: [{ id: "1", refinement: 1 }] },
      ],
      (w: { id: string }) => w.id,
    );
    expect(items(ranked)).toEqual([{ id: "1", refinement: 1 }]);
  });
});

describe("voteMainStats", () => {
  it("keeps an alternative only when other sources back it", () => {
    const stats = voteMainStats([
      {
        weight: 3,
        entry: entry({
          mainStats: { SANDS: ["ATK_PERCENT", "ELEMENTAL_MASTERY"], GOBLET: ["PYRO_DMG"] },
        }),
      },
      {
        weight: 2,
        entry: entry({
          mainStats: { SANDS: ["ATK_PERCENT"], GOBLET: ["PYRO_DMG", "ATK_PERCENT"] },
        }),
      },
      { weight: 1, entry: entry({ mainStats: { SANDS: ["ELEMENTAL_MASTERY"] } }) },
    ]);
    // Sands: ATK% 5, EM 1.5 + 1 = 2.5 (half the top): kept. Goblet: ATK% 1 of 5: dropped.
    expect(stats).toEqual({ SANDS: ["ATK_PERCENT", "ELEMENTAL_MASTERY"], GOBLET: ["PYRO_DMG"] });
  });

  it("keeps every stat the most trusted source lists when asked to (Zenless)", () => {
    // Yuzuha's disc 5: Prydwen "ATK% >= PEN Ratio", Game8 ATK% only.
    const ballots = [
      { weight: 3, entry: entry({ mainStats: { 5: ["12102", "23103"] } }) },
      { weight: 2, entry: entry({ mainStats: { 5: ["12102"] } }) },
    ];
    expect(voteMainStats(ballots)).toEqual({ 5: ["12102"] });
    expect(voteMainStats(ballots, "mainStats", { keepLead: true })).toEqual({
      5: ["12102", "23103"],
    });
  });

  it("is null when no source names any", () => {
    expect(voteMainStats([{ weight: 3, entry: entry({}) }])).toBeNull();
  });
});

describe("voteSubstats", () => {
  it("averages each source's tier weights by trust and snaps them onto the scale", () => {
    const weights = voteSubstats([
      { weight: 3, entry: entry({ substats: [["20103", "21103"], ["12102"], ["23203"]] }) },
      { weight: 2, entry: entry({ substats: [["20103", "21103"], ["23203"], ["12102"]] }) },
    ]);
    // ATK%: (3 * 0.75 + 2 * 0.5) / 5 = 0.65 -> 0.75; PEN: (3 * 0.5 + 2 * 0.75) / 5 = 0.6 -> 0.5.
    expect(weights).toEqual({ 20103: 1, 21103: 1, 12102: 0.75, 23203: 0.5 });
  });

  it("drops a stat only a light source mentions low down", () => {
    const weights = voteSubstats([
      { weight: 3, entry: entry({ substats: [["20103"]] }) },
      { weight: 1, entry: entry({ substats: [["20103"], ["12102"], ["12103"], ["13103"]] }) },
    ]);
    expect(weights).toEqual({ 20103: 1, 12102: 0.25 });
  });

  it("counts a stat a site names twice once", () => {
    expect(
      voteSubstats([{ weight: 3, entry: entry({ substats: [["20103"], ["12103", "12103"]] }) }]),
    ).toEqual({ 20103: 1, 12103: 0.75 });
  });

  it("writes the weights back as a priority line", () => {
    expect(priorityLine({ 20103: 1, 21103: 1, 12102: 0.75, 23203: 0.5 })).toBe(
      "CRIT Rate = CRIT DMG > ATK% > PEN",
    );
  });
});

describe("medianTarget", () => {
  it("takes the median of the stated targets to the nearest 5", () => {
    expect(medianTarget([160, 180, 200])).toBe(180);
    expect(medianTarget([130, 142])).toBe(135);
    expect(medianTarget([null, undefined])).toBeNull();
  });
});

describe("consensusPicks", () => {
  const picks = consensusPicks([
    {
      weight: 3,
      entry: entry({
        updated: "2026-09-01",
        role: "Main DPS",
        teams: [{ name: "Site label", members: ["1", "2", "3", "4"] }],
        skillPriority: "Burst > Skill",
        endgameStats: [{ label: "CRIT Rate", value: "70%+" }],
      }),
    },
    {
      weight: 2,
      entry: entry({
        updated: "2026-10-01",
        role: "DPS",
        teams: [{ name: "Other label", members: ["4", "3", "2", "1"] }],
        endgameStats: [
          { label: "Crit rate", value: "60%" },
          { label: "Energy Recharge", value: "130%" },
        ],
      }),
    },
  ]);

  it("records how many guides agree and the newest date among them", () => {
    expect(picks.sources).toBe(2);
    expect(picks.updated).toBe("2026-10-01");
  });

  it("publishes no site's own wording", () => {
    expect(picks.teams).toEqual([{ name: null, members: ["1", "2", "3", "4"] }]);
    expect(picks.substatLine).toBeNull();
  });

  it("takes single answers and figures from the heaviest source that gives them", () => {
    expect(picks.role).toBe("Main DPS");
    expect(picks.skillPriority).toBe("Burst > Skill");
    expect(picks.endgameStats).toEqual([
      { label: "CRIT Rate", value: "70%+" },
      { label: "Energy Recharge", value: "130%" },
    ]);
  });
});

describe("a stat a guide leaves out", () => {
  it("is no opinion from a lighter source, but a vote for 0 from the lead one", () => {
    // Robin (Zenless): Prydwen ranks four stats, Game8 names two.
    const prydwen = {
      weight: 3,
      entry: entry({ substats: [["11102"], ["11103"], ["20103", "21103"]] }),
    };
    const game8 = { weight: 2, entry: entry({ substats: [["11102"], ["11102"], ["20103"]] }) };
    expect(voteSubstats([prydwen, game8])).toEqual({
      11102: 1,
      11103: 0.75,
      20103: 0.5,
      21103: 0.5,
    });
    // Pulchra: CRIT DMG is Game8's alone, so it cannot reach the top.
    const anomaly = { weight: 3, entry: entry({ substats: [["31203"], ["12102"]] }) };
    const crit = { weight: 2, entry: entry({ substats: [["21103"], ["20103"], ["12102"]] }) };
    const weights = voteSubstats([anomaly, crit]);
    expect(weights?.["31203"]).toBe(1);
    expect(weights?.["21103"]).toBeLessThanOrEqual(0.5);
  });
});

describe("the refresh's weight report", () => {
  it("flags only stats weighted in the reverse of the guide's order", () => {
    const tiers = [["20103"], ["13102"], ["21103"]];
    expect(orderConflicts(tiers, { 20103: 1, 13102: 0.5, 21103: 0.5 })).toEqual([]);
    expect(orderConflicts(tiers, { 20103: 1, 13102: 0.5, 21103: 0.75 })).toEqual([
      ["13102", "21103"],
    ]);
    expect(orderConflicts(tiers, { 20103: 1, 21103: 0.25 })).toEqual([["13102", "21103"]]);
  });

  it("flags a flat stat above its percent twin, but not a flat stat on its own", () => {
    const agent = (stats: Record<string, number>) => ({ 1: { name: "A", stats } });
    expect(flatAbovePercent(agent({ 12102: 0.5, 12103: 0.75 }))).toHaveLength(1);
    expect(flatAbovePercent(agent({ 12102: 0.75, 12103: 0.75 }))).toEqual([]);
    expect(flatAbovePercent(agent({ 12103: 0.25 }))).toEqual([]);
  });

  it("lists moved weights, including ones that appeared or vanished", () => {
    const before = { 1: { name: "A", stats: { x: 1, y: 0.5 } }, 2: { name: "B", stats: { x: 1 } } };
    const after = { 1: { name: "A", stats: { x: 1, z: 0.25 } }, 2: { name: "B", stats: { x: 1 } } };
    expect(weightChanges(before, after)).toEqual(["A (1): y 0.5 -> 0, z 0 -> 0.25"]);
  });
});

describe("weights against the guide, Star Rail and Genshin", () => {
  it("flags a heavy stat the guide never names, but not a light or flat one", () => {
    const tiers = [["SpeedDelta"], ["CriticalChanceBase"]];
    const weights = {
      SpeedDelta: 1,
      BreakDamageAddedRatioBase: 1,
      AttackDelta: 1,
      HPAddedRatio: 0.25,
    };
    expect(unlistedStats(tiers, weights)).toEqual(["BreakDamageAddedRatioBase"]);
  });

  it("flags stats the guide ranks apart but we weight alike", () => {
    // Robin • Summeretto, whose crit sat level with HP% unnoticed.
    const tiers = [
      ["SpeedDelta"],
      ["HPAddedRatio"],
      ["CriticalChanceBase"],
      ["CriticalDamageBase"],
    ];
    const even = { SpeedDelta: 1, HPAddedRatio: 1, CriticalChanceBase: 1, CriticalDamageBase: 1 };
    expect(tiedStats(tiers, even)).toEqual([
      ["HPAddedRatio", "CriticalChanceBase"],
      ["HPAddedRatio", "CriticalDamageBase"],
    ]);
    expect(tiedStats(tiers, { ...even, CriticalChanceBase: 0.5, CriticalDamageBase: 0.5 })).toEqual(
      [],
    );
    // Low weights and stats of one tier are no disagreement.
    expect(
      tiedStats([["HPAddedRatio"], ["StatusResistanceBase"]], {
        HPAddedRatio: 0.25,
        StatusResistanceBase: 0.25,
      }),
    ).toEqual([]);
    expect(
      tiedStats([["HPAddedRatio", "DefenceAddedRatio"]], { HPAddedRatio: 1, DefenceAddedRatio: 1 }),
    ).toEqual([]);
  });

  it("checks the weights we publish, overrides included", () => {
    expect(readWeights()["Star Rail"]["1412"].stats.CriticalDamageBase).toBe(0.25);
  });

  it("reads Genshin from Prydwen, else KQM, never Game8 alone, and ignores ER's rank", () => {
    const table = {
      1: { name: "A", stats: { CRIT_RATE: 1, CRIT_DMG: 1, HP_PERCENT: 0.8, ENERGY_RECHARGE: 0.5 } },
    };
    const row = (sources: Record<string, string>) => [
      {
        avatarId: "1",
        sources: Object.fromEntries(
          Object.entries(sources).map(([s, priority]) => [s, { priority }]),
        ),
      },
    ];
    expect(againstAudit(row({ kqm: "(ER% until requirement) > CRIT > HP%" }), table)).toEqual({});
    expect(againstAudit(row({ game8: "HP% > CRIT Rate > CRIT DMG" }), table)).toEqual({});
    const found = againstAudit(
      row({ prydwen: "HP% > CRIT Rate = CRIT DMG > ER", kqm: "ER > CRIT > HP%" }),
      table,
    );
    expect(found["1"]).toContain("Prydwen");
    expect(found["1"]).toContain("guide ranks HP% above CR");
  });

  it("does not ask a guide's substat list for a stat only main stats roll", () => {
    const healer = { 1: { name: "Kokomi", stats: { HP_PERCENT: 1, HEALING_BONUS: 0.8 } } };
    const results = [{ avatarId: "1", sources: { prydwen: { priority: "HP%" } } }];
    expect(againstAudit(results, healer)).toEqual({});
  });
});

describe("Prydwen's Star Rail pages", () => {
  it("cuts targets from a substat line and reads the first of two builds", () => {
    expect(hsrSubstats("SPD to 200 or more > HP% > CRIT DMG >= Effect RES")).toEqual([
      ["SpeedDelta"],
      ["HPAddedRatio"],
      ["CriticalDamageBase"],
      ["StatusResistanceBase"],
    ]);
    expect(hsrSubstats("[SPD > EHR] or [SPD > HP%]")).toEqual([
      ["SpeedDelta"],
      ["StatusProbabilityBase"],
    ]);
  });

  it("reads one set as full, two as 2 + 2, and skips Flex rows", () => {
    expect(hsrSetPicks([["A"], ["B", "C"], ["D", "Flex"]], 4)).toEqual([
      [{ name: "A", pieces: 4 }],
      [
        { name: "B", pieces: 2 },
        { name: "C", pieces: 2 },
      ],
    ]);
  });

  it("reads both date styles", () => {
    expect(guideDate("November 28, 2026")).toBe("2026-11-28");
    expect(guideDate("31/May/2026")).toBe("2026-05-31");
  });
});

describe("an importer whose site changed", () => {
  it("names the fields that emptied, and lets small changes through", () => {
    const roster = (n: number, weapons: string[]) =>
      Object.fromEntries(Array.from({ length: n }, (_, i) => [i, { weapons, role: null }]));
    expect(collapsedFields(roster(98, ["x"]), {})).toEqual(["weapons 98 -> 0"]);
    expect(collapsedFields(roster(98, ["x"]), roster(98, []))).toEqual(["weapons 98 -> 0"]);
    expect(collapsedFields(roster(98, ["x"]), roster(90, ["x"]))).toEqual([]);
    expect(collapsedFields({}, roster(3, ["x"]))).toEqual([]);
  });
});

describe("a set put first by hand", () => {
  it("moves to the top without a duplicate, and changes nothing when there is none", () => {
    const four = (setId: string) => [{ setId, pieces: 4 }];
    const ranked = [four("15048"), four("15017"), four("15046")];
    expect(leadWith("15017", ranked)).toEqual([four("15017"), four("15048"), four("15046")]);
    expect(leadWith(undefined, ranked)).toBe(ranked);
  });
});
