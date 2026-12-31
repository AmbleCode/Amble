import { EventEmitter } from "node:events";
import { describe, expect, test, vi } from "vitest";
import type { WebContents } from "electron";
import { answerBrowserSignIn, browserSignInRequest, watchBrowserSignIn } from "./sign-in.js";

function fakeGuest(url: string) {
  const host = { isDestroyed: () => false, send: vi.fn() };
  const guest = Object.assign(new EventEmitter(), {
    id: 7,
    hostWebContents: host,
    session: { webRequest: { onSendHeaders: vi.fn() } },
    getURL: () => url,
    isDestroyed: () => false,
    isLoadingMainFrame: () => true,
  });
  watchBrowserSignIn(guest as unknown as WebContents);
  const challenge = (requestUrl: string, isProxy = false) => {
    const callback = vi.fn();
    const event = { preventDefault: vi.fn() };
    guest.emit(
      "login",
      event,
      { url: requestUrl, isRequestForNavigation: false, firstAuthAttempt: true },
      { isProxy, realm: "r" },
      callback,
    );
    return { callback, event };
  };
  return { guest: guest as unknown as WebContents, host, challenge };
}

describe("browser sign-in", () => {
  test("asks once for the page's own origin and answers every waiting request", () => {
    const { guest, challenge } = fakeGuest("https://site.test/page");
    const first = challenge("https://site.test/a");
    const second = challenge("https://site.test/b");
    const request = browserSignInRequest(guest)!;
    expect(request.origin).toBe("https://site.test");

    answerBrowserSignIn(guest, request.id, { username: "u", password: "p" });

    expect(first.callback).toHaveBeenCalledWith("u", "p");
    expect(second.callback).toHaveBeenCalledWith("u", "p");
    expect(browserSignInRequest(guest)).toBeNull();
  });

  test("leaves other origins and proxy challenges to Electron", () => {
    const { guest, challenge } = fakeGuest("https://site.test/page");
    expect(challenge("https://other.test/a").event.preventDefault).not.toHaveBeenCalled();
    expect(challenge("https://site.test/a", true).event.preventDefault).not.toHaveBeenCalled();
    expect(browserSignInRequest(guest)).toBeNull();
  });
});
