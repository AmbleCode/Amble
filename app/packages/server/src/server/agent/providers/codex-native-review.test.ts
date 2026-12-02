import { afterEach, expect, it, vi } from "vitest";
import { CodexAppServerAgentSession, threadItemToTimeline } from "./codex-app-server-agent.js";
import { createFakeCodexAppServer } from "./codex/test-utils/fake-app-server.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import type { AgentStreamEvent } from "../agent-sdk-types.js";

const sessions: CodexAppServerAgentSession[] = [];
afterEach(async () => {
  for (const session of sessions.splice(0)) await session.close();
});
async function harness(options: { malformedStart?: boolean; unsupported?: boolean } = {}) {
  const server = createFakeCodexAppServer({
    "review/start": (raw) => {
      const params = raw as { threadId: string | null };
      if (params.threadId === null)
        return {
          __jsonRpcError: options.unsupported
            ? { code: -32601, message: "Method not found" }
            : { code: -32600, message: "Invalid request: invalid type: null, expected a string" },
        };
      server.startsTurn({ threadId: params.threadId, turnId: "native-review-turn" });
      if (options.malformedStart) return {};
      return {
        reviewThreadId: params.threadId,
        turn: { id: "native-review-turn", status: "inProgress", items: [], error: null },
      };
    },
  });
  const spawn = vi.fn(() => server.child);
  const session = new CodexAppServerAgentSession(
    { provider: "codex", cwd: "/review/project" },
    null,
    createTestLogger(),
    spawn,
  );
  sessions.push(session);
  const events: AgentStreamEvent[] = [];
  session.subscribe((event) => events.push(event));
  const item = (
    type: string,
    phase: string,
    text: string,
    turnId = "native-review-turn",
    threadId = "thread-1",
  ) =>
    server.child.stdout.write(
      JSON.stringify({
        method: `item/${phase}`,
        params: { threadId, turnId, item: { type, id: "review-item", review: text } },
      }) + "\n",
    );
  return { session, server, spawn, events, item };
}
it("inspection never creates a runtime and caches its actual method observation after connection", async () => {
  const h = await harness();
  expect(await h.session.inspectNativeReview()).toBeNull();
  expect(h.spawn).not.toHaveBeenCalled();
  await h.session.getRuntimeInfo();
  const first = await h.session.inspectNativeReview();
  expect(first?.sessionId).toBe("thread-1");
  expect(await h.session.inspectNativeReview()).toEqual(first);
  expect(h.server.requests().filter((r) => r.method === "review/start")).toHaveLength(1);
  h.server.assertNoErrors();
});
it.each([
  { type: "uncommittedChanges" } as const,
  { type: "baseBranch", branch: "main" } as const,
  { type: "commit", sha: "a".repeat(40) } as const,
])(
  "dispatches native review %j without a text turn and retains lifecycle/results/history",
  async (target) => {
    const h = await harness();
    await h.session.getRuntimeInfo();
    const binding = (await h.session.inspectNativeReview())!;
    const started = await h.session.startTurn("", { nativeReview: { ...binding, target } });
    expect(started.turnId).toBeTruthy();
    const requests = h.server.requests().filter((r) => r.method === "review/start");
    expect(requests.at(-1)?.params).toEqual({ threadId: "thread-1", delivery: "inline", target });
    expect(h.server.requests().some((r) => r.method === "turn/start")).toBe(false);
    h.item("enteredReviewMode", "started", "current changes");
    h.item("exitedReviewMode", "completed", "stale result", "old-turn");
    h.item("exitedReviewMode", "completed", "other thread", "native-review-turn", "foreign-thread");
    h.item("exitedReviewMode", "started", "actual finding");
    h.item("exitedReviewMode", "completed", "actual finding");
    h.item("exitedReviewMode", "completed", "actual finding");
    await vi.waitFor(() =>
      expect(
        h.events.some(
          (e) =>
            e.type === "timeline" &&
            e.item.type === "assistant_message" &&
            e.item.text.includes("actual finding"),
        ),
      ).toBe(true),
    );
    const text = JSON.stringify(h.events);
    expect(text).toContain("AI review started");
    expect(text).not.toContain("stale result");
    expect(text).not.toContain("other thread");
    expect(
      h.events.filter(
        (e) =>
          e.type === "timeline" &&
          e.item.type === "assistant_message" &&
          e.item.text.includes("actual finding"),
      ),
    ).toHaveLength(1);
    expect(await h.session.inspectNativeReview()).toBeNull();
    h.server.completeTurn({ threadId: "thread-1", turnId: "native-review-turn" });
    await vi.waitFor(() => expect(h.events.some((e) => e.type === "turn_completed")).toBe(true));
    expect(
      await threadItemToTimeline({
        type: "exitedReviewMode",
        id: "saved",
        review: "saved native finding",
      }),
    ).toMatchObject({
      type: "assistant_message",
      text: "AI review result\n\nsaved native finding",
    });
    h.server.assertNoErrors();
  },
);
it("rejects a stale native binding without dispatching a valid review", async () => {
  const h = await harness();
  await h.session.getRuntimeInfo();
  const binding = (await h.session.inspectNativeReview())!;
  await expect(
    h.session.startTurn("", {
      nativeReview: { ...binding, runtimeKey: "foreign", target: { type: "uncommittedChanges" } },
    }),
  ).rejects.toThrow("NATIVE_REVIEW_REFRESH_REQUIRED");
  expect(h.server.requests().filter((r) => r.method === "review/start")).toHaveLength(1);
});
it("does not dispatch review on an unsupported native runtime or while input is pending", async () => {
  const h = await harness({ unsupported: true });
  await h.session.getRuntimeInfo();
  expect(await h.session.inspectNativeReview()).toBeNull();
  expect(await h.session.inspectNativeReview()).toBeNull();
  expect(h.server.requests().filter((r) => r.method === "review/start")).toHaveLength(1);
  const supported = await harness();
  await supported.session.getRuntimeInfo();
  supported.server.requestCommandApproval({
    itemId: "permission",
    threadId: "thread-1",
    turnId: "existing-turn",
    command: "echo wait",
    cwd: "/review/project",
    reason: "input",
  });
  await vi.waitFor(() => expect(supported.session.getPendingPermissions()).toHaveLength(1));
  expect(await supported.session.inspectNativeReview()).toBeNull();
  expect(supported.server.requests().filter((r) => r.method === "review/start")).toHaveLength(0);
});
it("retains actual native execution after an unknown acknowledgement without replay", async () => {
  const h = await harness({ malformedStart: true });
  await h.session.getRuntimeInfo();
  const binding = (await h.session.inspectNativeReview())!;
  await expect(
    h.session.startTurn("", {
      nativeReview: { ...binding, target: { type: "uncommittedChanges" } },
    }),
  ).rejects.toThrow("NATIVE_REVIEW_START_UNKNOWN");
  expect(await h.session.inspectNativeReview()).toBeNull();
  h.item("exitedReviewMode", "completed", "finding after lost acknowledgement");
  await vi.waitFor(() =>
    expect(JSON.stringify(h.events)).toContain("finding after lost acknowledgement"),
  );
  h.server.completeTurn({ threadId: "thread-1", turnId: "native-review-turn" });
  await vi.waitFor(() =>
    expect(h.events.some((event) => event.type === "turn_completed")).toBe(true),
  );
  expect(h.server.requests().filter((r) => r.method === "review/start")).toHaveLength(2);
});
