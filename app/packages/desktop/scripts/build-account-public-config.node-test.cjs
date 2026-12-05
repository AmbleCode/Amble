const assert = require("node:assert/strict");
const test = require("node:test");
const { mkdtemp, readFile, rm, writeFile, realpath } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const path = require("node:path");
const {
  publicMarketplaceConfig,
  buildMarketplaceConfig,
  publicDevelopmentEnvironment,
} = require("./build-account-public-config.cjs");
const fixture = {
  SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_" + "a".repeat(32),
};
const expoFixture = {
  EXPO_PUBLIC_SUPABASE_URL: fixture.SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: fixture.SUPABASE_PUBLISHABLE_KEY,
};

test("development dotenv selects public settings only and never mixes an explicit project", async (t) => {
  const parent = await realpath(tmpdir());
  const directory = await mkdtemp(path.join(parent, "amble-public-env-"));
  t.after(async () => {
    assert.equal(path.dirname(await realpath(directory)), parent);
    assert.ok(path.basename(directory).startsWith("amble-public-env-"));
    await rm(directory, { recursive: true, force: true });
  });
  const file = path.join(directory, ".env");
  await writeFile(
    file,
    `SUPABASE_URL="${fixture.SUPABASE_URL}"\nSUPABASE_PUBLISHABLE_KEY='${fixture.SUPABASE_PUBLISHABLE_KEY}'\nSUPABASE_SECRET_KEY=private-fixture\nPROVIDER_TOKEN=provider-fixture\n`,
  );
  const selected = await publicDevelopmentEnvironment(file, {});
  assert.deepEqual(selected, fixture);
  await buildMarketplaceConfig({ directory, environment: selected });
  const output = await readFile(path.join(directory, "dist", "marketplace-public.json"), "utf8");
  assert.doesNotMatch(output, /private-fixture|provider-fixture|SECRET|TOKEN/);
  const partial = await publicDevelopmentEnvironment(file, { SUPABASE_URL: fixture.SUPABASE_URL });
  assert.equal(partial.SUPABASE_PUBLISHABLE_KEY, undefined);
  assert.throws(() => publicMarketplaceConfig(partial), /ACCOUNT_PUBLIC_CONFIG_INVALID/);
  assert.deepEqual(await publicDevelopmentEnvironment(path.join(directory, "missing"), {}), {});
});

test("embeds only the public allowlist without mutating the environment", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "amble-marketplace-config-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const environment = {
    ...fixture,
    SUPABASE_SECRET_KEY: "private-fixture",
    PROVIDER_TOKEN: "provider-fixture",
  };
  const before = { ...environment };
  await buildMarketplaceConfig({ directory, environment });
  const output = await readFile(path.join(directory, "dist", "marketplace-public.json"), "utf8");
  assert.deepEqual(JSON.parse(output), {
    url: fixture.SUPABASE_URL,
    publishableKey: fixture.SUPABASE_PUBLISHABLE_KEY,
  });
  assert.doesNotMatch(output, /private-fixture|provider-fixture/);
  assert.deepEqual(environment, before);
});

test("invalid input clears stale configuration and omits values from errors", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "amble-marketplace-config-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await buildMarketplaceConfig({ directory, environment: fixture });
  await assert.rejects(
    buildMarketplaceConfig({
      directory,
      environment: { ...fixture, SUPABASE_PUBLISHABLE_KEY: "sb_secret_fixture" },
    }),
    { message: "ACCOUNT_PUBLIC_CONFIG_INVALID" },
  );
  assert.equal(
    await readFile(path.join(directory, "dist", "marketplace-public.json"), "utf8"),
    "null\n",
  );
});

test("rejects JWT, secret, partial and redirected configuration while empty inputs select pinned JSON", () => {
  assert.equal(publicMarketplaceConfig({ SUPABASE_SECRET_KEY: "unused" }), null);
  for (const environment of [
    { ...fixture, SUPABASE_PUBLISHABLE_KEY: "eyJheader.payload.signature" },
    { ...fixture, SUPABASE_PUBLISHABLE_KEY: "sb_secret_fixture" },
    { SUPABASE_URL: fixture.SUPABASE_URL },
    { ...fixture, SUPABASE_URL: fixture.SUPABASE_URL + "/elsewhere" },
    { ...fixture, SUPABASE_URL: "https://user:pass@abcdefghijklmnopqrst.supabase.co" },
  ])
    assert.throws(() => publicMarketplaceConfig(environment), {
      message: "ACCOUNT_PUBLIC_CONFIG_INVALID",
    });
});

test("Expo-only and matching public pairs select the same account project", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "amble-marketplace-config-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const expected = { url: fixture.SUPABASE_URL, publishableKey: fixture.SUPABASE_PUBLISHABLE_KEY };
  assert.deepEqual(publicMarketplaceConfig(expoFixture), expected);
  assert.deepEqual(publicMarketplaceConfig({ ...fixture, ...expoFixture }), expected);
  const environment = { ...expoFixture, SUPABASE_SECRET_KEY: "private-fixture" };
  await buildMarketplaceConfig({ directory, environment });
  const output = await readFile(path.join(directory, "dist", "marketplace-public.json"), "utf8");
  assert.deepEqual(JSON.parse(output), expected);
  assert.doesNotMatch(output, /private-fixture|SECRET/);
});

test("conflicting and partial public pairs fail atomically without leaking values", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "amble-marketplace-config-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await buildMarketplaceConfig({ directory, environment: fixture });
  const invalid = [
    {
      ...fixture,
      ...expoFixture,
      EXPO_PUBLIC_SUPABASE_URL: "https://zyxwvutsrqponmlkjihg.supabase.co",
    },
    {
      ...fixture,
      ...expoFixture,
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_" + "b".repeat(32),
    },
    { ...fixture, EXPO_PUBLIC_SUPABASE_URL: expoFixture.EXPO_PUBLIC_SUPABASE_URL },
    { ...expoFixture, SUPABASE_PUBLISHABLE_KEY: fixture.SUPABASE_PUBLISHABLE_KEY },
    { EXPO_PUBLIC_SUPABASE_URL: expoFixture.EXPO_PUBLIC_SUPABASE_URL },
    { EXPO_PUBLIC_SUPABASE_URL: "", EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "" },
  ];
  for (const environment of invalid) {
    await assert.rejects(buildMarketplaceConfig({ directory, environment }), {
      message: "ACCOUNT_PUBLIC_CONFIG_INVALID",
    });
    assert.equal(
      await readFile(path.join(directory, "dist", "marketplace-public.json"), "utf8"),
      "null\n",
    );
  }
});

test("explicit partial Expo input never borrows a dotenv pair; absent inputs retain offline null", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "amble-marketplace-config-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const dotenv = path.join(directory, ".env");
  await writeFile(
    dotenv,
    `SUPABASE_URL=${fixture.SUPABASE_URL}\nSUPABASE_PUBLISHABLE_KEY=${fixture.SUPABASE_PUBLISHABLE_KEY}\n`,
  );
  const partial = await publicDevelopmentEnvironment(dotenv, {
    EXPO_PUBLIC_SUPABASE_URL: expoFixture.EXPO_PUBLIC_SUPABASE_URL,
  });
  assert.deepEqual(partial, { EXPO_PUBLIC_SUPABASE_URL: expoFixture.EXPO_PUBLIC_SUPABASE_URL });
  await assert.rejects(buildMarketplaceConfig({ directory, environment: partial }), {
    message: "ACCOUNT_PUBLIC_CONFIG_INVALID",
  });
  await buildMarketplaceConfig({ directory, environment: {} });
  assert.equal(
    await readFile(path.join(directory, "dist", "marketplace-public.json"), "utf8"),
    "null\n",
  );
});
