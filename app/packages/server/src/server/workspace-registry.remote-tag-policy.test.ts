import { afterEach, expect, test } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createTestLogger } from "../test-utils/test-logger.js";
import { writeJsonFileAtomic } from "./atomic-file.js";
import { createPersistedProjectRecord, FileBackedProjectRegistry } from "./workspace-registry.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
});
const key = { remote: "origin", destinationIdentity: "a".repeat(64), ref: "refs/tags/release+é" };
async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-remote-tag-policy-"));
  roots.push(root);
  const file = path.join(root, "projects.json");
  const tagFile = `${file}.remote-tag-protection.json`;
  let beforeWrite = async () => {};
  let afterWrite = async () => {};
  let writes = 0;
  const registry = new FileBackedProjectRegistry(file, createTestLogger(), {
    writeRemoteTagPolicy: async (target, value) => {
      await beforeWrite();
      writes++;
      await writeJsonFileAtomic(target, value);
      await afterWrite();
    },
  });
  const project = createPersistedProjectRecord({
    projectId: "registered-project",
    rootPath: root,
    kind: "git",
    displayName: "Project",
    createdAt: "2026-10-10T00:00:00.000Z",
    updatedAt: "2026-10-10T00:00:00.000Z",
  });
  await registry.upsert(project);
  let allowed = true;
  const authorize = async () => {
    if (!allowed) throw new Error("GIT_TOOLS_OWNER_REQUIRED");
  };
  const read = (selected = key) =>
    registry.readRemoteTagProtection(project.projectId, root, selected);
  const set = (
    expectedRevision: string | null,
    status: "protected" | "unprotected" = "protected",
    selected = key,
    gate = authorize,
  ) =>
    registry.compareAndSetRemoteTagProtection({
      projectId: project.projectId,
      rootPath: root,
      key: selected,
      expectedRevision,
      status,
      authorize: gate,
    });
  return {
    root,
    file,
    tagFile,
    registry,
    project,
    read,
    set,
    writes: () => writes,
    allow: (value: boolean) => {
      allowed = value;
    },
    before: (callback: () => Promise<void>) => {
      beforeWrite = callback;
    },
    after: (callback: () => Promise<void>) => {
      afterWrite = callback;
    },
  };
}

test("tag decisions persist separately without changing old-host project bytes or branch decisions", async () => {
  const f = await fixture();
  const branchKey = { ...key, ref: "refs/heads/main" };
  const branch = await f.registry.compareAndSetRemoteProtection({
    projectId: f.project.projectId,
    rootPath: f.root,
    key: branchKey,
    expectedRevision: null,
    status: "protected",
    authorize: async () => {},
  });
  const original = await readFile(f.file);
  expect(await f.read()).toBeNull();
  const decision = await f.set(null, "unprotected");
  expect(await readFile(f.file)).toEqual(original);
  expect(await f.registry.readRemoteProtection(f.project.projectId, f.root, branchKey)).toEqual(
    branch,
  );
  const reloaded = new FileBackedProjectRegistry(f.file, createTestLogger());
  expect(await reloaded.readRemoteTagProtection(f.project.projectId, f.root, key)).toEqual(
    decision,
  );
  await reloaded.update(f.project.projectId, (record) => ({
    ...record,
    customName: "Old host ordinary save",
  }));
  expect(await reloaded.readRemoteTagProtection(f.project.projectId, f.root, key)).toEqual(
    decision,
  );
});

test("exact remote name destination and full tag ref retain independent decisions", async () => {
  const f = await fixture();
  const stored = await f.set(null, "unprotected");
  for (const other of [
    { ...key, remote: "backup" },
    { ...key, destinationIdentity: "b".repeat(64) },
    { ...key, ref: "refs/tags/other" },
  ]) {
    expect(await f.read(other)).toBeNull();
    await f.set(null, "protected", other);
  }
  expect(await f.read()).toEqual(stored);
  stored.status = "protected";
  const returned = await f.read();
  if (!returned) throw new Error("FIXTURE_POLICY_MISSING");
  returned.revision = "forged";
  expect((await f.read())?.status).toBe("unprotected");
  expect((await f.read())?.revision).not.toBe("forged");
});

test("same expected tag revision cannot commit twice under the shared project queue", async () => {
  const f = await fixture();
  const results = await Promise.allSettled([f.set(null), f.set(null, "unprotected")]);
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect(results.find((result) => result.status === "rejected")).toMatchObject({
    reason: expect.objectContaining({ message: "GIT_TOOLS_PROJECT_POLICY_STALE" }),
  });
  expect(f.writes()).toBe(1);
});

test("tag writes retire existing project observers and cannot forge policy through an ordinary project update", async () => {
  const f = await fixture();
  const mutations: string[] = [];
  f.registry.subscribeToMutations((event) => {
    mutations.push(event.projectId);
  });
  const stored = await f.set(null);
  expect(mutations).toEqual([f.project.projectId]);
  await f.registry.upsert({
    ...f.project,
    remoteProtection: [{ ...stored, ref: "refs/heads/forged" }],
  });
  expect(await f.read()).toEqual(stored);
  expect((await f.registry.get(f.project.projectId))?.remoteProtection).toBeUndefined();
});

test("tag policy requires an active exact-root git project and remains unknown for a new incarnation", async () => {
  const f = await fixture();
  const stored = await f.set(null);
  await f.registry.archive(f.project.projectId, "2026-10-10T01:00:00.000Z");
  await expect(f.read()).rejects.toThrow("PROJECT_POLICY_UNAVAILABLE");
  await f.registry.upsert(f.project);
  expect(await f.read()).toEqual(stored);
  await expect(
    f.registry.readRemoteTagProtection(f.project.projectId, path.join(f.root, "other"), key),
  ).rejects.toThrow("UNAVAILABLE");
  await f.registry.remove(f.project.projectId);
  await f.registry.upsert({ ...f.project, createdAt: "2026-10-10T02:00:00.000Z" });
  expect(await f.read()).toBeNull();
});

test("Owner denial precedes parsing and final write; post-write withdrawal is UNKNOWN without retry", async () => {
  const f = await fixture();
  f.allow(false);
  await expect(f.set(null, "protected", { ...key, ref: "invalid" })).rejects.toThrow(
    "OWNER_REQUIRED",
  );
  f.allow(true);
  let checks = 0;
  await expect(
    f.set(null, "protected", key, async () => {
      if (++checks === 2) throw new Error("GIT_TOOLS_OWNER_REQUIRED");
    }),
  ).rejects.toThrow("OWNER_REQUIRED");
  expect(f.writes()).toBe(0);
  f.after(async () => {
    f.allow(false);
  });
  await expect(f.set(null)).rejects.toThrow("RESULT_UNKNOWN");
  expect(f.writes()).toBe(1);
  f.allow(true);
  expect((await f.read())?.status).toBe("protected");
});

test("uncertain tag persistence denies tag authority without freezing unchanged project and branch owners", async () => {
  const f = await fixture();
  f.after(async () => {
    throw new Error("FIXTURE_DISK_UNCERTAIN");
  });
  await expect(f.set(null)).rejects.toThrow("RESULT_UNKNOWN");
  await expect(f.read()).rejects.toThrow("RESULT_UNKNOWN");
  await f.registry.update(f.project.projectId, (record) => ({
    ...record,
    customName: "Retained project",
  }));
  expect((await f.registry.get(f.project.projectId))?.customName).toBe("Retained project");
  expect(
    await f.registry.readRemoteProtection(f.project.projectId, f.root, {
      ...key,
      ref: "refs/heads/main",
    }),
  ).toBeNull();
  const reloaded = new FileBackedProjectRegistry(f.file, createTestLogger());
  expect((await reloaded.readRemoteTagProtection(f.project.projectId, f.root, key))?.status).toBe(
    "protected",
  );
});

test.each(["{", JSON.stringify({ version: 1, rows: [{ projectId: "p" }] })])(
  "corrupt retained tag policy refuses reads and writes without dropping project data: %s",
  async (bytes) => {
    const f = await fixture();
    await writeFile(f.tagFile, bytes);
    const before = await readFile(f.file);
    await expect(f.read()).rejects.toThrow("PROJECT_POLICY_UNAVAILABLE");
    await expect(f.set(null)).rejects.toThrow("PROJECT_POLICY_UNAVAILABLE");
    expect(await readFile(f.file)).toEqual(before);
    expect(await readFile(f.tagFile, "utf8")).toBe(bytes);
    expect(await f.registry.get(f.project.projectId)).not.toBeNull();
  },
);

test("tag and branch namespaces reject each other's full refs without creating persisted grants", async () => {
  const f = await fixture();
  await expect(f.set(null, "protected", { ...key, ref: "refs/heads/main" })).rejects.toThrow();
  await expect(
    f.registry.compareAndSetRemoteProtection({
      projectId: f.project.projectId,
      rootPath: f.root,
      key,
      expectedRevision: null,
      status: "unprotected",
      authorize: async () => {},
    }),
  ).rejects.toThrow();
  expect(f.writes()).toBe(0);
  expect(await f.read()).toBeNull();
});
