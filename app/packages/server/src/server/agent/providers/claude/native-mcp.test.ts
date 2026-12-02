import { expect, test, vi } from "vitest";
import type { Query } from "@anthropic-ai/claude-agent-sdk";
import { ClaudeAgentClient } from "./agent.js";
import { wrapSessionProvider } from "../../provider-session-mapping.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";

test("Claude native MCP uses only the existing query; named account retains the same native identity", async () => {
  const factory = vi.fn(() => {
    throw new Error("No runtime creation");
  });
  const session = await new ClaudeAgentClient({
    logger: createTestLogger(),
    queryFactory: factory,
    resolveBinary: async () => "/fixture/claude",
  }).createSession({ provider: "claude", cwd: "/project" });
  const native = session as unknown as {
    query: Query | null;
    claudeSessionId: string;
    closed: boolean;
  };
  expect(session.nativeMcpSession?.()).toBeNull();
  const status = vi.fn(async () => [{ name: "tools", status: "failed" }]);
  const reconnect = vi.fn(async () => {});
  native.query = { mcpServerStatus: status, reconnectMcpServer: reconnect } as unknown as Query;
  native.claudeSessionId = "root";
  const named = wrapSessionProvider("claude:chosen-account", session);
  const port = named.nativeMcpSession!()!;
  const check = vi.fn();
  const signal = new AbortController().signal;
  expect(await port.read("tools", check, signal)).toMatchObject({
    status: "failed",
    reconnect: true,
  });
  expect(factory).not.toHaveBeenCalled();
  expect(reconnect).not.toHaveBeenCalled();
  await port.reconnect!("tools", check, signal);
  expect(reconnect).toHaveBeenCalledWith("tools");
  native.query = {} as Query;
  expect(port.current()).toBe(false);
  await expect(port.reconnect!("tools", check, signal)).rejects.toThrow("TOOL_DIAGNOSTICS_CHANGED");
  expect(reconnect).toHaveBeenCalledOnce();
  native.query = null;
  await session.close();
});
