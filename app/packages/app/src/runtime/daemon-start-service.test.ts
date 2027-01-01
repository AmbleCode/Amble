// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it, vi } from "vitest";
import {
  DaemonStartService,
  upsertDesktopDaemonConnection,
  type DaemonStartServiceDeps,
} from "./daemon-start-service";
import { HostRuntimeStore } from "./host-runtime";
import type { DesktopDaemonStatus } from "@/desktop/daemon/desktop-daemon";
import { defaultHostAppearance } from "@/hosts/appearance";
import { connectionFromListen, type HostProfile } from "@/types/host-connection";

interface RecordedUpsert {
  listenAddress: string;
  serverId: string;
  hostname: string | null;
  prefer?: boolean;
}

function createFakeStore(hosts: HostProfile[] = []): {
  store: DaemonStartServiceDeps["store"];
  upserts: RecordedUpsert[];
} {
  const upserts: RecordedUpsert[] = [];
  const store = {
    getHosts: () => hosts,
    probeNowIfUnconnected: async () => {},
    upsertConnectionFromListen: async (input: RecordedUpsert) => {
      upserts.push(input);
      return {} as Awaited<ReturnType<HostRuntimeStore["upsertConnectionFromListen"]>>;
    },
  };
  return { store, upserts };
}

function makeStatus(overrides: Partial<DesktopDaemonStatus> = {}): DesktopDaemonStatus {
  return {
    serverId: "srv_desktop",
    status: "running",
    listen: "127.0.0.1:6767",
    hostname: "desktop",
    pid: 1234,
    home: "/home",
    version: "0.0.0",
    desktopManaged: true,
    ownedByDesktop: true,
    startedAt: "2026-01-01T00:00:00.000Z",
    error: null,
    ...overrides,
  };
}

function makeRelayOnlyHost(serverId: string): HostProfile {
  return {
    serverId,
    label: "Relay host",
    appearance: defaultHostAppearance(),
    lifecycle: {},
    connections: [
      {
        id: "relay:relay.example.com",
        type: "relay",
        relayEndpoint: "relay.example.com",
        daemonPublicKeyB64: "public-key",
      },
    ],
    preferredConnectionId: "relay:relay.example.com",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("DaemonStartService", () => {
  it("reports a daemon that stops during startup without registering an incomplete host", async () => {
    const fake = createFakeStore();
    const service = new DaemonStartService({
      store: fake.store,
      startDesktopDaemon: async () =>
        makeStatus({ status: "starting", serverId: "", listen: null }),
      getDesktopDaemonStatus: async () =>
        makeStatus({ status: "stopped", serverId: "", listen: null, pid: null }),
    });

    expect(await service.start()).toEqual({
      ok: false,
      error: "The local daemon stopped before startup completed.",
    });
    expect(service.isRunning()).toBe(false);
    expect(fake.upserts).toEqual([]);
  });

  it("keeps startup pending until a slow daemon becomes ready without restarting it", async () => {
    vi.useFakeTimers();
    try {
      const fake = createFakeStore();
      const starting = makeStatus({ status: "starting", serverId: "", listen: null });
      const startDesktopDaemon = vi.fn(async () => starting);
      const getDesktopDaemonStatus = vi
        .fn()
        .mockResolvedValueOnce(starting)
        .mockResolvedValueOnce(makeStatus());
      const service = new DaemonStartService({
        store: fake.store,
        startDesktopDaemon,
        getDesktopDaemonStatus,
      });
      const result = service.start();
      await vi.advanceTimersByTimeAsync(1000);
      expect(service.isRunning()).toBe(true);
      expect(service.getLastError()).toBeNull();
      expect(fake.upserts).toEqual([]);
      await vi.advanceTimersByTimeAsync(1000);
      expect(await result).toEqual({ ok: true });
      expect(startDesktopDaemon).toHaveBeenCalledTimes(1);
      expect(fake.upserts).toEqual([
        { listenAddress: "127.0.0.1:6767", serverId: "srv_desktop", hostname: "desktop" },
      ]);
      expect(service.isRunning()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the daemon error when status keeps failing while startup is pending", async () => {
    vi.useFakeTimers();
    try {
      const fake = createFakeStore();
      const service = new DaemonStartService({
        store: fake.store,
        startDesktopDaemon: async () => makeStatus({ status: "starting", serverId: "" }),
        getDesktopDaemonStatus: async () =>
          makeStatus({ status: "errored", error: "provider startup failed" }),
      });
      const result = service.start();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(service.getLastError()).toBeNull();
      await vi.advanceTimersByTimeAsync(32_000);
      expect(await result).toEqual({ ok: false, error: "provider startup failed" });
      expect(fake.upserts).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("waits past a missed status request while the daemon is busy", async () => {
    vi.useFakeTimers();
    try {
      const fake = createFakeStore();
      const starting = makeStatus({ status: "starting", serverId: "", listen: null });
      const getDesktopDaemonStatus = vi
        .fn()
        .mockRejectedValueOnce(new Error("status timed out"))
        .mockResolvedValue(makeStatus());
      const service = new DaemonStartService({
        store: fake.store,
        startDesktopDaemon: async () => starting,
        getDesktopDaemonStatus,
      });
      const result = service.start();
      await vi.advanceTimersByTimeAsync(2000);
      expect(await result).toEqual({ ok: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps waiting while a live daemon is still writing its log", async () => {
    vi.useFakeTimers();
    try {
      const fake = createFakeStore();
      const starting = makeStatus({ status: "starting", serverId: "", listen: null });
      let status = starting;
      let lines = 0;
      const service = new DaemonStartService({
        store: fake.store,
        startDesktopDaemon: async () => starting,
        getDesktopDaemonStatus: async () => status,
        getDesktopDaemonLogs: async () => ({ logPath: "daemon.log", contents: `${lines++}` }),
      });
      const result = service.start();
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(service.isRunning()).toBe(true);
      expect(service.getLastError()).toBeNull();
      status = makeStatus();
      await vi.advanceTimersByTimeAsync(1000);
      expect(await result).toEqual({ ok: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives up on a silent daemon, then recovers by itself once it is ready", async () => {
    vi.useFakeTimers();
    try {
      const fake = createFakeStore();
      const starting = makeStatus({ status: "starting", serverId: "", listen: null });
      let status = starting;
      const startDesktopDaemon = vi.fn(async () => starting);
      const service = new DaemonStartService({
        store: fake.store,
        startDesktopDaemon,
        getDesktopDaemonStatus: async () => status,
        getDesktopDaemonLogs: async () => ({ logPath: "daemon.log", contents: "same" }),
      });
      const result = service.start();
      await vi.advanceTimersByTimeAsync(4 * 60_000);
      expect(service.getLastError()).toBeNull();
      await vi.advanceTimersByTimeAsync(2 * 60_000);
      expect((await result).ok).toBe(false);
      expect(service.getLastError()).toContain("longer than expected");

      status = makeStatus();
      await vi.advanceTimersByTimeAsync(3000);
      expect(service.getLastError()).toBeNull();
      expect(fake.upserts).toHaveLength(1);
      expect(startDesktopDaemon).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the error for a daemon that has died", async () => {
    vi.useFakeTimers();
    try {
      const fake = createFakeStore();
      const stopped = makeStatus({ status: "stopped", serverId: "", listen: null, pid: null });
      const service = new DaemonStartService({
        store: fake.store,
        startDesktopDaemon: async () => stopped,
        getDesktopDaemonStatus: async () => stopped,
      });
      await service.start();
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(service.getLastError()).toBe("The local daemon stopped before startup completed.");
      expect(fake.upserts).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("upserts the connection on a successful daemon start", async () => {
    const fake = createFakeStore();
    const service = new DaemonStartService({
      store: fake.store,
      startDesktopDaemon: async () => makeStatus(),
    });

    const result = await service.start();

    expect(result).toEqual({ ok: true });
    expect(fake.upserts).toEqual([
      { listenAddress: "127.0.0.1:6767", serverId: "srv_desktop", hostname: "desktop" },
    ]);
    expect(service.getLastError()).toBeNull();
    expect(service.isRunning()).toBe(false);
  });

  it("reports lastError after a missing listen address and clears running state when done", async () => {
    const fake = createFakeStore();
    const service = new DaemonStartService({
      store: fake.store,
      startDesktopDaemon: async () => makeStatus({ listen: null }),
    });

    const result = await service.start();

    expect(result).toEqual({
      ok: false,
      error: "Desktop daemon did not return a listen address.",
    });
    expect(service.getLastError()).toBe("Desktop daemon did not return a listen address.");
    expect(service.isRunning()).toBe(false);
    expect(fake.upserts).toEqual([]);
  });

  it("reports lastError when the daemon does not return a server id", async () => {
    const fake = createFakeStore();
    const service = new DaemonStartService({
      store: fake.store,
      startDesktopDaemon: async () => makeStatus({ serverId: "" }),
    });

    const result = await service.start();

    expect(result).toEqual({ ok: false, error: "Desktop daemon did not return a server id." });
    expect(service.getLastError()).toBe("Desktop daemon did not return a server id.");
    expect(fake.upserts).toEqual([]);
  });

  it("reports lastError when the listen address is unsupported", async () => {
    const fake = createFakeStore();
    const service = new DaemonStartService({
      store: fake.store,
      startDesktopDaemon: async () => makeStatus({ listen: "???" }),
    });

    const result = await service.start();

    expect(result.ok).toBe(false);
    expect(service.getLastError()).toContain("unsupported listen address");
    expect(fake.upserts).toEqual([]);
  });

  it("reports lastError when the underlying start call throws", async () => {
    const fake = createFakeStore();
    const service = new DaemonStartService({
      store: fake.store,
      startDesktopDaemon: async () => {
        throw new Error("ipc broke");
      },
    });

    const result = await service.start();

    expect(result).toEqual({ ok: false, error: "ipc broke" });
    expect(service.getLastError()).toBe("ipc broke");
  });

  it("clears lastError on retry entry and reports null after subsequent success", async () => {
    const fake = createFakeStore();
    const startMock = vi
      .fn<() => Promise<DesktopDaemonStatus>>()
      .mockRejectedValueOnce(new Error("ipc broke"))
      .mockResolvedValueOnce(makeStatus());
    const service = new DaemonStartService({
      store: fake.store,
      startDesktopDaemon: () => startMock(),
    });

    const failure = await service.start();
    expect(failure.ok).toBe(false);
    expect(service.getLastError()).toBe("ipc broke");

    const success = await service.start();
    expect(success).toEqual({ ok: true });
    expect(service.getLastError()).toBeNull();
  });

  it("notifies subscribers when isRunning toggles between calls", async () => {
    const fake = createFakeStore();
    let resolveStart: ((value: DesktopDaemonStatus) => void) | undefined;
    const service = new DaemonStartService({
      store: fake.store,
      startDesktopDaemon: () =>
        new Promise<DesktopDaemonStatus>((resolve) => {
          resolveStart = resolve;
        }),
    });

    const runningSnapshots: boolean[] = [];
    service.subscribe(() => {
      runningSnapshots.push(service.isRunning());
    });

    const startPromise = service.start();
    expect(service.isRunning()).toBe(true);
    expect(runningSnapshots).toEqual([true]);

    resolveStart?.(makeStatus());
    await startPromise;

    expect(service.isRunning()).toBe(false);
    expect(runningSnapshots).toEqual([true, false]);
  });

  it("stays running while deciding whether the managed daemon should start", async () => {
    const fake = createFakeStore();
    let resolveCondition: ((value: boolean) => void) | undefined;
    let daemonStartCount = 0;
    const service = new DaemonStartService({
      store: fake.store,
      startDesktopDaemon: async () => {
        daemonStartCount += 1;
        return makeStatus();
      },
    });

    const startPromise = service.startIfEnabled({
      shouldStart: () =>
        new Promise<boolean>((resolve) => {
          resolveCondition = resolve;
        }),
    });

    expect(service.isRunning()).toBe(true);
    expect(daemonStartCount).toBe(0);

    resolveCondition?.(true);
    await startPromise;

    expect(service.isRunning()).toBe(false);
    expect(daemonStartCount).toBe(1);
  });

  it("finishes without starting the daemon when management is disabled", async () => {
    const fake = createFakeStore();
    let daemonStartCount = 0;
    const service = new DaemonStartService({
      store: fake.store,
      startDesktopDaemon: async () => {
        daemonStartCount += 1;
        return makeStatus();
      },
    });

    const result = await service.startIfEnabled({ shouldStart: false });

    expect(result).toEqual({ ok: true });
    expect(service.isRunning()).toBe(false);
    expect(daemonStartCount).toBe(0);
  });

  it("clears the error and notifies subscribers when retry begins", async () => {
    const fake = createFakeStore();
    const startMock = vi
      .fn<() => Promise<DesktopDaemonStatus>>()
      .mockRejectedValueOnce(new Error("ipc broke"))
      .mockResolvedValueOnce(makeStatus());
    const service = new DaemonStartService({
      store: fake.store,
      startDesktopDaemon: () => startMock(),
    });

    await service.start();
    expect(service.getLastError()).toBe("ipc broke");

    const errorSnapshots: Array<string | null> = [];
    service.subscribe(() => {
      errorSnapshots.push(service.getLastError());
    });

    await service.start();
    expect(errorSnapshots[0]).toBeNull();
    expect(service.getLastError()).toBeNull();
  });

  it("surfaces settings errors through the daemon startup state", async () => {
    const fake = createFakeStore();
    const service = new DaemonStartService({
      store: fake.store,
      startDesktopDaemon: async () => makeStatus(),
    });

    const result = await service.startIfEnabled({
      shouldStart: async () => {
        throw new Error("settings file unreadable");
      },
    });

    expect(result).toEqual({
      ok: false,
      error: "Failed to evaluate desktop daemon settings: settings file unreadable",
    });
    expect(service.getLastError()).toBe(
      "Failed to evaluate desktop daemon settings: settings file unreadable",
    );
    expect(service.isRunning()).toBe(false);
  });

  it("stops notifying after a subscriber unsubscribes", async () => {
    const fake = createFakeStore();
    let notifications = 0;
    const service = new DaemonStartService({
      store: fake.store,
      startDesktopDaemon: async () => makeStatus({ listen: null }),
    });
    const unsubscribe = service.subscribe(() => {
      notifications += 1;
    });

    await service.start();
    const countAfterFirst = notifications;
    expect(countAfterFirst).toBeGreaterThan(0);

    unsubscribe();
    await service.start();
    expect(notifications).toBe(countAfterFirst);
  });
});

describe("upsertDesktopDaemonConnection", () => {
  it.each([String.raw`\\.\pipe\amble-current`, "/tmp/amble-current.sock"])(
    "recovers a saved TCP-only host through the current local IPC %s",
    async (listen) => {
      const host = makeRelayOnlyHost("srv_desktop");
      const legacy = connectionFromListen("localhost:6777")!;
      host.connections = [legacy];
      host.preferredConnectionId = legacy.id;
      const before = structuredClone(host);
      const fake = createFakeStore([host]);

      expect(await upsertDesktopDaemonConnection(fake.store, makeStatus({ listen }))).toEqual({
        ok: true,
      });
      expect(fake.upserts).toEqual([
        { listenAddress: listen, serverId: host.serverId, hostname: "desktop" },
      ]);
      expect(host).toEqual(before);
    },
  );

  it.each([
    [String.raw`\\.\pipe\amble-old`, String.raw`\\.\pipe\amble-recovered`],
    ["/tmp/amble-old.sock", "/tmp/amble-recovered.sock"],
  ])("adopts changed local IPC %s without replacing saved host state", async (previous, listen) => {
    const host = makeRelayOnlyHost("srv_desktop");
    host.label = "My computer";
    const local = connectionFromListen(previous)!;
    host.connections.push(local);
    host.preferredConnectionId = local.id;
    const before = structuredClone(host);
    const fake = createFakeStore([host]);

    expect(await upsertDesktopDaemonConnection(fake.store, makeStatus({ listen }))).toEqual({
      ok: true,
    });
    expect(fake.upserts).toEqual([
      { listenAddress: listen, serverId: host.serverId, hostname: "desktop" },
    ]);
    expect(host).toEqual(before);
  });

  it("does not reinsert an unchanged local IPC connection", async () => {
    const listen = String.raw`\\.\pipe\amble-current`;
    const host = makeRelayOnlyHost("srv_desktop");
    host.connections.push(connectionFromListen(listen)!);
    const fake = createFakeStore([host]);
    expect(await upsertDesktopDaemonConnection(fake.store, makeStatus({ listen }))).toEqual({
      ok: true,
    });
    expect(fake.upserts).toEqual([]);
  });

  it("upserts a valid desktop daemon status", async () => {
    const fake = createFakeStore();

    const result = await upsertDesktopDaemonConnection(fake.store, makeStatus());

    expect(result).toEqual({ ok: true });
    expect(fake.upserts).toEqual([
      { listenAddress: "127.0.0.1:6767", serverId: "srv_desktop", hostname: "desktop" },
    ]);
  });

  it("adds and prefers the owner socket on an upgraded local daemon profile", async () => {
    const legacyDirectHost: HostProfile = {
      ...makeRelayOnlyHost("srv_desktop"),
      connections: [
        {
          id: "direct:127.0.0.1:6777",
          type: "directTcp",
          endpoint: "127.0.0.1:6777",
          useTls: false,
        },
      ],
      preferredConnectionId: "direct:127.0.0.1:6777",
    };
    const fake = createFakeStore([legacyDirectHost]);
    await upsertDesktopDaemonConnection(
      fake.store,
      makeStatus({ ownerEndpoint: "/tmp/owner.sock" }),
    );
    expect(fake.upserts).toEqual([
      {
        listenAddress: "/tmp/owner.sock",
        serverId: "srv_desktop",
        hostname: "desktop",
        prefer: true,
      },
    ]);
  });

  it("switches preference to the owner socket even if it was already saved as a non-preferred connection", async () => {
    const unpreferredOwnerHost: HostProfile = {
      ...makeRelayOnlyHost("srv_desktop"),
      connections: [
        {
          id: "direct:127.0.0.1:6777",
          type: "directTcp",
          endpoint: "127.0.0.1:6777",
          useTls: false,
        },
        {
          id: "socket:/tmp/owner.sock",
          type: "directSocket",
          path: "/tmp/owner.sock",
        },
      ],
      preferredConnectionId: "direct:127.0.0.1:6777",
    };
    const fake = createFakeStore([unpreferredOwnerHost]);
    await upsertDesktopDaemonConnection(
      fake.store,
      makeStatus({ ownerEndpoint: "/tmp/owner.sock" }),
    );
    expect(fake.upserts).toEqual([
      {
        listenAddress: "/tmp/owner.sock",
        serverId: "srv_desktop",
        hostname: "desktop",
        prefer: true,
      },
    ]);
  });

  it("skips upsert when the owner socket is already saved and preferred", async () => {
    const preferredOwnerHost: HostProfile = {
      ...makeRelayOnlyHost("srv_desktop"),
      connections: [
        {
          id: "socket:/tmp/owner.sock",
          type: "directSocket",
          path: "/tmp/owner.sock",
        },
      ],
      preferredConnectionId: "socket:/tmp/owner.sock",
    };
    const fake = createFakeStore([preferredOwnerHost]);
    await upsertDesktopDaemonConnection(
      fake.store,
      makeStatus({ ownerEndpoint: "/tmp/owner.sock" }),
    );
    expect(fake.upserts).toEqual([]);
  });
  it("does not add unmanaged TCP when its server id is already registered", async () => {
    const fake = createFakeStore([makeRelayOnlyHost("srv_desktop")]);

    const result = await upsertDesktopDaemonConnection(
      fake.store,
      makeStatus({ desktopManaged: false }),
    );

    expect(result).toEqual({ ok: true });
    expect(fake.upserts).toEqual([]);
  });

  it.each(["192.168.1.42:53123", "remote.example.test:53123"])(
    "does not automatically register an existing host's nonlocal TCP %s",
    async (listen) => {
      const fake = createFakeStore([makeRelayOnlyHost("srv_desktop")]);
      expect(await upsertDesktopDaemonConnection(fake.store, makeStatus({ listen }))).toEqual({
        ok: true,
      });
      expect(fake.upserts).toEqual([]);
    },
  );

  it.each(["localhost:52111", String.raw`\\.\pipe\amble-old`, "/tmp/amble-old.sock"])(
    "persists a managed loopback port change from %s through the real runtime without losing saved state",
    async (previous) => {
      const host = makeRelayOnlyHost("srv_desktop");
      host.label = "Chris PC";
      host.platform = "windows";
      host.appearance = { ...host.appearance, icon: "monitor", badgeDisplay: "icon" };
      host.password = "saved-local-credential";
      host.connections = [
        {
          id: "relay:wss:relay.example.com:443",
          type: "relay",
          relayEndpoint: "relay.example.com:443",
          useTls: true,
          daemonPublicKeyB64: "AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=",
        },
      ];
      const stale = connectionFromListen(previous)!;
      if (stale.type === "directTcp") stale.useTls = false;
      host.connections.push(stale);
      host.preferredConnectionId = stale.id;
      const before = structuredClone(host);
      const values = new Map([
        ["@amble:daemon-registry", JSON.stringify([host])],
        ["draft-fixture", "Keep my unsent text"],
      ]);
      const probe = vi.fn(async () => {
        throw new Error("offline fixture");
      });
      const store = new HostRuntimeStore({
        automaticConnections: false,
        storage: {
          getItem: async (key) => values.get(key) ?? null,
          setItem: async (key, value) => {
            values.set(key, value);
          },
          removeItem: async (key) => {
            values.delete(key);
          },
        },
        deps: {
          createClient: () => {
            throw new Error("offline fixture");
          },
          connectToDaemon: probe,
          getClientId: async () => "local-port-fixture",
        },
      });
      try {
        await store.boot();
        expect(
          await upsertDesktopDaemonConnection(store, makeStatus({ listen: "127.0.0.1:53123" })),
        ).toEqual({ ok: true });
        const persisted = JSON.parse(values.get("@amble:daemon-registry")!) as HostProfile[];
        expect(persisted).toHaveLength(1);
        expect(store.getHosts()).toEqual(persisted);
        expect(persisted[0]).toMatchObject({
          serverId: before.serverId,
          label: before.label,
          platform: before.platform,
          appearance: before.appearance,
          lifecycle: before.lifecycle,
          preferredConnectionId: before.preferredConnectionId,
          password: before.password,
          createdAt: before.createdAt,
        });
        expect(persisted[0].connections).toEqual([
          ...before.connections,
          connectionFromListen("127.0.0.1:53123"),
        ]);
        expect(values.get("draft-fixture")).toBe("Keep my unsent text");
        const write = vi.spyOn(store, "upsertConnectionFromListen");
        await upsertDesktopDaemonConnection(store, makeStatus({ listen: "127.0.0.1:53123" }));
        expect(write).not.toHaveBeenCalled();
      } finally {
        store.syncHosts([]);
      }
    },
  );

  it("keeps an already registered host without waiting for a listen address", async () => {
    const fake = createFakeStore([makeRelayOnlyHost("srv_desktop")]);

    const result = await upsertDesktopDaemonConnection(fake.store, makeStatus({ listen: null }));

    expect(result).toEqual({ ok: true });
    expect(fake.upserts).toEqual([]);
  });

  it("rejects a missing listen address without upserting", async () => {
    const fake = createFakeStore();

    const result = await upsertDesktopDaemonConnection(fake.store, makeStatus({ listen: null }));

    expect(result).toEqual({
      ok: false,
      error: "Desktop daemon did not return a listen address.",
    });
    expect(fake.upserts).toEqual([]);
  });

  it("rejects a missing server id without upserting", async () => {
    const fake = createFakeStore();

    const result = await upsertDesktopDaemonConnection(fake.store, makeStatus({ serverId: "" }));

    expect(result).toEqual({
      ok: false,
      error: "Desktop daemon did not return a server id.",
    });
    expect(fake.upserts).toEqual([]);
  });

  it("rejects an unsupported listen address without upserting", async () => {
    const fake = createFakeStore();

    const result = await upsertDesktopDaemonConnection(fake.store, makeStatus({ listen: "???" }));

    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain("unsupported listen address");
    expect(fake.upserts).toEqual([]);
  });
});
