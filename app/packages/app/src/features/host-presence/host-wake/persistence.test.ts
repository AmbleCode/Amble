import { describe, expect, it, vi } from "vitest";
import { createHostWakePersistence, HOST_WAKE_STORAGE_KEY, type WakeStorage } from "./persistence";
import { NO_WAKE } from "./contract";

const GRANT = {
  allowed: true,
  targets: [{ mac: "02:11:22:33:44:55", broadcast: "192.168.1.255" }],
};

function storage() {
  const values = new Map<string, string>();
  const port: WakeStorage = {
    getItem: vi.fn(async (key) => values.get(key) ?? null),
    setItem: vi.fn(async (key, value) => {
      values.set(key, value);
    }),
    removeItem: vi.fn(async (key) => {
      values.delete(key);
    }),
  };
  return { values, port };
}

describe("saved wake setup", () => {
  it("survives a new client instance, scoped to account and computer", async () => {
    const disk = storage();
    await createHostWakePersistence(disk.port).save("user-a", "host-a", GRANT);
    const restarted = createHostWakePersistence(disk.port);
    expect(await restarted.read("user-a", "host-a")).toEqual(GRANT);
    expect(await restarted.read("user-b", "host-a")).toBe(NO_WAKE);
    expect(await restarted.read("user-a", "host-b")).toBe(NO_WAKE);
  });

  it("account removal clears disk even before any host was hydrated", async () => {
    const disk = storage();
    const first = createHostWakePersistence(disk.port);
    await first.save("user-a", "host-a", GRANT);
    disk.values.set("unrelated-preference", "keep");
    await createHostWakePersistence(disk.port).clear();
    expect(await createHostWakePersistence(disk.port).read("user-a", "host-a")).toBe(NO_WAKE);
    expect(disk.values.get("unrelated-preference")).toBe("keep");
  });

  it("serializes removal behind an in-flight write without resurrecting setup", async () => {
    const disk = storage();
    let finish!: () => void;
    disk.port.setItem = vi.fn(
      (key, value) =>
        new Promise<void>((resolve) => {
          finish = () => {
            disk.values.set(key, value);
            resolve();
          };
        }),
    );
    const subject = createHostWakePersistence(disk.port);
    const write = subject.save("user-a", "host-a", GRANT);
    await vi.waitFor(() => expect(disk.port.setItem).toHaveBeenCalledOnce());
    const queued = subject.save("user-a", "host-b", GRANT);
    const clear = subject.clear();
    finish();
    await Promise.all([write, queued, clear]);
    expect(disk.values.has(HOST_WAKE_STORAGE_KEY)).toBe(false);
    expect(await createHostWakePersistence(disk.port).read("user-a", "host-a")).toBe(NO_WAKE);
  });

  it("host removal and denial remove only that host", async () => {
    const disk = storage();
    const subject = createHostWakePersistence(disk.port);
    await subject.save("user-a", "host-a", GRANT);
    await subject.save("user-a", "host-b", GRANT);
    await subject.forget("host-a");
    const restarted = createHostWakePersistence(disk.port);
    expect(await restarted.read("user-a", "host-a")).toBe(NO_WAKE);
    expect(await restarted.read("user-a", "host-b")).toEqual(GRANT);
  });

  it.each([
    "bad json",
    JSON.stringify({ version: 2, entries: [] }),
    "x".repeat(256_001),
    JSON.stringify({
      version: 1,
      entries: [
        {
          userId: "user-a",
          serverId: "host-a",
          grant: {
            allowed: true,
            targets: [{ mac: "02:11:22:33:44:55", broadcast: "8.8.8.8" }],
          },
        },
      ],
    }),
  ])("rejects invalid stored setup %#", async (raw) => {
    const disk = storage();
    disk.values.set(HOST_WAKE_STORAGE_KEY, raw);
    expect(await createHostWakePersistence(disk.port).read("user-a", "host-a")).toBe(NO_WAKE);
  });

  it("fails closed when disk cannot be read", async () => {
    const disk = storage();
    disk.port.getItem = async () => {
      throw new Error("storage unavailable");
    };
    expect(await createHostWakePersistence(disk.port).read("user-a", "host-a")).toBe(NO_WAKE);
  });
});
