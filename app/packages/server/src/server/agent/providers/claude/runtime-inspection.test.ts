import { expect, test, vi } from "vitest";
import type { Query, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { ClaudeAgentClient } from "./agent.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import type { AgentStreamEvent } from "../../agent-sdk-types.js";

const init = {
  type: "system",
  subtype: "init",
  session_id: "root",
  model: "claude-sonnet-4-6",
  permissionMode: "default",
  skills: ["review:code"],
  tools: ["Read"],
  claude_code_version: "2.1.287",
};

test("ordinary root init/hook/skill frames update authorized runtime info without provider queries", async () => {
  const queryFactory = vi.fn(() => {
    throw new Error("Inspection must not start a provider");
  });
  const session = await new ClaudeAgentClient({
    logger: createTestLogger(),
    queryFactory,
    resolveBinary: async () => "/fixture/claude",
  }).createSession({ provider: "claude", cwd: "/project" });
  const native = session as unknown as {
    translateMessageToEvents(message: SDKMessage): Promise<AgentStreamEvent[]>;
  };
  const consume = (message: unknown) => native.translateMessageToEvents(message as SDKMessage);
  try {
    expect((await session.getRuntimeInfo()).extra?.["amble.runtimeInspection"]).toBeUndefined();
    const events = await consume(init);
    expect(
      events.some(
        (event) =>
          event.type === "model_changed" &&
          event.runtimeInfo.extra?.["amble.runtimeInspection"] != null,
      ),
    ).toBe(true);
    await consume({
      type: "system",
      subtype: "hook_response",
      session_id: "root",
      hook_id: "hook",
      hook_event: "SessionStart",
      outcome: "error",
      stderr: "secret",
    });
    await consume({
      type: "assistant",
      session_id: "root",
      message: {
        content: [{ type: "tool_use", id: "call", name: "Skill", input: { skill: "review:code" } }],
      },
    });
    const evidence = (await session.getRuntimeInfo()).extra?.["amble.runtimeInspection"];
    expect(evidence).toMatchObject({
      sessionId: "root",
      components: {
        skills: { entries: [{ name: "review:code", enabled: null }] },
        hookEvents: [{ event: "SessionStart", outcome: "failed" }],
        skillInvocations: [{ name: "review:code" }],
      },
    });
    await consume({
      ...init,
      session_id: "child",
      parent_tool_use_id: "parent",
      skills: ["private"],
    });
    expect(JSON.stringify((await session.getRuntimeInfo()).extra)).not.toMatch(
      /secret|private|child/,
    );
    await consume({ ...init, session_id: "replacement", skills: [] });
    expect((await session.getRuntimeInfo()).extra?.["amble.runtimeInspection"]).toMatchObject({
      sessionId: "replacement",
      components: { skillInvocations: [], hookEvents: [] },
    });
    expect(queryFactory).not.toHaveBeenCalled();
  } finally {
    await session.close();
  }
  expect((await session.getRuntimeInfo()).extra?.["amble.runtimeInspection"]).toBeUndefined();
});

test.each(["replacement", "closed"])(
  "a late frame from a %s query cannot reach history or runtime inspection",
  async (reason) => {
    const queryFactory = vi.fn(() => {
      throw new Error("No provider admission");
    });
    const session = await new ClaudeAgentClient({
      logger: createTestLogger(),
      queryFactory,
      resolveBinary: async () => "/fixture/claude",
    }).createSession({ provider: "claude", cwd: "/project" });
    const native = session as unknown as {
      query: Query | null;
      closed: boolean;
      ensureQuery(): Promise<Query>;
      runQueryPump(): Promise<void>;
      routeSdkMessageFromPump(message: SDKMessage): Promise<void>;
    };
    const route = vi.fn(async () => undefined);
    const query = {
      async *[Symbol.asyncIterator]() {
        if (reason === "closed") native.closed = true;
        else native.query = {} as Query;
        yield init as SDKMessage;
      },
    } as unknown as Query;
    native.query = query;
    native.ensureQuery = async () => query;
    native.routeSdkMessageFromPump = route;
    try {
      await native.runQueryPump();
      expect(route).not.toHaveBeenCalled();
      expect((await session.getRuntimeInfo()).extra?.["amble.runtimeInspection"]).toBeUndefined();
      expect(queryFactory).not.toHaveBeenCalled();
    } finally {
      native.query = null;
      await session.close();
    }
  },
);
