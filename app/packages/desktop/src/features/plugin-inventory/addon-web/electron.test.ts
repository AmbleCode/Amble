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
      webRequest: { onBeforeRequest: (fn: typeof onBefore) => (onBefore = fn) },
      protocol: { handle: vi.fn() },
      setPermissionRequestHandler: (fn: typeof request) => (request = fn),
      setPermissionCheckHandler: vi.fn(),
      setDevicePermissionHandler: vi.fn(),
      on: vi.fn(),
    };
    guests().prepareSessions(() => session as never);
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
    expect(asked("geolocation")).toBe(false);
  });

  it("keeps the preload's channel in step", () => {
    const source = readFileSync(new URL("./guest-preload.ts", import.meta.url), "utf8");
    expect(source).toContain(`const CHANNEL = "${ADDON_WEB_RELAY_CHANNEL}"`);
  });

  it("lets only the isolated add-on use eval, and lets the renderer frame its origin", () => {
    expect(addonWebContentPolicy(["paseo:"], { allowEval: true })).toContain("'unsafe-eval'");
    expect(addonWebContentPolicy(["paseo:"])).not.toContain("'unsafe-eval'");
    expect(addonWebFrameSources("paseo")).toContain("paseo://addon-amble-daw");
  });
});
