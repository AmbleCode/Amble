import { expect, test } from "vitest";
import { checkpointCoverage, buildRestoreDiff } from "./model";

test("conversation restoration preserves files and discloses external effects", () => {
  const coverage = checkpointCoverage("conversation");
  expect(coverage.conversation).toBe(true);
  expect(coverage.files).toBe(false);
  expect(coverage.effect).toContain("files stay as they are");
  expect(coverage.limit).toContain("stay in effect");
});

test.each(["files", "both"] as const)(
  "%s restoration discloses incomplete coverage and newer edits",
  (mode) => {
    const coverage = checkpointCoverage(mode);
    expect(coverage.files).toBe(true);
    expect(coverage.conversation).toBe(mode === "both");
    expect(coverage.limit).toContain("Newer or unrecognized edits refuse");
    expect(coverage.limit).toContain(
      "Command changes, helper edits and external actions may remain",
    );
  },
);

test("reviewed target diff preserves exact source and target line bytes", () => {
  const diff = buildRestoreDiff("first\nAGENT\nlast\n", "first\nBASE\nlast\n");
  expect(
    diff
      .filter((line) => line.type !== "add")
      .map((line) => line.content.slice(1))
      .join("\n"),
  ).toBe("first\nAGENT\nlast\n");
  expect(
    diff
      .filter((line) => line.type !== "remove")
      .map((line) => line.content.slice(1))
      .join("\n"),
  ).toBe("first\nBASE\nlast\n");
});
