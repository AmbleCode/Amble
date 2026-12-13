import { EventEmitter } from "node:events";
import type { HandlerDetails, Session, WebContents } from "electron";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  flushPendingBrowserLinks,
  installBrowserWindowOpenHandler,
  type BrowserLinkHost,
} from "./link-requests.js";
import { PendingBrowserWindowOpenRequests } from "./window-open.js";

const PLAY_URL = "https://play.google.com/store/apps/details?id=com.example.app";

const defaultSession = { name: "default" } as unknown as Session;
const namedSession = { name: "named" } as unknown as Session;
const hostSession = { name: "host-routed" } as unknown as Session;
const privateSession = { name: "private-preview" } as unknown as Session;

class FakeGuest extends EventEmitter {
  handler: ((details: HandlerDetails) => { action: string }) | null = null;
  constructor(
    readonly id: number,
    readonly session: Session,
  ) {
    super();
  }
  setWindowOpenHandler(handler: (details: HandlerDetails) => { action: string }): void {
    this.handler = handler;
  }
  /** What Chromium reports for a new-window request from this page. */
  open(details: Partial<HandlerDetails>): { action: string } {
    return this.handler!({
      url: PLAY_URL,
      disposition: "foreground-tab",
      frameName: "",
      features: "",
      referrer: { url: "", policy: "default" },
      ...details,
    });
  }
  mouse(type: string): void {
    this.emit("before-mouse-event", {}, { type });
  }
  key(key: string, extra: object = {}): void {
    this.emit("before-input-event", {}, { type: "keyDown", key, ...extra });
  }
}

function setup(options: { session?: Session; registered?: boolean } = {}) {
  const guest = new FakeGuest(7, options.session ?? defaultSession);
  const pending = new PendingBrowserWindowOpenRequests();
  const send = vi.fn();
  let browserId: string | null = options.registered === false ? null : "browser-1";
  const host: BrowserLinkHost = {
    sessions: {
      profileForSession: (session) => (session === namedSession ? { id: "customer" } : null),
      defaultSession: () => defaultSession,
      isProxiedSession: (session) => session === hostSession,
    },
    pending,
    getBrowserId: () => browserId,
    send,
    popupOptions: (openerSession) => ({ webPreferences: { session: openerSession } }),
    preparePopup: vi.fn(),
  };
  installBrowserWindowOpenHandler({
    contents: guest as unknown as WebContents,
    sourceContents: guest as unknown as WebContents,
    host,
  });
  const register = () => {
    browserId = "browser-1";
    flushPendingBrowserLinks({
      guest: guest as unknown as WebContents,
      browserId,
      host,
      send,
    });
  };
  return { guest, send, register };
}

afterEach(() => vi.useRealTimers());

describe("links a page opens in a new window", () => {
  it.each([
    ["a target=_blank link such as View on Play", {}],
    ["window.open", { disposition: "foreground-tab" as const }],
    ["window.open with noopener", { disposition: "new-window" as const, features: "noopener" }],
    [
      "window.open with noreferrer",
      { disposition: "new-window" as const, features: "noreferrer", frameName: "_blank" },
    ],
    ["a Shift-click", { disposition: "new-window" as const }],
  ])("asks for an Amble tab for %s", (_name, details) => {
    const { guest, send } = setup();
    expect(guest.open(details)).toEqual({ action: "deny" });
    expect(send).toHaveBeenCalledExactlyOnceWith({
      sourceBrowserId: "browser-1",
      url: PLAY_URL,
      profileId: "default",
    });
  });

  it("marks a middle or Ctrl click as a background tab", () => {
    const { guest, send } = setup();
    guest.open({ disposition: "background-tab" });
    expect(send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ background: true }));
  });

  it("keeps the named profile of the tab", () => {
    const { guest, send } = setup({ session: namedSession });
    guest.open({});
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ profileId: "customer" }),
    );
  });

  it("opens links from a tab routed through another computer", () => {
    const { guest, send } = setup({ session: hostSession });
    guest.open({});
    // The app page copies the route from the source tab; no local profile is named.
    expect(send).toHaveBeenCalledExactlyOnceWith({ sourceBrowserId: "browser-1", url: PLAY_URL });
  });

  it("never turns a private preview's window into an ordinary tab", () => {
    const { guest, send } = setup({ session: privateSession });
    expect(guest.open({})).toEqual({ action: "deny" });
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    "market://details?id=com.example.app",
    "mailto:someone@example.com",
    "intent://example#Intent;end",
    "itms-apps://example",
    "javascript:alert(1)",
    "data:text/html,hello",
    "file:///etc/passwd",
  ])("refuses the non-web address %s", (url) => {
    const { guest, send } = setup();
    expect(guest.open({ url })).toEqual({ action: "deny" });
    expect(send).not.toHaveBeenCalled();
  });

  it("keeps a sign-in popup as a real window on the same session", () => {
    const { guest, send } = setup({ session: hostSession });
    expect(
      guest.open({ disposition: "new-window", frameName: "oauth", features: "width=500" }),
    ).toEqual({
      action: "allow",
      overrideBrowserWindowOptions: { webPreferences: { session: hostSession } },
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("delivers a link clicked before the tab was registered", () => {
    const { guest, send, register } = setup({ registered: false });
    guest.mouse("mouseDown");
    guest.open({ disposition: "background-tab" });
    expect(send).not.toHaveBeenCalled();
    register();
    expect(send).toHaveBeenCalledExactlyOnceWith({
      sourceBrowserId: "browser-1",
      url: PLAY_URL,
      profileId: "default",
      background: true,
      userInitiated: true,
    });
  });
});

describe("telling a person's click from a page script", () => {
  const userInitiated = (send: ReturnType<typeof vi.fn>) =>
    send.mock.calls.map(([payload]) => payload.userInitiated === true);

  it("marks only the first window after each click or key press", () => {
    const { guest, send } = setup();
    guest.open({});
    guest.mouse("mouseDown");
    guest.open({});
    guest.open({});
    guest.key("Enter");
    guest.open({});
    expect(userInitiated(send)).toEqual([false, true, false, true]);
  });

  it("ignores pointer movement, Escape and held keys", () => {
    const { guest, send } = setup();
    guest.mouse("mouseMove");
    guest.mouse("mouseWheel");
    guest.key("Escape");
    guest.key("Enter", { isAutoRepeat: true });
    guest.open({});
    expect(userInitiated(send)).toEqual([false]);
  });

  it("forgets a click after five seconds", () => {
    vi.useFakeTimers();
    const { guest, send } = setup();
    guest.mouse("mouseDown");
    vi.advanceTimersByTime(5_001);
    guest.open({});
    expect(userInitiated(send)).toEqual([false]);
  });
});
