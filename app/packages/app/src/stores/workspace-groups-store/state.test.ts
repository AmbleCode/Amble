import { describe, expect, it } from "vitest";
import {
  arrangeByWorkspaceGroup,
  createWorkspaceGroup,
  deleteWorkspaceGroup,
  droppedGroupId,
  moveWorkspaceToGroup,
  renameWorkspaceGroup,
  WorkspaceGroupsSchema,
} from "./state";

const two = createWorkspaceGroup(
  createWorkspaceGroup({}, { projectKey: "p", id: "a", name: " Alpha ", workspaceKey: "s:1" }),
  { projectKey: "p", id: "b", name: "Beta" },
);

describe("workspace groups", () => {
  it("creates named groups and keeps a workspace in one of them", () => {
    expect(two.p).toEqual([
      { id: "a", name: "Alpha", keys: ["s:1"] },
      { id: "b", name: "Beta", keys: [] },
    ]);
    const moved = moveWorkspaceToGroup(two, "p", "s:1", "b");
    expect(moved.p?.map((group) => group.keys)).toEqual([[], ["s:1"]]);
    expect(moveWorkspaceToGroup(moved, "p", "s:1", null).p?.map((group) => group.keys)).toEqual([
      [],
      [],
    ]);
  });

  it("returns the same map for a move that changes nothing", () => {
    expect(moveWorkspaceToGroup(two, "p", "s:1", "a")).toBe(two);
    expect(moveWorkspaceToGroup(two, "p", "s:2", null)).toBe(two);
    expect(moveWorkspaceToGroup(two, "p", "s:2", "missing")).toBe(two);
    expect(moveWorkspaceToGroup(two, "other", "s:1", null)).toBe(two);
  });

  it("refuses a blank name", () => {
    expect(createWorkspaceGroup(two, { projectKey: "p", id: "c", name: "  " })).toBe(two);
    expect(renameWorkspaceGroup(two, "p", "a", "  ")).toBe(two);
    expect(renameWorkspaceGroup(two, "p", "a", "Gamma").p?.[0]?.name).toBe("Gamma");
  });

  it("deletes only the group, and remembers that a project has none left", () => {
    const one = deleteWorkspaceGroup(two, "p", "a");
    const none = deleteWorkspaceGroup(one, "p", "b");
    expect(none).toEqual({ p: [] });
    const rows = [{ workspaceKey: "s:1" }, { workspaceKey: "s:2" }];
    expect(arrangeByWorkspaceGroup(rows, one.p ?? []).ungrouped).toEqual(rows);
    expect(WorkspaceGroupsSchema.safeParse({ projects: none }).success).toBe(true);
  });

  it("splits rows by group in the order they came", () => {
    const rows = ["s:3", "s:1", "s:2"].map((workspaceKey) => ({ workspaceKey }));
    const arranged = arrangeByWorkspaceGroup(rows, moveWorkspaceToGroup(two, "p", "s:3", "a").p!);
    expect(arranged.ungrouped).toEqual([{ workspaceKey: "s:2" }]);
    expect(arranged.groups[0]?.items).toEqual([{ workspaceKey: "s:3" }, { workspaceKey: "s:1" }]);
  });

  it("gives a dropped row the group whose heading is above it", () => {
    const headers = new Map([
      ["header:a", "a"],
      ["header:b", "b"],
    ]);
    const ids = ["x", "header:a", "y", "header:b", "z"];
    expect(droppedGroupId(ids, "x", headers)).toBeNull();
    expect(droppedGroupId(ids, "y", headers)).toBe("a");
    expect(droppedGroupId(ids, "z", headers)).toBe("b");
  });
});
