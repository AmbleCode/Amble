import { expect, test, vi } from "vitest";
import { createUnloadAgentAuthorizer, registerUnloadAgentTool } from "./index.js";
import type { PaseoToolResult } from "../../../server/agent/tools/types.js";
import type { AgentOwner } from "../../../server/agent/agent-owner.js";

function harness() {
  const caller: { workspaceId: string; provider: string; owner?: AgentOwner; session: object } = {
    workspaceId: "w",
    provider: "codex",
    owner: { kind: "device", principalId: "device" },
    session: {},
  };
  const target = { workspaceId: "target-workspace", provider: "codex" };
  const principal: { permissions: string[]; developer?: { projectIds: string[] } } = {
    permissions: ["workspace.write"],
    developer: { projectIds: ["allowed"] },
  };
  const stored = vi.fn(async () => target);
  const workspace = { projectId: "allowed", archivedAt: null as string | null };
  let revision = 0;
  const authorize = createUnloadAgentAuthorizer({
    getAgent: (id) => {
      if (id === "caller") return caller;
      return id === "target" ? target : null;
    },
    getStoredAgent: stored,
    getWorkspace: async () => workspace,
    getProject: async () => ({ archivedAt: null }),
    requirePrincipal: () => principal,
    isRemoteProvider: (provider) => provider === "remote",
    placementRevision: () => revision,
  });
  return {
    caller,
    target,
    principal,
    stored,
    workspace,
    authorize,
    mutatePlacement: () => {
      revision++;
    },
  };
}

test("developer may unload only in a currently approved project; revocation invalidates admission", async () => {
  const h = harness();
  const guard = await h.authorize("caller", "target");
  guard();
  h.principal.developer!.projectIds = [];
  expect(guard).toThrow("CHAT_UNLOAD_ACCESS_DENIED");
});
test.each(["viewer", "service", "remote", "unapproved", "unbound", "archived"])(
  "denies %s",
  async (kind) => {
    const h = harness();
    if (kind === "viewer") h.principal.permissions = ["workspace.read"];
    if (kind === "service") delete h.principal.developer;
    if (kind === "remote") h.caller.provider = "remote";
    if (kind === "unapproved") h.principal.developer!.projectIds = ["another-project"];
    if (kind === "archived") h.workspace.archivedAt = "2026-10-22";
    await expect(h.authorize(kind === "unbound" ? undefined : "caller", "target")).rejects.toThrow(
      "CHAT_UNLOAD_ACCESS_DENIED",
    );
  },
);
test("Owner permission and original local Owner admission remain supported", async () => {
  const h = harness();
  h.principal.permissions.push("daemon.manage");
  delete h.principal.developer;
  (await h.authorize("caller", "target"))();
  delete h.caller.owner;
  (await h.authorize("caller", "target"))();
});
test("changed caller session or target ownership cannot reuse admission", async () => {
  const h = harness();
  const guard = await h.authorize("caller", "target");
  h.caller.session = {};
  expect(guard).toThrow("CHAT_UNLOAD_ACCESS_DENIED");
});
test("workspace/project mutations invalidate a captured Developer placement", async () => {
  const h = harness();
  const guard = await h.authorize("caller", "target");
  h.mutatePlacement();
  expect(guard).toThrow("CHAT_UNLOAD_ACCESS_DENIED");
});
test("final placement read rejects a changed target project before its mutation event", async () => {
  const h = harness();
  const guard = await h.authorize("caller", "target");
  h.workspace.projectId = "another-project";
  await expect(guard.assertPlacementCurrent!()).rejects.toThrow("CHAT_UNLOAD_ACCESS_DENIED");
});

test("unbound native schema denies before authorization/target resolver; owner route is explicit", async () => {
  let execute!: (input: { agentId: string }) => Promise<PaseoToolResult>;
  const port = {
    authorize: vi.fn(async () => () => {}),
    unload: vi.fn(async () => true),
    audit: vi.fn(),
  };
  const registerTool = (_name: string, _config: unknown, handler: typeof execute) => {
    execute = handler;
  };
  registerUnloadAgentTool({ registerTool, port });
  await expect(execute({ agentId: "target" })).rejects.toThrow("CHAT_UNLOAD_ACCESS_DENIED");
  expect(port.authorize).not.toHaveBeenCalled();
  expect(port.unload).not.toHaveBeenCalled();
  registerUnloadAgentTool({ registerTool, port, ownerEndpoint: true, schemaOnly: true });
  await expect(execute({ agentId: "target" })).rejects.toThrow("CHAT_UNLOAD_ACCESS_DENIED");
  expect(port.unload).not.toHaveBeenCalled();
  registerUnloadAgentTool({ registerTool, port, ownerEndpoint: true });
  expect(await execute({ agentId: "target" })).toMatchObject({
    structuredContent: { success: true, unloaded: true },
  });
  expect(port.audit).toHaveBeenCalledWith({
    callerId: undefined,
    targetId: "target",
    outcome: "unloaded",
  });
});
test("tool audits safety refusal and permission failure", async () => {
  let execute!: (input: { agentId: string }) => Promise<PaseoToolResult>;
  const port = {
    authorize: vi.fn(async () => () => {}),
    unload: vi.fn(async () => false),
    audit: vi.fn(),
  };
  registerUnloadAgentTool({
    registerTool: (_n, _c, handler) => {
      execute = handler;
    },
    port,
    callerId: "caller",
  });
  expect(await execute({ agentId: "target" })).toMatchObject({
    structuredContent: { success: true, unloaded: false },
  });
  port.authorize.mockRejectedValueOnce(new Error("CHAT_UNLOAD_ACCESS_DENIED"));
  await expect(execute({ agentId: "target" })).rejects.toThrow("CHAT_UNLOAD_ACCESS_DENIED");
  expect(port.audit.mock.calls.map(([entry]) => entry.outcome)).toEqual([
    "retained",
    "denied-or-failed",
  ]);
});
