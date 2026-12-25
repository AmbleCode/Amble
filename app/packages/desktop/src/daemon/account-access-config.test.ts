import { expect, test, vi } from "vitest";
const fixture = vi.hoisted(() => ({ value: "", size: 100 }));
vi.mock("node:fs", () => ({
  statSync: () => ({ size: fixture.size }),
  readFileSync: () => fixture.value,
}));
import { accountAccessLaunchEnvironment } from "./account-access-config.js";
const config = {
  url: "https://abcdefghijklmnopqrst.supabase.co",
  publishableKey: "sb_publishable_" + "a".repeat(20),
};

test("packaged host uses only bundled public settings and clears inherited overrides on failure", () => {
  fixture.value = JSON.stringify(config);
  const options = {
    packaged: true,
    configFile: "fixture",
    env: {
      SUPABASE_URL: "https://untrusted.invalid",
      AMBLE_ACCOUNT_ACCESS_URL: "https://untrusted.invalid",
    },
  };
  expect(accountAccessLaunchEnvironment(options)).toEqual({
    AMBLE_ACCOUNT_ACCESS_URL: config.url,
    AMBLE_ACCOUNT_ACCESS_PUBLISHABLE_KEY: config.publishableKey,
  });
  for (const value of [
    { ...config, publishableKey: "sb_secret_" + "a".repeat(20) },
    { ...config, accessToken: "private" },
    { ...config, url: "http://localhost" },
  ]) {
    fixture.value = JSON.stringify(value);
    expect(accountAccessLaunchEnvironment(options)).toEqual({
      AMBLE_ACCOUNT_ACCESS_URL: "",
      AMBLE_ACCOUNT_ACCESS_PUBLISHABLE_KEY: "",
    });
  }
  fixture.value = JSON.stringify(config);
  fixture.size = 4097;
  expect(accountAccessLaunchEnvironment(options).AMBLE_ACCOUNT_ACCESS_URL).toBe("");
});

test("development public settings are explicit and incomplete values never fall back", () => {
  fixture.value = JSON.stringify(config);
  fixture.size = 100;
  expect(
    accountAccessLaunchEnvironment({
      packaged: false,
      configFile: "fixture",
      env: { SUPABASE_URL: config.url, SUPABASE_PUBLISHABLE_KEY: config.publishableKey },
    }).AMBLE_ACCOUNT_ACCESS_URL,
  ).toBe(config.url);
  expect(
    accountAccessLaunchEnvironment({
      packaged: false,
      configFile: "fixture",
      env: { SUPABASE_URL: config.url },
    }).AMBLE_ACCOUNT_ACCESS_URL,
  ).toBe("");
});
