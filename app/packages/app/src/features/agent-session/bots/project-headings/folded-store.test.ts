import { beforeEach, describe, expect, it, vi } from "vitest";

const memory = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => memory.get(key) ?? null,
    setItem: async (key: string, value: string) => void memory.set(key, value),
    removeItem: async (key: string) => void memory.delete(key),
  },
}));

import { useBotHeadingFoldStore } from "./folded-store";

const KEY = "amble-bots-folded-headings";

beforeEach(() => {
  memory.clear();
  useBotHeadingFoldStore.setState({ folded: [] });
});

describe("project heading folds", () => {
  it("folds and unfolds a heading by its key", () => {
    const { toggle } = useBotHeadingFoldStore.getState();
    toggle("project-a");
    toggle("other-bots");
    expect(useBotHeadingFoldStore.getState().folded).toEqual(["project-a", "other-bots"]);
    toggle("project-a");
    expect(useBotHeadingFoldStore.getState().folded).toEqual(["other-bots"]);
  });

  it("saves only the folded keys on this device", async () => {
    useBotHeadingFoldStore.getState().toggle("project-a");
    await vi.waitFor(() => expect(memory.has(KEY)).toBe(true));
    const saved = JSON.parse(memory.get(KEY)!) as { state: Record<string, unknown> };
    expect(saved.state).toEqual({ folded: ["project-a"] });
  });

  it("keeps at most 65 folds, dropping the oldest", () => {
    const { toggle } = useBotHeadingFoldStore.getState();
    for (let index = 0; index < 70; index += 1) toggle(`project-${index}`);
    const { folded } = useBotHeadingFoldStore.getState();
    expect(folded).toHaveLength(65);
    expect(folded[0]).toBe("project-5");
    expect(folded.at(-1)).toBe("project-69");
  });

  it("restores saved folds and ignores unreadable saved data", async () => {
    memory.set(KEY, JSON.stringify({ state: { folded: ["project-b"] }, version: 0 }));
    await useBotHeadingFoldStore.persist.rehydrate();
    expect(useBotHeadingFoldStore.getState().folded).toEqual(["project-b"]);

    useBotHeadingFoldStore.setState({ folded: [] });
    memory.set(KEY, JSON.stringify({ state: { folded: ["x".repeat(121)] }, version: 0 }));
    await useBotHeadingFoldStore.persist.rehydrate();
    expect(useBotHeadingFoldStore.getState().folded).toEqual([]);
  });
});
