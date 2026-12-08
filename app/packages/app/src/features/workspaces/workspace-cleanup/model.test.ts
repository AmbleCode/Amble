import { expect, test, vi } from "vitest";
import {
  WORKSPACE_CLEANUP_ERROR_CODES,
  WORKSPACE_CLEANUP_MAX_SELECTIONS,
  type WorkspaceCleanupCandidate,
  type WorkspaceCleanupRemovePayload,
  type WorkspaceCleanupScanPayload,
} from "@getpaseo/protocol/workspace-cleanup";
import type { WorkspaceCleanupBridge } from "./contracts.js";
import {
  WorkspaceCleanupModel,
  selectWorkspaceCleanupRows,
  workspaceCleanupRemoveSummary,
} from "./model.js";

function candidate(
  workspaceId: string,
  overrides: Partial<WorkspaceCleanupCandidate> = {},
): WorkspaceCleanupCandidate {
  return {
    workspaceId,
    projectId: "p1",
    projectName: "Shop",
    workspaceName: workspaceId,
    branch: `topic/${workspaceId}`,
    workspaceKind: "worktree",
    diskRemovable: true,
    tier: "ready",
    blockers: [],
    reviewNotices: [],
    reasons: ["inactive", "clean", "merged-review"],
    size: { status: "measured", bytes: 1024, bounded: false },
    git: { state: "clean", review: "merged", ahead: 0, behind: 0, checkedAt: null },
    agents: { running: 0, lastActivityAt: null },
    activity: { state: "known", activeTerminals: 0, setupRunning: false },
    lastActivityAt: null,
    idleDays: 40,
    createdAt: null,
    fingerprint: `f-${workspaceId}`,
    ...overrides,
  };
}

function scanPayload(candidates: WorkspaceCleanupCandidate[]): WorkspaceCleanupScanPayload {
  return {
    requestId: "r",
    status: "ready",
    scannedAt: "2026-10-20T12:00:00.000Z",
    candidates,
    errors: [],
    truncated: false,
    error: null,
  };
}

function emptyRemove(): WorkspaceCleanupRemovePayload {
  return {
    requestId: "r",
    scannedAt: "2026-10-20T12:00:00.000Z",
    results: [],
    summary: { removed: 0, failed: 0, unknown: 0 },
    cancelled: false,
  };
}

function bridgeWith(options: {
  scan?: WorkspaceCleanupBridge["scan"];
  remove?: WorkspaceCleanupBridge["remove"];
}): WorkspaceCleanupBridge & {
  scan: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
  cancel: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
} {
  let scan: ReturnType<typeof vi.fn>;
  if (!options.scan) {
    scan = vi.fn(async () => scanPayload([]));
  } else if (vi.isMockFunction(options.scan)) {
    scan = options.scan as ReturnType<typeof vi.fn>;
  } else {
    scan = vi.fn(options.scan);
  }
  let remove: ReturnType<typeof vi.fn>;
  if (!options.remove) {
    remove = vi.fn(async () => emptyRemove());
  } else if (vi.isMockFunction(options.remove)) {
    remove = options.remove as ReturnType<typeof vi.fn>;
  } else {
    remove = vi.fn(options.remove);
  }
  const cancel = vi.fn(async () => true);
  const dispose = vi.fn();
  return { scan, remove, cancel, dispose } as never;
}

test("caps the reviewed selection at fifty with a visible explanation", async () => {
  const rows = Array.from({ length: 55 }, (_, index) => candidate(`w-${index}`));
  const bridge = bridgeWith({ scan: async () => scanPayload(rows) });
  const model = new WorkspaceCleanupModel({ bridge });
  await model.refresh();
  model.selectAllVisible();
  expect(model.getState().selected).toHaveLength(WORKSPACE_CLEANUP_MAX_SELECTIONS);
  expect(model.getState().selectionNotice).toContain("50");
  model.toggleSelection("w-54");
  expect(model.getState().selected).toHaveLength(WORKSPACE_CLEANUP_MAX_SELECTIONS);
});

test("refresh keeps valid selection and drops rows that became protected", async () => {
  let rows = [candidate("w-a"), candidate("w-b")];
  const bridge = bridgeWith({ scan: async () => scanPayload(rows) });
  const model = new WorkspaceCleanupModel({ bridge });
  await model.refresh();
  model.toggleSelection("w-a");
  model.toggleSelection("w-b");

  rows = [candidate("w-a"), candidate("w-b", { tier: "protected", blockers: ["running-agent"] })];
  await model.refresh();
  expect(model.getState().selected).toEqual(["w-a"]);
  expect(model.getState().droppedSelectionCount).toBe(1);
  expect(selectWorkspaceCleanupRows(model.getState()).map((row) => row.workspaceId)).toEqual([
    "w-a",
    "w-b",
  ]);
});

test("a new computer or project rebinds the model but keeps search and sort drafts", async () => {
  const bridge = bridgeWith({ scan: async () => scanPayload([candidate("w-a")]) });
  const model = new WorkspaceCleanupModel({ bridge, projectId: "p1" });
  await model.refresh();
  model.toggleSelection("w-a");
  model.setQuery("billing");
  model.setSort("size");

  const nextBridge = bridgeWith({ scan: async () => scanPayload([]) });
  model.setScope({ bridge: nextBridge, projectId: "p2" });
  const state = model.getState();
  expect(state.selected).toEqual([]);
  expect(state.filters.query).toBe("billing");
  expect(state.filters.projectId).toBe("p2");
  expect(state.sort.key).toBe("size");
  expect(state.selectionNotice).toContain("Selection cleared");
});

test("removal progress and partial results are retained and unknown rows need refresh", async () => {
  const rows = [candidate("w-a"), candidate("w-b")];
  const bridge = bridgeWith({
    scan: async () => scanPayload(rows),
    remove: async (input, options) => {
      expect(input.selections).toEqual([
        { workspaceId: "w-a", fingerprint: "f-w-a" },
        { workspaceId: "w-b", fingerprint: "f-w-b" },
      ]);
      options?.onProgress?.({ workspaceId: "w-a", phase: "started" } as never);
      options?.onProgress?.({ workspaceId: "w-a", phase: "removed" } as never);
      options?.onProgress?.({ workspaceId: "w-b", phase: "started" } as never);
      options?.onProgress?.({ workspaceId: "w-b", phase: "failed" } as never);
      return {
        requestId: input.requestId,
        scannedAt: "2026-10-20T12:00:00.000Z",
        results: [
          {
            workspaceId: "w-a",
            status: "removed",
            code: null,
            message: "Workspace archived.",
            archivedAt: "2026-10-20T12:01:00.000Z",
            diskReclaimed: true,
            blockers: [],
          },
          {
            workspaceId: "w-b",
            status: "unknown",
            code: WORKSPACE_CLEANUP_ERROR_CODES.RESULT_UNKNOWN,
            message: "The host did not confirm.",
            archivedAt: null,
            diskReclaimed: false,
            blockers: [],
          },
        ],
        summary: { removed: 1, failed: 0, unknown: 1 },
        cancelled: false,
      };
    },
  });
  const model = new WorkspaceCleanupModel({ bridge });
  await model.refresh();
  model.toggleSelection("w-a");
  model.toggleSelection("w-b");
  model.openConfirm();
  await model.confirmRemove();

  const state = model.getState();
  expect(state.results?.map((result) => result.status)).toEqual(["removed", "unknown"]);
  expect(state.removeError).toContain("could not confirm");
  expect(state.operationId).toBeTruthy();
  expect(workspaceCleanupRemoveSummary(state.results ?? [])).toEqual({
    removed: 1,
    failed: 0,
    unknown: 1,
    reclaimedDirectories: 1,
  });

  // Unknown rows are not silently retried as failures.
  model.retryFailed();
  expect(model.getState().selected).toEqual([]);

  const scansBefore = bridge.scan.mock.calls.length;
  model.refreshAfterUnknown();
  await Promise.resolve();
  expect(model.getState().results).toBeNull();
  expect(model.getState().selected).toEqual([]);
  expect(bridge.scan.mock.calls.length).toBeGreaterThan(scansBefore);
});

test("a reconnect during removal retires the old bridge and fences its late reply", async () => {
  let resolveRemove!: (value: WorkspaceCleanupRemovePayload) => void;
  const firstBridge = bridgeWith({
    scan: async () => scanPayload([candidate("w-a")]),
    remove: async () =>
      await new Promise<WorkspaceCleanupRemovePayload>((resolve) => {
        resolveRemove = resolve;
      }),
  });
  const model = new WorkspaceCleanupModel({ bridge: firstBridge });
  await model.refresh();
  model.toggleSelection("w-a");
  model.openConfirm();
  const removal = model.confirmRemove();
  await Promise.resolve();

  const nextBridge = bridgeWith({ scan: async () => scanPayload([candidate("w-new")]) });
  model.setScope({ bridge: nextBridge, projectId: "p1" });
  expect(firstBridge.cancel).toHaveBeenCalledTimes(1);
  expect(model.getState().removing).toBe(false);
  expect(model.getState().removeError).toContain("may have archived");

  resolveRemove({
    requestId: "old",
    scannedAt: "2026-10-20T12:00:00.000Z",
    results: [],
    summary: { removed: 1, failed: 0, unknown: 0 },
    cancelled: false,
  });
  await removal;
  expect(model.getState().results).toBeNull();
  expect(model.getState().removeError).toContain("may have archived");

  await model.refresh();
  expect(model.getState().candidates.map((row) => row.workspaceId)).toEqual(["w-new"]);
  expect(firstBridge.scan).toHaveBeenCalledTimes(1);
  expect(nextBridge.scan).toHaveBeenCalled();
});

test("a stale scan reply cannot replace a newer selection of rows", async () => {
  let resolveFirst!: (payload: WorkspaceCleanupScanPayload) => void;
  const first = new Promise<WorkspaceCleanupScanPayload>((resolve) => {
    resolveFirst = resolve;
  });
  const bridge = bridgeWith({
    scan: vi
      .fn()
      .mockImplementationOnce(async () => first)
      .mockImplementationOnce(async () => scanPayload([candidate("w-new")])),
  });
  const model = new WorkspaceCleanupModel({ bridge });
  const initial = model.refresh();
  await Promise.resolve();
  await model.refresh();
  expect(model.getState().candidates.map((row) => row.workspaceId)).toEqual(["w-new"]);
  resolveFirst(scanPayload([candidate("w-old")]));
  await initial;
  expect(model.getState().candidates.map((row) => row.workspaceId)).toEqual(["w-new"]);
});

test("close cancels an in-flight scan and releases the bridge subscription", async () => {
  const pending = new Promise<WorkspaceCleanupScanPayload>(() => undefined);
  const bridge = bridgeWith({ scan: async () => pending });
  const model = new WorkspaceCleanupModel({ bridge });
  void model.refresh();
  await Promise.resolve();
  const requestId = bridge.scan.mock.calls[0]?.[0]?.requestId as string;
  model.close();
  expect(bridge.cancel).toHaveBeenCalledWith(requestId);
  expect(bridge.dispose).toHaveBeenCalledTimes(1);
});
