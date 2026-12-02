import { createHash } from "node:crypto";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import {
  readExplorerFileBytes,
  readExplorerFileSnapshotSync,
  assertDeveloperWorkspaceFileAccess,
  assertDeveloperWorkspaceFileAccessSync,
} from "../../../server/file-explorer/index.js";
import { ManagerError, type ManagerAuthority } from "../manager/index.js";
import type { ManagerFileReference } from "./evidence.js";

/** Reuses the filesystem gateway; per-project mutation fences never invalidate another project. */
export function createManagerFileAccess(ports: {
  hostId: string;
  projects: ProjectRegistry;
  workspaces: WorkspaceRegistry;
}) {
  const projectGeneration = new Map<string, number>();
  const workspaceGeneration = new Map<string, number>();
  const roots = new Map<string, { root: string; assertCurrent(): void }>();
  const projectStop = ports.projects.subscribeToMutations?.((mutation) => {
    projectGeneration.set(mutation.projectId, (projectGeneration.get(mutation.projectId) ?? 0) + 1);
  });
  const workspaceStop = ports.workspaces.subscribeToMutations?.((mutation) => {
    workspaceGeneration.set(
      mutation.workspaceId,
      (workspaceGeneration.get(mutation.workspaceId) ?? 0) + 1,
    );
  });
  let closed = false;
  const key = (ref: ManagerFileReference) =>
    JSON.stringify([ref.hostId, ref.projectId, ref.workspaceId]);
  const authorize = (ref: ManagerFileReference, authority: ManagerAuthority) => {
    if (closed || ref.hostId !== ports.hostId || !projectStop || !workspaceStop)
      throw new ManagerError("MANAGER_UNAVAILABLE");
    authority.assertScope({
      kind: "project",
      projectId: ref.projectId,
      workspaceId: ref.workspaceId,
      agentId: "manager-file",
    });
  };
  const capture = async (ref: ManagerFileReference, authority: ManagerAuthority) => {
    authorize(ref, authority);
    const p = projectGeneration.get(ref.projectId) ?? 0;
    const w = workspaceGeneration.get(ref.workspaceId) ?? 0;
    const assertCurrent = () => {
      if (
        closed ||
        p !== (projectGeneration.get(ref.projectId) ?? 0) ||
        w !== (workspaceGeneration.get(ref.workspaceId) ?? 0)
      )
        throw new ManagerError("MANAGER_PLACEMENT_CHANGED");
    };
    const workspace = await ports.workspaces.get(ref.workspaceId);
    const project = await ports.projects.get(ref.projectId);
    authorize(ref, authority);
    assertCurrent();
    if (
      !workspace ||
      workspace.archivedAt ||
      !project ||
      project.archivedAt ||
      workspace.projectId !== project.projectId
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    const result = { root: workspace.cwd, assertCurrent };
    roots.set(key(ref), result);
    return result;
  };
  return {
    async capturePlacement(ref: ManagerFileReference, authority: ManagerAuthority) {
      await capture(ref, authority);
    },
    assertPlacement(ref: ManagerFileReference, authority: ManagerAuthority) {
      authorize(ref, authority);
      const scope = roots.get(key(ref));
      if (!scope) throw new ManagerError("MANAGER_SCOPE_INVALID");
      scope.assertCurrent();
    },
    async readFile(ref: ManagerFileReference, authority: ManagerAuthority, maxBytes: number) {
      const scope = await capture(ref, authority);
      const input = { root: scope.root, relativePath: ref.path };
      if (authority.principalKey !== "owner") await assertDeveloperWorkspaceFileAccess(input);
      authorize(ref, authority);
      scope.assertCurrent();
      const file = await readExplorerFileBytes({ ...input, maxBytes });
      authorize(ref, authority);
      scope.assertCurrent();
      return file;
    },
    async authorizeFile(ref: ManagerFileReference, authority: ManagerAuthority) {
      const scope = await capture(ref, authority);
      if (authority.principalKey !== "owner")
        await assertDeveloperWorkspaceFileAccess({ root: scope.root, relativePath: ref.path });
      authorize(ref, authority);
      scope.assertCurrent();
    },
    snapshotFile(ref: ManagerFileReference, authority: ManagerAuthority, maxBytes: number) {
      authorize(ref, authority);
      const scope = roots.get(key(ref));
      if (!scope) throw new ManagerError("MANAGER_SCOPE_INVALID");
      scope.assertCurrent();
      const input = { root: scope.root, relativePath: ref.path };
      if (authority.principalKey !== "owner") assertDeveloperWorkspaceFileAccessSync(input);
      const file = readExplorerFileSnapshotSync(input, maxBytes);
      if (authority.principalKey !== "owner") assertDeveloperWorkspaceFileAccessSync(input);
      authorize(ref, authority);
      scope.assertCurrent();
      return file;
    },
    assertFile(
      ref: ManagerFileReference,
      authority: ManagerAuthority,
      revision: string,
      digest: string,
      maxBytes: number,
    ) {
      const scope = roots.get(key(ref));
      authorize(ref, authority);
      if (!scope) throw new ManagerError("MANAGER_SCOPE_INVALID");
      scope.assertCurrent();
      const input = { root: scope.root, relativePath: ref.path };
      if (authority.principalKey !== "owner") assertDeveloperWorkspaceFileAccessSync(input);
      const file = readExplorerFileSnapshotSync(input, maxBytes);
      if (authority.principalKey !== "owner") assertDeveloperWorkspaceFileAccessSync(input);
      if (
        revision !== file.revision ||
        createHash("sha256").update(file.bytes).digest("hex") !== digest
      )
        throw new ManagerError("MANAGER_RESULT_STALE");
      scope.assertCurrent();
    },
    dispose() {
      closed = true;
      projectStop?.();
      workspaceStop?.();
      roots.clear();
    },
  };
}
