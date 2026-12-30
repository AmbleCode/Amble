import { expect, test, vi } from "vitest";
import type { Query } from "@anthropic-ai/claude-agent-sdk";
import { ClaudeAgentClient } from "./agent.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";

test("a typed /code-review reaches Claude Code unchanged", async () => {
  const session = await new ClaudeAgentClient({
    logger: createTestLogger(),
    queryFactory: () => {
      throw new Error("The fixture supplies the query");
    },
    resolveBinary: async () => "/fixture/claude",
  }).createSession({ provider: "claude", cwd: "/project" });
  const native = session as unknown as {
    query: Query | null;
    input: { push(message: unknown): void; end(): void } | null;
    startQueryPump(): void;
  };
  native.query = { close: vi.fn(), interrupt: vi.fn(async () => {}) } as unknown as Query;
  const push = vi.fn();
  native.input = { push, end: vi.fn() };
  native.startQueryPump = vi.fn();
  try {
    await session.startTurn("/code-review main...HEAD");
    expect(JSON.stringify(push.mock.calls)).toContain("/code-review main...HEAD");
  } finally {
    await session.close();
  }
});
