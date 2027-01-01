import { describe, expect, it } from "vitest";
import { hasAccountReturnDeepLink, isAccountReturnDeepLink } from "./account-deep-link.js";

describe("account return deep link parsing", () => {
  it("accepts the bounded account return link on both registered schemes", () => {
    expect(isAccountReturnDeepLink("lyre://account#signed-in")).toBe(true);
    expect(isAccountReturnDeepLink("amble-foundation://account#signed-in")).toBe(true);
    expect(isAccountReturnDeepLink("lyre-foundation://account#signed-in")).toBe(true);
    expect(isAccountReturnDeepLink("amble://account#signed-in")).toBe(true);
  });

  it("rejects mismatched, malformed and oversized links", () => {
    expect(isAccountReturnDeepLink("lyre://account")).toBe(false);
    expect(isAccountReturnDeepLink("lyre://account#signed-out")).toBe(false);
    expect(isAccountReturnDeepLink("lyre://account/callback?code=abc")).toBe(false);
    expect(isAccountReturnDeepLink("lyre://account#signed-in&code=abc")).toBe(false);
    expect(isAccountReturnDeepLink("https://lyrestudio.net/account#signed-in")).toBe(false);
    expect(isAccountReturnDeepLink("paseo://account#signed-in")).toBe(false);
    expect(isAccountReturnDeepLink(`lyre://account#signed-in${"a".repeat(300)}`)).toBe(false);
  });

  it("finds the account return link among Electron launch arguments", () => {
    expect(
      hasAccountReturnDeepLink([
        "C:\\Program Files\\Amble Foundation\\Amble Foundation.exe",
        "--no-sandbox",
        "lyre://account#signed-in",
      ]),
    ).toBe(true);
  });

  it("returns false when no argument is an account return", () => {
    expect(hasAccountReturnDeepLink(["app.exe", "--flag", "/tmp/project"])).toBe(false);
  });
});

it("accepts the slash Windows adds before the fragment", () => {
  expect(isAccountReturnDeepLink("lyre://account/#signed-in")).toBe(true);
});
