import { expect, test } from "vitest";
import { IdentityDeniedSchema } from "./client-identity.js";

test("accepts a bounded identity denial verdict and preserves the code", () => {
  expect(
    IdentityDeniedSchema.parse({ type: "amble.identity.denied", code: "OWNER_ACCOUNT_DENIED" }),
  ).toEqual({ type: "amble.identity.denied", code: "OWNER_ACCOUNT_DENIED" });
  expect(
    IdentityDeniedSchema.safeParse({ type: "amble.identity.denied", code: "A_NEW_HOST_VERDICT" })
      .success,
  ).toBe(true);
});

test("rejects unbounded, malformed or extended denial envelopes", () => {
  for (const value of [
    { type: "amble.identity.denied", code: "lower_case" },
    { type: "amble.identity.denied", code: "AB" },
    { type: "amble.identity.denied", code: "OWNER_ACCOUNT_DENIED", message: "private detail" },
    { type: "amble.identity.denied", code: "" },
    { type: "amble.identity.denied" },
    { type: "amble.identity.challenge", code: "OWNER_ACCOUNT_DENIED" },
  ])
    expect(IdentityDeniedSchema.safeParse(value).success).toBe(false);
});
