import { expect, test, vi } from "vitest";
import { createBlockedAppSenders } from "./blocked-senders";

function storage() {
  let value: string | null = null;
  return {
    getItem: vi.fn(async () => value),
    setItem: vi.fn(async (_key: string, next: string) => {
      value = next;
    }),
  };
}

test("sender blocks survive a fresh owner and only explicit unblock removes the selected identity", async () => {
  const disk = storage();
  const first = createBlockedAppSenders(disk);
  await first.block({ serverId: "srv_a", label: "Shared app" });
  await first.block({ serverId: "srv_b", label: "Another app" });
  const restarted = createBlockedAppSenders(disk);
  expect(await restarted.blocked("srv_a")).toBe(true);
  expect(await restarted.blocked("srv_b")).toBe(true);
  await restarted.unblock("srv_a");
  const next = createBlockedAppSenders(disk);
  expect(await next.blocked("srv_a")).toBe(false);
  expect(await next.blocked("srv_b")).toBe(true);
});

test("concurrent changes serialize without losing either sender and notify only after persistence", async () => {
  const disk = storage();
  const blocks = createBlockedAppSenders(disk);
  const notified = vi.fn(() => expect(disk.setItem).toHaveBeenCalled());
  const off = blocks.subscribe(notified);
  await Promise.all([
    blocks.block({ serverId: "srv_a", label: "First" }),
    blocks.block({ serverId: "srv_b", label: "Second" }),
  ]);
  expect(await blocks.blocked("srv_a")).toBe(true);
  expect(await blocks.blocked("srv_b")).toBe(true);
  expect(notified).toHaveBeenCalledTimes(2);
  off();
  await blocks.unblock("srv_a");
  expect(notified).toHaveBeenCalledTimes(2);
});

test("a failed unblock write preserves the durable block and can be retried", async () => {
  const disk = storage();
  const blocks = createBlockedAppSenders(disk);
  await blocks.block({ serverId: "srv_a", label: "First" });
  disk.setItem.mockRejectedValueOnce(new Error("disk unavailable"));
  await expect(blocks.unblock("srv_a")).rejects.toThrow();
  expect(await blocks.blocked("srv_a")).toBe(true);
  expect(await createBlockedAppSenders(disk).blocked("srv_a")).toBe(true);
  await blocks.unblock("srv_a");
  expect(await blocks.blocked("srv_a")).toBe(false);
});

test.each(['{"version":2,"senders":[]}', '{"version":1,"senders":[{}]}', "{"])(
  "corrupt saved blocks never silently become an empty block list: %s",
  async (value) => {
    const disk = storage();
    disk.getItem.mockResolvedValue(value);
    await expect(createBlockedAppSenders(disk).blocked("srv_a")).rejects.toThrow();
    expect(disk.setItem).not.toHaveBeenCalled();
  },
);

test("two storage owners see fresh blocks, and punctuation or a renamed sender key cannot evade them", async () => {
  const disk = storage();
  const first = createBlockedAppSenders(disk);
  const second = createBlockedAppSenders(disk);
  expect(await second.blocked("host.name: local")).toBe(false);
  await first.block({ serverId: "host.name: local", label: "Shared", daemonPublicKeyB64: "key" });
  expect(await second.blocked("host.name: local")).toBe(true);
  expect(await second.blocked("new-name", "key")).toBe(true);
  await second.block({ serverId: "another", label: "Second" });
  expect(await first.blocked("another")).toBe(true);
  expect(await first.blocked("host.name: local")).toBe(true);
});

test("a confirmed reset recovers corrupt storage instead of silently discarding blocks during read", async () => {
  const disk = storage();
  await disk.setItem("ignored", "{");
  const blocks = createBlockedAppSenders(disk);
  await expect(blocks.blocked("a")).rejects.toThrow("PREVIEW_CREDENTIALS_UNAVAILABLE");
  await blocks.reset();
  expect(await blocks.list()).toEqual([]);
  expect(await blocks.blocked("a")).toBe(false);
});
