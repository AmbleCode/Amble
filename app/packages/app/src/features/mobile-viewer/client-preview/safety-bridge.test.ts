import { expect, test, vi } from "vitest";
import type { ClientPreviewBridge } from "./contracts";
import { createBlockedAppSenders } from "./blocked-senders";
import { createSafetyPreviewBridge } from "./safety-bridge";
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => undefined,
  },
}));

function fixture() {
  let stored: string | null = null;
  const blocks = createBlockedAppSenders({
    getItem: async () => stored,
    setItem: async (_key, value) => {
      stored = value;
    },
  });
  const raw = {
    connections: vi.fn(
      async (): Promise<Awaited<ReturnType<ClientPreviewBridge["connections"]>>> => [
        { connectionId: "a", label: "Same label", appOnly: true, serverId: "srv_a" },
        { connectionId: "b", label: "Same label", appOnly: true, serverId: "srv_b" },
        { connectionId: "account:a", label: "Account-restored shared app", serverId: "srv_a" },
      ],
    ),
    open: vi.fn(async (_input: unknown) => ({
      viewerId: "viewer",
      url: "/app",
      partition: "private",
    })),
    close: vi.fn(async () => undefined),
    closeActive: vi.fn(async () => undefined),
    closeSharedConnection: vi.fn(async () => undefined),
    enroll: vi.fn(async (_input: unknown) => ({ connectionId: "a", label: "Same label" })),
    appIcon: vi.fn(async () => null),
    simulatorOpen: vi.fn(async (_input: unknown) => ({
      binding: {},
      viewport: { width: 1, height: 1 },
    })),
    simulatorClose: vi.fn(async () => undefined),
  };
  const bridge = createSafetyPreviewBridge(raw as unknown as ClientPreviewBridge, blocks);
  return { raw, bridge, blocks };
}
const open = { connectionId: "a", browserId: "browser" };
test("saved app changes notify readers after durable operations and dispose cleanly", async () => {
  const { raw, blocks } = fixture();
  const sync = vi.fn(async () => ({ associated: 1, grants: 1, failures: 0, code: null }));
  const forget = vi.fn(async () => undefined);
  const bridge = createSafetyPreviewBridge(
    { ...raw, syncAccountGrants: sync, forgetConnection: forget } as unknown as ClientPreviewBridge,
    blocks,
  );
  const changed = vi.fn();
  const stop = bridge.onConnectionsChanged!(changed);
  await bridge.enroll({ code: "new", offer: { serverId: "srv_a" } } as Parameters<
    ClientPreviewBridge["enroll"]
  >[0]);
  await bridge.syncAccountGrants!();
  await bridge.forgetConnection!("a");
  expect(changed).toHaveBeenCalledTimes(3);
  expect(changed.mock.calls.every((args) => args.length === 0)).toBe(true);
  stop();
  await bridge.syncAccountGrants!();
  expect(changed).toHaveBeenCalledTimes(3);
});
const invite = { code: "new-code", offer: { serverId: "srv_a" } } as Parameters<
  ClientPreviewBridge["enroll"]
>[0];

test("blocking a saved sender closes its viewer and denies reopens, media and newly issued invitations", async () => {
  const { bridge, raw } = fixture();
  await bridge.open(open);
  await bridge.setSenderBlocked!({ connectionId: "a", blocked: true });
  expect(raw.closeSharedConnection).toHaveBeenCalledWith("a");
  expect(raw.closeActive).not.toHaveBeenCalled();
  await expect(bridge.open(open)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  await expect(bridge.enroll(invite)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  await expect(bridge.appIcon!({ connectionId: "a" })).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(raw.open).toHaveBeenCalledTimes(1);
  expect(raw.enroll).not.toHaveBeenCalled();
  expect(raw.appIcon).not.toHaveBeenCalled();
  const saved = await bridge.connections();
  expect(saved[0]).toMatchObject({ blocked: true, icon: null });
  expect(saved[1]).not.toHaveProperty("blocked");
});

test("same display names do not share blocks; developer access and credentials are not removed", async () => {
  const { bridge, raw } = fixture();
  await bridge.setSenderBlocked!({ connectionId: "a", blocked: true });
  await expect(bridge.open({ ...open, connectionId: "b" })).resolves.toBeDefined();
  await expect(bridge.open({ ...open, connectionId: "account:a" })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  await expect(
    bridge.open({
      ...open,
      remote: { serverId: "srv_a", workspaceId: "w", scriptName: "preview" },
    }),
  ).resolves.toBeDefined();
  await expect(
    bridge.setSenderBlocked!({ connectionId: "account:a", blocked: true }),
  ).resolves.toBeUndefined();
  expect(await bridge.connections()).toHaveLength(3);
  expect(raw.open).toHaveBeenCalledTimes(2);
});

test("explicit unblock restores app opens under the original host authority", async () => {
  const { bridge, raw } = fixture();
  await bridge.setSenderBlocked!({ connectionId: "a", blocked: true });
  await bridge.setSenderBlocked!({ connectionId: "a", blocked: false });
  await bridge.open(open);
  expect(raw.open).toHaveBeenCalledWith(open);
});

test("an open that returns after block and unblock is closed and never admitted", async () => {
  const { bridge, raw } = fixture();
  let finish!: (result: { viewerId: string; url: string; partition: string }) => void;
  raw.open.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const opening = bridge.open(open);
  await vi.waitFor(() => expect(raw.open).toHaveBeenCalled());
  await bridge.setSenderBlocked!({ connectionId: "a", blocked: true });
  await bridge.setSenderBlocked!({ connectionId: "a", blocked: false });
  finish({ viewerId: "late", url: "/app", partition: "private" });
  await expect(opening).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(raw.close).toHaveBeenCalledWith({ viewerId: "late" });
});

test("failed active-session closure does not erase the persisted block", async () => {
  const { bridge, raw, blocks } = fixture();
  raw.closeSharedConnection.mockRejectedValueOnce(new Error("PREVIEW_STOP_FAILED"));
  await expect(bridge.setSenderBlocked!({ connectionId: "a", blocked: true })).rejects.toThrow();
  expect(await blocks.blocked("srv_a")).toBe(true);
  await expect(bridge.open(open)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
});

test("simulator entry denies a blocked sender before starting media", async () => {
  const { bridge, raw } = fixture();
  await bridge.setSenderBlocked!({ connectionId: "a", blocked: true });
  await expect(bridge.simulatorOpen!({ viewerId: "s", connectionId: "a" })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  expect(raw.simulatorOpen).not.toHaveBeenCalled();
});

test("a new id with the same pinned public key cannot evade a sender block", async () => {
  const { bridge, raw } = fixture();
  raw.connections.mockResolvedValue([
    {
      connectionId: "a",
      label: "First",
      appOnly: true,
      serverId: "srv_a",
      daemonPublicKeyB64: "pinned-key",
    },
  ] as Awaited<ReturnType<typeof raw.connections>>);
  await bridge.setSenderBlocked!({ connectionId: "a", blocked: true });
  await expect(
    bridge.enroll({
      ...invite,
      offer: { ...invite.offer, serverId: "renamed", daemonPublicKeyB64: "pinned-key" },
    }),
  ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(raw.enroll).not.toHaveBeenCalled();
});

test("active close failure still attempts the exact viewer fallback and retains a retryable block", async () => {
  const { bridge, raw } = fixture();
  await bridge.open(open);
  raw.closeSharedConnection.mockRejectedValueOnce(new Error("PREVIEW_STOP_FAILED"));
  await expect(bridge.setSenderBlocked!({ connectionId: "a", blocked: true })).rejects.toThrow(
    "PREVIEW_STOP_FAILED",
  );
  expect(raw.close).toHaveBeenCalledWith({ viewerId: "viewer" });
  expect(raw.closeActive).not.toHaveBeenCalled();
  await bridge.setSenderBlocked!({ connectionId: "a", blocked: true });
  expect(await bridge.senderSafety!("a")).toMatchObject({ blocked: true });
});

test("a block written by another consumer retires an active simulator without developer closure", async () => {
  const { bridge, raw, blocks } = fixture();
  await bridge.simulatorOpen!({ viewerId: "sim", connectionId: "a" });
  await blocks.block({ serverId: "srv_a", label: "Sender" });
  await vi.waitFor(() => expect(raw.simulatorClose).toHaveBeenCalledWith({ viewerId: "sim" }));
  expect(raw.closeActive).not.toHaveBeenCalled();
});

test("a different sender's block does not cancel an open in progress", async () => {
  const { bridge, raw, blocks } = fixture();
  let finish!: (result: { viewerId: string; url: string; partition: string }) => void;
  raw.open.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const opening = bridge.open(open);
  await vi.waitFor(() => expect(raw.open).toHaveBeenCalled());
  await blocks.block({ serverId: "srv_b", label: "Other" });
  finish({ viewerId: "late", url: "/app", partition: "private" });
  await expect(opening).resolves.toHaveProperty("viewerId", "late");
  await bridge.close({ viewerId: "late" });
});

test("two hosts claiming the same server id keep separate pinned blocks and closure scope", async () => {
  const { bridge, raw, blocks } = fixture();
  raw.connections.mockResolvedValue([
    { connectionId: "a", label: "First", serverId: "same", daemonPublicKeyB64: "first" },
    { connectionId: "b", label: "Second", serverId: "same", daemonPublicKeyB64: "second" },
  ]);
  await bridge.setSenderBlocked!({ connectionId: "a", blocked: true });
  expect(raw.closeSharedConnection).not.toHaveBeenCalledWith("b");
  expect(await bridge.senderSafety!("b")).toMatchObject({ blocked: false });
  await bridge.setSenderBlocked!({ connectionId: "b", blocked: true });
  await bridge.setSenderBlocked!({ connectionId: "a", blocked: false });
  expect(await blocks.blocked("same", "first")).toBe(false);
  expect(await blocks.blocked("same", "second")).toBe(true);
});
