import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import type { WorkspaceBoardResult } from "@getpaseo/protocol/workspace-board";
import { createWorkspaceManagementSession } from "./session.js";
import type { WorkspaceManagementHost } from "./host.js";

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).toReversed()) await close();
});
async function fixture() {
  const home = await mkdtemp(join(tmpdir(), "amble-board-delivery-"));
  cleanup.push(() => rm(home, { recursive: true, force: true }));
  let projectAllowed = true;
  const workspaces = new Set(["visible"]);
  const result: WorkspaceBoardResult = {
    kind: "snapshot",
    snapshot: {
      version: 1,
      projectId: "p",
      revision: "rev",
      columns: [{ id: "todo", name: "Todo", color: "neutral" }],
      cards: [
        {
          workspaceId: "visible",
          columnId: "todo",
          rank: 0,
          progressComment: "Private workspace note",
          updatedAt: "now",
        },
      ],
      updatedAt: "now",
      localTasksAvailable: true,
      localTasks: ["visible", "hidden"].map((workspaceId, rank) => ({
        id: `task-${rank}`,
        title: `Task ${rank}`,
        description: "",
        columnId: "todo",
        rank,
        workspaceId,
        createdAt: "now",
        updatedAt: "now",
      })),
    },
  };
  const host = {
    board: { handle: vi.fn(async () => result) },
  } as unknown as WorkspaceManagementHost;
  const emit = vi.fn();
  const assertCurrent = vi.fn((projectId: string, workspaceId?: string) => {
    if (!projectAllowed || projectId !== "p" || (workspaceId && !workspaces.has(workspaceId)))
      throw new Error("denied");
  });
  const assertWorkspace = vi.fn(async (id: string) => {
    if (!workspaces.has(id)) throw new Error("denied");
  });
  const session = createWorkspaceManagementSession({
    host,
    emit,
    authority: {
      callerId: "owner",
      sessionId: "session",
      allowed: () => projectAllowed,
      allowsProject: (id) => id === "p",
      projectExists: async () => true,
      scopeExists: async () => true,
      subscribeScopes: () => () => undefined,
    },
    boardAuthority: () => ({
      callerId: "developer",
      assertDeveloper: () => {
        if (!projectAllowed) throw new Error("denied");
      },
      assertProject: (id) => assertCurrent(id),
      assertWorkspace,
      assertCurrent,
    }),
  });
  cleanup.push(() => session.dispose());
  return {
    session,
    emit,
    assertCurrent,
    assertWorkspace,
    deny: () => {
      projectAllowed = false;
    },
    workspaces,
  };
}

it("keeps project tasks while removing unauthorized outgoing workspace links", async () => {
  const f = await fixture();
  await f.session.dispatch({
    type: "workspace_board_request",
    requestId: "read",
    action: { op: "snapshot", projectId: "p", includeLocalTasks: true },
  });
  expect(f.emit).toHaveBeenCalledTimes(1);
  expect(f.emit.mock.calls[0][0].payload.result.snapshot.localTasks).toMatchObject([
    { workspaceId: "visible" },
    { workspaceId: null },
  ]);
});

it("normalizes a task unlink to project authority rather than a null workspace scope", async () => {
  const f = await fixture();
  await f.session.dispatch({
    type: "workspace_board_request",
    requestId: "unlink",
    action: {
      op: "updateLocalTask",
      projectId: "p",
      taskId: "task",
      workspaceId: null,
      expectedRevision: "rev",
    },
  });
  expect(f.emit).toHaveBeenCalledTimes(1);
  expect(f.assertCurrent.mock.calls.at(-1)).toEqual(["p", undefined]);
});

it("refences existing workspace cards after awaited local-task link checks", async () => {
  const f = await fixture();
  f.assertWorkspace.mockImplementation(async (id) => {
    if (id === "hidden") {
      f.workspaces.delete("visible");
      throw new Error("denied");
    }
  });
  await f.session.dispatch({
    type: "workspace_board_request",
    requestId: "late-card-revoke",
    action: { op: "snapshot", projectId: "p", includeLocalTasks: true },
  });
  expect(f.emit).toHaveBeenCalledTimes(1);
  expect(f.emit.mock.calls[0][0].payload.result.snapshot.cards).toEqual([]);
  expect(f.emit.mock.calls[0][0].payload.result.snapshot.localTasks).toMatchObject([
    { workspaceId: null },
    { workspaceId: null },
  ]);
});

it("withholds an outgoing task response when project authority ends during link resolution", async () => {
  const f = await fixture();
  f.assertWorkspace.mockImplementation(async () => {
    f.deny();
  });
  await f.session.dispatch({
    type: "workspace_board_request",
    requestId: "revoked",
    action: { op: "snapshot", projectId: "p", includeLocalTasks: true },
  });
  expect(f.emit).not.toHaveBeenCalled();
});
