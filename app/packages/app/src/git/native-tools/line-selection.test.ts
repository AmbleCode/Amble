import { describe, expect, it } from "vitest";
import { openGitLineSelection, type GitLineSelectionSource } from "./line-selection";

const source: GitLineSelectionSource = {
  scopeKey: JSON.stringify(["host", "workspace"]),
  path: "src/file.ts",
  side: "working",
  diffToken: "host-token",
};
describe("host-addressed Git line selection", () => {
  it("bounds an operation while allowing selected lines to be removed", () => {
    const selection = openGitLineSelection(1);
    selection.bind(source, ["a", "b"]);
    expect(selection.toggle("a")).toBe(true);
    expect(selection.toggle("b")).toBe(false);
    expect(selection.toggle("a")).toBe(true);
    expect(selection.toggle("b")).toBe(true);
    expect(selection.getState().selectedIds).toEqual(["b"]);
  });
  it("rejects caller-invented IDs and emits selected IDs in host order", () => {
    const selection = openGitLineSelection();
    selection.bind(source, ["remove", "add", "remove"]);
    expect(selection.toggle("line-7")).toBe(false);
    selection.toggle("add");
    selection.toggle("remove");
    expect(selection.getState().selectedIds).toEqual(["remove", "add"]);
    selection.toggle("remove");
    expect(selection.getState().selectedIds).toEqual(["add"]);
  });
  it("keeps same-source selections but retires IDs no longer supplied by the host", () => {
    const selection = openGitLineSelection();
    selection.bind(source, ["a", "b"]);
    selection.toggle("a");
    selection.toggle("b");
    selection.bind({ ...source }, ["b", "c"]);
    expect(selection.getState().selectedIds).toEqual(["b"]);
  });
  for (const next of [
    { ...source, scopeKey: JSON.stringify(["other-host", "workspace"]) },
    { ...source, scopeKey: JSON.stringify(["host", "other-workspace"]) },
    { ...source, path: "another.ts" },
    { ...source, side: "staged" as const },
    { ...source, diffToken: "new-token" },
  ])
    it(`retires selection when source changes: ${JSON.stringify(next)}`, () => {
      const selection = openGitLineSelection();
      selection.bind(source, ["a"]);
      selection.toggle("a");
      selection.bind(next, ["a"]);
      expect(selection.getState().selectedIds).toEqual([]);
    });
  it("purges source on authority retirement and cannot resurrect IDs after close", () => {
    const selection = openGitLineSelection();
    selection.bind(source, ["a"]);
    selection.toggle("a");
    selection.bind(null);
    expect(selection.getState()).toEqual({ source: null, selectedIds: [] });
    expect(selection.toggle("a")).toBe(false);
    selection.close();
    selection.bind(source, ["a"]);
    expect(selection.toggle("a")).toBe(false);
    expect(selection.getState()).toEqual({ source: null, selectedIds: [] });
  });
});
