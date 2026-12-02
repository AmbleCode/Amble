import { describe, expect, it } from "vitest";
import {
  clampFindLimit,
  FIND_BLOCK_MAX,
  FIND_LIMIT,
  FIND_QUERY_MAX,
  findInText,
  matchSnippet,
  normalizeFindQuery,
  retainOrdinal,
  scanSource,
  scanTexts,
  stepMatch,
} from "./find-model";

describe("findInText", () => {
  it("returns original-text ranges for folded matches", () => {
    const text = "Un CAFÉ et un cafe";
    const ranges = findInText(text, "café");
    expect(ranges.map((r) => text.slice(r.start, r.end))).toEqual(["CAFÉ", "cafe"]);
  });

  it("does not overlap and ignores empty queries", () => {
    expect(findInText("aaaa", "aa")).toEqual([
      { start: 0, end: 2 },
      { start: 2, end: 4 },
    ]);
    expect(findInText("abc", "   ")).toEqual([]);
    expect(findInText("abc", "")).toEqual([]);
  });

  it("clamps the limit to a finite integer no larger than FIND_LIMIT", () => {
    const text = "a ".repeat(FIND_LIMIT + 500);
    expect(findInText(text, "a", 99_999)).toHaveLength(FIND_LIMIT);
    expect(findInText(text, "a", Number.POSITIVE_INFINITY)).toHaveLength(FIND_LIMIT);
    expect(findInText(text, "a", Number.NaN)).toHaveLength(FIND_LIMIT);
    expect(findInText(text, "a", -3)).toEqual([]);
    expect(findInText(text, "a", 2.9)).toHaveLength(2);
  });
});

describe("limits", () => {
  it("normalizes queries and limits", () => {
    expect(normalizeFindQuery("x".repeat(FIND_QUERY_MAX + 40))).toHaveLength(FIND_QUERY_MAX);
    expect(clampFindLimit(undefined)).toBe(FIND_LIMIT);
    expect(clampFindLimit(5000)).toBe(FIND_LIMIT);
    expect(clampFindLimit(-1)).toBe(0);
    expect(clampFindLimit(7.8)).toBe(7);
  });
});

describe("scanTexts", () => {
  const items = [
    { id: "a", text: "First café" },
    { id: "b", text: "nothing here" },
    { id: "c", text: "CAFE and cafe" },
  ];

  it("returns ordered matches with global ordinals", async () => {
    const result = await scanTexts(items, "cafe");
    expect(result.matches.map((m) => [m.itemId, m.start, m.end, m.ordinal])).toEqual([
      ["a", 6, 10, 0],
      ["c", 0, 4, 1],
      ["c", 9, 13, 2],
    ]);
    expect(result).toMatchObject({
      limited: false,
      truncated: false,
      cancelled: false,
      scanned: 3,
    });
  });

  it("stops at the clamped limit and reports limited", async () => {
    const result = await scanTexts(items, "cafe", { limit: 2 });
    expect(result.matches).toHaveLength(2);
    expect(result.limited).toBe(true);
    const exact = await scanTexts(items, "cafe", { limit: 3 });
    expect(exact.limited).toBe(false);
    const huge = await scanTexts(items, "cafe", { limit: 10 ** 9 });
    expect(huge.matches).toHaveLength(3);
  });

  it("does nothing for an empty query", async () => {
    const result = await scanTexts(items, "  ");
    expect(result.matches).toEqual([]);
    expect(result.scanned).toBe(0);
  });

  it("returns cancelled before reading when already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    let reads = 0;
    const result = await scanSource(
      { count: 3, id: (i) => String(i), read: () => ((reads += 1), "cafe") },
      "cafe",
      { signal: controller.signal },
    );
    expect(result.cancelled).toBe(true);
    expect(reads).toBe(0);
  });

  it("keeps matches found before a mid-scan abort", async () => {
    const controller = new AbortController();
    const result = await scanSource(
      {
        count: 3,
        id: (i) => String(i),
        read: (i) => {
          if (i === 1) controller.abort();
          return "cafe";
        },
      },
      "cafe",
      { signal: controller.signal },
    );
    expect(result.cancelled).toBe(true);
    expect(result.matches.map((m) => m.itemId)).toEqual(["0"]);
  });

  it("rejects when a block cannot be read", async () => {
    await expect(
      scanSource(
        {
          count: 2,
          id: (i) => String(i),
          read: (i) => (i === 1 ? Promise.reject(new Error("read failed")) : "cafe"),
        },
        "cafe",
      ),
    ).rejects.toThrow("read failed");
  });

  it("reads lazily and stops reading once the limit is reached", async () => {
    let reads = 0;
    const result = await scanSource(
      { count: 100, id: (i) => String(i), read: () => ((reads += 1), "cafe cafe") },
      "cafe",
      { limit: 3 },
    );
    expect(result.limited).toBe(true);
    expect(reads).toBe(2);
  });

  it("yields to the host inside a long block and can be cancelled there", async () => {
    const long = "Ünïcode word ".repeat(3000);
    let clock = 0;
    let yields = 0;
    const controller = new AbortController();
    const result = await scanSource({ count: 1, id: () => "long", read: () => long }, "word", {
      signal: controller.signal,
      sliceMs: 5,
      now: () => (clock += 1),
      yieldToHost: async () => {
        yields += 1;
        if (yields === 3) controller.abort();
      },
    });
    expect(yields).toBe(3);
    expect(result.cancelled).toBe(true);
    expect(result.matches).toEqual([]);
  });

  it("finds matches in a long block when allowed to finish", async () => {
    const long = "Ünïcode word ".repeat(1000);
    const result = await scanTexts([{ id: "long", text: long }], "WORD", {
      sliceMs: 1,
      yieldToHost: async () => undefined,
    });
    expect(result.matches).toHaveLength(1000);
    expect(long.slice(result.matches[0].start, result.matches[0].end)).toBe("word");
  });

  it("searches only the first FIND_BLOCK_MAX characters and says so", async () => {
    const text = `needle${"x".repeat(FIND_BLOCK_MAX)}needle`;
    const result = await scanTexts([{ id: "big", text }], "needle", {
      sliceMs: 10_000,
    });
    expect(result.truncated).toBe(true);
    expect(result.matches).toHaveLength(1);
  }, 30_000);
});

describe("stepMatch / retainOrdinal", () => {
  it("wraps in both directions and handles empty results", () => {
    expect(stepMatch(0, 3, -1)).toBe(2);
    expect(stepMatch(2, 3, 1)).toBe(0);
    expect(stepMatch(1, 3, 1)).toBe(2);
    expect(stepMatch(-1, 3, 1)).toBe(0);
    expect(stepMatch(-1, 3, -1)).toBe(2);
    expect(stepMatch(0, 0, 1)).toBe(-1);
  });

  it("keeps an ordinal and clamps it when the list shrank", () => {
    expect(retainOrdinal(4, 10)).toBe(4);
    expect(retainOrdinal(9, 5)).toBe(4);
    expect(retainOrdinal(-1, 5)).toBe(0);
    expect(retainOrdinal(3, 0)).toBe(-1);
  });
});

describe("matchSnippet", () => {
  it("keeps the match offset valid after whitespace normalization", () => {
    const text = "line one\nline two has the WORD in it\nline three";
    const start = text.indexOf("WORD");
    const snippet = matchSnippet(text, { start, end: start + 4 }, 12);
    expect(snippet.text.slice(snippet.matchStart, snippet.matchStart + snippet.matchLength)).toBe(
      "WORD",
    );
    expect(snippet.text).not.toContain("\n");
    expect(snippet.text.startsWith("…")).toBe(true);
  });

  it("does not split a surrogate pair at the cut", () => {
    const text = `${"a".repeat(10)}😀${"b".repeat(10)}`;
    const snippet = matchSnippet(text, { start: 12, end: 13 }, 1);
    expect(snippet.text).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    expect(snippet.text).not.toMatch(/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
  });
});
