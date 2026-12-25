// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";
import type { AgentSessionConfig } from "@getpaseo/protocol/agent-types";

import {
  RESERVED_MCP_SERVER_NAME,
  declareRuntimeMcpServer,
  externalMcpServerNames,
  projectMcpServers,
  validateMcpServerRegistry,
  withHostMcpServers,
} from "./registry.js";

const stdioServer = { type: "stdio" as const, command: "npx", args: ["-y", "example"] };
const httpServer = { type: "http" as const, url: "https://mcp.example.com" };

describe("withHostMcpServers", () => {
  test("adds every registered server to a launch config that had none", () => {
    const result = withHostMcpServers<AgentSessionConfig>({
      config: { provider: "claude", cwd: "/repo" },
      servers: { example: stdioServer, remote: httpServer },
    });

    expect(result.mcpServers).toEqual({ example: stdioServer, remote: httpServer });
  });

  test("a server named in the agent request wins over the host-wide entry", () => {
    const requestServer = { type: "stdio" as const, command: "/local/other" };
    const result = withHostMcpServers<AgentSessionConfig>({
      config: { provider: "claude", cwd: "/repo", mcpServers: { example: requestServer } },
      servers: { example: stdioServer },
    });

    expect(result.mcpServers).toEqual({ example: requestServer });
  });

  test("an empty registry leaves the launch config untouched", () => {
    const config = { provider: "claude", cwd: "/repo" };
    expect(withHostMcpServers({ config, servers: {} })).toBe(config);
    expect(withHostMcpServers({ config, servers: undefined })).toBe(config);
  });

  test.each(["lyre", "paseo"])("preserves an existing explicitly saved %s connection", (alias) => {
    const result = withHostMcpServers<AgentSessionConfig>({
      config: { provider: "claude", cwd: "/repo" },
      servers: { [alias]: stdioServer },
    });

    expect(result.mcpServers).toEqual({ [alias]: stdioServer });
    expect(projectMcpServers(result.mcpServers).externalServers).toEqual({ [alias]: stdioServer });
  });

  test.each(["http", "sse"] as const)(
    "preserves a saved lyre %s endpoint even at the built-in route path",
    (type) => {
      const server = {
        type,
        url: "https://user-selected.invalid/_internal/mcp/agents",
        headers: { Authorization: "fixture-user-owned-secret" },
      };
      const servers = { lyre: server };
      const before = JSON.stringify(servers);
      const result = withHostMcpServers<AgentSessionConfig>({
        config: { provider: "claude", cwd: "/repo" },
        servers,
      });
      expect(result.mcpServers?.lyre).toBe(server);
      expect(externalMcpServerNames(result)).toEqual(["lyre"]);
      expect(JSON.stringify(servers)).toBe(before);
    },
  );

  test("keeps a current per-agent lyre choice ahead of the saved host connection", () => {
    const perAgent = {
      type: "http" as const,
      url: "https://per-agent.invalid/_internal/mcp/agents",
    };
    const host = { lyre: stdioServer };
    const config = { mcpServers: { lyre: perAgent } };
    const result = withHostMcpServers({ config, servers: host });
    expect(result.mcpServers?.lyre).toBe(perAgent);
    expect(host).toEqual({ lyre: stdioServer });
    expect(config.mcpServers.lyre).toBe(perAgent);
  });
});

describe("externalMcpServerNames", () => {
  test("counts registry and request servers but not the internal endpoint", () => {
    const internal = declareRuntimeMcpServer({ ...httpServer });
    const names = externalMcpServerNames({
      mcpServers: {
        [RESERVED_MCP_SERVER_NAME]: internal,
        paseo: { ...httpServer },
        example: stdioServer,
      },
    });

    expect(names).toEqual(["paseo", "example"]);
  });

  test.each(["lyre", "paseo"])(
    "does not exempt an unproven %s connection by its name or endpoint",
    (alias) => {
      const server = { type: "http" as const, url: "http://localhost/_internal/mcp/agents" };
      expect(externalMcpServerNames({ mcpServers: { [alias]: server } })).toEqual([alias]);
      expect(projectMcpServers({ [alias]: server }).unresolvedNames).toEqual([alias]);
    },
  );

  test("reports nothing for a launch with no servers", () => {
    expect(externalMcpServerNames({})).toEqual([]);
  });
});

describe("validateMcpServerRegistry", () => {
  test("accepts a registry of well-formed servers", () => {
    const servers = { example: stdioServer, remote: httpServer };
    expect(validateMcpServerRegistry(servers)).toEqual({ ok: true, servers });
  });

  test.each(["amble", "lyre", "paseo"])(
    "rejects reserved name %s rather than storing a server that breaks tool injection",
    (alias) => {
      const result = validateMcpServerRegistry({ [alias]: httpServer });

      expect(result).toEqual({ ok: false, reason: "reserved-name", name: alias });
    },
  );

  test("rejects an entry the schema does not accept", () => {
    const result = validateMcpServerRegistry({
      broken: { type: "grpc", address: "localhost:1" } as never,
    });

    expect(result).toEqual({ ok: false, reason: "invalid", name: "broken" });
  });
});
