import { expect, test, vi } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import { createDotsRepository } from "../repository";
import { observeHostBotsAgents } from "./observer";

const state = vi.hoisted(() => ({
  hosts: [] as Array<{ serverId: string }>,
  snapshots: {} as Record<string, unknown>,
  sessions: {} as Record<string, unknown>,
  listeners: new Set<() => void>(),
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getHosts: () => state.hosts,
    getSnapshot: (id: string) => state.snapshots[id],
    subscribeAll: (listener: () => void) => {
      state.listeners.add(listener);
      return () => {
        state.listeners.delete(listener);
      };
    },
  }),
  isHostRuntimeConnected: (host: { connectionStatus?: string }) =>
    host?.connectionStatus === "online",
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: {
    getState: () => ({ sessions: state.sessions }),
    subscribe: (listener: () => void) => {
      state.listeners.add(listener);
      return () => {
        state.listeners.delete(listener);
      };
    },
  },
}));

async function fixture(
  options: { online?: boolean; ready?: boolean; owner?: boolean; sameClient?: boolean } = {},
) {
  state.listeners.clear();
  state.hosts = [{ serverId: "host" }];
  const client = {};
  const agent = {
    id: "agent",
    workspaceId: "workspace",
    provider: "codex",
    model: "chosen",
    labels: {
      [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
        version: 1,
        dotId: "song",
        name: "Researcher",
        instructions: "Draft only",
        createdAt: 1,
      }),
    },
  };
  const session = {
    client: options.sameClient === false ? {} : client,
    serverInfo: { permissions: options.owner === false ? ["workspace.read"] : ["daemon.manage"] },
    agents: new Map([["agent", agent]]),
  };
  state.snapshots = {
    host: {
      connectionStatus: options.online === false ? "offline" : "online",
      agentDirectoryStatus: options.ready === false ? "loading" : "ready",
      client,
    },
  };
  state.sessions = { host: session };
  const storage = new Map<string, string>();
  const repo = createDotsRepository({
    getItem: async (key) => storage.get(key) ?? null,
    setItem: async (key, value) => {
      storage.set(key, value);
    },
    removeItem: async (key) => {
      storage.delete(key);
    },
  });
  await repo.load();
  const stop = observeHostBotsAgents(repo);
  await repo.flush();
  return { repo, stop, session, agent };
}

test.each([{ online: false }, { ready: false }, { owner: false }, { sameClient: false }])(
  "does not import from an offline, incomplete, denied or replaced client: %j",
  async (options) => {
    const f = await fixture(options);
    try {
      expect(f.repo.getSnapshot().data.dots).toEqual([]);
    } finally {
      f.stop();
    }
  },
);

test("imports the exact authorized canonical conversation once and stops on revocation/disposal", async () => {
  const f = await fixture();
  expect(f.repo.getSnapshot().data.chats).toMatchObject([
    { serverId: "host", workspaceId: "workspace", agentId: "agent" },
  ]);
  f.session.serverInfo.permissions = [];
  f.session.agents.set("second", { ...f.agent, id: "second" });
  for (const listener of state.listeners) listener();
  await f.repo.flush();
  expect(f.repo.getSnapshot().data.chats).toHaveLength(1);
  f.stop();
  expect(state.listeners.size).toBe(0);
});
