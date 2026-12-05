import { describe, expect, it, vi } from "vitest";
import {
  workspaceBoardDefaultColumns,
  type WorkspaceBoardLocalTask,
  type WorkspaceBoardRequest,
  type WorkspaceBoardResult,
  type WorkspaceBoardSnapshot,
} from "@getpaseo/protocol/workspace-board";
import { createWorkspaceBoardModel } from "./model";

const task: WorkspaceBoardLocalTask = {
  id: "task-a",
  title: "Plan before work starts",
  description: "A local task",
  columnId: "todo",
  rank: 0,
  workspaceId: null,
  createdAt: "2026-10-24",
  updatedAt: "2026-10-24",
};
const snapshot = (overrides: Partial<WorkspaceBoardSnapshot> = {}): WorkspaceBoardSnapshot => ({
  version: 1,
  projectId: "project",
  revision: "0",
  columns: workspaceBoardDefaultColumns(),
  cards: [],
  updatedAt: "2026-10-24",
  localTasksAvailable: true,
  localTasks: [],
  ...overrides,
});

describe("local board task model", () => {
  it("restores an earlier new-task draft after saving or discarding an existing task edit", async () => {
    const request = vi.fn(
      async (input: WorkspaceBoardRequest): Promise<WorkspaceBoardResult> =>
        input.action.op === "snapshot"
          ? { kind: "snapshot", snapshot: snapshot({ localTasks: [task] }) }
          : {
              kind: "updated",
              snapshot: snapshot({ revision: "1", localTasks: [task] }),
              reassigned: 0,
            },
    );
    const model = createWorkspaceBoardModel({
      request,
      supports: () => true,
      newRequestId: () => "retain-new",
    });
    await model.load("project");
    model.openNewTask();
    model.setTaskDraft({ title: "Original new draft" });
    model.closeTaskEditor();
    model.editLocalTask(task);
    model.setTaskDraft({ title: "Edited title" });
    expect(await model.saveLocalTask()).toBe(true);
    expect(request.mock.calls.at(-1)?.[0].action).not.toHaveProperty("workspaceId");
    model.openNewTask();
    expect(model.getState().taskEditor.title).toBe("Original new draft");
    model.closeTaskEditor();
    model.editLocalTask(task);
    model.setTaskDraft({ title: "Another edit" });
    model.clearTaskEditor();
    model.openNewTask();
    expect(model.getState().taskEditor.title).toBe("Original new draft");
  });
  it("opts in only on capable hosts and persists a task before any workspace", async () => {
    let seq = 0;
    const request = vi.fn(
      async (input: WorkspaceBoardRequest): Promise<WorkspaceBoardResult> =>
        input.action.op === "snapshot"
          ? { kind: "snapshot", snapshot: snapshot() }
          : {
              kind: "updated",
              snapshot: snapshot({ revision: "1", localTasks: [task] }),
              reassigned: 0,
            },
    );
    const model = createWorkspaceBoardModel({
      request,
      supports: () => true,
      supportsLocalTasks: () => true,
      newRequestId: () => `local-${++seq}`,
    });
    await model.load("project");
    expect(request.mock.calls[0][0].action).toEqual({
      op: "snapshot",
      projectId: "project",
      includeLocalTasks: true,
    });
    model.openNewTask("todo");
    model.setTaskDraft({ title: task.title, description: task.description });
    expect(await model.saveLocalTask()).toBe(true);
    expect(request.mock.calls.at(-1)?.[0].action).toMatchObject({
      op: "createLocalTask",
      title: task.title,
      columnId: "todo",
      expectedRevision: "0",
    });
    expect(model.getState().snapshot?.localTasks).toEqual([task]);
    expect(model.getState().snapshot?.cards).toEqual([]);
    expect(model.getState().taskEditor.open).toBe(false);
  });

  it("keeps old-host requests and snapshots free of local-task fields", async () => {
    const request = vi.fn(
      async (_input: WorkspaceBoardRequest): Promise<WorkspaceBoardResult> => ({
        kind: "snapshot",
        snapshot: snapshot({ localTasks: undefined, localTasksAvailable: undefined }),
      }),
    );
    const model = createWorkspaceBoardModel({
      request,
      supports: () => true,
      newRequestId: () => "legacy",
    });
    await model.load("project");
    model.openNewTask();
    expect(model.getState().taskEditor.open).toBe(false);
    expect(request.mock.lastCall).toEqual([
      {
        type: "workspace_board_request",
        requestId: "legacy",
        action: { op: "snapshot", projectId: "project" },
      },
    ]);
  });

  it("keeps a task draft through refresh, project switches, and conflicting saves", async () => {
    const request = vi.fn(
      async (input: WorkspaceBoardRequest): Promise<WorkspaceBoardResult> =>
        input.action.op === "snapshot"
          ? { kind: "snapshot", snapshot: snapshot({ projectId: input.action.projectId }) }
          : {
              kind: "error",
              code: "WORKSPACE_BOARD_CONFLICT",
              message: "Board changed",
              snapshot: snapshot({ revision: "2", localTasks: [task] }),
            },
    );
    const model = createWorkspaceBoardModel({
      request,
      supports: () => true,
      newRequestId: () => "draft",
    });
    await model.load("project");
    model.openNewTask("todo");
    model.setTaskDraft({ title: "Keep me", description: "Keep this text" });
    await model.refresh();
    await model.load("other");
    await model.load("project");
    expect(model.getState().taskEditor).toMatchObject({
      title: "Keep me",
      description: "Keep this text",
      columnId: "todo",
    });
    expect(await model.saveLocalTask()).toBe(false);
    expect(model.getState()).toMatchObject({
      errorCode: "WORKSPACE_BOARD_CONFLICT",
      snapshot: { revision: "2" },
      taskEditor: { title: "Keep me", open: true },
    });
  });

  it("preserves separate new-task and edit drafts and never submits invalid partial input", async () => {
    const request = vi.fn(
      async (_input: WorkspaceBoardRequest): Promise<WorkspaceBoardResult> => ({
        kind: "snapshot",
        snapshot: snapshot({ localTasks: [task] }),
      }),
    );
    const model = createWorkspaceBoardModel({
      request,
      supports: () => true,
      newRequestId: () => "edit",
    });
    await model.load("project");
    model.openNewTask();
    model.setTaskDraft({ title: "New task draft" });
    model.closeTaskEditor();
    model.editLocalTask(task);
    model.setTaskDraft({ title: "Edited task draft" });
    model.closeTaskEditor();
    model.openNewTask();
    expect(model.getState().taskEditor.title).toBe("New task draft");
    model.closeTaskEditor();
    model.editLocalTask(task);
    expect(model.getState().taskEditor.title).toBe("Edited task draft");
    model.setTaskDraft({ title: " " });
    expect(await model.saveLocalTask()).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("retains newer input typed during a successful save and cancels delete after hide", async () => {
    let resolve!: (result: WorkspaceBoardResult) => void;
    let confirm!: (result: boolean) => void;
    const request = vi.fn(
      async (input: WorkspaceBoardRequest): Promise<WorkspaceBoardResult> =>
        input.action.op === "snapshot"
          ? { kind: "snapshot", snapshot: snapshot({ localTasks: [task] }) }
          : new Promise((r) => {
              resolve = r;
            }),
    );
    const model = createWorkspaceBoardModel({
      request,
      supports: () => true,
      newRequestId: () => "pending",
      review: () =>
        new Promise((r) => {
          confirm = r;
        }),
    });
    await model.load("project");
    model.openNewTask();
    model.setTaskDraft({ title: "Submitted" });
    const saving = model.saveLocalTask();
    model.setTaskDraft({ title: "Newer input" });
    resolve({
      kind: "updated",
      snapshot: snapshot({ revision: "1", localTasks: [task] }),
      reassigned: 0,
    });
    expect(await saving).toBe(true);
    expect(model.getState().taskEditor.title).toBe("Newer input");
    const deleting = model.deleteLocalTask(task.id);
    model.setActive(false);
    confirm(true);
    expect(await deleting).toBe(false);
    expect(request.mock.calls.some(([input]) => input.action.op === "deleteLocalTask")).toBe(false);
  });
});
