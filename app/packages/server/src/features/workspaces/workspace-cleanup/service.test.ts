import { createHash } from "node:crypto";
import { expect, test, vi } from "vitest";
import { WORKSPACE_CLEANUP_ERROR_CODES } from "@getpaseo/protocol/workspace-cleanup";
import { WorkspaceCleanupInvalidSelectionError } from "./errors.js";
import { WorkspaceCleanupService } from "./service.js";
import { testLogger } from "./test-support.js";
import type {
  CleanupAgentEvidence,
  CleanupGitEvidence,
  CleanupWorkspaceRecord,
  WorkspaceCleanupArchiveRequest,
  WorkspaceCleanupArchiveOutcome,
  WorkspaceCleanupScanDependencies,
} from "./types.js";

function headOid(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

const NOW = Date.parse("2026-10-20T12:00:00.000Z");
const IDLE = "2026-09-01T10:00:00.000Z";

interface Harness {
  service: WorkspaceCleanupService;
  archive: ReturnType<typeof vi.fn>;
  workspaces: CleanupWorkspaceRecord[];
  agents: CleanupAgentEvidence[];
  git: Map<string, CleanupGitEvidence>;
  grants: { canScan: boolean; canRemove: boolean };
}

function workspace(workspaceId: string, name: string, branch: string): CleanupWorkspaceRecord {
  return {
    workspaceId,
    projectId: "p1",
    cwd: `/fixture/${workspaceId}`,
    kind: "worktree",
    name,
    branch,
    createdAt: "2026-08-01T10:00:00.000Z",
    updatedAt: IDLE,
    archivedAt: null,
    pinnedAt: null,
    isPaseoOwnedWorktree: true,
  };
}

function cleanGit(overrides: Partial<CleanupGitEvidence> = {}): CleanupGitEvidence {
  return {
    state: "clean",
    review: "merged",
    ahead: 0,
    behind: 0,
    checkedAt: "2026-10-20T11:00:00.000Z",
    headOid: headOid("a"),
    checkoutIdentity: "checkout-a",
    mergedIntoBase: true,
    ...overrides,
  };
}

function harness(
  archiveImplementation: (
    request: WorkspaceCleanupArchiveRequest,
  ) => Promise<WorkspaceCleanupArchiveOutcome> = async () => ({
    status: "archived",
    archivedAt: "2026-10-20T12:01:00.000Z",
    diskReclaimed: true,
  }),
  onRead?: (workspaceId: string) => void,
): Harness {
  const workspaces = [
    workspace("w-a", "Billing retry", "topic/a"),
    workspace("w-b", "Search polish", "topic/b"),
  ];
  const agents: CleanupAgentEvidence[] = workspaces.map((entry) => ({
    workspaceId: entry.workspaceId,
    running: 0,
    lastActivityAt: IDLE,
  }));
  const git = new Map<string, CleanupGitEvidence>(
    workspaces.map((entry) => [entry.workspaceId, cleanGit()]),
  );
  const dependencies: WorkspaceCleanupScanDependencies = {
    listProjects: async () => [
      { projectId: "p1", name: "Shop", rootPath: "/fixture", archivedAt: null },
    ],
    listWorkspaces: async () => workspaces,
    listAgentEvidence: async () => agents,
    listWorkspaceActivity: async () =>
      workspaces.map((entry) => ({
        workspaceId: entry.workspaceId,
        activeTerminals: 0,
        setupRunning: false,
      })),
    readGitEvidence: async (record) => {
      onRead?.(record.workspaceId);
      return git.get(record.workspaceId) ?? cleanGit();
    },
    measureSize: async () => ({ status: "measured", bytes: 1024, bounded: false }),
    now: () => NOW,
  };
  const archive = vi.fn(archiveImplementation);
  const grants = { canScan: true, canRemove: true };
  const service = new WorkspaceCleanupService({
    dependencies,
    archive: { archive },
    logger: testLogger(),
    authorization: {
      canScan: () => grants.canScan,
      canRemove: () => grants.canRemove,
    },
    now: () => NOW,
  });
  return { service, archive, workspaces, agents, git, grants };
}

async function reviewed(h: Harness) {
  const scan = await h.service.scan({ projectIds: ["p1"] });
  return scan.candidates.map((candidate) => ({
    workspaceId: candidate.workspaceId,
    fingerprint: candidate.fingerprint,
  }));
}

test("archives exactly the reviewed selection through the injected owner", async () => {
  const h = harness();
  const selections = await reviewed(h);
  const outcome = await h.service.remove({ requestId: "r1", selections });

  expect(outcome.summary).toEqual({ removed: 2, failed: 0, unknown: 0 });
  expect(outcome.results.every((entry) => entry.status === "removed")).toBe(true);
  expect(outcome.results.every((entry) => entry.diskReclaimed)).toBe(true);
  expect(h.archive).toHaveBeenCalledTimes(2);
  expect(h.archive.mock.calls[0]?.[0]).toEqual(
    expect.objectContaining({
      workspaceId: "w-a",
      projectId: "p1",
      fingerprint: selections[0]?.fingerprint,
    }),
  );
});

test("a running row is refused without blocking the unaffected selection row", async () => {
  const h = harness();
  const selections = await reviewed(h);
  h.agents[0]!.running = 1;

  const outcome = await h.service.remove({ requestId: "r2", selections });
  expect(outcome.results[0]).toEqual(
    expect.objectContaining({
      status: "failed",
      code: WORKSPACE_CLEANUP_ERROR_CODES.PROTECTED,
      blockers: ["running-agent"],
    }),
  );
  expect(outcome.results[1]).toEqual(expect.objectContaining({ status: "removed" }));
  expect(h.archive).toHaveBeenCalledTimes(1);
  expect(h.archive.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ workspaceId: "w-b" }));
});

test("the canonical owner's own inactive-agent timestamp change does not stale review", async () => {
  const h = harness();
  const selections = await reviewed(h);
  // The canonical owner archives inactive agents before the record; this is a
  // timestamp change, not an identity/review change.
  h.agents[0]!.lastActivityAt = "2026-10-20T11:59:59.000Z";
  const outcome = await h.service.remove({ requestId: "r11", selections });
  expect(outcome.summary).toEqual({ removed: 2, failed: 0, unknown: 0 });
  expect(h.archive).toHaveBeenCalledTimes(2);
});
test("refuses a workspace whose HEAD changed after review", async () => {
  const h = harness();
  const selections = (await reviewed(h)).filter((entry) => entry.workspaceId === "w-a");
  h.git.set("w-a", cleanGit({ headOid: headOid("a-rebased") }));

  const outcome = await h.service.remove({ requestId: "r3b", selections });
  expect(outcome.results[0]).toEqual(
    expect.objectContaining({ status: "failed", code: WORKSPACE_CLEANUP_ERROR_CODES.STALE }),
  );
  expect(h.archive).not.toHaveBeenCalled();
});

test("an unproven canonical outcome is unknown and retained for refresh", async () => {
  const h = harness(async () => ({ status: "unknown" }));
  const selections = await reviewed(h);
  const outcome = await h.service.remove({ requestId: "r5b", selections });
  expect(outcome.summary).toEqual({ removed: 0, failed: 0, unknown: 2 });
  expect(outcome.results.every((entry) => entry.status === "unknown")).toBe(true);
  expect(outcome.results[0]?.code).toBe(WORKSPACE_CLEANUP_ERROR_CODES.RESULT_UNKNOWN);
});

test("refuses a workspace that changed after review", async () => {
  const h = harness();
  const selections = (await reviewed(h)).filter((entry) => entry.workspaceId === "w-a");
  h.workspaces[0]!.branch = "topic/a-rebased";

  const outcome = await h.service.remove({ requestId: "r3", selections });
  expect(outcome.results[0]).toEqual(
    expect.objectContaining({ status: "failed", code: WORKSPACE_CLEANUP_ERROR_CODES.STALE }),
  );
  expect(h.archive).not.toHaveBeenCalled();
});

test("surfaces the archive owner's refusal without raw paths", async () => {
  const h = harness(async () => ({
    status: "refused",
    code: WORKSPACE_CLEANUP_ERROR_CODES.ARCHIVE_REFUSED,
    blockers: ["dirty-files"],
  }));
  const selections = await reviewed(h);
  const outcome = await h.service.remove({ requestId: "r4", selections });
  expect(outcome.results[0]).toEqual(
    expect.objectContaining({
      status: "failed",
      code: WORKSPACE_CLEANUP_ERROR_CODES.ARCHIVE_REFUSED,
      blockers: ["dirty-files"],
    }),
  );
  expect(JSON.stringify(outcome)).not.toContain("/fixture");
});

test("reports a partial failure and keeps successful rows", async () => {
  const h = harness(async (request) =>
    request.workspaceId === "w-a"
      ? { status: "archived", archivedAt: "2026-10-20T12:01:00.000Z", diskReclaimed: false }
      : { status: "failed", code: WORKSPACE_CLEANUP_ERROR_CODES.ARCHIVE_FAILED },
  );
  const selections = await reviewed(h);
  const outcome = await h.service.remove({ requestId: "r5", selections });
  expect(outcome.summary).toEqual({ removed: 1, failed: 1, unknown: 0 });
  expect(outcome.results[0]?.status).toBe("removed");
  expect(outcome.results[0]?.diskReclaimed).toBe(false);
  expect(outcome.results[1]).toEqual(
    expect.objectContaining({
      status: "failed",
      code: WORKSPACE_CLEANUP_ERROR_CODES.ARCHIVE_FAILED,
    }),
  );
});

test("cancellation stops before the next workspace and reports it", async () => {
  const controller = new AbortController();
  const h = harness(async () => {
    controller.abort();
    return { status: "archived", archivedAt: "2026-10-20T12:01:00.000Z", diskReclaimed: true };
  });
  const selections = await reviewed(h);
  const outcome = await h.service.remove({
    requestId: "r6",
    selections,
    signal: controller.signal,
  });
  expect(h.archive).toHaveBeenCalledTimes(1);
  expect(outcome.cancelled).toBe(true);
  expect(outcome.results[1]).toEqual(
    expect.objectContaining({ status: "failed", code: WORKSPACE_CLEANUP_ERROR_CODES.CANCELLED }),
  );
});

test("a thrown archive call is unconfirmed, not a confirmed failure, and leaks nothing", async () => {
  const h = harness(async () => {
    throw new Error("EACCES: /home/person/shop/secret.txt");
  });
  const selections = await reviewed(h);
  const outcome = await h.service.remove({ requestId: "r7", selections });
  expect(outcome.results[0]).toEqual(
    expect.objectContaining({
      status: "unknown",
      code: WORKSPACE_CLEANUP_ERROR_CODES.RESULT_UNKNOWN,
    }),
  );
  expect(JSON.stringify(outcome)).not.toContain("person");
  expect(JSON.stringify(outcome)).not.toContain("secret.txt");
});

test("rejects conflicting or empty selections before archive dispatch", async () => {
  const h = harness();
  await expect(
    h.service.remove({
      requestId: "r8",
      selections: [
        { workspaceId: "w-a", fingerprint: "f1" },
        { workspaceId: "w-a", fingerprint: "f2" },
      ],
    }),
  ).rejects.toBeInstanceOf(WorkspaceCleanupInvalidSelectionError);
  await expect(h.service.remove({ requestId: "r9", selections: [] })).rejects.toBeInstanceOf(
    WorkspaceCleanupInvalidSelectionError,
  );
  expect(h.archive).not.toHaveBeenCalled();
});

test("revocation during a fresh review stops before archive dispatch", async () => {
  const h = harness(undefined, () => {
    h.grants.canRemove = false;
  });
  const selections = await reviewed(h);
  h.grants.canRemove = true;
  const outcome = await h.service.remove({ requestId: "r10", selections });
  expect(h.archive).not.toHaveBeenCalled();
  expect(outcome.results[0]).toEqual(
    expect.objectContaining({ status: "failed", code: WORKSPACE_CLEANUP_ERROR_CODES.DENIED }),
  );
  expect(outcome.results[1]).toEqual(
    expect.objectContaining({ status: "failed", code: WORKSPACE_CLEANUP_ERROR_CODES.DENIED }),
  );
});

test("revocation before scanning refuses the scan without reading registries", async () => {
  const h = harness();
  h.grants.canScan = false;
  await expect(h.service.scan({ projectIds: ["p1"] })).rejects.toMatchObject({
    name: "WorkspaceCleanupDeniedError",
  });
});
