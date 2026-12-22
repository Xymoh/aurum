import { describe, expect, it } from "vitest";
// @ts-expect-error - plain ESM script, no type declarations
import { MOVED_LIMIT, shipBlockers } from "../../scripts/refresh.mjs";

const lines = (n: number) => Array.from({ length: n }, (_, i) => `Character ${i}`);
const clean = { failedSteps: [], checksOk: true, moved: [] };

describe("refresh --ship", () => {
  it("ships a refresh where everything passed", () => {
    expect(shipBlockers(clean)).toEqual([]);
    expect(shipBlockers({ ...clean, moved: [["Zenless", lines(13)]] })).toEqual([]);
  });

  it("holds it for a failed step, failed checks, or an unusual weight swing", () => {
    expect(shipBlockers({ ...clean, failedSteps: ["sets"] })).toEqual(["steps failed: sets"]);
    expect(shipBlockers({ ...clean, checksOk: false })).toEqual(["the checks failed"]);
    expect(shipBlockers({ ...clean, moved: [["Zenless", lines(MOVED_LIMIT)]] })).toEqual([]);
    expect(shipBlockers({ ...clean, moved: [["Zenless", lines(MOVED_LIMIT + 1)]] })).toEqual([
      `${MOVED_LIMIT + 1} Zenless characters' weights moved (limit ${MOVED_LIMIT})`,
    ]);
  });
});
