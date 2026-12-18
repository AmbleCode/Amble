import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  createPaseoAgentToolManifest,
  createPaseoToolCatalog,
  type PaseoToolHostDependencies,
} from "../../../server/agent/tools/paseo-tools.js";
import { assertPaseoToolOutputCurrent } from "../../../server/agent/tools/paseo-tool-serialization.js";
import { createAgentMcpServer } from "../../../server/agent/mcp-server.js";
import { createRemoteAmbleTools } from "../../../server/agent/providers/remote/amble-tools.js";
import {
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
} from "../../../server/workspace-registry.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import {
  createServiceConnectionToolPort,
  type ServiceConnectionAgentDependencies,
} from "./agent-tools.js";
import { createOAuthCredentialStore } from "./oauth/storage.js";
import { connectionFixture } from "./test-fixtures.js";

describe("Connections production tool wiring", () => {
  const fixture = connectionFixture();
  async function setup() {
    const home = fixture.home();
    const logger = createTestLogger();
    const projects = new FileBackedProjectRegistry(path.join(home, "projects.json"), logger);
    const workspaces = new FileBackedWorkspaceRegistry(path.join(home, "workspaces.json"), logger);
    const timestamp = "2026-10-31T12:00:00.000Z";
    await projects.upsert(
      createPersistedProjectRecord({
        projectId: "project",
        rootPath: home,
        kind: "git",
        displayName: "Test project",
        createdAt: timestamp,
        updatedAt: timestamp,
      }),
    );
    await workspaces.upsert(
      createPersistedWorkspaceRecord({
        workspaceId: "workspace",
        projectId: "project",
        cwd: home,
        kind: "local_checkout",
        displayName: "Test workspace",
        createdAt: timestamp,
        updatedAt: timestamp,
      }),
    );
    type Agent = NonNullable<ReturnType<ServiceConnectionAgentDependencies["getAgent"]>> & {
      id: string;
    };
    const state = {
      agent: {
        id: "caller",
        cwd: home,
        workspaceId: "workspace",
        provider: "codex",
        owner: { kind: "device", principalId: "owner-device" },
        session: {},
      } as Agent | null,
      permissions: ["daemon.manage", "workspace.read", "workspace.write", "hub.execute"],
      developer: undefined as { projectIds: string[] } | undefined,
      localTurn: null as object | null,
    };
    const getAgent = vi.fn((id: string) => (id === "caller" ? state.agent : null));
    const port = createServiceConnectionToolPort({
      paseoHome: home,
      getAgent,
      getLocalOwnerTurn: () => state.localTurn,
      isRemoteProvider: (provider) => provider === "remote-model",
      requirePrincipal: (id) => {
        if (id !== "owner-device") throw new Error("unknown principal");
        return { permissions: state.permissions, developer: state.developer };
      },
      captureWorkspace: (id) => workspaces.capturePlacement(id),
      captureProject: (id) => projects.capturePlacement(id),
    });
    const dependencies = {
      callerAgentId: "caller",
      serviceConnections: port,
      agentManager: { getAgent, isManagerCoordinator: () => false, getPluginTools: () => [] },
      agentStorage: {},
      providerSnapshotManager: {},
      logger,
    } as unknown as PaseoToolHostDependencies;
    return {
      home,
      state,
      getAgent,
      projects,
      workspaces,
      port,
      dependencies,
      catalog: createPaseoToolCatalog(dependencies),
    };
  }

  it("discovers and invokes public context through the actual catalog and delegated discovery/call adapter", async () => {
    const f = await setup();
    createOAuthCredentialStore(f.home).write("gmail", {
      accessToken: "wiring-access-secret",
      refreshToken: "wiring-refresh-secret",
      expiresAt: Date.now() + 3600000,
      scopes: [],
      connectedAt: "2026-10-31T12:00:00.000Z",
    });
    expect(f.catalog.getTool("connections_get_context")).toBeDefined();
    // get_capabilities (agent-capabilities) is not in the tool catalog here.
    const result = await f.catalog.executeTool("connections_get_context", {});
    expect(result.structuredContent).toMatchObject({
      connections: expect.arrayContaining([
        expect.objectContaining({ providerId: "gmail", status: "connected" }),
      ]),
    });
    expect(JSON.stringify(result)).not.toContain("wiring-access-secret");
    expect(JSON.stringify(result)).not.toContain("wiring-refresh-secret");
    const delegated = createRemoteAmbleTools({ catalog: f.catalog, authorize: async () => {} });
    const discovered = await delegated.executeTool("amble_tools", {
      name: "connections_get_context",
    });
    expect(JSON.parse(discovered.content)).toMatchObject({
      name: "connections_get_context",
      inputSchema: { type: "object", additionalProperties: false },
    });
    const called = await delegated.executeTool("amble_call", {
      name: "connections_get_context",
      arguments: {},
    });
    expect(called.isError).not.toBe(true);
    expect(called.content).toContain('"providerId":"gmail"');
    await expect(
      f.catalog.executeTool("connections_get_context", {
        callerAgentId: "other",
        projectId: "other",
      }),
    ).rejects.toThrow();
  });

  it("registers the schema in native manifests but denies unbound execution and retains profile/provider filtering", async () => {
    const f = await setup();
    const manifest = createPaseoAgentToolManifest({ ...f.dependencies, callerAgentId: undefined });
    expect(manifest.tools.has("connections_get_context")).toBe(true);
    const resolveAccess = vi.spyOn(f.port, "resolveAccess");
    await expect(
      manifest.tools
        .get("connections_get_context")!
        .handler({}, { signal: new AbortController().signal } as never),
    ).rejects.toThrow("CONNECTIONS_ACCESS_DENIED");
    expect(resolveAccess).not.toHaveBeenCalled();
    for (const overrides of [
      { callerAgentId: undefined },
      { voiceOnly: true },
      { serviceConnections: undefined },
      { paseoToolPolicy: { enabled: false } },
      { paseoToolPolicy: { enabled: true, disabledTools: ["connections_get_context"] } },
      {
        agentManager: {
          getAgent: f.getAgent,
          isManagerCoordinator: () => true,
          getPluginTools: () => [],
        },
      },
    ])
      expect(
        createPaseoToolCatalog({
          ...f.dependencies,
          ...overrides,
        } as PaseoToolHostDependencies).getTool("connections_get_context"),
      ).toBeUndefined();
    const restricted = createPaseoToolCatalog({
      ...f.dependencies,
      assertBotSlackToolDispatch: async () => {
        throw new Error("BOT_SLACK_TOOL_DENIED");
      },
    });
    await expect(restricted.executeTool("connections_get_context", {})).rejects.toThrow(
      "BOT_SLACK_TOOL_DENIED",
    );
    expect(resolveAccess).not.toHaveBeenCalled();
  });

  it.each([
    "developer",
    "viewer",
    "revoked",
    "missing-origin",
    "daemon",
    "remote-model",
    "retired",
    "wrong-workspace",
  ])("denies %s callers at invocation", async (kind) => {
    const f = await setup();
    if (kind === "developer") f.state.developer = { projectIds: ["project"] };
    if (kind === "viewer") f.state.permissions = ["preview.view"];
    if (kind === "revoked") f.state.permissions = [];
    if (kind === "missing-origin") f.state.agent!.owner = undefined;
    if (kind === "daemon")
      f.state.agent!.owner = { kind: "daemon", daemonId: "foreign", executionId: "run" };
    if (kind === "remote-model") f.state.agent!.provider = "remote-model";
    if (kind === "retired") f.state.agent = null;
    if (kind === "wrong-workspace") f.state.agent!.cwd = path.join(f.home, "foreign");
    await expect(f.catalog.executeTool("connections_get_context", {})).rejects.toThrow(
      "CONNECTIONS_ACCESS_DENIED",
    );
  });

  it.each(["revocation", "project", "workspace", "session", "cancellation"])(
    "retains the original result fence across %s",
    async (kind) => {
      const f = await setup();
      const abort = new AbortController();
      const result = await f.catalog.executeTool(
        "connections_get_context",
        {},
        { signal: abort.signal },
      );
      if (kind === "revocation") f.state.permissions = [];
      if (kind === "project")
        await f.projects.upsert({
          ...(await f.projects.get("project"))!,
          archivedAt: "2026-10-31T13:00:00.000Z",
        });
      if (kind === "workspace")
        await f.workspaces.update("workspace", (record) => ({ ...record, projectId: "foreign" }));
      if (kind === "session") f.state.agent!.session = {};
      if (kind === "cancellation") abort.abort();
      expect(() => assertPaseoToolOutputCurrent(result)).toThrow();
    },
  );

  it("admits an unowned chat only while a turn the local owner started is running", async () => {
    const f = await setup();
    f.state.agent!.owner = undefined;
    const call = () => f.catalog.executeTool("connections_get_context", {});
    await expect(call()).rejects.toThrow("CONNECTIONS_ACCESS_DENIED");
    f.state.agent!.restartRecovery = {};
    await expect(call()).rejects.toThrow("CONNECTIONS_ACCESS_DENIED");
    f.state.localTurn = {};
    const result = await call();
    expect(result.isError).not.toBe(true);
    // A later turn, even another owner turn, does not inherit this result.
    f.state.localTurn = {};
    expect(() => assertPaseoToolOutputCurrent(result)).toThrow();
    f.state.localTurn = null;
    await expect(call()).rejects.toThrow("CONNECTIONS_ACCESS_DENIED");
  });

  it.each(["limited-device-turn", "unknown-device-turn", "limited-device-owner"])(
    "does not lend the local owner's access to a %s",
    async (kind) => {
      const f = await setup();
      f.state.localTurn = {};
      f.state.permissions = ["workspace.read"];
      if (kind !== "limited-device-owner") {
        f.state.agent!.owner = undefined;
        f.state.agent!.restartRecovery = {
          principalId: kind === "limited-device-turn" ? "owner-device" : "someone-else",
        };
      }
      await expect(f.catalog.executeTool("connections_get_context", {})).rejects.toThrow(
        "CONNECTIONS_ACCESS_DENIED",
      );
    },
  );

  it("lists and invokes over MCP with the same owner and egress checks", async () => {
    const f = await setup();
    const server = await createAgentMcpServer(f.dependencies);
    const client = new Client({ name: "connections-test", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    try {
      await server.connect(serverTransport);
      await client.connect(clientTransport);
      expect(
        (await client.listTools()).tools.find((tool) => tool.name === "connections_get_context"),
      ).toMatchObject({ inputSchema: { type: "object", additionalProperties: false } });
      const result = await client.callTool({ name: "connections_get_context", arguments: {} });
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({ connections: expect.any(Array) });
      f.state.permissions = [];
      expect(
        await client.callTool({ name: "connections_get_context", arguments: {} }),
      ).toMatchObject({ isError: true });
    } finally {
      await client.close();
      await server.close();
    }
  });
});
