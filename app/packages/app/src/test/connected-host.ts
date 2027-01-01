// Adapted from Paseo's packages/app/src/test/connected-host.ts (a5d490ff5c4).
import { DaemonClient, type ConnectionState } from "@getpaseo/client/internal/daemon-client";
import { subscriptionFixture } from "@/runtime/subscription-fixture";

// For component tests that need a host runtime online with a fake client.

const noop = () => {};
const SYNC = { generation: "g", headSeq: 1, mode: "snapshot" as const, removals: [] };
const PAGE = { hasMore: false, nextCursor: null, prevCursor: null };

/**
 * A client whose host has nothing and stays connected. `answers` replaces any of its requests.
 */
export function createConnectedHostClient(input: {
  serverId: string;
  answers?: Partial<DaemonClient>;
}): DaemonClient {
  const state: ConnectionState = { status: "connected" };
  const client = new DaemonClient({
    url: "ws://127.0.0.1:1/connected-host",
    clientId: "connected-host-test",
    reconnect: { enabled: false },
  });
  const observe = <T>(snapshot: T) => subscriptionFixture(Promise.resolve(snapshot), () => noop);
  const workspaces = {
    requestId: "workspaces",
    entries: [],
    emptyProjects: [],
    pageInfo: PAGE,
    sync: SYNC,
  };
  const emptyHost = {
    connect: async () => {},
    close: async () => {},
    setReconnectEnabled: noop,
    measureLatency: async () => 5,
    getConnectionState: () => state,
    subscribeConnectionStatus: (listener: (next: ConnectionState) => void) => {
      listener(state);
      return noop;
    },
    getLastServerInfoMessage: () => ({
      status: "server_info" as const,
      serverId: input.serverId,
      hostname: "host",
      version: "0.23.0",
    }),
    listProjects: async () => ({ requestId: "projects", projects: [], sync: SYNC }),
    observeEvents: () => observe({ requestId: "events" }),
    observeWorkspaces: () => observe(workspaces),
    observeAgents: () => observe({ requestId: "agents", entries: [], pageInfo: PAGE, sync: SYNC }),
  };
  Object.defineProperty(client, "isConnected", { get: () => true });
  return Object.assign(client, emptyHost as unknown as Partial<DaemonClient>, input.answers);
}
