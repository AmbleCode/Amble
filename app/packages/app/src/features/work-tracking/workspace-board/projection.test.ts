import { expect, it } from "vitest";
import type { WorkspaceBoardSnapshot } from "@getpaseo/protocol/workspace-board";
import { projectBoardTasks, taskMatches } from "./projection";

it("keeps a local task before workspace creation and composes a linked workspace only once", () => {
  const snapshot: WorkspaceBoardSnapshot = {
    version: 1,
    projectId: "project",
    revision: "1",
    updatedAt: "now",
    columns: [{ id: "todo", name: "Todo", color: "neutral" }],
    cards: [],
    localTasksAvailable: true,
    localTasks: [
      {
        id: "task",
        title: "Local plan",
        description: "",
        columnId: "todo",
        rank: 0,
        workspaceId: "workspace",
        createdAt: "now",
        updatedAt: "now",
      },
    ],
  };
  const empty = projectBoardTasks(snapshot, []);
  expect(empty.tasks).toHaveLength(1);
  expect(empty.tasks[0].workspaces).toEqual([]);
  const workspace = { id: "workspace", projectId: "project", name: "Existing workspace" };
  const linked = projectBoardTasks(snapshot, [workspace]);
  expect(linked.workspaces).toEqual([]);
  expect(linked.tasks[0].workspaces).toEqual([workspace]);
  expect(taskMatches(linked.tasks[0], "Existing")).toBe(true);
});
