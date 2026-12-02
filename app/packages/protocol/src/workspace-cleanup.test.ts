import { describe, expect, test } from "vitest";
import { z } from "zod";
import {
  WORKSPACE_CLEANUP_ERROR_CODES,
  WORKSPACE_CLEANUP_MAX_SELECTIONS,
  WorkspaceCleanupCandidateSchema,
  WorkspaceCleanupInboundMessageSchema,
  WorkspaceCleanupOutboundMessageSchema,
  WorkspaceCleanupRemoveRequestSchema,
  WorkspaceCleanupScanRequestSchema,
  formatWorkspaceCleanupBytes,
  isWorkspaceCleanupCandidateSelectable,
} from "./workspace-cleanup.js";

const candidate = {
  workspaceId: "wks_customer_a",
  projectId: "prj_shop",
  projectName: "Shop",
  workspaceName: "Billing retry",
  branch: "topic/billing-retry",
  workspaceKind: "worktree" as const,
  diskRemovable: true,
  tier: "ready" as const,
  blockers: [],
  reviewNotices: [],
  reasons: ["inactive" as const, "clean" as const, "merged-review" as const],
  size: { status: "measured" as const, bytes: 12_582_912, bounded: false, skippedSymlinks: 0 },
  git: {
    state: "clean" as const,
    review: "merged" as const,
    ahead: 0,
    behind: 0,
    checkedAt: "2026-10-20T12:00:00.000Z",
  },
  agents: { running: 0, lastActivityAt: "2026-09-01T10:00:00.000Z" },
  activity: { state: "known" as const, activeTerminals: 0, setupRunning: false },
  lastActivityAt: "2026-09-01T10:00:00.000Z",
  idleDays: 49,
  createdAt: "2026-08-01T10:00:00.000Z",
  fingerprint: "1|topic/billing-retry|clean|49",
};

function oversizedSelections(): Array<{ workspaceId: string; fingerprint: string }> {
  return Array.from({ length: WORKSPACE_CLEANUP_MAX_SELECTIONS + 1 }, (_, index) => ({
    workspaceId: `wks_${index}`,
    fingerprint: "f",
  }));
}
describe("workspace cleanup protocol", () => {
  test("accepts the bounded candidate and rejects paths or unknown fields", () => {
    expect(WorkspaceCleanupCandidateSchema.parse(candidate).workspaceId).toBe("wks_customer_a");
    expect(() =>
      WorkspaceCleanupCandidateSchema.parse({ ...candidate, path: "/home/person/shop" }),
    ).toThrow();
    expect(() =>
      WorkspaceCleanupCandidateSchema.parse({
        ...candidate,
        size: { status: "measured", bytes: -1, bounded: false },
      }),
    ).toThrow();
  });

  test("scan requests bound project scope and carry no client paths", () => {
    expect(
      WorkspaceCleanupScanRequestSchema.parse({
        type: "workspace.cleanup.scan.request",
        requestId: "r1",
        projectIds: ["prj_shop"],
      }).projectIds,
    ).toEqual(["prj_shop"]);
    expect(() =>
      WorkspaceCleanupScanRequestSchema.parse({
        type: "workspace.cleanup.scan.request",
        requestId: "r1",
        projectIds: [],
      }),
    ).toThrow();
    expect(() =>
      WorkspaceCleanupScanRequestSchema.parse({
        type: "workspace.cleanup.scan.request",
        requestId: "r1",
        cwd: "/home/person/shop",
      }),
    ).toThrow();
  });

  test("removal requires explicit confirmation and a bounded exact selection", () => {
    const request = {
      type: "workspace.cleanup.remove.request" as const,
      requestId: "r2",
      confirm: true as const,
      selections: [{ workspaceId: "wks_customer_a", fingerprint: "f1" }],
    };
    expect(WorkspaceCleanupRemoveRequestSchema.parse(request).selections).toHaveLength(1);
    expect(() =>
      WorkspaceCleanupRemoveRequestSchema.parse({ ...request, confirm: false }),
    ).toThrow();
    expect(() =>
      WorkspaceCleanupRemoveRequestSchema.parse({
        ...request,
        selections: oversizedSelections(),
      }),
    ).toThrow();
  });

  test("inbound and outbound unions stay closed to unrelated message types", () => {
    expect(
      WorkspaceCleanupInboundMessageSchema.safeParse({
        type: "workspace.cleanup.cancel.request",
        requestId: "r3",
        targetRequestId: "r2",
      }).success,
    ).toBe(true);
    expect(
      WorkspaceCleanupInboundMessageSchema.safeParse({ type: "archive_workspace_request" }).success,
    ).toBe(false);
    expect(
      WorkspaceCleanupOutboundMessageSchema.safeParse({
        type: "workspace.cleanup.scan.response",
        payload: {
          requestId: "r1",
          status: "ready",
          scannedAt: "2026-10-20T12:00:00.000Z",
          candidates: [candidate],
          errors: [],
          truncated: false,
          error: null,
        },
      }).success,
    ).toBe(true);
    expect(
      WorkspaceCleanupOutboundMessageSchema.safeParse({
        type: "workspace.cleanup.remove.response",
        payload: {
          requestId: "r2",
          scannedAt: "2026-10-20T12:00:00.000Z",
          results: [
            {
              workspaceId: "wks_customer_a",
              status: "failed",
              code: WORKSPACE_CLEANUP_ERROR_CODES.PROTECTED,
              message: "This workspace is protected while an agent is running.",
              archivedAt: null,
              diskReclaimed: false,
              blockers: ["running-agent"],
            },
          ],
          summary: { removed: 0, failed: 1, unknown: 0 },
          cancelled: false,
        },
      }).success,
    ).toBe(true);
    expect(
      WorkspaceCleanupOutboundMessageSchema.safeParse({
        type: "workspace.cleanup.remove.response",
        payload: {
          requestId: "r2b",
          scannedAt: "2026-10-20T12:00:00.000Z",
          results: [
            {
              workspaceId: "wks_customer_a",
              status: "unknown",
              code: WORKSPACE_CLEANUP_ERROR_CODES.RESULT_UNKNOWN,
              message:
                "The host did not confirm whether this workspace was archived. Refresh before retrying.",
              archivedAt: null,
              diskReclaimed: false,
              blockers: [],
            },
          ],
          summary: { removed: 0, failed: 0, unknown: 1 },
          cancelled: false,
        },
      }).success,
    ).toBe(true);
  });

  test("previous-release clients still parse the list, which is why new reasons are gated", () => {
    // The strict reasons union shipped before `bot-run` and `automation-run`.
    const PREVIOUS_RELEASE_REASONS = ["inactive", "clean", "merged-review", "record-only"] as const;
    const previousReleaseCandidate = WorkspaceCleanupCandidateSchema.extend({
      reasons: z.array(z.enum(PREVIOUS_RELEASE_REASONS)).max(8),
    });

    expect(previousReleaseCandidate.parse(candidate).reasons).toEqual(candidate.reasons);
    expect(() => previousReleaseCandidate.parse({ ...candidate, reasons: ["bot-run"] })).toThrow();
    expect(() =>
      previousReleaseCandidate.parse({ ...candidate, reasons: ["automation-run"] }),
    ).toThrow();

    // A client advertising the capability accepts the current list.
    expect(
      WorkspaceCleanupCandidateSchema.parse({
        ...candidate,
        reasons: ["bot-run", "automation-run"],
      }).reasons,
    ).toEqual(["bot-run", "automation-run"]);
  });

  test("selectability is derived from the host verdict, never from a client tier claim", () => {
    expect(isWorkspaceCleanupCandidateSelectable(candidate)).toBe(true);
    expect(
      isWorkspaceCleanupCandidateSelectable({
        tier: "ready",
        blockers: ["dirty-files"],
      }),
    ).toBe(false);
    expect(isWorkspaceCleanupCandidateSelectable({ tier: "protected", blockers: [] })).toBe(false);
  });

  test("formats apparent size without inventing precision", () => {
    expect(formatWorkspaceCleanupBytes(null)).toBe("Size unavailable");
    expect(formatWorkspaceCleanupBytes(512)).toBe("512 B");
    expect(formatWorkspaceCleanupBytes(1536)).toBe("1.50 KB");
    expect(formatWorkspaceCleanupBytes(12_582_912)).toBe("12.0 MB");
    expect(formatWorkspaceCleanupBytes(3 * 1024 ** 4)).toBe("3.00 TB");
  });
});
