/**
 * Amble-owned.
 *
 * Archives stale duplicate workspace records that share a directory.
 *
 * Same-directory workspaces are a supported feature (agents, terminals and status are
 * scoped per `workspaceId`), so this never merges or removes anything the user could
 * be using. A duplicate is only archived when every one of these holds:
 *   - another active record has the same project and the same directory and is kept
 *     as the canonical one,
 *   - no agent, archived or not, belongs to the duplicate,
 *   - the user never customized it (title, pin, labels, background visibility),
 *   - it is indistinguishable from the canonical record (same kind, display name,
 *     branch, worktree root and base branch): the same folder opened again, not a
 *     sibling someone set up on purpose,
 *   - it is a plain checkout or directory record, never a worktree, and carries no
 *     untrusted-source provenance or auto-archive bookkeeping,
 *   - it has been idle for at least `minIdleMs` (default 7 days).
 *
 * Archiving is the registry's ordinary soft delete: the record, its id and all of its
 * fields stay in `workspaces.json`, so restoring it works as for any archived
 * workspace, and `supersededByWorkspaceId` names the record that took over so an id
 * held by an old layout can be redirected (`resolveSupersededWorkspaceId`).
 *
 * The cost this removes: every active record is a descriptor the daemon builds, emits
 * and observes (the 2026-11-07 daemon log shows 147 observed records on 19 distinct
 * checkouts). Records pile up because the same folder is opened repeatedly.
 */
import path from "node:path";

import type { Logger } from "pino";

import type { AgentStorage } from "./agent/agent-storage.js";
import type { PersistedWorkspaceRecord, WorkspaceRegistry } from "./workspace-registry.js";

export const STALE_DUPLICATE_WORKSPACE_MIN_IDLE_MS = 7 * 24 * 60 * 60 * 1000;
export const WORKSPACE_DEDUPE_DISABLE_ENV = "AMBLE_DISABLE_WORKSPACE_DEDUPE";

export interface ArchiveStaleDuplicateWorkspacesResult {
  /** Directory groups that held more than one active record. */
  duplicateGroups: number;
  archived: Array<{ workspaceId: string; supersededByWorkspaceId: string; cwd: string }>;
}

export async function archiveStaleDuplicateWorkspaces(input: {
  workspaceRegistry: WorkspaceRegistry & {
    /** Optional capability: the registry may have no superseded-duplicate archive yet. */
    archiveSupersededDuplicates?(
      entries: Array<{ workspaceId: string; supersededByWorkspaceId: string }>,
      archivedAt: string,
    ): Promise<Array<PersistedWorkspaceRecord & { supersededByWorkspaceId?: string | null }>>;
  };
  agentStorage: Pick<AgentStorage, "listAll">;
  logger: Logger;
  now?: () => Date;
  minIdleMs?: number;
  platform?: NodeJS.Platform;
}): Promise<ArchiveStaleDuplicateWorkspacesResult> {
  const result: ArchiveStaleDuplicateWorkspacesResult = { duplicateGroups: 0, archived: [] };
  if (process.env[WORKSPACE_DEDUPE_DISABLE_ENV] === "1") return result;
  const archive = input.workspaceRegistry.archiveSupersededDuplicates;
  if (!archive) return result;

  try {
    const now = (input.now ?? (() => new Date()))();
    const minIdleMs = input.minIdleMs ?? STALE_DUPLICATE_WORKSPACE_MIN_IDLE_MS;
    const platform = input.platform ?? process.platform;
    const [records, agents] = await Promise.all([
      input.workspaceRegistry.listAll(),
      input.agentStorage.listAll(),
    ]);

    const agentCountByWorkspace = new Map<string, number>();
    for (const agent of agents) {
      if (!agent.workspaceId) continue;
      agentCountByWorkspace.set(
        agent.workspaceId,
        (agentCountByWorkspace.get(agent.workspaceId) ?? 0) + 1,
      );
    }

    const groups = new Map<string, PersistedWorkspaceRecord[]>();
    for (const record of records) {
      if (record.archivedAt) continue;
      const key = `${record.projectId}\u0000${directoryKey(record.cwd, platform)}`;
      const group = groups.get(key);
      if (group) group.push(record);
      else groups.set(key, [record]);
    }

    const entries: Array<{ workspaceId: string; supersededByWorkspaceId: string }> = [];
    const cwdById = new Map<string, string>();
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      result.duplicateGroups += 1;
      const canonical = [...group].sort((left, right) =>
        compareCanonicalPreference(left, right, agentCountByWorkspace),
      )[0];
      if (!canonical) continue;
      for (const candidate of group) {
        if (candidate.workspaceId === canonical.workspaceId) continue;
        if (!isStaleDuplicate(candidate, canonical, agentCountByWorkspace, now, minIdleMs))
          continue;
        entries.push({
          workspaceId: candidate.workspaceId,
          supersededByWorkspaceId: canonical.workspaceId,
        });
        cwdById.set(candidate.workspaceId, candidate.cwd);
      }
    }
    if (entries.length === 0) return result;

    const archived = await archive.call(input.workspaceRegistry, entries, now.toISOString());
    for (const record of archived) {
      result.archived.push({
        workspaceId: record.workspaceId,
        supersededByWorkspaceId: record.supersededByWorkspaceId ?? "",
        cwd: cwdById.get(record.workspaceId) ?? record.cwd,
      });
    }
    input.logger.info(
      {
        duplicateGroups: result.duplicateGroups,
        archivedCount: result.archived.length,
        archived: result.archived,
      },
      "Archived stale duplicate workspace records; restore any of them to bring it back",
    );
  } catch (error) {
    // Housekeeping only: a failure here must never block daemon startup.
    input.logger.warn({ err: error }, "Failed to archive stale duplicate workspace records");
  }
  return result;
}

function directoryKey(cwd: string, platform: NodeJS.Platform): string {
  const resolved = platform === "win32" ? path.win32.resolve(cwd) : path.posix.resolve(cwd);
  const trimmed = resolved.length > 1 ? resolved.replace(/[\\/]+$/, "") : resolved;
  return platform === "win32" ? trimmed.toLowerCase() : trimmed;
}

function hasUserCustomization(record: PersistedWorkspaceRecord): boolean {
  return (
    record.title !== null ||
    record.pinnedAt !== null ||
    (record.labels?.length ?? 0) > 0 ||
    record.background
  );
}

// Lower sorts first and wins: an in-use record, then a customized one, then the oldest.
function compareCanonicalPreference(
  left: PersistedWorkspaceRecord,
  right: PersistedWorkspaceRecord,
  agentCountByWorkspace: ReadonlyMap<string, number>,
): number {
  const agents =
    (agentCountByWorkspace.get(right.workspaceId) ?? 0) -
    (agentCountByWorkspace.get(left.workspaceId) ?? 0);
  if (agents !== 0) return agents;
  const customized = Number(hasUserCustomization(right)) - Number(hasUserCustomization(left));
  if (customized !== 0) return customized;
  const created = Date.parse(left.createdAt) - Date.parse(right.createdAt);
  if (Number.isFinite(created) && created !== 0) return created;
  return left.workspaceId < right.workspaceId ? -1 : left.workspaceId > right.workspaceId ? 1 : 0;
}

function isStaleDuplicate(
  candidate: PersistedWorkspaceRecord,
  canonical: PersistedWorkspaceRecord,
  agentCountByWorkspace: ReadonlyMap<string, number>,
  now: Date,
  minIdleMs: number,
): boolean {
  // Only records that are indistinguishable from the canonical one: the same folder
  // opened again. A sibling the user or a script named differently is a deliberate
  // same-directory workspace, whatever its age.
  if (candidate.kind !== canonical.kind) return false;
  if (candidate.displayName !== canonical.displayName) return false;
  if (candidate.branch !== canonical.branch) return false;
  if (candidate.worktreeRoot !== canonical.worktreeRoot) return false;
  if (candidate.baseBranch !== canonical.baseBranch) return false;
  if (candidate.kind === "worktree" || candidate.isAmbleOwnedWorktree) return false;
  if ((agentCountByWorkspace.get(candidate.workspaceId) ?? 0) > 0) return false;
  if (hasUserCustomization(candidate)) return false;
  if (candidate.untrustedSource !== undefined) return false;
  if (candidate.autoArchivedChangeRequestUrl !== null) return false;
  const lastTouched = Math.max(Date.parse(candidate.updatedAt), Date.parse(candidate.createdAt));
  if (!Number.isFinite(lastTouched)) return false;
  return now.getTime() - lastTouched >= minIdleMs;
}
