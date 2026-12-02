import { beforeEach, expect, test, vi } from "vitest";
import type { HostRuntimeStore } from "@/runtime/host-runtime";
import type { HostConnection } from "@/types/host-connection";
type StoreOptions = NonNullable<ConstructorParameters<typeof HostRuntimeStore>[0]>;
interface TestClient {
  connect: ReturnType<typeof vi.fn<() => Promise<void>>>;
  close: ReturnType<typeof vi.fn<() => Promise<void>>>;
}
interface TestStore {
  options: StoreOptions;
  closeClientSessions: ReturnType<typeof vi.fn<() => Promise<void>>>;
  probeAndUpsertConnection: ReturnType<
    typeof vi.fn<(input: { connection: HostConnection }) => Promise<{ serverId: string }>>
  >;
}
const fixtures = vi.hoisted(() => ({
  stores: [] as TestStore[],
  clients: [] as TestClient[],
  previewDispose: vi.fn(),
  installDispose: vi.fn(),
}));
vi.mock("@/runtime/host-runtime", () => ({
  installHostRuntimeStore: vi.fn(),
  HostRuntimeStore: class {
    options: StoreOptions;
    boot = vi.fn(async () => {});
    closeClientSessions = vi.fn(async () => {});
    setAppVisible = vi.fn();
    getClient = vi.fn(() => ({ isConnected: true }));
    probeAndUpsertConnection = vi.fn(async (_input: { connection: HostConnection }) => ({
      serverId: "server-a",
    }));
    constructor(options: StoreOptions) {
      this.options = options;
      fixtures.stores.push(this);
    }
  },
}));
vi.mock("@getpaseo/client/internal/daemon-client", () => ({
  DaemonClient: class {
    connect = vi.fn(async () => {});
    close = vi.fn(async () => {});
    getLastServerInfoMessage = () => ({ serverId: "server-a" });
    constructor() {
      fixtures.clients.push(this);
    }
  },
}));
vi.mock("@/utils/app-version", () => ({ resolveAppVersion: () => "0.1.6" }));
vi.mock("../capabilities", () => ({
  createStudioPreviewClient: () => ({ dispose: fixtures.previewDispose }),
}));
vi.mock("@/features/app-development/app-preview", () => ({
  installStudioPreviewBridge: () => fixtures.installDispose,
}));
import { createStudioComposition } from "./index";
import type { StudioBoot } from "../browser-boot";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function setup(restoring = false) {
  const listeners = new Set<(raw: unknown) => void>();
  const boot: StudioBoot = {
    initial: {
      channel: "lyre.studio",
      version: 1,
      sessionId: "panel",
      kind: "initialize",
      route: "/open-project",
      visible: true,
      theme: "dark",
      ...(restoring
        ? { transport: { sessionId: "panel", channelId: "channel-0", generation: 0 } }
        : {}),
    },
    api: { getState: () => undefined, setState: () => {}, postMessage: vi.fn() },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    createTransport: vi.fn(() => ({
      url: "ws://opaque",
      transportFactory: () => {
        throw new Error("unused fixture channel");
      },
    })),
    dispose: vi.fn(),
    isDisposed: () => false,
  };
  const subject = createStudioComposition(boot);
  const send = (kind: string, generation?: number) => {
    const channelId = `channel-${generation}`;
    for (const listener of listeners)
      listener({
        channel: "lyre.studio.host",
        version: 1,
        sessionId: "panel",
        kind,
        transport: { sessionId: "panel", channelId, generation },
        connection: { id: channelId, type: "directTcp", endpoint: "host.test:1234", useTls: true },
      });
  };
  return { subject, boot, send, store: fixtures.stores.at(-1)! };
}
beforeEach(() => {
  vi.clearAllMocks();
  fixtures.stores.length = 0;
  fixtures.clients.length = 0;
});

test("restoring stays pending until the matching epoch has registered the authenticated host", async () => {
  const { subject, send, store } = setup(true);
  expect(subject.getConnectionState()).toBe("connecting");
  const probe = deferred<{ serverId: string }>();
  store.probeAndUpsertConnection.mockReturnValueOnce(probe.promise);
  send("configure", 1);
  await vi.waitFor(() => expect(store.probeAndUpsertConnection).toHaveBeenCalledOnce());
  expect(subject.getConnectionState()).toBe("connecting");
  probe.resolve({ serverId: "server-a" });
  await vi.waitFor(() => expect(subject.getConnectionState()).toBe("connected"));
  subject.dispose();
});
test("a disconnected or failed epoch cannot release a stale restored host route", async () => {
  const { subject, send, store } = setup(true);
  const probe = deferred<{ serverId: string }>();
  store.probeAndUpsertConnection.mockReturnValueOnce(probe.promise);
  send("configure", 1);
  await vi.waitFor(() => expect(store.probeAndUpsertConnection).toHaveBeenCalledOnce());
  send("disconnect");
  probe.resolve({ serverId: "server-a" });
  await Promise.resolve();
  expect(subject.getConnectionState()).toBe("disconnected");
  store.probeAndUpsertConnection.mockRejectedValueOnce(new Error("denied"));
  send("configure", 2);
  await vi.waitFor(() => expect(subject.getConnectionState()).toBe("failed"));
  expect(subject.getError()).toContain("AMBLE_STUDIO_CONNECT_FAILED");
  subject.dispose();
});

test("Studio boot preserves explicit connection, generation fences, and owned disposal", async () => {
  const { subject, send, store, boot } = setup();
  expect(store.options.automaticConnections).toBe(false);
  expect(store.probeAndUpsertConnection).not.toHaveBeenCalled();
  send("configure", 1);
  await vi.waitFor(() => expect(store.probeAndUpsertConnection).toHaveBeenCalledOnce());
  expect(boot.createTransport).toHaveBeenCalledOnce();
  send("configure", 1);
  send("configure", 0);
  await Promise.resolve();
  expect(boot.createTransport).toHaveBeenCalledOnce();
  send("disconnect");
  await vi.waitFor(() => expect(fixtures.previewDispose).toHaveBeenCalledOnce());
  await vi.waitFor(() => expect(store.closeClientSessions).toHaveBeenCalledTimes(2));
  subject.dispose();
  subject.dispose();
  await vi.waitFor(() => expect(store.closeClientSessions).toHaveBeenCalledTimes(3));
  expect(boot.dispose).toHaveBeenCalledOnce();
});

test("a superseded queued selection cannot adopt a client for the previous computer", async () => {
  const { subject, send, store, boot } = setup();
  const gate = deferred<void>();
  store.closeClientSessions.mockImplementationOnce(() => gate.promise);
  send("configure", 1);
  await Promise.resolve();
  send("configure", 2);
  gate.resolve();
  await vi.waitFor(() => expect(store.probeAndUpsertConnection).toHaveBeenCalledOnce());
  expect(boot.createTransport).toHaveBeenCalledWith({
    sessionId: "panel",
    channelId: "channel-2",
    generation: 2,
  });
  subject.dispose();
});

test("the actual injected probe closes a late client after selection retires", async () => {
  const { subject, send, store } = setup();
  send("configure", 1);
  await vi.waitFor(() => expect(store.probeAndUpsertConnection).toHaveBeenCalledOnce());
  fixtures.clients.length = 0;
  const request = store.options.controllerClientAdapters!.connectToDaemon!({
    host: {
      serverId: "server-a",
      label: "Fixture",
      appearance: { color: "none", badgeDisplay: null },
      lifecycle: {},
      connections: [],
      preferredConnectionId: null,
      createdAt: "2026-10-06T00:00:00.000Z",
      updatedAt: "2026-10-06T00:00:00.000Z",
    },
    connection: { id: "channel-1", type: "directTcp", endpoint: "host.test:1234", useTls: true },
  });
  const client = fixtures.clients[0];
  // Pause the already created client before its awaited connect settles.
  // Its first microtask is still pending when the selected channel is retired.
  send("disconnect");
  await expect(request).rejects.toThrow("AMBLE_STUDIO_STALE_CONNECTION");
  expect(client.close).toHaveBeenCalledOnce();
  subject.dispose();
});
