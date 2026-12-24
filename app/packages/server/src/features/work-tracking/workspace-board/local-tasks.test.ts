import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  WORKSPACE_BOARD_MAX_CARDS,
  WorkspaceBoardSnapshotSchema,
  workspaceBoardDefaultColumns,
  type WorkspaceBoardAction,
  type WorkspaceBoardLocalTask,
  type WorkspaceBoardResult,
} from "@getpaseo/protocol/workspace-board";
import {
  createWorkspaceBoardService,
  WorkspaceBoardStore,
  type WorkspaceBoardAuthority,
  type WorkspaceBoardWorkspace,
} from "./index.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) removeTempDirSync(home);
});
const timestamp = "2026-10-24T12:00:00.000Z";
function hasProjectWorkspace(
  workspaces: readonly WorkspaceBoardWorkspace[],
  workspaceId: string,
): boolean {
  return workspaces.some(
    (workspace) => workspace.workspaceId === workspaceId && workspace.projectId === "project",
  );
}
const storedTask = (
  id: string,
  columnId: string | null = "todo",
  rank = 0,
): WorkspaceBoardLocalTask => ({
  id,
  title: `Task ${id}`,
  description: "Keep this draft",
  columnId,
  rank,
  workspaceId: null,
  createdAt: timestamp,
  updatedAt: timestamp,
});
function fixture() {
  const home = createTempDirSync("amble-local-tasks-", { cleanup: "manual" });
  homes.push(home);
  const workspaces: WorkspaceBoardWorkspace[] = [];
  const source = {
    listProject: vi.fn(async (projectId: string) =>
      workspaces.filter((workspace) => workspace.projectId === projectId && !workspace.archivedAt),
    ),
    get: vi.fn(
      async (workspaceId: string) =>
        workspaces.find((workspace) => workspace.workspaceId === workspaceId) ?? null,
    ),
  };
  let allowed = true;
  const authority: WorkspaceBoardAuthority = {
    callerId: "device",
    assertDeveloper: vi.fn(() => {
      if (!allowed) throw new Error("denied");
    }),
    assertProject: vi.fn((id) => {
      if (!allowed || id !== "project") throw new Error("denied");
    }),
    assertWorkspace: vi.fn((workspaceId, projectId) => {
      if (
        !allowed ||
        !workspaces.some(
          (workspace) =>
            workspace.workspaceId === workspaceId &&
            workspace.projectId === projectId &&
            !workspace.archivedAt,
        )
      )
        throw new Error("denied");
    }),
    assertCurrent: vi.fn(() => {
      if (!allowed) throw new Error("revoked");
    }),
  };
  const store = new WorkspaceBoardStore(home);
  let currentTime = new Date(timestamp);
  const service = createWorkspaceBoardService({
    hostHome: home,
    workspaces: source,
    store,
    now: () => new Date(currentTime),
  });
  let sequence = 0;
  const request = (action: WorkspaceBoardAction) =>
    service.handle(
      { type: "workspace_board_request", requestId: `request-${++sequence}`, action },
      authority,
    );
  const create = (
    expectedRevision = "0",
    title = "  Local planning  ",
    columnId: string | null = "todo",
  ) =>
    request({
      op: "createLocalTask",
      projectId: "project",
      expectedRevision,
      title,
      columnId,
      description: "Offline work",
    });
  return {
    home,
    workspaces,
    source,
    authority,
    store,
    service,
    request,
    create,
    deny: () => {
      allowed = false;
    },
    advance: () => {
      currentTime = new Date(currentTime.getTime() + 60_000);
    },
  };
}
function snapshot(result: WorkspaceBoardResult) {
  if (result.kind !== "snapshot" && result.kind !== "updated")
    throw new Error(`Expected snapshot: ${JSON.stringify(result)}`);
  return result.snapshot;
}
const legacyStrict = WorkspaceBoardSnapshotSchema.omit({
  localTasks: true,
  localTasksAvailable: true,
});

describe("standalone local tasks", () => {
  it("creates without workspace/account/task port, edits with a stable id and persists on reload", async () => {
    const f = fixture();
    const first = snapshot(await f.create());
    const task = first.localTasks![0]!;
    expect(first).toMatchObject({
      localTasksAvailable: true,
      cards: [],
      localTasks: [
        {
          title: "Local planning",
          description: "Offline work",
          workspaceId: null,
          createdAt: timestamp,
          rank: 0,
        },
      ],
    });
    expect(task.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(f.source.get).not.toHaveBeenCalled();
    f.advance();
    const updated = snapshot(
      await f.request({
        op: "updateLocalTask",
        projectId: "project",
        expectedRevision: first.revision,
        taskId: task.id,
        title: "Edited",
        description: "",
      }),
    );
    expect(updated.localTasks).toEqual([
      { ...task, title: "Edited", description: "", updatedAt: "2026-10-24T12:01:00.000Z" },
    ]);
    const reopened = createWorkspaceBoardService({ hostHome: f.home, workspaces: f.source });
    const result = snapshot(
      await reopened.handle(
        {
          type: "workspace_board_request",
          requestId: "reload",
          action: { op: "snapshot", projectId: "project", includeLocalTasks: true },
        },
        f.authority,
      ),
    );
    expect(result.localTasks).toEqual(updated.localTasks);
    expect(result.revision).toBe(updated.revision);
  });

  it("reads pre-task storage and emits exact legacy snapshots unless explicitly requested", async () => {
    const f = fixture();
    mkdirSync(path.join(f.home, "workspace-board"), { recursive: true });
    writeFileSync(
      path.join(f.home, "workspace-board/state.json"),
      JSON.stringify({
        version: 1,
        boards: [
          {
            projectId: "project",
            revision: "old",
            columns: workspaceBoardDefaultColumns(),
            cards: [],
            updatedAt: timestamp,
          },
        ],
      }),
    );
    const reopened = createWorkspaceBoardService({ hostHome: f.home, workspaces: f.source });
    const get = (includeLocalTasks?: true) =>
      reopened.handle(
        {
          type: "workspace_board_request",
          requestId: "old",
          action: {
            op: "snapshot",
            projectId: "project",
            ...(includeLocalTasks ? { includeLocalTasks } : {}),
          },
        },
        f.authority,
      );
    const legacy = snapshot(await get());
    expect(legacyStrict.parse(legacy)).toEqual(legacy);
    expect(Object.keys(legacy).sort()).toEqual(
      ["version", "projectId", "revision", "columns", "cards", "updatedAt"].sort(),
    );
    expect(snapshot(await get(true))).toMatchObject({
      revision: "old",
      localTasksAvailable: true,
      localTasks: [],
    });
  });

  it("preserves tasks and notes through legacy column/card mutations without leaking new keys", async () => {
    const f = fixture();
    f.workspaces.push({ workspaceId: "workspace", projectId: "project" });
    let board = snapshot(await f.create());
    const tasks = board.localTasks;
    const mutations: WorkspaceBoardAction[] = [
      {
        op: "renameColumn",
        projectId: "project",
        expectedRevision: "placeholder",
        columnId: "todo",
        name: "Backlog",
      },
      {
        op: "moveColumn",
        projectId: "project",
        expectedRevision: "placeholder",
        columnId: "todo",
        toIndex: 1,
      },
      { op: "addColumn", projectId: "project", expectedRevision: "placeholder", name: "Later" },
      {
        op: "setCard",
        projectId: "project",
        expectedRevision: "placeholder",
        workspaceId: "workspace",
        columnId: null,
        progressComment: "Pending review",
      },
    ];
    for (const action of mutations) {
      board = snapshot(
        await f.request({ ...action, expectedRevision: board.revision } as WorkspaceBoardAction),
      );
      expect(legacyStrict.parse(board)).toEqual(board);
      expect(f.store.get("project")!.localTasks).toEqual(tasks);
    }
    const expanded = snapshot(
      await f.request({ op: "snapshot", projectId: "project", includeLocalTasks: true }),
    );
    expect(expanded.localTasks).toEqual(tasks);
    expect(expanded.cards[0]!.progressComment).toBe("Pending review");
  });

  it("moves/reorders local tasks and retains their independent descriptions and null lane", async () => {
    const f = fixture();
    let board = snapshot(await f.create("0", "First"));
    const firstId = board.localTasks![0]!.id;
    board = snapshot(await f.create(board.revision, "Second"));
    const secondId = board.localTasks![1]!.id;
    board = snapshot(
      await f.request({
        op: "updateLocalTask",
        projectId: "project",
        expectedRevision: board.revision,
        taskId: secondId,
        rank: 0,
      }),
    );
    expect(board.localTasks!.map((task) => [task.id, task.rank])).toEqual([
      [secondId, 0],
      [firstId, 1],
    ]);
    board = snapshot(
      await f.request({
        op: "updateLocalTask",
        projectId: "project",
        expectedRevision: board.revision,
        taskId: firstId,
        columnId: null,
      }),
    );
    expect(board.localTasks!.find((task) => task.id === firstId)).toMatchObject({
      columnId: null,
      rank: 0,
      description: "Offline work",
    });
  });

  it("guards task-only columns and explicitly reassigns before deletion", async () => {
    const f = fixture();
    let board = snapshot(await f.create());
    const denied = await f.request({
      op: "deleteColumn",
      projectId: "project",
      expectedRevision: board.revision,
      columnId: "todo",
    });
    expect(denied).toMatchObject({ kind: "error", code: "WORKSPACE_BOARD_COLUMN_IN_USE" });
    if (denied.kind !== "error") throw new Error("Expected guard");
    expect(legacyStrict.parse(denied.snapshot)).toEqual(denied.snapshot);
    const moved = await f.request({
      op: "deleteColumn",
      projectId: "project",
      expectedRevision: board.revision,
      columnId: "todo",
      reassignTo: "in-progress",
      includeLocalTasks: true,
    });
    expect(moved).toMatchObject({
      kind: "updated",
      reassigned: 1,
      snapshot: { localTasks: [{ columnId: "in-progress", description: "Offline work" }] },
    });
    board = snapshot(moved);
    expect(board.columns.some((column) => column.id === "todo")).toBe(false);
  });

  it("serializes competing creates and rejects stale edits/deletes with opted-in recovery", async () => {
    const f = fixture();
    const [left, right] = await Promise.all([f.create("0", "One"), f.create("0", "Two")]);
    const winner = [left, right].find((result) => result.kind === "updated")!;
    const conflict = [left, right].find((result) => result.kind === "error")!;
    expect(conflict).toMatchObject({
      kind: "error",
      code: "WORKSPACE_BOARD_CONFLICT",
      snapshot: { localTasksAvailable: true, localTasks: [expect.any(Object)] },
    });
    const board = snapshot(winner);
    const taskId = board.localTasks![0]!.id;
    for (const action of [
      { op: "updateLocalTask", taskId, title: "stale" },
      { op: "deleteLocalTask", taskId },
    ])
      expect(
        await f.request({
          ...action,
          projectId: "project",
          expectedRevision: "0",
        } as WorkspaceBoardAction),
      ).toMatchObject({
        kind: "error",
        code: "WORKSPACE_BOARD_CONFLICT",
        snapshot: { revision: board.revision },
      });
    expect(f.store.get("project")!.localTasks).toHaveLength(1);
    const legacyConflict = await f.request({
      op: "renameColumn",
      projectId: "project",
      expectedRevision: "0",
      columnId: "todo",
      name: "Outdated",
    });
    if (legacyConflict.kind !== "error") throw new Error("Expected conflict");
    expect(legacyStrict.parse(legacyConflict.snapshot)).toEqual(legacyConflict.snapshot);
  });

  it("authorizes before parsing and denies every local operation outside its project", async () => {
    const f = fixture();
    const board = snapshot(await f.create());
    const taskId = board.localTasks![0]!.id;
    for (const action of [
      { op: "snapshot", includeLocalTasks: true },
      { op: "createLocalTask", title: "Hidden", columnId: null },
      { op: "updateLocalTask", taskId, title: "Hidden" },
      { op: "deleteLocalTask", taskId },
    ]) {
      const result = await f.request({
        ...action,
        projectId: "other",
        ...(action.op !== "snapshot" ? { expectedRevision: board.revision } : {}),
      } as WorkspaceBoardAction);
      expect(result).toEqual({
        kind: "error",
        code: "WORKSPACE_BOARD_DENIED",
        message: expect.any(String),
      });
      expect(JSON.stringify(result)).not.toContain("Offline work");
    }
    f.deny();
    expect(await f.service.handle({ broken: true }, f.authority)).toMatchObject({
      kind: "error",
      code: "WORKSPACE_BOARD_DENIED",
    });
    expect(f.store.get("project")!.revision).toBe(board.revision);
  });

  it("rejects revoked/aborted mutations at the final synchronous fence without persisting", async () => {
    const f = fixture();
    const before = snapshot(await f.create());
    const taskId = before.localTasks![0]!.id;
    vi.mocked(f.authority.assertCurrent!).mockImplementation(() => {
      throw new Error("revoked");
    });
    expect(
      await f.request({
        op: "updateLocalTask",
        projectId: "project",
        expectedRevision: before.revision,
        taskId,
        title: "Lost",
      }),
    ).toMatchObject({ code: "WORKSPACE_BOARD_DENIED" });
    expect(f.store.get("project")!.localTasks![0]!.title).toBe("Local planning");
    const abort = new AbortController();
    abort.abort();
    f.authority.signal = abort.signal;
    expect(
      await f.request({
        op: "deleteLocalTask",
        projectId: "project",
        expectedRevision: before.revision,
        taskId,
      }),
    ).toMatchObject({ code: "WORKSPACE_BOARD_DENIED" });
    expect(f.store.get("project")!.revision).toBe(before.revision);
  });

  it("suppresses task snapshots and conflicts revoked during an awaited outgoing read", async () => {
    const f = fixture();
    await f.create();
    f.source.listProject.mockImplementation(async () => {
      f.deny();
      return [];
    });
    const response = await f.request({
      op: "snapshot",
      projectId: "project",
      includeLocalTasks: true,
    });
    expect(response).toEqual({
      kind: "error",
      code: "WORKSPACE_BOARD_DENIED",
      message: expect.any(String),
    });
    expect(JSON.stringify(response)).not.toContain("Offline work");
  });

  it("checks the current grant after the revision await immediately before persistence", async () => {
    const f = fixture();
    const board = snapshot(await f.create());
    const stored = f.store.get("project")!;
    const originalGet = f.store.get.bind(f.store);
    vi.spyOn(f.store, "get").mockImplementationOnce(() => {
      queueMicrotask(f.deny);
      return stored;
    });
    expect(
      await f.request({
        op: "deleteLocalTask",
        projectId: "project",
        expectedRevision: board.revision,
        taskId: board.localTasks![0]!.id,
      }),
    ).toMatchObject({ code: "WORKSPACE_BOARD_DENIED" });
    expect(originalGet("project")!.revision).toBe(board.revision);
    expect(originalGet("project")!.localTasks).toHaveLength(1);
  });

  it("scrubs unauthorized and late-revoked workspace links from reads and conflict recovery", async () => {
    const f = fixture();
    f.workspaces.push({ workspaceId: "mine", projectId: "project" });
    let board = snapshot(await f.create());
    board = snapshot(
      await f.request({
        op: "updateLocalTask",
        projectId: "project",
        expectedRevision: board.revision,
        taskId: board.localTasks![0]!.id,
        workspaceId: "mine",
      }),
    );
    vi.mocked(f.authority.assertWorkspace).mockImplementation(() => {
      throw new Error("workspace grant revoked");
    });
    expect(
      snapshot(await f.request({ op: "snapshot", projectId: "project", includeLocalTasks: true }))
        .localTasks![0]!.workspaceId,
    ).toBeNull();
    const conflict = await f.create("0", "stale");
    expect(conflict).toMatchObject({
      code: "WORKSPACE_BOARD_CONFLICT",
      snapshot: { localTasks: [{ workspaceId: null }] },
    });
    vi.mocked(f.authority.assertWorkspace).mockImplementation(() => {});
    vi.mocked(f.authority.assertCurrent!).mockImplementation((_projectId, workspaceId) => {
      if (workspaceId) throw new Error("revoked at final fence");
    });
    expect(
      snapshot(await f.request({ op: "snapshot", projectId: "project", includeLocalTasks: true }))
        .localTasks![0]!.workspaceId,
    ).toBeNull();
    expect(f.store.get("project")!.localTasks[0]!.workspaceId).toBe("mine");
  });

  it.each(["snapshot", "conflict"] as const)(
    "suppresses existing card notes moved during local-task link authorization (%s)",
    async (kind) => {
      const f = fixture();
      f.workspaces.push(
        { workspaceId: "card", projectId: "project" },
        { workspaceId: "linked", projectId: "project" },
      );
      let board = snapshot(
        await f.request({
          op: "setCard",
          projectId: "project",
          expectedRevision: "0",
          workspaceId: "card",
          columnId: "todo",
          progressComment: "Private card note",
        }),
      );
      board = snapshot(await f.create(board.revision));
      board = snapshot(
        await f.request({
          op: "updateLocalTask",
          projectId: "project",
          expectedRevision: board.revision,
          taskId: board.localTasks![0]!.id,
          workspaceId: "linked",
        }),
      );
      vi.mocked(f.authority.assertWorkspace).mockImplementation((workspaceId) => {
        if (workspaceId === "linked") f.workspaces[0]!.projectId = "other";
      });
      vi.mocked(f.authority.assertCurrent!).mockImplementation((_projectId, workspaceId) => {
        if (workspaceId && !hasProjectWorkspace(f.workspaces, workspaceId))
          throw new Error("moved");
      });
      const response =
        kind === "snapshot"
          ? await f.request({ op: "snapshot", projectId: "project", includeLocalTasks: true })
          : await f.create("0", "stale");
      expect(response).toMatchObject({
        snapshot: { cards: [], localTasks: [{ workspaceId: "linked" }] },
      });
      expect(JSON.stringify(response)).not.toContain("Private card note");
    },
  );

  it("links only an authorized existing workspace and keeps tasks when workspaces disappear", async () => {
    const f = fixture();
    f.workspaces.push(
      { workspaceId: "mine", projectId: "project" },
      { workspaceId: "foreign", projectId: "other" },
    );
    let board = snapshot(await f.create());
    const taskId = board.localTasks![0]!.id;
    for (const workspaceId of ["foreign", "missing"]) {
      expect(
        await f.request({
          op: "updateLocalTask",
          projectId: "project",
          expectedRevision: board.revision,
          taskId,
          workspaceId,
        }),
      ).toMatchObject({ code: "WORKSPACE_BOARD_DENIED" });
    }
    board = snapshot(
      await f.request({
        op: "updateLocalTask",
        projectId: "project",
        expectedRevision: board.revision,
        taskId,
        workspaceId: "mine",
      }),
    );
    expect(board.localTasks![0]!.workspaceId).toBe("mine");
    f.workspaces[0]!.archivedAt = timestamp;
    board = snapshot(
      await f.request({ op: "snapshot", projectId: "project", includeLocalTasks: true }),
    );
    expect(board.localTasks![0]).toMatchObject({
      id: taskId,
      workspaceId: null,
      description: "Offline work",
    });
    expect(f.store.get("project")!.localTasks[0]!.workspaceId).toBe("mine");
    board = snapshot(
      await f.request({
        op: "updateLocalTask",
        projectId: "project",
        expectedRevision: board.revision,
        taskId,
        workspaceId: null,
      }),
    );
    expect(board.localTasks![0]!.workspaceId).toBeNull();
    const removed = snapshot(
      await f.request({
        op: "deleteLocalTask",
        projectId: "project",
        expectedRevision: board.revision,
        taskId,
      }),
    );
    expect(removed.localTasks).toEqual([]);
    expect(f.workspaces).toHaveLength(2);
  });

  it("rejects workspace-link revocation during a directory await before committing", async () => {
    const f = fixture();
    f.workspaces.push({ workspaceId: "mine", projectId: "project" });
    const board = snapshot(await f.create());
    f.source.get.mockImplementation(async () => {
      f.deny();
      return f.workspaces[0]!;
    });
    expect(
      await f.request({
        op: "updateLocalTask",
        projectId: "project",
        expectedRevision: board.revision,
        taskId: board.localTasks![0]!.id,
        workspaceId: "mine",
      }),
    ).toMatchObject({ code: "WORKSPACE_BOARD_DENIED" });
    expect(f.store.get("project")!.localTasks[0]!.workspaceId).toBeNull();
    expect(f.store.get("project")!.revision).toBe(board.revision);
  });

  it("bounds shared host capacity and byte writes without losing saved planning data", async () => {
    const f = fixture();
    const base = {
      projectId: "project",
      revision: "capacity",
      columns: workspaceBoardDefaultColumns(),
      cards: [],
      localTasks: Array.from({ length: WORKSPACE_BOARD_MAX_CARDS }, (_, rank) =>
        storedTask(`task-${rank}`, "todo", rank),
      ),
      updatedAt: timestamp,
    };
    f.store.save(base);
    expect(await f.create("capacity")).toMatchObject({ code: "WORKSPACE_BOARD_INVALID" });
    f.workspaces.push({ workspaceId: "mine", projectId: "project" });
    expect(
      await f.request({
        op: "setCard",
        projectId: "project",
        expectedRevision: "capacity",
        workspaceId: "mine",
        columnId: "todo",
      }),
    ).toMatchObject({ code: "WORKSPACE_BOARD_INVALID" });
    const stateFile = path.join(f.home, "workspace-board/state.json");
    const before = readFileSync(stateFile, "utf8");
    expect(() =>
      f.store.save({ ...base, projectId: "other", localTasks: [storedTask("overflow")] }),
    ).toThrow(/limit/);
    expect(readFileSync(stateFile, "utf8")).toBe(before);
    const bounded = new WorkspaceBoardStore(f.home, {
      maxStateBytes: Buffer.byteLength(before, "utf8") + 10,
    });
    const oversizedTasks = base.localTasks.slice();
    oversizedTasks[0] = { ...oversizedTasks[0]!, description: "é".repeat(4000) };
    expect(() =>
      bounded.save({
        ...base,
        localTasks: oversizedTasks,
      }),
    ).toThrow(/too large/);
    expect(readFileSync(stateFile, "utf8")).toBe(before);
    expect(f.store.get("project")!.revision).toBe("capacity");
  });

  it("does not expose internal task references or overwrite corrupt local task storage", async () => {
    const f = fixture();
    await f.create();
    const loaded = f.store.get("project")!;
    loaded.localTasks[0]!.title = "Mutated reference";
    expect(f.store.get("project")!.localTasks[0]!.title).toBe("Local planning");
    const file = path.join(f.home, "workspace-board/state.json");
    const corrupt = JSON.stringify({
      version: 1,
      boards: [{ ...f.store.get("project"), localTasks: [{ ...storedTask("broken"), title: "" }] }],
    });
    writeFileSync(file, corrupt);
    expect(() => new WorkspaceBoardStore(f.home)).toThrow(/could not be read/);
    expect(readFileSync(file, "utf8")).toBe(corrupt);
  });

  it("validates nonexistent task/status edits without writing", async () => {
    const f = fixture();
    const board = snapshot(await f.create());
    expect(
      await f.request({
        op: "updateLocalTask",
        projectId: "project",
        expectedRevision: board.revision,
        taskId: "missing",
        title: "No",
      }),
    ).toMatchObject({ code: "WORKSPACE_BOARD_NOT_FOUND" });
    expect(
      await f.request({
        op: "deleteLocalTask",
        projectId: "project",
        expectedRevision: board.revision,
        taskId: "missing",
      }),
    ).toMatchObject({ code: "WORKSPACE_BOARD_NOT_FOUND" });
    expect(await f.create(board.revision, "No", "missing")).toMatchObject({
      code: "WORKSPACE_BOARD_INVALID",
    });
    expect(f.store.get("project")!.revision).toBe(board.revision);
  });
  it("redacts a pasted credential from a task description before it is persisted", async () => {
    const f = fixture();
    const secret = "sk-abcdefghijklmnopqrstuvwxyz0123";
    const created = snapshot(
      await f.request({
        op: "createLocalTask",
        projectId: "project",
        expectedRevision: "0",
        title: "Rotate key",
        columnId: "todo",
        description: `use ${secret} for staging`,
      }),
    );
    const task = created.localTasks[0]!;
    expect(task.description).not.toContain(secret);
    expect(task.description).toContain("[redacted]");
    expect(JSON.stringify(f.store.get("project"))).not.toContain(secret);
    const updated = snapshot(
      await f.request({
        op: "updateLocalTask",
        projectId: "project",
        expectedRevision: created.revision,
        taskId: task.id,
        description: `password: hunter2hunter2`,
      }),
    );
    expect(updated.localTasks[0]!.description).not.toContain("hunter2");
  });
  it("redacts a pasted credential from a task title on create and update", async () => {
    const f = fixture();
    const secret = "sk-abcdefghijklmnopqrstuvwxyz0123";
    const created = snapshot(await f.create("0", `Rotate ${secret}`));
    expect(created.localTasks[0]!.title).not.toContain(secret);
    expect(JSON.stringify(f.store.get("project"))).not.toContain(secret);
    const updated = snapshot(
      await f.request({
        op: "updateLocalTask",
        projectId: "project",
        expectedRevision: created.revision,
        taskId: created.localTasks[0]!.id,
        title: `Use ${secret} now`,
      }),
    );
    expect(updated.localTasks[0]!.title).not.toContain(secret);
    expect(JSON.stringify(f.store.get("project"))).not.toContain(secret);
  });
});
