import { describe, expect, it, vi } from "vitest";
import { createBrowserProfileSessionAdapter } from "./session-adapter.js";
import { cookie } from "./testing.js";
import { parseCookieFile, replaceCookieDomains, writeCookie } from "./cookies.js";

describe("Electron cookie inspector adapter", () => {
  function setup(cookies: unknown[]) {
    const dispose = vi.fn();
    const sendCommand = vi.fn(async (method: string, _params?: Record<string, unknown>) =>
      method === "Network.getAllCookies" ? { cookies } : {},
    );
    const open = vi.fn(async () => ({ sendCommand, dispose }));
    const session = {
      cookies: { set: vi.fn(async () => {}), flushStore: vi.fn(async () => {}) },
      clearStorageData: vi.fn(async () => {}),
      clearCache: vi.fn(async () => {}),
      clearAuthCache: vi.fn(async () => {}),
    };
    return {
      adapter: createBrowserProfileSessionAdapter(session, open),
      session,
      dispose,
      open,
      sendCommand,
    };
  }
  const cdp = {
    name: "session",
    value: "secret",
    domain: "sub.example.com",
    path: "/",
    secure: true,
    httpOnly: true,
    session: true,
    sameSite: "Lax",
  };
  it("keeps partition metadata and always disposes the hidden inspector", async () => {
    const test = setup([{ ...cdp, partitionKey: { topLevelSite: "https://other.com" } }]);
    expect(await test.adapter.cookies.get({})).toMatchObject([
      { partitionKey: { topLevelSite: "https://other.com" } },
    ]);
    expect(test.dispose).toHaveBeenCalledOnce();
  });
  it("uses one inspector per transaction and exact domain/path deletion, preserving parent domains", async () => {
    const test = setup([cdp]);
    await replaceCookieDomains(
      test.adapter.cookies,
      parseCookieFile(JSON.stringify([cookie("sub.example.com")]), Date.now()),
      ["sub.example.com"],
    );
    expect(test.open).toHaveBeenCalledOnce();
    expect(test.dispose).toHaveBeenCalledOnce();
    expect(test.sendCommand).toHaveBeenCalledWith("Network.deleteCookies", {
      name: "session",
      domain: "sub.example.com",
      path: "/",
    });
    expect(test.session.cookies.set).toHaveBeenCalledWith(
      expect.objectContaining({ url: "https://sub.example.com/", name: "session" }),
    );
  });
  it.each([
    { domain: "sub.example.com", hostOnly: true, url: "https://sub.example.com/" },
    { domain: ".example.com", hostOnly: false, url: "https://example.com/" },
  ])(
    "preserves native cookie scope for $domain when writing a snapshot",
    async ({ domain, hostOnly, url }) => {
      const test = setup([{ ...cdp, domain }]);
      const [snapshot] = await test.adapter.cookies.get({});
      expect(snapshot).toMatchObject({ domain, hostOnly });
      await writeCookie(test.adapter.cookies, snapshot!);
      expect(test.session.cookies.set).toHaveBeenCalledOnce();
      const [written] = test.session.cookies.set.mock.calls[0]! as unknown as [
        Record<string, unknown>,
      ];
      expect(written).toMatchObject({
        url,
        name: "session",
        value: "secret",
        secure: true,
        httpOnly: true,
        path: "/",
        sameSite: "lax",
      });
      expect(written).not.toHaveProperty("hostOnly");
      if (hostOnly) expect(written).not.toHaveProperty("domain");
      else expect(written).toHaveProperty("domain", ".example.com");
    },
  );
  it("fails closed when the debugger cannot report faithful cookie identities", async () => {
    const test = setup([{ ...cdp, domain: "evil/path" }]);
    await expect(test.adapter.cookies.get({})).rejects.toMatchObject({
      code: "BROWSER_PROFILE_COOKIE_UNSUPPORTED",
    });
    expect(test.dispose).toHaveBeenCalledOnce();
    expect(test.session.cookies.set).not.toHaveBeenCalled();
  });
  it("rejects a snapshot with a missing cookie entry rather than skipping it", async () => {
    const cookies: unknown[] = [];
    cookies.length = 1;
    const test = setup(cookies);
    await expect(test.adapter.cookies.get({})).rejects.toMatchObject({
      code: "BROWSER_PROFILE_COOKIE_UNSUPPORTED",
    });
    expect(test.dispose).toHaveBeenCalledOnce();
  });
  it.each([
    { name: 123 },
    { secure: "true" },
    { session: false },
    { session: false, expires: Number.NaN },
    { sameSite: "Future" },
  ])("rejects malformed CDP attributes before returning a snapshot: %j", async (attributes) => {
    const test = setup([{ ...cdp, ...attributes }]);
    await expect(test.adapter.cookies.get({})).rejects.toMatchObject({
      code: "BROWSER_PROFILE_COOKIE_UNSUPPORTED",
    });
    expect(test.dispose).toHaveBeenCalledOnce();
    expect(test.session.cookies.set).not.toHaveBeenCalled();
  });
  it.each([
    ["Strict", "strict"],
    ["None", "no_restriction"],
    [undefined, "unspecified"],
  ] as const)(
    "retains %s SameSite, persistence and opaque partition metadata",
    async (sameSite, expected) => {
      const test = setup([
        { ...cdp, sameSite, session: false, expires: 2_000_000_000, partitionKeyOpaque: true },
      ]);
      expect(await test.adapter.cookies.get({})).toMatchObject([
        {
          sameSite: expected,
          expirationDate: 2_000_000_000,
          hostOnly: true,
          partitionKey: { opaque: true },
        },
      ]);
      expect(test.dispose).toHaveBeenCalledOnce();
    },
  );
});
