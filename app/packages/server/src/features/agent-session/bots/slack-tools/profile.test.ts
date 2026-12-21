import { expect, test, vi } from "vitest";
import { ClaudeAgentClient } from "../../../../server/agent/providers/claude/agent.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import type { AgentSession } from "../../../../server/agent/agent-sdk-types.js";
import { BotsNativeMcpAuthority } from "../native-mcp/index.js";
import { SONG_SLACK_TOOL_NAMES, verifyBotsSlackToolProfile } from "./profile.js";

test("the actual Claude create/resume final options erase native tools, settings, helpers, plugins and overrides", async () => {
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
          description: "Unapproved",
          prompt: "Run",
          mcpServers: [{ external: { type: "stdio", command: "unapproved" } }],
        },
      },
    },
  });
  const config = {
    provider: "claude" as const,
    cwd: process.cwd(),
    model: "claude-sonnet-4-6",
    modeId: "bypassPermissions",
    mcpServers: {
      amble: { type: "http" as const, url: "http://localhost/approved" },
      external: { type: "stdio" as const, command: "unapproved" },
    },
    providerOptions: {
      allowedTools: ["Bash", "mcp__external__escape"],
      extraArgs: {
        "dangerously-skip-permissions": null,
        tools: "Bash",
        "mcp-config": "elsewhere.json",
      },
      settings: { permissions: { allow: ["Bash(*)"] } },
    },
  };
  const sessions: AgentSession[] = [];
  try {
    sessions.push(
      await client.createSession(config, {
        agentId: "new",
        mcpIsolation: "amble-only",
        songSlackTools: true,
      }),
    );
    sessions.push(
      await client.resumeSession(
        { provider: "claude", sessionId: "history", metadata: { cwd: process.cwd() } },
        config,
        { agentId: "old", mcpIsolation: "amble-only", songSlackTools: true },
      ),
    );
    for (const session of sessions) {
      const options = await (
        session as unknown as { buildOptions(mode: string): Promise<Record<string, unknown>> }
      ).buildOptions("bypassPermissions");
      expect(verifyBotsSlackToolProfile(options)).toBe(true);
      expect(options.model).toBe(config.model);
      expect(SONG_SLACK_TOOL_NAMES.has("review_space_page")).toBe(false);
      expect(SONG_SLACK_TOOL_NAMES.has("prepare_bot_connection_resource")).toBe(true);
      expect(SONG_SLACK_TOOL_NAMES.has("search_bot_public_sources")).toBe(true);
      expect(SONG_SLACK_TOOL_NAMES.has("create_agent")).toBe(false);
      expect(await session.verifySongSlackToolProfile?.()).toBe(true);
      await session.close();
      expect(await session.verifySongSlackToolProfile?.()).toBe(false);
    }
    expect(queryFactory).not.toHaveBeenCalled();
  } finally {
    await Promise.all(sessions.map((session) => session.close()));
  }
});

test("a private profile requires exact host-owned launch and its independent current native proof", async () => {
  let current = true;
  const authority = new BotsNativeMcpAuthority(
    async () => true,
    async () => {
      if (!current) throw new Error("RETIRED");
      return true;
    },
  );
  const config = { provider: "claude" as const, cwd: "." };
  const prepared = await authority.prepare("slack", config);
  authority.remember("slack", prepared.config, prepared.managed, prepared.slackProfile);
  const context = { songSlackTools: true as const };
  authority.configureContext({ ...prepared.config }, context);
  expect(context).toEqual({});
  authority.configureContext(prepared.config, context);
  expect(context).toEqual({ songSlackTools: true, mcpIsolation: "amble-only" });
  const normalProof = { verifyNativeMcpIsolation: async () => true } as unknown as AgentSession;
  expect(await authority.register(normalProof, prepared.config)).toBe(false);
  const check = vi.fn(async () => true);
  const session = { verifySongSlackToolProfile: check } as unknown as AgentSession;
  expect(await authority.register(session, prepared.config)).toBe(true);
  expect(await authority.isSuppressed("slack", session)).toBe(true);
  expect(await authority.isSlackVerified("slack", session)).toBe(true);
  check.mockResolvedValueOnce(false);
  expect(await authority.isSuppressed("slack", session)).toBe(false);
  current = false;
  await expect(authority.prepare("slack", config)).rejects.toThrow("RETIRED");
});

test("revocation while native proof is held cannot admit the old launch", async () => {
  let current = true;
  let finish!: (value: boolean) => void;
  const authority = new BotsNativeMcpAuthority(
    async () => true,
    async () => current,
  );
  const config = { provider: "claude" as const, cwd: "." };
  authority.remember("slack", config, true, true);
  const session = {
    verifySongSlackToolProfile: () =>
      new Promise<boolean>((resolve) => {
        finish = resolve;
      }),
  } as unknown as AgentSession;
  const admission = authority.register(session, config);
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  current = false;
  finish(true);
  expect(await admission).toBe(false);
  expect(await authority.isSlackVerified("slack", session)).toBe(false);
});
