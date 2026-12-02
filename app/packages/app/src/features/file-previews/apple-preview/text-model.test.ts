import { expect, test } from "vitest";
import { scanSource } from "@/features/file-previews/reader-chrome";
import { appleTextBlocks, appleFindSource, appleMarks } from "./text-model";
test("real repetitions remain by default and exact deduplication preserves source positions", () => {
  const input = ["Title", "Title", "title", " Title ", "Actual document"];
  expect(appleTextBlocks(input, false).map((block) => block.text)).toEqual(input);
  expect(appleTextBlocks(input, true).map((block) => block.index)).toEqual([0, 2, 3, 4]);
  expect(input).toHaveLength(5);
});
test("find reaches the end of the million-character parser bound", async () => {
  const result = await scanSource(
    appleFindSource(appleTextBlocks(["a".repeat(999970) + "needle at end"], false)),
    "needle",
  );
  expect(result.truncated).toBe(false);
  expect(result.matches[0]).toMatchObject({ itemId: "0", start: 999970 });
  expect(appleMarks(result.matches, 0).get("0")).toEqual([
    { start: 999970, end: 999976, current: true },
  ]);
});
test("deduplicated find preserves original identifiers", async () => {
  const result = await scanSource(
    appleFindSource(appleTextBlocks(["repeat", "repeat", "target"], true)),
    "target",
  );
  expect(result.matches[0]).toMatchObject({ itemIndex: 1, itemId: "2" });
});
