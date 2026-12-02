import { createRequire } from "node:module";
import path from "node:path";
import { expect, it } from "vitest";

const root = path.resolve(__dirname, "../../../..");
const require = createRequire(path.join(root, "package.json"));
const fromExpo = createRequire(require.resolve("expo/package.json"));
const fromCli = createRequire(fromExpo.resolve("@expo/cli/package.json"));
const { getPrebuildConfigAsync } = fromCli("@expo/prebuild-config");
const { compileModsAsync } = fromCli("@expo/config-plugins/build/plugins/mod-compiler.js");

it("the real Expo iOS release mods include age capability and exact policy", async () => {
  const { exp } = await getPrebuildConfigAsync(root, { platforms: ["ios"] });
  await compileModsAsync(exp, {
    projectRoot: root,
    introspect: true,
    platforms: ["ios"],
    assertMissingModProviders: false,
  });
  const ios = exp._internal.modResults.ios;
  expect(ios.entitlements["com.apple.developer.declared-age-range"]).toBe(true);
  const policy = require(path.join(root, "age-assurance-policy.json"));
  expect(JSON.parse(ios.infoPlist.AmbleAgeAssurancePolicy)).toEqual(policy);
  expect(policy.enforcement).toBe("apple-regulated-regions");
}, 30_000);
