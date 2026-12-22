import { realpath } from "node:fs/promises";
import { createHash } from "node:crypto";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";

export interface GitPolicySourcePorts {
  projects: Pick<ProjectRegistry, "get" | "subscribeToMutations">;
  workspaces: Pick<WorkspaceRegistry, "get" | "subscribeToMutations">;
}

/** Shared private lifecycle binding for local and per-destination policy adapters. */
export function createGitPolicySource(
  ports: GitPolicySourcePorts,
  authorize: () => void,
  unavailable: () => never,
  denied: () => never,
) {
  const { projects, workspaces } = ports;
  if (!projects.subscribeToMutations || !workspaces.subscribeToMutations) return undefined;
  let closed = false;
  const projectsSeen = new Map<string, string>();
  const projectEpoch = new Map<string, number>();
  const mutationEpoch = new Map<string, number>();
  const workspaceEpoch = new Map<string, number>();
  const projectIdentity = (project: Awaited<ReturnType<ProjectRegistry["get"]>>) =>
    project
      ? JSON.stringify([
          project.projectId,
          project.rootPath,
          project.kind,
          project.createdAt,
          project.archivedAt,
        ])
      : "removed";
  const stopProjects = projects.subscribeToMutations((mutation) => {
    mutationEpoch.set(mutation.projectId, (mutationEpoch.get(mutation.projectId) ?? 0) + 1);
    const identity = projectIdentity(mutation.project);
    if (projectsSeen.get(mutation.projectId) !== identity)
      projectEpoch.set(mutation.projectId, (projectEpoch.get(mutation.projectId) ?? 0) + 1);
    projectsSeen.set(mutation.projectId, identity);
  });
  const stopWorkspaces = workspaces.subscribeToMutations((mutation) => {
    workspaceEpoch.set(mutation.workspaceId, (workspaceEpoch.get(mutation.workspaceId) ?? 0) + 1);
  });
  const admit = () => {
    if (closed) denied();
    authorize();
  };
  const source = async (workspaceId: string) => {
    admit();
    const workspace = await workspaces.get(workspaceId);
    admit();
    if (!workspace || workspace.archivedAt || !workspace.projectId) unavailable();
    const project = await projects.get(workspace.projectId);
    admit();
    if (!project || project.archivedAt || project.kind !== "git") unavailable();
    if (!projectsSeen.has(project.projectId))
      projectsSeen.set(project.projectId, projectIdentity(project));
    const root = await realpath(project.rootPath);
    const cwd = await realpath(workspace.cwd);
    admit();
    return {
      projectId: project.projectId,
      rootPath: project.rootPath,
      root,
      cwd,
      projectIdentity: projectIdentity(project),
      projectEpoch: projectEpoch.get(project.projectId) ?? 0,
      workspaceIdentity: JSON.stringify([
        workspace.workspaceId,
        workspace.projectId,
        workspace.createdAt,
        workspace.updatedAt,
        workspace.kind,
        workspace.archivedAt,
      ]),
      workspaceEpoch: workspaceEpoch.get(workspaceId) ?? 0,
    };
  };
  const token = (value: Awaited<ReturnType<typeof source>>) =>
    createHash("sha256").update(JSON.stringify(value)).digest("hex");
  return {
    capture: async (workspaceId: string) => token(await source(workspaceId)),
    async read<T>(workspaceId: string, read: (projectId: string, rootPath: string) => Promise<T>) {
      const before = await source(workspaceId);
      const policyEpoch = mutationEpoch.get(before.projectId) ?? 0;
      const value = await read(before.projectId, before.rootPath);
      const after = await source(workspaceId);
      const assertCurrent = () => {
        admit();
        if (
          (mutationEpoch.get(before.projectId) ?? 0) !== policyEpoch ||
          (projectEpoch.get(before.projectId) ?? 0) !== before.projectEpoch ||
          (workspaceEpoch.get(workspaceId) ?? 0) !== before.workspaceEpoch
        )
          unavailable();
      };
      if (JSON.stringify(before) !== JSON.stringify(after)) unavailable();
      assertCurrent();
      return { projectId: before.projectId, value, sourceToken: token(before), assertCurrent };
    },
    async set<T>(
      workspaceId: string,
      projectId: string,
      sourceToken: string,
      authorizeWrite: () => Promise<void>,
      write: (rootPath: string, confirm: () => Promise<void>) => Promise<T>,
    ) {
      const before = await source(workspaceId);
      if (before.projectId !== projectId || token(before) !== sourceToken) unavailable();
      const confirm = async () => {
        await authorizeWrite();
        const current = await source(workspaceId);
        if (JSON.stringify(before) !== JSON.stringify(current)) unavailable();
      };
      return write(before.rootPath, confirm);
    },
    dispose() {
      closed = true;
      stopProjects();
      stopWorkspaces();
      projectsSeen.clear();
      projectEpoch.clear();
      mutationEpoch.clear();
      workspaceEpoch.clear();
    },
  };
}
