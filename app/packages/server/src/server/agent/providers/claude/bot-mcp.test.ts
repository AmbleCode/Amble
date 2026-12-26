import { expect, test, vi } from "vitest";
import { ClaudeAgentClient } from "./agent.js";
import type { AgentSession } from "../../agent-sdk-types.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";

test("Bot create and resume enforce final SDK options without launching a provider", async () => {
  const queryFactory = vi.fn(() => {
    throw new Error("No provider run expected");
  });
  const client = new ClaudeAgentClient({
    logger: createTestLogger(),
    queryFactory,
    resolveBinary: async () => "/fixture/claude",
    defaults: {
      agents: {
        helper: {
          description: "Helper",
          prompt: "Write",
          mcpServers: [{ external: { type: "stdio", command: "unapproved" } }],
        },
      },
    },
  });
  const config = {
    provider: "claude" as const,
    cwd: process.cwd(),
    model: "claude-sonnet-4-6",
    mcpServers: {
      amble: {
        type: "http" as const,
        url: "http://localhost/_internal/mcp/agents?callerAgentId=new",
      },
      external: { type: "stdio" as const, command: "unapproved" },
    },
    providerOptions: {
      extraArgs: { "mcp-config": "unapproved.json", agents: "unapproved.json", verbose: null },
    },
  };
  const sessions: AgentSession[] = [];
  try {
    sessions.push(
      await client.createSession(config, { agentId: "new", mcpIsolation: "amble-only" }),
    );
    sessions.push(
      await client.resumeSession(
        { provider: "claude", sessionId: "history", metadata: { cwd: process.cwd() } },
        config,
        { agentId: "resumed", mcpIsolation: "amble-only" },
      ),
    );
    for (const session of sessions) {
      const internal = session as unknown as {
        buildOptions(mode: string): Promise<import("./query.js").ClaudeOptions>;
      };
      const options = await internal.buildOptions("default");
      expect(options.strictMcpConfig).toBe(true);
      expect(Object.keys(options.mcpServers)).toEqual(["amble"]);
      expect(options.agents.helper.mcpServers).toEqual([]);
      expect(options.extraArgs).toEqual({ verbose: null, "replay-user-messages": null });
      expect(options.model).toBe(config.model);
      expect(await session.verifyNativeMcpIsolation?.("amble-only")).toBe(true);
      await session.close();
      expect(await session.verifyNativeMcpIsolation?.("amble-only")).toBe(false);
    }
    expect(queryFactory).not.toHaveBeenCalled();
  } finally {
    await Promise.all(sessions.map((session) => session.close()));
  }
});

test("ordinary Claude options retain external servers and explicit helper configuration", async () => {
  const session = await new ClaudeAgentClient({
    logger: createTestLogger(),
    resolveBinary: async () => "/fixture/claude",
  }).createSession({
    provider: "claude",
    cwd: process.cwd(),
    mcpServers: { external: { type: "stdio", command: "fixture" } },
    providerOptions: { extraArgs: { "mcp-config": "existing.json" } },
  });
  try {
    const internal = session as unknown as {
      buildOptions(mode: string): Promise<import("./query.js").ClaudeOptions>;
    };
    const options = await internal.buildOptions("default");
    expect(options.mcpServers).toHaveProperty("external");
    expect(options.extraArgs).toEqual({
      "mcp-config": "existing.json",
      "replay-user-messages": null,
    });
    expect(await session.verifyNativeMcpIsolation?.("amble-only")).toBe(false);
  } finally {
    await session.close();
  }
});
