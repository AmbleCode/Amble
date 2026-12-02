import {
  WORKSPACE_CLEANUP_ERROR_CODES,
  type WorkspaceCleanupBlocker,
} from "@getpaseo/protocol/workspace-cleanup";
import { scanWorkspaceCleanup } from "./scan.js";
import type {
  WorkspaceCleanupArchiveOutcome,
  WorkspaceCleanupArchivePort,
  WorkspaceCleanupArchiveRequest,
  WorkspaceCleanupScanDependencies,
} from "./types.js";

export interface CleanupArchiveInspection {
  workspaceId: string;
  projectId: string;
  fingerprint: string;
  blockers: WorkspaceCleanupBlocker[];
}

export interface CleanupArchiveRecordSnapshot {
  projectId: string;
  archivedAt: string | null;
}

export interface CanonicalCleanupArchiveRequest {
  workspaceId: string;
  projectId: string;
  requestId: string;
}

export interface CanonicalCleanupArchiveRecorded {
  workspaceId: string;
  projectId: string;
  archivedAt: string;
}

/**
 * Hooks the canonical archive service calls. The root adds optional
 * `ArchiveDependencies.beforeEffect`, `assertCurrent` and `signal`, and
 * notifies `onRecordArchived` only after its own record archive is durable.
 */
export interface CanonicalCleanupArchiveHooks {
  beforeEffect(): Promise<void>;
  assertCurrent(): void;
  signal?: AbortSignal;
  onRecordArchived(record: CanonicalCleanupArchiveRecorded): Promise<void> | void;
}

export interface CanonicalCleanupArchiveResult {
  archivedWorkspaceIds: readonly string[];
  archivedAt: string | null;
  diskReclaimed: boolean;
}

export type CanonicalCleanupArchive = (
  request: CanonicalCleanupArchiveRequest,
  hooks: CanonicalCleanupArchiveHooks,
) => Promise<CanonicalCleanupArchiveResult>;

export interface CreateCleanupArchiveAdapterOptions {
  archive: CanonicalCleanupArchive;
  /** Fresh host facts; must include current pin/agent/terminal/setup/Git state. */
  inspect(workspaceId: string): Promise<CleanupArchiveInspection | null>;
  /** Persisted workspace record, read after the canonical call settles. */
  getRecord(workspaceId: string): Promise<CleanupArchiveRecordSnapshot | null>;
}

export class CleanupArchiveFenceError extends Error {
  constructor(
    readonly blockers: WorkspaceCleanupBlocker[],
    message = "The canonical archive effect was fenced",
  ) {
    super(message);
    this.name = "CleanupArchiveFenceError";
  }
}

/**
 * Adapter around the injected canonical archive operation.
 *
 * The canonical owner archives agents and kills terminals by design; it is not
 * itself a running-work guard. This adapter therefore:
 *
 * 1. requires the exact reviewed fingerprint at entry;
 * 2. re-inspects full identity, HEAD, checkout identity, pin, Git and live
 *    agent/terminal/setup facts immediately before every pre-commit effect;
 * 3. treats `onRecordArchived` as the explicit phase boundary. After that
 *    durable notification, only this operation's confirmed record may proceed
 *    to teardown/delete; it is not re-scanned as a newly archived workspace;
 * 4. never claims success from the command result alone. The persisted record
 *    and this operation's notification must agree;
 * 5. reports `unknown` when effects may have happened but success is unproven.
 */
export function createCleanupArchiveAdapter(
  options: CreateCleanupArchiveAdapterOptions,
): WorkspaceCleanupArchivePort {
  return {
    async archive(
      request: WorkspaceCleanupArchiveRequest,
    ): Promise<WorkspaceCleanupArchiveOutcome> {
      const entry = await safeInspect(options, request.workspaceId);
      if (!entry)
        return { status: "failed", code: WORKSPACE_CLEANUP_ERROR_CODES.WORKSPACE_UNAVAILABLE };
      if (entry.projectId !== request.projectId || entry.fingerprint !== request.fingerprint) {
        return { status: "failed", code: WORKSPACE_CLEANUP_ERROR_CODES.STALE };
      }
      if (entry.blockers.length > 0) {
        return {
          status: "refused",
          code: WORKSPACE_CLEANUP_ERROR_CODES.PROTECTED,
          blockers: entry.blockers,
        };
      }

      let sticky: WorkspaceCleanupBlocker[] | null = null;
      const proof: {
        confirmed: CanonicalCleanupArchiveRecorded | null;
        recordCommitted: boolean;
      } = { confirmed: null, recordCommitted: false };
      let lastInspection = entry;

      const fence = async (): Promise<void> => {
        if (sticky) throw new CleanupArchiveFenceError(sticky);
        if (request.signal?.aborted) {
          throw new CleanupArchiveFenceError([], "Cleanup archive was cancelled");
        }
        // Re-inspect for every effect, including teardown after our record
        // commit. Only stable identity/review facts are compared, so the
        // canonical owner's own timestamp changes do not refuse its work while
        // a new dirty file, HEAD, pin or live blocker still does.
        const fresh = await safeInspect(options, request.workspaceId);
        if (!fresh) {
          sticky = ["workspace-unavailable"];
          throw new CleanupArchiveFenceError(sticky);
        }
        if (fresh.projectId !== request.projectId || fresh.fingerprint !== request.fingerprint) {
          throw new CleanupArchiveFenceError([], "Workspace identity or review basis changed");
        }
        if (fresh.blockers.length > 0) {
          sticky = fresh.blockers;
          throw new CleanupArchiveFenceError(sticky);
        }
        lastInspection = fresh;
      };

      const assertCurrent = (): void => {
        if (sticky) throw new CleanupArchiveFenceError(sticky);
        if (request.signal?.aborted) {
          throw new CleanupArchiveFenceError([], "Cleanup archive was cancelled");
        }
        if (proof.recordCommitted) {
          if (!proof.confirmed || proof.confirmed.workspaceId !== request.workspaceId) {
            throw new CleanupArchiveFenceError([], "No confirmed archived record for teardown");
          }
          return;
        }
        if (lastInspection.workspaceId !== request.workspaceId) {
          throw new CleanupArchiveFenceError([], "Workspace identity changed");
        }
      };

      const onRecordArchived = async (record: CanonicalCleanupArchiveRecorded): Promise<void> => {
        if (record.workspaceId !== request.workspaceId || record.projectId !== request.projectId) {
          throw new CleanupArchiveFenceError([], "The canonical archive reported another record");
        }
        if (proof.confirmed && proof.confirmed.archivedAt !== record.archivedAt) {
          throw new CleanupArchiveFenceError([], "The canonical archive reported multiple records");
        }
        proof.confirmed = record;
        proof.recordCommitted = true;
      };

      let result: CanonicalCleanupArchiveResult | null = null;
      let thrown: unknown = null;
      try {
        result = await options.archive(
          {
            workspaceId: request.workspaceId,
            projectId: request.projectId,
            requestId: request.requestId,
          },
          {
            beforeEffect: fence,
            assertCurrent,
            ...(request.signal ? { signal: request.signal } : {}),
            onRecordArchived,
          },
        );
      } catch (error) {
        thrown = error;
      }

      if (thrown instanceof CleanupArchiveFenceError) {
        if (request.signal?.aborted && thrown.blockers.length === 0) {
          // Effects may already have run before the fence observed the abort.
          return { status: "unknown" };
        }
        return {
          status: "refused",
          code:
            thrown.blockers.length > 0
              ? WORKSPACE_CLEANUP_ERROR_CODES.PROTECTED
              : WORKSPACE_CLEANUP_ERROR_CODES.STALE,
          ...(thrown.blockers.length > 0 ? { blockers: thrown.blockers } : {}),
        };
      }

      const record = await safeRecord(options, request.workspaceId);
      const archivedAt = durableArchivedAt(proof.confirmed, record, request.projectId);

      if (!result) {
        // An exception after effects is not proof of failure. Only this
        // operation's durable notification plus the persisted record prove it.
        return archivedAt !== null
          ? { status: "archived", archivedAt, diskReclaimed: false }
          : { status: "unknown" };
      }

      const ids = new Set(result.archivedWorkspaceIds);
      if (ids.size !== 1 || !ids.has(request.workspaceId)) {
        return { status: "unknown" };
      }
      if (archivedAt === null) {
        // The command returned success but neither this operation's durable
        // notification nor the record agrees. Do not claim the archive.
        return { status: "unknown" };
      }

      return {
        status: "archived",
        archivedAt,
        diskReclaimed: result.diskReclaimed === true,
      };
    },
  };
}

/**
 * Durable proof helper. TypeScript cannot see assignments made inside an async
 * canonical hook, so the proof is captured here as data after the call settles.
 */
function durableArchivedAt(
  confirmed: CanonicalCleanupArchiveRecorded | null,
  record: CleanupArchiveRecordSnapshot | null,
  projectId: string,
): string | null {
  if (!confirmed || !record) return null;
  if (record.projectId !== projectId) return null;
  return record.archivedAt === confirmed.archivedAt ? confirmed.archivedAt : null;
}
async function safeInspect(
  options: Pick<CreateCleanupArchiveAdapterOptions, "inspect">,
  workspaceId: string,
): Promise<CleanupArchiveInspection | null> {
  try {
    return await options.inspect(workspaceId);
  } catch {
    return null;
  }
}

async function safeRecord(
  options: Pick<CreateCleanupArchiveAdapterOptions, "getRecord">,
  workspaceId: string,
): Promise<CleanupArchiveRecordSnapshot | null> {
  try {
    return await options.getRecord(workspaceId);
  } catch {
    return null;
  }
}

/**
 * Builds the inspection port from the same scan dependencies. It rescans one
 * workspace with a forced Git read so HEAD/checkout identity are fresh.
 */
export function createCleanupArchiveInspectionPort(
  dependencies: WorkspaceCleanupScanDependencies,
): (workspaceId: string) => Promise<CleanupArchiveInspection | null> {
  return async (workspaceId) => {
    const result = await scanWorkspaceCleanup(dependencies, {
      workspaceIds: [workspaceId],
      forceGit: true,
      skipSize: true,
    });
    const candidate = result.candidates.find((row) => row.workspaceId === workspaceId);
    if (!candidate) return null;
    return {
      workspaceId: candidate.workspaceId,
      projectId: candidate.projectId,
      fingerprint: candidate.fingerprint,
      blockers: candidate.blockers,
    };
  };
}
