import { describe, expect, it, vi } from "vitest";
import { createStudioAsyncStorage } from "./browser";
import { readStudioRestoredTab } from "./index";
import {
  classifyStudioPersistenceKey,
  createStudioUiStatePort,
  readStudioUiState,
} from "../../../app/src/features/app-development/vscode-studio/persistence";

function stateApi(initial?: unknown) {
  let saved = initial;
  return {
    getState: () => saved,
    setState: vi.fn((next: unknown) => {
      saved = structuredClone(next);
    }),
  };
}
describe("Studio persistence boundaries and reload", () => {
  it("uses actual getState/setState for reviewed owner bytes and a fresh storage instance", async () => {
    const api = stateApi();
    const storage = createStudioAsyncStorage({ api });
    const raw = JSON.stringify({
      state: {
        drafts: {
          agent: {
            input: { text: "keep my draft", attachments: [] },
            lifecycle: "active",
            updatedAt: 8,
            version: 1,
          },
        },
      },
      version: 5,
    });
    await storage.setItem("amble-drafts", raw);
    expect(api.setState).toHaveBeenCalledTimes(1);
    expect(await createStudioAsyncStorage({ api }).getItem("amble-drafts")).toBe(raw);
    await storage.removeItem("amble-drafts");
    expect(await createStudioAsyncStorage({ api }).getItem("amble-drafts")).toBeNull();
  });
  it("keeps independent owners from overwriting each other and deletes only specified keys", async () => {
    const api = stateApi();
    const first = createStudioAsyncStorage({ api });
    const second = createStudioAsyncStorage({ api });
    await Promise.all([
      first.setItem("panel-state", "panel bytes"),
      second.setItem("amble-drafts", "draft bytes"),
    ]);
    expect(await second.multiGet(["panel-state", "amble-drafts"])).toEqual([
      ["panel-state", "panel bytes"],
      ["amble-drafts", "draft bytes"],
    ]);
    await first.removeItem("panel-state");
    expect(await second.getItem("amble-drafts")).toBe("draft bytes");
  });
  it("leaves registry, pairing, account and provider secret keys entirely in injected private backing", async () => {
    const api = stateApi();
    const values = new Map<string, string>();
    const fallback = {
      getItem: vi.fn(async (key: string) => values.get(key) ?? null),
      setItem: vi.fn(async (key: string, value: string) => {
        values.set(key, value);
      }),
      removeItem: vi.fn(async (key: string) => {
        values.delete(key);
      }),
      getAllKeys: async () => [...values.keys()],
    };
    const storage = createStudioAsyncStorage({ api, fallback });
    for (const key of [
      "@amble:daemon-registry",
      "owner-pairing",
      "account-token",
      "provider-api-key",
    ]) {
      await storage.setItem(key, "fake-private-fixture");
      expect(await storage.getItem(key)).toBe("fake-private-fixture");
    }
    expect(api.setState).not.toHaveBeenCalled();
    await storage.setItem("panel-state", "ui");
    await storage.clear();
    expect(values.size).toBe(4);
    expect(await storage.getItem("panel-state")).toBeNull();
    expect(JSON.stringify(api.getState())).not.toContain("fake-private-fixture");
  });
  it("admits scoped existing file draft keys and refuses traversal/outside/credential paths", () => {
    const key = (cwd: string, path: string) =>
      "amble.file-draft.v1:" + JSON.stringify(["host-a", cwd, path]);
    expect(classifyStudioPersistenceKey(key("/project", "src/main.ts"))).toBe("file-draft");
    expect(classifyStudioPersistenceKey(key("C:\\project", "C:\\project\\main.ts"))).toBe(
      "file-draft",
    );
    for (const path of [
      "../other.ts",
      "/other/main.ts",
      ".env",
      "keys/private.pem",
      "credentials.json",
    ])
      expect(classifyStudioPersistenceKey(key("/project", path))).toBe("private-owner");
    expect(classifyStudioPersistenceKey("amble.file-draft.v1:invalid")).toBe("private-owner");
  });
  it("rejects oversize writes atomically without exposing values or destroying prior work", async () => {
    const api = stateApi();
    const storage = createStudioAsyncStorage({ api });
    await storage.setItem("amble-drafts", "saved");
    await expect(
      storage.setItem("amble-drafts", "private-value".repeat(400000)),
    ).rejects.toMatchObject({
      code: "AMBLE_STUDIO_PERSISTENCE_LIMIT",
      message: "AMBLE_STUDIO_PERSISTENCE_LIMIT",
    });
    expect(await storage.getItem("amble-drafts")).toBe("saved");
    const fail = stateApi(api.getState());
    fail.setState.mockImplementation(() => {
      throw new Error("private credential failure");
    });
    await expect(
      createStudioAsyncStorage({ api: fail }).setItem("amble-drafts", "new"),
    ).rejects.toMatchObject({
      code: "AMBLE_STUDIO_PERSISTENCE_FAILED",
      message: "AMBLE_STUDIO_PERSISTENCE_FAILED",
    });
    expect(await createStudioAsyncStorage({ api: fail }).getItem("amble-drafts")).toBe("saved");
  });
  it("validates serializer trust and excludes inadmissible legacy keys without logging content", () => {
    const state = {
      version: 1,
      entries: { "amble-drafts": "owner draft", "account-token": "private" },
    };
    expect(
      readStudioRestoredTab({ isTrusted: () => true, state, route: "/settings" }),
    ).toMatchObject({
      route: "/settings",
      ui: { namespace: "amble.studio.ui", version: 2, entries: { "amble-drafts": "owner draft" } },
    });
    expect(readStudioRestoredTab({ isTrusted: () => false, state }).ui.entries).toEqual({});
    expect(() =>
      readStudioUiState({ namespace: "amble.studio.ui", version: 99, entries: {} }),
    ).toThrow("AMBLE_STUDIO_PERSISTENCE_VERSION");
  });
  it("never reads a private owner value while filtering legacy state", () => {
    const entries = { "amble-drafts": "approved" };
    const readSecret = vi.fn(() => {
      throw new Error("private value must stay untouched");
    });
    Object.defineProperty(entries, "account-token", { enumerable: true, get: readSecret });
    expect(readStudioUiState({ version: 1, entries }).entries).toEqual({
      "amble-drafts": "approved",
    });
    expect(readSecret).not.toHaveBeenCalled();
  });
  it("supports owner bulk methods and callback errors with no public postMessage bridge", async () => {
    const api = stateApi();
    const storage = createStudioAsyncStorage({ api });
    const callback = vi.fn();
    await storage.multiSet(
      [
        ["panel-state", "{}"],
        ["@amble:app-settings", '{"theme":"dark"}'],
      ],
      callback,
    );
    expect(callback).toHaveBeenCalledWith(null, undefined);
    await storage.mergeItem("@amble:app-settings", '{"density":"compact"}');
    expect(await storage.getItem("@amble:app-settings")).toBe(
      '{"theme":"dark","density":"compact"}',
    );
    await storage.multiRemove(["panel-state"]);
    expect(await storage.getAllKeys()).toEqual(["@amble:app-settings"]);
    await expect(storage.setItem("account-token", "private", callback)).rejects.toThrow(
      "AMBLE_STUDIO_PERSISTENCE_PRIVATE_OWNER_REQUIRED",
    );
  });
  it("does not report a disallowed new state mutation as a successful save", () => {
    const api = stateApi();
    const port = createStudioUiStatePort(api);
    const insertPrivateKey = (entries: Record<string, string>) => {
      entries["provider-api-key"] = "private";
    };
    expect(() => port.mutate(insertPrivateKey)).toThrow("AMBLE_STUDIO_PERSISTENCE_SCOPE");
    expect(api.setState).not.toHaveBeenCalled();
  });
});
