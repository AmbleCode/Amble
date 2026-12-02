import { beforeEach, expect, test, vi } from "vitest";
import { useCustomSizeStore } from "./custom-store";

const storage = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      storage.set(key, value);
    },
    removeItem: async (key: string) => {
      storage.delete(key);
    },
  },
}));
beforeEach(async () => {
  await useCustomSizeStore.persist.rehydrate();
  useCustomSizeStore.setState({ sizes: [] });
});
test("saves, rehydrates and removes a device-local template without duplicate retry entries", async () => {
  const draft = { name: "Checkout kiosk", width: "720", height: "1080" };
  const result = useCustomSizeStore.getState().add(draft);
  expect(result.size).toMatchObject({ name: "Checkout kiosk", width: 720, height: 1080 });
  expect(useCustomSizeStore.getState().add(draft).error).toContain("already uses");
  await expect
    .poll(() => JSON.parse(storage.get("amble-preview-custom-sizes")!).state.sizes.length)
    .toBe(1);
  const raw = storage.get("amble-preview-custom-sizes")!;
  useCustomSizeStore.setState({ sizes: [] });
  await Promise.resolve();
  storage.set("amble-preview-custom-sizes", raw);
  await useCustomSizeStore.persist.rehydrate();
  expect(useCustomSizeStore.getState().sizes).toEqual([result.size]);
  useCustomSizeStore.getState().remove(result.size!.id);
  expect(useCustomSizeStore.getState().sizes).toEqual([]);
});
test("invalid storage is discarded and invalid edits cannot create a template", async () => {
  storage.set(
    "amble-preview-custom-sizes",
    JSON.stringify({
      state: { sizes: [{ id: "x", name: "x", width: 100000, height: 500 }] },
      version: 0,
    }),
  );
  await useCustomSizeStore.persist.rehydrate();
  expect(useCustomSizeStore.getState().sizes).toEqual([]);
  expect(
    useCustomSizeStore.getState().add({ name: "x", width: "500.5", height: "800" }).error,
  ).toContain("160 to 3840");
  expect(useCustomSizeStore.getState().sizes).toEqual([]);
});
