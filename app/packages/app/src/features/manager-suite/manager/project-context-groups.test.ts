import { expect, test } from "vitest";
import { managerFixture } from "./fixtures.test-support";
import { groupManagerProjectContexts } from "./project-context-groups";

test("interleaved workspaces share a project drawer while preserving context order and identity", () => {
  const base = managerFixture().projects![0]!;
  const first = { ...base, workspaceId: "main", description: "Main description", revision: 7 };
  const other = { ...base, projectId: "other", name: "Other", workspaceId: "other-main" };
  const branch = {
    ...base,
    workspaceId: "branch",
    description: "Branch description",
    revision: 12,
  };
  const groups = groupManagerProjectContexts([first, other, branch]);
  expect(groups).toHaveLength(2);
  expect(groups[0]!.contexts).toEqual([first, branch]);
  expect(groups[1]!.contexts).toEqual([other]);
  expect(groups[0]!.contexts[0]).toBe(first);
  expect(groups[0]!.contexts[1]).toBe(branch);
});

test("equal names and project IDs on different computers keep separate drawers", () => {
  const base = managerFixture().projects![0]!;
  const contexts = [base, { ...base, projectId: "different" }, { ...base, hostId: "remote" }];
  const groups = groupManagerProjectContexts(contexts);
  expect(groups.map((group) => group.contexts)).toEqual(contexts.map((context) => [context]));
  expect(new Set(groups.map((group) => group.key)).size).toBe(3);
});

test("opaque project and host IDs cannot collide at a separator", () => {
  const base = managerFixture().projects![0]!;
  const contexts = [
    { ...base, hostId: "host:project", projectId: "one" },
    { ...base, hostId: "host", projectId: "project:one" },
  ];
  expect(groupManagerProjectContexts(contexts)).toHaveLength(2);
  expect(groupManagerProjectContexts([])).toEqual([]);
});
