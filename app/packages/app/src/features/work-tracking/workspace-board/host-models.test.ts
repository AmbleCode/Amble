import { describe, expect, it, vi } from "vitest";
import { WorkspaceBoardHostModels, createHostWorkspaceBoardPorts } from "./host-models";
import { createWorkspaceBoardModel, type WorkspaceBoardPorts } from "./model";
import type { WorkspaceBoardAction } from "@getpaseo/protocol/workspace-board";

const ports = (): WorkspaceBoardPorts => ({
  request: vi.fn(async () => ({
    kind: "snapshot" as const,
    snapshot: {
      version: 1 as const,
      projectId: "project",
      revision: "0",
      columns: [{ id: "todo", name: "Todo", color: "neutral" as const }],
      cards: [],
      updatedAt: "2026-10-20T12:00:00.000Z",
    },
  })),
  supports: () => true,
  newRequestId: () => "request",
});

describe("workspace board host models", () => {
  it("blocks retained and direct local task operations after the current host loses capability", async () => {
    let localTasksSupported = true;
    const snapshot = {
      version: 1 as const,
      projectId: "project",
      revision: "0",
      columns: [],
      cards: [],
      updatedAt: "2026-10-24T12:00:00Z",
      localTasksAvailable: true,
      localTasks: [],
    };
    const client = { workspaceBoard: vi.fn(async () => ({ kind: "snapshot" as const, snapshot })) };
    const adapter = createHostWorkspaceBoardPorts("host", {
      read: () => ({
        client,
        generation: "same-client",
        online: true,
        canDevelop: true,
        supported: true,
        localTasksSupported,
      }),
      review: async () => true,
      newRequestId: () => "capability",
    });
    const model = createWorkspaceBoardModel(adapter);
    await model.load("project");
    model.setTaskDraft({ title: "Retain this draft" });
    localTasksSupported = false;
    expect(await model.saveLocalTask()).toBe(false);
    expect(model.getState().taskEditor.title).toBe("Retain this draft");
    const actions: WorkspaceBoardAction[] = [
      {
        op: "createLocalTask",
        projectId: "project",
        expectedRevision: "0",
        title: "Local",
        columnId: null,
      },
      {
        op: "updateLocalTask",
        projectId: "project",
        expectedRevision: "0",
        taskId: "task",
        title: "Edit",
      },
      { op: "deleteLocalTask", projectId: "project", expectedRevision: "0", taskId: "task" },
    ];
    for (const action of actions)
      expect(
        await adapter.request({
          type: "workspace_board_request",
          requestId: "old-callback",
          action,
        }),
      ).toMatchObject({ kind: "error", code: "WORKSPACE_BOARD_UNAVAILABLE" });
    expect(client.workspaceBoard).toHaveBeenCalledTimes(1);
    expect(await model.refresh()).toBe(true);
    expect(client.workspaceBoard).toHaveBeenCalledTimes(2);
    model.close();
  });
  it("keeps colon-bearing host and project identities distinct when retaining and forgetting", () => {
    const models = new WorkspaceBoardHostModels(ports);
    const first = models.get("a", "b:c"),
      second = models.get("a:b", "c");
    expect(first).not.toBe(second);
    first.setCommentDraft("workspace", "First draft");
    second.setCommentDraft("workspace", "Second draft");
    models.retainHosts(["a:b"]);
    expect(models.get("a:b", "c")).toBe(second);
    expect(models.get("a", "b:c")).not.toBe(first);
    const currentFirst = models.get("a", "b:c");
    models.forget("a");
    expect(models.get("a:b", "c")).toBe(second);
    expect(models.get("a", "b:c")).not.toBe(currentFirst);
  });

  it("retires cached drafts when authority changes while no panel is mounted", async () => {
    let authority = "principal-a",
      allowed = true;
    const models = new WorkspaceBoardHostModels(() => ({
      ...ports(),
      authorityKey: () => authority,
      authorized: () => allowed,
    }));
    const first = models.get("host", "project");
    await first.load("project");
    first.setCommentDraft("workspace", "Private draft");
    first.setTaskDraft({ title: "Private task title", description: "Private description" });
    authority = "principal-b";
    models.observeAuthorities();
    const second = models.get("host", "project");
    expect(second).not.toBe(first);
    expect(first.getState()).toMatchObject({
      status: "unavailable",
      projectId: "",
      active: false,
      snapshot: null,
      taskEditor: { title: "", description: "", open: false },
      search: "",
    });
    first.setCommentDraft("workspace", "Late input from retired scope");
    first.setColumnDraft("__new__", "Late status draft");
    expect(first.getDraftState()).toEqual({ commentDrafts: {}, columnDrafts: {} });
    expect(second.getDraftState().commentDrafts).toEqual({});
    allowed = false;
    models.observeAuthorities();
    expect(models.get("host", "project")).not.toBe(second);
  });
  it("retains separate models and drafts for each project on one computer", () => {
    const models = new WorkspaceBoardHostModels(ports);
    const first = models.get("host", "project-a");
    const second = models.get("host", "project-b");
    expect(first).not.toBe(second);
    first.setColumnDraft("__new__", "Project A draft");
    first.setCommentDraft("alpha", "Project A note");
    expect(first.getDraftState().columnDrafts.__new__).toBe("Project A draft");
    expect(second.getDraftState().columnDrafts.__new__).toBeUndefined();
    expect(second.getDraftState().commentDrafts.alpha).toBeUndefined();
    expect(models.get("host", "project-a")).toBe(first);
  });

  it("retires every project model on the same computer without touching another host", () => {
    const models = new WorkspaceBoardHostModels(ports);
    const local = models.get("host-a", "project");
    const remote = models.get("host-b", "project");
    models.forget("host-a");
    expect(models.get("host-a", "project")).not.toBe(local);
    expect(models.get("host-b", "project")).toBe(remote);
  });
});
