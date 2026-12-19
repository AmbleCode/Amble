// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { DEFAULT_NOTIFICATION_PREFERENCES } from "@getpaseo/protocol/notification-preferences";
import { APP_SETTINGS_QUERY_KEY } from "@/hooks/use-settings/storage";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { revokeSubscription, startSubscription } from "./subscriptions";
import { useNotificationPreferences } from "@/features/navigation/notifications/state";
import { useAppBadgeStore } from "@/features/navigation/app-badge/store";
import { saveNotificationSound } from "@/features/navigation/notifications/sound/choice";

const fixture = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  permission: vi.fn(async () => ({ status: "granted", canAskAgain: true })),
  token: vi.fn(async () => ({ data: "ExponentPushToken[phone]" })),
  tokenListeners: new Set<() => void>(),
  save: vi.fn(async () => {}),
  failedWrites: new Set<string>(),
  failedRemovals: new Set<string>(),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => fixture.storage.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      if (fixture.failedWrites.delete(key)) throw new Error("storage write unavailable");
      await fixture.save();
      fixture.storage.set(key, value);
    },
    removeItem: async (key: string) => {
      if (fixture.failedRemovals.delete(key)) throw new Error("storage removal unavailable");
      fixture.storage.delete(key);
    },
  },
}));
vi.mock("expo-constants", () => ({ default: { easConfig: { projectId: "project" } } }));
vi.mock("expo-notifications", () => ({
  PermissionStatus: { GRANTED: "granted" },
  getPermissionsAsync: fixture.permission,
  requestPermissionsAsync: vi.fn(),
  getExpoPushTokenAsync: fixture.token,
  addPushTokenListener: (callback: () => void) => {
    fixture.tokenListeners.add(callback);
    return { remove: () => fixture.tokenListeners.delete(callback) };
  },
}));
let stop: (() => void) | undefined;
const subscriptions: Array<() => void> = [];
beforeEach(async () => {
  await vi.waitFor(() => expect(useNotificationPreferences.persist.hasHydrated()).toBe(true));
  useNotificationPreferences.setState({ mode: "all", workspaceMutes: {} });
  fixture.storage.clear();
  fixture.failedWrites.clear();
  fixture.failedRemovals.clear();
  fixture.permission.mockReset();
  fixture.permission.mockResolvedValue({ status: "granted", canAskAgain: true });
  fixture.save.mockReset();
  fixture.save.mockResolvedValue();
  fixture.token.mockReset();
  fixture.token.mockResolvedValue({ data: "ExponentPushToken[phone]" });
});
afterEach(() => {
  for (const dispose of subscriptions.splice(0)) dispose();
  stop = undefined;
  expect(fixture.tokenListeners.size).toBe(0);
  if (vi.isFakeTimers()) {
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  }
});

test("a native token rotation installs the replacement before retiring the old token", async () => {
  const { client } = host();
  await vi.waitFor(() => expect(client.registerPushToken).toHaveBeenCalled());
  fixture.token.mockResolvedValueOnce({ data: "ExponentPushToken[rotated]" });
  fixture.tokenListeners.forEach((listener) => listener());
  await vi.waitFor(() =>
    expect(client.unregisterPushToken).toHaveBeenCalledWith("ExponentPushToken[phone]"),
  );
  expect(client.registerPushToken).toHaveBeenCalledWith("ExponentPushToken[rotated]", "all", {});
  expect(client.registerPushToken.mock.invocationCallOrder.at(-1)).toBeLessThan(
    client.unregisterPushToken.mock.invocationCallOrder.at(-1)!,
  );
  expect(fixture.storage.get("@paseo:expo-push-token:host")).toBe("ExponentPushToken[rotated]");
});

test("a failed token fetch registers cached delivery then retries without a reconnect", async () => {
  vi.useFakeTimers();
  fixture.storage.set("@paseo:expo-push-token:host", "ExponentPushToken[cached]");
  fixture.token.mockRejectedValueOnce(new Error("offline"));
  const { client } = host();
  await vi.advanceTimersByTimeAsync(0);
  expect(client.registerPushToken).toHaveBeenLastCalledWith("ExponentPushToken[cached]", "all", {});
  await vi.advanceTimersByTimeAsync(1000);
  expect(client.registerPushToken).toHaveBeenCalledWith("ExponentPushToken[phone]", "all", {});
  expect(client.unregisterPushToken).toHaveBeenCalledWith("ExponentPushToken[cached]");
});

test("failed old-token revocation retries and reconnect preserves the replacement", async () => {
  vi.useFakeTimers();
  fixture.storage.set("@paseo:expo-push-token:host", "ExponentPushToken[cached]");
  const { client, connect } = host();
  client.unregisterPushToken.mockRejectedValueOnce(new Error("temporary disconnect"));
  await vi.advanceTimersByTimeAsync(0);
  expect(client.unregisterPushToken).toHaveBeenCalledOnce();
  client.isConnected = false;
  connect();
  await vi.advanceTimersByTimeAsync(0);
  expect(client.unregisterPushToken.mock.calls).toEqual([
    ["ExponentPushToken[cached]"],
    ["ExponentPushToken[cached]"],
  ]);
  expect(client.registerPushToken).toHaveBeenCalledWith("ExponentPushToken[phone]", "all", {});
  expect(fixture.token).toHaveBeenCalledOnce();
});

test("refresh retry budget is finite and reconnect starts a fresh attempt", async () => {
  vi.useFakeTimers();
  fixture.token.mockRejectedValue(new Error("offline"));
  const { client, connect } = host();
  await vi.runAllTimersAsync();
  expect(fixture.token).toHaveBeenCalledTimes(4);
  expect(vi.getTimerCount()).toBe(0);
  fixture.token.mockResolvedValue({ data: "ExponentPushToken[reconnected]" });
  connect();
  await vi.advanceTimersByTimeAsync(0);
  expect(client.registerPushToken).toHaveBeenLastCalledWith(
    "ExponentPushToken[reconnected]",
    "all",
    {},
  );
});

test("disposal during failed refresh cancels retries and token listeners", async () => {
  vi.useFakeTimers();
  fixture.token.mockRejectedValue(new Error("offline"));
  const { client } = host();
  await vi.advanceTimersByTimeAsync(0);
  stop?.();
  await vi.runAllTimersAsync();
  expect(fixture.token).toHaveBeenCalledOnce();
  expect(client.registerPushToken).not.toHaveBeenCalled();
});

test("disposal during token resolution prevents registration and stale cache writes", async () => {
  let resolve!: (value: { data: string }) => void;
  fixture.token.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const { client } = host();
  await vi.waitFor(() => expect(fixture.token).toHaveBeenCalledOnce());
  stop?.();
  resolve({ data: "ExponentPushToken[late]" });
  await new Promise((done) => setTimeout(done, 0));
  expect(fixture.storage.has("@paseo:expo-push-token:host")).toBe(false);
  expect(client.registerPushToken).not.toHaveBeenCalled();
});

test("a preference arriving during failed revocation is applied before retry backoff", async () => {
  vi.useFakeTimers();
  fixture.storage.set("@paseo:expo-push-token:host", "ExponentPushToken[cached]");
  const { client } = host();
  let reject!: (error: Error) => void;
  client.unregisterPushToken.mockImplementationOnce(
    () =>
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
  );
  await vi.advanceTimersByTimeAsync(0);
  useNotificationPreferences.getState().setMode("off");
  reject(new Error("offline"));
  await vi.advanceTimersByTimeAsync(0);
  expect(client.registerPushToken).toHaveBeenCalledWith("ExponentPushToken[phone]", "off", {});
});

test("a failed cache write cannot retire the previous token before a durable replacement", async () => {
  vi.useFakeTimers();
  fixture.storage.set("@paseo:expo-push-token:host", "ExponentPushToken[cached]");
  fixture.save.mockResolvedValueOnce().mockRejectedValueOnce(new Error("storage unavailable"));
  const { client } = host();
  await vi.advanceTimersByTimeAsync(0);
  expect(client.unregisterPushToken).not.toHaveBeenCalled();
  expect(fixture.storage.get("@paseo:expo-push-token:host")).toBe("ExponentPushToken[cached]");
  await vi.advanceTimersByTimeAsync(1000);
  expect(client.registerPushToken).toHaveBeenCalledWith("ExponentPushToken[phone]", "all", {});
  expect(client.unregisterPushToken).toHaveBeenCalledWith("ExponentPushToken[cached]");
  expect(fixture.storage.get("@paseo:expo-push-token:host")).toBe("ExponentPushToken[phone]");
});

test("permission denial silences and revokes a cached subscription without enabling delivery", async () => {
  fixture.storage.set("@paseo:expo-push-token:host", "ExponentPushToken[cached]");
  fixture.permission.mockResolvedValue({ status: "denied", canAskAgain: false });
  const { client } = host();
  await vi.waitFor(() =>
    expect(client.unregisterPushToken).toHaveBeenCalledWith("ExponentPushToken[cached]"),
  );
  expect(client.registerPushToken.mock.calls).toEqual([["ExponentPushToken[cached]", "off", {}]]);
  expect(fixture.token).not.toHaveBeenCalled();
  expect(fixture.storage.has("@paseo:expo-push-token:host")).toBe(false);
});

test("a token event while disconnected refreshes on reconnect using the latest mute", async () => {
  const { client, connect } = host();
  await vi.waitFor(() => expect(client.registerPushToken).toHaveBeenCalled());
  client.isConnected = false;
  client.registerPushToken.mockClear();
  fixture.token.mockResolvedValueOnce({ data: "ExponentPushToken[rotated-offline]" });
  fixture.tokenListeners.forEach((listener) => listener());
  useNotificationPreferences.getState().muteWorkspace("host", "workspace", null);
  connect();
  await vi.waitFor(() =>
    expect(client.registerPushToken).toHaveBeenCalledWith(
      "ExponentPushToken[rotated-offline]",
      "all",
      { workspace: null },
    ),
  );
  expect(client.unregisterPushToken).toHaveBeenCalledWith("ExponentPushToken[phone]");
});

test("pending retirement survives restart and Off silences both old and current leases", async () => {
  vi.useFakeTimers();
  fixture.storage.set("@paseo:expo-push-token:host", "ExponentPushToken[old]");
  const old = host();
  old.client.unregisterPushToken.mockRejectedValue(new Error("offline"));
  await vi.advanceTimersByTimeAsync(0);
  expect(
    JSON.parse(fixture.storage.get("@paseo:expo-push-token:host:pending-revocations")!),
  ).toEqual(["ExponentPushToken[old]"]);
  expect(old.client.registerPushToken).toHaveBeenCalledWith("ExponentPushToken[old]", "off", {});
  stop?.();
  useNotificationPreferences.getState().setMode("off");
  const current = host();
  await vi.advanceTimersByTimeAsync(0);
  expect(current.client.registerPushToken).toHaveBeenCalledWith(
    "ExponentPushToken[phone]",
    "off",
    {},
  );
  expect(current.client.registerPushToken).toHaveBeenCalledWith(
    "ExponentPushToken[old]",
    "off",
    {},
  );
  expect(current.client.unregisterPushToken).toHaveBeenCalledWith("ExponentPushToken[old]");
  expect(fixture.storage.has("@paseo:expo-push-token:host:pending-revocations")).toBe(false);
});

test("Off applies while an old unregister acknowledgement is held", async () => {
  vi.useFakeTimers();
  fixture.storage.set("@paseo:expo-push-token:host", "ExponentPushToken[old]");
  const { client } = host();
  let release!: () => void;
  client.unregisterPushToken.mockImplementationOnce(
    () =>
      new Promise((done) => {
        release = done;
      }),
  );
  await vi.advanceTimersByTimeAsync(0);
  useNotificationPreferences.getState().setMode("off");
  expect(client.registerPushToken).toHaveBeenCalledWith("ExponentPushToken[phone]", "off", {});
  expect(client.registerPushToken).toHaveBeenCalledWith("ExponentPushToken[old]", "off", {});
  release();
  await vi.advanceTimersByTimeAsync(0);
});

test("an old stopped subscription cannot overwrite a remount's retirement intent", async () => {
  vi.useFakeTimers();
  fixture.storage.set("@paseo:expo-push-token:host", "ExponentPushToken[A]");
  const first = host();
  let release!: () => void;
  first.client.unregisterPushToken.mockImplementationOnce(
    () =>
      new Promise((done) => {
        release = done;
      }),
  );
  await vi.advanceTimersByTimeAsync(0);
  stop?.();
  fixture.token.mockResolvedValueOnce({ data: "ExponentPushToken[C]" });
  const second = host();
  second.client.unregisterPushToken.mockRejectedValue(new Error("offline"));
  await vi.advanceTimersByTimeAsync(0);
  const pending = fixture.storage.get("@paseo:expo-push-token:host:pending-revocations");
  expect(JSON.parse(pending!)).toContain("ExponentPushToken[phone]");
  release();
  await vi.advanceTimersByTimeAsync(0);
  expect(fixture.storage.get("@paseo:expo-push-token:host:pending-revocations")).toBe(pending);
});

test("retirement capacity preserves every old token and the current cache", async () => {
  vi.useFakeTimers();
  const pending = Array.from({ length: 31 }, (_, i) => `ExponentPushToken[old-${i}]`);
  fixture.storage.set("@paseo:expo-push-token:host:pending-revocations", JSON.stringify(pending));
  fixture.storage.set("@paseo:expo-push-token:host", "ExponentPushToken[current]");
  const { client } = host();
  client.revocation = false;
  await vi.runAllTimersAsync();
  expect(fixture.storage.get("@paseo:expo-push-token:host")).toBe("ExponentPushToken[current]");
  expect(
    JSON.parse(fixture.storage.get("@paseo:expo-push-token:host:pending-revocations")!),
  ).toEqual(pending);
  expect(client.unregisterPushToken).not.toHaveBeenCalled();
  expect(fixture.token).toHaveBeenCalledTimes(4);
});

test("host removal revokes current and durable pending tokens", async () => {
  fixture.storage.set("@paseo:expo-push-token:host", "ExponentPushToken[current]");
  fixture.storage.set(
    "@paseo:expo-push-token:host:pending-revocations",
    JSON.stringify(["ExponentPushToken[old]"]),
  );
  const client = {
    isConnected: true,
    getLastServerInfoMessage: () => ({ features: { pushTokenRevocation: true } }),
    unregisterPushToken: vi.fn(async () => {}),
  };
  await revokeSubscription({ client: client as unknown as DaemonClient, serverId: "host" });
  expect(client.unregisterPushToken.mock.calls).toEqual([
    ["ExponentPushToken[old]"],
    ["ExponentPushToken[current]"],
  ]);
  expect(fixture.storage.has("@paseo:expo-push-token:host")).toBe(false);
  expect(fixture.storage.has("@paseo:expo-push-token:host:pending-revocations")).toBe(false);
});

test("host removal stops a late token rotation before awaiting an old unregister", async () => {
  vi.useFakeTimers();
  fixture.storage.set("@paseo:expo-push-token:host", "ExponentPushToken[old]");
  let resolveToken!: (value: { data: string }) => void;
  fixture.token.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveToken = resolve;
      }),
  );
  const { client, callbacks } = host();
  await vi.advanceTimersByTimeAsync(0);
  let releaseRemoval!: () => void;
  client.unregisterPushToken.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        releaseRemoval = resolve;
      }),
  );
  const removal = revokeSubscription({
    client: client as unknown as DaemonClient,
    serverId: "host",
  });
  expect(callbacks.size).toBe(0);
  expect(fixture.tokenListeners.size).toBe(0);
  await vi.advanceTimersByTimeAsync(0);
  resolveToken({ data: "ExponentPushToken[late]" });
  await vi.advanceTimersByTimeAsync(0);
  releaseRemoval();
  await removal;
  expect(client.registerPushToken).not.toHaveBeenCalled();
  expect(client.unregisterPushToken.mock.calls).toEqual([["ExponentPushToken[old]"]]);
  expect(fixture.storage.has("@paseo:expo-push-token:host")).toBe(false);
  expect(fixture.storage.has("@paseo:expo-push-token:host:pending-revocations")).toBe(false);
});

test("a remount stays inert during removal and an explicit later re-add can register", async () => {
  vi.useFakeTimers();
  const original = host();
  await vi.advanceTimersByTimeAsync(0);
  let release!: () => void;
  original.client.unregisterPushToken.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const removal = revokeSubscription({
    client: original.client as unknown as DaemonClient,
    serverId: "host",
  });
  await vi.advanceTimersByTimeAsync(0);
  fixture.token.mockResolvedValueOnce({ data: "ExponentPushToken[re-added]" });
  const blocked = host();
  await vi.advanceTimersByTimeAsync(0);
  expect(blocked.callbacks.size).toBe(0);
  expect(blocked.client.registerPushToken).not.toHaveBeenCalled();
  expect(fixture.tokenListeners.size).toBe(0);
  release();
  await removal;
  const reAdded = host();
  await vi.advanceTimersByTimeAsync(0);
  expect(reAdded.callbacks.size).toBe(1);
  expect(reAdded.client.registerPushToken).toHaveBeenLastCalledWith(
    "ExponentPushToken[re-added]",
    "all",
    {},
  );
});

test("overlapping removals keep the host fenced until the last scope finishes", async () => {
  vi.useFakeTimers();
  const original = host();
  const other = host(true, true, "other-host");
  await vi.advanceTimersByTimeAsync(0);
  const releases: Array<() => void> = [];
  original.client.unregisterPushToken.mockImplementation(
    () =>
      new Promise((resolve) => {
        releases.push(resolve);
      }),
  );
  const first = revokeSubscription({
    client: original.client as unknown as DaemonClient,
    serverId: "host",
  });
  const second = revokeSubscription({
    client: original.client as unknown as DaemonClient,
    serverId: "host",
  });
  await vi.advanceTimersByTimeAsync(0);
  expect(releases).toHaveLength(2);
  releases[0]();
  await first;
  const blocked = host();
  expect(blocked.callbacks.size).toBe(0);
  expect(other.callbacks.size).toBe(1);
  releases[1]();
  await second;
  const reAdded = host();
  await vi.advanceTimersByTimeAsync(0);
  expect(reAdded.callbacks.size).toBe(1);
  expect(reAdded.client.registerPushToken).toHaveBeenCalled();
});

test("failed removal persistence releases the remount barrier without forgetting the token", async () => {
  vi.useFakeTimers();
  const original = host();
  await vi.advanceTimersByTimeAsync(0);
  original.client.unregisterPushToken.mockRejectedValue(new Error("offline"));
  fixture.failedWrites.add("@paseo:expo-push-token:host:pending-revocations");
  await expect(
    revokeSubscription({ client: original.client as unknown as DaemonClient, serverId: "host" }),
  ).rejects.toThrow("storage write unavailable");
  expect(fixture.storage.get("@paseo:expo-push-token:host")).toBe("ExponentPushToken[phone]");
  const reAdded = host();
  await vi.advanceTimersByTimeAsync(0);
  expect(reAdded.callbacks.size).toBe(1);
  expect(reAdded.client.registerPushToken).toHaveBeenCalledWith(
    "ExponentPushToken[phone]",
    "all",
    {},
  );
});

test("removal and stale cleanup preserve other hosts and the current owner", async () => {
  vi.useFakeTimers();
  const old = host();
  const oldStop = stop!;
  await vi.advanceTimersByTimeAsync(0);
  oldStop();
  const current = host();
  const additional = host();
  const other = host(true, true, "other-host");
  const otherStop = stop!;
  await vi.advanceTimersByTimeAsync(0);
  oldStop();
  await revokeSubscription({ client: current.client as unknown as DaemonClient, serverId: "host" });
  expect(old.callbacks.size).toBe(0);
  expect(current.callbacks.size).toBe(0);
  expect(additional.callbacks.size).toBe(0);
  expect(other.callbacks.size).toBe(1);
  expect(fixture.tokenListeners.size).toBe(1);
  other.client.registerPushToken.mockClear();
  useNotificationPreferences.getState().setMode("off");
  await vi.advanceTimersByTimeAsync(0);
  expect(other.client.registerPushToken).toHaveBeenLastCalledWith(
    "ExponentPushToken[phone]",
    "off",
    {},
  );
  otherStop();
});

test("failed retirement-intent persistence keeps a known token across restart", async () => {
  vi.useFakeTimers();
  fixture.storage.set("@paseo:expo-push-token:host", "ExponentPushToken[old]");
  fixture.failedWrites.add("@paseo:expo-push-token:host:pending-revocations");
  const first = host();
  await vi.advanceTimersByTimeAsync(0);
  expect(first.client.registerPushToken).not.toHaveBeenCalled();
  expect(first.client.unregisterPushToken).not.toHaveBeenCalled();
  expect(fixture.storage.get("@paseo:expo-push-token:host")).toBe("ExponentPushToken[old]");
  stop?.();
  useNotificationPreferences.getState().setMode("off");
  const restarted = host();
  await vi.advanceTimersByTimeAsync(0);
  expect(restarted.client.registerPushToken).toHaveBeenLastCalledWith(
    "ExponentPushToken[old]",
    "off",
    {},
  );
  await revokeSubscription({
    client: restarted.client as unknown as DaemonClient,
    serverId: "host",
  });
  expect(restarted.client.unregisterPushToken).toHaveBeenCalledWith("ExponentPushToken[old]");
});

test("failed retirement cleanup replays acknowledged tokens safely after restart", async () => {
  vi.useFakeTimers();
  fixture.storage.set("@paseo:expo-push-token:host", "ExponentPushToken[old]");
  fixture.failedRemovals.add("@paseo:expo-push-token:host:pending-revocations");
  const first = host();
  await vi.advanceTimersByTimeAsync(0);
  expect(first.client.unregisterPushToken).toHaveBeenCalledWith("ExponentPushToken[old]");
  expect(
    JSON.parse(fixture.storage.get("@paseo:expo-push-token:host:pending-revocations")!),
  ).toEqual(["ExponentPushToken[old]"]);
  stop?.();
  useNotificationPreferences.getState().setMode("off");
  const restarted = host();
  await vi.advanceTimersByTimeAsync(0);
  expect(restarted.client.unregisterPushToken).toHaveBeenCalledWith("ExponentPushToken[old]");
  expect(restarted.client.registerPushToken).toHaveBeenLastCalledWith(
    "ExponentPushToken[phone]",
    "off",
    {},
  );
  expect(fixture.storage.has("@paseo:expo-push-token:host:pending-revocations")).toBe(false);
});

test("rotation leaves Session heartbeat metadata on the current token and preference", async () => {
  vi.useFakeTimers();
  fixture.storage.set("@paseo:expo-push-token:host", "ExponentPushToken[old]");
  useNotificationPreferences.getState().setMode("mine");
  useNotificationPreferences.getState().muteWorkspace("host", "workspace", null);
  const { client, metadata } = host();
  await vi.advanceTimersByTimeAsync(0);
  expect(client.unregisterPushToken).toHaveBeenCalledWith("ExponentPushToken[old]");
  expect(metadata).toEqual({
    token: "ExponentPushToken[phone]",
    mode: "mine",
    mutes: { workspace: null },
  });
  expect(client.registerPushToken).toHaveBeenLastCalledWith("ExponentPushToken[phone]", "mine", {
    workspace: null,
  });
});

function host(
  connected = true,
  supported = true,
  serverId = "host",
  options: {
    pushPreferences?: boolean;
    appBadge?: boolean;
    notificationSound?: boolean;
    queryClient?: QueryClient;
  } = {},
) {
  const wire = vi.fn();
  const callbacks = new Set<(state: { status: string }) => void>();
  const metadata = {
    token: null as string | null,
    mode: "all",
    mutes: {} as Record<string, number | null>,
  };
  const client = {
    isConnected: connected,
    supported,
    revocation: true,
    getLastServerInfoMessage: () => ({
      features: {
        notificationPreferences: client.supported,
        pushNotificationPreferences: options.pushPreferences === true,
        pushAppBadge: options.appBadge === true,
        pushNotificationSound: options.notificationSound === true,
        pushTokenRevocation: client.revocation,
      },
    }),
    // Mirrors Session's currentClientMetadata updates for registration/retirement.
    registerPushToken: vi.fn(
      (token: string, mode: string, mutes: Record<string, number | null>) => {
        Object.assign(metadata, { token, mode, mutes });
      },
    ),
    unregisterPushToken: vi.fn(async (token: string) => {
      if (metadata.token === token) metadata.token = null;
    }),
    subscribeConnectionStatus: (callback: (state: { status: string }) => void) => {
      callbacks.add(callback);
      return () => callbacks.delete(callback);
    },
  };
  // The spy above keeps (token, mode, mutes); `wire` records exactly what the client is sent.
  const sent = new Proxy(client, {
    get(target, key) {
      if (key !== "registerPushToken") return Reflect.get(target, key);
      return (
        token: string,
        preferences: unknown,
        delivery: { notificationMode: string; workspaceNotificationMutes: Record<string, number> },
      ) => {
        wire(token, preferences, delivery);
        target.registerPushToken(
          token,
          delivery.notificationMode,
          delivery.workspaceNotificationMutes,
        );
      };
    },
  });
  stop = startSubscription({
    client: sent as unknown as DaemonClient,
    serverId,
    queryClient: options.queryClient ?? new QueryClient(),
  });
  subscriptions.push(stop);
  return {
    wire,
    client,
    metadata,
    connect() {
      client.isConnected = true;
      callbacks.forEach((callback) => callback({ status: "connected" }));
    },
    callbacks,
  };
}

test("My prompts registers on first connection and renews the saved preference after reconnect", async () => {
  useNotificationPreferences.getState().setMode("mine");
  const { client, connect } = host(false, false);
  expect(fixture.permission).not.toHaveBeenCalled();
  client.supported = true;
  connect();
  await vi.waitFor(() =>
    expect(client.registerPushToken).toHaveBeenLastCalledWith(
      "ExponentPushToken[phone]",
      "mine",
      {},
    ),
  );
  useNotificationPreferences.getState().setMode("off");
  await vi.waitFor(() =>
    expect(client.registerPushToken).toHaveBeenLastCalledWith(
      "ExponentPushToken[phone]",
      "off",
      {},
    ),
  );
  client.isConnected = false;
  useNotificationPreferences.getState().setMode("all");
  connect();
  await vi.waitFor(() =>
    expect(client.registerPushToken).toHaveBeenLastCalledWith(
      "ExponentPushToken[phone]",
      "all",
      {},
    ),
  );
  expect(fixture.permission).toHaveBeenCalledOnce();
});

test("Off updates a cached token without requesting permission", async () => {
  useNotificationPreferences.getState().setMode("off");
  fixture.storage.set("@paseo:expo-push-token:host", "ExponentPushToken[cached]");
  const { client } = host();
  await vi.waitFor(() =>
    expect(client.registerPushToken).toHaveBeenCalledWith("ExponentPushToken[cached]", "off", {}),
  );
  expect(fixture.permission).not.toHaveBeenCalled();
});

test("an older host revokes cached push delivery until it supports the preference", async () => {
  useNotificationPreferences.getState().setMode("mine");
  fixture.storage.set("@paseo:expo-push-token:host", "ExponentPushToken[cached]");
  const { client, connect } = host(true, false);
  await vi.waitFor(() =>
    expect(client.unregisterPushToken).toHaveBeenCalledWith("ExponentPushToken[cached]"),
  );
  expect(client.registerPushToken).not.toHaveBeenCalled();
  expect(fixture.permission).not.toHaveBeenCalled();
  client.supported = true;
  connect();
  await vi.waitFor(() =>
    expect(client.registerPushToken).toHaveBeenCalledWith("ExponentPushToken[phone]", "mine", {}),
  );
});

test("a preference change during token resolution uses the latest value and cleanup retires listeners", async () => {
  let resolve!: (value: { data: string }) => void;
  fixture.token.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const { client, callbacks } = host();
  await vi.waitFor(() => expect(fixture.token).toHaveBeenCalledOnce());
  useNotificationPreferences.getState().setMode("off");
  resolve({ data: "ExponentPushToken[phone]" });
  await vi.waitFor(() => expect(client.registerPushToken).toHaveBeenCalled());
  expect(client.registerPushToken.mock.calls.every((call) => call[1] === "off")).toBe(true);
  stop?.();
  expect(callbacks.size).toBe(0);
  client.registerPushToken.mockClear();
  useNotificationPreferences.getState().setMode("all");
  await Promise.resolve();
  expect(client.registerPushToken).not.toHaveBeenCalled();
});

test("push renewal sends only this host's latest workspace mutes, including reconnect and resume", async () => {
  useNotificationPreferences.getState().muteWorkspace("other-host", "workspace", null);
  const { client, connect } = host();
  await vi.waitFor(() =>
    expect(client.registerPushToken).toHaveBeenLastCalledWith(
      "ExponentPushToken[phone]",
      "all",
      {},
    ),
  );
  useNotificationPreferences.getState().muteWorkspace("host", "workspace", null);
  await vi.waitFor(() =>
    expect(client.registerPushToken).toHaveBeenLastCalledWith("ExponentPushToken[phone]", "all", {
      workspace: null,
    }),
  );
  client.isConnected = false;
  useNotificationPreferences.getState().muteWorkspace("host", "workspace", 123456);
  connect();
  await vi.waitFor(() =>
    expect(client.registerPushToken).toHaveBeenLastCalledWith("ExponentPushToken[phone]", "all", {
      workspace: 123456,
    }),
  );
  useNotificationPreferences.getState().resumeWorkspace("host", "workspace");
  await vi.waitFor(() =>
    expect(client.registerPushToken).toHaveBeenLastCalledWith(
      "ExponentPushToken[phone]",
      "all",
      {},
    ),
  );
});

test("agent mute changes re-register the push subscription and resume clears them", async () => {
  const { wire } = host();
  await vi.waitFor(() => expect(wire).toHaveBeenCalled());
  wire.mockClear();
  useNotificationPreferences.getState().muteAgent("host", "agent-1", null);
  await vi.waitFor(() => expect(wire).toHaveBeenCalled());
  expect(wire).toHaveBeenLastCalledWith(
    "ExponentPushToken[phone]",
    undefined,
    expect.objectContaining({ agentNotificationMutes: { "agent-1": null } }),
  );
  useNotificationPreferences.getState().resumeAgent("host", "agent-1");
  await vi.waitFor(() => expect(wire).toHaveBeenCalledTimes(2));
  expect(wire).toHaveBeenLastCalledWith(
    "ExponentPushToken[phone]",
    undefined,
    expect.objectContaining({ agentNotificationMutes: {} }),
  );
});

test("workspace mute set during token resolution takes effect before first registration", async () => {
  let resolve!: (value: { data: string }) => void;
  fixture.token.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const { client, callbacks } = host();
  await vi.waitFor(() => expect(fixture.token).toHaveBeenCalledOnce());
  useNotificationPreferences.getState().muteWorkspace("host", "workspace", null);
  resolve({ data: "ExponentPushToken[phone]" });
  await vi.waitFor(() => expect(client.registerPushToken).toHaveBeenCalled());
  expect(client.registerPushToken.mock.calls.every((call) => call[2]?.workspace === null)).toBe(
    true,
  );
  stop?.();
  expect(callbacks.size).toBe(0);
  client.registerPushToken.mockClear();
  useNotificationPreferences.getState().resumeWorkspace("host", "workspace");
  await Promise.resolve();
  expect(client.registerPushToken).not.toHaveBeenCalled();
});

test("a host with notification preferences receives them beside the device mode", async () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(APP_SETTINGS_QUERY_KEY, {
    notifications: DEFAULT_NOTIFICATION_PREFERENCES,
  });
  const { wire } = host(true, true, "host", { pushPreferences: true, queryClient });
  await vi.waitFor(() =>
    expect(wire).toHaveBeenLastCalledWith(
      "ExponentPushToken[phone]",
      DEFAULT_NOTIFICATION_PREFERENCES,
      { notificationMode: "all", workspaceNotificationMutes: {}, agentNotificationMutes: {} },
    ),
  );
  const changed = {
    ...DEFAULT_NOTIFICATION_PREFERENCES,
    events: { ...DEFAULT_NOTIFICATION_PREFERENCES.events, agentFinished: true },
  };
  queryClient.setQueryData(APP_SETTINGS_QUERY_KEY, { notifications: changed });
  await vi.waitFor(() =>
    expect(wire).toHaveBeenLastCalledWith("ExponentPushToken[phone]", changed, {
      notificationMode: "all",
      workspaceNotificationMutes: {},
      agentNotificationMutes: {},
    }),
  );
});

test("a host that shows an app icon number is told the choice and what waits elsewhere", async () => {
  await vi.waitFor(() => expect(useAppBadgeStore.persist.hasHydrated()).toBe(true));
  useAppBadgeStore.setState({ mode: "unread", chats: null, ledger: {} });
  const { wire } = host(true, true, "host", { appBadge: true });
  await vi.waitFor(() =>
    expect(wire).toHaveBeenLastCalledWith("ExponentPushToken[phone]", undefined, {
      notificationMode: "all",
      workspaceNotificationMutes: {},
      agentNotificationMutes: {},
      appBadge: { mode: "unread", otherComputers: 0 },
    }),
  );
  const sent = wire.mock.calls.length;
  // This computer's own chats are counted by the computer, so they change nothing here.
  useAppBadgeStore.setState({ chats: { host: [{ agentId: "a", waits: true }] } });
  expect(wire).toHaveBeenCalledTimes(sent);
  useAppBadgeStore.setState({
    chats: { host: [], other: [{ agentId: "b", waits: false }] },
  });
  expect(wire).toHaveBeenLastCalledWith("ExponentPushToken[phone]", undefined, {
    notificationMode: "all",
    workspaceNotificationMutes: {},
    agentNotificationMutes: {},
    appBadge: { mode: "unread", otherComputers: 1 },
  });
  useAppBadgeStore.getState().setMode("off");
  expect(wire).toHaveBeenLastCalledWith("ExponentPushToken[phone]", undefined, {
    notificationMode: "all",
    workspaceNotificationMutes: {},
    agentNotificationMutes: {},
    appBadge: { mode: "off", otherComputers: 0 },
  });
  useAppBadgeStore.setState({ mode: "unread", chats: null, ledger: {} });
});

test("a host without notification preferences receives only the device mode", async () => {
  const { wire } = host();
  await vi.waitFor(() =>
    expect(wire).toHaveBeenLastCalledWith("ExponentPushToken[phone]", undefined, {
      notificationMode: "all",
      workspaceNotificationMutes: {},
      agentNotificationMutes: {},
    }),
  );
});

test("the phone's notification sound registers and updates when the pick changes", async () => {
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  });
  try {
    const { wire } = host(true, true, "host", { notificationSound: true });
    await vi.waitFor(() =>
      expect(wire).toHaveBeenLastCalledWith(
        "ExponentPushToken[phone]",
        undefined,
        expect.objectContaining({ notificationSound: "system" }),
      ),
    );
    saveNotificationSound("chime");
    await vi.waitFor(() =>
      expect(wire).toHaveBeenLastCalledWith(
        "ExponentPushToken[phone]",
        undefined,
        expect.objectContaining({ notificationSound: "chime" }),
      ),
    );
    saveNotificationSound("system");
  } finally {
    vi.unstubAllGlobals();
  }
});
