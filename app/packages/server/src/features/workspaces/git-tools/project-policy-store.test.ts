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
import { createProjectGitPolicyStore } from "./project-policy-store.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});
async function fixture() {
  const root = await createTempDir("amble-local-policy-", { cleanup: "manual" }),
    cwd = path.join(root, "repo");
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
  const store = createProjectGitPolicyStore({
    projects,
    workspaces,
    owner: () => owner,
    active: () => active,
  })!;
  cleanups.push(async () => {
    store.dispose();
    await removeTempDir(root);
  });
  const save = async (entries: { ref: string; status: "protected" | "unprotected" }[]) => {
    const selected = await store.read("w");
    return store.set(
      "w",
      {
        kind: "projectGitPolicySet",
        projectId: "p",
        expectedRevision: selected.page.revision,
        entries,
        confirm: true,
      },
      async () => {},
    );
  };
  return {
    projects,
    workspaces,
    project,
    workspace,
    store,
    save,
    owner: (value: boolean) => {
      owner = value;
    },
    active: (value: boolean) => {
      active = value;
    },
  };
}
test("local decisions deny unknown/protected; explicit unprotected admits Developer mutation but not management or remote refs", async () => {
  const f = await fixture();
  await expect(f.store.admitBranchMutation("w", "refs/heads/topic")).rejects.toThrow(
    "PROTECTION_UNKNOWN",
  );
  await f.save([{ ref: "refs/heads/topic", status: "protected" }]);
  await expect(f.store.admitBranchMutation("w", "refs/heads/topic")).rejects.toThrow(
    "BRANCH_PROTECTED",
  );
  await f.save([{ ref: "refs/heads/topic", status: "unprotected" }]);
  f.owner(false);
  const admitted = await f.store.admitBranchMutation("w", "refs/heads/topic");
  (await admitted.confirm())();
  await expect(f.save([])).rejects.toThrow("OWNER_REQUIRED");
  expect(await f.store.protection("w", "refs/remotes/origin/topic")).toEqual({
    status: "unknown",
    source: null,
    revision: null,
  });
  f.active(false);
  expect(() => admitted.assertCurrent()).toThrow("DENIED");
});
test.each(["project archive", "project recreate", "workspace archive", "workspace recreate"])(
  "local decisions and synchronous launch proofs retire across %s even with identical restored fields",
  async (change) => {
    const f = await fixture();
    await f.save([{ ref: "refs/heads/topic", status: "unprotected" }]);
    const selected = await f.store.read("w"),
      admitted = await f.store.admitBranchMutation("w", "refs/heads/topic");
    const fence = await admitted.confirm();
    fence();
    if (change === "project archive") {
      await f.projects.archive("p", "archive");
      await f.projects.upsert(f.project);
    }
    if (change === "project recreate") {
      await f.projects.remove("p");
      await f.projects.upsert(f.project);
    }
    if (change === "workspace archive") {
      await f.workspaces.archive("w", "archive");
      await f.workspaces.upsert(f.workspace);
    }
    if (change === "workspace recreate") {
      await f.workspaces.remove("w");
      await f.workspaces.upsert(f.workspace);
    }
    expect(() => fence()).toThrow("UNAVAILABLE");
    await expect(f.store.confirm("w", selected)).rejects.toThrow("STALE");
    expect((await f.store.read("w")).sourceToken).not.toBe(selected.sourceToken);
  },
);
test("local CAS refuses another project and stale revisions, retires final proofs on policy edits and permits fresh recovery", async () => {
  const f = await fixture(),
    initial = await f.store.read("w");
  await expect(
    f.store.set(
      "w",
      {
        kind: "projectGitPolicySet",
        projectId: "other",
        expectedRevision: null,
        entries: [],
        confirm: true,
      },
      async () => {},
    ),
  ).rejects.toThrow("STALE");
  await f.save([{ ref: "refs/heads/topic", status: "unprotected" }]);
  const admitted = await f.store.admitBranchMutation("w", "refs/heads/topic"),
    fence = await admitted.confirm();
  await f.save([{ ref: "refs/heads/topic", status: "protected" }]);
  expect(() => fence()).toThrow("UNAVAILABLE");
  await expect(admitted.confirm()).rejects.toThrow("STALE");
  await expect(
    f.store.set(
      "w",
      {
        kind: "projectGitPolicySet",
        projectId: "p",
        expectedRevision: initial.page.revision,
        entries: [],
        confirm: true,
      },
      async () => {},
    ),
  ).rejects.toThrow("STALE");
  await f.save([{ ref: "refs/heads/topic", status: "unprotected" }]);
  (await (await f.store.admitBranchMutation("w", "refs/heads/topic")).confirm())();
});
test("local source requires retained lifecycle ports and disposal retires delivery", async () => {
  const f = await fixture(),
    selected = await f.store.read("w");
  expect(
    createProjectGitPolicyStore({
      projects: f.projects,
      workspaces: { get: f.workspaces.get.bind(f.workspaces) },
      active: () => true,
      owner: () => true,
    }),
  ).toBeUndefined();
  f.store.dispose();
  expect(() => selected.assertCurrent()).toThrow("DENIED");
  await expect(f.store.read("w")).rejects.toThrow("DENIED");
});
test("revocation during durable persistence retains UNKNOWN and never retries", async () => {
  const f = await fixture();
  let admissions = 0;
  await expect(
    f.store.set(
      "w",
      {
        kind: "projectGitPolicySet",
        projectId: "p",
        expectedRevision: null,
        entries: [],
        confirm: true,
      },
      async () => {
        if (++admissions === 3) f.owner(false);
      },
    ),
  ).rejects.toThrow("RESULT_UNKNOWN");
  expect(admissions).toBe(3);
  expect((await f.projects.readGitPolicy("p", f.project.rootPath))?.revision).toBeTruthy();
});
