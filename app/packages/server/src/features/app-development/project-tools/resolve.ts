import type { StreamResolvedAppLaunchDocument } from "@getpaseo/protocol/remote-desktop";

export interface ProjectToolDocumentPorts {
  allowed(): boolean;
  getProject(id: string): Promise<{ rootPath: string; archivedAt?: string | null } | null>;
  getWorkspace(
    id: string,
  ): Promise<{ projectId: string; cwd: string; archivedAt?: string | null } | null>;
  /** Existing project filesystem gateway; never resolve a client absolute path. */
  resolveTarget(
    input: { root: string; relativePath: string },
    kind: "file" | "project",
  ): Promise<{ absolutePath: string; projectRoot: string }>;
}

type LaunchWorkspace = Awaited<ReturnType<ProjectToolDocumentPorts["getWorkspace"]>>;
function requireWorkspace(workspace: LaunchWorkspace, projectId: string) {
  if (!workspace || workspace.archivedAt || workspace.projectId !== projectId)
    throw new Error("STREAM_ACCESS_DENIED");
  return workspace;
}
async function readWorkspace(
  document: { projectId: string; workspaceId?: string },
  ports: ProjectToolDocumentPorts,
) {
  if (!document.workspaceId) return null;
  return requireWorkspace(await ports.getWorkspace(document.workspaceId), document.projectId);
}

/** Resolve only after admission, then recheck live project identity and authority. */
export async function resolveProjectToolDocument(
  document: { projectId: string; workspaceId?: string; relativePath?: string },
  ports: ProjectToolDocumentPorts,
): Promise<StreamResolvedAppLaunchDocument> {
  const assertAllowed = () => {
    if (!ports.allowed()) throw new Error("STREAM_ACCESS_DENIED");
  };
  assertAllowed();
  const project = await ports.getProject(document.projectId);
  assertAllowed();
  if (!project || project.archivedAt) throw new Error("STREAM_ACCESS_DENIED");
  const workspace = await readWorkspace(document, ports);
  assertAllowed();
  const kind = document.relativePath === undefined ? "project" : "file";
  const file = await ports.resolveTarget(
    { root: workspace?.cwd ?? project.rootPath, relativePath: document.relativePath ?? "." },
    kind,
  );
  const current = await ports.getProject(document.projectId);
  const currentWorkspace = await readWorkspace(document, ports);
  assertAllowed();
  if (!current || current.archivedAt || current.rootPath !== project.rootPath)
    throw new Error("STREAM_REVOKED");
  if (currentWorkspace?.cwd !== workspace?.cwd) throw new Error("STREAM_REVOKED");
  return {
    projectId: document.projectId,
    kind,
    projectRoot: file.projectRoot,
    absolutePath: file.absolutePath,
  };
}
