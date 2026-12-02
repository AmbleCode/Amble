import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client";
function fixture(features: Record<string, boolean> = {}) {
  const send = vi.fn();
  const client = Object.assign(Object.create(DaemonClient.prototype), {
    lastServerInfoMessage: { features },
    createRequestId: () => "operation",
    sendNamespacedCorrelatedSessionRequest: send,
  }) as DaemonClient;
  return { client, send };
}
test("old hosts never receive native MCP or other new workbench requests", async () => {
  const f = fixture({ semanticSearch: true });
  await expect(f.client.nativeToolConnection("tools", "agent", "status")).rejects.toThrow(
    "UNSUPPORTED",
  );
  await expect(
    f.client.getDependencyAlerts({ cwd: "/project", workspaceId: "workspace" }),
  ).rejects.toThrow("UNAVAILABLE");
  await expect(
    f.client.projectReview({
      cwd: "/project",
      workspaceId: "workspace",
      input: { action: "load", source: "worktree" },
    }),
  ).rejects.toThrow("UNAVAILABLE");
  await expect(
    f.client.executeSemanticSearch({
      cwd: "/project",
      workspaceId: "workspace",
      agentId: "agent",
      input: { action: "search", query: "name", mode: "hybrid" },
    }),
  ).rejects.toThrow("HYBRID_UNSUPPORTED");
  expect(f.send).not.toHaveBeenCalled();
});
test("native MCP request preserves selected server, conversation, action token and rejects foreign response", async () => {
  const f = fixture({ toolConnectionDiagnostics: true, nativeMcpHealth: true });
  const report = { agentId: "agent", serverName: "tools" };
  f.send.mockResolvedValueOnce({ report });
  expect(await f.client.nativeToolConnection("tools", "agent", "reconnect", "claim")).toBe(report);
  expect(f.send.mock.calls[0][0].message).toEqual({
    type: "tool.diagnostics.native.request",
    serverName: "tools",
    agentId: "agent",
    action: "reconnect",
    token: "claim",
    operationId: "operation",
  });
  f.send.mockResolvedValueOnce({ report: { ...report, agentId: "foreign" } });
  await expect(f.client.nativeToolConnection("tools", "agent", "status")).rejects.toThrow(
    "CHANGED",
  );
});
test("dependency and review replies cannot cross the requested checkout", async () => {
  const f = fixture({ dependencyAlerts: true, projectReview: true });
  f.send.mockResolvedValueOnce({ workspaceId: "workspace", cwd: "/foreign", result: {} });
  await expect(
    f.client.getDependencyAlerts({ cwd: "/project", workspaceId: "workspace" }),
  ).rejects.toThrow("SCOPE_CHANGED");
  f.send.mockResolvedValueOnce({ workspaceId: "foreign", cwd: "/project", result: {} });
  await expect(
    f.client.projectReview({
      cwd: "/project",
      workspaceId: "workspace",
      input: { action: "load", source: "worktree" },
    }),
  ).rejects.toThrow("SCOPE_CHANGED");
});
