import { afterEach, describe, expect, test, vi } from "vitest";
import { CodexAppServerAgentSession } from "./codex-app-server-agent.js";
import {
  createFakeCodexAppServer,
  waitForNextEvent,
  waitForNextPermission,
} from "./codex/test-utils/fake-app-server.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import type { AgentSession } from "../agent-sdk-types.js";

const sessions: AgentSession[] = [];
afterEach(async () => {
  for (const session of sessions.splice(0)) await session.close();
});
const requiredSchema = {
  type: "object",
  properties: {
    name: { type: "string" },
    region: { type: "string", enum: ["north, east", "south"] },
    approved: { type: "boolean" },
  },
  required: ["name", "region", "approved"],
};
async function setup(correlated = true, withHistory = false) {
  const server = createFakeCodexAppServer(
    withHistory
      ? {
          "thread/read": () => ({
            thread: {
              turns: [
                {
                  id: "old-turn",
                  items: [
                    {
                      type: "userMessage",
                      id: "old-user",
                      content: [{ type: "text", text: "Retained task" }],
                    },
                  ],
                },
              ],
            },
          }),
        }
      : {},
  );
  // Resume a fixture thread without starting an inference turn or sending a synthetic user prompt.
  const session = new CodexAppServerAgentSession(
    { provider: "codex", cwd: "/workspace/project", modeId: "auto" },
    { sessionId: "thread-1" },
    createTestLogger(),
    async () => server.child,
  );
  sessions.push(session);
  await session.connect();
  if (correlated) {
    const started = waitForNextEvent(session, "turn_started");
    server.startsTurn({ threadId: "thread-1", turnId: "turn-1" });
    await started;
  }
  const request = {
    threadId: "thread-1",
    turnId: correlated ? "turn-1" : null,
    serverName: "settings",
    message: "Choose settings",
    requestedSchema: requiredSchema,
  };
  return { server, session, request };
}

describe("native MCP elicitation request/response adapter", () => {
  test.each(["form", "openai/form", "openaiForm"] as const)(
    "round-trips required native values through existing questions for %s",
    async (mode) => {
      const { server, session, request } = await setup();
      const next = waitForNextPermission(session);
      server.requestMcpElicitation({ ...request, mode });
      const { request: permission } = await next;
      expect(permission.kind).toBe("question");
      expect(permission.input?.questions).toMatchObject([
        { header: "name", options: [], allowOther: true },
        { header: "region", options: [{ label: "north, east" }, { label: "south" }] },
        { header: "approved", options: [{ label: "Yes" }, { label: "No" }] },
      ]);
      await session.respondToPermission(permission.id, {
        behavior: "allow",
        updatedInput: {
          answers: { name: "Amble", region: "north, east", approved: "No" },
        },
      });
      expect(await server.waitForMcpElicitationDecision()).toEqual({
        action: "accept",
        content: { name: "Amble", region: "north, east", approved: false },
        _meta: null,
      });
      expect(session.getPendingPermissions()).toEqual([]);
      server.resolvesMcpElicitation();
      server.assertNoErrors();
    },
  );
  test("an immediate permission subscriber can answer only after native request registration", async () => {
    const { server, session, request } = await setup();
    let sent: Promise<unknown> | undefined;
    session.subscribe((event) => {
      if (event.type === "permission_requested")
        sent = session.respondToPermission(event.request.id, { behavior: "deny" });
    });
    server.requestMcpElicitation(request);
    expect(await server.waitForMcpElicitationDecision()).toEqual({
      action: "decline",
      content: null,
      _meta: null,
    });
    await sent;
    expect(session.getPendingPermissions()).toEqual([]);
  });
  test("invalid answers retain the pending request for a corrected explicit response", async () => {
    const { server, session, request } = await setup();
    const next = waitForNextPermission(session);
    server.requestMcpElicitation(request);
    const { request: permission } = await next;
    await expect(
      session.respondToPermission(permission.id, {
        behavior: "allow",
        updatedInput: {
          requestedSchema: { type: "object", properties: {} },
          answers: { approved: "Yes" },
        },
      }),
    ).rejects.toThrow("AMBLE_PENDING_INPUT_RESPONSE_FAILED");
    expect(session.getPendingPermissions()).toHaveLength(1);
    await session.respondToPermission(permission.id, {
      behavior: "allow",
      updatedInput: {
        answers: { name: "Amble", region: "south", approved: "Yes" },
      },
    });
    expect(await server.waitForMcpElicitationDecision()).toMatchObject({
      action: "accept",
      content: { approved: true },
    });
    await expect(session.respondToPermission(permission.id, { behavior: "allow" })).rejects.toThrow(
      "No pending",
    );
  });
  test.each([false, true])(
    "returns distinct decline/cancel with no content (interrupt=%s)",
    async (interrupt) => {
      const { server, session, request } = await setup();
      const next = waitForNextPermission(session);
      server.requestMcpElicitation(request);
      const { request: permission } = await next;
      await session.respondToPermission(permission.id, { behavior: "deny", interrupt });
      expect(await server.waitForMcpElicitationDecision()).toEqual({
        action: interrupt ? "cancel" : "decline",
        content: null,
        _meta: null,
      });
    },
  );
  test.each([
    { threadId: "foreign-thread" },
    { serverName: "x".repeat(129) },
    { mode: "url" as const, url: "https://example.invalid/auth", elicitationId: "auth-1" },
    {
      requestedSchema: {
        type: "object",
        properties: { secret: { type: "string", format: "password" } },
        required: ["secret"],
      },
    },
    {
      requestedSchema: {
        type: "object",
        properties: { count: { type: "integer", multipleOf: 2 } },
        required: ["count"],
      },
    },
  ])(
    "declines foreign, oversized or unsupported requests without presenting a question: %j",
    async (patch) => {
      const { server, session, request } = await setup();
      server.requestMcpElicitation({ ...request, ...patch });
      expect(await server.waitForMcpElicitationDecision()).toEqual({
        action: "decline",
        content: null,
        _meta: null,
      });
      expect(session.getPendingPermissions()).toEqual([]);
    },
  );
  test("native resolution and answers stay bound to separate concurrent requests", async () => {
    const { server, session, request } = await setup();
    const first = waitForNextPermission(session);
    const firstNativeId = server.requestMcpElicitation(request);
    const firstPermission = (await first).request;
    const second = waitForNextPermission(session);
    const secondNativeId = server.requestMcpElicitation({
      ...request,
      requestedSchema: {
        type: "object",
        properties: { second: { type: "boolean" } },
        required: ["second"],
      },
    });
    const secondPermission = (await second).request;
    expect(firstPermission.id).not.toBe(secondPermission.id);
    await expect(
      session.respondToPermission(secondPermission.id, {
        behavior: "allow",
        updatedInput: {
          answers: { name: "Amble", region: "south", approved: "Yes" },
        },
      }),
    ).rejects.toThrow("AMBLE_PENDING_INPUT_RESPONSE_FAILED");
    server.resolvesMcpElicitation(firstNativeId);
    expect(await server.waitForMcpElicitationDecision(firstNativeId)).toMatchObject({
      action: "cancel",
    });
    expect(session.getPendingPermissions().map((permission) => permission.id)).toEqual([
      secondPermission.id,
    ]);
    await session.respondToPermission(secondPermission.id, {
      behavior: "allow",
      updatedInput: { answers: { second: "No" } },
    });
    expect(await server.waitForMcpElicitationDecision(secondNativeId)).toEqual({
      action: "accept",
      content: { second: false },
      _meta: null,
    });
  });
  test("native resolution cancels the exact pending input and rejects late answers", async () => {
    const { server, session, request } = await setup();
    const next = waitForNextPermission(session);
    server.requestMcpElicitation(request);
    const { request: permission } = await next;
    const resolved = waitForNextEvent(session, "permission_resolved");
    server.resolvesMcpElicitation();
    expect((await resolved).requestId).toBe(permission.id);
    expect(await server.waitForMcpElicitationDecision()).toEqual({
      action: "cancel",
      content: null,
      _meta: null,
    });
    await expect(session.respondToPermission(permission.id, { behavior: "allow" })).rejects.toThrow(
      "No pending",
    );
  });
  test("foreign thread notifications cannot retarget a live native request", async () => {
    const { server, session, request } = await setup();
    const next = waitForNextPermission(session);
    server.requestMcpElicitation(request);
    const { request: permission } = await next;
    server.child.stdout.write(
      `${JSON.stringify({ method: "thread/started", params: { thread: { id: "foreign-thread" } } })}\n`,
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(session.getPendingPermissions().map((pending) => pending.id)).toEqual([permission.id]);
    expect((await session.getRuntimeInfo()).sessionId).toBe("thread-1");
    await session.respondToPermission(permission.id, { behavior: "deny" });
    expect(await server.waitForMcpElicitationDecision()).toMatchObject({ action: "decline" });
  });
  test("public rewind retires the original owning thread and rejects late answers", async () => {
    const { server, session, request } = await setup(true, true);
    const next = waitForNextPermission(session);
    server.requestMcpElicitation(request);
    const { request: permission } = await next;
    await session.revertConversation!({ messageId: "old-user" });
    expect((await session.getRuntimeInfo()).sessionId).toBe("forked-thread");
    expect(await server.waitForMcpElicitationDecision()).toEqual({
      action: "cancel",
      content: null,
      _meta: null,
    });
    expect(session.getPendingPermissions()).toEqual([]);
    await expect(session.respondToPermission(permission.id, { behavior: "allow" })).rejects.toThrow(
      "No pending",
    );
    server.assertNoErrors();
  });
  test("turn correlation does not retire a still-live native request", async () => {
    const { server, session, request } = await setup();
    const next = waitForNextPermission(session);
    server.requestMcpElicitation(request);
    const { request: permission } = await next;
    const completed = waitForNextEvent(session, "turn_completed");
    server.completeTurn({ threadId: "thread-1", turnId: "turn-1" });
    await completed;
    expect(session.getPendingPermissions()).toHaveLength(1);
    const started = waitForNextEvent(session, "turn_started");
    server.startsTurn({ threadId: "thread-1", turnId: "turn-2" });
    await started;
    expect(session.getPendingPermissions()).toHaveLength(1);
    await session.respondToPermission(permission.id, {
      behavior: "allow",
      updatedInput: {
        answers: { name: "Amble", region: "south", approved: "Yes" },
      },
    });
    expect(await server.waitForMcpElicitationDecision()).toEqual({
      action: "accept",
      content: { name: "Amble", region: "south", approved: true },
      _meta: null,
    });
  });
  test("late turn correlation remains attached to its exact live native request", async () => {
    const { server, session, request } = await setup();
    const next = waitForNextPermission(session);
    server.requestMcpElicitation({ ...request, turnId: "earlier-turn" });
    const { request: permission } = await next;
    expect(permission.metadata?.turnId).toBe("earlier-turn");
    await session.respondToPermission(permission.id, { behavior: "deny" });
    expect(await server.waitForMcpElicitationDecision()).toMatchObject({ action: "decline" });
  });
  test("null-turn standalone requests survive unrelated turn changes until native resolution", async () => {
    const { server, session, request } = await setup(false);
    const next = waitForNextPermission(session);
    server.requestMcpElicitation(request);
    const { request: permission } = await next;
    const started = waitForNextEvent(session, "turn_started");
    server.startsTurn({ threadId: "thread-1", turnId: "later-turn" });
    await started;
    expect(session.getPendingPermissions()).toHaveLength(1);
    await session.respondToPermission(permission.id, { behavior: "deny" });
    expect(await server.waitForMcpElicitationDecision()).toMatchObject({ action: "decline" });
  });
  test.each(["close", "disconnect"] as const)(
    "%s retires pending state without accepting content",
    async (method) => {
      const { server, session, request } = await setup();
      const next = waitForNextPermission(session);
      server.requestMcpElicitation(request);
      await next;
      if (method === "close") await session.close();
      else server.disconnect();
      // A closed/dead pipe cannot deliver a response; verify retirement and deny replay.
      await vi.waitFor(() => expect(session.getPendingPermissions()).toEqual([]));
    },
  );
});
