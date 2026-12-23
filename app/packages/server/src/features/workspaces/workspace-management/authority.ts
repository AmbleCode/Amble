import type { EnvironmentScope } from "@getpaseo/protocol/workspace-environments";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import type { WorkspaceBoardAuthority } from "../../work-tracking/workspace-board/index.js";
import { createWorkspaceBoardAuthority } from "./board-authority.js";
import type { WorkspaceManagementAuthority } from "./session.js";

type ProjectSource = Pick<ProjectRegistry, "get" | "capturePlacement" | "subscribeToMutations">;
type WorkspaceSource = Pick<WorkspaceRegistry, "get" | "capturePlacement" | "subscribeToMutations">;

export interface WorkspaceManagementAuthorityPorts {
  sessionId: string;
  callerId: string;
  /** Current owner authority AND at least one attached client source. */
  allowed: () => boolean;
  /** Owner authority for board edits, and at least one attached client source. */
  allowsBoard: () => boolean;
  allowsProject: () => boolean;
  projects: ProjectSource;
  workspaces: WorkspaceSource;
}

export interface WorkspaceManagementAuthoritySet {
  authority: WorkspaceManagementAuthority;
  boardAuthority: WorkspaceBoardAuthority;
}

/**
 * Builds the board authority and the per-session management authority over the host
 * registries. Project and workspace paths seen during the session feed revocation checks;
 * mutation epochs let the board invalidate stale reads without cancelling unrelated work.
 */
export function createWorkspaceManagementAuthority(
  ports: WorkspaceManagementAuthorityPorts,
): WorkspaceManagementAuthoritySet {
  const projectRoots = new Map<string, string>();
  const workspaceRoots = new Map<string, string>();
  const boardProjectEpochs = new Map<string, number>();
  const boardWorkspaceEpochs = new Map<string, number>();

  const boardAuthority = createWorkspaceBoardAuthority({
    callerId: ports.callerId,
    assertDeveloper: () => {
      if (!ports.allowsBoard()) throw new Error("WORKSPACE_BOARD_DENIED");
    },
    project: (id) => ports.projects.get(id),
    ...(ports.workspaces.capturePlacement && ports.projects.capturePlacement
      ? {
          capturePlacement: async (workspaceId: string, projectId: string) => {
            const workspace = await ports.workspaces.capturePlacement!(workspaceId);
            const project = await ports.projects.capturePlacement!(projectId);
            if (workspace.record.projectId !== projectId) throw new Error("NATIVE_TARGET_DENIED");
            return () => {
              workspace.assertCurrent();
              project.assertCurrent();
            };
          },
        }
      : {}),
    workspace: (id) => ports.workspaces.get(id),
    projectEpoch: (id) => boardProjectEpochs.get(id) ?? 0,
    workspaceEpoch: (id) => boardWorkspaceEpochs.get(id) ?? 0,
    allowsProject: async () => true,
    allowsWorkspace: async () => true,
    allowsProjectNow: () => true,
    rememberProject: (id, path) => {
      projectRoots.set(id, path);
    },
    rememberWorkspace: (id, path) => {
      workspaceRoots.set(id, path);
    },
  });

  const authority: WorkspaceManagementAuthority = {
    sessionId: ports.sessionId,
    callerId: ports.callerId,
    allowed: () => ports.allowed(),
    allowsProject: () => ports.allowsProject(),
    projectExists: async (projectId) => {
      const project = await ports.projects.get(projectId);
      if (project && !project.archivedAt) projectRoots.set(projectId, project.rootPath);
      return !!project && !project.archivedAt;
    },
    scopeExists: async (scope: EnvironmentScope) => {
      const workspace = await ports.workspaces.get(scope.workspaceId);
      if (workspace && !workspace.archivedAt) workspaceRoots.set(scope.workspaceId, workspace.cwd);
      return !!workspace && !workspace.archivedAt && workspace.projectId === scope.projectId;
    },
    subscribeScopes: (listener) => {
      const stopProject = ports.projects.subscribeToMutations?.((mutation) => {
        boardProjectEpochs.set(
          mutation.projectId,
          (boardProjectEpochs.get(mutation.projectId) ?? 0) + 1,
        );
        listener({
          projectId: mutation.projectId,
          revoked:
            mutation.kind !== "upsert" ||
            !mutation.project ||
            !!mutation.project.archivedAt ||
            (projectRoots.has(mutation.projectId) &&
              projectRoots.get(mutation.projectId) !== mutation.project.rootPath),
        });
      });
      const stopWorkspace = ports.workspaces.subscribeToMutations?.((mutation) => {
        boardWorkspaceEpochs.set(
          mutation.workspaceId,
          (boardWorkspaceEpochs.get(mutation.workspaceId) ?? 0) + 1,
        );
        listener({
          workspaceId: mutation.workspaceId,
          projectId: mutation.workspace?.projectId ?? undefined,
          revoked:
            mutation.kind !== "upsert" ||
            !mutation.workspace ||
            !!mutation.workspace.archivedAt ||
            (workspaceRoots.has(mutation.workspaceId) &&
              workspaceRoots.get(mutation.workspaceId) !== mutation.workspace.cwd),
        });
      });
      return () => {
        stopProject?.();
        stopWorkspace?.();
      };
    },
  };

  return { authority, boardAuthority };
}
