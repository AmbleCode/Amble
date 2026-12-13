import { describe, expect, it } from "vitest";
import { linkedSignInMethod } from "./sign-in-method";

function token(...methods: string[]) {
  const claims = { amr: methods.map((method) => ({ method, timestamp: 1 })) };
  return `header.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.signature`;
}

const several = { provider: "google", providers: ["google", "email"] };

describe("the sign-in method of a session with no record", () => {
  it("names email for a password or emailed code, whatever else is linked", () => {
    expect(linkedSignInMethod(several, token("password"))).toBe("email");
    expect(linkedSignInMethod(several, token("otp"))).toBe("email");
    expect(
      linkedSignInMethod({ provider: "google", providers: ["google"] }, token("password")),
    ).toBe("email");
  });

  it("names the only linked OAuth provider for an OAuth session", () => {
    expect(linkedSignInMethod(several, token("oauth"))).toBe("google");
    expect(
      linkedSignInMethod({ provider: "email", providers: ["email", "github"] }, token("oauth")),
    ).toBe("github");
  });

  it("does not guess between linked identities", () => {
    const both = { provider: "google", providers: ["google", "github"] };
    expect(linkedSignInMethod(both, token("oauth"))).toBeNull();
    expect(linkedSignInMethod(several)).toBeNull();
    expect(linkedSignInMethod(several, "not-a-token")).toBeNull();
    expect(linkedSignInMethod(several, token("totp"))).toBeNull();
  });

  it("names the only linked provider", () => {
    expect(linkedSignInMethod({ provider: "apple", providers: ["apple"] })).toBe("apple");
  });
});
