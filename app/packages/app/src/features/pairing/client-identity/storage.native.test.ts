import { beforeEach, expect, test, vi } from "vitest";
const storage = vi.hoisted(() => ({ value: null as string | null, available: true, fail: false }));
vi.mock("expo-secure-store", () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: "device-only",
  isAvailableAsync: async () => storage.available,
  getItemAsync: async () => storage.value,
  setItemAsync: async (_name: string, value: string) => {
    if (storage.fail) throw new Error();
    storage.value = value;
  },
}));
beforeEach(() => {
  vi.resetModules();
  storage.value = null;
  storage.available = true;
  storage.fail = false;
});
test("native persists dedicated signing seed before returning and retains key after reload", async () => {
  const first = await (await import("./index.native")).installationIdentity();
  expect(storage.value).toBe(first.seed);
  vi.resetModules();
  const second = await (await import("./index.native")).installationIdentity();
  expect(second.publicKey).toBe(first.publicKey);
});
test("native failed secure write does not return a key and corruption does not regenerate", async () => {
  storage.fail = true;
  await expect((await import("./index.native")).installationIdentity()).rejects.toThrow(
    "PAIRING_IDENTITY_STORAGE_UNAVAILABLE",
  );
  storage.fail = false;
  storage.value = "corrupt";
  await expect((await import("./index.native")).installationIdentity()).rejects.toThrow(
    "PAIRING_IDENTITY_STORAGE_UNAVAILABLE",
  );
  expect(storage.value).toBe("corrupt");
});
