import { expect, test, vi } from "vitest";
import type { Query, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { ClaudeAgentClient } from "./agent.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";

async function fixture(version = "2.1.246", commands = ["code-review"]) {
  const queryFactory = vi.fn(() => {
    throw new Error("Inspection cannot create a provider");
  });
  const session = await new ClaudeAgentClient({
    logger: createTestLogger(),
    queryFactory,
    resolveBinary: async () => "/fixture/claude",
  }).createSession({ provider: "claude", cwd: "/project" });
  const query = {
    supportedCommands: vi.fn(async () =>
      commands.map((name) => ({ name, description: "native", argumentHint: "" })),
    ),
    close: vi.fn(),
    interrupt: vi.fn(async () => {}),
  } as unknown as Query;
  const native = session as unknown as {
    query: Query | null;
    input: { push(message: unknown): void } | null;
    startQueryPump(): void;
    translateMessageToEvents(message: SDKMessage): unknown[];
    activeForegroundTurnId: string | null;
    closed: boolean;
  };
  native.query = query;
  native.translateMessageToEvents({
    type: "system",
    subtype: "init",
    session_id: "root",
    model: "claude-sonnet-4-6",
    permissionMode: "default",
    skills: [],
    tools: ["ReportFindings"],
    claude_code_version: version,
  } as SDKMessage);
  const push = vi.fn();
  native.input = { push };
  native.startQueryPump = vi.fn();
  return { session, native, query, push, queryFactory };
}
test("qualified native Claude review reuses the current query, native command and canonical runtime report", async () => {
  const h = await fixture();
  try {
    const binding = (await h.session.inspectNativeReview!())!;
    expect(binding.sessionId).toBe("root");
    await h.session.startTurn("", {
      nativeReview: {
        ...binding,
        target: { type: "baseBranch", branch: "main" },
        source: {
          revision: "a".repeat(64),
          branch: "feature",
          files: [{ path: "src/a.ts", revision: "b".repeat(64) }],
        },
      },
    });
    expect(JSON.stringify(h.push.mock.calls)).toContain("/code-review main...HEAD");
    h.native.translateMessageToEvents({
      type: "assistant",
      session_id: "root",
      message: {
        content: [
          {
            type: "tool_use",
            id: "findings",
            name: "ReportFindings",
            input: {
              findings: [
                {
                  file: "src/a.ts",
                  line: 3,
                  summary: "Check the input",
                  failure_scenario: "Invalid input crashes",
                },
              ],
            },
          },
        ],
      },
    } as unknown as SDKMessage);
    expect((await h.session.getRuntimeInfo()).extra?.["amble.nativeReview"]).toMatchObject({
      provider: "claude",
      state: "reported",
      findings: [{ path: "src/a.ts", line: 3 }],
    });
    expect(h.queryFactory).not.toHaveBeenCalled();
  } finally {
    h.native.query = null;
    h.native.input = null;
    await h.session.close();
  }
});
test.each(["2.1.217", "unknown"])(
  "unsupported Claude %s fails closed without starting a query",
  async (version) => {
    const h = await fixture(version);
    try {
      expect(await h.session.inspectNativeReview!()).toBeNull();
      expect(h.queryFactory).not.toHaveBeenCalled();
    } finally {
      h.native.query = null;
      h.native.input = null;
      await h.session.close();
    }
  },
);
test("missing native command, changed query, busy turn and mismatched scope cannot start review", async () => {
  const h = await fixture();
  try {
    const binding = (await h.session.inspectNativeReview!())!;
    await expect(
      h.session.startTurn("", {
        nativeReview: { ...binding, target: { type: "uncommittedChanges" } },
      }),
    ).rejects.toThrow("NATIVE_REVIEW_TARGET_UNSUPPORTED");
    h.native.query = { ...h.query } as Query;
    await expect(
      h.session.startTurn("", {
        nativeReview: { ...binding, target: { type: "baseBranch", branch: "main" } },
      }),
    ).rejects.toThrow("NATIVE_REVIEW_REFRESH_REQUIRED");
    h.native.activeForegroundTurnId = "busy";
    expect(await h.session.inspectNativeReview!()).toBeNull();
    expect(h.push).not.toHaveBeenCalled();
    expect(h.queryFactory).not.toHaveBeenCalled();
  } finally {
    h.native.query = null;
    h.native.input = null;
    await h.session.close();
  }
  const missing = await fixture("2.1.246", []);
  try {
    expect(await missing.session.inspectNativeReview!()).toBeNull();
  } finally {
    missing.native.query = null;
    missing.native.input = null;
    await missing.session.close();
  }
});
