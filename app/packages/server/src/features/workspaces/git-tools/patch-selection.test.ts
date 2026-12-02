import { expect, test } from "vitest";
import { parsePatch, selectedLinePatch } from "./patch-selection.js";

const patch =
  "diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1,3 +1,3 @@\n one\n-old\n+new\n end\n";
test("changed lines have stable host IDs and exact coordinates, filename @@ is not a header", () => {
  const parsed = parsePatch(patch.replace("a/a.txt", "a/@@ a.txt"));
  expect(parsed.hunks).toHaveLength(1);
  expect(parsed.hunks[0]!.lines.flatMap((l) => (l.change ? [l.change] : []))).toMatchObject([
    { kind: "remove", oldLine: 2, text: "old" },
    { kind: "add", newLine: 2, text: "new" },
  ]);
  expect(parsePatch(patch)).toEqual(parsePatch(patch));
});
test("selected addition retains original deletion as context; reverse retains unselected addition", () => {
  const lines = parsePatch(patch).hunks[0]!.lines.flatMap((l) => (l.change ? [l.change] : []));
  expect(selectedLinePatch(patch, [lines[1]!.id], false)).toContain(" old\n+new");
  expect(selectedLinePatch(patch, [lines[0]!.id], true)).toContain("+old\n new");
  expect(() => selectedLinePatch(patch, ["0".repeat(64)], false)).toThrow("INVALID_LINE");
  expect(() => selectedLinePatch(patch, [lines[0]!.id, lines[0]!.id], false)).toThrow(
    "INVALID_LINE",
  );
});

test("retaining an EOF line before a selected insertion converts its destination newline", () => {
  const eof =
    "diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1,2 +1,2 @@\n first\n-old\n\\ No newline at end of file\n+new\n\\ No newline at end of file\n";
  const addition = parsePatch(eof).hunks[0]!.lines.find((l) => l.change?.kind === "add")!.change!;
  expect(selectedLinePatch(eof, [addition.id], false)).toContain(
    "-old\n\\ No newline at end of file\n+old\n+new\n\\ No newline at end of file\n",
  );
});
