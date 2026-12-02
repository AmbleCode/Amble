import { afterEach, expect, test } from "vitest";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createTestLogger } from "../test-utils/test-logger.js";
import { writeJsonFileAtomic } from "./atomic-file.js";
import {
  createPersistedProjectRecord,
  FileBackedProjectRegistry,
  type PersistedProjectRecord,
  type ProjectGitPolicyEntry,
} from "./workspace-registry.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
});
async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-project-policy-"));
  roots.push(root);
  const repository = path.join(root, "repository");
  await mkdir(repository);
  const file = path.join(root, "host", "projects.json");
  let writes = 0;
  let beforeWrite = async () => {};
  let afterWrite = async () => {};
  const registry = new FileBackedProjectRegistry(file, createTestLogger(), {
    writeRecords: async (destination, records) => {
      await beforeWrite();
      writes += 1;
      await writeJsonFileAtomic(destination, records);
      await afterWrite();
    },
  });
  const record = createPersistedProjectRecord({
    projectId: "registered-project",
    rootPath: repository,
    kind: "git",
    displayName: "Project",
    createdAt: "2026-10-09T00:00:00.000Z",
    updatedAt: "2026-10-09T00:00:00.000Z",
  });
  await registry.upsert(record);
  writes = 0;
  let permitted = true;
  let admissions = 0;
  const authorize = async () => {
    admissions += 1;
    if (!permitted) throw new Error("GIT_TOOLS_DENIED");
  };
  const entries: ProjectGitPolicyEntry[] = [{ ref: "refs/heads/main", status: "protected" }];
  const set = (expectedRevision: string | null, values = entries, gate = authorize) =>
    registry.compareAndSetGitPolicy({
      projectId: record.projectId,
      rootPath: repository,
      expectedRevision,
      entries: values,
      authorize: gate,
    });
  return {
    root,
    repository,
    file,
    registry,
    record,
    entries,
    set,
    policy: () => registry.readGitPolicy(record.projectId, repository),
    writes: () => writes,
    admissions: () => admissions,
    authorize,
    allow: (value: boolean) => {
      permitted = value;
    },
    before: (callback: () => Promise<void>) => {
      beforeWrite = callback;
    },
    after: (callback: () => Promise<void>) => {
      afterWrite = callback;
    },
  };
}

test("policy is absent by default and explicit Owner decisions persist through the actual atomic registry", async () => {
  const f = await fixture();
  expect(await f.policy()).toBeNull();
  const result = await f.set(null, [
    { ref: "refs/heads/main", status: "protected" },
    { ref: "refs/heads/café+topic", status: "unprotected" },
  ]);
  expect(result.version).toBe(1);
  expect(result.revision).toMatch(/^[0-9a-f-]{36}$/);
  expect(f.writes()).toBe(1);
  expect(f.admissions()).toBe(3);
  const reloaded = new FileBackedProjectRegistry(f.file, createTestLogger());
  expect(await reloaded.readGitPolicy(f.record.projectId, f.repository)).toEqual(result);
  expect(result.entries.some((entry) => entry.ref === "refs/heads/unspecified")).toBe(false);
});

test("repository files ordinary upsert and in-place update cannot inject or replace host policy", async () => {
  const f = await fixture();
  const forged = {
    version: 1 as const,
    revision: "forged",
    entries: [{ ref: "refs/heads/main", status: "unprotected" as const }],
  };
  await writeFile(path.join(f.repository, "paseo.json"), JSON.stringify({ gitPolicy: forged }));
  await f.registry.upsert({ ...f.record, gitPolicy: forged });
  expect(await f.policy()).toBeNull();
  const stored = await f.set(null);
  await f.registry.upsert({ ...f.record, displayName: "Updated", gitPolicy: forged });
  await f.registry.update(f.record.projectId, (record) => {
    record.gitPolicy = forged;
    record.customName = "Authored name";
    return record;
  });
  expect(await f.policy()).toEqual(stored);
  expect((await f.registry.get(f.record.projectId))?.customName).toBe("Authored name");
  const reconciled = await f.registry.getOrCreateActiveByRoot({
    rootPath: f.repository,
    kind: "git",
    displayName: "Refreshed",
    projectKey: "owner/repo",
    timestamp: new Date().toISOString(),
  });
  expect(reconciled.gitPolicy).toEqual(stored);
  expect(await f.policy()).toEqual(stored);
});

test("returned records lists and mutation listeners cannot mutate retained policy by reference", async () => {
  const f = await fixture();
  f.registry.subscribeToMutations((mutation) => {
    if (mutation.project?.gitPolicy) mutation.project.gitPolicy.entries.length = 0;
  });
  const stored = await f.set(null);
  const expected = structuredClone(stored);
  stored.entries.length = 0;
  const record = await f.registry.get(f.record.projectId);
  if (!record?.gitPolicy) throw new Error("FIXTURE_POLICY_MISSING");
  record.gitPolicy.revision = "mutated";
  const listed = await f.registry.list();
  listed[0]!.gitPolicy!.entries.length = 0;
  expect(await f.policy()).toEqual(expected);
  const persisted = JSON.parse(await readFile(f.file, "utf8")) as PersistedProjectRecord[];
  expect(persisted[0]!.gitPolicy).toEqual(expected);
});

test("concurrent compare-and-set requests with one expected revision cannot both commit", async () => {
  const f = await fixture();
  const results = await Promise.allSettled([
    f.set(null),
    f.set(null, [{ ref: "refs/heads/topic", status: "unprotected" }]),
  ]);
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  const refused = results.find((result) => result.status === "rejected");
  expect(refused?.status === "rejected" && String(refused.reason)).toContain(
    "PROJECT_POLICY_STALE",
  );
  expect(f.writes()).toBe(1);
  const winner = results.find((result) => result.status === "fulfilled");
  expect(winner?.status === "fulfilled" && winner.value).toEqual(await f.policy());
});

test("Owner denial before the atomic write preserves storage while withdrawal after persist returns unknown", async () => {
  const f = await fixture();
  let checks = 0;
  await expect(
    f.set(null, f.entries, async () => {
      checks += 1;
      if (checks === 2) throw new Error("GIT_TOOLS_DENIED");
    }),
  ).rejects.toThrow("DENIED");
  expect(f.writes()).toBe(0);
  expect(await f.policy()).toBeNull();
  f.after(async () => {
    f.allow(false);
  });
  await expect(f.set(null)).rejects.toThrow("RESULT_UNKNOWN_REFRESH_REQUIRED");
  expect(f.writes()).toBe(1);
  expect((await f.policy())?.entries).toEqual(f.entries);
  f.allow(true);
  await expect(f.set(null)).rejects.toThrow("PROJECT_POLICY_STALE");
  expect(f.writes()).toBe(1);
});

test("uncertain writer failure never returns a policy or permits subsequent writes with a stale cache", async () => {
  const f = await fixture();
  f.after(async () => {
    throw new Error("injected after durable write");
  });
  await expect(f.set(null)).rejects.toThrow("RESULT_UNKNOWN_REFRESH_REQUIRED");
  await expect(f.policy()).rejects.toThrow("RESULT_UNKNOWN_REFRESH_REQUIRED");
  await expect(f.registry.upsert(f.record)).rejects.toThrow("blocked until daemon restart");
  expect(f.writes()).toBe(1);
  const reloaded = new FileBackedProjectRegistry(f.file, createTestLogger());
  expect((await reloaded.readGitPolicy(f.record.projectId, f.repository))?.entries).toEqual(
    f.entries,
  );
});

test("archive and restore retire old revisions while root replacement and removal cannot transfer decisions", async () => {
  const f = await fixture();
  const stored = await f.set(null);
  await f.registry.archive(f.record.projectId, "2026-10-09T01:00:00.000Z");
  await expect(f.policy()).rejects.toThrow("PROJECT_POLICY_UNAVAILABLE");
  await expect(f.set(stored.revision)).rejects.toThrow("PROJECT_POLICY_UNAVAILABLE");
  await f.registry.update(f.record.projectId, (record) => ({ ...record, archivedAt: null }));
  const restored = await f.policy();
  expect(restored?.entries).toEqual(stored.entries);
  expect(restored?.revision).not.toBe(stored.revision);
  await expect(f.set(stored.revision)).rejects.toThrow("PROJECT_POLICY_STALE");
  const otherRoot = path.join(f.root, "other");
  await mkdir(otherRoot);
  await f.registry.update(f.record.projectId, (record) => ({ ...record, rootPath: otherRoot }));
  await expect(f.policy()).rejects.toThrow("PROJECT_POLICY_UNAVAILABLE");
  expect(await f.registry.readGitPolicy(f.record.projectId, otherRoot)).toBeNull();
  await f.registry.remove(f.record.projectId);
  await f.registry.upsert(f.record);
  expect(await f.policy()).toBeNull();
});

test.each(["archive", "retarget", "remove", "upsert"] as const)(
  "uncertain ordinary %s persistence blocks old policy delivery until actual disk state reloads",
  async (mutation) => {
    const f = await fixture();
    const previous = await f.set(null);
    const otherRoot = path.join(f.root, "replacement");
    await mkdir(otherRoot);
    f.after(async () => {
      throw new Error("injected after durable lifecycle write");
    });
    const mutate = () => {
      if (mutation === "archive")
        return f.registry.archive(f.record.projectId, "2026-10-09T01:00:00.000Z");
      if (mutation === "remove") return f.registry.remove(f.record.projectId);
      if (mutation === "upsert") return f.registry.upsert({ ...f.record, rootPath: otherRoot });
      return f.registry.update(f.record.projectId, (record) => ({
        ...record,
        rootPath: otherRoot,
      }));
    };
    await expect(mutate()).rejects.toThrow("RESULT_UNKNOWN_REFRESH_REQUIRED");
    await expect(f.policy()).rejects.toThrow("RESULT_UNKNOWN_REFRESH_REQUIRED");
    await expect(f.registry.get(f.record.projectId)).rejects.toThrow(
      "RESULT_UNKNOWN_REFRESH_REQUIRED",
    );
    await expect(f.registry.list()).rejects.toThrow("RESULT_UNKNOWN_REFRESH_REQUIRED");
    await expect(f.registry.upsert(f.record)).rejects.toThrow("blocked until daemon restart");
    await expect(f.set(previous.revision)).rejects.toThrow("blocked until daemon restart");
    expect(f.writes()).toBe(2);
    const reloaded = new FileBackedProjectRegistry(f.file, createTestLogger());
    const actual = await reloaded.get(f.record.projectId);
    if (mutation === "archive") {
      expect(actual?.archivedAt).toBe("2026-10-09T01:00:00.000Z");
      expect(actual?.gitPolicy?.entries).toEqual(previous.entries);
      expect(actual?.gitPolicy?.revision).not.toBe(previous.revision);
    } else if (mutation === "remove") expect(actual).toBeNull();
    else {
      expect(actual?.rootPath).toBe(otherRoot);
      expect(await reloaded.readGitPolicy(f.record.projectId, otherRoot)).toBeNull();
    }
    await expect(reloaded.readGitPolicy(f.record.projectId, f.repository)).rejects.toThrow(
      "PROJECT_POLICY_UNAVAILABLE",
    );
  },
);

test("literal local refs uniqueness and bounded policy storage refuse unsupported decisions before persistence", async () => {
  const f = await fixture();
  await expect(f.set(null, [{ ref: "refs/tags/release", status: "protected" }])).rejects.toThrow();
  await expect(f.set(null, [...f.entries, ...f.entries])).rejects.toThrow();
  await expect(
    f.set(
      null,
      Array.from({ length: 1001 }, (_, index) => ({
        ref: `refs/heads/topic-${index}`,
        status: "protected",
      })),
    ),
  ).rejects.toThrow();
  await expect(
    f.registry.readGitPolicy(f.record.projectId, path.join(f.root, "alias")),
  ).rejects.toThrow("PROJECT_POLICY_UNAVAILABLE");
  expect(f.writes()).toBe(0);
});

const remoteKey = {
  remote: "origin",
  destinationIdentity: "a".repeat(64),
  ref: "refs/heads/topic",
};
test("remote protection decisions never inherit local authority and bind exact remote destination and full ref", async () => {
  const f = await fixture();
  const read = (key = remoteKey) =>
    f.registry.readRemoteProtection(f.record.projectId, f.repository, key);
  expect(await read()).toBeNull();
  const local = await f.set(null, [{ ref: remoteKey.ref, status: "unprotected" }]);
  expect(await read()).toBeNull();
  const stored = await f.registry.compareAndSetRemoteProtection({
    projectId: f.record.projectId,
    rootPath: f.repository,
    key: remoteKey,
    status: "unprotected",
    expectedRevision: null,
    authorize: f.authorize,
  });
  expect(await read()).toEqual(stored);
  for (const key of [
    { ...remoteKey, remote: "backup" },
    { ...remoteKey, destinationIdentity: "b".repeat(64) },
    { ...remoteKey, ref: "refs/heads/main" },
  ])
    expect(await read(key)).toBeNull();
  expect(await f.policy()).toEqual(local);
  const reloaded = new FileBackedProjectRegistry(f.file, createTestLogger());
  expect(await reloaded.readRemoteProtection(f.record.projectId, f.repository, remoteKey)).toEqual(
    stored,
  );
});

test("remote protection CAS is isolated and incoming records or returned objects cannot replace a decision", async () => {
  const f = await fixture();
  const set = (status: "protected" | "unprotected") =>
    f.registry.compareAndSetRemoteProtection({
      projectId: f.record.projectId,
      rootPath: f.repository,
      key: remoteKey,
      expectedRevision: null,
      status,
      authorize: f.authorize,
    });
  const results = await Promise.allSettled([set("protected"), set("unprotected")]);
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect(
    results.some(
      (result) => result.status === "rejected" && String(result.reason).includes("STALE"),
    ),
  ).toBe(true);
  expect(f.writes()).toBe(1);
  const original = await f.registry.readRemoteProtection(
    f.record.projectId,
    f.repository,
    remoteKey,
  );
  if (!original) throw new Error("FIXTURE_REMOTE_DECISION_MISSING");
  await f.registry.upsert({
    ...f.record,
    remoteProtection: [{ ...original, status: "unprotected", revision: "forged" }],
  });
  await f.registry.update(f.record.projectId, (record) => ({ ...record, remoteProtection: [] }));
  expect(
    await f.registry.readRemoteProtection(f.record.projectId, f.repository, remoteKey),
  ).toEqual(original);
  const authored = structuredClone(original);
  original.status = original.status === "protected" ? "unprotected" : "protected";
  expect(
    await f.registry.readRemoteProtection(f.record.projectId, f.repository, remoteKey),
  ).toEqual(authored);
});

test("remote protection denies before persistence and withdrawal after the write returns UNKNOWN without retry", async () => {
  const f = await fixture();
  const set = () =>
    f.registry.compareAndSetRemoteProtection({
      projectId: f.record.projectId,
      rootPath: f.repository,
      key: remoteKey,
      status: "protected",
      expectedRevision: null,
      authorize: f.authorize,
    });
  f.allow(false);
  await expect(set()).rejects.toThrow("DENIED");
  expect(f.writes()).toBe(0);
  f.allow(true);
  f.after(async () => {
    f.allow(false);
  });
  await expect(set()).rejects.toThrow("RESULT_UNKNOWN_REFRESH_REQUIRED");
  expect(f.writes()).toBe(1);
  expect(
    (await f.registry.readRemoteProtection(f.record.projectId, f.repository, remoteKey))?.status,
  ).toBe("protected");
  f.allow(true);
  await expect(set()).rejects.toThrow("STALE");
  expect(f.writes()).toBe(1);
});

test("remote protection archive and restore retire reviews and retargeting does not transfer decisions", async () => {
  const f = await fixture();
  const stored = await f.registry.compareAndSetRemoteProtection({
    projectId: f.record.projectId,
    rootPath: f.repository,
    key: remoteKey,
    status: "protected",
    expectedRevision: null,
    authorize: f.authorize,
  });
  await f.registry.archive(f.record.projectId, "2026-10-09T02:00:00.000Z");
  await expect(
    f.registry.readRemoteProtection(f.record.projectId, f.repository, remoteKey),
  ).rejects.toThrow("UNAVAILABLE");
  await f.registry.update(f.record.projectId, (record) => ({ ...record, archivedAt: null }));
  const restored = await f.registry.readRemoteProtection(
    f.record.projectId,
    f.repository,
    remoteKey,
  );
  expect(restored?.status).toBe(stored.status);
  expect(restored?.revision).not.toBe(stored.revision);
  const otherRoot = path.join(f.root, "remote-retarget");
  await mkdir(otherRoot);
  await f.registry.update(f.record.projectId, (record) => ({ ...record, rootPath: otherRoot }));
  expect(
    await f.registry.readRemoteProtection(f.record.projectId, otherRoot, remoteKey),
  ).toBeNull();
});

test.each(["archive", "retarget", "remove"] as const)(
  "uncertain %s cannot deliver stale remote protection",
  async (kind) => {
    const f = await fixture();
    await f.registry.compareAndSetRemoteProtection({
      projectId: f.record.projectId,
      rootPath: f.repository,
      key: remoteKey,
      status: "unprotected",
      expectedRevision: null,
      authorize: f.authorize,
    });
    f.after(async () => {
      throw new Error("injected durable lifecycle failure");
    });
    const other = path.join(f.root, "changed-remote-root");
    await mkdir(other);
    let mutation: Promise<unknown>;
    if (kind === "archive")
      mutation = f.registry.archive(f.record.projectId, "2026-10-09T02:00:00.000Z");
    else if (kind === "remove") mutation = f.registry.remove(f.record.projectId);
    else
      mutation = f.registry.update(f.record.projectId, (record) => ({
        ...record,
        rootPath: other,
      }));
    await expect(mutation).rejects.toThrow("RESULT_UNKNOWN_REFRESH_REQUIRED");
    await expect(
      f.registry.readRemoteProtection(f.record.projectId, f.repository, remoteKey),
    ).rejects.toThrow("RESULT_UNKNOWN_REFRESH_REQUIRED");
    expect(f.writes()).toBe(2);
  },
);
