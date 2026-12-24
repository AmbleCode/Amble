import { expect, test } from "vitest";
import { resolveConfigFromPersisted } from "./config.js";
import { daemonLaunchEnvironment } from "./config-environment.js";

test("host account service uses dedicated launch configuration and ignores ambient billing credentials", () => {
  const projectUrl = "https://abcdefghijklmnopqrst.supabase.co";
  const publishableKey = "sb_publishable_" + "a".repeat(20);
  const launch = daemonLaunchEnvironment({
    home: "C:/fixture-home",
    mode: "managed",
    desktopManaged: true,
    env: {
      AMBLE_ACCOUNT_ACCESS_URL: projectUrl,
      AMBLE_ACCOUNT_ACCESS_PUBLISHABLE_KEY: publishableKey,
      SUPABASE_URL: "https://different.invalid",
      SUPABASE_SERVICE_ROLE_KEY: "never-a-host-proof-input",
    },
  });
  const resolved = resolveConfigFromPersisted("C:/fixture-home", {}, { env: launch });
  expect(resolved.accountAccess).toEqual({ projectUrl, publishableKey });
  expect(
    resolveConfigFromPersisted(
      "C:/fixture-home",
      {},
      { env: { SUPABASE_URL: projectUrl, SUPABASE_PUBLISHABLE_KEY: publishableKey } },
    ).accountAccess,
  ).toBeUndefined();
  expect(
    resolveConfigFromPersisted(
      "C:/fixture-home",
      {},
      { env: { AMBLE_ACCOUNT_ACCESS_URL: projectUrl } },
    ).accountAccess,
  ).toBeUndefined();
});
