import { expect, test, vi } from "vitest";
import { SidebarSyncEntriesSchema } from "@getpaseo/protocol/sidebar-sync";
import { createSidebarSyncStorage } from "./storage";
function fixture() {
  let raw: string | null = null;
  const backing = {
    getItem: async () => raw,
    setItem: vi.fn(async (_key: string, value: string) => {
      raw = value;
    }),
    removeItem: vi.fn(async () => {
      raw = null;
    }),
  };
  const report = vi.fn();
  return { storage: createSidebarSyncStorage(backing, report), backing, report };
}
const saved = {
  state: {
    sourceId: "device",
    entries: { mode: { value: "label", clock: 5, sourceId: "device" } },
  },
  version: 0,
};
test("offline stamps and source identity survive durable rehydration", async () => {
  const f = fixture();
  await f.storage.setItem("sync", saved);
  expect(await f.storage.getItem("sync")).toEqual(saved);
  expect(f.report).toHaveBeenLastCalledWith(false);
});
test("exceeding the network budget preserves offline changes locally", async () => {
  const f = fixture();
  const entries = Object.fromEntries(
    Array.from({ length: 100 }, (_, i) => [
      `field-${i}`,
      { value: "x".repeat(4000), clock: i, sourceId: "device" },
    ]),
  );
  expect(SidebarSyncEntriesSchema.safeParse(entries).success).toBe(false);
  await f.storage.setItem("sync", { state: { sourceId: "device", entries }, version: 0 });
  expect((await f.storage.getItem("sync"))?.state.entries).toEqual(entries);
  expect(f.backing.removeItem).not.toHaveBeenCalled();
});
test("invalid and failed writes keep the last durable copy and show a save warning", async () => {
  const f = fixture();
  await f.storage.setItem("sync", saved);
  await f.storage.setItem("sync", { state: { ...saved.state, sourceId: "" }, version: 0 });
  expect(await f.storage.getItem("sync")).toEqual(saved);
  expect(f.report).toHaveBeenLastCalledWith(true);
  f.backing.setItem.mockRejectedValueOnce(new Error("disk unavailable"));
  await f.storage.setItem("sync", saved);
  expect(f.report).toHaveBeenLastCalledWith(true);
  expect(await f.storage.getItem("sync")).toEqual(saved);
  await f.storage.setItem("sync", saved);
  expect(f.report).toHaveBeenLastCalledWith(false);
});
