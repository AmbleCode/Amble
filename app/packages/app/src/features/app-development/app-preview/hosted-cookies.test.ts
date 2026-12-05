import { describe, expect, it } from "vitest";
import { createHostedCookieJar } from "./hosted-cookies";

const origin = "https://0123456789abcdef0123456789abcdef.preview.lyrestudio.net";

describe("per-viewer hosted app cookies", () => {
  it("sends HttpOnly cookies to the app without exposing them to document.cookie", () => {
    const jar = createHostedCookieJar(origin);
    expect(jar.setFromResponse("sid=secret; HttpOnly; Secure; Path=/", `${origin}/login`)).toBe(
      true,
    );
    expect(jar.setFromResponse("theme=dark; Path=/", `${origin}/login`)).toBe(true);
    expect(jar.requestHeader(`${origin}/app`)).toBe("sid=secret; theme=dark");
    expect(jar.documentValue(`${origin}/app`)).toBe("theme=dark");
    expect(jar.setFromDocument("sid=forged; Path=/", `${origin}/app`)).toBe(false);
    expect(jar.requestHeader(`${origin}/app`)).toContain("sid=secret");
  });

  it("honors default path, expiry, localhost translation, and independent viewer clearing", () => {
    let time = 1_000_000;
    const jar = createHostedCookieJar(origin, () => time);
    expect(jar.setFromResponse("a=1; Domain=localhost; Max-Age=2", `${origin}/app/login`)).toBe(
      true,
    );
    expect(jar.requestHeader(`${origin}/app/home`)).toBe("a=1");
    expect(jar.requestHeader(`${origin}/elsewhere`)).toBe("");
    expect(jar.setFromResponse("bad=x; Domain=other.invalid", `${origin}/`)).toBe(false);
    time += 2_001;
    expect(jar.requestHeader(`${origin}/app/home`)).toBe("");
    expect(jar.setFromDocument("next=1; Path=/", `${origin}/`)).toBe(true);
    jar.clear();
    expect(jar.documentValue(`${origin}/`)).toBe("");
  });

  it("rejects cross-origin access and invalid cookie prefixes", () => {
    const jar = createHostedCookieJar(origin);
    expect(jar.setFromResponse("__Host-id=1; Path=/", `${origin}/`)).toBe(false);
    expect(jar.setFromResponse("__Host-id=1; Secure; Domain=localhost; Path=/", `${origin}/`)).toBe(
      false,
    );
    expect(jar.setFromResponse("__Host-id=1; Secure; Path=/", `${origin}/`)).toBe(true);
    expect(jar.setFromResponse("broad=1; Domain=net", `${origin}/`)).toBe(false);
    expect(() => jar.requestHeader("https://app.lyrestudio.net/")).toThrow("PREVIEW_ACCESS_DENIED");
  });
});
