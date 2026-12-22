import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { writeJsonFileAtomic } from "../../../../server/atomic-file.js";
import {
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
  type PersistedProjectRecord,
  type PersistedWorkspaceRecord,
} from "../../../../server/workspace-registry.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import { createResponsibilityAuthority } from "./authority.js";
import { fixture, target } from "./fixture.test-support.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

type Scope = "workspace" | "project";
type Change = "archive" | "remove" | "replace";
function gate() {
  let release!: () => void;
  const promise = new Promise<void>((done) => {
    release = done;
  });
  return { promise, release };
}
async function placementFixture() {
  const f = fixture();
  const home = await createTempDir("amble-bot-host-placement-", { cleanup: "manual" });
  const replacement = join(home, "replacement");
  await mkdir(replacement);
  let held: { entered: ReturnType<typeof gate>; write: ReturnType<typeof gate> } | undefined;
  const heldWrites = new Set<ReturnType<typeof gate>>();
  const writes = new Set<Promise<unknown>>();
  const track = <T>(write: Promise<T>): Promise<T> => {
    writes.add(write);
    void write.then(
      () => writes.delete(write),
      () => writes.delete(write),
    );
    return write;
  };
  const persist = async (file: string, records: readonly unknown[]) => {
    const pending = held;
    held = undefined;
    if (pending) {
      pending.entered.release();
      try {
        await pending.write.promise;
      } finally {
        heldWrites.delete(pending.write);
      }
    }
    await writeJsonFileAtomic(file, records);
  };
  const logger = createTestLogger();
  const workspaces = new FileBackedWorkspaceRegistry(join(home, "workspaces.json"), logger, {
    writeRecords: persist,
  });
  const projects = new FileBackedProjectRegistry(join(home, "projects.json"), logger, {
    writeRecords: persist,
  });
  const timestamp = new Date().toISOString();
  const workspace: PersistedWorkspaceRecord = {
    workspaceId: "workspace",
    projectId: "project",
    cwd: home,
    kind: "directory",
    displayName: "Placement fixture",
    title: null,
    branch: null,
    baseBranch: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
  };
  const project: PersistedProjectRecord = {
    projectId: "project",
    rootPath: home,
    kind: "non_git",
    displayName: "Placement fixture",
    projectKey: null,
    customName: null,
    customIconRevision: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
  };
  await workspaces.upsert(workspace);
  await projects.upsert(project);
  f.ports.authority.workspaces = workspaces;
  f.ports.authority.projects = projects;
  f.replace({ ...f.record(), cwd: home });
  const context = () => {
    const value = f.context();
    return {
      ...value,
      config: { ...value.config, cwd: home },
      launchConfig: { ...value.launchConfig, cwd: home },
    };
  };
  const authority = createResponsibilityAuthority({
    ...f.ports,
    assertOpen: () => {},
    generation: f.generation,
  });
  const access = {
    ownerId: "owner",
    actor: "owner" as const,
    authorize: f.owner.authorize,
    assertCurrent: () => {
      if (!f.owner.current()) throw new Error("SESSION_REVOKED");
    },
  };
  onTestFinished(async () => {
    for (const pending of heldWrites) pending.release();
    await Promise.allSettled(writes);
    f.runtime.dispose();
    if (
      dirname(home) !== resolve(tmpdir()) ||
      !basename(home).startsWith("amble-bot-host-placement-")
    )
      throw new Error("Invalid placement fixture target");
    await removeTempDir(home);
  });
  const mutate = (scope: Scope, change: Change) => {
    if (scope === "workspace") {
      if (change === "archive") return track(workspaces.archive("workspace", timestamp));
      if (change === "remove") return track(workspaces.remove("workspace"));
      return track(workspaces.upsert({ ...workspace, cwd: replacement }));
    }
    if (change === "archive") return track(projects.archive("project", timestamp));
    if (change === "remove") return track(projects.remove("project"));
    return track(projects.upsert({ ...project, rootPath: replacement }));
  };
  return {
    ...f,
    authority,
    access,
    context,
    workspaces,
    projects,
    workspace,
    project,
    mutate,
    hold: () => {
      const pending = { entered: gate(), write: gate() };
      heldWrites.add(pending.write);
      held = pending;
      return pending;
    },
  };
}

test.each([
  ["workspace", "archive"],
  ["workspace", "remove"],
  ["workspace", "replace"],
  ["project", "archive"],
  ["project", "remove"],
  ["project", "replace"],
] as const)(
  "retained %s authority/native guard denies held and committed %s",
  async (scope, change) => {
    const f = await placementFixture();
    const resolved = await f.authority.resolve(f.access, target);
    await resolved.initializationAdmission.recheck?.(f.context());
    expect(resolved.assertCurrent).not.toThrow();
    const pending = f.hold();
    const mutation = f.mutate(scope, change);
    try {
      await pending.entered.promise;
      expect(resolved.assertCurrent).toThrow("BOT_RESPONSIBILITY_DENIED");
      expect(() => resolved.initializationAdmission.assertCurrent(f.context())).toThrow(
        "BOT_RESPONSIBILITY_DENIED",
      );
      await expect(f.authority.resolve(f.access, target)).rejects.toMatchObject({
        code: "BOT_RESPONSIBILITY_DENIED",
      });
    } finally {
      pending.write.release();
      await mutation;
    }
    expect(resolved.assertCurrent).toThrow("BOT_RESPONSIBILITY_DENIED");
    expect(() => resolved.initializationAdmission.assertCurrent(f.context())).toThrow(
      "BOT_RESPONSIBILITY_DENIED",
    );
  },
);

test.each(["workspace", "project"] as const)(
  "%s presentation changes preserve retained authority and native admission",
  async (scope) => {
    const f = await placementFixture();
    const resolved = await f.authority.resolve(f.access, target);
    if (scope === "workspace")
      await f.workspaces.upsert({
        ...f.workspace,
        displayName: "Renamed",
        title: "Retained title",
      });
    else
      await f.projects.upsert({
        ...f.project,
        displayName: "Renamed",
        customName: "Retained name",
      });
    expect(resolved.assertCurrent).not.toThrow();
    await resolved.initializationAdmission.recheck?.(f.context());
    expect(() => resolved.initializationAdmission.assertCurrent(f.context())).not.toThrow();
  },
);

test.each(["workspace", "project"] as const)(
  "late private delivery retains %s placement guard across a held archive",
  async (scope) => {
    const f = await placementFixture();
    const host = await f.create();
    try {
      const created = await host.execute(f.owner, { ...f.request(), sourceCeiling: [] });
      if (created.type !== "responsibility") throw new Error("fixture responsibility");
      const request = { action: "snapshot" as const, target };
      const result = await host.execute(f.owner, request);
      const guard = await host.assertDelivery(f.owner, request, result);
      const emit = vi.fn();
      const pending = f.hold();
      const mutation = f.mutate(scope, "archive");
      try {
        await pending.entered.promise;
        expect(() => {
          guard();
          emit(result);
        }).toThrow("BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE");
      } finally {
        pending.write.release();
        await mutation;
      }
      expect(guard).toThrow("BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE");
      expect(emit).not.toHaveBeenCalled();
    } finally {
      host.dispose();
    }
  },
);

test.each(["workspace", "project"] as const)(
  "held %s archive defers an otherwise ready due wake without spending its budget",
  async (scope) => {
    const f = await placementFixture();
    const host = await f.create();
    try {
      const created = await host.execute(f.owner, { ...f.request(), sourceCeiling: [] });
      if (created.type !== "responsibility" || !created.record.scheduleId)
        throw new Error("fixture responsibility");
      const schedule = f.rows.get(created.record.scheduleId)!;
      f.busy(true);
      expect(await f.admission().beforeClaim(schedule)).toBe("defer");
      f.busy(false);
      expect(await f.admission().beforeClaim(schedule)).toBe("run");
      const pending = f.hold();
      const mutation = f.mutate(scope, "archive");
      try {
        await pending.entered.promise;
        expect(await f.admission().beforeClaim(schedule)).toBe("defer");
      } finally {
        pending.write.release();
        await mutation;
      }
      expect(await f.admission().beforeClaim(schedule)).toBe("defer");
      expect(await f.persistence.load("owner")).toMatchObject({
        records: [{ id: created.record.id, wakesUsed: 0, activeWake: { phase: "scheduled" } }],
      });
      expect(f.ports.schedules.reserveResponsibilityWake).toHaveBeenCalledOnce();
    } finally {
      host.dispose();
    }
  },
);
