import { beforeEach, expect, test, vi } from "vitest";
import { HOST_WAKE_STORAGE_KEY } from "./persistence";

const fixture = vi.hoisted(() => ({
  values: new Map<string, string>(),
  userId: "user-a" as string | null,
  generation: 1,
  send: vi.fn(async () => 1),
  read: vi.fn(),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: (key: string) => fixture.read(key),
    setItem: async (key: string, value: string) => {
      fixture.values.set(key, value);
    },
    removeItem: async (key: string) => {
      fixture.values.delete(key);
    },
  },
}));
vi.mock("./signed-in", () => ({
  readSignedInAccount: async () =>
    fixture.userId ? { userId: fixture.userId, generation: fixture.generation } : null,
  accountSessionCurrent: (userId: string, generation: number) =>
    fixture.userId === userId && fixture.generation === generation,
}));
vi.mock("./wake-sender", () => ({ createPlatformWakeSender: () => ({ send: fixture.send }) }));

const GRANT = {
  allowed: true,
  targets: [{ mac: "02:11:22:33:44:55", broadcast: "192.168.1.255" }],
};
const client = () => ({
  requestHostWakeGrant: vi.fn(async () => ({ ok: true, code: null, grant: GRANT })),
});

beforeEach(() => {
  vi.resetModules();
  fixture.values.clear();
  fixture.userId = "user-a";
  fixture.generation = 1;
  fixture.send.mockClear();
  fixture.read.mockReset().mockImplementation(async (key) => fixture.values.get(key) ?? null);
});

async function saveOnline() {
  const registry = await import("./host-wake-registry");
  const host = client();
  const unmount = registry.mountHostWakeSync({ serverId: "host-a", client: host, refreshMs: 0 });
  await vi.waitFor(() => expect(fixture.values.has(HOST_WAKE_STORAGE_KEY)).toBe(true));
  unmount();
  return { registry, host };
}

test("restarted offline client wakes from disk without requesting the sleeping host", async () => {
  const { host } = await saveOnline();
  vi.resetModules();
  const restarted = await import("./host-wake-registry");
  const wake = restarted.hostWakeFor("host-a");
  expect(wake.account.signedIn()).toBe(false);
  expect(wake.grants.read().allowed).toBe(false);
  expect(await wake.trigger.wake()).toEqual({ status: "sent", count: 1 });
  expect(host.requestHostWakeGrant).toHaveBeenCalledOnce();
  expect(fixture.send).toHaveBeenCalledWith(GRANT.targets, expect.any(AbortSignal));
});

test("another account cannot restore saved wake permission", async () => {
  await saveOnline();
  fixture.userId = "user-b";
  fixture.generation += 1;
  vi.resetModules();
  const restarted = await import("./host-wake-registry");
  expect(await restarted.hostWakeFor("host-a").trigger.wake()).toMatchObject({
    code: "WAKE_PERMISSION_DENIED",
  });
  expect(fixture.send).not.toHaveBeenCalled();
});

test("removing the account on cold startup revokes saved setup before any composition exists", async () => {
  await saveOnline();
  vi.resetModules();
  const restarted = await import("./host-wake-registry");
  fixture.userId = null;
  fixture.generation += 1;
  restarted.clearHostWakeGrants();
  await vi.waitFor(() => expect(fixture.values.has(HOST_WAKE_STORAGE_KEY)).toBe(false));
  fixture.userId = "user-a";
  vi.resetModules();
  const later = await import("./host-wake-registry");
  expect(await later.hostWakeFor("host-a").trigger.wake()).toMatchObject({
    code: "WAKE_PERMISSION_DENIED",
  });
  expect(fixture.send).not.toHaveBeenCalled();
});

test("sign-out during a slow restore prevents both restoration and packet delivery", async () => {
  await saveOnline();
  vi.resetModules();
  const restarted = await import("./host-wake-registry");
  const saved = fixture.values.get(HOST_WAKE_STORAGE_KEY)!;
  let finish!: (value: string) => void;
  fixture.read.mockImplementationOnce(
    () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
  );
  const wake = restarted.hostWakeFor("host-a");
  const attempt = wake.trigger.wake();
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  fixture.userId = null;
  fixture.generation += 1;
  restarted.clearHostWakeGrants();
  finish(saved);
  expect(await attempt).toMatchObject({ code: "ACCOUNT_AUTH_REQUIRED" });
  expect(wake.grants.read().allowed).toBe(false);
  expect(fixture.send).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(fixture.values.has(HOST_WAKE_STORAGE_KEY)).toBe(false));
});

test("an explicit host denial survives the next client restart", async () => {
  const { registry } = await saveOnline();
  const unmount = registry.mountHostWakeSync({
    serverId: "host-a",
    refreshMs: 0,
    client: {
      requestHostWakeGrant: async () => ({
        ok: false,
        code: "WAKE_PERMISSION_DENIED",
        grant: null,
      }),
    },
  });
  await vi.waitFor(() => expect(fixture.values.has(HOST_WAKE_STORAGE_KEY)).toBe(false));
  unmount();
  vi.resetModules();
  const restarted = await import("./host-wake-registry");
  expect(await restarted.hostWakeFor("host-a").trigger.wake()).toMatchObject({
    code: "WAKE_PERMISSION_DENIED",
  });
  expect(fixture.send).not.toHaveBeenCalled();
});

test("a delayed disk restore cannot overwrite a newer host denial", async () => {
  await saveOnline();
  vi.resetModules();
  const restarted = await import("./host-wake-registry");
  const saved = fixture.values.get(HOST_WAKE_STORAGE_KEY)!;
  let finish!: (value: string) => void;
  fixture.read.mockImplementationOnce(
    () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
  );
  const wake = restarted.hostWakeFor("host-a");
  const attempt = wake.trigger.wake();
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  const unmount = restarted.mountHostWakeSync({
    serverId: "host-a",
    refreshMs: 0,
    client: {
      requestHostWakeGrant: async () => ({
        ok: false,
        code: "WAKE_PERMISSION_DENIED",
        grant: null,
      }),
    },
  });
  await vi.waitFor(() => expect(wake.grants.version()).toBe(1));
  finish(saved);
  expect(await attempt).toMatchObject({ code: "WAKE_PERMISSION_DENIED" });
  expect(fixture.send).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(fixture.values.has(HOST_WAKE_STORAGE_KEY)).toBe(false));
  unmount();
});

test("removing a saved computer erases its wake setup", async () => {
  const { registry } = await saveOnline();
  registry.forgetHostWake("host-a");
  await vi.waitFor(() => expect(fixture.values.has(HOST_WAKE_STORAGE_KEY)).toBe(false));
  vi.resetModules();
  const restarted = await import("./host-wake-registry");
  expect(await restarted.hostWakeFor("host-a").trigger.wake()).toMatchObject({
    code: "WAKE_PERMISSION_DENIED",
  });
});

test("an unreachable host preserves the durable grant", async () => {
  const { registry } = await saveOnline();
  const host = {
    requestHostWakeGrant: vi.fn(async () => {
      throw new Error("offline");
    }),
  };
  const unmount = registry.mountHostWakeSync({ serverId: "host-a", client: host, refreshMs: 0 });
  await vi.waitFor(() => expect(host.requestHostWakeGrant).toHaveBeenCalledOnce());
  unmount();
  vi.resetModules();
  const restarted = await import("./host-wake-registry");
  expect(await restarted.hostWakeFor("host-a").trigger.wake()).toMatchObject({ status: "sent" });
});
