import { beforeEach, expect, test, vi } from "vitest";
import { loadSavedPublishSource, savePublishSource } from "./saved-source";

const storage = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      storage.set(key, value);
    },
  },
}));

beforeEach(() => storage.clear());

test("the selected default branch survives a new read and stays scoped to its host and project", async () => {
  await savePublishSource("host-a", "/project", {
    sourceChoice: "branch",
    branch: "release/2.0",
  });
  expect(await loadSavedPublishSource("host-a", "/project")).toEqual({
    sourceChoice: "branch",
    branch: "release/2.0",
  });
  expect(await loadSavedPublishSource("host-b", "/project")).toBeNull();
  expect(await loadSavedPublishSource("host-a", "/other")).toBeNull();
});
