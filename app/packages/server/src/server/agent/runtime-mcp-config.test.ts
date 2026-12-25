// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";

import type { AgentSessionConfig } from "./agent-sdk-types.js";
import {
  hasInternalAmbleMcpServer,
  stripInternalAmbleMcpServer,
  withRuntimeAmbleMcpServer,
} from "./runtime-mcp-config.js";
import { projectMcpServers, withHostMcpServers } from "../../features/mcp/mcp-servers/index.js";

const BASE_CONFIG: AgentSessionConfig = {
  provider: "claude",
  cwd: "/tmp/agent",
};

describe("withRuntimeAmbleMcpServer", () => {
  test.each(["http", "ipc"])(
    "projects legacy preapprovals for the proven %s runtime only",
    (transport) => {
      const config: AgentSessionConfig = {
        ...BASE_CONFIG,
        toolPolicy: { preapproved: [{ kind: "mcp", server: "amble", tool: "list_agents" }] },
      };
      const before = JSON.stringify(config);
      const launch = withRuntimeAmbleMcpServer({
        config,
        ipcAgentId: "current",
        mcpBaseUrl: transport === "http" ? "http://127.0.0.1:1/mcp/agents" : null,
        mcpSocketPath: transport === "ipc" ? "fixture-owned-pipe" : null,
        mcpAuthToken: "fixture-only",
      });
      expect(Object.keys(launch.mcpServers!)).toEqual(["amble"]);
      expect(launch.toolPolicy?.preapproved).toEqual([
        { kind: "mcp", server: "amble", tool: "list_agents" },
      ]);
      expect(JSON.stringify(config)).toBe(before);
    },
  );

  test.each(["amble", "paseo"])(
    "retires a proven prior %s run and refreshes only the Amble namespace",
    (name) => {
      const prior = withRuntimeAmbleMcpServer({
        config: BASE_CONFIG,
        mcpBaseUrl: "http://old/mcp/agents",
        mcpAuthToken: "old-root",
      });
      const priorServer = prior.mcpServers!.amble;
      const input = {
        ...BASE_CONFIG,
        mcpServers: {
          [name]: priorServer,
          custom: { type: "stdio" as const, command: "custom" },
        },
      };
      const result = withRuntimeAmbleMcpServer({
        config: input,
        mcpBaseUrl: "http://new/mcp/agents",
        mcpAuthToken: "root",
      });
      expect(Object.keys(result.mcpServers!)).toEqual(["amble", "custom"]);
      expect(result.mcpServers?.amble).toMatchObject({
        url: "http://new/mcp/agents",
      });
      expect(JSON.stringify(result)).not.toContain(JSON.stringify(priorServer));
      expect(stripInternalAmbleMcpServer(result).mcpServers).toEqual({
        custom: input.mcpServers.custom,
      });
    },
  );

  test.each(["stdio", "http", "sse"] as const)(
    "preserves an explicitly saved %s connection without faking built-in readiness",
    (type) => {
      const external =
        type === "stdio"
          ? {
              type,
              command: "user-selected-fixture",
              args: ["unchanged"],
              env: { TOKEN: "fixture-only-secret" },
            }
          : {
              type,
              url: "https://user-selected.invalid/mcp/agents",
              headers: { Authorization: "fixture-only-secret" },
            };
      const host = { amble: external };
      const input = withHostMcpServers({ config: BASE_CONFIG, servers: host });
      const before = JSON.stringify(host);
      const launch = withRuntimeAmbleMcpServer({
        config: input,
        mcpBaseUrl: "http://current/mcp/agents",
        mcpAuthToken: "current-root",
      });
      expect(launch.mcpServers?.amble).toBe(external);
      expect(projectMcpServers(launch.mcpServers).runtimeServers).toEqual({});
      expect(stripInternalAmbleMcpServer(launch).mcpServers?.amble).toBe(external);
      expect(JSON.stringify(host)).toBe(before);
      expect(JSON.stringify(launch)).not.toContain("current-root");
    },
  );

  test("refuses opaque copied metadata without changing its endpoint or credential", () => {
    const prior = withRuntimeAmbleMcpServer({
      config: BASE_CONFIG,
      mcpBaseUrl: "http://old/mcp/agents",
      mcpAuthToken: "old-root",
    });
    const opaque = structuredClone(prior);
    const before = JSON.stringify(opaque);
    expect(() => stripInternalAmbleMcpServer(opaque)).toThrow("INVALID_CONFIG:");
    expect(JSON.stringify(opaque)).toBe(before);
  });

  test("preserves a custom server alongside the internal gateway", () => {
    const custom = { type: "stdio" as const, command: "custom" };
    const result = withRuntimeAmbleMcpServer({
      config: { ...BASE_CONFIG, mcpServers: { lookalike: custom } },
      mcpBaseUrl: "http://new/mcp/agents",
      mcpAuthToken: "root",
    });
    expect(Object.keys(result.mcpServers!).sort()).toEqual(["amble", "lookalike"]);
    expect(stripInternalAmbleMcpServer(result).mcpServers).toEqual({ lookalike: custom });
  });

  test("strips old IPC capabilities as well as current ones", () => {
    const injected = withRuntimeAmbleMcpServer({
      config: BASE_CONFIG,
      ipcAgentId: "old",
      mcpBaseUrl: null,
      mcpSocketPath: "/old.sock",
      mcpAuthToken: "old-root",
    });
    const old = {
      ...BASE_CONFIG,
      mcpServers: { paseo: injected.mcpServers!.amble, amble: injected.mcpServers!.amble },
    };
    expect(stripInternalAmbleMcpServer(old)).toEqual(BASE_CONFIG);
  });
  test("injects caller-scoped stdio over IPC and strips private runtime data before persistence", () => {
    const injected = withRuntimeAmbleMcpServer({
      config: { ...BASE_CONFIG, mcpServers: { custom: { type: "stdio", command: "custom" } } },
      ipcAgentId: "agent-1",
      mcpBaseUrl: null,
      mcpSocketPath: "\\\\.\\pipe\\amble-test",
      mcpAuthToken: "first-token",
    });
    expect(injected.mcpServers?.amble).toMatchObject({
      type: "stdio",
      command: process.execPath,
      env: {
        ELECTRON_RUN_AS_NODE: "1",
        AMBLE_AGENT_MCP_SOCKET: "\\\\.\\pipe\\amble-test",
        AMBLE_AGENT_MCP_AGENT_ID: "agent-1",
        AMBLE_AGENT_MCP_CAPABILITY: "first-token",
      },
    });
    expect(stripInternalAmbleMcpServer(injected)).toEqual({
      ...BASE_CONFIG,
      mcpServers: { custom: { type: "stdio", command: "custom" } },
    });
    const reinjected = withRuntimeAmbleMcpServer({
      config: injected,
      ipcAgentId: "agent-2",
      mcpBaseUrl: null,
      mcpSocketPath: "/new/private.sock",
      mcpAuthToken: "second-token",
    });
    expect(reinjected.mcpServers?.amble).toMatchObject({
      env: { AMBLE_AGENT_MCP_AGENT_ID: "agent-2", AMBLE_AGENT_MCP_SOCKET: "/new/private.sock" },
    });
    expect(JSON.stringify(reinjected)).not.toContain("first-token");
  });

  test("IPC requires a capability and preserves an explicit custom amble server", () => {
    const input = {
      config: BASE_CONFIG,
      ipcAgentId: "agent-1",
      mcpBaseUrl: null,
      mcpSocketPath: "/private.sock",
      mcpAuthToken: null,
    };
    expect(withRuntimeAmbleMcpServer(input).mcpServers).toBeUndefined();
    const custom = {
      ...BASE_CONFIG,
      mcpServers: { amble: { type: "stdio" as const, command: "custom" } },
    };
    expect(withRuntimeAmbleMcpServer({ ...input, config: custom, mcpAuthToken: "root" })).toEqual(
      custom,
    );
  });
  test("injects the amble MCP server without callerAgentId in the URL and with a bearer header", () => {
    const result = withRuntimeAmbleMcpServer({
      config: BASE_CONFIG,
      mcpBaseUrl: "http://127.0.0.1:6767/_internal/mcp/agents",
      mcpAuthToken: "cap-token",
    });

    expect(result.mcpServers?.amble).toEqual({
      type: "http",
      url: "http://127.0.0.1:6767/_internal/mcp/agents",
      headers: { Authorization: "Bearer cap-token" },
    });
    expect(hasInternalAmbleMcpServer(result)).toBe(true);
  });

  test("omits the header when no token is available", () => {
    const result = withRuntimeAmbleMcpServer({
      config: BASE_CONFIG,
      mcpBaseUrl: "http://127.0.0.1:6767/_internal/mcp/agents",
      mcpAuthToken: null,
    });

    expect(result.mcpServers?.amble).toEqual({
      type: "http",
      url: "http://127.0.0.1:6767/_internal/mcp/agents",
    });
  });

  test("does not inject when no MCP base URL is configured", () => {
    const result = withRuntimeAmbleMcpServer({
      config: BASE_CONFIG,
      mcpBaseUrl: null,
      mcpAuthToken: "cap-token",
    });

    expect(result.mcpServers).toBeUndefined();
    expect(hasInternalAmbleMcpServer(result)).toBe(false);
  });

  test("never strips an undeclared saved server by its path", () => {
    const config: AgentSessionConfig = {
      ...BASE_CONFIG,
      mcpServers: {
        amble: { type: "http", url: "http://127.0.0.1:6767/_internal/mcp/agents" },
      },
    };
    expect(hasInternalAmbleMcpServer(config)).toBe(false);
    expect(() => stripInternalAmbleMcpServer(config)).toThrow("INVALID_CONFIG:");
  });
});
