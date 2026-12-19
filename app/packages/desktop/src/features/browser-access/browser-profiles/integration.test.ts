import { describe, expect, it, vi } from "vitest";
import { installBrowserProfilesIpc } from "./integration.js";
import { BrowserProfilesManager } from "./manager.js";
import { cookie, fixture } from "./testing.js";
import type { BrowserProfilesResponse } from "./contracts.js";

async function ipcFixture() {
  const env = fixture();
  const manager = await BrowserProfilesManager.open(env.deps);
  let handle!: (
    event: { id: number; allowed: boolean },
    raw: unknown,
  ) => Promise<BrowserProfilesResponse>;
  const removeHandler = vi.fn();
  const chooseCookieFile = vi.fn(async () => "private-file-location");
  const readCookieFile = vi.fn(async () =>
    JSON.stringify([cookie("example.com", "private-name", "private-value")]),
  );
  const requireCaller = vi.fn((event: { id: number; allowed: boolean }) => {
    if (!event.allowed) throw new Error("denied private-file-location");
    return { id: event.id };
  });
  const dispose = installBrowserProfilesIpc({
    ipcMain: {
      handle: (_channel, handler) => {
        handle = handler;
      },
      removeHandler,
    },
    manager,
    chooseCookieFile,
    readCookieFile,
    requireCaller,
  });
  return {
    env,
    manager,
    request: (raw: unknown, event = { id: 1, allowed: true }) => handle(event, raw),
    chooseCookieFile,
    readCookieFile,
    requireCaller,
    removeHandler,
    dispose,
  };
}

describe("browser profile IPC boundary", () => {
  it("runs the injected caller gate before parsing, metadata or file access", async () => {
    const ipc = await ipcFixture();
    const raw = new Proxy(
      {},
      {
        get() {
          throw new Error("request parsed before authorization");
        },
      },
    );
    const result = await ipc.request(raw, { id: 44, allowed: false });
    expect(result).toMatchObject({ ok: false, code: "BROWSER_PROFILE_CALLER_DENIED" });
    expect(JSON.stringify(result)).not.toContain("private-file-location");
    expect(ipc.chooseCookieFile).not.toHaveBeenCalled();
    expect(ipc.readCookieFile).not.toHaveBeenCalled();
  });
  it("requires explicit clone/delete/import confirmation and rejects arbitrary paths", async () => {
    const ipc = await ipcFixture();
    for (const request of [
      { action: "delete", profileId: "default" },
      { action: "clone", profileId: "default", name: "Clone" },
      { action: "create", name: "Bad colour", color: "chartreuse" },
      { action: "review-import", profileId: "default", path: "private-file-location" },
      { action: "apply-import", token: "bad", domains: ["example.com"] },
    ]) {
      expect(await ipc.request(request)).toMatchObject({
        ok: false,
        code: "BROWSER_PROFILE_REQUEST_INVALID",
      });
    }
    expect(ipc.chooseCookieFile).not.toHaveBeenCalled();
  });
  it("revalidates the native-picker caller and exposes only review metadata", async () => {
    const ipc = await ipcFixture();
    const result = await ipc.request({ action: "review-import", profileId: "default" });
    expect(result).toMatchObject({
      ok: true,
      data: { kind: "review", review: { domains: [{ domain: "example.com", count: 1 }] } },
    });
    expect(ipc.requireCaller).toHaveBeenCalledTimes(4);
    expect(JSON.stringify(result)).not.toMatch(/private-(name|value|file-location)/);
    ipc.dispose();
    expect(ipc.removeHandler).toHaveBeenCalledWith("paseo:browser:profiles");
  });
  it("stops after revocation while the file picker is open", async () => {
    const ipc = await ipcFixture();
    const event = { id: 1, allowed: true };
    ipc.chooseCookieFile.mockImplementation(async () => {
      event.allowed = false;
      return "private-file-location";
    });
    expect(
      await ipc.request({ action: "review-import", profileId: "default" }, event),
    ).toMatchObject({ ok: false });
    expect(ipc.readCookieFile).not.toHaveBeenCalled();
  });
  it("withholds outgoing metadata and success after authority ends during storage save", async () => {
    const ipc = await ipcFixture();
    const event = { id: 1, allowed: true };
    const save = ipc.env.deps.store.save;
    ipc.env.deps.store.save = async (metadata) => {
      await save(metadata);
      event.allowed = false;
    };
    const result = await ipc.request({ action: "create", name: "Authorized before save" }, event);
    expect(result).toMatchObject({ ok: false, code: "BROWSER_PROFILE_CALLER_DENIED" });
    expect(JSON.stringify(result)).not.toContain("Authorized before save");
    // The disk operation had already started with permission. Its actual result
    // remains available to a later authorized caller rather than being fabricated.
    expect(ipc.manager.list().map((profile) => profile.name)).toContain("Authorized before save");
  });
  it("completes create/review/import/list/delete using the production handler", async () => {
    const ipc = await ipcFixture();
    const created = await ipc.request({
      action: "create",
      name: "Customer",
      color: "orange",
    });
    if (!created.ok || created.data.kind !== "profile") throw new Error("missing profile");
    const profile = created.data.profile;
    expect(profile.color).toBe("orange");
    const renamed = await ipc.request({
      action: "rename",
      profileId: profile.id,
      name: "Customer renamed",
      color: "blue",
    });
    expect(renamed).toMatchObject({ ok: true, data: { profile: { color: "blue" } } });
    const review = await ipc.request({ action: "review-import", profileId: profile.id });
    if (!review.ok || review.data.kind !== "review") throw new Error("missing review");
    expect(
      await ipc.request({
        action: "apply-import",
        token: review.data.review.token,
        domains: ["example.com"],
        confirmReplace: true,
      }),
    ).toMatchObject({ ok: true, data: { kind: "imported", count: 1 } });
    expect(await ipc.env.deps.fromPartition(profile.partition).cookies.get({})).toHaveLength(1);
    expect(
      await ipc.request({ action: "delete", profileId: profile.id, confirm: true }),
    ).toMatchObject({ ok: true, data: { kind: "deleted" } });
    expect(ipc.manager.list()).toHaveLength(1);
  });
});
