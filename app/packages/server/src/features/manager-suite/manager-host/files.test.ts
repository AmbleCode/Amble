import { afterEach, describe, expect, it } from "vitest";
import { mkdir, writeFile, rename, symlink, link } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import type {
  ProjectRegistry,
  WorkspaceRegistry,
  ProjectMutation,
  WorkspaceMutation,
} from "../../../server/workspace-registry.js";
import { createManagerFileAccess } from "./files.js";
import { captureManagerAuthority } from "./authority.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const owned: string[] = [];
afterEach(async () => {
  for (const target of owned.splice(0)) {
    const resolved = path.resolve(target);
    if (
      path.dirname(resolved) !== path.resolve(os.tmpdir()) ||
      !path.basename(resolved).startsWith("manager-files-")
    )
      throw new Error("Unexpected cleanup target");
    await removeTempDir(resolved);
  }
});
async function setup() {
  const root = await createTempDir("manager-files-", { cleanup: "manual" });
  owned.push(root);
  await mkdir(path.join(root, "docs"));
  await writeFile(path.join(root, "docs", "report.txt"), "authorized report");
  await writeFile(path.join(root, "other.txt"), "unrelated allowed source");
  let projectListener: (mutation: ProjectMutation) => void = () => {};
  let workspaceListener: (mutation: WorkspaceMutation) => void = () => {};
  const projects = {
    get: async (id: string) => ({ projectId: id, rootPath: root }),
    subscribeToMutations: (listener: typeof projectListener) => {
      projectListener = listener;
      return () => {};
    },
  } as unknown as ProjectRegistry;
  const workspaces = {
    get: async (id: string) => ({ workspaceId: id, projectId: "finance", cwd: root }),
    subscribeToMutations: (listener: typeof workspaceListener) => {
      workspaceListener = listener;
      return () => {};
    },
  } as unknown as WorkspaceRegistry;
  const authority = captureManagerAuthority(
    {
      principal: () => ({
        permissions: ["workspace.read", "workspace.write"],
        developer: { projectIds: ["finance"] },
      }),
    },
    { principalId: "device", origin: "user", requestId: "read" },
  );
  const files = createManagerFileAccess({ hostId: "host", projects, workspaces });
  const ref = {
    hostId: "host",
    projectId: "finance",
    workspaceId: "workspace",
    path: "docs/report.txt",
  };
  return {
    root,
    files,
    authority,
    ref,
    mutateProject(id: string) {
      projectListener({ kind: "remove", projectId: id, project: null });
    },
    mutateWorkspace(id: string) {
      workspaceListener({ kind: "remove", workspaceId: id, workspace: null });
    },
  };
}
describe("Manager current filesystem delivery", () => {
  it("denies a same-inode canonical alias into excluded sources while another source remains readable", async () => {
    const test = await setup();
    const before = await test.files.readFile(test.ref, test.authority, 65536);
    await mkdir(path.join(test.root, ".secret"));
    await rename(path.join(test.root, "docs"), path.join(test.root, ".secret", "docs"));
    await symlink(
      path.join(test.root, ".secret", "docs"),
      path.join(test.root, "docs"),
      process.platform === "win32" ? "junction" : "dir",
    );
    expect(() => test.files.snapshotFile(test.ref, test.authority, 65536)).toThrow(
      "DEVELOPER_SOURCE_DENIED",
    );
    const other = { ...test.ref, path: "other.txt" };
    expect((await test.files.readFile(other, test.authority, 65536)).bytes.length).toBeGreaterThan(
      0,
    );
    expect(before.revision).toBeTruthy();
    test.files.dispose();
  });
  it("denies a newly hardlinked document even when revision and content stay unchanged", async () => {
    const test = await setup();
    const before = await test.files.readFile(test.ref, test.authority, 65536);
    await link(path.join(test.root, "docs", "report.txt"), path.join(test.root, "copy.txt"));
    expect(() => test.files.snapshotFile(test.ref, test.authority, 65536)).toThrow(
      "DEVELOPER_SOURCE_DENIED",
    );
    expect(before.bytes.length).toBeGreaterThan(0);
    test.files.dispose();
  });
  it("fences only actual project/workspace mutations and retires all reads on disposal", async () => {
    const test = await setup();
    await test.files.readFile(test.ref, test.authority, 65536);
    test.mutateProject("unrelated");
    test.mutateWorkspace("unrelated-workspace");
    expect(test.files.snapshotFile(test.ref, test.authority, 65536).bytes.length).toBeGreaterThan(
      0,
    );
    test.mutateProject("finance");
    expect(() => test.files.snapshotFile(test.ref, test.authority, 65536)).toThrow(
      "MANAGER_PLACEMENT_CHANGED",
    );
    test.files.dispose();
    expect(() => test.files.snapshotFile(test.ref, test.authority, 65536)).toThrow(
      "MANAGER_UNAVAILABLE",
    );
  });
});
