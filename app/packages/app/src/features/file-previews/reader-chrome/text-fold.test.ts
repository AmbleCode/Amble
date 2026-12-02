import { describe, expect, it } from "vitest";
import { foldQuery, foldText, foldTextSliced, originalRange } from "./text-fold";

describe("foldText", () => {
  it("folds case and diacritics and maps back to original offsets", () => {
    const fold = foldText("Un CAFÉ ok");
    expect(fold.folded).toBe("un cafe ok");
    const at = fold.folded.indexOf("cafe");
    expect(originalRange(fold, at, at + 4)).toEqual({ start: 3, end: 7 });
  });

  it("keeps offsets valid when a character folds to nothing", () => {
    const text = "áb"; // a + combining acute decomposes to a + mark; the mark vanishes
    const fold = foldText(`x${text}y`);
    expect(fold.folded).toBe("xaby");
    // folded "ab" covers the original "áb" including its combining mark? "a" is char 2.
    const range = originalRange(fold, 1, 3);
    expect(range).toEqual({ start: 1, end: 4 });
  });

  it("handles characters that lengthen when lowercased", () => {
    const fold = foldText("İx");
    expect(fold.folded).toBe("ix");
    expect(originalRange(fold, 0, 1)).toEqual({ start: 0, end: 1 });
    expect(originalRange(fold, 1, 2)).toEqual({ start: 1, end: 2 });
  });

  it("treats astral characters as one original unit span of two", () => {
    const fold = foldText("a😀b");
    expect(originalRange(fold, 1, 3)).toEqual({ start: 1, end: 3 });
    expect(originalRange(fold, 3, 4)).toEqual({ start: 3, end: 4 });
  });

  it("returns null for empty or out-of-range folded ranges", () => {
    const fold = foldText("abc");
    expect(originalRange(fold, 1, 1)).toBeNull();
    expect(originalRange(fold, 2, 9)).toBeNull();
  });
});

describe("foldQuery", () => {
  it("trims edge whitespace and folds", () => {
    expect(foldQuery("  CAFÉ  ")).toBe("cafe");
    expect(foldQuery("   ")).toBe("");
  });
});

describe("foldTextSliced", () => {
  const text = "Ünïcode ".repeat(2000);

  it("matches the synchronous fold and yields inside the block", async () => {
    let yields = 0;
    let clock = 0;
    let sliceStart = 0;
    const sliced = await foldTextSliced(text, {
      shouldYield: () => {
        clock += 1; // advances per check, so a slice ends every 4 checks
        return clock - sliceStart >= 4;
      },
      yieldToHost: async () => {
        yields += 1;
        sliceStart = clock;
      },
    });
    const sync = foldText(text);
    expect(sliced?.folded).toBe(sync.folded);
    expect(Array.from(sliced?.starts ?? [])).toEqual(Array.from(sync.starts));
    expect(yields).toBeGreaterThan(3);
  });

  it("stops and returns null when aborted mid-block", async () => {
    let aborted = false;
    let yields = 0;
    const result = await foldTextSliced(text, {
      shouldYield: () => true,
      yieldToHost: async () => {
        yields += 1;
        aborted = true;
      },
      aborted: () => aborted,
    });
    expect(result).toBeNull();
    expect(yields).toBe(1);
  });
});
