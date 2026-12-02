import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { writeFileAtomic, writeJsonFileAtomic } from "../../../server/atomic-file.js";
import {
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
} from "../../../server/workspace-registry.js";

const homes: string[] = [];
const releases: Array<() => void> = [];
const pending: Promise<unknown>[] = [];
afterEach(async () => {
  for (const release of releases.splice(0)) release();
  // A failed assertion must still settle held fixture writes before removing their roots.
  await Promise.allSettled(pending.splice(0));
  vi.restoreAllMocks();
  for (const home of homes.splice(0)) await fs.rm(home, { recursive: true, force: true });
});

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function track<T>(promise: Promise<T>): Promise<T> {
  pending.push(promise);
  void promise.catch(() => undefined);
  return promise;
}
function holdNextTempWrite(destination: string) {
  const staged = deferred();
  const gate = deferred();
  releases.push(gate.resolve);
  const originalOpen = fs.open.bind(fs);
  let held = false;
  const isTemporary = (file: string) =>
    path.dirname(file) === path.dirname(destination) &&
    path.basename(file).startsWith(`.${path.basename(destination)}.`) &&
    file.endsWith(".tmp");
  // writeFileAtomic stages through an owned file handle (open "wx", handle.writeFile, sync),
  // so hold the first temporary-handle write after its bytes are on disk.
  vi.spyOn(fs, "open").mockImplementation(async (file, ...rest) => {
    const handle = await originalOpen(file, ...(rest as []));
    if (!held && isTemporary(String(file))) {
      const write = handle.writeFile.bind(handle);
      handle.writeFile = (async (...args: Parameters<typeof write>) => {
        await write(...args);
        if (held) return;
        held = true;
        staged.resolve();
        await gate.promise;
      }) as typeof handle.writeFile;
    }
    return handle;
  });
  return { staged: staged.promise, release: gate.resolve };
}
async function fixture() {
  const home = await fs.mkdtemp(path.join(tmpdir(), "amble-registry-commit-"));
  homes.push(home);
  const logger = createTestLogger();
  const projectFile = path.join(home, "projects.json");
  const workspaceFile = path.join(home, "workspaces.json");
  const projects = new FileBackedProjectRegistry(projectFile, logger);
  const workspaces = new FileBackedWorkspaceRegistry(workspaceFile, logger);
  const timestamp = "2026-10-20T00:00:00.000Z";
  const project = createPersistedProjectRecord({
    projectId: "project-a",
    rootPath: home,
    kind: "non_git",
    displayName: "Original",
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  const workspace = (workspaceId: string) =>
    createPersistedWorkspaceRecord({
      workspaceId,
      projectId: project.projectId,
      cwd: home,
      kind: "local_checkout",
      displayName: workspaceId,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
  const denied = new Error("REGISTRY_CALLER_REVOKED");
  let allowed = true;
  const context = {
    assertCurrent() {
      if (!allowed) throw denied;
    },
  };
  return {
    home,
    projectFile,
    workspaceFile,
    projects,
    workspaces,
    project,
    workspace,
    context,
    denied,
    revoke: () => {
      allowed = false;
    },
    allow: () => {
      allowed = true;
    },
  };
}

test("a workspace upsert queued behind another mutation cannot publish after its project is archived", async () => {
  const f = await fixture();
  await f.projects.upsert(f.project);
  await f.workspaces.upsert(f.workspace("existing"));
  const events = vi.fn();
  f.workspaces.subscribeToMutations(events);
  f.projects.subscribeToMutations((mutation) => {
    if (mutation.kind === "archive") f.revoke();
  });
  const hold = holdNextTempWrite(f.workspaceFile);
  const earlier = track(
    f.workspaces.update("existing", (record) => ({ ...record, title: "Earlier edit" })),
  );
  await hold.staged;
  const queued = track(f.workspaces.upsert(f.workspace("must-not-exist"), f.context));
  await f.projects.archive(f.project.projectId, "2026-10-20T01:00:00.000Z");
  const rejection = expect(queued).rejects.toBe(f.denied);
  hold.release();
  await earlier;
  await rejection;
  expect(await f.workspaces.get("must-not-exist")).toBeNull();
  expect(JSON.parse(await fs.readFile(f.workspaceFile, "utf8"))).toEqual([
    expect.objectContaining({ workspaceId: "existing", title: "Earlier edit" }),
  ]);
  expect(events).not.toHaveBeenCalledWith(
    expect.objectContaining({ workspaceId: "must-not-exist" }),
  );
});

test("a queued stale project refresh cannot restore an archived project", async () => {
  const f = await fixture();
  await f.projects.upsert(f.project);
  const hold = holdNextTempWrite(f.projectFile);
  const archive = track(f.projects.archive(f.project.projectId, "2026-10-20T01:00:00.000Z"));
  await hold.staged;
  const events = vi.fn();
  f.projects.subscribeToMutations(events);
  const refresh = track(
    f.projects.upsert({ ...f.project, displayName: "Stale refresh" }, f.context),
  );
  f.revoke();
  const rejection = expect(refresh).rejects.toBe(f.denied);
  hold.release();
  await archive;
  await rejection;
  expect(await f.projects.get(f.project.projectId)).toMatchObject({
    displayName: "Original",
    archivedAt: "2026-10-20T01:00:00.000Z",
  });
  expect(JSON.parse(await fs.readFile(f.projectFile, "utf8"))).toEqual([
    expect.objectContaining({ displayName: "Original", archivedAt: "2026-10-20T01:00:00.000Z" }),
  ]);
  expect(events).not.toHaveBeenCalledWith(expect.objectContaining({ kind: "upsert" }));
  await f.projects.upsert({ ...f.project, projectId: "unrelated" }); // Known denial does not freeze other registry mutations.
  expect(await f.projects.get("unrelated")).not.toBeNull();
});

test("revocation after a new workspace temporary write leaves no file, cache entry or event", async () => {
  const f = await fixture();
  const events = vi.fn();
  f.workspaces.subscribeToMutations(events);
  const hold = holdNextTempWrite(f.workspaceFile);
  const write = track(
    f.workspaces.upsert(f.workspace("must-not-exist"), { ...f.context, expectsInitialAgent: true }),
  );
  await hold.staged;
  expect((await fs.readdir(f.home)).some((name) => name.endsWith(".tmp"))).toBe(true);
  f.revoke();
  const rejection = expect(write).rejects.toBe(f.denied);
  hold.release();
  await rejection;
  expect(await f.workspaces.get("must-not-exist")).toBeNull();
  await expect(fs.readFile(f.workspaceFile, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  expect(await fs.readdir(f.home)).toEqual([]);
  expect(events).not.toHaveBeenCalled();
  f.allow();
  await f.workspaces.upsert(f.workspace("authorized"), { ...f.context, expectsInitialAgent: true });
  expect(events).toHaveBeenCalledWith(
    expect.objectContaining({ workspaceId: "authorized", expectsInitialAgent: true }),
  );
});

test("project refresh revocation after staging preserves disk/cache and does not freeze policy storage", async () => {
  const f = await fixture();
  await f.projects.upsert(f.project);
  const before = await fs.readFile(f.projectFile, "utf8");
  const events = vi.fn();
  f.projects.subscribeToMutations(events);
  const hold = holdNextTempWrite(f.projectFile);
  const refresh = track(
    f.projects.upsert({ ...f.project, displayName: "Must not publish" }, f.context),
  );
  await hold.staged;
  f.revoke();
  const rejection = expect(refresh).rejects.toBe(f.denied);
  hold.release();
  await rejection;
  expect(await fs.readFile(f.projectFile, "utf8")).toBe(before);
  expect(await f.projects.get(f.project.projectId)).toEqual(f.project);
  expect((await fs.readdir(f.home)).some((name) => name.endsWith(".tmp"))).toBe(false);
  expect(events).not.toHaveBeenCalled();
  f.allow();
  await f.projects.upsert({ ...f.project, displayName: "Authorized refresh" }, f.context);
  expect(await f.projects.get(f.project.projectId)).toMatchObject({
    displayName: "Authorized refresh",
  });
});

test("a queued archive denial preserves its active workspace on disk and in cache", async () => {
  const f = await fixture();
  const active = f.workspace("active");
  await f.workspaces.upsert(active);
  const before = await fs.readFile(f.workspaceFile, "utf8");
  const events = vi.fn();
  f.workspaces.subscribeToMutations(events);
  const hold = holdNextTempWrite(f.workspaceFile);
  // Rewrite the same record so the queue is genuinely occupied without changing disk contents.
  const earlier = track(f.workspaces.upsert(active));
  await hold.staged;
  const archive = track(
    f.workspaces.archive(active.workspaceId, "2026-10-20T01:00:00.000Z", {
      ...f.context,
      autoArchivedChangeRequestUrl: "https://fixture.invalid/change/1",
    }),
  );
  f.revoke();
  const rejection = expect(archive).rejects.toBe(f.denied);
  hold.release();
  await earlier;
  await rejection;
  expect(await f.workspaces.get(active.workspaceId)).toEqual(active);
  expect(await fs.readFile(f.workspaceFile, "utf8")).toBe(before);
  expect(events).not.toHaveBeenCalledWith(expect.objectContaining({ kind: "archive" }));
  expect((await fs.readdir(f.home)).some((name) => name.endsWith(".tmp"))).toBe(false);
});

test("archive revocation after temporary writing preserves the active record and emits no archive", async () => {
  const f = await fixture();
  const active = f.workspace("active");
  await f.workspaces.upsert(active);
  const before = await fs.readFile(f.workspaceFile, "utf8");
  const events = vi.fn();
  f.workspaces.subscribeToMutations(events);
  const hold = holdNextTempWrite(f.workspaceFile);
  const archive = track(
    f.workspaces.archive(active.workspaceId, "2026-10-20T01:00:00.000Z", {
      ...f.context,
      autoArchivedChangeRequestUrl: "https://fixture.invalid/change/1",
    }),
  );
  await hold.staged;
  f.revoke();
  const rejection = expect(archive).rejects.toBe(f.denied);
  hold.release();
  await rejection;
  expect(await f.workspaces.get(active.workspaceId)).toEqual(active);
  expect(await fs.readFile(f.workspaceFile, "utf8")).toBe(before);
  expect((await fs.readdir(f.home)).some((name) => name.endsWith(".tmp"))).toBe(false);
  expect(events).not.toHaveBeenCalled();
  f.allow();
  await f.workspaces.archive(active.workspaceId, "2026-10-20T02:00:00.000Z", {
    ...f.context,
    autoArchivedChangeRequestUrl: "https://fixture.invalid/change/2",
  });
  expect(await f.workspaces.get(active.workspaceId)).toMatchObject({
    archivedAt: "2026-10-20T02:00:00.000Z",
    autoArchivedChangeRequestUrl: "https://fixture.invalid/change/2",
  });
  expect(events).toHaveBeenCalledTimes(1);
  expect(events).toHaveBeenCalledWith(expect.objectContaining({ kind: "archive" }));
});

test("legacy two-argument injected registry writers retain their invocation and behavior", async () => {
  const f = await fixture();
  const writer = vi.fn(async (destination: string, records: readonly unknown[]) => {
    await writeJsonFileAtomic(destination, records);
  });
  const registry = new FileBackedWorkspaceRegistry(f.workspaceFile, createTestLogger(), {
    writeRecords: writer,
  });
  await registry.upsert(f.workspace("legacy"));
  expect(writer.mock.calls[0]).toHaveLength(2);
  expect(await registry.get("legacy")).toMatchObject({ workspaceId: "legacy" });
});

test("custom guarded registry writers can forward the atomic commit assertion", async () => {
  const f = await fixture();
  const registry = new FileBackedWorkspaceRegistry(f.workspaceFile, createTestLogger(), {
    writeRecords: async (destination, records, options) => {
      await writeJsonFileAtomic(destination, records, options);
    },
  });
  const hold = holdNextTempWrite(f.workspaceFile);
  const write = track(registry.upsert(f.workspace("must-not-exist"), f.context));
  await hold.staged;
  f.revoke();
  const rejection = expect(write).rejects.toBe(f.denied);
  hold.release();
  await rejection;
  expect(await registry.listAll()).toEqual([]);
  expect(await fs.readdir(f.home)).toEqual([]);
});

test("guarded project writer failures retain the existing Unknown and freeze behavior", async () => {
  const f = await fixture();
  const registry = new FileBackedProjectRegistry(f.projectFile, createTestLogger(), {
    writeRecords: async () => {
      throw new Error("fixture write failed");
    },
  });
  await expect(registry.upsert(f.project, f.context)).rejects.toThrow(
    "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED",
  );
  await expect(registry.get(f.project.projectId)).rejects.toThrow(
    "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED",
  );
  await expect(
    registry.upsert({ ...f.project, projectId: "another-project" }, f.context),
  ).rejects.toThrow("blocked until daemon restart");
});

test("atomic text writes retain the old file and clean temporary data when the final assertion rejects", async () => {
  const f = await fixture();
  const file = path.join(f.home, "plain.txt");
  await writeFileAtomic(file, Buffer.from("original"));
  const hold = holdNextTempWrite(file);
  const write = track(writeFileAtomic(file, "replacement", f.context));
  await hold.staged;
  f.revoke();
  const rejection = expect(write).rejects.toBe(f.denied);
  hold.release();
  await rejection;
  expect(await fs.readFile(file, "utf8")).toBe("original");
  expect(await fs.readdir(f.home)).toEqual(["plain.txt"]);
  await writeFileAtomic(file, "legacy write");
  expect(await fs.readFile(file, "utf8")).toBe("legacy write");
});
