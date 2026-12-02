import { describe, expect, test } from "vitest";
import { rankMemories, tokenize } from "./recall-rank.js";

const memory = (id: string, title: string, text: string, updatedAt = 1) => ({
  id,
  title,
  text,
  updatedAt,
});

describe("keyword recall ranking", () => {
  test("tokenizes lower-cased words and numbers, drops one-letter noise and duplicates", () => {
    expect(tokenize("The Q4 sales-sheet, the SALES!")).toEqual(["the", "q4", "sales", "sheet"]);
    expect(tokenize("a b 7")).toEqual(["7"]);
    expect(tokenize("café Zürich")).toEqual(["café", "zürich"]);
  });

  test("a title match outranks a text-only match; more matching words rank higher", () => {
    const ranked = rankMemories(
      [
        memory("text-only", "Units", "Reports use the quarterly pipeline sheet."),
        memory("title", "Pipeline sheet", "Q4."),
        memory("none", "Tone", "Friendly."),
      ],
      "pipeline sheet",
      10,
    );
    expect(ranked.map((row) => row.id)).toEqual(["title", "text-only"]);
  });

  test("a word that only starts the same way counts for less than the exact word", () => {
    const ranked = rankMemories(
      [memory("prefix", "x1", "Reports are weekly."), memory("exact", "x2", "A weekly report.")],
      "weekly report",
      10,
    );
    expect(ranked.map((row) => row.id)).toEqual(["exact", "prefix"]);
  });

  test("equal scores go to the most recently updated memory, then to the id", () => {
    const ranked = rankMemories(
      [
        memory("b", "Same", "sheet", 5),
        memory("a", "Same", "sheet", 5),
        memory("new", "Same", "sheet", 9),
      ],
      "sheet",
      10,
    );
    expect(ranked.map((row) => row.id)).toEqual(["new", "a", "b"]);
  });

  test("respects the limit, returns nothing for no match or an empty query", () => {
    const rows = Array.from({ length: 5 }, (_, index) => memory(`m${index}`, "sheet", "x1", index));
    expect(rankMemories(rows, "sheet", 2).map((row) => row.id)).toEqual(["m4", "m3"]);
    expect(rankMemories(rows, "zebra", 5)).toEqual([]);
    expect(rankMemories(rows, "  !! ", 5)).toEqual([]);
  });
});
