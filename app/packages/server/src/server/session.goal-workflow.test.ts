import { expect, test, vi } from "vitest";
import { Session } from "./session.js";
import type { AgentGoalModeChange } from "@getpaseo/protocol/agent-goal";
import { SessionAuthorization } from "./authorization/index.js";

function fixture() {
  const replies: unknown[] = [];
  const controller = new AbortController();
  const authorization = new SessionAuthorization(["workspace.read", "workspace.write"]);
  const setAgentGoalMode = vi.fn(
    async (_id: string, _input: AgentGoalModeChange, assertCanChange: () => Promise<void>) => {
      await assertCanChange();
    },
  );
  const context = {
    authorization,
    delivery: { requestSignal: controller.signal },
    isCleanedUp: false,
    remoteProviderInitializationAdmission: () => undefined,
    sessionLogger: { info: vi.fn() },
    agentManager: { setAgentGoalMode, updateAgentMetadata: vi.fn() },
    emit: (message: unknown) => replies.push(message),
  };
  const input = {
    threadId: "native",
    objective: "Ship",
    createdAt: 10,
    expectedMode: "multitask" as const,
    mode: "debug" as const,
  };
  const handler = Session.prototype as unknown as {
    handleUpdateAgentRequest(...args: unknown[]): Promise<void>;
  };
  return {
    context,
    replies,
    input,
    controller,
    setAgentGoalMode,
    deny: () => {
      context.authorization = new SessionAuthorization(["workspace.read"]);
    },
    run: (name?: string) =>
      handler.handleUpdateAgentRequest.call(context, "agent", name, undefined, "request", input),
  };
}

test("workflow updates use the existing correlated response without metadata or prompt mutation", async () => {
  const f = fixture();
  await f.run();
  expect(f.context.agentManager.updateAgentMetadata).not.toHaveBeenCalled();
  expect(f.setAgentGoalMode).toHaveBeenCalledWith("agent", f.input, expect.any(Function));
  expect(f.replies).toEqual([
    {
      type: "update_agent_response",
      payload: { requestId: "request", agentId: "agent", accepted: true, error: null },
    },
  ]);
});

test.each(["permission", "abort", "native"])(
  "%s denial cannot return an accepted workflow update",
  async (kind) => {
    const f = fixture();
    if (kind === "permission") f.deny();
    if (kind === "abort") f.controller.abort();
    if (kind === "native") f.setAgentGoalMode.mockRejectedValue(new Error("credential secret"));
    await f.run();
    expect(f.replies.at(-1)).toMatchObject({
      type: "update_agent_response",
      payload: {
        accepted: false,
        error: kind === "native" ? "AGENT_GOAL_MODE_FAILED" : "AGENT_GOAL_UNAVAILABLE",
      },
    });
    expect(JSON.stringify(f.replies)).not.toContain("credential");
  },
);

test("mixed metadata and workflow updates are rejected before mutation", async () => {
  const f = fixture();
  await f.run("Renamed");
  expect(f.setAgentGoalMode).not.toHaveBeenCalled();
  expect(f.context.agentManager.updateAgentMetadata).not.toHaveBeenCalled();
  expect(f.replies.at(-1)).toMatchObject({ payload: { accepted: false } });
});
