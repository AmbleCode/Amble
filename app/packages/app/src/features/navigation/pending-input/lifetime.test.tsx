import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { AccountStatus } from "@/desktop/host";
import type { PendingPermission } from "@/types/shared";
import { PendingInputDraftLifetime } from "./lifetime";
import { getPendingInputModel, retirePendingInputModels } from "./model";

const fixture = vi.hoisted(() => ({
  raw: null as string | null,
  read: null as (() => Promise<string | null>) | null,
  write: null as ((value: string) => Promise<void>) | null,
  status: { phase: "connected", userId: "account-a" } as Pick<AccountStatus, "phase" | "userId">,
  request: vi.fn(),
  handshake: vi.fn(),
  sessions: {} as Record<string, Record<string, unknown>>,
  hosts: [
    {
      serverId: "host",
      createdAt: 1,
      connections: [{ type: "relay", daemonPublicKeyB64: "key-a" }],
    },
  ],
  snapshot: {} as Record<string, unknown>,
  current: true,
  loaded: true,
  visible: true,
  sessionListeners: new Set<() => void>(),
  runtimeListeners: new Set<() => void>(),
  hostListeners: new Set<() => void>(),
  accountListeners: new Set<(reason: "initial-discovery" | "retirement") => void>(),
}));
vi.mock("@/utils/app-visibility", () => ({ getIsAppActivelyVisible: () => fixture.visible }));

function subscribe(set: Set<() => void>, listener: () => void) {
  set.add(listener);
  return () => {
    set.delete(listener);
  };
}
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => (fixture.read ? await fixture.read() : fixture.raw),
    setItem: async (_key: string, value: string) => {
      await fixture.write?.(value);
      fixture.raw = value;
    },
    removeItem: async () => {
      fixture.raw = null;
    },
  },
}));
vi.mock("@/features/account-billing/account/session", () => ({
  getAccountBridge: () => ({ request: fixture.request }),
  subscribeAccountSession: (listener: (reason: "initial-discovery" | "retirement") => void) => {
    fixture.accountListeners.add(listener);
    return () => {
      fixture.accountListeners.delete(listener);
    };
  },
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getHosts: () => fixture.hosts,
    isHostRegistryLoaded: () => fixture.loaded,
    getSnapshot: () => fixture.snapshot,
    hasCurrentAgentSnapshot: () => fixture.current,
    subscribe: (_server: string, listener: () => void) =>
      subscribe(fixture.runtimeListeners, listener),
    subscribeHostList: (listener: () => void) => subscribe(fixture.hostListeners, listener),
  }),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: {
    getState: () => ({ sessions: fixture.sessions }),
    subscribe: (listener: () => void) => subscribe(fixture.sessionListeners, listener),
  },
}));

const permission: PendingPermission = {
  key: "agent:request",
  agentId: "agent",
  request: {
    id: "request",
    provider: "claude",
    kind: "question",
    name: "AskUserQuestion",
    input: { questions: [{ header: "Approach", question: "Describe the approach", options: [] }] },
  },
};
let root: Root | null = null;
let dom: JSDOM;
let client: DaemonClient;

async function notify(listeners = fixture.sessionListeners) {
  await act(async () => {
    for (const listener of listeners) listener();
  });
}
async function accountEvent(reason: "initial-discovery" | "retirement" = "retirement") {
  await act(async () => {
    for (const listener of fixture.accountListeners) listener(reason);
  });
}
async function mount() {
  root = createRoot(dom.window.document.getElementById("root")!);
  await act(async () =>
    root!.render(<PendingInputDraftLifetime serverId="host" client={client} />),
  );
}
async function unmount() {
  await act(async () => root?.unmount());
  root = null;
}
async function checkpointAndRestart() {
  await mount();
  getPendingInputModel("host", permission).update({ otherTexts: { 0: "Unsent on the phone" } });
  await notify();
  await vi.waitFor(() => expect(fixture.raw).toContain("Unsent on the phone"));
  await unmount();
  retirePendingInputModels();
}

beforeEach(() => {
  dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.raw = null;
  fixture.read = null;
  fixture.write = null;
  fixture.status = { phase: "connected", userId: "account-a" };
  fixture.request.mockReset().mockImplementation(async () => fixture.status);
  fixture.handshake.mockReset().mockReturnValue({
    serverId: "host",
    permissions: { role: "developer" },
    authenticatedLanOffer: { daemonPublicKeyB64: "pin-a" },
  });
  client = {
    isConnected: true,
    getLastServerInfoMessage: fixture.handshake,
  } as unknown as DaemonClient;
  fixture.hosts = [
    {
      serverId: "host",
      createdAt: 1,
      connections: [{ type: "relay", daemonPublicKeyB64: "key-a" }],
    },
  ];
  fixture.sessions = {
    host: {
      client,
      clientGeneration: 1,
      hasHydratedAgents: true,
      serverInfo: { serverId: "host" },
      pendingPermissions: new Map([[permission.key, permission]]),
    },
  };
  fixture.snapshot = {
    client,
    clientGeneration: 1,
    connectionEpoch: 1,
    connectionStatus: "online",
  };
  fixture.current = true;
  fixture.loaded = true;
  fixture.visible = true;
});

afterEach(async () => {
  await unmount();
  retirePendingInputModels();
  expect(
    fixture.sessionListeners.size +
      fixture.runtimeListeners.size +
      fixture.hostListeners.size +
      fixture.accountListeners.size,
  ).toBe(0);
  dom.window.close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("restores after a process-style model reset only when the new connection has a current canonical directory", async () => {
  await checkpointAndRestart();
  fixture.snapshot = { ...fixture.snapshot, clientGeneration: 2, connectionEpoch: 2 };
  fixture.sessions.host = { ...fixture.sessions.host, clientGeneration: 2 };
  // Deliberately retain hasHydratedAgents/serverInfo/pendingPermissions, as the session owner does.
  fixture.current = false;
  await mount();
  const model = getPendingInputModel("host", permission);
  expect(model.getState().otherTexts).toEqual({});
  fixture.current = true;
  await notify(fixture.runtimeListeners);
  expect(model.getState().otherTexts).toEqual({ 0: "Unsent on the phone" });
  expect(model.getState().response).toBe("idle");
});

test("an offline cached empty list cannot retire a draft, but a hydrated empty list retires invisible requests", async () => {
  await checkpointAndRestart();
  fixture.current = false;
  fixture.sessions.host = { ...fixture.sessions.host, pendingPermissions: new Map() };
  await mount();
  expect(fixture.raw).toContain("Unsent on the phone");
  fixture.current = true;
  await notify(fixture.runtimeListeners);
  await vi.waitFor(() => expect(fixture.raw).not.toContain("Unsent on the phone"));
});

test.each(["relay-key", "authenticated-pin", "host-removed"])(
  "retires mounted and durable answers on %s changes",
  async (change) => {
    await checkpointAndRestart();
    await mount();
    const old = getPendingInputModel("host", permission);
    expect(old.getState().otherTexts[0]).toBe("Unsent on the phone");
    if (change === "relay-key")
      fixture.hosts = [
        { ...fixture.hosts[0], connections: [{ type: "relay", daemonPublicKeyB64: "key-b" }] },
      ];
    else if (change === "authenticated-pin") {
      fixture.handshake.mockReturnValue({
        serverId: "host",
        authenticatedLanOffer: { daemonPublicKeyB64: "pin-b" },
      });
      fixture.snapshot = { ...fixture.snapshot, connectionEpoch: 2 };
    } else fixture.hosts = [];
    await notify(fixture.hostListeners);
    expect(old.getState().otherTexts).toEqual({});
    expect(getPendingInputModel("host", permission)).not.toBe(old);
    await vi.waitFor(() => expect(fixture.raw).not.toContain("Unsent on the phone"));
  },
);

test.each(["signed-out", "connected"] as const)(
  "clears mounted answers on %s account retirement without adopting another account's draft",
  async (phase) => {
    await checkpointAndRestart();
    await mount();
    const old = getPendingInputModel("host", permission);
    fixture.status = { phase, userId: phase === "connected" ? "account-b" : null };
    await accountEvent();
    expect(old.getState().otherTexts).toEqual({});
    expect(getPendingInputModel("host", permission).getState().otherTexts).toEqual({});
    await vi.waitFor(() => expect(fixture.raw).not.toContain("Unsent on the phone"));
  },
);

test.each(["signing-in", "unavailable", "connected"] as const)(
  "does not treat incomplete %s account status as local signed-out scope",
  async (phase) => {
    await checkpointAndRestart();
    fixture.status = { phase, userId: null };
    await mount();
    expect(getPendingInputModel("host", permission).getState().otherTexts).toEqual({});
    expect(fixture.raw).toContain("Unsent on the phone");
  },
);

test("does not serialize or hash request content for unrelated stream token notifications", async () => {
  await mount();
  const calls = fixture.handshake.mock.calls.length;
  for (let token = 0; token < 30; token++) await notify();
  expect(fixture.handshake).toHaveBeenCalledTimes(calls);
});

test("a first empty registry after a storage failure does not retire unknown saved hosts", async () => {
  await checkpointAndRestart();
  fixture.hosts = [];
  fixture.loaded = true;
  await mount();
  expect(fixture.raw).toContain("Unsent on the phone");
  await unmount();
  expect(fixture.raw).toContain("Unsent on the phone");
});

test("an observed host removal retires its answer with no visible card or permission list", async () => {
  await checkpointAndRestart();
  fixture.current = false;
  fixture.sessions.host = { ...fixture.sessions.host, pendingPermissions: new Map() };
  await mount();
  expect(fixture.raw).toContain("Unsent on the phone");
  fixture.hosts = [];
  await notify(fixture.hostListeners);
  await vi.waitFor(() => expect(fixture.raw).not.toContain("Unsent on the phone"));
});

test("disposing a lifetime retires late disk and account hydration without leaving listeners", async () => {
  await checkpointAndRestart();
  let complete!: (raw: string | null) => void;
  const stale = fixture.raw;
  fixture.read = () =>
    new Promise((resolve) => {
      complete = resolve;
    });
  await mount();
  const abandoned = getPendingInputModel("host", permission);
  await unmount();
  complete(stale);
  await act(async () => {});
  expect(abandoned.getState().otherTexts).toEqual({});
  fixture.read = null;
  let accountComplete!: (status: Pick<AccountStatus, "phase" | "userId">) => void;
  fixture.request.mockImplementation(
    () =>
      new Promise((resolve) => {
        accountComplete = resolve;
      }),
  );
  await mount();
  await unmount();
  accountComplete({ phase: "connected", userId: "account-a" });
  await act(async () => {});
  expect(abandoned.getState().otherTexts).toEqual({});
});

test("a new lifetime waits for an admitted old checkpoint before reading recovery data", async () => {
  await mount();
  let release!: () => void;
  let started = false;
  fixture.write = async (value) => {
    if (!value.includes("Last edit before teardown")) return;
    started = true;
    await new Promise<void>((resolve) => {
      release = resolve;
    });
  };
  getPendingInputModel("host", permission).update({
    otherTexts: { 0: "Last edit before teardown" },
  });
  await vi.waitFor(() => expect(started).toBe(true));
  await unmount();
  retirePendingInputModels();
  await mount();
  const recovered = getPendingInputModel("host", permission);
  expect(recovered.getState().otherTexts).toEqual({});
  fixture.write = null;
  await act(async () => release());
  await vi.waitFor(() =>
    expect(recovered.getState().otherTexts[0]).toBe("Last edit before teardown"),
  );
});

test("an earlier account status cannot restore after a newer account retirement", async () => {
  await checkpointAndRestart();
  let oldRead!: (status: Pick<AccountStatus, "phase" | "userId">) => void;
  fixture.request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        oldRead = resolve;
      }),
  );
  await mount();
  fixture.status = { phase: "connected", userId: "account-b" };
  await accountEvent();
  await act(async () => oldRead({ phase: "connected", userId: "account-a" }));
  expect(getPendingInputModel("host", permission).getState().otherTexts).toEqual({});
  await vi.waitFor(() => expect(fixture.raw).not.toContain("Unsent on the phone"));
});

test.each(["failure", "unavailable"])(
  "recovers a transient account %s to the same account without replay",
  async (mode) => {
    await checkpointAndRestart();
    vi.useFakeTimers();
    fixture.request.mockClear();
    if (mode === "failure")
      fixture.request.mockRejectedValueOnce(new Error("temporary IPC failure"));
    else fixture.request.mockResolvedValueOnce({ phase: "unavailable", userId: null });
    await mount();
    const model = getPendingInputModel("host", permission);
    expect(model.getState().otherTexts).toEqual({});
    for (let token = 0; token < 20; token++) await notify();
    expect(fixture.request).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTimeAsync(1_000));
    expect(fixture.request).toHaveBeenCalledTimes(2);
    expect(model.getState()).toMatchObject({
      otherTexts: { 0: "Unsent on the phone" },
      response: "idle",
    });
    model.update({ otherTexts: { 0: "Recovered and edited" } });
    await notify();
    expect(fixture.raw).toContain("Recovered and edited");
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(fixture.request).toHaveBeenCalledTimes(2);
  },
);

test("bounds failed account retries and cancels them on disposal", async () => {
  vi.useFakeTimers();
  fixture.request.mockRejectedValue(new Error("offline"));
  await mount();
  await act(async () => vi.advanceTimersByTimeAsync(60_000));
  expect(fixture.request).toHaveBeenCalledTimes(6);
  for (let token = 0; token < 20; token++) await notify();
  await act(async () => vi.advanceTimersByTimeAsync(60_000));
  expect(fixture.request).toHaveBeenCalledTimes(8);
  await unmount();
  await act(async () => vi.advanceTimersByTimeAsync(60_000));
  expect(fixture.request).toHaveBeenCalledTimes(8);
});

test("foreground resumes a failed lookup and account retirement cancels its scheduled retry", async () => {
  await checkpointAndRestart();
  vi.useFakeTimers();
  fixture.visible = false;
  fixture.request.mockClear().mockRejectedValueOnce(new Error("temporarily unavailable"));
  await mount();
  await act(async () => vi.advanceTimersByTimeAsync(30_000));
  expect(fixture.request).toHaveBeenCalledTimes(1);
  fixture.visible = true;
  await act(async () => window.dispatchEvent(new dom.window.Event("focus")));
  fixture.status = { phase: "connected", userId: "account-b" };
  await accountEvent();
  expect(fixture.request).toHaveBeenCalledTimes(2);
  await act(async () => vi.advanceTimersByTimeAsync(60_000));
  expect(fixture.request).toHaveBeenCalledTimes(2);
  expect(getPendingInputModel("host", permission).getState().otherTexts).toEqual({});
  expect(fixture.raw).not.toContain("Unsent on the phone");
});

test("recovers after a provider backoff longer than sixty seconds without a host/account event", async () => {
  await checkpointAndRestart();
  vi.useFakeTimers();
  const outageStarted = Date.now();
  fixture.request.mockClear().mockImplementation(async () => {
    if (Date.now() < outageStarted + 75_000) throw new Error("background refresh backoff");
    return fixture.status;
  });
  await mount();
  await act(async () => vi.advanceTimersByTimeAsync(95_000));
  expect(fixture.request).toHaveBeenCalledTimes(8);
  expect(getPendingInputModel("host", permission).getState()).toMatchObject({
    otherTexts: { 0: "Unsent on the phone" },
    response: "idle",
  });
  await act(async () => vi.advanceTimersByTimeAsync(120_000));
  expect(fixture.request).toHaveBeenCalledTimes(8);
});

test("a remount drains both old checkpoints before entering the shared Web Lock", async () => {
  let tail = Promise.resolve();
  const request = vi.fn((_name: string, work: () => Promise<void>) => {
    const result = tail.then(work);
    tail = result.catch(() => {});
    return result;
  });
  vi.stubGlobal("navigator", { locks: { request } });
  await mount();
  await tail;
  let release!: () => void;
  let firstWriteStarted = false;
  fixture.write = async (value) => {
    if (!value.includes("First checkpoint")) return;
    firstWriteStarted = true;
    await new Promise<void>((resolve) => {
      release = resolve;
    });
  };
  const original = getPendingInputModel("host", permission);
  original.update({ otherTexts: { 0: "First checkpoint" } });
  await vi.waitFor(() => expect(firstWriteStarted).toBe(true));
  original.update({ otherTexts: { 0: "Second checkpoint before remount" } });
  await unmount();
  retirePendingInputModels();
  await mount();
  const recovered = getPendingInputModel("host", permission);
  expect(recovered.getState().otherTexts).toEqual({});
  fixture.write = null;
  await act(async () => release());
  await vi.waitFor(() =>
    expect(recovered.getState().otherTexts[0]).toBe("Second checkpoint before remount"),
  );
  expect(fixture.raw).toContain("Second checkpoint before remount");
  expect(recovered.getState().response).toBe("idle");
});
