import { expect, test, vi } from "vitest";
import {
  WORKSPACE_CLEANUP_ERROR_CODES,
  WorkspaceCleanupScanResponseSchema,
  type WorkspaceCleanupOutboundMessage,
} from "@getpaseo/protocol/workspace-cleanup";
import {
  WorkspaceCleanupCancelledError,
  WorkspaceCleanupDeniedError,
  WorkspaceCleanupInvalidSelectionError,
} from "./errors.js";
import type { WorkspaceCleanupRemoveOutcome, WorkspaceCleanupService } from "./service.js";
import type { WorkspaceCleanupScanResult } from "./scan.js";
import { WorkspaceCleanupSession, type WorkspaceCleanupRpcError } from "./session.js";
import { testLogger } from "./test-support.js";
import type { WorkspaceCleanupRemoveOptions, WorkspaceCleanupScanOptions } from "./types.js";

const scannedAt = "2026-10-20T12:00:00.000Z";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function emptyScan(): WorkspaceCleanupScanResult {
  return { status: "ready" as const, scannedAt, candidates: [], errors: [], truncated: false };
}

function emptyRemove(): WorkspaceCleanupRemoveOutcome {
  return {
    scannedAt,
    results: [],
    summary: { removed: 0, failed: 0, unknown: 0 },
    cancelled: false,
  };
}

function harness(permissions = { canScan: true, canRemove: true }) {
  const scan = vi.fn(async (_options?: WorkspaceCleanupScanOptions) => emptyScan());
  const remove = vi.fn(async (_options: WorkspaceCleanupRemoveOptions) => emptyRemove());
  const dispose = vi.fn();
  const service = { scan, remove, dispose } as unknown as WorkspaceCleanupService;
  const emitted: Array<WorkspaceCleanupOutboundMessage | WorkspaceCleanupRpcError> = [];
  const session = new WorkspaceCleanupSession({
    host: { emit: (message) => emitted.push(message) },
    logger: testLogger(),
    authorization: {
      canScan: () => permissions.canScan,
      canRemove: () => permissions.canRemove,
    },
    service,
  });
  return { session, scan, remove, dispose, emitted };
}

const scanRequest = {
  type: "workspace.cleanup.scan.request" as const,
  requestId: "scan-1",
  projectIds: ["p1"],
};

const removeRequest = {
  type: "workspace.cleanup.remove.request" as const,
  requestId: "remove-1",
  confirm: true as const,
  selections: [{ workspaceId: "w-a", fingerprint: "f1" }],
};

test("denies scanning and removal before the service is reached", async () => {
  const noScan = harness({ canScan: false, canRemove: true });
  await noScan.session.handleScanRequest(scanRequest);
  expect(noScan.scan).not.toHaveBeenCalled();
  expect(noScan.emitted[0]).toEqual(
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({ code: WORKSPACE_CLEANUP_ERROR_CODES.DENIED }),
    }),
  );

  const noRemove = harness({ canScan: true, canRemove: false });
  await noRemove.session.handleRemoveRequest(removeRequest);
  expect(noRemove.remove).not.toHaveBeenCalled();
  expect(noRemove.emitted[0]).toEqual(
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({ code: WORKSPACE_CLEANUP_ERROR_CODES.DENIED }),
    }),
  );
});

test("rejects an invalid scan before authorization or scanning", async () => {
  const h = harness();
  await h.session.handleScanRequest({ ...scanRequest, projectIds: [] });
  expect(h.scan).not.toHaveBeenCalled();
  expect(h.emitted[0]).toEqual(
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({ code: WORKSPACE_CLEANUP_ERROR_CODES.INVALID_REQUEST }),
    }),
  );
});

test("authorization is decided before a malformed body is parsed", async () => {
  const viewer = harness({ canScan: false, canRemove: false });
  await viewer.session.handleScanRequest({
    type: "workspace.cleanup.scan.request",
    requestId: "viewer-scan",
    projectIds: "not-an-array",
    path: "/home/person/private",
  });
  await viewer.session.handleRemoveRequest({
    type: "workspace.cleanup.remove.request",
    requestId: "viewer-remove",
    confirm: "yes",
    selections: "not-an-array",
  });
  expect(viewer.scan).not.toHaveBeenCalled();
  expect(viewer.remove).not.toHaveBeenCalled();
  expect(viewer.emitted).toHaveLength(2);
  for (const message of viewer.emitted) {
    expect(message).toEqual(
      expect.objectContaining({
        type: "rpc_error",
        payload: expect.objectContaining({ code: WORKSPACE_CLEANUP_ERROR_CODES.DENIED }),
      }),
    );
    expect(JSON.stringify(message)).not.toContain("person");
  }
});

test("emits bounded scan progress and a parsed response", async () => {
  const h = harness();
  h.scan.mockImplementationOnce(async (options) => {
    options?.onProgress?.({ scanned: 1, total: 2 });
    options?.onProgress?.({ scanned: 2, total: 2 });
    return emptyScan();
  });
  await h.session.handleScanRequest(scanRequest);
  expect(h.emitted.map((message) => message.type)).toEqual([
    "workspace.cleanup.scan.progress",
    "workspace.cleanup.scan.progress",
    "workspace.cleanup.scan.response",
  ]);
  const response = h.emitted[2] as WorkspaceCleanupOutboundMessage;
  expect(() => WorkspaceCleanupScanResponseSchema.parse(response)).not.toThrow();
});

test("one scan at a time and cancellation aborts the active signal", async () => {
  const h = harness();
  let signal: AbortSignal | undefined;
  h.scan.mockImplementationOnce(
    async (options) =>
      await new Promise<ReturnType<typeof emptyScan>>((_resolve, reject) => {
        signal = options?.signal;
        options?.signal?.addEventListener(
          "abort",
          () => reject(new WorkspaceCleanupCancelledError()),
          { once: true },
        );
      }),
  );
  const first = h.session.handleScanRequest(scanRequest);
  await Promise.resolve();
  await h.session.handleScanRequest({ ...scanRequest, requestId: "scan-2" });
  expect(h.emitted.at(-1)).toEqual(
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({ code: WORKSPACE_CLEANUP_ERROR_CODES.BUSY }),
    }),
  );

  await h.session.handleCancelRequest({
    type: "workspace.cleanup.cancel.request",
    requestId: "cancel-1",
    targetRequestId: "scan-1",
  });
  expect(signal?.aborted).toBe(true);
  expect(h.emitted.at(-1)).toEqual(
    expect.objectContaining({
      type: "workspace.cleanup.cancel.response",
      payload: { requestId: "cancel-1", targetRequestId: "scan-1", cancelled: true },
    }),
  );

  await first;
  expect(h.emitted.at(-1)).toEqual(
    expect.objectContaining({
      type: "workspace.cleanup.scan.response",
      payload: expect.objectContaining({
        status: "partial",
        error: expect.objectContaining({
          code: WORKSPACE_CLEANUP_ERROR_CODES.CANCELLED,
        }),
      }),
    }),
  );
});

test("disposal aborts and suppresses late replies", async () => {
  const h = harness();
  const gate = deferred<ReturnType<typeof emptyScan>>();
  let signal: AbortSignal | undefined;
  h.scan.mockImplementationOnce(async (options) => {
    signal = options?.signal;
    return gate.promise;
  });
  const first = h.session.handleScanRequest(scanRequest);
  await Promise.resolve();
  h.session.dispose();
  expect(signal?.aborted).toBe(true);
  gate.resolve(emptyScan());
  await first;
  expect(h.emitted).toEqual([]);
  await h.session.handleScanRequest({ ...scanRequest, requestId: "after-dispose" });
  expect(h.scan).toHaveBeenCalledTimes(1);
  expect(h.dispose).toHaveBeenCalled();
});

test("cancel keeps the correlated final partial removal response", async () => {
  const h = harness();
  let resolveRemove!: (value: Awaited<ReturnType<WorkspaceCleanupService["remove"]>>) => void;
  let capturedSignal: AbortSignal | undefined;
  h.remove.mockImplementationOnce(
    async (options) =>
      await new Promise<Awaited<ReturnType<WorkspaceCleanupService["remove"]>>>((resolve) => {
        capturedSignal = options?.signal;
        resolveRemove = resolve;
      }),
  );
  const first = h.session.handleRemoveRequest({
    ...removeRequest,
    selections: [
      { workspaceId: "w-a", fingerprint: "f1" },
      { workspaceId: "w-b", fingerprint: "f2" },
    ],
  });
  await Promise.resolve();
  await h.session.handleCancelRequest({
    type: "workspace.cleanup.cancel.request",
    requestId: "cancel-remove",
    targetRequestId: "remove-1",
  });
  expect(capturedSignal?.aborted).toBe(true);
  resolveRemove({
    scannedAt,
    results: [
      {
        workspaceId: "w-a",
        status: "removed",
        code: null,
        message: "Workspace archived.",
        archivedAt: scannedAt,
        diskReclaimed: true,
        blockers: [],
      },
      {
        workspaceId: "w-b",
        status: "failed",
        code: WORKSPACE_CLEANUP_ERROR_CODES.CANCELLED,
        message: "Removal was cancelled before it reached this workspace.",
        archivedAt: null,
        diskReclaimed: false,
        blockers: [],
      },
    ],
    summary: { removed: 1, failed: 1, unknown: 0 },
    cancelled: true,
  });
  await first;
  expect(h.emitted.at(-1)).toEqual(
    expect.objectContaining({
      type: "workspace.cleanup.remove.response",
      payload: expect.objectContaining({
        cancelled: true,
        summary: { removed: 1, failed: 1, unknown: 0 },
        results: expect.arrayContaining([
          expect.objectContaining({ workspaceId: "w-a", status: "removed" }),
          expect.objectContaining({ workspaceId: "w-b", status: "failed" }),
        ]),
      }),
    }),
  );
});
test("emits removal progress and a partial result", async () => {
  const h = harness();
  h.remove.mockImplementationOnce(async (options) => {
    options?.onProgress?.({ workspaceId: "w-a", phase: "started" });
    options?.onProgress?.({
      workspaceId: "w-a",
      phase: "failed",
      code: "WORKSPACE_CLEANUP_PROTECTED",
    });
    return {
      scannedAt,
      results: [
        {
          workspaceId: "w-a",
          status: "failed",
          code: WORKSPACE_CLEANUP_ERROR_CODES.PROTECTED,
          message: "This workspace is protected and was not removed.",
          archivedAt: null,
          diskReclaimed: false,
          blockers: ["running-agent"],
        },
      ],
      summary: { removed: 0, failed: 1, unknown: 0 },
      cancelled: false,
    };
  });
  await h.session.handleRemoveRequest(removeRequest);
  expect(h.emitted.map((message) => message.type)).toEqual([
    "workspace.cleanup.progress",
    "workspace.cleanup.progress",
    "workspace.cleanup.remove.response",
  ]);
});

test("maps a conflicting selection to an invalid request", async () => {
  const h = harness();
  h.remove.mockRejectedValueOnce(new WorkspaceCleanupInvalidSelectionError("conflict"));
  await h.session.handleRemoveRequest(removeRequest);
  expect(h.emitted.at(-1)).toEqual(
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({ code: WORKSPACE_CLEANUP_ERROR_CODES.INVALID_REQUEST }),
    }),
  );
});

test("does not forward a raw scan error", async () => {
  const h = harness();
  h.scan.mockRejectedValueOnce(new Error("EACCES /home/person/private"));
  await h.session.handleScanRequest(scanRequest);
  const message = h.emitted.at(-1);
  expect(message).toEqual(
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({ code: WORKSPACE_CLEANUP_ERROR_CODES.FAILED }),
    }),
  );
  expect(JSON.stringify(message)).not.toContain("person");
});

test("serializes through the outgoing schema so a stray path is never emitted", async () => {
  const h = harness();
  h.scan.mockResolvedValueOnce({
    status: "ready",
    scannedAt,
    candidates: [
      {
        workspaceId: "w-a",
        projectId: "p1",
        projectName: "Shop",
        workspaceName: "Billing",
        branch: "topic/a",
        workspaceKind: "worktree",
        diskRemovable: true,
        tier: "ready",
        blockers: [],
        reviewNotices: [],
        reasons: ["inactive"],
        size: { status: "measured", bytes: 10, bounded: false },
        git: { state: "clean", review: "merged", ahead: 0, behind: 0, checkedAt: scannedAt },
        agents: { running: 0, lastActivityAt: null },
        lastActivityAt: null,
        idleDays: 40,
        createdAt: null,
        fingerprint: "f1",
        path: "/home/person/private",
      },
    ],
    errors: [],
    truncated: false,
  } as never);
  await h.session.handleScanRequest(scanRequest);
  expect(h.emitted.at(-1)).toEqual(
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({ code: WORKSPACE_CLEANUP_ERROR_CODES.FAILED }),
    }),
  );
  expect(JSON.stringify(h.emitted)).not.toContain("person");
});

test("a scan revoked while in flight is denied, not reported as a generic failure", async () => {
  const h = harness();
  h.scan.mockRejectedValueOnce(new WorkspaceCleanupDeniedError());
  await h.session.handleScanRequest(scanRequest);
  expect(h.emitted.at(-1)).toEqual(
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({ code: WORKSPACE_CLEANUP_ERROR_CODES.DENIED }),
    }),
  );
});
