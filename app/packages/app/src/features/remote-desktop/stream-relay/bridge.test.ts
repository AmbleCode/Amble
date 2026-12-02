import { describe, expect, test, vi } from "vitest";
import type {
  MutableDaemonConfig,
  RemoteDesktopStreamApp,
  SessionOutboundMessage,
} from "@getpaseo/protocol/messages";
import type {
  StreamEngineDaemonMessage,
  StreamEngineHostMessage,
} from "@getpaseo/protocol/stream-engine";
import type { DesktopStreamRelayBridge as DesktopStreamRelayHost } from "@/desktop/host";
import { readStreamApps, readStreamIceServers, startStreamRelayBridge } from "./bridge";
import type { StreamRelayDaemonClient } from "./bridge";

const APPS: RemoteDesktopStreamApp[] = [
  { id: "unity-game", kind: "unity-project", targetRef: "C:/Projects/MyGame" },
];

function config(apps: RemoteDesktopStreamApp[]): MutableDaemonConfig {
  return { remoteDesktop: { enabled: true, streamApps: apps } } as MutableDaemonConfig;
}

function makeClient(input: { config: MutableDaemonConfig; connected?: boolean }) {
  const listeners = new Set<(message: SessionOutboundMessage) => void>();
  const sent: StreamEngineHostMessage[] = [];
  const client: StreamRelayDaemonClient = {
    isConnected: input.connected ?? true,
    getDaemonConfig: vi.fn(async () => ({ config: input.config })),
    sendStreamEngineMessage: (message) => sent.push(message),
    subscribeRawMessages: (handler) => {
      listeners.add(handler);
      return () => listeners.delete(handler);
    },
  };
  return {
    client,
    sent,
    emit: (message: SessionOutboundMessage) => {
      for (const listener of Array.from(listeners)) listener(message);
    },
    listenerCount: () => listeners.size,
  };
}

function makeHost() {
  const starts: Array<{ serverId: string; apps: RemoteDesktopStreamApp[] }> = [];
  const updates: RemoteDesktopStreamApp[][] = [];
  const forwards: StreamEngineDaemonMessage[] = [];
  const listeners = new Set<(message: unknown) => void>();
  const stops = vi.fn(async () => {});
  const host: DesktopStreamRelayHost = {
    start: vi.fn(async (value) => {
      starts.push(value);
    }),
    update: vi.fn(async ({ apps }) => {
      updates.push([...apps]);
    }),
    forward: vi.fn(async (message) => {
      forwards.push(message as StreamEngineDaemonMessage);
    }),
    stop: stops,
    onMessage: (handler) => {
      listeners.add(handler);
      return () => listeners.delete(handler);
    },
  };
  return {
    host,
    starts,
    updates,
    forwards,
    stops,
    deliver: (message: unknown) => {
      for (const listener of Array.from(listeners)) listener(message);
    },
    listenerCount: () => listeners.size,
  };
}

function daemonStop(): StreamEngineDaemonMessage {
  return { type: "stream.engine.stop", payload: { sessionId: "engine-1" } };
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("desktop stream relay bridge", () => {
  test("refuses disconnected sessions and hosts without an event channel", async () => {
    const disconnected = makeClient({ config: config([]), connected: false });
    await expect(
      startStreamRelayBridge({
        serverId: "srv-local",
        client: disconnected.client,
        host: makeHost().host,
      }),
    ).rejects.toThrow("STREAM_RELAY_DAEMON_DISCONNECTED");

    const connected = makeClient({ config: config([]) });
    await expect(
      startStreamRelayBridge({
        serverId: "srv-local",
        client: connected.client,
        host: {
          start: async () => undefined,
          update: async () => undefined,
          forward: async () => undefined,
          stop: async () => undefined,
        },
      }),
    ).rejects.toThrow("STREAM_RELAY_HOST_BRIDGE_UNAVAILABLE");
  });

  test("registers the configured apps for the announced server", async () => {
    const client = makeClient({ config: config(APPS) });
    const host = makeHost();
    const handle = await startStreamRelayBridge({
      serverId: "srv-local",
      client: client.client,
      host: host.host,
    });
    expect(host.starts).toEqual([{ serverId: "srv-local", apps: APPS, iceServers: [] }]);
    handle.stop();
  });

  test("recovers a trusted Electron owner released during navigation", async () => {
    const client = makeClient({ config: config(APPS) });
    const host = makeHost();
    let active = true;
    host.host.status = vi.fn(async () => {
      const result = { active };
      active = true;
      return result;
    });
    const handle = await startStreamRelayBridge({
      serverId: "srv-local",
      client: client.client,
      host: host.host,
      livenessIntervalMs: 5,
    });
    active = false;
    await vi.waitFor(() => expect(host.starts).toHaveLength(2));
    active = true;
    await handle.stop();
    expect(host.stops).toHaveBeenCalledTimes(1);
    expect(client.listenerCount()).toBe(0);
  });

  test("refreshes saved capture windows while the host bridge stays active", async () => {
    const client = makeClient({ config: config(APPS) });
    const host = makeHost();
    host.host.status = vi.fn(async () => ({ active: true }));
    const handle = await startStreamRelayBridge({
      serverId: "srv-local",
      client: client.client,
      host: host.host,
      livenessIntervalMs: 5,
    });
    await vi.waitFor(() => expect(host.updates.length).toBeGreaterThan(0));
    expect(host.starts).toHaveLength(1);
    await handle.stop();
  });

  test("relays commands to the host and engine messages back to the session", async () => {
    const client = makeClient({ config: config(APPS) });
    const host = makeHost();
    const handle = await startStreamRelayBridge({
      serverId: "srv-local",
      client: client.client,
      host: host.host,
    });

    const command = daemonStop();
    client.emit(command as SessionOutboundMessage);
    client.emit({ type: "agent_update" } as unknown as SessionOutboundMessage);
    await flush();
    expect(host.forwards).toEqual([command]);

    host.deliver({
      type: "stream.engine.ended",
      payload: { sessionId: "engine-1", reason: "source-ended" },
    });
    host.deliver({ type: "not.an.engine.message" });
    expect(client.sent).toEqual([
      { type: "stream.engine.ended", payload: { sessionId: "engine-1", reason: "source-ended" } },
    ]);

    handle.stop();
    expect(host.listenerCount()).toBe(0);
    expect(client.listenerCount()).toBe(0);
    expect(host.stops).toHaveBeenCalledTimes(1);
  });

  test("re-registers when the daemon config changes and skips identical configs", async () => {
    const client = makeClient({ config: config(APPS) });
    const host = makeHost();
    const handle = await startStreamRelayBridge({
      serverId: "srv-local",
      client: client.client,
      host: host.host,
    });

    const next = [{ id: "doc", kind: "file" as const, targetRef: "C:/docs/a.md" }];
    client.emit({
      type: "status",
      payload: { status: "daemon_config_changed", config: config(next) },
    } as SessionOutboundMessage);
    client.emit({
      type: "status",
      payload: { status: "daemon_config_changed", config: config(next) },
    } as SessionOutboundMessage);
    await flush();
    expect(host.updates).toEqual([next]);

    client.emit({
      type: "status",
      payload: { status: "restart_requested", clientId: "c", requestId: "r" },
    } as SessionOutboundMessage);
    await flush();
    expect(host.updates).toEqual([next]);

    handle.stop();
  });

  test("reports the live capture-session count for the host indicator", async () => {
    const client = makeClient({ config: config(APPS) });
    const host = makeHost();
    const counts: number[] = [];
    const handle = await startStreamRelayBridge({
      serverId: "srv-local",
      client: client.client,
      host: host.host,
      onActiveSessionsChanged: (active) => counts.push(active),
    });

    client.emit({
      type: "stream.engine.open.request",
      requestId: "r1",
      sessionId: "engine-1",
      sourceId: "unity-game",
      grant: "view",
    } as unknown as SessionOutboundMessage);
    client.emit({
      type: "stream.engine.open.request",
      requestId: "r2",
      sessionId: "engine-2",
      sourceId: "unity-game",
      grant: "control",
    } as unknown as SessionOutboundMessage);
    client.emit(daemonStop() as SessionOutboundMessage);
    host.deliver({
      type: "stream.engine.ended",
      payload: { sessionId: "engine-2", reason: "source-ended" },
    });

    expect(counts).toEqual([1, 2, 1, 0]);
    handle.stop();
  });
});

describe("readStreamApps", () => {
  test("defaults to no apps without remote desktop config", () => {
    expect(readStreamApps(null)).toEqual([]);
    expect(readStreamApps({} as MutableDaemonConfig)).toEqual([]);
    expect(readStreamApps(config(APPS))).toEqual(APPS);
  });

  test("reads configured ICE servers and defaults to none", () => {
    expect(readStreamIceServers(null)).toEqual([]);
    expect(readStreamIceServers(config(APPS))).toEqual([]);
    expect(
      readStreamIceServers({
        remoteDesktop: {
          enabled: true,
          streamApps: APPS,
          iceServers: [{ urls: "turn:relay.example", username: "u", credential: "c" }],
        },
      } as MutableDaemonConfig),
    ).toEqual([{ urls: "turn:relay.example", username: "u", credential: "c" }]);
  });
});
