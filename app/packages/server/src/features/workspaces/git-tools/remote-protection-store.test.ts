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
import { createRemoteProtectionStore } from "./remote-protection-store.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});
const key = { remote: "origin", destinationIdentity: "a".repeat(64), ref: "refs/heads/topic" };
async function fixture() {
  const root = await createTempDir("amble-remote-policy-source-", { cleanup: "manual" });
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
  let owner = true,
    active = true;
  const store = createRemoteProtectionStore({
    projects,
    workspaces,
    owner: () => owner,
    active: () => active,
  })!;
  cleanups.push(async () => {
    store.dispose();
    await removeTempDir(root);
  });
  return {
    projects,
    workspaces,
    project,
    workspace,
    store,
    owner: (value: boolean) => {
      owner = value;
    },
    active: (value: boolean) => {
      active = value;
    },
  };
}
test.each(["project archive", "project recreate", "workspace archive", "workspace recreate"])(
  "unknown remote protection review cannot cross %s even when all restored fields are identical",
  async (change) => {
    const f = await fixture(),
      observed = await f.store.read("w", key);
    expect(observed.decision).toBeNull();
    if (change === "project archive") {
      await f.projects.archive("p", "archival");
      await f.projects.upsert(f.project);
    }
    if (change === "project recreate") {
      await f.projects.remove("p");
      await f.projects.upsert(f.project);
    }
    if (change === "workspace archive") {
      await f.workspaces.archive("w", "archival");
      await f.workspaces.upsert(f.workspace);
    }
    if (change === "workspace recreate") {
      await f.workspaces.remove("w");
      await f.workspaces.upsert(f.workspace);
    }
    const authorize = async () => {};
    expect(() => observed.assertCurrent!()).toThrow("SOURCE_UNAVAILABLE");
    await expect(
      f.store.set("w", "p", key, null, "unprotected", authorize, observed.sourceToken),
    ).rejects.toThrow("SOURCE_UNAVAILABLE");
    expect(await f.projects.readRemoteProtection("p", f.project.rootPath, key)).toBeNull();
    const fresh = await f.store.read("w", key);
    expect(fresh.sourceToken).not.toBe(observed.sourceToken);
    await expect(
      f.store.set("w", "p", key, null, "protected", authorize, fresh.sourceToken),
    ).resolves.toMatchObject({ status: "protected" });
    expect((await f.store.read("w", key)).sourceToken).toBe(fresh.sourceToken);
  },
);
test("remote protection lifecycle owner denial and disposal refuse reads/writes", async () => {
  const f = await fixture();
  f.owner(false);
  await expect(f.store.read("w", key)).rejects.toThrow("OWNER_REQUIRED");
  f.owner(true);
  f.active(false);
  await expect(f.store.read("w", key)).rejects.toThrow("OWNER_REQUIRED");
  f.active(true);
  const observed = await f.store.read("w", key);
  f.store.dispose();
  expect(() => observed.assertCurrent!()).toThrow("OWNER_REQUIRED");
  await expect(
    f.store.set("w", "p", key, null, "unprotected", async () => {}, observed.sourceToken),
  ).rejects.toThrow("OWNER_REQUIRED");
});
test("private synchronous policy fence retires after a durable policy change while source token remains stable", async () => {
  const f = await fixture(),
    observed = await f.store.read("w", key);
  observed.assertCurrent!();
  await f.store.set("w", "p", key, null, "unprotected", async () => {}, observed.sourceToken);
  expect(() => observed.assertCurrent!()).toThrow("SOURCE_UNAVAILABLE");
  const fresh = await f.store.read("w", key);
  expect(fresh.sourceToken).toBe(observed.sourceToken);
  fresh.assertCurrent!();
  f.owner(false);
  expect(() => fresh.assertCurrent!()).toThrow("OWNER_REQUIRED");
  f.owner(true);
  f.active(false);
  expect(() => fresh.assertCurrent!()).toThrow("OWNER_REQUIRED");
});
test("remote protection refuses legacy registries without lifecycle ownership", async () => {
  const f = await fixture();
  expect(
    createRemoteProtectionStore({
      projects: f.projects,
      workspaces: { get: f.workspaces.get.bind(f.workspaces) },
      owner: () => true,
      active: () => true,
    }),
  ).toBeUndefined();
});
