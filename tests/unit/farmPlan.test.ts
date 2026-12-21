import { describe, expect, it } from "vitest";
import fixture from "../fixtures/genshin-showcase.json";
import artifacts from "../../src/data/artifacts.json";
import type { EnkaResponse } from "../../src/types/enka";
import type { CharacterData } from "../../src/types/character";
import { buildShowcase } from "../../src/lib/showcase";
import { DOMAIN_PAIRS, farmPlan } from "../../src/lib/farmPlan";
import { farmCost } from "../../src/lib/farmCost";
import { getSetRecommendations } from "../../src/lib/scoring";

const showcase = buildShowcase(fixture as unknown as EnkaResponse);
const SETS = artifacts as Record<string, { name: string }>;

describe("domain pairs", () => {
  it("names real sets, each in one pair only", () => {
    const ids = DOMAIN_PAIRS.flat();
    for (const id of ids) expect(SETS[id], id).toBeDefined();
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("farm plan", () => {
  it("ranks targets by how many weak slots they fix, and stays within the limit", () => {
    const plan = farmPlan(showcase.characters);
    expect(plan.length).toBeGreaterThan(0);
    expect(plan.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < plan.length; i++) {
      expect(plan[i - 1].pieces.length).toBeGreaterThanOrEqual(plan[i].pieces.length);
    }
    for (const target of plan) {
      expect(target.characterCount).toBe(new Set(target.pieces.map((p) => p.characterId)).size);
    }
  });

  it("credits an empty slot to the character's recommended domain, once", () => {
    const base = showcase.characters.find((c) => getSetRecommendations(c.avatarId, c.element)[0]);
    expect(base).toBeDefined();
    const character: CharacterData = {
      ...base!,
      id: "test",
      // Only a Goblet left, and it is fine: the other four slots are empty.
      artifacts: base!.artifacts
        .filter((a) => a.slot === "GOBLET")
        .map((a) => ({
          ...a,
          mainStat: { ...a.mainStat, isCorrect: true },
          score: { ...a.score, reroll: { ...a.score.reroll, action: "none" as const } },
        })),
    };
    const [top] = farmPlan([character]);
    const wanted = getSetRecommendations(character.avatarId, character.element)[0][0].setId;
    expect(top.setIds).toContain(wanted);
    expect(top.pieces.map((p) => p.slot).sort()).toEqual(["CIRCLET", "FLOWER", "PLUME", "SANDS"]);
    expect(top.pieces.every((p) => p.reason === "empty")).toBe(true);
  });

  it("costs a wrong main stat like an empty slot, however well its substats rolled", () => {
    const base = showcase.characters.find((c) => getSetRecommendations(c.avatarId, c.element)[0])!;
    const goblet = base.artifacts.find((a) => a.slot === "GOBLET")!;
    const wrongMain = {
      ...goblet,
      mainStat: { ...goblet.mainStat, isCorrect: false },
      score: {
        ...goblet.score,
        potentialPercent: 130,
        reroll: { ...goblet.score.reroll, action: "none" as const },
      },
    };
    const [top] = farmPlan([{ ...base, artifacts: [wrongMain] }]);
    const piece = top.pieces.find((p) => p.slot === "GOBLET")!;
    expect(piece.reason).toBe("mainStat");
    expect(piece.cost).toEqual(farmCost(base.avatarId, "GOBLET", 0, base.element));
  });
});

describe("farm cost", () => {
  // Neuvillette: a Flower has one main stat, so the odds are set x slot only.
  const NEUVILLETTE = 10000087;

  it("matches the hand-computed median for any Flower at all", () => {
    // 0.5 set x 0.2 slot x 1.065 drops = 0.1065 per run; median runs
    // ln(0.5) / ln(1 - 0.1065) = 6.155; x 20 resin / 180 a day = 0.684 days.
    const cost = farmCost(NEUVILLETTE, "FLOWER", 0);
    expect(cost!.days).toBeCloseTo(0.684, 2);
    expect(cost!.low).toBeLessThan(cost!.days);
    expect(cost!.high).toBeGreaterThan(cost!.days);
  });

  it("costs more to beat a better piece, and more for a rarer main stat", () => {
    const weak = farmCost(NEUVILLETTE, "FLOWER", 60)!;
    const strong = farmCost(NEUVILLETTE, "FLOWER", 120)!;
    expect(strong.days).toBeGreaterThan(weak.days);
    expect(farmCost(NEUVILLETTE, "GOBLET", 60, "Hydro")!.days).toBeGreaterThan(weak.days);
  });

  it("gives no figure for a piece nothing in the simulation beats", () => {
    expect(farmCost(NEUVILLETTE, "FLOWER", 200)).toBeNull();
  });
});
