import { expect, test } from "vitest";
import { buildReleasePrerequisites, type ReleasePrerequisiteFacts } from "./prerequisites.js";

function facts(overrides: Partial<ReleasePrerequisiteFacts> = {}): ReleasePrerequisiteFacts {
  return {
    platform: "android",
    sourceChoice: "current-tree",
    branch: "main",
    remote: "origin",
    appIdentifier: "net.example.app",
    fastlaneInstalled: true,
    rubyInstalled: true,
    homebrewInstalled: false,
    credentialsPath: "/proj/.amble/store/play-service-account.json",
    hostPlatform: "linux",
    androidProjectExists: true,
    androidToolchainReady: true,
    signingReady: true,
    iosProjectExists: true,
    iosToolchainReady: true,
    ...overrides,
  };
}

test("lists every Android requirement as satisfied when the project is ready", () => {
  const items = buildReleasePrerequisites(facts());
  expect(items.map((item) => item.id)).toEqual([
    "app-identity",
    "fastlane",
    "credentials",
    "android-project",
    "android-toolchain",
    "android-signing",
  ]);
  expect(items.every((item) => item.status === "satisfied")).toBe(true);
});

test("adds the git source item only when pushing uncommitted work", () => {
  const ids = buildReleasePrerequisites(facts({ sourceChoice: "push-uncommitted" })).map(
    (item) => item.id,
  );
  expect(ids).toContain("git-source");
});

test("reports a missing remote as a fixable git source item", () => {
  const item = buildReleasePrerequisites(
    facts({ sourceChoice: "push-uncommitted", remote: null }),
  ).find((entry) => entry.id === "git-source");
  expect(item?.status).toBe("missing");
  expect(item?.fix).toContain("remote");
});

test("offers one-tap Homebrew install on macOS when Homebrew is present", () => {
  const item = buildReleasePrerequisites(
    facts({ fastlaneInstalled: false, hostPlatform: "darwin", homebrewInstalled: true }),
  ).find((entry) => entry.id === "fastlane");
  expect(item?.status).toBe("missing");
  expect(item?.install?.recipeId).toBe("fastlane-brew");
  expect(item?.install?.command).toBe("brew install fastlane");
});

test("falls back to the RubyGems recipe when Ruby is present", () => {
  const item = buildReleasePrerequisites(
    facts({ fastlaneInstalled: false, hostPlatform: "linux", homebrewInstalled: false }),
  ).find((entry) => entry.id === "fastlane");
  expect(item?.install?.recipeId).toBe("fastlane-gem");
});

test("shows the command without a one-tap install when no package manager is found", () => {
  const item = buildReleasePrerequisites(
    facts({
      fastlaneInstalled: false,
      hostPlatform: "linux",
      rubyInstalled: false,
      homebrewInstalled: false,
    }),
  ).find((entry) => entry.id === "fastlane");
  expect(item?.install).toBeNull();
  expect(item?.fix).toContain("gem install fastlane");
});

test("names the credential file to add when credentials are missing", () => {
  const item = buildReleasePrerequisites(facts({ credentialsPath: null })).find(
    (entry) => entry.id === "credentials",
  );
  expect(item?.status).toBe("missing");
  expect(item?.fix).toContain("play-service-account.json");
});

test("treats iOS on a non-Mac host as a manual step and still checks the toolchain", () => {
  const items = buildReleasePrerequisites(
    facts({ platform: "ios", hostPlatform: "linux", iosToolchainReady: false }),
  );
  const host = items.find((entry) => entry.id === "ios-host");
  const build = items.find((entry) => entry.id === "ios-artifact");
  expect(host?.status).toBe("manual");
  expect(build?.status).toBe("missing");
  expect(build?.fix).toContain("Xcode");
});

test("reports the iOS build as ready when Xcode is available", () => {
  const items = buildReleasePrerequisites(facts({ platform: "ios", hostPlatform: "darwin" }));
  const build = items.find((entry) => entry.id === "ios-artifact");
  expect(build?.status).toBe("satisfied");
  expect(build?.detail).toContain("Xcode");
});
