import { beforeEach, describe, expect, it, vi } from "vitest";
import { readPreviewDefaultScript, usePreviewDefaultScripts } from "./store";
import { previewProjectKey } from "../targets/model";

const memory = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => memory.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      memory.set(key, value);
    },
    removeItem: async (key: string) => {
      memory.delete(key);
    },
  },
}));

beforeEach(async () => {
  await usePreviewDefaultScripts.persist.rehydrate();
  memory.clear();
  usePreviewDefaultScripts.setState({ byProject: {} });
});

describe("preview default script store", () => {
  it("keeps one default per host and project", () => {
    const hostA = previewProjectKey("host-a", "project-a");
    const hostB = previewProjectKey("host-b", "project-a");
    usePreviewDefaultScripts.getState().set(hostA, "web");
    usePreviewDefaultScripts.getState().set(hostB, "mobile");
    expect(readPreviewDefaultScript("host-a", "project-a")).toBe("web");
    expect(readPreviewDefaultScript("host-b", "project-a")).toBe("mobile");
  });

  it("replaces the default rather than accumulating names", () => {
    const key = previewProjectKey("host-a", "project-a");
    usePreviewDefaultScripts.getState().set(key, "web");
    usePreviewDefaultScripts.getState().set(key, "admin");
    expect(Object.keys(usePreviewDefaultScripts.getState().byProject)).toEqual([key]);
    expect(readPreviewDefaultScript("host-a", "project-a")).toBe("admin");
  });

  it("clears a default without disturbing another project", () => {
    const kept = previewProjectKey("host-a", "project-b");
    usePreviewDefaultScripts.getState().set(kept, "web");
    usePreviewDefaultScripts.getState().set(previewProjectKey("host-a", "project-a"), "web");
    usePreviewDefaultScripts.getState().clear(previewProjectKey("host-a", "project-a"));
    expect(readPreviewDefaultScript("host-a", "project-a")).toBeUndefined();
    expect(readPreviewDefaultScript("host-a", "project-b")).toBe("web");
  });

  it("ignores clearing a default that was never set", () => {
    const before = usePreviewDefaultScripts.getState().byProject;
    usePreviewDefaultScripts.getState().clear(previewProjectKey("host-a", "project-a"));
    expect(usePreviewDefaultScripts.getState().byProject).toBe(before);
  });

  it("rehydrates a valid persisted default and rejects malformed saved names", async () => {
    const key = previewProjectKey("h", "p");
    usePreviewDefaultScripts.getState().set(key, "admin");
    const saved = memory.get("amble-preview-default-script-v1")!;
    usePreviewDefaultScripts.setState({ byProject: {} });
    memory.set("amble-preview-default-script-v1", saved);
    await usePreviewDefaultScripts.persist.rehydrate();
    expect(readPreviewDefaultScript("h", "p")).toBe("admin");
    usePreviewDefaultScripts.setState({ byProject: {} });
    memory.set(
      "amble-preview-default-script-v1",
      JSON.stringify({ state: { byProject: { [key]: { scriptName: 42 } } }, version: 0 }),
    );
    await usePreviewDefaultScripts.persist.rehydrate();
    expect(readPreviewDefaultScript("h", "p")).toBeUndefined();
  });

  it("rejects a blank name rather than storing an unusable default", () => {
    expect(() =>
      usePreviewDefaultScripts.getState().set(previewProjectKey("h", "p"), "  "),
    ).toThrow();
  });
});
