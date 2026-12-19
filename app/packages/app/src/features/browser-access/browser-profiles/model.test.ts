import { describe, expect, it, vi } from "vitest";
import { openBrowserProfilesForm, switchBrowserProfile } from "./model";
import type {
  BrowserIdentity,
  BrowserProfilesBridge,
  BrowserProfilesRequest,
  BrowserProfilesResponse,
} from "./contracts";

const profile: BrowserIdentity = {
  id: "test",
  name: "Customer",
  partition: "persist:test",
  activeTabs: 0,
};
const success: BrowserProfilesResponse = { ok: true, data: { kind: "profile", profile } };
const bridge = (response: BrowserProfilesResponse = success): BrowserProfilesBridge => ({
  request: vi.fn(async () => response),
});

describe("browser identity switching and form lifetime", () => {
  it("keeps the active guest unchanged on a denied or failed resolve", async () => {
    const replaceGuest = vi.fn();
    const target = {
      browserId: "browser-a",
      currentProfileId: "default",
      isCurrent: () => true,
      replaceGuest,
    };
    await expect(
      switchBrowserProfile(
        bridge({ ok: false, code: "DENIED", message: "Access denied" }),
        "test",
        target,
      ),
    ).rejects.toThrow("Access denied");
    expect(replaceGuest).not.toHaveBeenCalled();
  });
  it("drops a stale switch after changing project or browser tab", async () => {
    let resolve!: (value: BrowserProfilesResponse) => void;
    let current = true;
    const api: BrowserProfilesBridge = {
      request: () =>
        new Promise((done) => {
          resolve = done;
        }),
    };
    const replaceGuest = vi.fn();
    const pending = switchBrowserProfile(api, "test", {
      browserId: "browser-a",
      currentProfileId: "default",
      isCurrent: () => current,
      replaceGuest,
    });
    current = false;
    resolve(success);
    await expect(pending).rejects.toMatchObject({ code: "BROWSER_PROFILE_SWITCH_STALE" });
    expect(replaceGuest).not.toHaveBeenCalled();
  });
  it("preserves no-op tabs and gives the replacement owner a final freshness check", async () => {
    const api = bridge();
    const replaceGuest = vi.fn(async (_profile: BrowserIdentity, isCurrent: () => boolean) => {
      expect(isCurrent()).toBe(true);
    });
    await switchBrowserProfile(api, "default", {
      browserId: "browser-a",
      currentProfileId: "default",
      isCurrent: () => true,
      replaceGuest,
    });
    expect(api.request).not.toHaveBeenCalled();
    await switchBrowserProfile(api, "test", {
      browserId: "browser-a",
      currentProfileId: "default",
      isCurrent: () => true,
      replaceGuest,
    });
    expect(replaceGuest).toHaveBeenCalledOnce();
  });
  it("preserves name drafts across refresh and failed create, and prevents duplicate submits", async () => {
    let resolve!: (value: BrowserProfilesResponse) => void;
    const request = vi.fn(async (input: BrowserProfilesRequest) =>
      input.action === "list"
        ? ({ ok: true, data: { kind: "profiles", profiles: [profile] } } as BrowserProfilesResponse)
        : new Promise<BrowserProfilesResponse>((done) => {
            resolve = done;
          }),
    );
    const model = openBrowserProfilesForm({ request });
    await model.refresh();
    model.setName("Draft customer");
    const pending = model.create();
    void model.create();
    expect(request.mock.calls.filter(([input]) => input.action === "create")).toHaveLength(1);
    resolve({ ok: false, code: "OFFLINE", message: "Try again" });
    await pending;
    await model.refresh();
    expect(model.getState().name).toBe("Draft customer");
    model.close();
  });
  it("does not apply a cookie review to a newly selected profile or a closed form", async () => {
    let resolve!: (value: BrowserProfilesResponse) => void;
    const api: BrowserProfilesBridge = {
      request: async (input) =>
        input.action === "list"
          ? { ok: true, data: { kind: "profiles", profiles: [profile] } }
          : new Promise((done) => {
              resolve = done;
            }),
    };
    const model = openBrowserProfilesForm(api);
    await model.refresh();
    const pending = model.reviewImport();
    model.selectProfile("test");
    resolve({
      ok: true,
      data: {
        kind: "review",
        review: {
          token: "token",
          profileId: "default",
          domains: [{ domain: "example.com", count: 1 }],
          omissions: [],
          expiresAt: Date.now() + 10000,
        },
      },
    });
    await pending;
    expect(model.getState().review).toBeNull();
    model.close();
  });
  it("re-reads active-tab counts after an in-use refusal and keeps the refusal visible", async () => {
    let tabsOpened = false;
    const api: BrowserProfilesBridge = {
      request: async (input: BrowserProfilesRequest) => {
        if (input.action === "list") {
          return {
            ok: true,
            data: { kind: "profiles", profiles: [{ ...profile, activeTabs: tabsOpened ? 2 : 0 }] },
          };
        }
        tabsOpened = true;
        return { ok: false, code: "BROWSER_PROFILE_IN_USE", message: "Close all tabs." };
      },
    };
    const model = openBrowserProfilesForm(api, "test");
    await model.refresh();
    expect(model.getState().profiles[0]?.activeTabs).toBe(0);
    await model.remove(async () => true);
    await vi.waitFor(() => expect(model.getState().profiles[0]?.activeTabs).toBe(2));
    expect(model.getState().error).toContain("BROWSER_PROFILE_IN_USE");
    model.close();
  });
  it("clears the name field after create and clone, and reports clone omissions readably", async () => {
    const api: BrowserProfilesBridge = {
      request: async (input: BrowserProfilesRequest) => {
        if (input.action === "list")
          return { ok: true, data: { kind: "profiles", profiles: [profile] } };
        if (input.action === "clone")
          return {
            ok: true,
            data: {
              kind: "profile",
              profile,
              omissions: [
                { reason: "Local storage is not copied.", count: 1 },
                { reason: "Google cookies are device-bound; sign in directly.", count: 3 },
              ],
            },
          };
        return success;
      },
    };
    const model = openBrowserProfilesForm(api);
    await model.refresh();
    model.setName("Customer");
    const key = model.getState().nameKey;
    await model.create();
    expect(model.getState().name).toBe("");
    expect(model.getState().nameKey).toBe(key + 1);
    model.setName("Copy");
    await model.clone(async () => true);
    expect(model.getState().name).toBe("");
    expect(model.getState().status).toBe(
      "Cloned cookies to Customer. Local storage is not copied. Google cookies are device-bound; sign in directly. (3 cookies)",
    );
    model.close();
  });
  it("includes the chosen identity colour in create and rename requests", async () => {
    const requests: BrowserProfilesRequest[] = [];
    const api: BrowserProfilesBridge = {
      request: async (input) => {
        requests.push(input);
        if (input.action === "list")
          return { ok: true, data: { kind: "profiles", profiles: [profile] } };
        if (input.action === "create")
          return {
            ok: true,
            data: {
              kind: "profile",
              profile: { ...profile, id: "created", name: input.name, color: input.color },
            },
          };
        return success;
      },
    };
    const model = openBrowserProfilesForm(api, profile.id);
    await model.refresh();
    model.setName("Coloured");
    model.setColor("emerald");
    await model.create();
    model.selectProfile(profile.id);
    model.setName("Renamed");
    model.setColor("blue");
    await model.rename();
    expect(requests.find((request) => request.action === "create")).toMatchObject({
      name: "Coloured",
      color: "emerald",
    });
    expect(requests.find((request) => request.action === "rename")).toMatchObject({
      profileId: profile.id,
      name: "Renamed",
      color: "blue",
    });
    model.close();
  });
  it("names the source profile and the new profile in the clone confirmation", async () => {
    const api: BrowserProfilesBridge = {
      request: async (input: BrowserProfilesRequest) =>
        input.action === "list"
          ? { ok: true, data: { kind: "profiles", profiles: [profile] } }
          : success,
    };
    const model = openBrowserProfilesForm(api, profile.id);
    await model.refresh();
    model.setName("  Staging copy ");
    const confirm = vi.fn(async () => false);
    await model.clone(confirm);
    expect(confirm).toHaveBeenCalledWith({ source: profile.name, name: "Staging copy" });
    model.close();
  });
});
