import type { Logger } from "pino";
import {
  WORKSPACE_CLEANUP_ERROR_CODES,
  WORKSPACE_CLEANUP_MAX_SELECTIONS,
  type WorkspaceCleanupBlocker,
  type WorkspaceCleanupCandidate,
  type WorkspaceCleanupErrorCode,
  type WorkspaceCleanupRemoveResult,
} from "@getpaseo/protocol/workspace-cleanup";
import {
  WorkspaceCleanupCancelledError,
  WorkspaceCleanupDeniedError,
  WorkspaceCleanupInvalidSelectionError,
} from "./errors.js";
import { scanWorkspaceCleanup, type WorkspaceCleanupScanResult } from "./scan.js";
import type {
  WorkspaceCleanupArchiveOutcome,
  WorkspaceCleanupArchivePort,
  WorkspaceCleanupRemoveOptions,
  WorkspaceCleanupScanDependencies,
  WorkspaceCleanupScanOptions,
} from "./types.js";

const MAX_KNOWN_PROJECTS = 1_000;

const MESSAGES = {
  protected: "This workspace is protected and was not removed.",
  unavailable: "This workspace is no longer available on this computer. Refresh the list.",
  stale: "This workspace changed after you reviewed it. Refresh the list and review it again.",
  refused: "The host refused to archive this workspace. Its work or running state needs review.",
  failed: "The host could not archive this workspace.",
  cancelled: "Removal was cancelled before it reached this workspace.",
  denied: "Cleanup access changed on this computer. Nothing further was removed.",
  unknown: "The host did not confirm whether this workspace was archived. Refresh before retrying.",
} as const;

export interface WorkspaceCleanupRemoveOutcome {
  scannedAt: string;
  results: WorkspaceCleanupRemoveResult[];
  summary: { removed: number; failed: number; unknown: number };
  cancelled: boolean;
}

export interface WorkspaceCleanupServiceAuthorization {
  canScan(): boolean;
  canRemove(): boolean;
}

export interface WorkspaceCleanupServiceOptions {
  dependencies: WorkspaceCleanupScanDependencies;
  archive: WorkspaceCleanupArchivePort;
  logger: Logger;
  /** Re-checked before a scan and immediately before every archive dispatch. */
  authorization: WorkspaceCleanupServiceAuthorization;
  now?(): number;
}

/**
 * Read/write orchestration over the injected ports.
 *
 * `remove` never deletes anything itself. It re-derives one workspace at a
 * time, refuses protected or changed rows, and calls the existing archive
 * owner for the rest. A failure on one row does not stop the remaining rows.
 */
export class WorkspaceCleanupService {
  private readonly dependencies: WorkspaceCleanupScanDependencies;
  private readonly archive: WorkspaceCleanupArchivePort;
  private readonly logger: Logger;
  private readonly authorization: WorkspaceCleanupServiceAuthorization;
  private readonly now: () => number;
  /** Project scope learned from the most recent scan; bounded. */
  private readonly projectByWorkspace = new Map<string, string>();

  constructor(options: WorkspaceCleanupServiceOptions) {
    this.dependencies = options.dependencies;
    this.archive = options.archive;
    this.logger = options.logger;
    this.authorization = options.authorization;
    this.now = options.now ?? Date.now;
  }

  dispose(): void {
    this.projectByWorkspace.clear();
  }

  async scan(options: WorkspaceCleanupScanOptions = {}): Promise<WorkspaceCleanupScanResult> {
    if (!this.authorization.canScan()) throw new WorkspaceCleanupDeniedError();
    const result = await scanWorkspaceCleanup(this.dependencies, {
      ...options,
      ...(options.signal ? { signal: options.signal } : {}),
      onProgress: (progress) => {
        if (!this.authorization.canScan()) throw new WorkspaceCleanupDeniedError();
        options.onProgress?.(progress);
      },
    });
    if (!this.authorization.canScan()) throw new WorkspaceCleanupDeniedError();
    for (const candidate of result.candidates) {
      if (this.projectByWorkspace.size >= MAX_KNOWN_PROJECTS) {
        const first = this.projectByWorkspace.keys().next().value;
        if (first !== undefined) this.projectByWorkspace.delete(first);
      }
      this.projectByWorkspace.set(candidate.workspaceId, candidate.projectId);
    }
    return result;
  }

  async remove(options: WorkspaceCleanupRemoveOptions): Promise<WorkspaceCleanupRemoveOutcome> {
    if (!this.authorization.canRemove()) throw new WorkspaceCleanupDeniedError();
    const selections = this.validateSelections(options.selections);
    const scannedAt = new Date(this.now()).toISOString();
    const results: WorkspaceCleanupRemoveResult[] = [];
    let cancelled = false;

    for (const [index, selection] of selections.entries()) {
      if (!this.authorization.canRemove()) {
        for (const remaining of selections.slice(index)) {
          results.push(deniedResult(remaining.workspaceId));
        }
        break;
      }
      if (options.signal?.aborted) {
        cancelled = true;
        results.push(cancelledResult(selection.workspaceId));
        continue;
      }

      options.onProgress?.({ workspaceId: selection.workspaceId, phase: "started" });
      let result: WorkspaceCleanupRemoveResult;
      try {
        result = await this.removeOne(selection, options);
      } catch (error) {
        if (error instanceof WorkspaceCleanupDeniedError) {
          results.push(deniedResult(selection.workspaceId));
          for (const remaining of selections.slice(index + 1)) {
            results.push(deniedResult(remaining.workspaceId));
          }
          break;
        }
        if (error instanceof WorkspaceCleanupCancelledError) {
          cancelled = true;
          result = cancelledResult(selection.workspaceId);
        } else {
          // Raw errors can contain paths or Git output; retain only the type.
          this.logger.error(
            {
              err: error instanceof Error ? error.name : "unknown",
              workspaceId: selection.workspaceId,
              requestId: options.requestId,
            },
            "Workspace cleanup removal failed",
          );
          result = failed(
            selection.workspaceId,
            WORKSPACE_CLEANUP_ERROR_CODES.FAILED,
            MESSAGES.failed,
          );
        }
      }
      results.push(result);
      options.onProgress?.({
        workspaceId: selection.workspaceId,
        phase: result.status === "removed" ? "removed" : "failed",
        ...(result.code ? { code: result.code } : {}),
      });
    }

    const removed = results.filter((result) => result.status === "removed").length;
    const unknown = results.filter((result) => result.status === "unknown").length;
    return {
      scannedAt,
      results,
      summary: { removed, failed: results.length - removed - unknown, unknown },
      cancelled,
    };
  }

  private validateSelections(
    selections: WorkspaceCleanupRemoveOptions["selections"],
  ): Array<{ workspaceId: string; fingerprint: string }> {
    if (selections.length === 0 || selections.length > WORKSPACE_CLEANUP_MAX_SELECTIONS) {
      throw new WorkspaceCleanupInvalidSelectionError("Invalid workspace selection count");
    }
    const seen = new Map<string, string>();
    for (const selection of selections) {
      const existing = seen.get(selection.workspaceId);
      if (existing !== undefined && existing !== selection.fingerprint) {
        throw new WorkspaceCleanupInvalidSelectionError("Conflicting workspace selection");
      }
      seen.set(selection.workspaceId, selection.fingerprint);
    }
    return [...seen].map(([workspaceId, fingerprint]) => ({ workspaceId, fingerprint }));
  }

  private async removeOne(
    selection: { workspaceId: string; fingerprint: string },
    options: WorkspaceCleanupRemoveOptions,
  ): Promise<WorkspaceCleanupRemoveResult> {
    const fresh = await this.scanOne(selection.workspaceId, options.signal);
    if (!fresh) {
      return failed(
        selection.workspaceId,
        WORKSPACE_CLEANUP_ERROR_CODES.WORKSPACE_UNAVAILABLE,
        MESSAGES.unavailable,
      );
    }
    if (fresh.tier === "protected") {
      return blocked(
        selection.workspaceId,
        WORKSPACE_CLEANUP_ERROR_CODES.PROTECTED,
        MESSAGES.protected,
        fresh.blockers,
      );
    }
    if (fresh.fingerprint !== selection.fingerprint) {
      return failed(selection.workspaceId, WORKSPACE_CLEANUP_ERROR_CODES.STALE, MESSAGES.stale);
    }
    if (!this.authorization.canRemove()) throw new WorkspaceCleanupDeniedError();

    let outcome: WorkspaceCleanupArchiveOutcome;
    try {
      outcome = await this.archive.archive({
        workspaceId: fresh.workspaceId,
        projectId: fresh.projectId,
        requestId: `${options.requestId}:${fresh.workspaceId}`,
        fingerprint: fresh.fingerprint,
        ...(options.signal ? { signal: options.signal } : {}),
      });
    } catch (error) {
      this.logger.warn(
        {
          err: error instanceof Error ? error.name : "unknown",
          workspaceId: selection.workspaceId,
          requestId: options.requestId,
        },
        "Workspace archive owner threw during cleanup",
      );
      // The canonical call may have completed effects before the response was
      // lost. Do not label that as a confirmed failure.
      return unknownResult(selection.workspaceId);
    }

    switch (outcome.status) {
      case "archived":
        return {
          workspaceId: selection.workspaceId,
          status: "removed",
          code: null,
          message: outcome.diskReclaimed
            ? "Workspace archived and its worktree directory was removed."
            : "Workspace archived. Its directory was retained by the host.",
          archivedAt: outcome.archivedAt,
          diskReclaimed: outcome.diskReclaimed,
          blockers: [],
        };
      case "refused": {
        const code = outcome.code || WORKSPACE_CLEANUP_ERROR_CODES.ARCHIVE_REFUSED;
        return blocked(
          selection.workspaceId,
          code,
          code === WORKSPACE_CLEANUP_ERROR_CODES.STALE ? MESSAGES.stale : MESSAGES.refused,
          outcome.blockers ?? [],
        );
      }
      case "failed":
        return failed(
          selection.workspaceId,
          outcome.code || WORKSPACE_CLEANUP_ERROR_CODES.ARCHIVE_FAILED,
          MESSAGES.failed,
        );
      case "unknown":
        return unknownResult(selection.workspaceId);
      default:
        return unknownResult(selection.workspaceId);
    }
  }

  private async scanOne(
    workspaceId: string,
    signal: AbortSignal | undefined,
  ): Promise<WorkspaceCleanupCandidate | null> {
    const projectId = this.projectByWorkspace.get(workspaceId);
    const result = await scanWorkspaceCleanup(this.dependencies, {
      ...(signal ? { signal } : {}),
      ...(projectId ? { projectIds: [projectId] } : {}),
      workspaceIds: [workspaceId],
      forceGit: true,
      skipSize: true,
    });
    return result.candidates.find((candidate) => candidate.workspaceId === workspaceId) ?? null;
  }
}

function failed(
  workspaceId: string,
  code: WorkspaceCleanupErrorCode,
  message: string,
): WorkspaceCleanupRemoveResult {
  return {
    workspaceId,
    status: "failed",
    code,
    message,
    archivedAt: null,
    diskReclaimed: false,
    blockers: [],
  };
}

function blocked(
  workspaceId: string,
  code: WorkspaceCleanupErrorCode,
  message: string,
  blockers: readonly WorkspaceCleanupBlocker[],
): WorkspaceCleanupRemoveResult {
  return {
    workspaceId,
    status: "failed",
    code,
    message,
    archivedAt: null,
    diskReclaimed: false,
    blockers: [...new Set(blockers)].slice(0, 16),
  };
}

function cancelledResult(workspaceId: string): WorkspaceCleanupRemoveResult {
  return failed(workspaceId, WORKSPACE_CLEANUP_ERROR_CODES.CANCELLED, MESSAGES.cancelled);
}

function deniedResult(workspaceId: string): WorkspaceCleanupRemoveResult {
  return failed(workspaceId, WORKSPACE_CLEANUP_ERROR_CODES.DENIED, MESSAGES.denied);
}

export function unknownWorkspaceCleanupRemovalResult(
  workspaceId: string,
): WorkspaceCleanupRemoveResult {
  return {
    workspaceId,
    status: "unknown",
    code: WORKSPACE_CLEANUP_ERROR_CODES.RESULT_UNKNOWN,
    message: MESSAGES.unknown,
    archivedAt: null,
    diskReclaimed: false,
    blockers: [],
  };
}

function unknownResult(workspaceId: string): WorkspaceCleanupRemoveResult {
  return unknownWorkspaceCleanupRemovalResult(workspaceId);
}
