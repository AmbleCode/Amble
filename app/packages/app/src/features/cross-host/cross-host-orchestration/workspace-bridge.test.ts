import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { DEVELOPER_PERMISSIONS } from "@getpaseo/protocol/developer-access";
import { DAEMON_PERMISSIONS } from "@getpaseo/protocol/messages";
vi.mock("@/runtime/host-runtime", () => ({ getHostRuntimeStore: vi.fn() }));
vi.mock("@/desktop/host", () => ({ getDesktopHost: vi.fn() }));
vi.mock("../../diagnostics/error-history", () => ({
  stripSecretsFromText: (text: string) => text,
}));
import { executeCrossHostAgentRequest } from "./agent-bridge";

const identity = { clientGeneration: 1, activeConnectionId: "paired-mac" };
function fixture(role: "owner" | "developer" = "owner") {
  const request = {
    requestId: randomUUID(),
    operation: "create_workspace",
    serverId: "mac",
    projectId: "project",
    workspaceId: "anchor",
    workspaceOptions: {
      title: "Native input check",
      branchName: "checks/input",
      baseBranch: "refs/heads/main",
    },
  };
  const target = {
    getConnectionState: () => ({ status: "connected" }),
    getLastServerInfoMessage: vi.fn(() => ({
      serverId: "mac",
      permissions: role === "owner" ? [...DAEMON_PERMISSIONS] : [...DEVELOPER_PERMISSIONS],
    })),
    fetchWorkspaces: vi.fn(async () => ({
      entries: [{ id: "anchor", projectId: "project" }],
      pageInfo: { hasMore: false, nextCursor: null },
    })),
    createWorkspace: vi.fn(async () => ({ workspace: { id: "fresh", projectId: "project" } })),
    fetchAgent: vi.fn(),
    createAgent: vi.fn(),
  };
  const guards = {
    getIdentity: () => identity,
    authorizeWrite: async () => false,
    authorizeRequest: vi.fn(async () => role as "owner" | "developer" | null),
  };
  const run = () =>
    executeCrossHostAgentRequest(request, () => target as unknown as DaemonClient, guards);
  return { request, target, guards, run };
}

describe("connected-host workspace creation", () => {
  it.each(["owner"] as const)(
    "creates with %s authority without probing an agent",
    async (role) => {
      const { request, target, run } = fixture(role);
      expect(await run()).toMatchObject({
        status: "ok",
        workspaceId: "anchor",
        createdWorkspaceId: "fresh",
      });
      expect(target.createWorkspace).toHaveBeenCalledWith({
        source: {
          kind: "worktree",
          action: "branch-off",
          projectId: "project",
          branchName: "checks/input",
          baseBranch: "refs/heads/main",
        },
        title: "Native input check",
        requestId: request.requestId,
        idempotencyKey: request.requestId,
      });
      expect(target.fetchAgent).not.toHaveBeenCalled();
      expect(target.createAgent).not.toHaveBeenCalled();
    },
  );
  it("denies a Developer using a wider Owner target connection", async () => {
    const { target, guards, run } = fixture();
    guards.authorizeRequest.mockResolvedValue("developer");
    expect(await run()).toMatchObject({ status: "denied", code: "CROSS_HOST_TARGET_DENIED" });
    expect(target.createWorkspace).not.toHaveBeenCalled();
  });
  it("denies a viewer before project reads or provisioning", async () => {
    const { target, run } = fixture();
    target.getLastServerInfoMessage.mockReturnValue({ serverId: "mac", permissions: [] });
    expect(await run()).toMatchObject({ status: "denied", code: "CROSS_HOST_TARGET_DENIED" });
    expect(target.fetchWorkspaces).not.toHaveBeenCalled();
    expect(target.createWorkspace).not.toHaveBeenCalled();
  });
  it("cannot provision a project outside the approved anchor", async () => {
    const { target, run } = fixture();
    target.fetchWorkspaces.mockResolvedValue({
      entries: [],
      pageInfo: { hasMore: false, nextCursor: null },
    });
    expect(await run()).toMatchObject({ status: "denied", code: "CROSS_HOST_PROJECT_MISMATCH" });
    expect(target.createWorkspace).not.toHaveBeenCalled();
  });
  it("rechecks revoked source authority after asynchronous lookup before writing", async () => {
    const { target, guards, run } = fixture();
    guards.authorizeRequest.mockResolvedValueOnce("owner").mockResolvedValue(null);
    expect(await run()).toMatchObject({ status: "denied", code: "CROSS_HOST_GRANT_REVOKED" });
    expect(target.createWorkspace).not.toHaveBeenCalled();
  });
  it("does not report success when the connection changes during creation", async () => {
    const { target, guards, run } = fixture();
    let current = identity;
    guards.getIdentity = () => current;
    target.createWorkspace.mockImplementation(async () => {
      current = { ...identity, clientGeneration: 2 };
      return { workspace: { id: "fresh", projectId: "project" } };
    });
    expect(await run()).toMatchObject({
      status: "unknown_outcome",
      code: "CROSS_HOST_TARGET_CHANGED",
    });
  });
  it("suppresses created resource details if authority is withdrawn during creation", async () => {
    const { guards, run } = fixture();
    guards.authorizeRequest
      .mockResolvedValueOnce("owner")
      .mockResolvedValueOnce("owner")
      .mockResolvedValue(null);
    const result = await run();
    expect(result).toMatchObject({ status: "unknown_outcome", code: "CROSS_HOST_GRANT_REVOKED" });
    expect(result.createdWorkspaceId).toBeUndefined();
  });
  it("rejects a returned workspace in another project", async () => {
    const { target, run } = fixture();
    target.createWorkspace.mockResolvedValue({
      workspace: { id: "wrong", projectId: "other-project" },
    });
    expect(await run()).toMatchObject({
      status: "unknown_outcome",
      code: "CROSS_HOST_WORKSPACE_MISMATCH",
    });
  });
});
