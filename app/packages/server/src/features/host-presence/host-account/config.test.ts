import { expect, test } from "vitest";
import { resolveHostAccountLaunch } from "./config.js";

test("headless host credentials require a complete, well-formed pair", () => {
  expect(resolveHostAccountLaunch({})).toBeUndefined();
  expect(resolveHostAccountLaunch({ AMBLE_HOST_ACCOUNT_EMAIL: "host@example.com" })).toBeUndefined();
  expect(resolveHostAccountLaunch({ AMBLE_HOST_ACCOUNT_PASSWORD: "secret" })).toBeUndefined();
  expect(
    resolveHostAccountLaunch({
      AMBLE_HOST_ACCOUNT_EMAIL: "not-an-email",
      AMBLE_HOST_ACCOUNT_PASSWORD: "secret",
    }),
  ).toBeUndefined();
  expect(
    resolveHostAccountLaunch({
      AMBLE_HOST_ACCOUNT_EMAIL: "host@example.com",
      AMBLE_HOST_ACCOUNT_PASSWORD: "",
    }),
  ).toBeUndefined();
});

test("a complete pair is returned with a trimmed email", () => {
  expect(
    resolveHostAccountLaunch({
      AMBLE_HOST_ACCOUNT_EMAIL: "  host@example.com  ",
      AMBLE_HOST_ACCOUNT_PASSWORD: "secret",
    }),
  ).toEqual({ email: "host@example.com", password: "secret" });
});

test("the Amble names work and win over the earlier Amble names", () => {
  expect(
    resolveHostAccountLaunch({
      AMBLE_HOST_ACCOUNT_EMAIL: "new@example.com",
      AMBLE_HOST_ACCOUNT_PASSWORD: "new-secret",
      AMBLE_HOST_ACCOUNT_EMAIL: "old@example.com",
      AMBLE_HOST_ACCOUNT_PASSWORD: "old-secret",
    }),
  ).toEqual({ email: "new@example.com", password: "new-secret" });
});
