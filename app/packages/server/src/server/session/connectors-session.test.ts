import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  ConnectorsAgentAppsResponseSchema,
  ConnectorsCatalogResponseSchema,
  ConnectorsToolsResponseSchema,
} from "@getpaseo/protocol/connectors";
import { McpDiagnosticTransportError } from "../../integrations/mcp-diagnostics/index.js";
import type { ConnectorToolLister } from "../../features/connections/connectors/index.js";
import {
  CONNECTORS,
  ConnectorAccountStore,
  ConnectorsService,
  isConnectorListed,
} from "../../features/connections/connectors/index.js";
import type { SessionOutboundMessage } from "../messages.js";
import { HostSettingsSession } from "./host-settings-session.js";

const dirs: string[] = [];

afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

async function setup(options: { canManage: boolean; withServices?: boolean }) {
  const dir = await mkdtemp(path.join(tmpdir(), "connectors-session-"));
  dirs.push(dir);
  const connectors = options.withServices
    ? new ConnectorsService({
        accounts: new ConnectorAccountStore(path.join(dir, "connectors", "accounts.json")),
        registry: {
          read: () => ({}),
          write: () => ({ ok: true, snapshot: { servers: [] } }),
        },
      })
    : undefined;
  const emitted: SessionOutboundMessage[] = [];
  const session = new HostSettingsSession({
    paseoHome: dir,
    daemonConfigStore: { get: () => ({}) } as never,
    ...(connectors ? { connectors } : {}),
    emit: (message) => void emitted.push(message),
    canManage: () => options.canManage,
  });
  return { session, emitted, dir };
}

describe("connectors RPC refusals carry a diagnostic code", () => {
  it("refuses a caller without computer management before parsing the request", async () => {
    const { session, emitted } = await setup({ canManage: false, withServices: true });
    await session.handle({ type: "connectors.catalog.request", requestId: "r1" });
    expect(emitted[0]).toMatchObject({
      type: "rpc_error",
      payload: { code: "permission_denied" },
    });
  });

  it("reports the feature unavailable when the host has no connector service", async () => {
    const { session, emitted } = await setup({ canManage: true });
    await session.handle({ type: "connectors.catalog.request", requestId: "r1" });
    expect(emitted[0]).toMatchObject({
      type: "connectors.catalog.response",
      payload: { connectors: [], diagnostic: "CONNECTOR_UNAVAILABLE" },
    });
  });

  it("lists the catalogue with every row not connected and no broker", async () => {
    const { session, emitted } = await setup({ canManage: true, withServices: true });
    await session.handle({ type: "connectors.catalog.request", requestId: "r1" });
    const response = emitted[0];
    expect(response?.type).toBe("connectors.catalog.response");
    if (response?.type !== "connectors.catalog.response") return;
    expect(response.payload.composioAvailable).toBe(false);
    expect(response.payload.connectors.length).toBeGreaterThanOrEqual(10);
    for (const row of response.payload.connectors) {
      expect(row.account.state).toBe("not-connected");
      expect(row.account.keySaved).toBe(false);
      expect(row.account).not.toHaveProperty("key");
      expect(row.account).not.toHaveProperty("token");
      expect(row.account).not.toHaveProperty("secret");
    }
  });

  it("a failed connect returns a diagnostic instead of throwing over the wire", async () => {
    const { session, emitted } = await setup({ canManage: true, withServices: true });
    await session.handle({
      type: "connectors.account.request",
      requestId: "r1",
      connectorId: "notion",
      action: "connect",
    });
    expect(emitted[0]).toMatchObject({
      type: "connectors.account.response",
      payload: { ok: false, diagnostic: "CONNECTOR_OAUTH_UNAVAILABLE" },
    });
  });

  it("an unknown connector returns a stable code", async () => {
    const { session, emitted } = await setup({ canManage: true, withServices: true });
    await session.handle({
      type: "connectors.account.request",
      requestId: "r1",
      connectorId: "missing-app",
      action: "test",
    });
    expect(emitted[0]).toMatchObject({
      payload: { ok: false, diagnostic: "CONNECTOR_UNKNOWN" },
    });
  });

  it("sends the whole list only to a client that accepts more than 200 entries", async () => {
    const { session, emitted } = await setup({ canManage: true, withServices: true });
    await session.handle({ type: "connectors.catalog.request", requestId: "r1" });
    await session.handle({ type: "connectors.catalog.request", requestId: "r2", extended: true });
    const sizes = emitted.map((message) =>
      message.type === "connectors.catalog.response" ? message.payload.connectors.length : -1,
    );
    const listed = CONNECTORS.filter((entry) => isConnectorListed(entry.id));
    expect(sizes).toEqual([200, listed.length]);
    for (const message of emitted) {
      expect(() => ConnectorsCatalogResponseSchema.parse(message)).not.toThrow();
    }
  });

  it("refuses the removed broker with a code and never echoes a key", async () => {
    const { session, emitted } = await setup({ canManage: true, withServices: true });
    await session.handle({
      type: "connectors.composio.request",
      requestId: "r1",
      action: "enable",
      apiKey: "cmp_secret",
      acknowledgeDisclosure: true,
    });
    expect(emitted[0]).toMatchObject({
      type: "connectors.composio.response",
      payload: {
        ok: false,
        status: { enabled: false, keySaved: false },
        diagnostic: "CONNECTOR_COMPOSIO_UNAVAILABLE",
      },
    });
    expect(JSON.stringify(emitted)).not.toContain("cmp_secret");
  });
});

describe("connected apps for one agent (ADR-0333)", () => {
  function agentsView() {
    return {
      getToolConnectionLaunch: (agentId: string) => ({
        agentId,
        provider: "claude",
        active: true,
        supportsMcpServers: true,
        known: true,
        config: {
          type: "http" as const,
          url: "https://api.githubcopilot.com/mcp/",
          // The launch carried the key the app was connected with (ADR-0333).
          headers: { Authorization: "Bearer ghp_secret_value" },
        },
      }),
      getAgent: () => ({ provider: "claude", config: {} }),
      isManagerCoordinator: () => false,
      isRemoteModelProvider: () => false,
      isSongNativeMcpSuppressed: async () => false,
    };
  }

  async function withAgents(canManage: () => boolean) {
    const dir = await mkdtemp(path.join(tmpdir(), "connectors-agent-apps-"));
    dirs.push(dir);
    const registry: Record<string, unknown> = {};
    const connectors = new ConnectorsService({
      accounts: new ConnectorAccountStore(path.join(dir, "connectors", "accounts.json")),
      registry: {
        read: () => registry as never,
        write: (write) => {
          Object.assign(registry, write.servers ?? {});
          return { ok: true, snapshot: { servers: [] } } as never;
        },
      },
      agents: agentsView() as never,
    });
    await connectors.connect({ connectorId: "github", key: "ghp_secret_value" });
    const emitted: SessionOutboundMessage[] = [];
    const session = new HostSettingsSession({
      paseoHome: dir,
      daemonConfigStore: { get: () => ({}) } as never,
      connectors,
      emit: (message) => void emitted.push(message),
      canManage,
    });
    return { session, emitted };
  }

  it("refuses a Viewer before reading anything", async () => {
    const { session, emitted } = await setup({ canManage: false, withServices: true });
    await session.handle({
      type: "connectors.agent_apps.list.request",
      requestId: "r1",
      agentId: "a1",
    });
    expect(emitted).toEqual([
      expect.objectContaining({
        type: "rpc_error",
        payload: expect.objectContaining({ code: "permission_denied" }),
      }),
    ]);
  });

  it("says the feature is unavailable on a host without the connector service", async () => {
    const { session, emitted } = await setup({ canManage: true });
    await session.handle({
      type: "connectors.agent_apps.list.request",
      requestId: "r1",
      agentId: "a1",
    });
    expect(emitted[0]).toMatchObject({
      type: "connectors.agent_apps.list.response",
      payload: { apps: [], diagnostic: "CONNECTOR_UNAVAILABLE" },
    });
  });

  it("says the feature is unavailable when the service has no agent launches", async () => {
    const { session, emitted } = await setup({ canManage: true, withServices: true });
    await session.handle({
      type: "connectors.agent_apps.list.request",
      requestId: "r1",
      agentId: "a1",
    });
    expect(emitted[0]).toMatchObject({
      payload: { apps: [], diagnostic: "CONNECTOR_UNAVAILABLE" },
    });
  });

  it("lists the connected app and its launch state without the key", async () => {
    const { session, emitted } = await withAgents(() => true);
    await session.handle({
      type: "connectors.agent_apps.list.request",
      requestId: "r1",
      agentId: "a1",
    });
    expect(emitted[0]).toMatchObject({
      type: "connectors.agent_apps.list.response",
      payload: {
        agentId: "a1",
        apps: [{ connectorId: "github", name: "GitHub", launch: "ready" }],
      },
    });
    expect(() => ConnectorsAgentAppsResponseSchema.parse(emitted[0])).not.toThrow();
    expect(JSON.stringify(emitted)).not.toContain("ghp_secret_value");
  });

  it("sends no list when Owner authority is revoked while the host reads it", async () => {
    let calls = 0;
    // Allowed at dispatch, revoked by the time the list is ready.
    const { session, emitted } = await withAgents(() => calls++ === 0);
    await session.handle({
      type: "connectors.agent_apps.list.request",
      requestId: "r1",
      agentId: "a1",
    });
    expect(emitted[0]).toMatchObject({ payload: { apps: [], diagnostic: "CONNECTOR_DENIED" } });
  });
});

describe("one connected app's tools (ADR-0334)", () => {
  async function withTools(lister: ConnectorToolLister, canManage: () => boolean = () => true) {
    const dir = await mkdtemp(path.join(tmpdir(), "connectors-tools-"));
    dirs.push(dir);
    const registry: Record<string, unknown> = {};
    const connectors = new ConnectorsService({
      accounts: new ConnectorAccountStore(path.join(dir, "connectors", "accounts.json")),
      registry: {
        read: () => registry as never,
        write: (write) => {
          Object.assign(registry, write.servers ?? {});
          return { ok: true, snapshot: { servers: [] } } as never;
        },
      },
      listTools: lister,
    });
    await connectors.connect({ connectorId: "github", key: "ghp_secret_value" });
    const emitted: SessionOutboundMessage[] = [];
    const session = new HostSettingsSession({
      paseoHome: dir,
      daemonConfigStore: { get: () => ({}) } as never,
      connectors,
      emit: (message) => void emitted.push(message),
      canManage,
    });
    return { session, emitted };
  }
  const request = {
    type: "connectors.tools.list.request" as const,
    requestId: "r1",
    connectorId: "github",
  };

  it("refuses a Viewer before reading anything", async () => {
    let called = false;
    const { session, emitted } = await withTools(
      async () => {
        called = true;
        return { tools: [], partial: false };
      },
      () => false,
    );
    await session.handle(request);
    expect(emitted[0]).toMatchObject({ type: "rpc_error", payload: { code: "permission_denied" } });
    expect(called).toBe(false);
  });

  it("says the feature is unavailable on a host without the connector service", async () => {
    const { session, emitted } = await setup({ canManage: true });
    await session.handle(request);
    expect(emitted[0]).toMatchObject({
      type: "connectors.tools.list.response",
      payload: { tools: [], partial: false, diagnostic: "CONNECTOR_UNAVAILABLE" },
    });
  });

  it("lists names and descriptions without the key", async () => {
    const { session, emitted } = await withTools(
      async () =>
        ({
          tools: [
            { name: "search_code", description: "Search code.", inputSchema: { type: "object" } },
          ],
          partial: false,
        }) as never,
    );
    await session.handle(request);
    expect(emitted[0]).toMatchObject({
      type: "connectors.tools.list.response",
      payload: {
        connectorId: "github",
        tools: [{ name: "search_code", description: "Search code." }],
      },
    });
    expect(() => ConnectorsToolsResponseSchema.parse(emitted[0])).not.toThrow();
    expect(JSON.stringify(emitted)).not.toContain("ghp_secret_value");
    expect(JSON.stringify(emitted)).not.toContain("inputSchema");
  });

  it("a server that refuses the key returns a diagnostic, not an exception", async () => {
    const { session, emitted } = await withTools(async () => {
      throw new McpDiagnosticTransportError("TOOL_DIAGNOSTICS_AUTHENTICATION");
    });
    await session.handle(request);
    expect(emitted[0]).toMatchObject({
      payload: { tools: [], diagnostic: "CONNECTOR_TOOLS_AUTHENTICATION" },
    });
  });

  it("an app that is not connected returns its code", async () => {
    const { session, emitted } = await withTools(async () => ({ tools: [], partial: false }));
    await session.handle({ ...request, connectorId: "notion" });
    expect(emitted[0]).toMatchObject({ payload: { diagnostic: "CONNECTOR_NOT_CONNECTED" } });
  });

  it("sends no list when Owner authority is revoked during the read", async () => {
    let calls = 0;
    const { session, emitted } = await withTools(
      async () => ({ tools: [{ name: "search_code" }], partial: false }),
      () => calls++ === 0,
    );
    await session.handle(request);
    expect(emitted[0]).toMatchObject({ payload: { tools: [], diagnostic: "CONNECTOR_DENIED" } });
  });
});
