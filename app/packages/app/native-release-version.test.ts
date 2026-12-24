// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it } from "vitest";

const requireFromExpo = createRequire(require.resolve("expo/package.json"));
const easConfig = require("./eas.json");
const pkg = require("./package.json");
const ambleVersion = require("./amble-version.json");
const {
  FDROID_ABI_VERSION_CODE_SUFFIXES,
  NIGHTLY_IOS_APP_VERSION,
  getAppConfigVersion,
  getFdroidVersionCodes,
  getNativeReleaseVersion,
  getNightlyNativeBuildNumber,
} = require("./native-release-version");

const MANAGED_ENV_KEYS = ["APP_VARIANT", "PASEO_FDROID_BUILD"] as const;

const originalEnv = Object.fromEntries(MANAGED_ENV_KEYS.map((key) => [key, process.env[key]]));

function restoreEnv() {
  for (const key of MANAGED_ENV_KEYS) {
    const value = originalEnv[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

// app.config.js exports a static object that reads the build switches from the environment, so
// each load runs in a fresh Node process, the way the Expo CLI loads it. Inside this worker the
// first evaluation is reused, whatever the environment says later.
function loadAppConfig() {
  const script = `const { getConfig } = require(${JSON.stringify(requireFromExpo.resolve("@expo/config"))});
const { exp } = getConfig(${JSON.stringify(__dirname)}, { skipSDKVersionRequirement: true });
process.stdout.write("\\nAPP_CONFIG_JSON:" + JSON.stringify(exp) + "\\n");`;
  const output = execFileSync(process.execPath, ["-e", script], {
    env: process.env,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const line = output.split("\n").find((candidate) => candidate.startsWith("APP_CONFIG_JSON:"));
  if (!line) throw new Error(`The app config printed nothing: ${output}`);
  return JSON.parse(line.slice("APP_CONFIG_JSON:".length));
}

afterEach(restoreEnv);

describe("native release version", () => {
  it("reserves the final iOS build slot for a stable release", () => {
    expect(getNativeReleaseVersion("0.2.6")).toEqual({
      appVersion: "0.2.6",
      androidVersionCode: 2006,
      iosBuildNumber: "2006999",
    });
  });

  it("gives each beta a unique iOS build slot under the stable app version", () => {
    expect(getNativeReleaseVersion("0.2.6-beta.2")).toEqual({
      appVersion: "0.2.6",
      androidVersionCode: 2006,
      iosBuildNumber: "2006002",
    });
  });

  it("rejects beta numbers that consume the stable iOS build slot", () => {
    expect(() => getNativeReleaseVersion("0.2.6-beta.999")).toThrow(
      "iOS beta number must be between 1 and 998",
    );
  });

  it("derives one F-Droid version code per published ABI", () => {
    expect(FDROID_ABI_VERSION_CODE_SUFFIXES).toEqual({
      "armeabi-v7a": 1,
      "arm64-v8a": 2,
      x86: 3,
      x86_64: 4,
    });
    expect(getFdroidVersionCodes("0.5.0")).toEqual([
      { abi: "armeabi-v7a", versionCode: 50001 },
      { abi: "arm64-v8a", versionCode: 50002 },
      { abi: "x86", versionCode: 50003 },
      { abi: "x86_64", versionCode: 50004 },
    ]);
  });

  it("gives Stable and Beta app configs their native build numbers", () => {
    expect(getAppConfigVersion("0.2.6")).toEqual({
      version: "0.2.6",
      native: { appVersion: "0.2.6", androidVersionCode: 2006, iosBuildNumber: "2006999" },
    });
    expect(getAppConfigVersion("0.2.6-beta.2")).toEqual({
      version: "0.2.6",
      native: { appVersion: "0.2.6", androidVersionCode: 2006, iosBuildNumber: "2006002" },
    });
  });

  it("names a Nightly app config by its own version and takes no native build number", () => {
    expect(getAppConfigVersion("0.21.4-nightly.20261214.1")).toEqual({
      version: "0.21.4-nightly.20261214.1",
      native: null,
    });
  });

  it("still rejects versions that are neither Stable, Beta nor Nightly", () => {
    expect(() => getAppConfigVersion("0.21.4-nightly.1")).toThrow(
      "Cannot derive native release version from unsupported version",
    );
    expect(() => getAppConfigVersion("0.21.4-nightly.20261214.0")).toThrow(
      "Cannot derive native release version from unsupported version",
    );
    expect(() => getNativeReleaseVersion("0.21.4-nightly.20261214.1")).toThrow(
      "Cannot derive native release version from unsupported version",
    );
  });

  it("reserves minor version 999 for iOS Nightly builds", () => {
    expect(NIGHTLY_IOS_APP_VERSION).toBe("0.999.0");
    expect(() => getNativeReleaseVersion("0.999.0")).toThrow(/999.*reserved/i);
    expect(() => getNativeReleaseVersion("0.999.1-beta.1")).toThrow(/999.*reserved/i);
    expect(() => getNativeReleaseVersion("1.999.0")).toThrow(/999.*reserved/i);
    expect(getNativeReleaseVersion("0.998.999")).toEqual({
      appVersion: "0.998.999",
      androidVersionCode: 998999,
      iosBuildNumber: "998999999",
    });
  });

  it("derives deterministic YYYYMMDDNN Nightly native build numbers and rejects N > 99", () => {
    expect(getNightlyNativeBuildNumber("0.21.4-nightly.20261214.1")).toBe(2026121401);
    expect(getNightlyNativeBuildNumber("0.21.4-nightly.20261214.99")).toBe(2026121499);
    expect(() => getNightlyNativeBuildNumber("0.21.4-nightly.20261214.100")).toThrow(
      /between 1 and 99/i,
    );
    expect(() => getNightlyNativeBuildNumber("0.21.4")).toThrow(/unsupported version/i);
  });

  it("gives the app config Amble's version and native build numbers", () => {
    process.env.APP_VARIANT = "production";
    delete process.env.PASEO_FDROID_BUILD;

    const config = loadAppConfig();
    expect(config.name).toBe("Amble");
    expect(config.version).toBe(ambleVersion.version);
    expect(config.ios.bundleIdentifier).toBe("net.lyrestudio.lyre");
    expect(config.ios.buildNumber).toBe(getNativeReleaseVersion(pkg.version).iosBuildNumber);
    expect(config.android.versionCode).toBe(ambleVersion.androidVersionCode);
  });

  it("derives the F-Droid version code from the package version", () => {
    process.env.APP_VARIANT = "production";
    process.env.PASEO_FDROID_BUILD = "1";

    const fdroid = loadAppConfig();
    expect(fdroid.version).toBe(ambleVersion.version);
    expect(fdroid.android.package).toBe("net.lyrestudio.lyre");
    expect(fdroid.android.versionCode).toBe(
      getNativeReleaseVersion(pkg.version).androidVersionCode,
    );
    expect(fdroid.extra.fdroidBuild).toBe(true);
  });

  it("has no Nightly EAS build profiles and uses the local app version source", () => {
    expect(easConfig.cli.appVersionSource).toBe("local");
    expect(Object.keys(easConfig.build).filter((name) => name.includes("nightly"))).toEqual([]);
  });
});
