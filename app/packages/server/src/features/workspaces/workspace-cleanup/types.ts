import type {
  WorkspaceCleanupBlocker,
  WorkspaceCleanupErrorCode,
  WorkspaceCleanupGitFacts,
  WorkspaceCleanupSize,
} from "@getpaseo/protocol/workspace-cleanup";

/** Host-persisted workspace facts this feature is allowed to read. */
export interface CleanupWorkspaceRecord {
  workspaceId: string;
  projectId: string;
  cwd: string;
  kind: "directory" | "local_checkout" | "worktree";
  name: string;
  branch: string | null;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  pinnedAt: string | null;
  isPaseoOwnedWorktree: boolean;
  /**
   * Durable host creation reason. Absent for a person's workspace and for
   * records that predate origin tracking.
   */
  origin?: "bot-run" | "automation-run" | null;
}

export interface CleanupProjectRecord {
  projectId: string;
  name: string;
  rootPath: string;
  archivedAt: string | null;
}

/**
 * Agent evidence is a count, never a client claim. A throwing provider makes
 * every row explicitly unknown and therefore protected.
 */
export interface CleanupAgentEvidence {
  workspaceId: string;
  running: number;
  lastActivityAt: string | null;
}

/**
 * Live workspace work owned by the host: terminals and a running setup script.
 * The canonical archive owner tears these down without a separate prompt, so
 * cleanup must treat them as protection, not as removable state.
 */
export interface CleanupWorkspaceActivity {
  workspaceId: string;
  activeTerminals: number;
  setupRunning: boolean;
}

export interface CleanupGitEvidence extends WorkspaceCleanupGitFacts {
  /**
   * Fresh commit identity. Private host evidence: it binds the review to the
   * exact commit without putting a path on the wire.
   */
  headOid: string | null;
  /**
   * Canonical checkout identity (real path/admin hash) supplied by the host.
   * Never a raw path on the wire.
   */
  checkoutIdentity: string | null;
  /**
   * True only when the branch's HEAD is proven reachable from the project's
   * base/default ref. False and null both protect the row.
   */
  mergedIntoBase: boolean | null;
}

/**
 * The narrow host port. The production adapter composes the existing
 * workspace/project registries, the workspace Git service and the agent
 * manager. Nothing here deletes files or archives a record.
 */
export interface WorkspaceCleanupScanDependencies {
  listWorkspaces(): Promise<readonly CleanupWorkspaceRecord[]>;
  listProjects(): Promise<readonly CleanupProjectRecord[]>;
  listAgentEvidence(): Promise<readonly CleanupAgentEvidence[]>;
  /**
   * Optional live-terminal/setup evidence. When absent the scanner reports
   * `known` with zero work only if the host explicitly supplies nothing;
   * production must supply this port so an open terminal protects its row.
   */
  listWorkspaceActivity?(): Promise<readonly CleanupWorkspaceActivity[]>;
  /**
   * True only when the requesting client accepts the `bot-run` and
   * `automation-run` reason values. Previous-release clients validate reasons
   * strictly, so the scanner omits origin reasons while this is false.
   */
  includesOriginReasons?(): boolean;
  readGitEvidence(
    workspace: CleanupWorkspaceRecord,
    options: { signal?: AbortSignal; force: boolean },
  ): Promise<CleanupGitEvidence>;
  measureSize?(
    workspace: CleanupWorkspaceRecord,
    options: { signal?: AbortSignal },
  ): Promise<WorkspaceCleanupSize>;
  now?(): number;
  /** Bounds the scan response. Defaults to the protocol bound. */
  maxWorkspaces?: number;
}

/**
 * Canonical archive port. The injected owner is the existing archive service;
 * this feature never removes a directory itself.
 *
 * - `projectId` is included so the adapter can refuse a record that moved
 *   projects between review and dispatch.
 * - `fingerprint` is the host-recomputed review fingerprint, not the client's
 *   copy. The adapter may pass it through for logging; it must not weaken any
 *   existing archive guard because of it.
 */
export interface WorkspaceCleanupArchiveRequest {
  workspaceId: string;
  projectId: string;
  requestId: string;
  fingerprint: string;
  /** Aborts between canonical effects; the archive owner decides how to unwind. */
  signal?: AbortSignal;
}

export type WorkspaceCleanupArchiveOutcome =
  | {
      status: "archived";
      archivedAt: string;
      /** Existing archive owner's `removedDirectory`, or false. */
      diskReclaimed: boolean;
    }
  | {
      status: "refused";
      code: WorkspaceCleanupErrorCode;
      blockers?: WorkspaceCleanupBlocker[];
    }
  | {
      status: "failed";
      code: WorkspaceCleanupErrorCode;
    }
  | {
      /** The canonical effect may have started; its outcome is not proven. */
      status: "unknown";
    };

export interface WorkspaceCleanupArchivePort {
  archive(request: WorkspaceCleanupArchiveRequest): Promise<WorkspaceCleanupArchiveOutcome>;
}

export interface WorkspaceCleanupScanOptions {
  projectIds?: readonly string[];
  signal?: AbortSignal;
  onProgress?: (progress: { scanned: number; total: number }) => void;
}

export interface WorkspaceCleanupRemoveOptions {
  requestId: string;
  selections: readonly { workspaceId: string; fingerprint: string }[];
  signal?: AbortSignal;
  onProgress?: (progress: {
    workspaceId: string;
    phase: "started" | "removed" | "failed";
    code?: WorkspaceCleanupErrorCode;
  }) => void;
}
