import type { WorkspaceBoardAuthority } from "../../work-tracking/workspace-board/index.js";

export interface WorkspaceBoardAuthorityOptions {
  callerId: string;
  /** Read the current Session admission; never capture a connection-time grant. */
  assertDeveloper(): void;
  project(projectId: string): Promise<{ rootPath: string; archivedAt: string | null } | null>;
  workspace(workspaceId: string): Promise<{
    projectId: string | null;
    cwd: string;
    archivedAt: string | null;
  } | null>;
  /** Session-owned registry notification epochs, including removal and root changes. */
  projectEpoch(projectId: string): number;
  workspaceEpoch(workspaceId: string): number;
  allowsProject(projectId: string): Promise<boolean>;
  allowsWorkspace(workspaceId: string): Promise<boolean>;
  /** Synchronous current policy check for the final mutation/delivery fence. */
  allowsProjectNow(projectId: string): boolean;
  /** Synchronous observations for the existing registry owner; no admission is delegated. */
  rememberProject(projectId: string, rootPath: string): void;
  rememberWorkspace(workspaceId: string, cwd: string): void;
}

/**
 * Create once per Session and return the same object for requests and outgoing
 * responses. Session retains policy, registry subscriptions and lifetime ownership.
 * Each await must preserve its starting registry epochs before admission is cached.
 * Call assertCurrent synchronously after the last await and immediately before
 * persistence or emission; an earlier successful async assertion is insufficient.
 */
export function createWorkspaceBoardAuthority(
  options: WorkspaceBoardAuthorityOptions,
): WorkspaceBoardAuthority {
  const projects = new Map<string, number>();
  const workspaces = new Map<string, { projectId: string; projectEpoch: number; epoch: number }>();

  function deny(): never {
    throw new Error("WORKSPACE_BOARD_DENIED");
  }

  function projectCurrent(projectId: string, epoch: number): void {
    options.assertDeveloper();
    if (!options.allowsProjectNow(projectId) || options.projectEpoch(projectId) !== epoch) deny();
  }

  function workspaceCurrent(
    workspaceId: string,
    projectId: string,
    projectEpoch: number,
    epoch: number,
  ): void {
    projectCurrent(projectId, projectEpoch);
    if (options.workspaceEpoch(workspaceId) !== epoch) deny();
  }

  return {
    callerId: options.callerId,
    assertDeveloper: () => options.assertDeveloper(),
    async assertProject(projectId) {
      options.assertDeveloper();
      const epoch = options.projectEpoch(projectId);
      const project = await options.project(projectId);
      projectCurrent(projectId, epoch);
      if (!project || project.archivedAt !== null) deny();
      const rootPath = project.rootPath;
      const allowed = await options.allowsProject(projectId);
      projectCurrent(projectId, epoch);
      if (!allowed) deny();
      options.rememberProject(projectId, rootPath);
      projects.set(projectId, epoch);
    },
    async assertWorkspace(workspaceId, projectId) {
      options.assertDeveloper();
      const projectEpoch = options.projectEpoch(projectId);
      const epoch = options.workspaceEpoch(workspaceId);
      const workspace = await options.workspace(workspaceId);
      workspaceCurrent(workspaceId, projectId, projectEpoch, epoch);
      if (!workspace || workspace.archivedAt !== null || workspace.projectId !== projectId) deny();
      const cwd = workspace.cwd;
      const allowed = await options.allowsWorkspace(workspaceId);
      workspaceCurrent(workspaceId, projectId, projectEpoch, epoch);
      if (!allowed) deny();
      options.rememberWorkspace(workspaceId, cwd);
      workspaces.set(workspaceId, { projectId, projectEpoch, epoch });
    },
    assertCurrent(projectId, workspaceId) {
      const epoch = projects.get(projectId);
      // Epoch zero is a valid admission, so absence must be tested explicitly.
      options.assertDeveloper();
      if (epoch === undefined) deny();
      projectCurrent(projectId, epoch);
      if (workspaceId !== undefined) {
        const admitted = workspaces.get(workspaceId);
        if (!admitted || admitted.projectId !== projectId || admitted.projectEpoch !== epoch)
          deny();
        workspaceCurrent(workspaceId, projectId, epoch, admitted.epoch);
      }
    },
  };
}
