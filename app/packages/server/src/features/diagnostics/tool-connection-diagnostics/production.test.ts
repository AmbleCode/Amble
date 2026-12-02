import { expect, test } from "vitest";
import { createDaemonTestContext } from "../../../server/test-utils/daemon-test-context.js";
import { createTestAgentClients } from "../../../server/test-utils/fake-agent-client.js";
import { diagnosticFixture } from "./fixture.js";
import { createToolDiagnosticsSessionHandler } from "./session.js";
import { SessionAuthorization } from "../../../server/authorization/index.js";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import { observeToolConnectionLaunch } from "./launch.js";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";

test("registered real daemon/client HTTP auth/off/recovery and on-demand schema wire", async () => {
  const fixture = await diagnosticFixture();
  const ctx = await createDaemonTestContext({
    pluginsEnabled: false,
    mcpEnabled: false,
    autoArchiveAfterMerge: false,
    agentClients: createTestAgentClients({ supportsMcpServers: true }),
  });
  try {
    await ctx.client.setMcpRegistry({ servers: { fixture: fixture.config } });
    // Pure in-process fake session; no prompt, process or live provider.
    const agent = await ctx.client.createAgent({ provider: "codex", cwd: ctx.daemon.paseoHome });
    expect((await ctx.client.reviewToolConnection("fixture", agent.id)).launch).toMatchObject({
      provider: "codex",
      status: "matches",
      authentication: "not-established-by-sdk-probe",
    });
    expect(await ctx.client.nativeToolConnection("fixture", agent.id, "status")).toMatchObject({
      agentId: agent.id,
      serverName: "fixture",
      provider: "codex",
      status: "unavailable",
      reason: "active-session-required",
      reconnect: false,
    });
    const review = await ctx.client.reviewToolConnection("fixture");
    expect(fixture.methods).toEqual([]);
    for (const [mode, status] of [
      ["ok", "reachable"],
      ["auth", "authentication-failed"],
      ["transport", "transport-failed"],
      ["ok", "reachable"],
    ] as const) {
      fixture.mode(mode);
      const report = await ctx.client.testToolConnection("fixture", review.revision);
      expect(report.status).toBe(status);
      if (report.probeId) {
        expect(JSON.stringify(report)).not.toContain("inputSchema");
        const schema = await ctx.client.readToolSchema(
          "fixture",
          report.revision,
          report.probeId,
          report.tools[0]!.name,
        );
        expect(schema.provenance).toBe("selected-tools-list-schema");
      }
      expect(JSON.stringify(report)).not.toContain("fixture-private");
    }
    await ctx.client.setMcpRegistry({
      servers: { fixture: { ...fixture.config, headers: { Authorization: "changed-private" } } },
    });
    expect((await ctx.client.reviewToolConnection("fixture", agent.id)).launch?.status).toBe(
      "different",
    );
    await expect(ctx.client.testToolConnection("fixture", review.revision)).rejects.toMatchObject({
      code: "TOOL_DIAGNOSTICS_CHANGED",
    });
    expect(fixture.methods).not.toContain("tools/call");
    await expect(ctx.client.reviewToolConnection("unsaved")).rejects.toMatchObject({
      code: "TOOL_DIAGNOSTICS_NOT_FOUND",
    });
  } finally {
    await ctx.cleanup();
    await fixture.close();
  }
});
test("owner gate precedes parsing and lookup; developer/viewer denied in both directions", async () => {
  let reads = 0;
  const messages: SessionOutboundMessage[] = [];
  const handler = createToolDiagnosticsSessionHandler({
    allowed: () => false,
    server: () => {
      reads++;
      return undefined;
    },
    emit: (message) => messages.push(message),
  });
  await handler.handle({
    type: "tool.diagnostics.review.request",
    requestId: "read",
    operationId: "operation",
    serverName: "bad name",
  });
  expect(reads).toBe(0);
  expect(messages).toMatchObject([
    { type: "rpc_error", payload: { code: "TOOL_DIAGNOSTICS_DENIED" } },
  ]);
  for (const permissions of [["daemon.read"], ["workspace.read", "workspace.write"]] as const) {
    const auth = new SessionAuthorization(permissions);
    expect(
      auth.allowsInbound({
        type: "tool.diagnostics.review.request",
        requestId: "read",
        operationId: "operation",
        serverName: "saved",
      }),
    ).toBe(false);
    expect(
      auth.allowsOutbound({
        type: "tool.diagnostics.cancel.response",
        payload: { requestId: "read" },
      }),
    ).toBe(false);
  }
  handler.dispose();
});
test("final delivery rechecks current owner, config and launch; invalidation drops retained reports", async () => {
  const fixture = await diagnosticFixture();
  let allowed = true;
  let config = fixture.config;
  let active = true;
  let nativeLineage = true;
  const messages: SessionOutboundMessage[] = [];
  const handler = createToolDiagnosticsSessionHandler({
    allowed: () => allowed,
    server: () => config,
    launch: () => ({
      agentId: "agent",
      provider: "opaque-account",
      active,
      known: true,
      config,
      ...(nativeLineage ? { nativeMcpAdapter: "codex" as const } : {}),
    }),
    emit: (message) => messages.push(message),
  });
  try {
    await handler.handle({
      type: "tool.diagnostics.review.request",
      requestId: "read",
      operationId: "operation",
      serverName: "saved",
      agentId: "agent",
    });
    const reply = messages[0]!;
    expect(handler.allowsOutput(reply)).toBe(true);
    nativeLineage = false;
    expect(handler.allowsOutput(reply)).toBe(false);
    nativeLineage = true;
    active = false;
    expect(handler.allowsOutput(reply)).toBe(false);
    active = true;
    config = { ...config, headers: { Authorization: "changed" } };
    expect(handler.allowsOutput(reply)).toBe(false);
    allowed = false;
    expect(handler.allowsOutput(reply)).toBe(false);
  } finally {
    handler.dispose();
    await fixture.close();
  }
});

test("history-only shim cannot count as active native launch even with a captured session object", () => {
  const session = {};
  observeToolConnectionLaunch(session, { saved: { type: "http", url: "http://localhost:1/mcp" } });
  const historySessions = new WeakSet<object>([session]);
  const manager = Object.assign(Object.create(AgentManager.prototype), {
    agents: new Map([
      [
        "history",
        { provider: "codex", session, capabilities: { supportsMcpServers: true }, internal: false },
      ],
    ]),
    historySessions,
    providerDefinitions: new Map(),
  }) as AgentManager;
  expect(manager.getToolConnectionLaunch("history", "saved")).toMatchObject({
    active: false,
    known: false,
  });
  historySessions.delete(session);
  expect(manager.getToolConnectionLaunch("history", "saved")).toMatchObject({
    active: true,
    known: true,
    config: { type: "http" },
  });
});

test("host launch qualification retains alias identity and rejects stale, sibling and non-native lineage", () => {
  const session = {};
  const provider = "opaque-account";
  observeToolConnectionLaunch(
    session,
    { saved: { type: "http", url: "http://localhost:1/mcp" } },
    { provider, nativeMcpAdapter: "codex" },
  );
  const agent = { provider, session, capabilities: { supportsMcpServers: true }, internal: false };
  const definitions = new Map([[provider, { derivedFromProviderId: "codex" }]]);
  const manager = Object.assign(Object.create(AgentManager.prototype), {
    agents: new Map([["agent", agent]]),
    historySessions: new WeakSet(),
    providerDefinitions: definitions,
  }) as AgentManager;
  expect(manager.getToolConnectionLaunch("agent", "saved")).toMatchObject({
    provider,
    active: true,
    nativeMcpAdapter: "codex",
  });
  definitions.set(provider, { derivedFromProviderId: "claude" });
  expect(manager.getToolConnectionLaunch("agent", "saved")).not.toHaveProperty("nativeMcpAdapter");
  definitions.set(provider, { derivedFromProviderId: "codex" });
  agent.provider = "sibling-account";
  definitions.set("sibling-account", { derivedFromProviderId: "codex" });
  expect(manager.getToolConnectionLaunch("agent", "saved")).not.toHaveProperty("nativeMcpAdapter");
  agent.provider = provider;
  agent.session = {};
  expect(manager.getToolConnectionLaunch("agent", "saved")).toMatchObject({ known: false });
  expect(manager.getToolConnectionLaunch("agent", "saved")).not.toHaveProperty("nativeMcpAdapter");
});
