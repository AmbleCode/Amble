import { expect, test } from "vitest";
import { publicAccountStatus } from "./status.js";

const id = "550e8400-e29b-41d4-a716-446655440000";
test("projects stable Supabase user identity and excludes secrets, provider IDs and arbitrary messages", () => {
  const result = publicAccountStatus({
    phase: "connected",
    user: { id, email: "fixture@example.test", provider: "apple", identities: ["private"] },
    accessToken: "private",
    refreshToken: "private",
    message: "private",
    entitlements: { admin: true },
  });
  expect(result).toEqual({
    phase: "connected",
    userId: id,
    email: "fixture@example.test",
    provider: "apple",
    code: null,
    message: "Signed in to Amble cloud services.",
  });
  expect(
    publicAccountStatus({ phase: "connected", user: { id, provider: "private-provider-data" } })
      .provider,
  ).toBeUndefined();
  expect(Object.isFrozen(result)).toBe(true);
  expect(JSON.stringify(result)).not.toMatch(
    /private|accessToken|refreshToken|identities|entitlements/,
  );
  expect(
    publicAccountStatus({ phase: "connected", user: { id, email: "new@example.test" } }).userId,
  ).toBe(id);
});

test("never derives ownership from email or accepts malformed user/provider status", () => {
  for (const value of [
    { phase: "connected", user: { email: "fixture@example.test" } },
    { phase: "connected", user: { id: "github:fixture", email: "fixture@example.test" } },
    { phase: "connected", user: { id, email: "private\n@example.test" } },
    { phase: "connected", user: { id }, code: "ACCOUNT_UNAVAILABLE" },
    { phase: "unknown" },
    { phase: { toString: () => "connected", secret: "private" }, user: { id } },
    { phase: "unavailable", code: "private provider response" },
    null,
  ])
    expect(() => publicAccountStatus(value)).toThrow("ACCOUNT_STATUS_INVALID");
  expect(publicAccountStatus({ phase: "connected", user: { id } }).email).toBeNull();
});

test("signed-out, unavailable and unconfigured statuses never retain identity and use fixed messages", () => {
  for (const phase of ["signed-out", "unavailable", "unconfigured", "signing-in"]) {
    const result = publicAccountStatus({
      phase,
      user: { id, email: "fixture@example.test" },
      message: "private",
    });
    expect(result.userId).toBeNull();
    expect(result.email).toBeNull();
    expect(JSON.stringify(result)).not.toContain("private");
  }
  expect(
    publicAccountStatus({ phase: "unavailable", code: "ACCOUNT_STORAGE_UNAVAILABLE" }).code,
  ).toBe("ACCOUNT_STORAGE_UNAVAILABLE");
});
