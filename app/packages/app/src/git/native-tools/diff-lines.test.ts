import { expect, it } from "vitest";
import { reviewLines, type ReviewHunk } from "./diff-model";
const hunk: ReviewHunk = {
  id: "host-hunk",
  header: "@@ -4,2 +4,2 @@",
  text: "@@ -4,2 +4,2 @@\n keep\n-old\n+new\n\\ No newline at end of file",
  lines: [
    { id: "host-remove", kind: "remove", text: "old", oldLine: 5 },
    { id: "host-add", kind: "add", text: "new", newLine: 5 },
  ],
};
it("attaches only supplied IDs using kind, original coordinate and exact text", () => {
  const lines = reviewLines(hunk);
  expect(lines.map((line) => line.text)).toEqual([
    " keep",
    "-old",
    "+new",
    "\\ No newline at end of file",
  ]);
  expect(lines.map((line) => line.hostId)).toEqual([
    undefined,
    "host-remove",
    "host-add",
    undefined,
  ]);
});
for (const lines of [
  undefined,
  [{ id: "wrong", kind: "add" as const, text: "changed", newLine: 5 }],
  [{ id: "wrong", kind: "add" as const, text: "new", newLine: 6 }],
  hunk.lines?.map((line) => ({ ...line, id: "duplicate" })),
])
  it("keeps ambiguous or absent metadata read-only", () => {
    expect(reviewLines({ ...hunk, lines }).every((line) => !line.hostId)).toBe(true);
  });
