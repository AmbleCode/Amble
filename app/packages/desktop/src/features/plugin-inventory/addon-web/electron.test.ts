import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  ADDON_WEB_RELAY_CHANNEL,
  addonWebPartition,
  isolatedAddonForSource,
  setupAddonWebGuests,
} from "./electron.js";
import { addonWebContentPolicy, addonWebFrameSources } from "./index.js";

const guests = () =>
  setupAddonWebGuests({
    scheme: "paseo",
    respond: () => null,
    profiles: () => ({
      cached: (id) =>
        id === "amble-daw"
          ? { host: "addon-amble-daw", isolated: true, scriptEval: false, midi: true }
          : null,
      resolve: async () => null,
    }),
    warn: vi.fn(),
    guestPreloadPath: "/app/guest-preload.js",
  });

describe("isolated add-on web views", () => {
  it("accepts only the entry page of an isolated add-on, with its own partition", () => {
    const partition = addonWebPartition("amble-daw");
    expect(isolatedAddonForSource("paseo", "paseo://addon-amble-daw/index.html")).toBe("amble-daw");
    for (const src of [
      "paseo://addon-amble-daw/other.html",
      "paseo://addon-amble-daw/index.html?x=1",
      "paseo://addon-amble-daw/index.html#x",
      "paseo://addon-video-editor/index.html",
      "paseo://app/index.html",
      "https://addon-amble-daw/index.html",
      "",
    ]) {
      expect(isolatedAddonForSource("paseo", src), src).toBeNull();
    }
    const view = guests();
    expect(view.allowAttach({ src: "paseo://addon-amble-daw/index.html", partition })).toBe(true);
    expect(
      view.allowAttach({ src: "paseo://addon-amble-daw/index.html", partition: "persist:x" }),
    ).toBe(false);
    expect(view.allowAttach({ src: "paseo://addon-amble-daw/index.html" })).toBe(false);
  });

  it("replaces what the page asked for and drops other attributes", () => {
    const prefs: Record<string, unknown> = {
      nodeIntegration: true,
      preload: "/evil.js",
      preloadURL: "x",
    };
    const params: Record<string, string> = {
      src: "paseo://addon-amble-daw/index.html",
      partition: addonWebPartition("amble-daw"),
      allowpopups: "true",
      webpreferences: "nodeIntegration=yes",
    };
    guests().configureAttach(prefs as never, params);
    expect(prefs).toMatchObject({
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webviewTag: false,
      preload: "/app/guest-preload.js",
    });
    expect("preloadURL" in prefs).toBe(false);
    expect(Object.keys(params).sort()).toEqual(["partition", "src"]);
  });

  it("cancels every request outside the add-on's own origin and refuses permissions except MIDI", () => {
    let onBefore: ((d: { url: string }, cb: (r: { cancel: boolean }) => void) => void) | undefined;
    let request: ((c: unknown, p: string, cb: (ok: boolean) => void) => void) | undefined;
    const session = {
      setProxy: vi.fn(async () => {}),
      webRequest: { onBeforeRequest: (fn: typeof onBefore) => (onBefore = fn) },
      protocol: { handle: vi.fn() },
      setPermissionRequestHandler: (fn: typeof request) => (request = fn),
      setPermissionCheckHandler: vi.fn(),
      setDevicePermissionHandler: vi.fn(),
      on: vi.fn(),
    };
    const view = guests();
    view.prepareSessions(() => session as never);
    view.allowAttach({
      src: "paseo://addon-amble-daw/index.html",
      partition: addonWebPartition("amble-daw"),
    });
    const cancelled = (url: string) => {
      let result: { cancel: boolean } | undefined;
      onBefore!({ url }, (r) => (result = r));
      return result!.cancel;
    };
    expect(cancelled("paseo://addon-amble-daw/main.js")).toBe(false);
    expect(cancelled("blob:paseo://addon-amble-daw/1")).toBe(false);
    expect(cancelled("data:text/plain,hi")).toBe(false);
    expect(cancelled("https://assets.opendaw.studio/x")).toBe(true);
    expect(cancelled("paseo://app/index.html")).toBe(true);
    expect(cancelled("paseo://addon-video-editor/index.html")).toBe(true);
    const asked = (permission: string) => {
      let ok: boolean | undefined;
      request!(null, permission, (value) => (ok = value));
      return ok;
    };
    expect(asked("midi")).toBe(true);
    expect(asked("media")).toBe(false);
    expect(Object.keys(session).length).toBeGreaterThan(0);
    expect(asked("geolocation")).toBe(false);
  });

  function proxiedSession(setProxy: () => Promise<void>) {
    let serve: ((request: { url: string }) => Promise<Response>) | undefined;
    const session = {
      setProxy: vi.fn(setProxy),
      webRequest: { onBeforeRequest: vi.fn() },
      protocol: { handle: (_scheme: string, fn: typeof serve) => (serve = fn) },
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn(),
      setDevicePermissionHandler: vi.fn(),
      on: vi.fn(),
    };
    const view = setupAddonWebGuests({
      scheme: "paseo",
      respond: async () => new Response("page"),
      profiles: () => null,
      warn: vi.fn(),
      guestPreloadPath: "/app/guest-preload.js",
    });
    view.prepareSessions(() => session as never);
    view.allowAttach({
      src: "paseo://addon-amble-daw/index.html",
      partition: addonWebPartition("amble-daw"),
    });
    return { session, load: () => serve!({ url: "paseo://addon-amble-daw/index.html" }) };
  }

  it("sends all of a guest's traffic, loopback included, to a proxy that reaches nothing", async () => {
    let applied: () => void = () => {};
    const { session, load } = proxiedSession(
      () => new Promise<void>((resolve) => (applied = resolve)),
    );
    expect(session.setProxy).toHaveBeenCalledWith({
      mode: "fixed_servers",
      proxyRules: "http://proxy.invalid:9",
      proxyBypassRules: "<-loopback>",
    });
    // No page, so no page script, until the proxy is in place.
    let served = false;
    const page = load().then((response) => {
      served = true;
      return response;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(served).toBe(false);
    applied();
    expect(await (await page).text()).toBe("page");
  });

  it("serves no page when the proxy cannot be set", async () => {
    const { load } = proxiedSession(async () => {
      throw new Error("no proxy");
    });
    expect((await load()).status).toBe(404);
  });

  it("keeps the preload's channel in step", () => {
    const source = readFileSync(new URL("./guest-preload.ts", import.meta.url), "utf8");
    expect(source).toContain(`const CHANNEL = "${ADDON_WEB_RELAY_CHANNEL}"`);
  });

  it("allows eval only when the plugin was approved for it, and frames only built-in add-ons", () => {
    expect(addonWebContentPolicy(["paseo:"], { scriptEval: true })).toContain("'unsafe-eval'");
    expect(addonWebContentPolicy(["paseo:"])).not.toContain("'unsafe-eval'");
    expect(addonWebFrameSources("paseo")).toEqual(["paseo://addon-video-editor"]);
  });
});
