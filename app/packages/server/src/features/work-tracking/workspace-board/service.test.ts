import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type {
  WorkspaceBoardAction,
  WorkspaceBoardRequest,
  WorkspaceBoardResult,
} from "@getpaseo/protocol/workspace-board";
import {
  createWorkspaceBoardService,
  WorkspaceBoardStorageError,
  WorkspaceBoardStore,
  createInMemoryCardActivityPort,
  type WorkspaceBoardAuthority,
  type WorkspaceBoardCardActivityPort,
  type WorkspaceBoardWorkspace,
} from "./index.js";

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

function fixture(
  options: {
    cardActivity?: WorkspaceBoardCardActivityPort;
    cardActivityTimeoutMs?: number;
  } = {},
) {
  const home = mkdtempSync(path.join(tmpdir(), "amble-workspace-board-"));
  homes.push(home);
  const workspaces: WorkspaceBoardWorkspace[] = [
    { workspaceId: "alpha", projectId: "project-a" },
    { workspaceId: "beta", projectId: "project-a" },
    { workspaceId: "gamma", projectId: "project-b" },
  ];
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
    assertProject: vi.fn(),
    assertWorkspace: vi.fn(),
  };
  const service = createWorkspaceBoardService({
    hostHome: home,
    workspaces: source,
    ...(options.cardActivity ? { cardActivity: options.cardActivity } : {}),
    ...(options.cardActivityTimeoutMs
      ? { cardActivityTimeoutMs: options.cardActivityTimeoutMs }
      : {}),
    now: () => new Date("2026-10-20T12:00:00.000Z"),
  });
  let sequence = 0;
  async function request(action: WorkspaceBoardAction): Promise<WorkspaceBoardResult> {
    const input: WorkspaceBoardRequest = {
      type: "workspace_board_request",
      requestId: `request-${++sequence}`,
      action,
    };
    return service.handle(input, authority);
  }
  return {
    home,
    workspaces,
    source,
    service,
    authority,
    request,
    deny: () => {
      allowed = false;
    },
    allow: () => {
      allowed = true;
    },
    archive(workspaceId: string) {
      const workspace = workspaces.find((candidate) => candidate.workspaceId === workspaceId);
      if (workspace) workspace.archivedAt = "2026-10-20T12:00:00.000Z";
    },
  };
}

const revisionOf = (result: WorkspaceBoardResult): string => {
  if (result.kind === "error") throw new Error(result.message);
  return result.snapshot.revision;
};

describe("workspace board host owner", () => {
  it("redacts credentials from a progress comment before it is stored", async () => {
    const f = fixture();
    await f.request({ op: "snapshot", projectId: "project-a" });
    const result = await f.request({
      op: "setCard",
      projectId: "project-a",
      expectedRevision: "0",
      workspaceId: "alpha",
      columnId: "in-progress",
      progressComment: "use password=hunter22 for the db",
    });
    expect(JSON.stringify(result)).not.toContain("hunter22");
  });
  it("starts from default columns, persists user state and keeps a revision", async () => {
    const f = fixture();
    const first = await f.request({ op: "snapshot", projectId: "project-a" });
    expect(first).toMatchObject({
      kind: "snapshot",
      snapshot: {
        projectId: "project-a",
        revision: "0",
        columns: [
          { id: "todo", name: "Todo" },
          { id: "in-progress", name: "In progress" },
          { id: "in-review", name: "In review" },
          { id: "completed", name: "Done" },
        ],
        cards: [],
      },
    });
    const updated = await f.request({
      op: "setCard",
      projectId: "project-a",
      expectedRevision: "0",
      workspaceId: "alpha",
      columnId: "in-progress",
      progressComment: "Waiting on review",
    });
    expect(updated).toMatchObject({
      kind: "updated",
      snapshot: {
        cards: [
          {
            workspaceId: "alpha",
            columnId: "in-progress",
            progressComment: "Waiting on review",
          },
        ],
      },
    });
    const revision = revisionOf(updated);
    const reopened = createWorkspaceBoardService({
      hostHome: f.home,
      workspaces: f.source,
      now: () => new Date("2026-10-20T12:00:00.000Z"),
    });
    const loaded = await reopened.handle(
      {
        type: "workspace_board_request",
        requestId: "reopen",
        action: { op: "snapshot", projectId: "project-a" },
      },
      f.authority,
    );
    expect(loaded).toMatchObject({
      kind: "snapshot",
      snapshot: { revision, cards: [{ workspaceId: "alpha" }] },
    });
  });

  it("allows a real user-authored Unassigned status without colliding with the synthetic lane", async () => {
    const f = fixture();
    const added = await f.request({
      op: "addColumn",
      projectId: "project-a",
      expectedRevision: "0",
      name: "Unassigned",
    });
    const custom =
      added.kind === "updated"
        ? added.snapshot.columns.find((column) => column.name === "Unassigned")
        : undefined;
    expect(custom?.id).toBe("unassigned");
    const placed = await f.request({
      op: "setCard",
      projectId: "project-a",
      expectedRevision: revisionOf(added),
      workspaceId: "alpha",
      columnId: custom!.id,
    });
    expect(placed).toMatchObject({
      kind: "updated",
      snapshot: { cards: [{ workspaceId: "alpha", columnId: "unassigned" }] },
    });
    const cleared = await f.request({
      op: "setCard",
      projectId: "project-a",
      expectedRevision: revisionOf(placed),
      workspaceId: "alpha",
      columnId: null,
    });
    expect(cleared).toMatchObject({
      kind: "updated",
      snapshot: { cards: [{ workspaceId: "alpha", columnId: null }] },
    });
  });

  it("keeps an unassigned card's progress note when status is cleared", async () => {
    const f = fixture();
    const placed = await f.request({
      op: "setCard",
      projectId: "project-a",
      expectedRevision: "0",
      workspaceId: "alpha",
      columnId: "todo",
      progressComment: "Keep this note",
    });
    const cleared = await f.request({
      op: "setCard",
      projectId: "project-a",
      expectedRevision: revisionOf(placed),
      workspaceId: "alpha",
      columnId: null,
    });
    expect(cleared).toMatchObject({
      kind: "updated",
      snapshot: {
        cards: [
          {
            workspaceId: "alpha",
            columnId: null,
            progressComment: "Keep this note",
          },
        ],
      },
    });
  });

  it("denies viewers before parsing and isolates project membership", async () => {
    const f = fixture();
    f.deny();
    expect(await f.service.handle({ malformed: true }, f.authority)).toMatchObject({
      kind: "error",
      code: "WORKSPACE_BOARD_DENIED",
    });
    expect(f.source.listProject).not.toHaveBeenCalled();
    f.allow();
    expect(
      await f.request({
        op: "setCard",
        projectId: "project-a",
        expectedRevision: "0",
        workspaceId: "gamma",
        columnId: "todo",
      }),
    ).toMatchObject({ kind: "error", code: "WORKSPACE_BOARD_NOT_FOUND" });
    expect(await f.request({ op: "snapshot", projectId: "project-b" })).toMatchObject({
      kind: "snapshot",
      snapshot: { cards: [] },
    });
  });

  it("rejects stale revisions and keeps one winner under concurrent moves", async () => {
    const f = fixture();
    const [left, right] = await Promise.all([
      f.request({
        op: "setCard",
        projectId: "project-a",
        expectedRevision: "0",
        workspaceId: "alpha",
        columnId: "todo",
      }),
      f.request({
        op: "setCard",
        projectId: "project-a",
        expectedRevision: "0",
        workspaceId: "beta",
        columnId: "todo",
      }),
    ]);
    const results = [left, right];
    expect(results.filter((result) => result.kind === "updated")).toHaveLength(1);
    const conflict = results.find((result) => result.kind === "error");
    expect(conflict).toMatchObject({
      kind: "error",
      code: "WORKSPACE_BOARD_CONFLICT",
      snapshot: { revision: expect.any(String) },
    });
  });

  it("adds, renames, reorders and guards column deletion with explicit reassignment", async () => {
    const f = fixture();
    const added = await f.request({
      op: "addColumn",
      projectId: "project-a",
      expectedRevision: "0",
      name: "Blocked",
    });
    expect(added).toMatchObject({ kind: "updated", snapshot: { columns: expect.any(Array) } });
    const revision = revisionOf(added);
    const columns = added.kind === "updated" ? added.snapshot.columns : [];
    const blocked = columns.find((column) => column.name === "Blocked")!;
    expect(
      await f.request({
        op: "addColumn",
        projectId: "project-a",
        expectedRevision: revision,
        name: " blocked ",
      }),
    ).toMatchObject({ code: "WORKSPACE_BOARD_INVALID" });

    const renamed = await f.request({
      op: "renameColumn",
      projectId: "project-a",
      expectedRevision: revision,
      columnId: blocked.id,
      name: "Waiting",
    });
    expect(renamed).toMatchObject({ kind: "updated" });
    const afterRename = revisionOf(renamed);
    const moved = await f.request({
      op: "moveColumn",
      projectId: "project-a",
      expectedRevision: afterRename,
      columnId: blocked.id,
      toIndex: 0,
    });
    expect(moved).toMatchObject({ kind: "updated" });
    const movedColumns = moved.kind === "updated" ? moved.snapshot.columns : [];
    expect(movedColumns[0]?.name).toBe("Waiting");

    const placed = await f.request({
      op: "setCard",
      projectId: "project-a",
      expectedRevision: revisionOf(moved),
      workspaceId: "alpha",
      columnId: blocked.id,
    });
    expect(
      await f.request({
        op: "deleteColumn",
        projectId: "project-a",
        expectedRevision: revisionOf(placed),
        columnId: blocked.id,
      }),
    ).toMatchObject({ kind: "error", code: "WORKSPACE_BOARD_COLUMN_IN_USE" });
    const deleted = await f.request({
      op: "deleteColumn",
      projectId: "project-a",
      expectedRevision: revisionOf(placed),
      columnId: blocked.id,
      reassignTo: "todo",
    });
    expect(deleted).toMatchObject({ kind: "updated", reassigned: 1 });
    expect(
      deleted.kind === "updated"
        ? deleted.snapshot.cards.find((card) => card.workspaceId === "alpha")?.columnId
        : null,
    ).toBe("todo");
  });

  it("rejects an oversized write before disk or memory replacement", async () => {
    const f = fixture();
    await f.request({
      op: "setCard",
      projectId: "project-a",
      expectedRevision: "0",
      workspaceId: "alpha",
      columnId: "todo",
    });
    const store = new WorkspaceBoardStore(f.home, { maxStateBytes: 4_096 });
    const board = store.get("project-a")!;
    expect(board.cards).toHaveLength(1);
    const oversizedCards = Array.from({ length: 12 }, (_, index) => ({
      workspaceId: `workspace-${index}`,
      columnId: "todo" as const,
      rank: index,
      progressComment: "x".repeat(500),
      updatedAt: "2026-10-20T12:00:00.000Z",
    }));
    expect(() =>
      store.save({
        ...board,
        revision: "oversized",
        cards: oversizedCards,
      }),
    ).toThrow(WorkspaceBoardStorageError);
    expect(store.get("project-a")?.revision).toBe(board.revision);
    expect(new WorkspaceBoardStore(f.home).get("project-a")?.revision).toBe(board.revision);
  });

  it("does not persist when current authority is queued away immediately before commit", async () => {
    const f = fixture();
    let calls = 0;
    f.authority.assertCurrent = vi.fn(() => {
      calls += 1;
      if (calls >= 4) throw new Error("project grant removed");
    });
    expect(
      await f.request({
        op: "setCard",
        projectId: "project-a",
        expectedRevision: "0",
        workspaceId: "alpha",
        columnId: "todo",
      }),
    ).toMatchObject({ kind: "error", code: "WORKSPACE_BOARD_DENIED" });
    expect(f.authority.assertCurrent).toHaveBeenCalled();
    f.authority.assertCurrent = undefined;
    expect(await f.request({ op: "snapshot", projectId: "project-a" })).toMatchObject({
      kind: "snapshot",
      snapshot: { revision: "0", cards: [] },
    });
  });

  it("suppresses data after revocation during a snapshot read and excludes archived workspaces", async () => {
    const f = fixture();
    const projectWorkspaces = f.workspaces.filter(
      (workspace) => workspace.projectId === "project-a",
    );
    f.source.listProject.mockImplementationOnce(async () => {
      f.deny();
      return projectWorkspaces;
    });
    expect(await f.request({ op: "snapshot", projectId: "project-a" })).toMatchObject({
      code: "WORKSPACE_BOARD_DENIED",
    });
    f.allow();
    const placed = await f.request({
      op: "setCard",
      projectId: "project-a",
      expectedRevision: "0",
      workspaceId: "alpha",
      columnId: "todo",
    });
    f.archive("alpha");
    expect(await f.request({ op: "snapshot", projectId: "project-a" })).toMatchObject({
      kind: "snapshot",
      snapshot: { cards: [] },
    });
    expect(
      await f.request({
        op: "setCard",
        projectId: "project-a",
        expectedRevision: revisionOf(placed),
        workspaceId: "alpha",
        columnId: "todo",
      }),
    ).toMatchObject({ code: "WORKSPACE_BOARD_NOT_FOUND" });
  });
});

describe("workspace board card activity", () => {
  const place = (f: ReturnType<typeof fixture>, workspaceId: string, revision: string) =>
    f.request({
      op: "setCard",
      projectId: "project-a",
      expectedRevision: revision,
      workspaceId,
      columnId: "todo",
    });

  it("returns activity only for opt-in requests and never stores it", async () => {
    const port = createInMemoryCardActivityPort({
      alpha: {
        diff: { added: 12, removed: 3, files: 2, comparisonBranch: "main" },
        pullRequest: { number: 7, state: "draft", checks: "pending" },
        agent: { present: true, status: "running", lastMessage: "Fixing tests" },
      },
    });
    const f = fixture({ cardActivity: port });
    expect(f.service.cardActivityAvailable).toBe(true);
    const placed = await place(f, "alpha", "0");
    const plain = await f.request({ op: "snapshot", projectId: "project-a" });
    expect(plain).toMatchObject({ kind: "snapshot" });
    if (plain.kind !== "snapshot") throw new Error("snapshot expected");
    expect(plain.snapshot.cardActivity).toBeUndefined();
    expect(port.reads).toEqual([]);
    const live = await f.request({
      op: "snapshot",
      projectId: "project-a",
      includeCardActivity: true,
    });
    if (live.kind !== "snapshot") throw new Error("snapshot expected");
    expect(live.snapshot.cardActivity).toEqual([
      {
        workspaceId: "alpha",
        state: "available",
        diff: { added: 12, removed: 3, files: 2, comparisonBranch: "main" },
        pullRequest: { number: 7, state: "draft", checks: "pending" },
        agent: { present: true, status: "running", lastMessage: "Fixing tests" },
      },
    ]);
    // Stored board state is untouched.
    const after = await f.request({ op: "snapshot", projectId: "project-a" });
    expect(revisionOf(after)).toBe(revisionOf(placed));
    if (after.kind !== "snapshot") throw new Error("snapshot expected");
    expect(after.snapshot.cards[0]).not.toHaveProperty("diff");
  });

  it("marks only the failing, malformed or slow card unavailable", async () => {
    const slow: WorkspaceBoardCardActivityPort = {
      read: ({ workspaceId, signal }) => {
        if (workspaceId === "beta") {
          return new Promise((resolve) => signal.addEventListener("abort", () => resolve(null)));
        }
        if (workspaceId === "alpha") return Promise.reject(new Error("git exploded"));
        return Promise.resolve({ diff: { added: -1, removed: 0 } });
      },
    };
    const f = fixture({ cardActivity: slow, cardActivityTimeoutMs: 20 });
    f.workspaces.push({ workspaceId: "delta", projectId: "project-a" });
    let revision = "0";
    for (const id of ["alpha", "beta", "delta"]) {
      revision = revisionOf(await place(f, id, revision));
    }
    const live = await f.request({
      op: "snapshot",
      projectId: "project-a",
      includeCardActivity: true,
    });
    if (live.kind !== "snapshot") throw new Error("snapshot expected");
    expect(live.snapshot.cards).toHaveLength(3);
    expect(live.snapshot.cardActivity?.map((entry) => [entry.workspaceId, entry.state])).toEqual([
      ["alpha", "unavailable"],
      ["beta", "unavailable"],
      ["delta", "unavailable"],
    ]);
    expect(live.snapshot.cardActivity?.every((entry) => !entry.diff && !entry.agent)).toBe(true);
    const unchanged = await f.request({ op: "snapshot", projectId: "project-a" });
    expect(revisionOf(unchanged)).toBe(revision);
  });

  it("ignores the flag without a port and keeps mutation responses current", async () => {
    const bare = fixture();
    expect(bare.service.cardActivityAvailable).toBe(false);
    const result = await bare.request({
      op: "snapshot",
      projectId: "project-a",
      includeCardActivity: true,
    });
    if (result.kind !== "snapshot") throw new Error("snapshot expected");
    expect(result.snapshot.cardActivity).toBeUndefined();

    const f = fixture({
      cardActivity: createInMemoryCardActivityPort({ alpha: { agent: { present: false } } }),
    });
    const moved = await f.request({
      op: "setCard",
      projectId: "project-a",
      expectedRevision: "0",
      workspaceId: "alpha",
      columnId: "todo",
      includeCardActivity: true,
    });
    if (moved.kind !== "updated") throw new Error("updated expected");
    expect(moved.snapshot.cardActivity).toEqual([
      { workspaceId: "alpha", state: "available", agent: { present: false } },
    ]);
  });
});
