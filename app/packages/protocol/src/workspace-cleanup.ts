import { z } from "zod";

/**
 * Workspace cleanup: a reviewed, host-authorized view over existing workspaces.
 *
 * This is not a deletion API. A host scans its own registered workspaces for
 * bounded facts (disk use, last activity, Git state, review state), and a
 * client sends back an exact reviewed selection. The host re-derives those
 * facts immediately before it asks its existing archive owner to archive each
 * workspace. That owner keeps its own running-agent, dirty-worktree and
 * worktree-identity guards.
 *
 * The wire carries display metadata and bounded verdicts only. Absolute paths,
 * file lists, Git output and raw errors never leave the host.
 */

export const WORKSPACE_CLEANUP_CLASSIFIER_VERSION = 1;
export const WORKSPACE_CLEANUP_IDLE_MS = 30 * 24 * 60 * 60 * 1000;
export const WORKSPACE_CLEANUP_MAX_SCAN_WORKSPACES = 500;
export const WORKSPACE_CLEANUP_MAX_PROJECTS = 50;
export const WORKSPACE_CLEANUP_MAX_SELECTIONS = 50;
export const WORKSPACE_CLEANUP_MAX_ERRORS = 50;
export const WORKSPACE_CLEANUP_TARGET_BATCH_LIMIT = 50;

export const WORKSPACE_CLEANUP_ERROR_CODES = {
  DENIED: "WORKSPACE_CLEANUP_DENIED",
  INVALID_REQUEST: "WORKSPACE_CLEANUP_INVALID_REQUEST",
  BUSY: "WORKSPACE_CLEANUP_BUSY",
  FAILED: "WORKSPACE_CLEANUP_FAILED",
  CANCELLED: "WORKSPACE_CLEANUP_CANCELLED",
  PROJECT_UNAVAILABLE: "WORKSPACE_CLEANUP_PROJECT_UNAVAILABLE",
  WORKSPACE_UNAVAILABLE: "WORKSPACE_CLEANUP_WORKSPACE_UNAVAILABLE",
  PROTECTED: "WORKSPACE_CLEANUP_PROTECTED",
  STALE: "WORKSPACE_CLEANUP_STALE",
  ARCHIVE_REFUSED: "WORKSPACE_CLEANUP_ARCHIVE_REFUSED",
  ARCHIVE_FAILED: "WORKSPACE_CLEANUP_ARCHIVE_FAILED",
  RESULT_UNKNOWN: "WORKSPACE_CLEANUP_RESULT_UNKNOWN",
} as const;

export const WorkspaceCleanupErrorCodeSchema = z.enum([
  WORKSPACE_CLEANUP_ERROR_CODES.DENIED,
  WORKSPACE_CLEANUP_ERROR_CODES.INVALID_REQUEST,
  WORKSPACE_CLEANUP_ERROR_CODES.BUSY,
  WORKSPACE_CLEANUP_ERROR_CODES.FAILED,
  WORKSPACE_CLEANUP_ERROR_CODES.CANCELLED,
  WORKSPACE_CLEANUP_ERROR_CODES.PROJECT_UNAVAILABLE,
  WORKSPACE_CLEANUP_ERROR_CODES.WORKSPACE_UNAVAILABLE,
  WORKSPACE_CLEANUP_ERROR_CODES.PROTECTED,
  WORKSPACE_CLEANUP_ERROR_CODES.STALE,
  WORKSPACE_CLEANUP_ERROR_CODES.ARCHIVE_REFUSED,
  WORKSPACE_CLEANUP_ERROR_CODES.ARCHIVE_FAILED,
  WORKSPACE_CLEANUP_ERROR_CODES.RESULT_UNKNOWN,
]);

export const WORKSPACE_CLEANUP_LOGICAL_STATUSES = ["scanning", "partial", "ready"] as const;
export const WorkspaceCleanupLogicalStatusSchema = z.enum(WORKSPACE_CLEANUP_LOGICAL_STATUSES);

/** `ready` rows are safe to offer; `review` needs an explicit review decision. */
export const WORKSPACE_CLEANUP_TIERS = ["ready", "review", "protected"] as const;
export const WorkspaceCleanupTierSchema = z.enum(WORKSPACE_CLEANUP_TIERS);

export const WORKSPACE_CLEANUP_BLOCKERS = [
  "main-workspace",
  "pinned",
  "workspace-unavailable",
  "archiving",
  "running-agent",
  "unknown-agent-state",
  "active-terminals",
  "setup-running",
  "unknown-activity-state",
  "dirty-files",
  "unknown-git-status",
  "unknown-upstream",
  "unpushed-commits",
  "branch-not-merged",
  "merge-state-unknown",
  "open-review",
  "not-a-git-checkout",
] as const;
export const WorkspaceCleanupBlockerSchema = z.enum(WORKSPACE_CLEANUP_BLOCKERS);

/** A review caveat for a selectable row. It is not a protection claim. */
export const WORKSPACE_CLEANUP_REVIEW_NOTICES = [
  "no-merged-review",
  "review-unknown",
  "record-only",
  "size-unavailable",
] as const;
export const WorkspaceCleanupReviewNoticeSchema = z.enum(WORKSPACE_CLEANUP_REVIEW_NOTICES);

export const WORKSPACE_CLEANUP_REASONS = [
  "inactive",
  "clean",
  "merged-review",
  "record-only",
  // COMPAT(workspaceCleanupOriginReasons): added 2026-11-26. Hosts send these
  // values only to clients advertising `workspace_cleanup_origin_reasons_v1`.
  // Previous-release clients validate reasons strictly. Remove the gate after
  // 2027-05-26 once the supported client floor accepts both values.
  "bot-run",
  "automation-run",
] as const;
export const WorkspaceCleanupReasonSchema = z.enum(WORKSPACE_CLEANUP_REASONS);

export const WORKSPACE_CLEANUP_SIZE_STATUSES = [
  "measured",
  "at-least",
  "unavailable",
  "skipped",
] as const;
export const WorkspaceCleanupSizeStatusSchema = z.enum(WORKSPACE_CLEANUP_SIZE_STATUSES);

export const WORKSPACE_CLEANUP_GIT_STATES = ["clean", "dirty", "unknown", "not-git"] as const;
export const WorkspaceCleanupGitStateSchema = z.enum(WORKSPACE_CLEANUP_GIT_STATES);

export const WORKSPACE_CLEANUP_REVIEW_STATES = ["merged", "open", "none", "unknown"] as const;
export const WorkspaceCleanupReviewStateSchema = z.enum(WORKSPACE_CLEANUP_REVIEW_STATES);

export const WorkspaceCleanupSizeSchema = z
  .object({
    status: WorkspaceCleanupSizeStatusSchema,
    /** Apparent bytes. `at-least` means the bounded scan stopped early. */
    bytes: z.number().int().nonnegative().nullable(),
    /** True when entry or time bounds stopped the measurement. */
    bounded: z.boolean(),
    /** Directories were not followed through symbolic links. */
    skippedSymlinks: z.number().int().nonnegative().optional(),
  })
  .strict();

export const WorkspaceCleanupGitFactsSchema = z
  .object({
    state: WorkspaceCleanupGitStateSchema,
    review: WorkspaceCleanupReviewStateSchema,
    ahead: z.number().int().nonnegative().nullable(),
    behind: z.number().int().nonnegative().nullable(),
    checkedAt: z.string().nullable(),
  })
  .strict();

export const WorkspaceCleanupAgentFactsSchema = z
  .object({
    running: z.number().int().nonnegative(),
    /** Latest agent activity, if any. Used only for display and idle sorting. */
    lastActivityAt: z.string().nullable(),
  })
  .strict();

/**
 * Live work that the canonical archive owner archives/kills without asking.
 * The cleanup scanner treats any of it as protected; the production archive
 * adapter must inspect it again at dispatch.
 */
export const WorkspaceCleanupActivityFactsSchema = z
  .object({
    state: z.enum(["known", "unknown"]),
    activeTerminals: z.number().int().nonnegative().nullable(),
    setupRunning: z.boolean().nullable(),
  })
  .strict();

export const WorkspaceCleanupCandidateSchema = z
  .object({
    workspaceId: z.string().min(1).max(160),
    projectId: z.string().min(1).max(160),
    projectName: z.string().min(1).max(200),
    workspaceName: z.string().min(1).max(200),
    branch: z.string().max(200).nullable(),
    workspaceKind: z.enum(["directory", "local_checkout", "worktree"]),
    /** True only for an app-owned worktree whose directory the host may remove. */
    diskRemovable: z.boolean(),
    tier: WorkspaceCleanupTierSchema,
    blockers: z.array(WorkspaceCleanupBlockerSchema).max(16),
    reviewNotices: z.array(WorkspaceCleanupReviewNoticeSchema).max(8),
    reasons: z.array(WorkspaceCleanupReasonSchema).max(8),
    size: WorkspaceCleanupSizeSchema,
    git: WorkspaceCleanupGitFactsSchema,
    agents: WorkspaceCleanupAgentFactsSchema,
    activity: WorkspaceCleanupActivityFactsSchema,
    lastActivityAt: z.string().nullable(),
    idleDays: z.number().int().nonnegative().nullable(),
    createdAt: z.string().nullable(),
    /**
     * State that the reviewed selection was based on. A removal whose fresh
     * facts produce a different fingerprint is refused as stale.
     */
    fingerprint: z.string().min(1).max(200),
  })
  .strict();

export const WorkspaceCleanupScanErrorSchema = z
  .object({
    scope: z.enum(["project", "workspace"]),
    projectId: z.string().min(1).max(160),
    projectName: z.string().min(1).max(200),
    workspaceId: z.string().min(1).max(160).optional(),
    code: z.string().min(1).max(80),
    message: z.string().min(1).max(300),
  })
  .strict();

export const WorkspaceCleanupScanRequestSchema = z
  .object({
    type: z.literal("workspace.cleanup.scan.request"),
    requestId: z.string().min(1).max(160),
    /** Exact projects to scan. Absent scans every active project on this host. */
    projectIds: z
      .array(z.string().min(1).max(160))
      .min(1)
      .max(WORKSPACE_CLEANUP_MAX_PROJECTS)
      .optional(),
  })
  .strict();

export const WorkspaceCleanupScanResponseSchema = z
  .object({
    type: z.literal("workspace.cleanup.scan.response"),
    payload: z
      .object({
        requestId: z.string().min(1).max(160),
        status: WorkspaceCleanupLogicalStatusSchema,
        scannedAt: z.string(),
        candidates: z
          .array(WorkspaceCleanupCandidateSchema)
          .max(WORKSPACE_CLEANUP_MAX_SCAN_WORKSPACES),
        errors: z.array(WorkspaceCleanupScanErrorSchema).max(WORKSPACE_CLEANUP_MAX_ERRORS),
        /** True when the host stopped at its workspace bound. */
        truncated: z.boolean(),
        error: z
          .object({
            code: WorkspaceCleanupErrorCodeSchema,
            message: z.string().min(1).max(300),
          })
          .strict()
          .nullable(),
      })
      .strict(),
  })
  .strict();

export const WorkspaceCleanupScanProgressSchema = z
  .object({
    type: z.literal("workspace.cleanup.scan.progress"),
    payload: z
      .object({
        requestId: z.string().min(1).max(160),
        scanned: z.number().int().nonnegative(),
        total: z.number().int().nonnegative(),
      })
      .strict(),
  })
  .strict();

export const WorkspaceCleanupSelectionSchema = z
  .object({
    workspaceId: z.string().min(1).max(160),
    fingerprint: z.string().min(1).max(200),
  })
  .strict();

export const WorkspaceCleanupRemoveRequestSchema = z
  .object({
    type: z.literal("workspace.cleanup.remove.request"),
    requestId: z.string().min(1).max(160),
    /** The user reviewed these exact rows. A boolean is not enough. */
    confirm: z.literal(true),
    selections: z
      .array(WorkspaceCleanupSelectionSchema)
      .min(1)
      .max(WORKSPACE_CLEANUP_MAX_SELECTIONS),
  })
  .strict();

export const WorkspaceCleanupRemoveResultSchema = z
  .object({
    workspaceId: z.string().min(1).max(160),
    /**
     * `unknown` means the host cannot prove whether its effects completed.
     * The client must refresh and review again; it must not present this row
     * as removed or as safely kept.
     */
    status: z.enum(["removed", "failed", "unknown"]),
    code: WorkspaceCleanupErrorCodeSchema.nullable(),
    message: z.string().min(1).max(300),
    archivedAt: z.string().nullable(),
    /** True only when the archive owner removed the owned worktree directory. */
    diskReclaimed: z.boolean(),
    /** Bounded blockers that explain a protection refusal. */
    blockers: z.array(WorkspaceCleanupBlockerSchema).max(16),
  })
  .strict();

export const WorkspaceCleanupRemoveResponseSchema = z
  .object({
    type: z.literal("workspace.cleanup.remove.response"),
    payload: z
      .object({
        requestId: z.string().min(1).max(160),
        scannedAt: z.string(),
        results: z.array(WorkspaceCleanupRemoveResultSchema).max(WORKSPACE_CLEANUP_MAX_SELECTIONS),
        summary: z
          .object({
            removed: z.number().int().nonnegative(),
            failed: z.number().int().nonnegative(),
            /** Host could not prove whether its effects completed. */
            unknown: z.number().int().nonnegative(),
          })
          .strict(),
        cancelled: z.boolean(),
      })
      .strict(),
  })
  .strict();

export const WorkspaceCleanupRemoveProgressSchema = z
  .object({
    type: z.literal("workspace.cleanup.progress"),
    payload: z
      .object({
        requestId: z.string().min(1).max(160),
        workspaceId: z.string().min(1).max(160),
        phase: z.enum(["started", "removed", "failed"]),
        code: WorkspaceCleanupErrorCodeSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const WorkspaceCleanupCancelRequestSchema = z
  .object({
    type: z.literal("workspace.cleanup.cancel.request"),
    requestId: z.string().min(1).max(160),
    targetRequestId: z.string().min(1).max(160),
  })
  .strict();

export const WorkspaceCleanupCancelResponseSchema = z
  .object({
    type: z.literal("workspace.cleanup.cancel.response"),
    payload: z
      .object({
        requestId: z.string().min(1).max(160),
        targetRequestId: z.string().min(1).max(160),
        cancelled: z.boolean(),
      })
      .strict(),
  })
  .strict();

export const WorkspaceCleanupInboundMessageSchema = z.union([
  WorkspaceCleanupScanRequestSchema,
  WorkspaceCleanupRemoveRequestSchema,
  WorkspaceCleanupCancelRequestSchema,
]);

export const WorkspaceCleanupOutboundMessageSchema = z.union([
  WorkspaceCleanupScanResponseSchema,
  WorkspaceCleanupScanProgressSchema,
  WorkspaceCleanupRemoveResponseSchema,
  WorkspaceCleanupRemoveProgressSchema,
  WorkspaceCleanupCancelResponseSchema,
]);

export type WorkspaceCleanupLogicalStatus = z.infer<typeof WorkspaceCleanupLogicalStatusSchema>;
export type WorkspaceCleanupTier = z.infer<typeof WorkspaceCleanupTierSchema>;
export type WorkspaceCleanupBlocker = z.infer<typeof WorkspaceCleanupBlockerSchema>;
export type WorkspaceCleanupReviewNotice = z.infer<typeof WorkspaceCleanupReviewNoticeSchema>;
export type WorkspaceCleanupReason = z.infer<typeof WorkspaceCleanupReasonSchema>;
export type WorkspaceCleanupSizeStatus = z.infer<typeof WorkspaceCleanupSizeStatusSchema>;
export type WorkspaceCleanupGitState = z.infer<typeof WorkspaceCleanupGitStateSchema>;
export type WorkspaceCleanupReviewState = z.infer<typeof WorkspaceCleanupReviewStateSchema>;
export type WorkspaceCleanupSize = z.infer<typeof WorkspaceCleanupSizeSchema>;
export type WorkspaceCleanupGitFacts = z.infer<typeof WorkspaceCleanupGitFactsSchema>;
export type WorkspaceCleanupAgentFacts = z.infer<typeof WorkspaceCleanupAgentFactsSchema>;
export type WorkspaceCleanupActivityFacts = z.infer<typeof WorkspaceCleanupActivityFactsSchema>;
export type WorkspaceCleanupCandidate = z.infer<typeof WorkspaceCleanupCandidateSchema>;
export type WorkspaceCleanupScanError = z.infer<typeof WorkspaceCleanupScanErrorSchema>;
export type WorkspaceCleanupErrorCode = z.infer<typeof WorkspaceCleanupErrorCodeSchema>;
export type WorkspaceCleanupScanRequest = z.infer<typeof WorkspaceCleanupScanRequestSchema>;
export type WorkspaceCleanupScanResponse = z.infer<typeof WorkspaceCleanupScanResponseSchema>;
export type WorkspaceCleanupScanProgress = z.infer<typeof WorkspaceCleanupScanProgressSchema>;
export type WorkspaceCleanupSelection = z.infer<typeof WorkspaceCleanupSelectionSchema>;
export type WorkspaceCleanupRemoveRequest = z.infer<typeof WorkspaceCleanupRemoveRequestSchema>;
export type WorkspaceCleanupRemoveResult = z.infer<typeof WorkspaceCleanupRemoveResultSchema>;
export type WorkspaceCleanupRemoveResponse = z.infer<typeof WorkspaceCleanupRemoveResponseSchema>;
export type WorkspaceCleanupRemoveProgress = z.infer<typeof WorkspaceCleanupRemoveProgressSchema>;
export type WorkspaceCleanupCancelRequest = z.infer<typeof WorkspaceCleanupCancelRequestSchema>;
export type WorkspaceCleanupCancelResponse = z.infer<typeof WorkspaceCleanupCancelResponseSchema>;
export type WorkspaceCleanupInboundMessage = z.infer<typeof WorkspaceCleanupInboundMessageSchema>;
export type WorkspaceCleanupOutboundMessage = z.infer<typeof WorkspaceCleanupOutboundMessageSchema>;

export type WorkspaceCleanupScanPayload = WorkspaceCleanupScanResponse["payload"];
export type WorkspaceCleanupRemovePayload = WorkspaceCleanupRemoveResponse["payload"];
export type WorkspaceCleanupScanProgressPayload = WorkspaceCleanupScanProgress["payload"];
export type WorkspaceCleanupRemoveProgressPayload = WorkspaceCleanupRemoveProgress["payload"];
export type WorkspaceCleanupProgressMessage =
  | WorkspaceCleanupScanProgress
  | WorkspaceCleanupRemoveProgress;

export function isWorkspaceCleanupCandidateSelectable(
  candidate: Pick<WorkspaceCleanupCandidate, "tier" | "blockers">,
): boolean {
  return candidate.tier !== "protected" && candidate.blockers.length === 0;
}

export function formatWorkspaceCleanupBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return "Size unavailable";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  let digits = 2;
  if (value >= 100) digits = 0;
  else if (value >= 10) digits = 1;
  return `${value.toFixed(digits)} ${units[unit]}`;
}
