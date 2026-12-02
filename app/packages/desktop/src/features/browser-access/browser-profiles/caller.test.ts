import { expect, it, vi } from "vitest";
import { createBrowserProfilesCallerGate } from "./caller.js";
import { installBrowserProfilesIpc } from "./integration.js";
import { BrowserProfilesManager } from "./manager.js";
import { fixture } from "./testing.js";
import type { BrowserProfilesResponse } from "./contracts.js";

type Event = Parameters<ReturnType<typeof createBrowserProfilesCallerGate>>[0];
function event(id: number, url = "paseo://app/", type = "window", child = false): Event {
  const mainFrame = { url };
  return {
    sender: { id, mainFrame, getType: () => type, getURL: () => url, isDestroyed: () => false },
    senderFrame: child ? { url } : mainFrame,
  } as unknown as Event;
}

it("production local-window gate denies remote apps, child frames and unowned windows before request parsing", async () => {
  const manager = await BrowserProfilesManager.open(fixture().deps);
  const list = vi.spyOn(manager, "list");
  const chooseCookieFile = vi.fn(async () => null),
    readCookieFile = vi.fn(async () => "");
  const owned = new Set([1]);
  const gate = createBrowserProfilesCallerGate({
    expectedAppUrl: "paseo://app",
    isOwnedWindow: (id) => owned.has(id),
  });
  let request!: (event: Event, raw: unknown) => Promise<BrowserProfilesResponse>;
  installBrowserProfilesIpc({
    manager,
    requireCaller: gate,
    chooseCookieFile,
    readCookieFile,
    ipcMain: {
      handle: (_channel, handler) => {
        request = handler;
      },
      removeHandler: () => {},
    },
  });
  const raw = new Proxy(
    {},
    {
      get() {
        throw new Error("parsed before native admission");
      },
    },
  );
  for (const caller of [
    event(1, "https://remote-app.test", "webview"),
    event(1, "https://remote-app.test"),
    event(1, "paseo://app", "window", true),
    event(2),
  ]) {
    expect(await request(caller, raw)).toMatchObject({ ok: false });
  }
  expect(list).not.toHaveBeenCalled();
  expect(chooseCookieFile).not.toHaveBeenCalled();
  expect(readCookieFile).not.toHaveBeenCalled();
  expect(await request(event(1), { action: "list" })).toMatchObject({ ok: true });
  owned.delete(1);
  expect(await request(event(1), { action: "list" })).toMatchObject({
    ok: false,
    code: "BROWSER_PROFILE_CALLER_DENIED",
  });
  expect(list).toHaveBeenCalledOnce();
});

it("treats a trusted owned viewer route as local device authority, never as a remote guest grant", () => {
  const gate = createBrowserProfilesCallerGate({
    expectedAppUrl: "paseo://app",
    isOwnedWindow: (id) => id === 1,
  });
  expect(gate(event(1, "paseo://app/viewer"))).toEqual({ id: 1 });
  expect(() => gate(event(1, "https://remote-app.test/viewer", "webview"))).toThrow();
});
