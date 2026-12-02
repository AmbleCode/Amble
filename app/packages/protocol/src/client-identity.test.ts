import { expect, test } from "vitest";
import { IdentityDeniedSchema } from "./client-identity.js";

test("accepts a bounded identity denial verdict and preserves the code", () => {
  expect(
    IdentityDeniedSchema.parse({ type: "lyre.identity.denied", code: "OWNER_ACCOUNT_DENIED" }),
  ).toEqual({ type: "lyre.identity.denied", code: "OWNER_ACCOUNT_DENIED" });
  expect(
    IdentityDeniedSchema.safeParse({ type: "lyre.identity.denied", code: "A_NEW_HOST_VERDICT" })
      .success,
  ).toBe(true);
});

test("rejects unbounded, malformed or extended denial envelopes", () => {
  for (const value of [
    { type: "lyre.identity.denied", code: "lower_case" },
    { type: "lyre.identity.denied", code: "AB" },
    { type: "lyre.identity.denied", code: "OWNER_ACCOUNT_DENIED", message: "private detail" },
    { type: "lyre.identity.denied", code: "" },
    { type: "lyre.identity.denied" },
    { type: "lyre.identity.challenge", code: "OWNER_ACCOUNT_DENIED" },
  ])
    expect(IdentityDeniedSchema.safeParse(value).success).toBe(false);
});
