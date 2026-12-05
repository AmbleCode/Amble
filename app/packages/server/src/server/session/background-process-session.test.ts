import { expect, test, vi } from "vitest";
import { BackgroundProcessSession } from "./background-process-session.js";
import type { SessionOutboundMessage } from "../messages.js";

const shell = {
  id: "task-1",
  kind: "shell",
  description: null,
  command: "npm test --secret=private",
  canStop: true,
  stopToken: "token-1",
  startedAt: "2026-11-15T00:00:00.000Z",
};

function setup(canWrite: boolean, provider = "claude") {
  const emitted: SessionOutboundMessage[] = [];
  const agent = { id: "agent", provider, internal: false };
  const agentManager = {
    getAgent: vi.fn(() => agent),
    getAgentBackgroundWorkSummary: vi.fn(() => ({ count: 1 })),
    listAgentBackgroundWork: vi.fn(() => [shell]),
    stopAgentBackgroundWork: vi.fn(async () => undefined),
  };
  const session = new BackgroundProcessSession({
    agentManager: agentManager as never,
    workspaceRegistry: { get: vi.fn() } as never,
    projectRegistry: { get: vi.fn() } as never,
    canWrite: () => canWrite,
    emitForSource: (message) => emitted.push(message),
  });
  return { session, emitted, agentManager };
}

const list = {
  type: "agent.background_processes.request",
  requestId: "req",
  agentId: "agent",
} as never;

test("lists background processes with current Owner write access", async () => {
  const { session, emitted } = setup(true);
  await session.dispatch(list);
  expect(emitted[0]).toMatchObject({
    type: "agent.background_processes.response",
    payload: { requestId: "req", error: null, snapshot: { state: "ready" } },
  });
  expect(JSON.stringify(emitted[0])).not.toContain("secret");
});

test("stops a listed shell through the stop token and rejects a stale revision", async () => {
  const { session, emitted, agentManager } = setup(true);
  await session.dispatch(list);
  const snapshot = (
    emitted[0] as { payload: { snapshot: { revision: string; items: { id: string }[] } } }
  ).payload.snapshot;
  const stop = { type: "agent.background_process.stop.request", requestId: "s", agentId: "agent" };
  await session.dispatch({ ...stop, id: snapshot.items[0]!.id, revision: "old" } as never);
  expect(emitted[1]).toMatchObject({
    payload: { state: "unknown", error: "BACKGROUND_PROCESS_STALE" },
  });
  expect(agentManager.stopAgentBackgroundWork).not.toHaveBeenCalled();
  await session.dispatch({
    ...stop,
    id: snapshot.items[0]!.id,
    revision: snapshot.revision,
  } as never);
  expect(emitted[2]).toMatchObject({ payload: { state: "requested", error: null } });
  expect(agentManager.stopAgentBackgroundWork).toHaveBeenCalledWith({
    agentId: "agent",
    itemId: "task-1",
    stopToken: "token-1",
  });
});

test("Codex terminals stay inspection-only on this request pair", async () => {
  const { session, emitted, agentManager } = setup(true, "codex");
  await session.dispatch(list);
  const snapshot = (
    emitted[0] as { payload: { snapshot: { revision: string; items: { id: string }[] } } }
  ).payload.snapshot;
  await session.dispatch({
    type: "agent.background_process.stop.request",
    requestId: "s",
    agentId: "agent",
    id: snapshot.items[0]!.id,
    revision: snapshot.revision,
  } as never);
  expect(emitted[1]).toMatchObject({ payload: { state: "unsupported" } });
  expect(agentManager.stopAgentBackgroundWork).not.toHaveBeenCalled();
});

test("denied access answers unavailable and never reaches the provider", async () => {
  const { session, emitted, agentManager } = setup(false);
  await session.dispatch(list);
  expect(agentManager.listAgentBackgroundWork).not.toHaveBeenCalled();
  expect(emitted[0]).toMatchObject({
    type: "agent.background_processes.response",
    payload: { snapshot: null },
  });
});

test("ignores unrelated messages", () => {
  const { session } = setup(true);
  expect(session.dispatch({ type: "ping" } as never)).toBeUndefined();
});
