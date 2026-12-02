import { expect, test } from "vitest";
import { buildFastlaneCommand, buildIosBuildCommand } from "./commands.js";

test("builds a supply command for an Android App Bundle", () => {
  expect(
    buildFastlaneCommand({
      platform: "android",
      appIdentifier: "net.example.app",
      artifactPath: "/builds/app.aab",
      credentialsPath: "/secrets/play.json",
      track: "internal",
      releaseStatus: "draft",
    }),
  ).toEqual({
    command: "fastlane",
    args: [
      "supply",
      "--aab",
      "/builds/app.aab",
      "--package_name",
      "net.example.app",
      "--track",
      "internal",
      "--release_status",
      "draft",
      "--skip_upload_metadata",
      "true",
      "--skip_upload_images",
      "true",
      "--skip_upload_screenshots",
      "true",
      "--skip_upload_changelogs",
      "true",
    ],
    env: { SUPPLY_JSON_KEY: "/secrets/play.json" },
  });
});

test("uses --apk for an APK and keeps credentials out of the argument list", () => {
  const command = buildFastlaneCommand({
    platform: "android",
    appIdentifier: "net.example.app",
    artifactPath: "/builds/APP.APK",
    credentialsPath: "/secrets/play.json",
    track: "production",
    releaseStatus: "completed",
  });
  expect(command.args).toContain("--apk");
  expect(command.args).not.toContain("/secrets/play.json");
});

test("builds an App Store ipa with automatic signing through gym", () => {
  expect(buildIosBuildCommand()).toEqual({
    command: "fastlane",
    args: [
      "run",
      "build_app",
      "export_method:app-store",
      "output_directory:build",
      "output_name:app.ipa",
    ],
    env: { GYM_XCARGS: "-allowProvisioningUpdates" },
  });
});

test("reviewed export arguments stay fixed and leave the legacy default untouched", () => {
  const command = buildIosBuildCommand({
    exportMethod: "ad-hoc",
    outputDirectory: "/configured/export",
    outputName: "signed.ipa",
    archivePath: "/configured/archive/App.xcarchive",
    derivedDataPath: "/configured/DerivedData",
    projectPath: "ios/App.xcworkspace",
    scheme: "App",
    skipBuildArchive: true,
  });
  expect(command.args).toContain("export_method:ad-hoc");
  expect(command.args).toContain("workspace:ios/App.xcworkspace");
  expect(command.args).toContain("skip_build_archive:true");
  expect(command.args).not.toContain("deliver");
  expect(command.env).toEqual({ GYM_XCARGS: "-allowProvisioningUpdates" });
});

test("builds a deliver command for an IPA without touching store listings", () => {
  expect(
    buildFastlaneCommand({
      platform: "ios",
      appIdentifier: "net.example.app",
      artifactPath: "/builds/app.ipa",
      credentialsPath: "/secrets/asc-key.json",
      track: "internal",
      releaseStatus: "draft",
    }),
  ).toEqual({
    command: "fastlane",
    args: [
      "deliver",
      "--app_identifier",
      "net.example.app",
      "--ipa",
      "/builds/app.ipa",
      "--api_key_path",
      "/secrets/asc-key.json",
      "--skip_screenshots",
      "--skip_metadata",
    ],
    env: {},
  });
});
