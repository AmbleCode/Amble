import { describe, expect, test } from "vitest";
import {
  declareExternalMcpServers,
  declareRuntimeMcpServer,
  expandLegacyAmbleToolRules,
  projectLegacyAmbleMcpConfig,
} from "./index.js";
import type { AgentSessionConfig } from "../../../server/agent/agent-sdk-types.js";
import { applyCodexToolPolicy } from "../../../server/agent/providers/codex/options.js";
import { buildOpenCodePermissionRules } from "../../../server/agent/providers/opencode/options.js";

describe("legacy MCP rule compatibility", () => {
  test("preserves exact leaves, wildcards, constraints and unrelated tool names", () => {
    expect(
      expandLegacyAmbleToolRules([
        "mcp__paseo__create_agent",
        "mcp__paseo__*",
        "mcp__paseo",
        "mcp__paseo__read(project=one)",
        "mcp__lyre__create_agent",
        "mcp__paseo_remote__read",
        "Bash(echo mcp__paseo__read)",
        "Read",
      ]),
    ).toEqual([
      "mcp__paseo__create_agent",
      "mcp__amble__create_agent",
      "mcp__paseo__*",
      "mcp__amble__*",
      "mcp__paseo",
      "mcp__amble",
      "mcp__paseo__read(project=one)",
      "mcp__amble__read(project=one)",
      "mcp__lyre__create_agent",
      "mcp__paseo_remote__read",
      "Bash(echo mcp__paseo__read)",
      "Read",
    ]);
  });

  test.each(["external", "unknown", "legacy-collision"])(
    "does not transfer grants for %s connections",
    (kind) => {
      const server = {
        type: "http" as const,
        url: "https://external.invalid/_internal/mcp/agents",
      };
      if (kind === "external") declareExternalMcpServers({ amble: server });
      if (kind === "legacy-collision") declareRuntimeMcpServer(server);
      const config: AgentSessionConfig = {
        provider: "codex",
        cwd: "/fixture",
        mcpServers: { amble: server, ...(kind === "legacy-collision" ? { paseo: server } : {}) },
        toolPolicy: { preapproved: [{ kind: "mcp", server: "paseo", tool: "read" }] },
      };
      expect(projectLegacyAmbleMcpConfig(config)).toBe(config);
    },
  );

  test("projects only proven runtime grants without changing persisted input", () => {
    const config: AgentSessionConfig = {
      provider: "codex",
      cwd: "/fixture",
      mcpServers: { amble: declareRuntimeMcpServer({ type: "stdio", command: "fixture" }) },
      toolPolicy: {
        preapproved: [
          { kind: "mcp", server: "paseo", tool: "list_agents" },
          { kind: "mcp", server: "hub", tool: "finish_execution" },
        ],
      },
    };
    const before = JSON.stringify(config);
    expect(projectLegacyAmbleMcpConfig(config).toolPolicy?.preapproved).toEqual([
      { kind: "mcp", server: "amble", tool: "list_agents" },
      { kind: "mcp", server: "hub", tool: "finish_execution" },
    ]);
    const policy = projectLegacyAmbleMcpConfig(config).toolPolicy;
    expect(
      applyCodexToolPolicy({ mcp_servers: { amble: { command: "fixture" } } }, policy),
    ).toMatchObject({
      mcp_servers: {
        amble: {
          enabled_tools: ["list_agents"],
          tools: { list_agents: { approval_mode: "approve" } },
        },
      },
    });
    expect(buildOpenCodePermissionRules(undefined, policy)).toContainEqual({
      permission: "amble_list_agents",
      pattern: "*",
      action: "allow",
    });
    expect(JSON.stringify(config)).toBe(before);
  });
});

describe("server names that contain an underscore", () => {
  test("only the exact legacy server token is renamed", () => {
    const rules = [
      "mcp__claude_ai_Gmail__send_message",
      "mcp__paseo_remote__create_agent",
      "mcp__lyre_tools__read",
    ];
    expect(expandLegacyAmbleToolRules(rules)).toEqual(rules);
    expect(expandLegacyAmbleToolRules(["mcp__paseo__create_agent"])).toEqual([
      "mcp__paseo__create_agent",
      "mcp__amble__create_agent",
    ]);
  });
});
