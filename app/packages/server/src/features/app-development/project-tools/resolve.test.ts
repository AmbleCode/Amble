import { afterEach, expect, test, vi } from "vitest";
import { mkdir, writeFile, symlink, realpath } from "node:fs/promises";
import { join } from "node:path";
import { resolveExplorerLaunchTarget } from "../../../server/file-explorer/service.js";
import { resolveProjectToolDocument, type ProjectToolDocumentPorts } from "./resolve.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});
async function setup() {
  const temp = await createTempDir("amble-project-tools-", { cleanup: "manual" });
  roots.push(temp);
  const root = await realpath(temp);
  const repo = join(root, "repo");
  const worktree = join(root, "worktree");
  await mkdir(repo);
  await mkdir(worktree);
  await writeFile(join(worktree, "poster.psd"), "fixture");
  const ports: ProjectToolDocumentPorts = {
    allowed: () => true,
    getProject: async () => ({ rootPath: repo }),
    getWorkspace: async () => ({ projectId: "project", cwd: worktree }),
    resolveTarget: resolveExplorerLaunchTarget,
  };
  return { ports, repo, worktree, root };
}
test("selected worktree file and project folder use the registered workspace and existing gateway", async () => {
  const { ports, worktree } = await setup();
  expect(
    await resolveProjectToolDocument(
      { projectId: "project", workspaceId: "workspace", relativePath: "poster.psd" },
      ports,
    ),
  ).toEqual({
    projectId: "project",
    kind: "file",
    projectRoot: worktree,
    absolutePath: join(worktree, "poster.psd"),
  });
  expect(
    await resolveProjectToolDocument({ projectId: "project", workspaceId: "workspace" }, ports),
  ).toEqual({
    projectId: "project",
    kind: "project",
    projectRoot: worktree,
    absolutePath: worktree,
  });
});
test("denies authority before any project/filesystem lookup", async () => {
  const { ports } = await setup();
  ports.allowed = () => false;
  ports.getProject = vi.fn();
  await expect(resolveProjectToolDocument({ projectId: "project" }, ports)).rejects.toThrow(
    "STREAM_ACCESS_DENIED",
  );
  expect(ports.getProject).not.toHaveBeenCalled();
});
test("denies sibling/archived workspaces, traversal, absolute input and junction escapes", async () => {
  const { ports, worktree, repo } = await setup();
  ports.getWorkspace = async () => ({ projectId: "sibling", cwd: worktree });
  await expect(
    resolveProjectToolDocument({ projectId: "project", workspaceId: "workspace" }, ports),
  ).rejects.toThrow("STREAM_ACCESS_DENIED");
  ports.getWorkspace = async () => ({ projectId: "project", cwd: worktree, archivedAt: "now" });
  await expect(
    resolveProjectToolDocument({ projectId: "project", workspaceId: "workspace" }, ports),
  ).rejects.toThrow("STREAM_ACCESS_DENIED");
  ports.getWorkspace = async () => ({ projectId: "project", cwd: worktree });
  for (const relativePath of ["../../repo/outside.psd", join(repo, "outside.psd")])
    await expect(
      resolveProjectToolDocument(
        { projectId: "project", workspaceId: "workspace", relativePath },
        ports,
      ),
    ).rejects.toThrow();
  await writeFile(join(repo, "outside.psd"), "outside");
  await symlink(repo, join(worktree, "escape"), process.platform === "win32" ? "junction" : "dir");
  await expect(
    resolveProjectToolDocument(
      { projectId: "project", workspaceId: "workspace", relativePath: "escape/outside.psd" },
      ports,
    ),
  ).rejects.toThrow();
});
test("late revocation and changed workspace identity fence the resolved launch", async () => {
  const { ports, worktree, repo } = await setup();
  let allowed = true;
  ports.allowed = () => allowed;
  ports.resolveTarget = async () => {
    allowed = false;
    return { projectRoot: worktree, absolutePath: worktree };
  };
  await expect(
    resolveProjectToolDocument({ projectId: "project", workspaceId: "workspace" }, ports),
  ).rejects.toThrow("STREAM_ACCESS_DENIED");
  allowed = true;
  ports.resolveTarget = resolveExplorerLaunchTarget;
  let calls = 0;
  ports.getWorkspace = async () => ({ projectId: "project", cwd: ++calls === 1 ? worktree : repo });
  await expect(
    resolveProjectToolDocument({ projectId: "project", workspaceId: "workspace" }, ports),
  ).rejects.toThrow("STREAM_REVOKED");
});
