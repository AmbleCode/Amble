import { describe, expect, it } from "vitest";
import {
  WORKSPACE_BOARD_MAX_CARDS,
  WorkspaceBoardActionSchema,
  WorkspaceBoardLocalTaskSchema,
  WorkspaceBoardSnapshotSchema,
  workspaceBoardDefaultColumns,
} from "./workspace-board.js";

const task = {
  id: "local-1",
  title: "Plan work",
  description: "",
  columnId: null,
  rank: 0,
  workspaceId: null,
  createdAt: "2026-10-24T12:00:00Z",
  updatedAt: "2026-10-24T12:00:00Z",
};
const snapshot = {
  version: 1,
  projectId: "project",
  revision: "0",
  columns: workspaceBoardDefaultColumns(),
  cards: [],
  updatedAt: "2026-10-24T12:00:00Z",
};

describe("workspace board local task wire contract", () => {
  it("reads legacy snapshots without claiming support and accepts opt-in fields", () => {
    expect(WorkspaceBoardSnapshotSchema.parse(snapshot)).toEqual(snapshot);
    expect(WorkspaceBoardSnapshotSchema.parse(snapshot).localTasksAvailable).toBeUndefined();
    const expanded = { ...snapshot, localTasksAvailable: true, localTasks: [task] };
    expect(WorkspaceBoardSnapshotSchema.parse(expanded)).toEqual(expanded);
    const legacyStrict = WorkspaceBoardSnapshotSchema.omit({
      localTasks: true,
      localTasksAvailable: true,
    });
    expect(legacyStrict.safeParse(expanded).success).toBe(false);
    expect(legacyStrict.safeParse(snapshot).success).toBe(true);
  });

  it("keeps preexisting actions valid and accepts only explicit true opt-in", () => {
    const legacy = { op: "snapshot", projectId: "project" };
    expect(WorkspaceBoardActionSchema.parse(legacy)).toEqual(legacy);
    expect(WorkspaceBoardActionSchema.parse({ ...legacy, includeLocalTasks: true })).toMatchObject({
      includeLocalTasks: true,
    });
    expect(
      WorkspaceBoardActionSchema.safeParse({ ...legacy, includeLocalTasks: false }).success,
    ).toBe(false);
  });

  it("requires revision-guarded bounded create/edit/delete without execution controls", () => {
    const create = {
      op: "createLocalTask",
      projectId: "project",
      expectedRevision: "0",
      title: "  New task  ",
      columnId: null,
    };
    expect(WorkspaceBoardActionSchema.parse(create)).toMatchObject({ title: "New task" });
    for (const changes of [
      { title: " " },
      { title: "x".repeat(201) },
      { description: "x".repeat(4001) },
      { expectedRevision: undefined },
      { rank: -1 },
      { rank: WORKSPACE_BOARD_MAX_CARDS + 1 },
      { workspaceId: "workspace" },
      { startAgent: true },
      { credentials: "secret" },
    ])
      expect(WorkspaceBoardActionSchema.safeParse({ ...create, ...changes }).success).toBe(false);
    const update = {
      op: "updateLocalTask",
      projectId: "project",
      expectedRevision: "r",
      taskId: task.id,
      workspaceId: null,
      description: "",
    };
    expect(WorkspaceBoardActionSchema.parse(update)).toEqual(update);
    expect(
      WorkspaceBoardActionSchema.safeParse({ ...update, workspaceId: "../other" }).success,
    ).toBe(false);
    const remove = {
      op: "deleteLocalTask",
      projectId: "project",
      expectedRevision: "r",
      taskId: task.id,
    };
    expect(WorkspaceBoardActionSchema.parse(remove)).toEqual(remove);
    expect(WorkspaceBoardActionSchema.safeParse({ ...remove, taskId: "" }).success).toBe(false);
  });

  it("bounds persisted and outgoing task records", () => {
    expect(WorkspaceBoardLocalTaskSchema.parse(task)).toEqual(task);
    for (const changes of [
      { title: "" },
      { description: "x".repeat(4001) },
      { rank: 0.5 },
      { id: "../id" },
      { createdAt: "" },
      { unexpected: true },
    ]) {
      expect(WorkspaceBoardLocalTaskSchema.safeParse({ ...task, ...changes }).success).toBe(false);
    }
    expect(
      WorkspaceBoardSnapshotSchema.safeParse({
        ...snapshot,
        localTasks: Array.from({ length: WORKSPACE_BOARD_MAX_CARDS + 1 }, () => task),
      }).success,
    ).toBe(false);
  });
});
