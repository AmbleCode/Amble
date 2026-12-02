import { beforeEach, expect, test, vi } from "vitest";
import { emptyDotsData, readDotsData } from "../model";
import type { DotsRepository } from "../repository";
import { observeHostBotsCreationRecords } from "./host-recovery";

const state = vi.hoisted(() => ({
  hosts: [{ serverId: "host" }],
  snapshots: {} as Record<string, unknown>,
  sessions: {} as Record<string, unknown>,
  listeners: new Set<() => void>(),
}));
const subscribe = vi.hoisted(() => (listener: () => void) => {
  state.listeners.add(listener);
  return () => {
    state.listeners.delete(listener);
  };
});
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getHosts: () => state.hosts,
    getSnapshot: (id: string) => state.snapshots[id],
    subscribeAll: subscribe,
  }),
  isHostRuntimeConnected: (host: { connectionStatus?: string }) =>
    host?.connectionStatus === "online",
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: { getState: () => ({ sessions: state.sessions }), subscribe },
}));

const completed = { agent: { id: "agent" }, agentId: "agent", workspaceId: "workspace" };

function repositoryWith(chat: Record<string, unknown> = {}) {
  let data = readDotsData({
    ...emptyDotsData(),
    dots: [{ id: "bot", name: "bot", instructions: "x", spaceId: null }],
    chats: [
      {
        draftId: "draft",
        dotId: "bot",
        pageId: null,
        title: "t",
        createdAt: 1,
        serverId: null,
        workspaceId: null,
        agentId: null,
        ...chat,
      },
    ],
  });
  const repository = {
    getSnapshot: () => ({ ready: true, status: "saved", data }),
    subscribe: () => () => {},
    change(update: (current: typeof data) => typeof data) {
      data = update(data);
      return true;
    },
  } as unknown as DotsRepository;
  return { repository, chat: () => data.chats[0] };
}

function connect(
  fetchCreation: () => Promise<unknown>,
  options: { features?: Record<string, boolean>; permissions?: string[] } = {},
) {
  state.snapshots.host = { connectionStatus: "online", client: { fetchCreation } };
  state.sessions.host = {
    serverInfo: {
      features: options.features ?? { creationLifecycle: true },
      permissions: options.permissions ?? ["daemon.manage"],
    },
  };
}
const scanAgain = () => {
  for (const listener of state.listeners) listener();
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  state.listeners.clear();
});

test("links a chat from the host record stored under its draft ID", async () => {
  const fetchCreation = vi.fn(async () => completed);
  connect(fetchCreation);
  const { repository, chat } = repositoryWith();
  const stop = observeHostBotsCreationRecords(repository);
  await settle();
  expect(fetchCreation).toHaveBeenCalledExactlyOnceWith("workspace", "draft");
  expect(chat()).toMatchObject({ serverId: "host", workspaceId: "workspace", agentId: "agent" });
  stop();
});

test("leaves a chat alone until the record proves the agent exists, then asks again", async () => {
  let time = 0;
  let record: unknown = { agentId: "agent", workspaceId: "workspace" };
  const fetchCreation = vi.fn(async () => record);
  connect(fetchCreation);
  const { repository, chat } = repositoryWith();
  const stop = observeHostBotsCreationRecords(repository, () => time);
  await settle();
  scanAgain();
  expect(chat().agentId).toBeNull();
  expect(fetchCreation).toHaveBeenCalledTimes(1);
  record = completed;
  time = 15_000;
  scanAgain();
  await settle();
  expect(chat().agentId).toBe("agent");
  stop();
});

test("keeps the chat unlinked when the host has no record or fails", async () => {
  for (const answer of [async () => null, async () => Promise.reject(new Error("offline"))]) {
    connect(answer);
    const { repository, chat } = repositoryWith();
    const stop = observeHostBotsCreationRecords(repository);
    await settle();
    expect(chat().agentId).toBeNull();
    stop();
  }
});

test.each([
  { name: "an older host", options: { features: {} } },
  { name: "a viewer connection", options: { permissions: [] } },
])("asks nothing of $name", async ({ options }) => {
  const fetchCreation = vi.fn(async () => completed);
  connect(fetchCreation, options);
  const stop = observeHostBotsCreationRecords(repositoryWith().repository);
  await settle();
  expect(fetchCreation).not.toHaveBeenCalled();
  stop();
});

test("asks nothing for a chat that is already linked", async () => {
  const fetchCreation = vi.fn(async () => completed);
  connect(fetchCreation);
  const linked = { serverId: "host", workspaceId: "workspace", agentId: "other" };
  const stop = observeHostBotsCreationRecords(repositoryWith(linked).repository);
  await settle();
  expect(fetchCreation).not.toHaveBeenCalled();
  stop();
});
