import { describe, expect, it } from "vitest";
import type { GuideFile } from "../../src/lib/buildTarget/guide";
import { spdStanding, spdTargets } from "../../src/hsr/spdTarget";
import { baseSpeed } from "../../src/hsr/stats";

const read = (value: string, base = 100, label = "SPD") =>
  spdTargets([{ label, value }], base).map((t) => t.text ?? "base");

describe("SPD targets from guide text", () => {
  it("reads lists, ranges and base SPD, lowest first", () => {
    expect(read("Base Speed / 134 / 143")).toEqual(["base", "134", "143"]);
    expect(read("200 / 184")).toEqual(["184", "200"]);
    expect(read("160 - 200+ SPD")).toEqual(["160-200+"]);
    expect(read("160 SPD+")).toEqual(["160+"]);
    expect(read("150 / 164 (with Ruan Mei) / 178-188 (with The Dahlia)")).toEqual([
      "150",
      "164",
      "178-188",
    ]);
  });

  it("drops what is not a figure to reach: a ceiling, or less than base", () => {
    expect(read("Base Speed / <95", 95)).toEqual(["base"]);
    expect(read("1", 107)).toEqual([]);
  });

  it("follows the first source, but keeps every role when a guide splits by role", () => {
    const two = [
      { label: "SPD", value: "157" },
      { label: "Speed", value: "150 / 164" },
    ];
    expect(spdTargets(two, 104).map((t) => t.spd)).toEqual([157]);
    const roles = [
      { label: "SPD (Sub-DPS)", value: "140+ SPD (Before Combat)" },
      { label: "SPD (Main DPS)", value: "120+ SPD (Before Combat)" },
    ];
    expect(spdTargets(roles, 102).map((t) => t.spd)).toEqual([120, 140]);
  });

  it("makes sense of every SPD figure in the shipped guides", () => {
    const guides = import.meta.glob<GuideFile>("../../src/hsr/data/guides/*.json", {
      eager: true,
      import: "default",
    });
    const unread: string[] = [];
    for (const [path, guide] of Object.entries(guides)) {
      const id = Number(/(\d+)\.json$/.exec(path)![1]);
      const base = baseSpeed(id);
      expect(base, path).toBeGreaterThan(80);
      const targets = spdTargets(guide.endgameStats, base);
      for (const t of targets) expect(t.spd, path).toBeLessThanOrEqual(200);
      const listed = guide.endgameStats.some((s) => /^(spd|speed)\b/i.test(s.label));
      if (listed && targets.length === 0) unread.push(String(id));
    }
    // Yukong's guide says "1".
    expect(unread).toEqual(["1207"]);
  });
});

describe("where a build stands", () => {
  const targets = spdTargets([{ label: "SPD", value: "101 / 134 / 160+" }], 101);

  it("names the last figure reached, the next, and the gap", () => {
    const between = spdStanding(106.2, targets);
    expect(between.last?.spd).toBe(101);
    expect(between.next?.spd).toBe(134);
    expect(between.short).toBeCloseTo(27.8, 5);
    expect(spdStanding(98, targets).last).toBeNull();
    expect(spdStanding(171, targets).next).toBeNull();
  });

  it("counts the real breakpoint behind a rounded-up 134, and nothing short of 160", () => {
    expect(spdStanding(133.4, targets).last?.spd).toBe(134);
    expect(spdStanding(133.2, targets).last?.spd).toBe(101);
    expect(spdStanding(159.96, targets)).toMatchObject({ last: { spd: 134 }, short: 0.1 });
    expect(spdStanding(160 - 1e-9, targets).last?.spd).toBe(160);
  });
});
