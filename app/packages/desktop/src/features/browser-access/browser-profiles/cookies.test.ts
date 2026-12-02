import { describe, expect, it } from "vitest";
import { MAX_COOKIE_FILE_BYTES, parseCookieFile, replaceCookieDomains } from "./cookies.js";
import { cookie, MemoryCookies } from "./testing.js";

const now = 2_000_000_000_000;
describe("reviewed cookie-file imports", () => {
  it("reads JSON/Playwright and Netscape exports preserving security attributes", () => {
    const plan = parseCookieFile(
      JSON.stringify({
        cookies: [{ ...cookie("example.com"), sameSite: "Lax", expires: now / 1000 + 1000 }],
      }),
      now,
    );
    expect(plan.cookies[0]).toMatchObject({
      domain: "example.com",
      sameSite: "lax",
      secure: true,
      httpOnly: true,
    });
    const netscape = parseCookieFile(
      "# Netscape HTTP Cookie File\n#HttpOnly_.example.com\tTRUE\t/\tTRUE\t0\tsession\tvalue",
      now,
    );
    expect(netscape.cookies[0]).toMatchObject({
      domain: ".example.com",
      hostOnly: false,
      httpOnly: true,
    });
  });
  it.each([
    "not cookies",
    "[]",
    "{}",
    '[{"domain":"evil.com/path","name":"x","value":"s"}]',
    JSON.stringify([{ ...cookie("example.com"), path: "/bad?path" }]),
    JSON.stringify([{ ...cookie("example.com"), name: "__Host-x", hostOnly: false }]),
    JSON.stringify([cookie("example.com"), cookie("example.com")]),
  ])("rejects malformed data before any mutation: %s", (text) => {
    expect(() => parseCookieFile(text, now)).toThrow();
  });
  it.each([
    { name: "bad\u0000name" },
    { name: "bad name" },
    { value: "bad\u001fvalue" },
    { value: "bad\u007fvalue" },
    { path: "/bad\npath" },
    { path: "/bad\u007fpath" },
    { secure: "true" },
    { name: "__Secure-bad", secure: false },
    { name: "__Host-bad", path: "/nested" },
    { sameSite: "None", secure: false },
  ])("retains malformed attribute and security denials: %j", (attributes) => {
    const text = JSON.stringify([{ ...cookie("example.com"), ...attributes }]);
    expect(() => parseCookieFile(text, now)).toThrow();
  });
  it("validates security before omitting expired cookies and preserves valid Unicode", () => {
    const expiredInvalid = JSON.stringify([
      { ...cookie("example.com"), name: "__Secure-bad", secure: false, expirationDate: 1000 },
    ]);
    expect(() => parseCookieFile(expiredInvalid, now)).toThrow("security attributes");
    const unicode = JSON.stringify([
      { ...cookie("example.com"), name: "caf\u00e9", value: "\u65e5\u672c\u8a9e" },
    ]);
    expect(parseCookieFile(unicode, now).cookies[0]).toMatchObject({
      name: "caf\u00e9",
      value: "\u65e5\u672c\u8a9e",
    });
  });
  it("bounds file size, row count and cookie attributes", () => {
    expect(() => parseCookieFile("x".repeat(MAX_COOKIE_FILE_BYTES + 1), now)).toThrow("2 MB");
    const oversizedRows = Array.from({ length: 5001 }, () => cookie("example.com"));
    expect(() => parseCookieFile(JSON.stringify(oversizedRows), now)).toThrow("5,000");
    expect(() =>
      parseCookieFile(JSON.stringify([{ ...cookie("example.com"), value: "s".repeat(5000) }]), now),
    ).toThrow("malformed");
  });
  it("omits partitioned/device-bound/expired cookies and preserves every cookie on those domains", () => {
    const plan = parseCookieFile(
      JSON.stringify([
        cookie("example.com"),
        { ...cookie("example.com", "chips"), partitionKey: { topLevelSite: "https://test.com" } },
        cookie("google.com"),
        { ...cookie("old.com"), expirationDate: 1000 },
        cookie("valid.com"),
      ]),
      now,
    );
    expect(plan.cookies.map((item) => item.domain)).toEqual(["valid.com"]);
    expect(plan.omissions.reduce((count, item) => count + item.count, 0)).toBe(4);
  });
  it("replaces only reviewed exact domains while preserving sibling and parent sign-ins", async () => {
    const store = new MemoryCookies();
    store.values = [
      cookie("sub.example.com"),
      cookie(".example.com"),
      cookie("other.com"),
      cookie("sibling.example.com"),
    ];
    const plan = parseCookieFile(
      JSON.stringify([cookie("sub.example.com", "new", "new-value")]),
      now,
    );
    await expect(replaceCookieDomains(store, plan, ["sub.example.com"])).resolves.toBe(1);
    expect(store.removes.map((item) => item.domain)).toEqual(["sub.example.com"]);
    expect(store.values.map((item) => item.domain).sort()).toEqual([
      ".example.com",
      "other.com",
      "sibling.example.com",
      "sub.example.com",
    ]);
  });
  it("restores selected domains on write failure and leaves other profiles untouched", async () => {
    const store = new MemoryCookies();
    store.values = [cookie("example.com"), cookie("other.com")];
    store.failNextWrite = true;
    const plan = parseCookieFile(JSON.stringify([cookie("example.com", "new", "new-value")]), now);
    await expect(replaceCookieDomains(store, plan, ["example.com"])).rejects.toMatchObject({
      code: "BROWSER_PROFILE_IMPORT_FAILED",
    });
    expect(store.values.map((item) => [item.domain, item.name, item.value]).sort()).toEqual([
      ["example.com", "session", "old"],
      ["other.com", "session", "old"],
    ]);
  });
  it("reports incomplete rollback truthfully", async () => {
    const store = new MemoryCookies();
    store.values = [cookie("example.com")];
    store.failEveryWrite = true;
    await expect(
      replaceCookieDomains(store, parseCookieFile(JSON.stringify([cookie("example.com")]), now), [
        "example.com",
      ]),
    ).rejects.toMatchObject({ code: "BROWSER_PROFILE_IMPORT_RECOVERY" });
  });
  it("denies import before clearing cookies when admission ends during the snapshot", async () => {
    const store = new MemoryCookies();
    store.values = [cookie("example.com")];
    const get = store.get.bind(store);
    let allowed = true;
    store.get = async () => {
      const values = await get();
      allowed = false;
      return values;
    };
    await expect(
      replaceCookieDomains(
        store,
        parseCookieFile(JSON.stringify([cookie("example.com", "new", "new-value")]), now),
        ["example.com"],
        () => {
          if (!allowed) throw new Error("denied");
        },
      ),
    ).rejects.toThrow("denied");
    expect(store.removes).toEqual([]);
    expect(store.writes).toEqual([]);
  });
  it("restores already-removed cookies when admission ends during mutation", async () => {
    const store = new MemoryCookies();
    store.values = [cookie("example.com"), cookie("other.com")];
    const remove = store.remove.bind(store);
    let allowed = true;
    store.remove = async (item) => {
      await remove(item);
      allowed = false;
    };
    await expect(
      replaceCookieDomains(
        store,
        parseCookieFile(JSON.stringify([cookie("example.com", "new", "new-value")]), now),
        ["example.com"],
        () => {
          if (!allowed) throw new Error("denied");
        },
      ),
    ).rejects.toMatchObject({ code: "BROWSER_PROFILE_IMPORT_FAILED" });
    expect(store.values.map((item) => [item.domain, item.name, item.value]).sort()).toEqual([
      ["example.com", "session", "old"],
      ["other.com", "session", "old"],
    ]);
    expect(store.writes.some((item) => item.value === "new-value")).toBe(false);
  });
  it("refuses to clear a domain containing existing partitioned cookies or an unreviewed domain", async () => {
    const store = new MemoryCookies();
    store.values = [{ ...cookie("example.com"), partitionKey: {} }];
    const plan = parseCookieFile(JSON.stringify([cookie("example.com")]), now);
    await expect(replaceCookieDomains(store, plan, ["example.com"])).rejects.toMatchObject({
      code: "BROWSER_PROFILE_COOKIE_UNSUPPORTED",
    });
    await expect(replaceCookieDomains(store, plan, ["other.com"])).rejects.toMatchObject({
      code: "BROWSER_PROFILE_REVIEW_STALE",
    });
    expect(store.removes).toEqual([]);
    expect(store.writes).toEqual([]);
  });
});
