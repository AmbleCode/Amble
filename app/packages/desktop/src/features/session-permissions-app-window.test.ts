import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import {
  APP_WINDOW_PERMISSION_NEEDS,
  installAppSessionPermissions,
  type PermissionSessionLike,
} from "./session-permissions";

function appWindowSession() {
  let check!: NonNullable<Parameters<PermissionSessionLike["setPermissionCheckHandler"]>[0]>;
  let request!: NonNullable<Parameters<PermissionSessionLike["setPermissionRequestHandler"]>[0]>;
  installAppSessionPermissions(
    {
      setPermissionCheckHandler: (handler) => {
        check = handler!;
      },
      setPermissionRequestHandler: (handler) => {
        request = handler!;
      },
      setDevicePermissionHandler: vi.fn(),
    },
    { trustedOrigin: "amble://app", ...APP_WINDOW_PERMISSION_NEEDS },
  );
  const contents = { getType: () => "window", getURL: () => "amble://app/chat" };
  const main = { isMainFrame: true, requestingUrl: "amble://app/chat" };
  return {
    asks(permission: string, details: object = main, from: object | null = contents): boolean {
      let granted = false;
      request(
        from as never,
        permission as never,
        (value) => {
          granted = value;
        },
        details as never,
      );
      return granted;
    },
    checks(permission: string, details: object = main, from: object | null = contents): boolean {
      return check(from as never, permission, "amble://app/", details as never);
    },
  };
}

describe("the app window's permissions", () => {
  it.each([
    "notifications",
    "clipboard-read",
    "clipboard-sanitized-write",
    "fullscreen",
    "pointerLock",
    "keyboardLock",
    "screen-wake-lock",
    "fileSystem",
    "local-network-access",
    "local-network",
    "loopback-network",
  ])("keeps %s for the app's own page", (permission) => {
    const session = appWindowSession();
    expect(session.asks(permission)).toBe(true);
    expect(session.checks(permission)).toBe(true);
  });

  it("keeps the microphone and the camera used to scan a pairing code", () => {
    const session = appWindowSession();
    for (const mediaTypes of [["audio"], ["video"], ["audio", "video"]]) {
      expect(
        session.asks("media", { isMainFrame: true, requestingUrl: "amble://app/", mediaTypes }),
      ).toBe(true);
    }
  });

  it.each(["geolocation", "midi", "hid", "serial", "usb", "display-capture", "openExternal"])(
    "does not give %s even to the app's own page",
    (permission) => {
      const session = appWindowSession();
      expect(session.asks(permission)).toBe(false);
      expect(session.checks(permission)).toBe(false);
    },
  );

  it("gives an embedded preview fullscreen and copying, and nothing else", () => {
    const session = appWindowSession();
    const frame = {
      isMainFrame: false,
      requestingUrl: "about:srcdoc",
      embeddingOrigin: "amble://app/",
    };
    for (const permission of ["fullscreen", "clipboard-sanitized-write"]) {
      expect(session.asks(permission, frame)).toBe(true);
      // Electron passes no contents for a cross-origin frame's check.
      expect(session.checks(permission, frame, null)).toBe(true);
    }
    for (const permission of ["clipboard-read", "notifications", "pointerLock"]) {
      expect(session.asks(permission, frame)).toBe(false);
      expect(session.checks(permission, frame, null)).toBe(false);
    }
    expect(session.asks("media", { ...frame, mediaTypes: ["audio"] })).toBe(false);
  });

  it("hands the app's own mail and Amble links to another program, from its page only", () => {
    const session = appWindowSession();
    const open = (externalURL: string, isMainFrame = true) =>
      session.asks("openExternal", {
        isMainFrame,
        requestingUrl: "amble://app/settings",
        externalURL,
      });
    expect(open("mailto:support@lyrestudio.net?subject=Hello")).toBe(true);
    expect(open("amble://pair#offer=abc")).toBe(true);
    for (const url of ["file:///etc/hosts", "ms-settings:privacy", "ssh://a@b", "not a url"]) {
      expect(open(url)).toBe(false);
    }
    expect(open("mailto:someone@example.com", false)).toBe(false);
  });

  it("gives nothing to another page", () => {
    const session = appWindowSession();
    const elsewhere = { getType: () => "window", getURL: () => "https://example.com/" };
    const details = { isMainFrame: false, requestingUrl: "https://example.com/" };
    expect(session.asks("fullscreen", details, elsewhere)).toBe(false);
    expect(session.checks("fullscreen", details, null)).toBe(false);
  });

  it("is installed on the app's session before a window can exist", async () => {
    const main = await readFile(new URL("../main.ts", import.meta.url), "utf8");
    const bootstrap = main.slice(main.indexOf("async function bootstrap()"));
    const installed = bootstrap.indexOf("installAppSessionPermissions(session.defaultSession");
    expect(installed).toBeGreaterThan(0);
    const firstWindow = bootstrap.indexOf("desktopWindowOwner.openPrimary(");
    expect(firstWindow).toBeGreaterThan(0);
    expect(installed).toBeLessThan(firstWindow);
    expect(bootstrap.slice(installed, installed + 400)).toContain("APP_WINDOW_PERMISSION_NEEDS");
  });
});
