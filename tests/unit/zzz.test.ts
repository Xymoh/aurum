import { describe, expect, it } from "vitest";
import fixture from "../fixtures/zzz-showcase.json";
import {
  parseZzzShowcase,
  mainStatAtLevel,
  discMaxLevel,
  type RawZzzResponse,
} from "../../src/zzz/parsing";
import {
  BENCHMARK_ROLLS,
  MAX_ROLLS,
  ROLL_VALUE,
  SLOT_MAIN_STATS,
  SUBSTATS,
  gradeFor,
  mainStatWeight,
  optimalScore,
  scoreAgent,
  substatScale,
} from "../../src/zzz/scoring";
import { getScoringMeta, WASTE_THRESHOLD, weightOf } from "../../src/zzz/weights";
import { computeZzzStats, engineStats } from "../../src/zzz/stats";
import { isValidZzzUid } from "../../src/lib/uid";
import { displayValue, isPercentStat, statLabel } from "../../src/zzz/labels";

const parsed = parseZzzShowcase(fixture as RawZzzResponse);
const first = scoreAgent(parsed.agents[0]);

describe("ZZZ parsing", () => {
  it("resolves the player and agents", () => {
    expect(parsed.uid).toBe("1300064261");
    expect(parsed.agents.length).toBe(6);
    expect(first.name).toBe("Burnice");
    expect(first.profession).toBe("Anomaly");
    expect(first.level).toBe(60);
  });

  it("parses six discs in slot order with set names", () => {
    expect(first.discs.map((d) => d.slot)).toEqual([1, 2, 3, 4, 5, 6]);
    for (const d of first.discs) expect(d.setName).not.toMatch(/^Set \d+$/);
  });

  it("reads roll counts as stated and values as rolls x a fixed amount", () => {
    // The finding the scorer is built on: PropertyValue is the same at one
    // roll as at four, so there is no roll quality in this game.
    for (const d of first.discs) {
      expect(d.totalRolls).toBeGreaterThanOrEqual(8);
      expect(d.totalRolls).toBeLessThanOrEqual(9);
      for (const s of d.substats) {
        expect(s.perRoll).toBeCloseTo(ROLL_VALUE[s.id], 5);
        expect(s.value).toBeCloseTo(s.rolls * s.perRoll, 5);
      }
    }
  });

  it("scales percentages and grows main stats with disc level", () => {
    expect(isPercentStat(12102)).toBe(true);
    expect(isPercentStat(12103)).toBe(false);
    expect(displayValue(12102, 300)).toBe(3);
    // 550 HP at +0 is 2200 at +15, 6% CRIT Rate is 24%.
    expect(mainStatAtLevel(550, 15)).toBe(2200);
    expect(displayValue(20103, mainStatAtLevel(600, 15))).toBe(24);
    const disc1 = first.discs.find((d) => d.slot === 1)!;
    expect(disc1.mainStat.id).toBe(11103);
    expect(disc1.mainStat.value).toBe(2200);
  });

  it("accepts nine and ten digit UIDs", () => {
    expect(isValidZzzUid("1300064261")).toBe(true);
    expect(isValidZzzUid("130006426")).toBe(true);
    expect(isValidZzzUid("10001234")).toBe(true); // 8-digit CN account, served by Enka
    expect(isValidZzzUid("1000123")).toBe(false);
    expect(isValidZzzUid("0300064261")).toBe(false);
    expect(isValidZzzUid("13000642611")).toBe(false);
  });

  it("labels every substat", () => {
    for (const id of SUBSTATS) expect(statLabel(id)).not.toMatch(/^\d+$/);
  });
});

describe("agent stats", () => {
  const burnice = scoreAgent(parsed.agents.find((a) => a.id === 1171)!);

  // Enka prints these for the same UID: HP 10,680, ATK 3,414, DEF 956,
  // Impact 83, CRIT Rate 14.6%, CRIT DMG 59.6%, AP 395, AM 118, Energy 2.8,
  // PEN 9. The integers can sit a point out from where the game floors, so
  // they are checked to the nearest unit and the percentages exactly.
  it("matches Enka's figures for the fixture's Burnice", () => {
    const s = burnice.stats;
    expect(s.hp).toBeCloseTo(10680, -1);
    expect(s.atk).toBeCloseTo(3414, -1);
    expect(s.def).toBeCloseTo(956, -1);
    expect(s.impact).toBeCloseTo(83, 0);
    expect(s.critRate).toBeCloseTo(14.6, 1);
    expect(s.critDmg).toBeCloseTo(59.6, 1);
    expect(s.anomalyProficiency).toBeCloseTo(395, 0);
    expect(s.anomalyMastery).toBeCloseTo(118, 0);
    expect(s.energyRegen).toBeCloseTo(2.8, 1);
    expect(s.pen).toBeCloseTo(9, 0);
  });

  it("scales the W-Engine by its level and breakthrough", () => {
    // Enka shows Burnice's Flamemaker Shaker at 713 ATK and 30% ATK%.
    const e = engineStats(burnice.engine!.id, burnice.engine!.level, burnice.engine!.breakLevel);
    expect(e.main?.value).toBe(713);
    expect(e.secondary?.value).toBeCloseTo(3000, 0);
  });

  it("clamps a fully ascended agent onto the last promotion row", () => {
    // Enka reports promotion 6 while the published table has six rows, so
    // without the clamp the whole promotion bonus disappears and HP lands
    // around 8,400 instead of 10,680.
    expect(burnice.promotion).toBe(6);
    expect(burnice.stats.hp).toBeGreaterThan(10000);
  });
});

describe("normalisation", () => {
  it("makes one roll of any substat worth one CRIT DMG roll", () => {
    for (const id of SUBSTATS) expect(substatScale(id) * ROLL_VALUE[id]).toBeCloseTo(4.8, 5);
    expect(substatScale(20103)).toBeCloseTo(2, 5);
  });

  it("derives a flat weight at 40% of its percent stat when the guide left it out", () => {
    // The role profiles state no flat weights, so the derivation shows here;
    // a guide that names one keeps its own figure.
    const meta = getScoringMeta(999999);
    expect(weightOf(meta.stats, 12103)).toBeCloseTo(0.4 * weightOf(meta.stats, 12102), 5);
  });
});

describe("main stats", () => {
  const meta = getScoringMeta(1091); // Miyabi: an Attack agent whatever the source.

  it("cannot be wrong on discs 1 to 3", () => {
    expect(mainStatWeight(1, 11103, meta)).toBe(1);
    expect(mainStatWeight(3, 13103, meta)).toBe(1);
  });

  it("excludes the main stat from the ceiling's substat pool", () => {
    // A disc 4 whose main is the agent's best substat can never roll that
    // stat as a substat, so its ceiling sits below a disc 1's, whose fixed
    // HP main blocks nothing an attacker wants.
    const best = SLOT_MAIN_STATS[4]
      .filter((id) => SUBSTATS.includes(id))
      .sort((a, b) => weightOf(meta.stats, b) - weightOf(meta.stats, a))[0];
    expect(weightOf(meta.stats, best)).toBeGreaterThan(0);
    expect(optimalScore(4, best, meta)).toBeLessThan(optimalScore(1, 11103, meta));
  });

  it("withholds the letter grade from a disc with a useless main stat", () => {
    // Whichever disc 4 main this agent has no use for; an attacker always has one.
    const useless = SLOT_MAIN_STATS[4].find((id) => mainStatWeight(4, id, meta) === 0);
    expect(useless).toBeDefined();
    const agent = parsed.agents[0];
    const disc4 = agent.discs.find((d) => d.slot === 4)!;
    const scored = scoreAgent({
      ...agent,
      id: 1091,
      discs: [{ ...disc4, mainStat: { id: useless!, value: 30 } }],
    });
    expect(scored.discs[0].score.mainStatOk).toBe(false);
    expect(scored.discs[0].score.grade).toBeNull();
    // The substats are still measured, so the number stays informative.
    expect(scored.discs[0].score.potentialPercent).toBeGreaterThan(0);
  });
});

describe("build diagnostics", () => {
  const d = first.diagnostics;

  it("counts every roll and splits useful from wasted", () => {
    expect(d.totalRolls).toBe(first.discs.reduce((n, x) => n + x.totalRolls, 0));
    expect(d.totalRolls).toBeLessThanOrEqual(MAX_ROLLS);
    expect(d.effectiveRolls + d.wastedRolls).toBe(d.totalRolls);
    expect(BENCHMARK_ROLLS).toBeLessThan(MAX_ROLLS);
  });

  it("scores the build as the mean of six slots", () => {
    const mean = first.discs.reduce((n, x) => n + x.score.potentialPercent, 0) / 6;
    expect(d.score).toBeCloseTo(mean, 0);
    expect(d.grade).toBe(gradeFor(d.score));
  });

  it("attributes waste to stats below the threshold", () => {
    const meta = getScoringMeta(first.id);
    for (const w of d.waste) expect(weightOf(meta.stats, w.id)).toBeLessThan(WASTE_THRESHOLD);
  });

  it("detects set pieces", () => {
    expect(d.sets.length).toBeGreaterThan(0);
    for (const s of d.sets) expect(s.pieces).toBeGreaterThanOrEqual(2);
  });

  it("gives a crit ratio only to agents who build both crit stats", () => {
    const of = (id: number) => scoreAgent(parsed.agents.find((a) => a.id === id)!).diagnostics;
    // Burnice is an anomaly agent with no crit weights; Ye Shunguang wants both.
    expect(of(1171).critRatio).toBeNull();
    expect(of(1431).critRatio).toBeGreaterThan(0);
  });
});

describe("score ceiling", () => {
  it("scores a perfect nine-roll disc at 200", () => {
    const meta = getScoringMeta(1091);
    const ranked = SUBSTATS.map((id) => [id, weightOf(meta.stats, id)] as const)
      .filter(([id, w]) => w > 0 && id !== 11103)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const substats = ranked.map(([id], i) => {
      const rolls = i === 0 ? 6 : 1;
      return { id, rolls, perRoll: ROLL_VALUE[id], value: rolls * ROLL_VALUE[id] };
    });
    const agent = {
      ...parsed.agents[0],
      id: 1091,
      discs: [
        {
          ...parsed.agents[0].discs[0],
          slot: 1 as const,
          mainStat: { id: 11103, value: 2200 },
          substats,
          totalRolls: 9,
        },
      ],
    };
    const scored = scoreAgent(agent);
    expect(scored.discs[0].score.potentialPercent).toBeCloseTo(200, 1);
    expect(scored.discs[0].score.grade).toBe("WTF+");
  });
});

describe("incomplete builds", () => {
  it("scores an agent wearing all six discs", () => {
    const burnice = scoreAgent(parsed.agents.find((a) => a.id === 1171)!);
    expect(burnice.discs).toHaveLength(6);
    expect(burnice.diagnostics.complete).toBe(true);
  });

  it("leaves an agent short of six discs unscored", () => {
    const raw = parsed.agents.find((a) => a.id === 1171)!;
    const partial = scoreAgent({ ...raw, discs: raw.discs.slice(0, 2) });

    // No build score to show, but the two discs are still graded.
    expect(partial.diagnostics.complete).toBe(false);
    expect(partial.discs).toHaveLength(2);
    expect(partial.discs[0].score.potentialPercent).toBeGreaterThan(0);
  });
});

describe("localized names", () => {
  it("keeps English names by default", () => {
    const burnice = parsed.agents.find((a) => a.id === 1171);
    expect(burnice?.name).toBe("Burnice");
  });

  it("returns Chinese names when the reader picked 简体中文", () => {
    // Agent, disc set and W-Engine names all come from Enka's own zh-cn
    // table, so a Chinese reader is not left with a page of English proper
    // nouns among translated chrome.
    const zh = parseZzzShowcase(fixture as RawZzzResponse, "zh");
    const burnice = zh.agents.find((a) => a.id === 1171);
    expect(burnice?.name).toBe("柏妮思");
    expect(zh.agents.find((a) => a.id === 1431)?.name).toBe("叶瞬光");

    const anyDisc = zh.agents.flatMap((a) => a.discs)[0];
    expect(anyDisc.setName).toMatch(/[一-鿿]/);
  });

  it("falls back to English for anything the zh table is missing", () => {
    const zh = parseZzzShowcase(fixture as RawZzzResponse, "zh");
    for (const agent of zh.agents) {
      expect(agent.name.length).toBeGreaterThan(0);
      expect(agent.name).not.toMatch(/^Agent \d+$/);
    }
  });
});

describe("ZZZ render framing", () => {
  it("moves the crop down for a face that sits low in the render", async () => {
    const { agentArtFocus, agentArtOffsetY } = await import("../../src/zzz/images");
    // Claret's scythe pole reaches the top edge; her face is a quarter down.
    expect(agentArtFocus(1611).y).toBeGreaterThan(0.22);
    expect(agentArtOffsetY(1611)).toBeGreaterThanOrEqual(18);
    // A typical face around 15% gets the crop the panel always used.
    expect(agentArtOffsetY(1431)).toBeGreaterThanOrEqual(4);
    expect(agentArtOffsetY(1431)).toBeLessThanOrEqual(8);
  });

  it("shifts an off-centre render so the face lands in the middle", async () => {
    const { agentArtFocus, agentArtShift } = await import("../../src/zzz/images");
    // Claret leans right: shift left, clamped at the wash.
    expect(agentArtFocus(1611).x).toBeGreaterThan(0.6);
    expect(agentArtShift(1611)).toBe(-15);
    // Sigrid leans left: shift right, uncapped on that side.
    expect(agentArtShift(1591)).toBeGreaterThan(10);
    // A centred render is left alone.
    expect(Math.abs(agentArtShift(1431))).toBeLessThanOrEqual(3);
  });

  it("falls back to the typical framing for an agent nobody has measured", async () => {
    const { agentArtFocus, agentArtOffsetY, agentArtShift } = await import("../../src/zzz/images");
    expect(agentArtFocus(999999)).toEqual({ x: 0.5, y: 0.15 });
    expect(agentArtShift(999999)).toBe(0);
    expect(agentArtOffsetY(999999)).toBe(6);
  });

  it("has a measurement for every agent that has a render", async () => {
    const agents = (await import("../../src/zzz/data/agents.json")).default as Record<
      string,
      { name: string; image?: string }
    >;
    const focus = (await import("../../src/zzz/data/art-focus.json")).default.agents as Record<
      string,
      { x: number; y: number }
    >;
    const missing = Object.entries(agents)
      .filter(([id, a]) => a.image && !(id in focus))
      .map(([, a]) => a.name);
    // A new patch adds agents; `npm run measure-zzz-art` adds their framing.
    expect(missing).toEqual([]);
  });
});

describe("engine corrections checked against Enka's tables", () => {
  const meta = (id: number) => getScoringMeta(id);

  it("keys the disc 6 Impact main as the percent id Enka sends", () => {
    // 12201 is BreakStun_base, the agent's own Impact; a disc main is 12202.
    expect(SLOT_MAIN_STATS[6]).toContain(12202);
    expect(SLOT_MAIN_STATS[6]).not.toContain(12201);
    // Anby's guide lists Impact on disc 6; the id has to line up.
    expect(mainStatWeight(6, 12202, meta(1011))).toBe(1);
  });

  it("indexes the promotion table from Enka's 1-based advance id", () => {
    // Row 0 carries no bonus, so a fresh agent (promotion 1) gains nothing
    // and promotion 2 gets the first real row.
    const at = (promotion: number) =>
      computeZzzStats({
        agentId: 1171,
        element: "Fire",
        level: 10,
        promotion,
        coreSkill: 0,
        engine: null,
        discs: [],
        sets: [],
      }).hp;
    expect(at(2)).toBeGreaterThan(at(1));
    expect(at(1)).toBe(
      computeZzzStats({
        agentId: 1171,
        element: "Fire",
        level: 10,
        promotion: 0,
        coreSkill: 0,
        engine: null,
        discs: [],
        sets: [],
      }).hp,
    );
  });

  it("applies a core skill's percentage bonus instead of burying it in the base map", () => {
    // Zhao's core F grants HP +18% over an unenhanced core.
    const zhao = (coreSkill: number) =>
      computeZzzStats({
        agentId: 1341,
        element: "Ice",
        level: 60,
        promotion: 6,
        coreSkill,
        engine: null,
        discs: [],
        sets: [],
      });
    expect(zhao(6).hp / zhao(0).hp).toBeCloseTo(1.18, 2);
  });

  it("reads PEN Ratio from the 231xx ids, not Adrenaline recovery", () => {
    const rina = computeZzzStats({
      agentId: 1211,
      element: "Elec",
      level: 60,
      promotion: 6,
      coreSkill: 6,
      engine: null,
      discs: [],
      sets: [],
    });
    expect(rina.penRatio).toBeCloseTo(14.4, 1);
    const yixuan = computeZzzStats({
      agentId: 1371,
      element: "AuricEther",
      level: 60,
      promotion: 6,
      coreSkill: 6,
      engine: null,
      discs: [],
      sets: [],
    });
    expect(yixuan.penRatio).toBe(0);
  });

  it("keeps a flat weight the guides state", () => {
    // Ju Fufu's guides rank flat ATK on a par with ATK%, so flat ATK keeps its own
    // weight rather than the 40% share a flat stat gets from its percent twin.
    const { stats } = meta(1391);
    expect(weightOf(stats, 12103)).toBe(0.75);
    expect(weightOf(stats, 12103)).toBe(weightOf(stats, 12102));
  });

  it("accepts a damage dealer's own element DMG on disc 5", () => {
    // Ye Shunguang's scrape listed PEN Ratio and ATK% but not Physical DMG.
    expect(meta(1431).parts[5]).toContain(31503);
    expect(mainStatWeight(5, 31503, meta(1431))).toBe(1);
  });

  it("grows lower-rarity disc mains faster so every rarity reaches 4x at its cap", () => {
    expect(mainStatAtLevel(367, 12, 3)).toBeCloseTo(1468, 6);
    expect(mainStatAtLevel(100, 9, 2)).toBeCloseTo(400, 6);
    expect(discMaxLevel(4)).toBe(15);
    expect(discMaxLevel(3)).toBe(12);
  });

  it("measures guide caps against the stat screen and says how to print them", () => {
    const d = scoreAgent(parsed.agents.find((a) => a.id === 1171)!).diagnostics;
    for (const th of d.thresholds) expect(typeof th.percent).toBe("boolean");
    // A CRIT Rate cap is a percentage; an ATK cap is a flat figure.
    const yuzuha = getScoringMeta(1421);
    if (yuzuha.thresholds[12103]) {
      const agent = parsed.agents.find((a) => a.id === 1421);
      if (agent)
        expect(scoreAgent(agent).diagnostics.thresholds.find((t) => t.id === 12103)?.percent).toBe(
          false,
        );
    }
  });
});

describe("hand corrections over the guide consensus", () => {
  it("weights Sunbringer's CRIT DMG between DEF% and flat DEF, as Prydwen ranks it", () => {
    const meta = getScoringMeta(1601);
    expect(weightOf(meta.stats, 21103)).toBe(0.5);
    expect(weightOf(meta.stats, 13102)).toBeGreaterThan(0.5);
    expect(meta.priority).toContain("DEF% > CRIT DMG");
  });
});

describe("Robin follows Prydwen's substat order", () => {
  it("ranks HP% > flat HP > CRIT Rate = CRIT DMG", () => {
    const { stats } = getScoringMeta(1661);
    expect(weightOf(stats, 11102)).toBeGreaterThan(weightOf(stats, 11103));
    expect(weightOf(stats, 11103)).toBeGreaterThan(weightOf(stats, 20103));
    expect(weightOf(stats, 20103)).toBe(weightOf(stats, 21103));
  });
});
