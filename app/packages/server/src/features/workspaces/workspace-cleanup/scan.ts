import {
  WORKSPACE_CLEANUP_IDLE_MS,
  WORKSPACE_CLEANUP_MAX_SCAN_WORKSPACES,
  type WorkspaceCleanupBlocker,
  type WorkspaceCleanupCandidate,
  type WorkspaceCleanupScanError,
  type WorkspaceCleanupSize,
} from "@getpaseo/protocol/workspace-cleanup";
import { measureDirectorySize } from "./directory-size.js";
import { WorkspaceCleanupCancelledError } from "./errors.js";
import { workspaceCleanupFingerprint } from "./fingerprint.js";
import type {
  CleanupAgentEvidence,
  CleanupGitEvidence,
  CleanupProjectRecord,
  CleanupWorkspaceActivity,
  CleanupWorkspaceRecord,
  WorkspaceCleanupScanDependencies,
  WorkspaceCleanupScanOptions,
} from "./types.js";

const SCAN_CONCURRENCY = 3;
const PROGRESS_INTERVAL_MS = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface WorkspaceCleanupScanResult {
  status: "ready" | "partial";
  scannedAt: string;
  candidates: WorkspaceCleanupCandidate[];
  errors: WorkspaceCleanupScanError[];
  truncated: boolean;
}

export interface WorkspaceCleanupInternalScanOptions extends WorkspaceCleanupScanOptions {
  /** Re-derive only these workspace ids. Used for pre-dispatch review. */
  workspaceIds?: readonly string[];
  /** Force a fresh Git read without waiting for the observer cache. */
  forceGit?: boolean;
  /** Pre-dispatch review does not need a fresh disk walk. */
  skipSize?: boolean;
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new WorkspaceCleanupCancelledError();
}

function isoOrNull(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function newestIso(...values: Array<string | null | undefined>): string | null {
  let newest: number | null = null;
  for (const value of values) {
    const iso = isoOrNull(value);
    if (!iso) continue;
    const parsed = Date.parse(iso);
    if (newest === null || parsed > newest) newest = parsed;
  }
  return newest === null ? null : new Date(newest).toISOString();
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

function unavailableSize(): WorkspaceCleanupSize {
  return { status: "unavailable", bytes: null, bounded: false };
}

function normalizeSize(size: WorkspaceCleanupSize): WorkspaceCleanupSize {
  if (size.bytes !== null && (!Number.isFinite(size.bytes) || size.bytes < 0)) {
    return unavailableSize();
  }
  return {
    status: size.status,
    bytes: size.bytes === null ? null : Math.trunc(size.bytes),
    bounded: size.bounded,
    ...(size.skippedSymlinks === undefined
      ? {}
      : { skippedSymlinks: Math.max(0, Math.trunc(size.skippedSymlinks)) }),
  };
}

function normalizeGit(git: CleanupGitEvidence): CleanupGitEvidence {
  const ahead =
    git.ahead === null || !Number.isFinite(git.ahead) ? null : Math.max(0, Math.trunc(git.ahead));
  const behind =
    git.behind === null || !Number.isFinite(git.behind)
      ? null
      : Math.max(0, Math.trunc(git.behind));
  return {
    state: git.state,
    review: git.review,
    ahead,
    behind,
    checkedAt: isoOrNull(git.checkedAt),
    headOid:
      typeof git.headOid === "string" && /^[a-f0-9]{40,64}$/i.test(git.headOid)
        ? git.headOid
        : null,
    checkoutIdentity:
      typeof git.checkoutIdentity === "string" &&
      git.checkoutIdentity.length > 0 &&
      git.checkoutIdentity.length <= 200
        ? git.checkoutIdentity
        : null,
    mergedIntoBase: mergeBasisOrNull(git.mergedIntoBase),
  };
}

function wireGit(git: CleanupGitEvidence): WorkspaceCleanupCandidate["git"] {
  return {
    state: git.state,
    review: git.review,
    ahead: git.ahead,
    behind: git.behind,
    checkedAt: git.checkedAt,
  };
}

function mergeBasisOrNull(value: boolean | null): boolean | null {
  if (value === true) return true;
  if (value === false) return false;
  return null;
}

function activityFacts(
  activity: CleanupWorkspaceActivity | undefined,
  unknown: boolean,
): WorkspaceCleanupCandidate["activity"] {
  if (unknown) return { state: "unknown", activeTerminals: null, setupRunning: null };
  return {
    state: "known",
    activeTerminals: Math.max(0, Math.trunc(activity?.activeTerminals ?? 0)),
    setupRunning: activity?.setupRunning === true,
  };
}

function collectGitBlockers(
  git: CleanupGitEvidence,
  isDirectory: boolean,
): WorkspaceCleanupBlocker[] {
  if (isDirectory || git.state === "not-git") return ["not-a-git-checkout"];
  const blockers: WorkspaceCleanupBlocker[] = [];
  if (git.headOid === null || git.checkoutIdentity === null) {
    blockers.push("unknown-git-status");
  }
  if (git.state === "dirty") blockers.push("dirty-files");
  else if (git.state === "unknown") blockers.push("unknown-git-status");
  if (git.ahead === null) blockers.push("unknown-upstream");
  else if (git.ahead > 0) blockers.push("unpushed-commits");
  if (git.mergedIntoBase === false) blockers.push("branch-not-merged");
  else if (git.mergedIntoBase === null) blockers.push("merge-state-unknown");
  if (git.review === "open") blockers.push("open-review");
  return blockers;
}

function collectBlockers(input: {
  workspace: CleanupWorkspaceRecord;
  agent: CleanupAgentEvidence | undefined;
  agentEvidenceUnknown: boolean;
  activity: WorkspaceCleanupCandidate["activity"];
  git: CleanupGitEvidence;
  sizeReason: string | undefined;
}): WorkspaceCleanupBlocker[] {
  const { workspace, agent, activity, git } = input;
  const blockers: WorkspaceCleanupBlocker[] = [];
  if (workspace.kind === "local_checkout") blockers.push("main-workspace");
  if (workspace.kind === "directory") blockers.push("not-a-git-checkout");
  if (workspace.pinnedAt) blockers.push("pinned");
  if (input.agentEvidenceUnknown) blockers.push("unknown-agent-state");
  else if ((agent?.running ?? 0) > 0) blockers.push("running-agent");
  if (activity.state === "unknown") blockers.push("unknown-activity-state");
  else {
    if ((activity.activeTerminals ?? 0) > 0) blockers.push("active-terminals");
    if (activity.setupRunning === true) blockers.push("setup-running");
  }
  if (input.sizeReason === "missing") blockers.push("workspace-unavailable");
  blockers.push(...collectGitBlockers(git, workspace.kind === "directory"));
  return unique(blockers);
}

function collectReviewNotices(
  diskRemovable: boolean,
  size: WorkspaceCleanupSize,
  git: CleanupGitEvidence,
): WorkspaceCleanupCandidate["reviewNotices"] {
  const notices: WorkspaceCleanupCandidate["reviewNotices"] = [];
  if (!diskRemovable) notices.push("record-only");
  if (size.status === "unavailable") notices.push("size-unavailable");
  if (git.review === "none") notices.push("no-merged-review");
  else if (git.review === "unknown") notices.push("review-unknown");
  return unique(notices);
}

function collectReasons(
  idleDays: number | null,
  git: CleanupGitEvidence,
  diskRemovable: boolean,
  origin: CleanupWorkspaceRecord["origin"],
  includeOriginReasons: boolean,
): WorkspaceCleanupCandidate["reasons"] {
  const reasons: WorkspaceCleanupCandidate["reasons"] = [];
  if (idleDays !== null && idleDays * DAY_MS >= WORKSPACE_CLEANUP_IDLE_MS) {
    reasons.push("inactive");
  }
  if (git.state === "clean") reasons.push("clean");
  if (git.review === "merged") reasons.push("merged-review");
  if (!diskRemovable) reasons.push("record-only");
  if (includeOriginReasons && origin === "bot-run") reasons.push("bot-run");
  if (includeOriginReasons && origin === "automation-run") reasons.push("automation-run");
  return unique(reasons);
}

function resolveTier(
  blockers: readonly WorkspaceCleanupBlocker[],
  review: CleanupGitEvidence["review"],
): WorkspaceCleanupCandidate["tier"] {
  if (blockers.length > 0) return "protected";
  if (review === "merged") return "ready";
  return "review";
}

function buildCandidate(input: {
  workspace: CleanupWorkspaceRecord;
  project: CleanupProjectRecord;
  agent: CleanupAgentEvidence | undefined;
  agentEvidenceUnknown: boolean;
  activity: CleanupWorkspaceActivity | undefined;
  activityEvidenceUnknown: boolean;
  git: CleanupGitEvidence;
  size: WorkspaceCleanupSize;
  sizeReason: string | undefined;
  now: number;
  scannedAt: string;
  includeOriginReasons: boolean;
}): WorkspaceCleanupCandidate {
  const { workspace, project, agent, git, size, now } = input;
  const pinned = Boolean(workspace.pinnedAt);
  const diskRemovable = workspace.kind === "worktree" && workspace.isPaseoOwnedWorktree;
  const lastActivityAt = newestIso(agent?.lastActivityAt, workspace.updatedAt, workspace.createdAt);
  let idleDays: number | null = null;
  if (lastActivityAt !== null) {
    idleDays = Math.max(0, Math.floor((now - Date.parse(lastActivityAt)) / DAY_MS));
  }
  const activity = activityFacts(input.activity, input.activityEvidenceUnknown);
  const blockers = collectBlockers({
    workspace,
    agent,
    agentEvidenceUnknown: input.agentEvidenceUnknown,
    activity,
    git,
    sizeReason: input.sizeReason,
  });

  return {
    workspaceId: workspace.workspaceId,
    projectId: workspace.projectId,
    projectName: project.name,
    workspaceName: workspace.name,
    branch: workspace.branch,
    workspaceKind: workspace.kind,
    diskRemovable,
    tier: resolveTier(blockers, git.review),
    blockers,
    reviewNotices: collectReviewNotices(diskRemovable, size, git),
    reasons: collectReasons(
      idleDays,
      git,
      diskRemovable,
      workspace.origin,
      input.includeOriginReasons,
    ),
    size: normalizeSize(size),
    git: wireGit(git),
    agents: {
      running: Math.max(0, Math.trunc(agent?.running ?? 0)),
      lastActivityAt: isoOrNull(agent?.lastActivityAt),
    },
    activity,
    lastActivityAt,
    idleDays,
    createdAt: isoOrNull(workspace.createdAt),
    fingerprint: workspaceCleanupFingerprint({
      workspaceId: workspace.workspaceId,
      projectId: workspace.projectId,
      branch: workspace.branch,
      kind: workspace.kind,
      pinned,
      git,
      diskRemovable,
    }),
  };
}
async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  run: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = Array.from({ length: items.length }, () => undefined) as R[];
  let nextIndex = 0;
  const workerCount = Math.min(Math.max(1, limit), items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      for (;;) {
        const index = nextIndex;
        nextIndex += 1;
        if (index >= items.length) return;
        results[index] = await run(items[index]!, index);
      }
    }),
  );
  return results;
}

/**
 * Bounded, read-only cleanup scan.
 *
 * Every candidate is derived from host-owned records. A project error is
 * reported without a path; a workspace that cannot be inspected keeps its row
 * and becomes explicitly protected instead of disappearing.
 */
function selectProjects(
  allProjects: readonly CleanupProjectRecord[],
  requestedProjectIds: readonly string[] | null,
  projectsById: ReadonlyMap<string, CleanupProjectRecord>,
  errors: WorkspaceCleanupScanError[],
  signal: AbortSignal | undefined,
): CleanupProjectRecord[] | null {
  if (!requestedProjectIds) return [...allProjects];
  const selected: CleanupProjectRecord[] = [];
  for (const projectId of requestedProjectIds) {
    if (signal?.aborted) throw new WorkspaceCleanupCancelledError();
    const project = projectsById.get(projectId);
    if (!project) {
      errors.push({
        scope: "project",
        projectId,
        projectName: "Unavailable project",
        code: "WORKSPACE_CLEANUP_PROJECT_UNAVAILABLE",
        message: "This project is not available on this computer.",
      });
      continue;
    }
    selected.push(project);
  }
  return selected.length === 0 ? null : selected;
}

async function readAgentEvidence(
  dependencies: WorkspaceCleanupScanDependencies,
): Promise<{ evidence: ReadonlyMap<string, CleanupAgentEvidence>; unknown: boolean }> {
  try {
    return {
      evidence: new Map(
        (await dependencies.listAgentEvidence()).map((entry) => [entry.workspaceId, entry]),
      ),
      unknown: false,
    };
  } catch {
    return { evidence: new Map(), unknown: true };
  }
}

async function readActivityEvidence(
  dependencies: WorkspaceCleanupScanDependencies,
): Promise<{ evidence: ReadonlyMap<string, CleanupWorkspaceActivity>; unknown: boolean }> {
  const read = dependencies.listWorkspaceActivity;
  if (!read) {
    return { evidence: new Map(), unknown: true };
  }
  try {
    return {
      evidence: new Map((await read()).map((entry) => [entry.workspaceId, entry])),
      unknown: false,
    };
  } catch {
    return { evidence: new Map(), unknown: true };
  }
}

function isPartialScan(
  truncated: boolean,
  errors: readonly WorkspaceCleanupScanError[],
  agentEvidenceUnknown: boolean,
  activityEvidenceUnknown: boolean,
  candidates: readonly WorkspaceCleanupCandidate[],
): boolean {
  if (truncated || errors.length > 0 || agentEvidenceUnknown || activityEvidenceUnknown) {
    return true;
  }
  return candidates.some(
    (candidate) =>
      candidate.git.state === "unknown" ||
      candidate.activity.state === "unknown" ||
      candidate.size.status === "unavailable" ||
      candidate.size.status === "at-least",
  );
}
export async function scanWorkspaceCleanup(
  dependencies: WorkspaceCleanupScanDependencies,
  options: WorkspaceCleanupInternalScanOptions = {},
): Promise<WorkspaceCleanupScanResult> {
  throwIfAborted(options.signal);
  const now = (dependencies.now ?? Date.now)();
  const scannedAt = new Date(now).toISOString();
  const errors: WorkspaceCleanupScanError[] = [];

  const allProjects = (await dependencies.listProjects()).filter((project) => !project.archivedAt);
  const projectsById = new Map(allProjects.map((project) => [project.projectId, project]));
  const requestedProjectIds = options.projectIds ? [...new Set(options.projectIds)] : null;
  const selectedProjects = selectProjects(
    allProjects,
    requestedProjectIds,
    projectsById,
    errors,
    options.signal,
  );
  if (selectedProjects === null) {
    return { status: "partial", scannedAt, candidates: [], errors, truncated: false };
  }

  const selectedProjectIds = new Set(selectedProjects.map((project) => project.projectId));
  const requestedWorkspaceIds = options.workspaceIds ? new Set(options.workspaceIds) : null;
  const allWorkspaces = (await dependencies.listWorkspaces())
    .filter(
      (workspace) =>
        !workspace.archivedAt &&
        selectedProjectIds.has(workspace.projectId) &&
        (!requestedWorkspaceIds || requestedWorkspaceIds.has(workspace.workspaceId)),
    )
    .sort(
      (left, right) =>
        (projectsById.get(left.projectId)?.name ?? "").localeCompare(
          projectsById.get(right.projectId)?.name ?? "",
        ) ||
        left.name.localeCompare(right.name) ||
        left.workspaceId.localeCompare(right.workspaceId),
    );
  throwIfAborted(options.signal);

  const maxWorkspaces = Math.max(
    1,
    Math.min(
      dependencies.maxWorkspaces ?? WORKSPACE_CLEANUP_MAX_SCAN_WORKSPACES,
      WORKSPACE_CLEANUP_MAX_SCAN_WORKSPACES,
    ),
  );
  const workspaces = allWorkspaces.slice(0, maxWorkspaces);
  const truncated = allWorkspaces.length > workspaces.length;

  const agentFacts = await readAgentEvidence(dependencies);
  const agentEvidence = agentFacts.evidence;
  const agentEvidenceUnknown = agentFacts.unknown;
  const activityRead = await readActivityEvidence(dependencies);
  const activityEvidence = activityRead.evidence;
  const activityEvidenceUnknown = activityRead.unknown;
  const includeOriginReasons = dependencies.includesOriginReasons?.() === true;

  const measureSize =
    dependencies.measureSize ??
    ((workspace: CleanupWorkspaceRecord, sizeOptions: { signal?: AbortSignal }) =>
      measureDirectorySize(workspace.cwd, sizeOptions));

  let scanned = 0;
  let lastProgressAt = 0;
  const publishProgress = (force: boolean) => {
    if (!options.onProgress) return;
    const at = Date.now();
    if (!force && at - lastProgressAt < PROGRESS_INTERVAL_MS) return;
    lastProgressAt = at;
    options.onProgress({ scanned, total: workspaces.length });
  };

  const candidates = await mapWithConcurrency(
    workspaces,
    SCAN_CONCURRENCY,
    async (workspace): Promise<WorkspaceCleanupCandidate | null> => {
      if (options.signal?.aborted) throw new WorkspaceCleanupCancelledError();
      const project = projectsById.get(workspace.projectId);
      if (!project) return null;
      const agent = agentEvidence.get(workspace.workspaceId);
      const activity = activityEvidence.get(workspace.workspaceId);

      let git: CleanupGitEvidence;
      if (workspace.kind === "directory") {
        git = {
          state: "not-git",
          review: "none",
          ahead: null,
          behind: null,
          checkedAt: null,
          headOid: null,
          checkoutIdentity: null,
          mergedIntoBase: null,
        };
      } else {
        try {
          git = normalizeGit(
            await dependencies.readGitEvidence(workspace, {
              signal: options.signal,
              force: options.forceGit === true,
            }),
          );
        } catch {
          if (options.signal?.aborted) throw new WorkspaceCleanupCancelledError();
          git = {
            state: "unknown",
            review: "unknown",
            ahead: null,
            behind: null,
            checkedAt: scannedAt,
            headOid: null,
            checkoutIdentity: null,
            mergedIntoBase: null,
          };
        }
      }

      let size: WorkspaceCleanupSize;
      let sizeReason: string | undefined;
      try {
        if (options.skipSize === true) {
          size = { status: "skipped", bytes: null, bounded: false };
        } else {
          const measured = await measureSize(workspace, { signal: options.signal });
          size = normalizeSize(measured);
          sizeReason =
            "reason" in measured && typeof measured.reason === "string"
              ? measured.reason
              : undefined;
        }
      } catch {
        if (options.signal?.aborted) throw new WorkspaceCleanupCancelledError();
        size = unavailableSize();
        sizeReason = "unreadable";
      }
      if (options.signal?.aborted) throw new WorkspaceCleanupCancelledError();

      const candidate = buildCandidate({
        workspace,
        project,
        agent,
        agentEvidenceUnknown,
        activity,
        activityEvidenceUnknown,
        git,
        size,
        sizeReason,
        now,
        scannedAt,
        includeOriginReasons,
      });
      scanned += 1;
      publishProgress(scanned === workspaces.length);
      return candidate;
    },
  );
  publishProgress(true);

  const healthy = candidates.filter((candidate): candidate is WorkspaceCleanupCandidate =>
    Boolean(candidate),
  );
  const partial = isPartialScan(
    truncated,
    errors,
    agentEvidenceUnknown,
    activityEvidenceUnknown,
    healthy,
  );

  return {
    status: partial ? "partial" : "ready",
    scannedAt,
    candidates: healthy,
    errors,
    truncated,
  };
}
