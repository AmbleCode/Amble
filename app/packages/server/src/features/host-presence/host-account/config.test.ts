import { expect, test } from "vitest";
import { resolveHostAccountLaunch } from "./config.js";

test("headless host credentials require a complete, well-formed pair", () => {
  expect(resolveHostAccountLaunch({})).toBeUndefined();
  expect(resolveHostAccountLaunch({ LYRE_HOST_ACCOUNT_EMAIL: "host@example.com" })).toBeUndefined();
  expect(resolveHostAccountLaunch({ LYRE_HOST_ACCOUNT_PASSWORD: "secret" })).toBeUndefined();
  expect(
    resolveHostAccountLaunch({
      LYRE_HOST_ACCOUNT_EMAIL: "not-an-email",
      LYRE_HOST_ACCOUNT_PASSWORD: "secret",
    }),
  ).toBeUndefined();
  expect(
    resolveHostAccountLaunch({
      LYRE_HOST_ACCOUNT_EMAIL: "host@example.com",
      LYRE_HOST_ACCOUNT_PASSWORD: "",
    }),
  ).toBeUndefined();
});

test("a complete pair is returned with a trimmed email", () => {
  expect(
    resolveHostAccountLaunch({
      LYRE_HOST_ACCOUNT_EMAIL: "  host@example.com  ",
      LYRE_HOST_ACCOUNT_PASSWORD: "secret",
    }),
  ).toEqual({ email: "host@example.com", password: "secret" });
});

test("the Amble names work and win over the earlier Lyre names", () => {
  expect(
    resolveHostAccountLaunch({
      AMBLE_HOST_ACCOUNT_EMAIL: "new@example.com",
      AMBLE_HOST_ACCOUNT_PASSWORD: "new-secret",
      LYRE_HOST_ACCOUNT_EMAIL: "old@example.com",
      LYRE_HOST_ACCOUNT_PASSWORD: "old-secret",
    }),
  ).toEqual({ email: "new@example.com", password: "new-secret" });
});
