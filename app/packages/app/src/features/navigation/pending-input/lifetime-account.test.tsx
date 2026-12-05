import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { AccountStatus } from "@/desktop/host";
import type { AccountSignInBridge } from "@/features/account-billing/account/sign-in";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { PendingPermission } from "@/types/shared";

const fixture = vi.hoisted(() => ({
  raw: null as string | null,
  read: null as (() => Promise<string | null>) | null,
  request: vi.fn(),
  bridge: undefined as AccountSignInBridge | undefined,
  subscribe:
    (_listener: (reason: "initial-discovery" | "retirement") => void): (() => void) =>
    () => {},
  sessions: {} as Record<string, Record<string, unknown>>,
  snapshot: {} as Record<string, unknown>,
  listeners: new Set<() => void>(),
}));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => ({ account: { request: fixture.request } }),
  isElectronRuntime: () => true,
  isElectronRuntimeMac: () => false,
}));
vi.mock("@/constants/platform", () => ({ isWeb: true, isNative: false }));
vi.mock("react-native", () => ({ AppState: { currentState: "active" } }));
vi.mock("@/utils/app-visibility", () => ({ getIsAppActivelyVisible: () => true }));
vi.mock("@/features/host-presence/host-wake/runtime/index", () => ({
  clearHostWakeGrants: vi.fn(),
  rearmHostWakeSync: vi.fn(),
}));
vi.mock("@/features/account-billing/account/pairing-lifecycle", () => ({
  clearAccountPairings: async () => {},
}));
// Use the REAL Electron request fence/status observer and REAL public event owner.
// The platform adapter selects runtime.electron in an Electron renderer.
vi.mock("@/features/account-billing/account/session", () => ({
  getAccountBridge: () => fixture.bridge,
  subscribeAccountSession: (listener: (reason: "initial-discovery" | "retirement") => void) =>
    fixture.subscribe(listener),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => (fixture.read ? await fixture.read() : fixture.raw),
    setItem: async (_key: string, value: string) => {
      fixture.raw = value;
    },
    removeItem: async () => {
      fixture.raw = null;
    },
  },
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getHosts: () => [
      {
        serverId: "host",
        createdAt: 1,
        connections: [{ type: "relay", daemonPublicKeyB64: "key-a" }],
      },
    ],
    getSnapshot: () => fixture.snapshot,
    isHostRegistryLoaded: () => true,
    hasCurrentAgentSnapshot: () => true,
    subscribe: (_server: string, listener: () => void) => {
      fixture.listeners.add(listener);
      return () => {
        fixture.listeners.delete(listener);
      };
    },
    subscribeHostList: () => () => {},
  }),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: {
    getState: () => ({ sessions: fixture.sessions }),
    subscribe: () => () => {},
  },
}));

const permission: PendingPermission = {
  key: "agent:question",
  agentId: "agent",
  request: {
    id: "question",
    provider: "claude",
    kind: "question",
    name: "AskUserQuestion",
    input: {
      questions: [{ header: "Approach", question: "How should the app work?", options: [] }],
    },
  },
};
const connected: AccountStatus = {
  phase: "connected",
  userId: "account-a",
  email: null,
  code: null,
  message: "Signed in",
};
const signedOut: AccountStatus = { ...connected, phase: "signed-out", userId: null };
let dom: JSDOM;
let root: Root | null = null;
let client: DaemonClient;

beforeEach(async () => {
  vi.resetModules();
  fixture.raw = null;
  fixture.read = null;
  fixture.request.mockReset().mockResolvedValue(connected);
  fixture.bridge = (
    await import("@/features/account-billing/account/runtime.electron")
  ).getAccountBridge();
  fixture.subscribe = (
    await import("@/features/account-billing/account/session-events")
  ).subscribeAccountSession;
  dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  client = {
    isConnected: true,
    getLastServerInfoMessage: () => ({ serverId: "host", permissions: { role: "developer" } }),
  } as unknown as DaemonClient;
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
  const { createPendingDraftPersistence, pendingDraftHash } = await import("./drafts/persistence");
  const { createPendingInputModel } = await import("./model");
  const storage = {
    getItem: async () => fixture.raw,
    setItem: async (_key: string, value: string) => {
      fixture.raw = value;
    },
    removeItem: async () => {
      fixture.raw = null;
    },
  };
  const persistence = createPendingDraftPersistence(storage);
  const model = createPendingInputModel();
  const scope = pendingDraftHash(
    JSON.stringify(["account-a", 1, ["key-a"], null, null, { role: "developer" }]),
  );
  persistence.reconcile("host", scope, [{ serverId: "host", scope, permission, model }]);
  await persistence.ready;
  model.update({ otherTexts: { 0: "Saved before process termination" } });
  await persistence.flush();
  await persistence.dispose();
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  expect(fixture.listeners.size).toBe(0);
  dom.window.close();
  vi.unstubAllGlobals();
});

async function mount() {
  const { PendingInputDraftLifetime } = await import("./lifetime");
  root = createRoot(dom.window.document.getElementById("root")!);
  await act(async () =>
    root!.render(<PendingInputDraftLifetime serverId="host" client={client} />),
  );
}

test.each(["before-reply", "after-reply"])(
  "cold real account discovery %s preserves the same account's saved answer",
  async (order) => {
    const { subscribeAccountSession, notifyAccountSession } =
      await import("@/features/account-billing/account/session-events");
    const events: string[] = [];
    const unsubscribe = subscribeAccountSession((reason) => events.push(reason));
    await mount();
    expect(events).toContain("initial-discovery");
    if (order === "after-reply") await act(async () => notifyAccountSession("initial-discovery"));
    const { getPendingInputModel } = await import("./model");
    await vi.waitFor(() =>
      expect(getPendingInputModel("host", permission).getState().otherTexts[0]).toBe(
        "Saved before process termination",
      ),
    );
    expect(getPendingInputModel("host", permission).getState().response).toBe("idle");
    expect(fixture.raw).toContain("Saved before process termination");
    unsubscribe();
  },
);

test("real explicit signout during cold status/disk hydration clears before late account A data arrives", async () => {
  const disk = fixture.raw;
  let finishDisk!: (value: string | null) => void;
  let finishStatus!: (value: AccountStatus) => void;
  fixture.read = () =>
    new Promise((resolve) => {
      finishDisk = resolve;
    });
  fixture.request
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishStatus = resolve;
        }),
    )
    .mockResolvedValue(signedOut);
  await mount();
  const { getAccountBridge } = await import("@/features/account-billing/account/runtime.electron");
  await act(async () => {
    await getAccountBridge()!.request({ action: "signOut" });
  });
  fixture.read = null;
  await act(async () => {
    finishStatus(connected);
    finishDisk(disk);
  });
  const { getPendingInputModel } = await import("./model");
  expect(getPendingInputModel("host", permission).getState().otherTexts).toEqual({});
  await vi.waitFor(() => expect(fixture.raw).not.toContain("Saved before process termination"));
});

test("real account replacement after cold discovery retires a pending disk read", async () => {
  const disk = fixture.raw;
  let finishDisk!: (value: string | null) => void;
  fixture.read = () =>
    new Promise((resolve) => {
      finishDisk = resolve;
    });
  await mount();
  const { getAccountBridge } = await import("@/features/account-billing/account/runtime.electron");
  fixture.request.mockResolvedValue({ ...connected, userId: "account-b" });
  await act(async () => {
    await getAccountBridge()!.request({ action: "status" });
  });
  fixture.read = null;
  await act(async () => finishDisk(disk));
  const { getPendingInputModel } = await import("./model");
  expect(getPendingInputModel("host", permission).getState().otherTexts).toEqual({});
  await vi.waitFor(() => expect(fixture.raw).not.toContain("Saved before process termination"));
});
