import { expect, test, vi } from "vitest";
import { createResponsibilityAuthority } from "./authority.js";
import { fixture, target } from "./fixture.test-support.js";

function setup() {
  const f = fixture();
  const access = {
    ownerId: "owner",
    actor: "owner" as const,
    authorize: f.owner.authorize,
    assertCurrent: () => {
      if (!f.owner.current()) throw new Error("SESSION_REVOKED");
    },
  };
  const authority = createResponsibilityAuthority({
    ...f.ports,
    assertOpen: () => {},
    generation: f.generation,
  });
  return { ...f, access, authority };
}
test("local reviewer cannot replace the original stored principal with owner authority", async () => {
  const f = setup();
  const resolved = await f.authority.resolve(f.access, target);
  expect(resolved.snapshot).toMatchObject({
    principalId: "original-device",
    provider: "claude",
    model: "reviewed-model",
    target,
  });
  expect(resolved.snapshot.executionPlacement).toMatch(/^[a-f0-9]{64}$/);
  f.revoke();
  expect(resolved.assertCurrent).toThrow("SONG_RESPONSIBILITY_DENIED");
  await expect(f.authority.resolve(f.access, target)).rejects.toMatchObject({
    code: "SONG_RESPONSIBILITY_DENIED",
  });
  expect(f.principal.mock.calls.every(([id]) => id === "original-device")).toBe(true);
});

test("canonical restart placement denial becomes a typed private-access denial", async () => {
  const f = setup();
  vi.spyOn(f.ports.authority.workspaces, "get").mockResolvedValue(null);
  await expect(f.authority.resolve(f.access, target)).rejects.toMatchObject({
    code: "SONG_RESPONSIBILITY_DENIED",
  });
});

test.each(["principal", "storage", "workspace", "page"])(
  "unexpected %s failure preserves its original error instead of enabling controls",
  async (dependency) => {
    const f = setup();
    const failure = new Error(`UNEXPECTED_${dependency}`);
    if (dependency === "principal")
      f.principal.mockImplementation(() => {
        throw failure;
      });
    if (dependency === "storage") f.storage.get.mockRejectedValue(failure);
    if (dependency === "workspace")
      vi.spyOn(f.ports.authority.workspaces, "get").mockRejectedValue(failure);
    if (dependency === "page") vi.mocked(f.ports.pages.execute).mockRejectedValue(failure);
    await expect(f.authority.resolve(f.access, target)).rejects.toBe(failure);
  },
);

test("native rechecks preserve storage failures and type only canonical restart denials", async () => {
  const f = setup();
  const resolved = await f.authority.resolve(f.access, target);
  const failure = new Error("UNEXPECTED_STORAGE_RECHECK");
  f.storage.get.mockRejectedValueOnce(failure);
  await expect(resolved.initializationAdmission.recheck?.(f.context())).rejects.toBe(failure);
  await resolved.initializationAdmission.recheck?.(f.context());
  const changed = f.context();
  changed.launchConfig = { ...changed.launchConfig, model: "unreviewed" };
  expect(() => resolved.initializationAdmission.assertCurrent(changed)).toThrow(
    "SONG_RESPONSIBILITY_DENIED",
  );
});
test.each([
  "developer",
  "automation",
  "remote",
  "worker",
  "live-session",
  "archived",
  "foreign-target",
])("denies %s before native initialization", async (variant) => {
  const f = setup();
  if (variant === "developer")
    f.principal.mockImplementation(() => ({
      permissions: ["workspace.write", "daemon.manage", "automation.manage"],
      developer: { projectIds: ["project"] },
    }));
  if (variant === "automation")
    f.principal.mockReturnValue({ permissions: ["workspace.write", "daemon.manage"] });
  if (variant === "remote")
    f.replace({ ...f.record(), config: { ...f.record().config, remoteInference: true } });
  if (variant === "worker") f.replace({ ...f.record(), crossHostLocalWorker: true });
  if (variant === "live-session")
    f.replace({ ...f.record(), restartRecovery: { requiresLiveSession: true } });
  if (variant === "archived") f.replace({ ...f.record(), archivedAt: new Date().toISOString() });
  const requested = variant === "foreign-target" ? { ...target, workspaceId: "foreign" } : target;
  await expect(f.authority.resolve(f.access, requested)).rejects.toThrow();
});
test("prospective final native model and original principal are rechecked after storage awaits", async () => {
  const f = setup();
  const resolved = await f.authority.resolve(f.access, target);
  await resolved.initializationAdmission.recheck?.(f.context());
  resolved.initializationAdmission.assertCurrent(f.context());
  const changed = f.context();
  changed.launchConfig = { ...changed.launchConfig, model: "unreviewed" };
  expect(() => resolved.initializationAdmission.assertCurrent(changed)).toThrow();
  f.storage.get.mockImplementationOnce(async () => {
    f.revoke();
    return f.record();
  });
  await expect(resolved.initializationAdmission.recheck?.(f.context())).rejects.toThrow();
});
test("current page/workspace, generation and retained session fence old authorizations", async () => {
  const f = setup();
  const resolved = await f.authority.resolve(f.access, target);
  f.invalidate();
  expect(resolved.assertCurrent).toThrow();
  const second = setup();
  second.ports.pages.execute = vi.fn(async () => {
    second.denySession();
    return { type: "bindings", bindings: [second.page] };
  });
  await expect(second.authority.resolve(second.access, target)).rejects.toThrow("SESSION_REVOKED");
});

test.each(["workspaces", "projects"] as const)(
  "durable admission requires the %s placement capture capability",
  async (registry) => {
    const f = setup();
    f.ports.authority[registry].capturePlacement = undefined;
    await expect(f.authority.resolve(f.access, target)).rejects.toMatchObject({
      code: "SONG_RESPONSIBILITY_DENIED",
    });
    expect(f.ports.schedules.reserveResponsibilityWake).not.toHaveBeenCalled();
  },
);

test.each(["workspaces", "projects"] as const)(
  "unexpected %s capture failures preserve their identity",
  async (registry) => {
    const f = setup();
    const failure = new Error("UNEXPECTED_PLACEMENT_STORAGE_FAILURE");
    vi.mocked(f.ports.authority[registry].capturePlacement!).mockRejectedValue(failure);
    await expect(f.authority.resolve(f.access, target)).rejects.toBe(failure);
  },
);

test("captures workspace then its project before canonical restart placement lookups", async () => {
  const f = setup();
  const workspaces = f.ports.authority.workspaces;
  const projects = f.ports.authority.projects;
  const workspace = await workspaces.get("workspace");
  const project = await projects.get("project");
  if (!workspace || !project) throw new Error("fixture placement");
  const order: string[] = [];
  workspaces.capturePlacement = vi.fn(async (id) => {
    expect(id).toBe("workspace");
    order.push("workspace");
    return { record: workspace, assertCurrent: () => {} };
  });
  projects.capturePlacement = vi.fn(async (id) => {
    expect(id).toBe(workspace.projectId);
    expect(order).toEqual(["workspace"]);
    order.push("project");
    return { record: project, assertCurrent: () => {} };
  });
  vi.mocked(workspaces.get).mockImplementation(async () => {
    expect(order).toEqual(["workspace", "project"]);
    return workspace;
  });
  const resolved = await f.authority.resolve(f.access, target);
  expect(resolved.assertCurrent).not.toThrow();
});
