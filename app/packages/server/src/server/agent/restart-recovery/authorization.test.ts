import { expect, test, vi } from "vitest";
import type { StoredAgentRecord } from "../agent-storage.js";
import { authorizeRestartRecovery, type RestartRecoveryAuthority } from "./index.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../../workspace-registry.js";

function harness() {
  const record: StoredAgentRecord = {
    id: "agent",
    provider: "codex",
    cwd: process.cwd(),
    workspaceId: "workspace",
    createdAt: "2026-10-07T00:00:00Z",
    updatedAt: "2026-10-07T00:00:00Z",
    owner: { kind: "device", principalId: "developer" },
    restartRecovery: {},
    labels: {},
    lastStatus: "closed",
  };
  const workspace = {
    workspaceId: "workspace",
    projectId: "project",
    cwd: process.cwd(),
    archivedAt: null as string | null,
  };
  const project = {
    projectId: "project",
    rootPath: process.cwd(),
    archivedAt: null as string | null,
  };
  const deps: RestartRecoveryAuthority = {
    workspaces: { get: vi.fn(async () => workspace) } as unknown as Pick<WorkspaceRegistry, "get">,
    projects: { get: vi.fn(async () => project) } as unknown as Pick<ProjectRegistry, "get">,
    principal: vi.fn(() => ({
      permissions: ["workspace.write"],
      developer: { projectIds: ["project"] },
    })),
    allowsModel: vi.fn(() => true),
    isRemoteProvider: () => false,
  };
  return { record, deps, workspace, project };
}

test("rechecks current device/project/model grants immediately before continuing", async () => {
  const h = harness();
  const check = await authorizeRestartRecovery(h.record, h.deps);
  check();
  vi.mocked(h.deps.principal).mockImplementation(() => {
    throw new Error("OWNER_CREDENTIAL_DENIED");
  });
  expect(check).toThrow("OWNER_CREDENTIAL_DENIED");
});

test.each(["preview", "project", "model", "workspace", "archived-project", "remote", "worker"])(
  "denies %s recovery before provider restoration",
  async (denial) => {
    const h = harness();
    if (denial === "preview")
      vi.mocked(h.deps.principal).mockReturnValue({ permissions: ["workspace.read"] });
    if (denial === "project")
      vi.mocked(h.deps.principal).mockReturnValue({
        permissions: ["workspace.write"],
        developer: { projectIds: ["other"] },
      });
    if (denial === "model") vi.mocked(h.deps.allowsModel).mockReturnValue(false);
    if (denial === "workspace") h.workspace.archivedAt = "archived";
    if (denial === "archived-project") h.project.archivedAt = "archived";
    if (denial === "remote") h.deps.isRemoteProvider = () => true;
    if (denial === "worker") h.record.crossHostLocalWorker = true;
    await expect(authorizeRestartRecovery(h.record, h.deps)).rejects.toThrow(
      "DEVELOPER_ACCESS_DENIED",
    );
  },
);

test("the requesting principal retains authority even when another device created the agent", async () => {
  const h = harness();
  h.record.restartRecovery = { principalId: "requester" };
  await authorizeRestartRecovery(h.record, h.deps);
  expect(h.deps.principal).toHaveBeenCalledWith("requester");
});

test("local-owner tasks continue without a cloud account or pairing", async () => {
  const h = harness();
  h.record.owner = undefined;
  (await authorizeRestartRecovery(h.record, h.deps))();
  expect(h.deps.principal).not.toHaveBeenCalled();
});

test("host-approved current actor is separate from immutable creator ownership", async () => {
  const h = harness();
  h.record.owner = { kind: "device", principalId: "creator-A" };
  h.record.restartRecovery = { principalId: "creator-A" };
  const current = vi.fn();
  vi.mocked(h.deps.principal).mockImplementation((id) => {
    if (id !== "approver-B") throw new Error("creator revoked");
    return { permissions: ["workspace.write"], developer: { projectIds: ["project"] } };
  });
  const guard = await authorizeRestartRecovery(h.record, h.deps, undefined, {
    actor: { kind: "principal", principalId: "approver-B" },
    assertCurrent: current,
  });
  guard();
  expect(h.record.owner.principalId).toBe("creator-A");
  expect(h.record.restartRecovery.principalId).toBe("creator-A");
  expect(h.deps.principal).toHaveBeenCalledWith("approver-B");
  vi.mocked(h.deps.principal).mockImplementation(() => {
    throw new Error("approver revoked");
  });
  expect(guard).toThrow("approver revoked");
});

test("explicit local-owner override never falls through to creator grants and remains guarded", async () => {
  const h = harness();
  const current = vi.fn();
  const guard = await authorizeRestartRecovery(h.record, h.deps, undefined, {
    actor: { kind: "local-owner" },
    assertCurrent: current,
  });
  expect(h.deps.principal).not.toHaveBeenCalled();
  current.mockImplementation(() => {
    throw new Error("task revoked");
  });
  expect(guard).toThrow("task revoked");
});

test.each(["live-session", "remote", "worker", "project", "model"])(
  "approved actor retains %s denial",
  async (denial) => {
    const h = harness();
    if (denial === "live-session") h.record.restartRecovery = { requiresLiveSession: true };
    if (denial === "remote") h.deps.isRemoteProvider = () => true;
    if (denial === "worker") h.record.crossHostLocalWorker = true;
    if (denial === "project")
      vi.mocked(h.deps.principal).mockReturnValue({
        permissions: ["workspace.write"],
        developer: { projectIds: ["other"] },
      });
    if (denial === "model") vi.mocked(h.deps.allowsModel).mockReturnValue(false);
    await expect(
      authorizeRestartRecovery(h.record, h.deps, undefined, {
        actor: { kind: "principal", principalId: "approver" },
        assertCurrent: () => {},
      }),
    ).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
  },
);
