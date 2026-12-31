import { describe, expect, it, vi } from "vitest";

vi.mock("@/storage/legacy-key-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

const { usableShortcuts, useCarPlayShortcuts } = await import("./shortcuts");

describe("car shortcuts", () => {
  it("keeps at most eight", () => {
    for (let index = 0; index < 12; index += 1) useCarPlayShortcuts.getState().add();
    expect(useCarPlayShortcuts.getState().shortcuts).toHaveLength(8);
  });

  it("offers the car only those with a name and a prompt", () => {
    expect(
      usableShortcuts([
        { id: "a", title: "Brief me", prompt: "What happened today?" },
        { id: "b", title: "Empty", prompt: " " },
        { id: "c", title: "", prompt: "Hello" },
      ]).map((row) => row.id),
    ).toEqual(["a"]);
  });
});
