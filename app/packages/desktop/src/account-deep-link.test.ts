import { describe, expect, it } from "vitest";
import { hasAccountReturnDeepLink, isAccountReturnDeepLink } from "./account-deep-link.js";

describe("account return deep link parsing", () => {
  it("accepts the bounded account return link on both registered schemes", () => {
    expect(isAccountReturnDeepLink("amble://account#signed-in")).toBe(true);
    expect(isAccountReturnDeepLink("amble-foundation://account#signed-in")).toBe(true);
    expect(isAccountReturnDeepLink("amble://account#signed-in")).toBe(true);
  });

  it("rejects mismatched, malformed and oversized links", () => {
    expect(isAccountReturnDeepLink("amble://account")).toBe(false);
    expect(isAccountReturnDeepLink("amble://account#signed-out")).toBe(false);
    expect(isAccountReturnDeepLink("amble://account/callback?code=abc")).toBe(false);
    expect(isAccountReturnDeepLink("amble://account#signed-in&code=abc")).toBe(false);
    expect(isAccountReturnDeepLink("https://lyrestudio.net/account#signed-in")).toBe(false);
    expect(isAccountReturnDeepLink("amble://account#signed-in")).toBe(false);
    expect(isAccountReturnDeepLink(`amble://account#signed-in${"a".repeat(300)}`)).toBe(false);
  });

  it("finds the account return link among Electron launch arguments", () => {
    expect(
      hasAccountReturnDeepLink([
        "C:\\Program Files\\Amble Foundation\\Amble Foundation.exe",
        "--no-sandbox",
        "amble://account#signed-in",
      ]),
    ).toBe(true);
  });

  it("returns false when no argument is an account return", () => {
    expect(hasAccountReturnDeepLink(["app.exe", "--flag", "/tmp/project"])).toBe(false);
  });
});
