import { afterEach, expect, test } from "vitest";
import path from "node:path";
import { mkdir } from "node:fs/promises";
import {
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
} from "../../../server/workspace-registry.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { createSubmoduleLifecycle } from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const dispose of cleanups.splice(0)) await dispose();
});
async function fixture() {
  const root = await createTempDir("amble-submodule-lifecycle-", { cleanup: "manual" });
  const cwd = path.join(root, "repo");
  await mkdir(cwd);
  const projects = new FileBackedProjectRegistry(
    path.join(root, "projects.json"),
    createTestLogger(),
  );
  const workspaces = new FileBackedWorkspaceRegistry(
    path.join(root, "workspaces.json"),
    createTestLogger(),
  );
  const project = createPersistedProjectRecord({
    projectId: "p",
    rootPath: cwd,
    kind: "git",
    displayName: "Project",
    createdAt: "creation",
    updatedAt: "creation",
  });
  const workspace = createPersistedWorkspaceRecord({
    workspaceId: "w",
    projectId: "p",
    cwd,
    kind: "local_checkout",
    displayName: "Work",
    createdAt: "creation",
    updatedAt: "creation",
  });
  await projects.upsert(project);
  await workspaces.upsert(workspace);
  let active = true;
  const lifecycle = createSubmoduleLifecycle({ projects, workspaces, active: () => active })!;
  cleanups.push(async () => {
    lifecycle.dispose();
    await removeTempDir(root);
  });
  return {
    projects,
    workspaces,
    project,
    workspace,
    lifecycle,
    active: (value: boolean) => {
      active = value;
    },
  };
}

test.each(["project", "workspace"] as const)(
  "actual %s archive/restore retires the original launch fence and review epoch",
  async (kind) => {
    const f = await fixture();
    const original = await f.lifecycle.capture("w");
    original.assertCurrent();
    if (kind === "project") {
      await f.projects.upsert({ ...f.project, archivedAt: "archived" });
      await expect(f.lifecycle.capture("w")).rejects.toThrow("SUBMODULE_STALE_SELECTION");
      await f.projects.upsert(f.project);
    } else {
      await f.workspaces.upsert({ ...f.workspace, archivedAt: "archived" });
      await expect(f.lifecycle.capture("w")).rejects.toThrow("SUBMODULE_STALE_SELECTION");
      await f.workspaces.upsert(f.workspace);
    }
    expect(() => original.assertCurrent()).toThrow("SUBMODULE_STALE_SELECTION");
    const fresh = await f.lifecycle.capture("w");
    expect(fresh.token).not.toBe(original.token);
    fresh.assertCurrent();
  },
);

test("live authority withdrawal and disposal refuse a synchronous guard without Git or a new registry owner", async () => {
  const f = await fixture();
  const selected = await f.lifecycle.capture("w");
  f.active(false);
  expect(() => selected.assertCurrent()).toThrow("GIT_TOOLS_DENIED");
  await expect(f.lifecycle.capture("w")).rejects.toThrow("GIT_TOOLS_DENIED");
  f.lifecycle.dispose();
  f.active(true);
  expect(() => selected.assertCurrent()).toThrow("GIT_TOOLS_DENIED");
  await expect(f.lifecycle.capture("w")).rejects.toThrow("GIT_TOOLS_DENIED");
});
