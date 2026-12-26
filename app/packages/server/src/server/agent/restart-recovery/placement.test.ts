import { mkdir, rmdir, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import type { StoredAgentRecord } from "../agent-storage.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../../workspace-registry.js";
import {
  authorizeRestartRecovery,
  type RestartRecoveryAuthority,
  type RestartRecoveryExecution,
} from "./index.js";
import { normalizePathForIdentity } from "../../../utils/path.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

async function harness() {
  const root = await createTempDir("amble-restart-placement-", { cleanup: "manual" });
  onTestFinished(async () => {
    const absolute = path.resolve(root);
    if (
      absolute !== root ||
      !absolute.startsWith(path.resolve(tmpdir()) + path.sep) ||
      !path.basename(absolute).startsWith("amble-restart-placement-")
    )
      throw new Error("Temporary placement cleanup boundary changed");
    await removeTempDir(absolute);
  });
  const a = path.join(root, "project-a");
  const b = path.join(root, "project-b");
  const worktree = path.join(root, "registered-worktree");
  const subdirectory = path.join(worktree, "packages", "app");
  await Promise.all([mkdir(a), mkdir(b), mkdir(subdirectory, { recursive: true })]);
  const record: StoredAgentRecord = {
    id: "worker",
    workspaceId: "workspace",
    cwd: a,
    provider: "codex",
    createdAt: "2026-10-09T00:00:00Z",
    updatedAt: "2026-10-09T00:00:00Z",
    labels: {},
    lastStatus: "idle",
    owner: { kind: "device", principalId: "developer" },
  };
  let workspace = {
    workspaceId: "workspace",
    projectId: "project-a",
    cwd: a,
    archivedAt: null as string | null,
  };
  const projects = new Map([
    ["project-a", { projectId: "project-a", rootPath: a, archivedAt: null as string | null }],
    ["project-b", { projectId: "project-b", rootPath: b, archivedAt: null as string | null }],
  ]);
  let grants = ["project-a"];
  let live: RestartRecoveryExecution | null = {
    workspaceId: "workspace",
    cwd: a,
    config: { cwd: a },
  };
  const authority: RestartRecoveryAuthority = {
    workspaces: { get: vi.fn(async () => workspace) } as unknown as Pick<WorkspaceRegistry, "get">,
    projects: { get: vi.fn(async (id: string) => projects.get(id) ?? null) } as unknown as Pick<
      ProjectRegistry,
      "get"
    >,
    principal: () => ({ permissions: ["workspace.write"], developer: { projectIds: grants } }),
    allowsModel: vi.fn(() => true),
    isRemoteProvider: () => false,
  };
  return {
    root,
    a,
    b,
    worktree,
    subdirectory,
    record,
    authority,
    projects,
    live: () => live,
    replaceLive: (value: RestartRecoveryExecution | null) => {
      live = value;
    },
    setGrants: (value: string[]) => {
      grants = value;
    },
    retarget: (projectId = "project-b", cwd = b) => {
      workspace = { ...workspace, projectId, cwd };
    },
    archiveWorkspace: () => {
      workspace = { ...workspace, archivedAt: "archived" };
    },
  };
}

test("unchanged stored and live placement returns a stable immutable authority identity", async () => {
  const h = await harness();
  const guard = await authorizeRestartRecovery(h.record, h.authority, h.live);
  expect(guard.placement).toEqual({
    workspaceId: "workspace",
    projectId: "project-a",
    workspaceCwd: normalizePathForIdentity(h.a),
    projectRoot: normalizePathForIdentity(h.a),
    executionCwd: normalizePathForIdentity(h.a),
  });
  expect(Object.isFrozen(guard)).toBe(true);
  expect(Object.isFrozen(guard.placement)).toBe(true);
  await guard.assertExecutionPlacement();
  guard();
});

test.each([true, false])(
  "retarget plus old grant withdrawal cannot run the saved old cwd (device owner: %s)",
  async (deviceOwner) => {
    const h = await harness();
    if (!deviceOwner) h.record.owner = undefined;
    h.retarget();
    h.setGrants(["project-b"]);
    await expect(authorizeRestartRecovery(h.record, h.authority, h.live)).rejects.toThrow(
      "DEVELOPER_ACCESS_DENIED",
    );
    expect(h.authority.allowsModel).not.toHaveBeenCalled();
  },
);

test("a guard minted before workspace retarget cannot recheck as the replacement project", async () => {
  const h = await harness();
  const guard = await authorizeRestartRecovery(h.record, h.authority, h.live);
  h.retarget();
  h.setGrants(["project-b"]);
  await expect(guard.assertExecutionPlacement()).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
  expect(guard.placement.projectId).toBe("project-a");
});

test("registered project identity changes are bound even when workspace cwd stays the same", async () => {
  const h = await harness();
  const old = await authorizeRestartRecovery(h.record, h.authority, h.live);
  h.retarget("project-b", h.a);
  h.setGrants(["project-b"]);
  const current = await authorizeRestartRecovery(h.record, h.authority, h.live);
  expect(current.placement.projectId).toBe("project-b");
  expect(current.placement.projectRoot).not.toBe(old.placement.projectRoot);
  await expect(old.assertExecutionPlacement()).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
});

test("registered worktree and execution subdirectory keep the separate project-root identity", async () => {
  const h = await harness();
  h.retarget("project-a", h.worktree);
  h.record.cwd = h.subdirectory;
  h.replaceLive({ workspaceId: "workspace", cwd: h.subdirectory, config: { cwd: h.subdirectory } });
  const guard = await authorizeRestartRecovery(h.record, h.authority, h.live);
  await guard.assertExecutionPlacement();
  guard();
  expect(guard.placement.workspaceCwd).toBe(normalizePathForIdentity(h.worktree));
  expect(guard.placement.projectRoot).toBe(normalizePathForIdentity(h.a));
  expect(guard.placement.executionCwd).toBe(normalizePathForIdentity(h.subdirectory));
});

test.each(["cwd", "config", "workspace", "missing-config"])(
  "live %s mismatch is rejected at the execution boundary",
  async (mismatch) => {
    const h = await harness();
    const guard = await authorizeRestartRecovery(h.record, h.authority, h.live);
    const live = { workspaceId: "workspace", cwd: h.a, config: { cwd: h.a } };
    if (mismatch === "cwd") live.cwd = h.b;
    if (mismatch === "config") live.config.cwd = h.b;
    if (mismatch === "workspace") live.workspaceId = "other";
    if (mismatch === "missing-config") Reflect.deleteProperty(live, "config");
    h.replaceLive(live);
    await expect(guard.assertExecutionPlacement()).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
    expect(() => guard()).toThrow("DEVELOPER_ACCESS_DENIED");
  },
);

test("stored-only admission does not turn an absent live worker into a prompt grant", async () => {
  const h = await harness();
  h.replaceLive(null);
  const guard = await authorizeRestartRecovery(h.record, h.authority, h.live);
  guard();
  await expect(guard.assertExecutionPlacement()).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
  h.replaceLive({ workspaceId: "workspace", cwd: h.a, config: { cwd: h.a } });
  await guard.assertExecutionPlacement();
  h.replaceLive(null);
  expect(() => guard()).toThrow("DEVELOPER_ACCESS_DENIED");
});

test("missing registered workspace never falls back to host owner authority", async () => {
  const h = await harness();
  h.record.owner = undefined;
  h.record.workspaceId = undefined;
  await expect(authorizeRestartRecovery(h.record, h.authority)).rejects.toThrow(
    "DEVELOPER_ACCESS_DENIED",
  );
});

test("project-root changes invalidate a previously reviewed placement", async () => {
  const h = await harness();
  const guard = await authorizeRestartRecovery(h.record, h.authority, h.live);
  h.projects.set("project-a", { projectId: "project-a", rootPath: h.b, archivedAt: null });
  await expect(guard.assertExecutionPlacement()).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
});

test("a linked execution subdirectory cannot escape the registered workspace", async () => {
  const h = await harness();
  const link = path.join(h.a, "linked-child");
  await symlink(h.b, link, process.platform === "win32" ? "junction" : "dir");
  h.record.cwd = link;
  await expect(authorizeRestartRecovery(h.record, h.authority)).rejects.toThrow(
    "DEVELOPER_ACCESS_DENIED",
  );
});

test.each(["missing", "file", "relative"])(
  "%s execution paths have no discovery fallback",
  async (failure) => {
    const h = await harness();
    const file = path.join(h.a, "file");
    if (failure === "file") await writeFile(file, "fixture");
    h.record.cwd = path.join(h.a, "missing");
    if (failure === "relative") h.record.cwd = "relative";
    if (failure === "file") h.record.cwd = file;
    await expect(authorizeRestartRecovery(h.record, h.authority)).rejects.toThrow(
      "DEVELOPER_ACCESS_DENIED",
    );
  },
);

test("live-session restrictions remain denied even with a matching placement", async () => {
  const h = await harness();
  h.record.restartRecovery = { requiresLiveSession: true };
  await expect(authorizeRestartRecovery(h.record, h.authority, h.live)).rejects.toThrow(
    "DEVELOPER_ACCESS_DENIED",
  );
});

test("initialization reviews final candidates without a live worker or a replacement pin", async () => {
  const h = await harness();
  h.replaceLive(null);
  const live = vi.fn(h.live);
  const guard = await authorizeRestartRecovery(h.record, h.authority, live);
  const pin = guard.placement;
  live.mockClear();
  const candidate = { workspaceId: "workspace", cwd: h.a, config: { cwd: h.a } };
  await guard.assertInitializationPlacement(candidate);
  guard.assertInitializationCurrent(candidate);
  expect(live).not.toHaveBeenCalled();
  expect(guard.placement).toBe(pin);
  expect(Object.isFrozen(guard)).toBe(true);
  expect(Object.isFrozen(pin)).toBe(true);
  guard();
  await expect(guard.assertExecutionPlacement()).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
  h.replaceLive(candidate);
  await guard.assertExecutionPlacement();
  h.replaceLive(null);
  await guard.assertInitializationPlacement(candidate);
  expect(() => guard()).toThrow("DEVELOPER_ACCESS_DENIED");
});

test.each(["cwd", "config", "workspace", "missing-config", "missing-cwd", "missing-candidate"])(
  "initialization %s mismatch has no live or owner fallback",
  async (mismatch) => {
    const h = await harness();
    h.record.owner = undefined;
    const guard = await authorizeRestartRecovery(h.record, h.authority);
    let candidate: RestartRecoveryExecution = {
      workspaceId: "workspace",
      cwd: h.a,
      config: { cwd: h.a },
    };
    if (mismatch === "cwd") candidate.cwd = h.b;
    if (mismatch === "config") candidate.config.cwd = h.b;
    if (mismatch === "workspace") candidate.workspaceId = "other";
    if (mismatch === "missing-config") Reflect.deleteProperty(candidate, "config");
    if (mismatch === "missing-cwd") Reflect.deleteProperty(candidate.config, "cwd");
    if (mismatch === "missing-candidate")
      candidate = undefined as unknown as RestartRecoveryExecution;
    await expect(guard.assertInitializationPlacement(candidate)).rejects.toThrow(
      "DEVELOPER_ACCESS_DENIED",
    );
    expect(() => guard.assertInitializationCurrent(candidate)).toThrow("DEVELOPER_ACCESS_DENIED");
  },
);

test.each(["retarget", "same-cwd-project", "workspace-archive", "project-archive", "project-root"])(
  "initialization %s rejects the original pin even while all old grants remain valid",
  async (mutation) => {
    const h = await harness();
    h.setGrants(["project-a", "project-b"]);
    const guard = await authorizeRestartRecovery(h.record, h.authority);
    const pin = guard.placement;
    if (mutation === "retarget") h.retarget();
    if (mutation === "same-cwd-project") h.retarget("project-b", h.a);
    if (mutation === "workspace-archive") h.archiveWorkspace();
    if (mutation === "project-archive")
      h.projects.set("project-a", {
        projectId: "project-a",
        rootPath: h.a,
        archivedAt: "archived",
      });
    if (mutation === "project-root")
      h.projects.set("project-a", { projectId: "project-a", rootPath: h.b, archivedAt: null });
    await expect(
      guard.assertInitializationPlacement({
        workspaceId: "workspace",
        cwd: h.a,
        config: { cwd: h.a },
      }),
    ).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
    expect(guard.placement).toBe(pin);
    expect(pin.projectId).toBe("project-a");
  },
);

test.each(["project-grant", "principal", "model", "config"])(
  "final synchronous initialization rejects %s changes after asynchronous placement passes",
  async (change) => {
    const h = await harness();
    const guard = await authorizeRestartRecovery(h.record, h.authority);
    const candidate = { workspaceId: "workspace", cwd: h.a, config: { cwd: h.a } };
    await guard.assertInitializationPlacement(candidate);
    if (change === "project-grant") h.setGrants(["project-b"]);
    if (change === "principal") h.authority.principal = () => ({ permissions: ["workspace.read"] });
    if (change === "model") vi.mocked(h.authority.allowsModel).mockReturnValue(false);
    if (change === "config") candidate.config.cwd = h.b;
    expect(() => guard.assertInitializationCurrent(candidate)).toThrow("DEVELOPER_ACCESS_DENIED");
  },
);

test("initialization retains registered worktree and execution subdirectory semantics", async () => {
  const h = await harness();
  h.retarget("project-a", h.worktree);
  h.record.cwd = h.subdirectory;
  const guard = await authorizeRestartRecovery(h.record, h.authority);
  await guard.assertInitializationPlacement({
    workspaceId: "workspace",
    cwd: h.subdirectory,
    config: { cwd: h.subdirectory },
  });
  guard.assertInitializationCurrent({
    workspaceId: "workspace",
    cwd: h.subdirectory,
    config: { cwd: h.subdirectory },
  });
  expect(guard.placement.projectRoot).toBe(normalizePathForIdentity(h.a));
  expect(guard.placement.workspaceCwd).toBe(normalizePathForIdentity(h.worktree));
});

test("final initialization repeats strict directory checks after paths disappear", async () => {
  const h = await harness();
  h.record.cwd = h.subdirectory;
  h.retarget("project-a", h.worktree);
  const guard = await authorizeRestartRecovery(h.record, h.authority);
  const candidate = {
    workspaceId: "workspace",
    cwd: h.subdirectory,
    config: { cwd: h.subdirectory },
  };
  await guard.assertInitializationPlacement(candidate);
  await rmdir(h.subdirectory);
  expect(() => guard.assertInitializationCurrent(candidate)).toThrow("DEVELOPER_ACCESS_DENIED");
});
