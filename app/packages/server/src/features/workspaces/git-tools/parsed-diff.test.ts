import { expect, test, vi } from "vitest";
import * as owner from "../../../server/utils/diff-highlighter.js";
import { parseRepositoryDiff, boundedReadResult } from "./parsed-diff.js";

test("sparse parsed diff retains actual hunks without unbounded reconstructed highlighting", () => {
  const highlight = vi.spyOn(owner, "highlightDiffFromHunks");
  try {
    const text =
      "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-old\n+new\n@@ -9999999 +9999999 @@\n-last\n+changed\n";
    const file = parseRepositoryDiff(text, "a.ts");
    expect(file?.hunks.map((h) => h.newStart)).toEqual([1, 9999999]);
    expect(file?.additions).toBe(2);
    expect(highlight).not.toHaveBeenCalled();
  } finally {
    highlight.mockRestore();
  }
});
test("parsed diff byte bound and mismatched path never produce invented files", () => {
  expect(() => parseRepositoryDiff("x".repeat(1048577), "a.txt")).toThrow("OUTPUT_LIMIT");
  expect(
    parseRepositoryDiff(
      "diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-old\n+new\n",
      "other.txt",
    ),
  ).toBeNull();
});

test("structured returned DTO expansion obeys its actual serialized byte ceiling", () => {
  const text =
    "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-old\n+export const value = 42;\n";
  const result = { path: "a.ts", text, file: parseRepositoryDiff(text, "a.ts") };
  const rawBytes = Buffer.byteLength(text);
  const serializedBytes = Buffer.byteLength(JSON.stringify(result));
  expect(serializedBytes).toBeGreaterThan(rawBytes);
  expect(() => boundedReadResult(result, rawBytes + 1)).toThrow("OUTPUT_LIMIT");
  expect(boundedReadResult(result, serializedBytes)).toEqual(result);
});
