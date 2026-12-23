import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import type { Logger } from "pino";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import {
  createWorkspaceCleanupFeature,
  createCleanupArchiveAdapter,
  createCleanupArchiveInspectionPort,
  type WorkspaceCleanupScanDependencies,
  type CanonicalCleanupArchive,
} from "../workspace-cleanup/index.js";
import type {
  ProjectRegistry,
  WorkspaceRegistry,
  PersistedWorkspaceRecord,
} from "../../../server/workspace-registry.js";
import type { WorkspaceGitService } from "../../../server/workspace-git-service.js";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import type { AgentStorage } from "../../../server/agent/agent-storage.js";
import { runGitCommand } from "../../../utils/run-git-command.js";

export interface CleanupSessionAuthority {
  allowed(): boolean;
  assertCurrent(): void;
  authorizeScope(scope: { projectId: string; workspaceId: string }): Promise<void>;
  authorizeProject(projectId: string): Promise<void>;
  signal: AbortSignal;
}

/** Adapts current canonical records; there is no alternate workspace or deletion owner. */
export function createWorkspaceCleanupSessionFeature(options: {
  projects: Pick<ProjectRegistry, "get" | "list">;
  workspaces: Pick<WorkspaceRegistry, "get" | "listAll">;
  agents: Pick<AgentManager, "listAgents">;
  agentStorage: Pick<AgentStorage, "listByWorkspace">;
  git: Pick<WorkspaceGitService, "getSnapshot"> & {
    resolveDefaultBranch(cwd: string): Promise<string | null>;
  };
  activity(): Promise<
    readonly { workspaceId: string; activeTerminals: number; setupRunning: boolean }[]
  >;
  archive: CanonicalCleanupArchive;
  authority: CleanupSessionAuthority;
  /** True only for a client that accepts the origin reason values. */
  supportsOriginReasons(): boolean;
  logger: Logger;
  emit(message: SessionOutboundMessage): void;
}) {
  const authority = options.authority;
  const ownArchived = new Map<string, { archivedAt: string; original: PersistedWorkspaceRecord }>();
  async function authorizeRecord(workspace: { projectId: string; workspaceId: string }) {
    authority.assertCurrent();
    if (ownArchived.has(workspace.workspaceId))
      await authority.authorizeProject(workspace.projectId);
    else await authority.authorizeScope(workspace);
    authority.assertCurrent();
  }
  const dependencies: WorkspaceCleanupScanDependencies = {
    async listProjects() {
      authority.assertCurrent();
      const projects = await options.projects.list();
      authority.assertCurrent();
      return projects.map((project) => ({
        projectId: project.projectId,
        name: (project.customName ?? project.displayName).slice(0, 200),
        rootPath: project.rootPath,
        archivedAt: project.archivedAt,
      }));
    },
    async listWorkspaces() {
      authority.assertCurrent();
      const workspaces = await options.workspaces.listAll();
      authority.assertCurrent();
      // Cleanup is reviewed and authorized per project; projectless workspaces are not offered.
      return workspaces.flatMap((record) => {
        const { projectId } = record;
        if (!projectId) return [];
        const own = ownArchived.get(record.workspaceId);
        // Only this operation's confirmed archive may proceed to canonical teardown.
        const workspace =
          own && own.archivedAt === record.archivedAt
            ? { ...record, archivedAt: null, updatedAt: own.original.updatedAt }
            : record;
        return {
          workspaceId: workspace.workspaceId,
          projectId,
          cwd: workspace.cwd,
          kind: workspace.kind,
          name: (workspace.title ?? workspace.displayName).slice(0, 200),
          branch: workspace.branch,
          createdAt: workspace.createdAt,
          updatedAt: workspace.updatedAt,
          archivedAt: workspace.archivedAt,
          pinnedAt: workspace.pinnedAt,
          isPaseoOwnedWorktree: workspace.isPaseoOwnedWorktree,
          origin: workspace.origin ?? null,
        };
      });
    },
    includesOriginReasons: options.supportsOriginReasons,
    async listAgentEvidence() {
      authority.assertCurrent();
      const live = options.agents.listAgents({ includeInternal: true });
      const liveIds = new Set(live.map((agent) => agent.id));
      const byWorkspace = new Map<
        string,
        { workspaceId: string; running: number; lastActivityAt: string | null }
      >();
      const add = (workspaceId: string, running: boolean, activity: string) => {
        const row = byWorkspace.get(workspaceId) ?? {
          workspaceId,
          running: 0,
          lastActivityAt: null,
        };
        if (running) row.running++;
        if (!row.lastActivityAt || activity > row.lastActivityAt) row.lastActivityAt = activity;
        byWorkspace.set(workspaceId, row);
      };
      for (const agent of live)
        if (agent.workspaceId)
          add(
            agent.workspaceId,
            agent.lifecycle === "running" ||
              agent.lifecycle === "initializing" ||
              agent.pendingPermissions.size > 0,
            agent.updatedAt.toISOString(),
          );
      // A persisted running status without a corresponding live owner remains protected.
      const records = (await options.workspaces.listAll())
        .filter((workspace) => !workspace.archivedAt)
        .slice(0, 500);
      for (const workspace of records) {
        for (const agent of await options.agentStorage.listByWorkspace(workspace.workspaceId)) {
          if (!agent.archivedAt && !liveIds.has(agent.id))
            add(
              workspace.workspaceId,
              agent.lastStatus === "running" || agent.lastStatus === "initializing",
              agent.updatedAt,
            );
        }
        authority.assertCurrent();
      }
      return [...byWorkspace.values()];
    },
    listWorkspaceActivity: options.activity,
    async readGitEvidence(workspace, input) {
      await authorizeRecord(workspace);
      const signal = input.signal
        ? AbortSignal.any([input.signal, authority.signal])
        : authority.signal;
      const snapshot = await options.git.getSnapshot(workspace.cwd, {
        force: input.force,
        includeForge: true,
        reason: "workspace-cleanup",
      });
      signal.throwIfAborted();
      await authorizeRecord(workspace);
      const git = snapshot.git;
      if (!git.isGit)
        return {
          state: "not-git",
          review: "unknown",
          ahead: null,
          behind: null,
          checkedAt: new Date().toISOString(),
          headOid: null,
          checkoutIdentity: null,
          mergedIntoBase: null,
        };
      const admission = {
        cwd: workspace.cwd,
        signal,
        beforeSpawn: () => authority.assertCurrent(),
        envOverlay: { GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" },
      };
      const head = (
        await runGitCommand(["rev-parse", "--verify", "HEAD"], admission)
      ).stdout.trim();
      const gitDir = (
        await runGitCommand(["rev-parse", "--absolute-git-dir"], admission)
      ).stdout.trim();
      const checkout = await realpath(workspace.cwd);
      const base = await options.git.resolveDefaultBranch(workspace.cwd);
      let mergedIntoBase: boolean | null = null;
      if (base) {
        const merged = await runGitCommand(["merge-base", "--is-ancestor", head, base], {
          ...admission,
          acceptExitCodes: [0, 1, 128],
        });
        if (merged.exitCode === 0) mergedIntoBase = true;
        else if (merged.exitCode === 1) mergedIntoBase = false;
      }
      await authorizeRecord(workspace);
      let state: "unknown" | "dirty" | "clean" = "unknown";
      if (git.isDirty !== null) state = git.isDirty ? "dirty" : "clean";
      let review: "unknown" | "merged" | "open" | "none" = "none";
      if (snapshot.forge.error) review = "unknown";
      else if (snapshot.forge.pullRequest?.isMerged) review = "merged";
      else if (snapshot.forge.pullRequest?.state === "OPEN") review = "open";
      return {
        state,
        review,
        ahead: git.hasRemote ? git.aheadOfOrigin : null,
        behind: git.behindOfOrigin,
        checkedAt: new Date().toISOString(),
        headOid: /^[a-f0-9]{40,64}$/i.test(head) ? head : null,
        checkoutIdentity: createHash("sha256")
          .update(JSON.stringify([checkout, gitDir]))
          .digest("hex"),
        mergedIntoBase,
      };
    },
  };
  const inspect = createCleanupArchiveInspectionPort(dependencies);
  const archive = createCleanupArchiveAdapter({
    inspect,
    async getRecord(id) {
      const record = await options.workspaces.get(id);
      return record?.projectId ? { ...record, projectId: record.projectId } : null;
    },
    async archive(request, hooks) {
      const original = await options.workspaces.get(request.workspaceId);
      if (!original || original.archivedAt || original.projectId !== request.projectId)
        throw new Error("WORKSPACE_CLEANUP_STALE");
      try {
        return await options.archive(request, {
          ...hooks,
          signal: hooks.signal
            ? AbortSignal.any([hooks.signal, authority.signal])
            : authority.signal,
          assertCurrent: () => {
            authority.assertCurrent();
            hooks.assertCurrent();
          },
          async onRecordArchived(record) {
            ownArchived.set(record.workspaceId, { archivedAt: record.archivedAt, original });
            await hooks.onRecordArchived(record);
          },
        });
      } finally {
        ownArchived.delete(request.workspaceId);
      }
    },
  });
  return createWorkspaceCleanupFeature({
    dependencies,
    archive,
    logger: options.logger,
    authorization: { canScan: authority.allowed, canRemove: authority.allowed },
    isActive: authority.allowed,
    emit: options.emit,
  });
}
