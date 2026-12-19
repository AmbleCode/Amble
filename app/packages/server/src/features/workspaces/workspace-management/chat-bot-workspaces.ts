import { dirname } from "node:path";
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import { BOT_WORKSPACE_DOT_ID_KEY } from "@getpaseo/protocol/song-creation";

import { provisionChatDirectory } from "../../../server/session/workspace-provisioning/chat-directory.js";
import { provisionBotWorkspaceDirectory } from "../../../server/session/workspace-provisioning/song-bot-directory.js";
import type { WorkspaceGitService } from "../../../server/workspace-git-service.js";
import type {
  PersistedProjectRecord,
  PersistedWorkspaceRecord,
  ProjectRegistry,
  WorkspaceRegistry,
} from "../../../server/workspace-registry.js";
import { areEquivalentPaths } from "../../../utils/path.js";
import {
  botsHomeProject,
  nameBotsHomeProjects,
  reportBotsFolderInUse,
} from "./bots-home-project.js";

/** Amble-only workspace creation: the host-allocated Chats and Bots directories. */
export interface AmbleWorkspaceProvisioning {
  createChatWorkspace(
    paseoHome: string,
    context?: { expectsInitialAgent?: boolean },
  ): Promise<PersistedWorkspaceRecord>;
  createSongBotWorkspace(
    paseoHome: string,
    dotId: string,
    context?: { expectsInitialAgent?: boolean; title?: string | null },
  ): Promise<PersistedWorkspaceRecord>;
}

export function createAmbleWorkspaceProvisioning(deps: {
  workspaceGitService: Pick<WorkspaceGitService, "getCheckout">;
  workspaceRegistry: WorkspaceRegistry;
  projectRegistry: ProjectRegistry;
  findOrCreateProjectForDirectory(cwd: string): Promise<PersistedProjectRecord>;
  ensureWorkspaceRecordUnarchived(
    workspace: PersistedWorkspaceRecord,
  ): Promise<PersistedWorkspaceRecord>;
  createWorkspaceForDirectory(
    cwd: string,
    title?: string | null,
    projectId?: string,
    context?: {
      expectsInitialAgent?: boolean;
      background?: boolean;
      origin?: "bot-run" | "automation-run";
      metadata?: Record<string, JsonValue>;
    },
  ): Promise<PersistedWorkspaceRecord>;
}): AmbleWorkspaceProvisioning {
  const {
    workspaceGitService,
    workspaceRegistry,
    projectRegistry,
    findOrCreateProjectForDirectory,
    ensureWorkspaceRecordUnarchived,
    createWorkspaceForDirectory,
  } = deps;

  async function createChatWorkspace(
    paseoHome: string,
    context?: { expectsInitialAgent?: boolean },
  ): Promise<PersistedWorkspaceRecord> {
    return provisionChatDirectory(
      paseoHome,
      async (cwd) => {
        if ((await workspaceGitService.getCheckout(cwd)).isGit) {
          throw new Error("CHAT_WORKSPACE_CREATE_FAILED");
        }
        const workspaces = await workspaceRegistry.listAll();
        const existing = workspaces.find((workspace) => areEquivalentPaths(workspace.cwd, cwd));
        if (existing) {
          // A retained Chats workspace can outlive its project record. Repair its
          // owner at the host-allocated directory without replacing chat identity.
          if (!(await projectRegistry.get(existing.projectId))) {
            const project = await findOrCreateProjectForDirectory(cwd);
            const repaired = {
              ...existing,
              projectId: project.projectId,
              updatedAt: new Date().toISOString(),
            };
            for (const workspace of workspaces) {
              if (
                workspace.projectId === existing.projectId &&
                areEquivalentPaths(workspace.cwd, cwd)
              ) {
                await workspaceRegistry.upsert({
                  ...workspace,
                  projectId: project.projectId,
                  updatedAt: repaired.updatedAt,
                });
              }
            }
            return ensureWorkspaceRecordUnarchived(repaired);
          }
          return ensureWorkspaceRecordUnarchived(existing);
        }
        return createWorkspaceForDirectory(cwd, "Chats", undefined, context);
      },
      async (cwd) =>
        (await workspaceRegistry.listAll()).some((workspace) =>
          areEquivalentPaths(workspace.cwd, cwd),
        ) ||
        (await projectRegistry.list()).some((project) => areEquivalentPaths(project.rootPath, cwd)),
    );
  }

  /** The one project that holds Bots' folders, made on the first Bot workspace. */
  async function botsProject(paseoHome: string, cwd: string): Promise<PersistedProjectRecord> {
    return (
      (await botsHomeProject(paseoHome, projectRegistry)) ??
      (await findOrCreateProjectForDirectory(dirname(cwd)))
    );
  }

  async function createBotWorkspace(
    paseoHome: string,
    dotId: string,
    context?: { expectsInitialAgent?: boolean; title?: string | null },
  ): Promise<PersistedWorkspaceRecord> {
    return provisionBotWorkspaceDirectory(
      paseoHome,
      dotId,
      async (cwd) => {
        if ((await workspaceGitService.getCheckout(cwd)).isGit) {
          throw new Error("SONG_BOT_WORKSPACE_CREATE_FAILED");
        }
        const workspaces = await workspaceRegistry.listAll();
        const existing = workspaces.find((workspace) => areEquivalentPaths(workspace.cwd, cwd));
        if (existing) {
          const tagged =
            existing.metadata?.[BOT_WORKSPACE_DOT_ID_KEY] === dotId && existing.background
              ? existing
              : {
                  ...existing,
                  background: true,
                  metadata: { ...existing.metadata, [BOT_WORKSPACE_DOT_ID_KEY]: dotId },
                  updatedAt: new Date().toISOString(),
                };
          if (!(await projectRegistry.get(existing.projectId))) {
            const project = await botsProject(paseoHome, cwd);
            const repaired = {
              ...tagged,
              projectId: project.projectId,
              updatedAt: new Date().toISOString(),
            };
            await workspaceRegistry.upsert(repaired);
            await nameBotsHomeProjects(paseoHome, projectRegistry);
            return ensureWorkspaceRecordUnarchived(repaired);
          }
          if (tagged !== existing) await workspaceRegistry.upsert(tagged);
          await nameBotsHomeProjects(paseoHome, projectRegistry);
          return ensureWorkspaceRecordUnarchived(tagged);
        }
        const project = await botsProject(paseoHome, cwd);
        await nameBotsHomeProjects(paseoHome, projectRegistry);
        return createWorkspaceForDirectory(cwd, context?.title ?? "Bots", project.projectId, {
          expectsInitialAgent: context?.expectsInitialAgent,
          background: true,
          // This directory exists because a Bot run launched here. A reused
          // record keeps whatever origin it was created with.
          origin: "bot-run",
          metadata: { [BOT_WORKSPACE_DOT_ID_KEY]: dotId },
        });
      },
      async (cwd) =>
        (await workspaceRegistry.listAll()).some((workspace) =>
          areEquivalentPaths(workspace.cwd, cwd),
        ) ||
        (await projectRegistry.list()).some((project) => areEquivalentPaths(project.rootPath, cwd)),
      reportBotsFolderInUse,
    );
  }

  return { createChatWorkspace, createSongBotWorkspace: createBotWorkspace };
}
