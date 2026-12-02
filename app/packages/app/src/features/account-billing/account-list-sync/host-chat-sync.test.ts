import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  HOST_CHAT_VISIBILITY_LABEL,
  hostChatChangeKey,
  hostChatLabel,
  startHostChatSync,
  type HostChatChange,
  type HostChatPending,
  type HostChatSession,
  type HostChatAgent,
} from "./host-chat-sync";
import type { ChatVisibilityIntent } from "@/stores/workspace-layout-store";

let sessions: Record<string, HostChatSession>;
let pending: HostChatPending;
let intents: (intent: ChatVisibilityIntent) => void;
let hosts: () => void;
let close: () => void;
let apply = vi.fn<(intent: ChatVisibilityIntent) => void>();
let update = vi.fn<NonNullable<HostChatSession["client"]>["updateAgent"]>();
let nextId: number;
const gesture = (visible: boolean, agentId = "a", workspaceKey = "host:workspace") => ({
  workspaceKey,
  agentId,
  visible,
});
const agent = (id = "a", labels: Record<string, string> = {}): HostChatAgent => ({
  id,
  workspaceId: "workspace",
  labels,
});
function start() {
  close = startHostChatSync({
    sessions: () => sessions,
    pending: () => pending,
    savePending: (value) => {
      pending = value;
    },
    apply,
    changeId: () => String(++nextId),
    subscribeIntents: (listener) => {
      intents = listener;
      return () => {
        intents = () => {};
      };
    },
    subscribeHosts: (listener) => {
      hosts = listener;
      return () => {
        hosts = () => {};
      };
    },
  });
}
function broadcast(change: HostChatChange) {
  sessions.host.agents = new Map(sessions.host.agents).set(
    change.agentId,
    agent(change.agentId, { [HOST_CHAT_VISIBILITY_LABEL]: hostChatLabel(change) }),
  );
  hosts();
}
beforeEach(() => {
  vi.useFakeTimers();
  pending = {};
  nextId = 0;
  apply = vi.fn<(intent: ChatVisibilityIntent) => void>();
  update = vi.fn<NonNullable<HostChatSession["client"]>["updateAgent"]>(async () => {});
  sessions = {
    host: {
      client: { isConnected: true, updateAgent: update },
      clientGeneration: 1,
      hasHydratedAgents: true,
      agents: new Map([["a", agent()]]),
    },
  };
});
afterEach(() => {
  close?.();
  vi.useRealTimers();
});

test("startup consumes the host, never uploads restored hidden/empty client lists", async () => {
  start();
  expect(apply).toHaveBeenCalledWith(gesture(true));
  await vi.advanceTimersByTimeAsync(2000);
  expect(update).not.toHaveBeenCalled();
  broadcast({ ...gesture(false), changeId: "other-device" });
  expect(apply).toHaveBeenLastCalledWith(gesture(false));
  await vi.advanceTimersByTimeAsync(2000);
  expect(update).not.toHaveBeenCalled();
});
test("an explicit close is sent to the host and host broadcasts are applied without echo", async () => {
  update.mockImplementation(async (_id, input) => {
    broadcast({ ...gesture(false), ...JSON.parse(input.labels[HOST_CHAT_VISIBILITY_LABEL]) });
  });
  start();
  apply.mockImplementation((intent) => intents(intent));
  intents(gesture(false));
  await vi.advanceTimersByTimeAsync(0);
  expect(update).toHaveBeenCalledTimes(1);
  expect(update).toHaveBeenCalledWith("a", {
    labels: { [HOST_CHAT_VISIBILITY_LABEL]: hostChatLabel({ ...gesture(false), changeId: "1" }) },
  });
  expect(pending).toEqual({});
  expect(apply).toHaveBeenLastCalledWith(gesture(false));
  await vi.advanceTimersByTimeAsync(10000);
  expect(update).toHaveBeenCalledTimes(1);
});
test("acknowledgement before directory delivery does not reopen a just-closed chat", async () => {
  start();
  intents(gesture(false));
  await vi.advanceTimersByTimeAsync(0);
  hosts();
  expect(apply).toHaveBeenLastCalledWith(gesture(false));
  broadcast({ ...gesture(false), changeId: "1" });
  broadcast({ ...gesture(true), changeId: "newer-other-device" });
  expect(apply).toHaveBeenLastCalledWith(gesture(true));
});
test("a reopen during an in-flight close survives its acknowledgement and is sent next", async () => {
  let acknowledge!: () => void;
  update.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        acknowledge = resolve;
      }),
  );
  start();
  intents(gesture(false));
  await vi.advanceTimersByTimeAsync(0);
  intents(gesture(true));
  broadcast({ ...gesture(false), changeId: "1" });
  expect(apply).toHaveBeenLastCalledWith(gesture(true));
  acknowledge();
  await vi.advanceTimersByTimeAsync(2000);
  expect(update).toHaveBeenCalledTimes(2);
  expect(JSON.parse(update.mock.calls[1][1].labels[HOST_CHAT_VISIBILITY_LABEL]).visible).toBe(true);
});
test("offline gestures retry only after the exact authorized host/workspace reconnects", async () => {
  sessions.host.client = { isConnected: false, updateAgent: update };
  start();
  intents(gesture(false));
  await vi.advanceTimersByTimeAsync(5000);
  expect(update).not.toHaveBeenCalled();
  const retained = pending;
  close();
  pending = retained;
  sessions.host.client = { isConnected: true, updateAgent: update };
  sessions.host.agents = new Map([["a", { ...agent(), workspaceId: "wrong" }]]);
  start();
  await vi.advanceTimersByTimeAsync(2000);
  expect(update).not.toHaveBeenCalled();
  sessions.host.agents = new Map([["a", agent()]]);
  hosts();
  await vi.advanceTimersByTimeAsync(0);
  expect(update).toHaveBeenCalledTimes(1);
});
test("failed writes retain the gesture and never clear another host's pending work", async () => {
  update.mockRejectedValueOnce(new Error("DEVELOPER_ACCESS_DENIED"));
  start();
  intents(gesture(false));
  intents(gesture(false, "a", "another:workspace"));
  await vi.advanceTimersByTimeAsync(0);
  expect(Object.keys(pending)).toHaveLength(2);
  await vi.advanceTimersByTimeAsync(2000);
  expect(pending[hostChatChangeKey(gesture(false, "a", "another:workspace"))]).toBeDefined();
  expect(update).toHaveBeenCalledTimes(2);
});
test("late responses after client replacement or disposal cannot clear pending changes", async () => {
  let acknowledge!: () => void;
  update.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        acknowledge = resolve;
      }),
  );
  start();
  intents(gesture(false));
  await vi.advanceTimersByTimeAsync(0);
  sessions.host = { ...sessions.host, clientGeneration: 2 };
  acknowledge();
  await Promise.resolve();
  expect(Object.keys(pending)).toHaveLength(1);
  close();
  apply.mockClear();
  await vi.advanceTimersByTimeAsync(10000);
  expect(apply).not.toHaveBeenCalled();
});
test("new root chats appear; subagent tracking and archived history keep their owners", () => {
  sessions.host.agents = new Map([
    ["a", agent()],
    ["child", agent("child", { "paseo.parent-agent-id": "a" })],
    ["archived", { ...agent("archived"), archivedAt: "2026-10-01" }],
  ]);
  start();
  expect(apply).toHaveBeenCalledTimes(1);
  sessions.host.agents = new Map(sessions.host.agents).set("new", agent("new"));
  hosts();
  expect(apply).toHaveBeenLastCalledWith(gesture(true, "new"));
});
