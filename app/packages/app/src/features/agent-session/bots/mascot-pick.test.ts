import { expect, test } from "vitest";
import { MASCOT_POOL, COMMON_COUNT, RARE_COUNT, RARE_ODDS, pickMascot } from "./mascot-pick";

const identities = Array.from({ length: 20000 }, (_, index) => `dot-${index}`);

test("a Dot id always maps to the same character", () => {
  expect(pickMascot("researcher")).toEqual(pickMascot("researcher"));
});

test("picks stay inside their lists", () => {
  for (const identity of identities) {
    const { rare, index } = pickMascot(identity);
    expect(index).toBeGreaterThanOrEqual(0);
    expect(index).toBeLessThan(rare ? RARE_COUNT : COMMON_COUNT);
  }
});

test("the active pool reaches every character and gates the retained creature set", () => {
  const rare = new Set<number>();
  const common = new Set<number>();
  let rareTotal = 0;
  for (const identity of identities) {
    const pick = pickMascot(identity);
    if (pick.rare) {
      rareTotal++;
      rare.add(pick.index);
    } else common.add(pick.index);
  }
  const share = rareTotal / identities.length;
  if (MASCOT_POOL === "opendots-only") {
    expect(COMMON_COUNT).toBe(4);
    expect(RARE_COUNT).toBe(0);
    expect(rareTotal).toBe(0);
  } else {
    expect(share).toBeGreaterThan(0.5 / RARE_ODDS);
    expect(share).toBeLessThan(1.5 / RARE_ODDS);
  }
  expect(rare.size).toBe(RARE_COUNT);
  expect(common.size).toBe(COMMON_COUNT);
});

test("the original pool uses the four-character identity mapping", () => {
  if (MASCOT_POOL !== "opendots-only") return;
  expect(["", "a", "b", "c", "d"].map(pickMascot)).toEqual([
    { rare: false, index: 0 },
    { rare: false, index: 1 },
    { rare: false, index: 2 },
    { rare: false, index: 3 },
    { rare: false, index: 0 },
  ]);
});
