import { expect, test } from "vitest";
import { restorableAgentIds } from "./archive-progress.js";

test("undo keeps only agents this archive newly archived", () => {
  expect(
    restorableAgentIds(
      ["new", "internal", "already-archived", "snapshot"],
      [{ id: "new" }, { id: "internal", internal: true }, { id: "snapshot" }],
      [{ id: "already-archived", archivedAt: "2026-10-09T00:00:00.000Z" }, { id: "snapshot" }],
    ),
  ).toEqual(new Set(["new", "snapshot"]));
});
