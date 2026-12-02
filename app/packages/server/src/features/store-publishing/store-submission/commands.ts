import type { StoreSubmissionCommand, StorePlatform } from "./types.js";

interface FastlaneCommandFacts {
  platform: StorePlatform;
  appIdentifier: string;
  artifactPath: string;
  credentialsPath: string;
  track: string;
  releaseStatus: string;
  /** Resolved executable (a vendored fastlane path or `fastlane` on PATH). */
  fastlaneCommand?: string;
  /** Environment the resolved fastlane needs, merged over the store credentials. */
  fastlaneEnv?: Record<string, string>;
}

function androidArtifactFlag(artifactPath: string): "--apk" | "--aab" {
  return artifactPath.toLowerCase().endsWith(".apk") ? "--apk" : "--aab";
}

interface IosBuildCommandFacts {
  /** Resolved executable (a vendored fastlane path or `fastlane` on PATH). */
  fastlaneCommand?: string;
  /** Environment the resolved fastlane needs (vendored Ruby + gems). */
  fastlaneEnv?: Record<string, string>;
  /** Host-reviewed export-only options. Omission preserves the existing Publish recipe. */
  exportMethod?: "development" | "ad-hoc" | "app-store";
  outputDirectory?: string;
  outputName?: string;
  archivePath?: string;
  derivedDataPath?: string;
  projectPath?: string;
  scheme?: string;
  xcargs?: string;
  skipPackageIpa?: boolean;
  skipBuildArchive?: boolean;
}

/**
 * `build_app` (gym) archives and exports the App Store `.ipa`. gym has no App Store
 * Connect key option, so automatic signing is enabled through `xcodebuild`'s
 * `-allowProvisioningUpdates` (passed via `GYM_XCARGS`); the Mac must be signed into
 * Xcode. The App Store Connect key is used by `deliver` for the upload.
 */
export function buildIosBuildCommand({
  fastlaneCommand = "fastlane",
  fastlaneEnv = {},
  exportMethod = "app-store",
  outputDirectory = "build",
  outputName = "app.ipa",
  archivePath,
  derivedDataPath,
  projectPath,
  scheme,
  xcargs,
  skipPackageIpa,
  skipBuildArchive,
}: IosBuildCommandFacts = {}): StoreSubmissionCommand {
  return {
    command: fastlaneCommand,
    args: [
      "run",
      "build_app",
      `export_method:${exportMethod}`,
      `output_directory:${outputDirectory}`,
      `output_name:${outputName}`,
      ...(archivePath ? [`archive_path:${archivePath}`] : []),
      ...(derivedDataPath ? [`derived_data_path:${derivedDataPath}`] : []),
      ...(projectPath
        ? [`${projectPath.endsWith(".xcworkspace") ? "workspace" : "project"}:${projectPath}`]
        : []),
      ...(scheme ? [`scheme:${scheme}`, "configuration:Release"] : []),
      ...(skipPackageIpa ? ["skip_package_ipa:true"] : []),
      ...(skipBuildArchive ? ["skip_build_archive:true"] : []),
    ],
    env: { ...fastlaneEnv, GYM_XCARGS: xcargs ?? "-allowProvisioningUpdates" },
  };
}

export function buildFastlaneCommand({
  platform,
  appIdentifier,
  artifactPath,
  credentialsPath,
  track,
  releaseStatus,
  fastlaneCommand = "fastlane",
  fastlaneEnv = {},
}: FastlaneCommandFacts): StoreSubmissionCommand {
  if (platform === "android") {
    return {
      command: fastlaneCommand,
      args: [
        "supply",
        androidArtifactFlag(artifactPath),
        artifactPath,
        "--package_name",
        appIdentifier,
        "--track",
        track,
        "--release_status",
        releaseStatus,
        "--skip_upload_metadata",
        "true",
        "--skip_upload_images",
        "true",
        "--skip_upload_screenshots",
        "true",
        "--skip_upload_changelogs",
        "true",
      ],
      env: { ...fastlaneEnv, SUPPLY_JSON_KEY: credentialsPath },
    };
  }
  return {
    command: fastlaneCommand,
    args: [
      "deliver",
      "--app_identifier",
      appIdentifier,
      "--ipa",
      artifactPath,
      "--api_key_path",
      credentialsPath,
      "--skip_screenshots",
      "--skip_metadata",
    ],
    env: { ...fastlaneEnv },
  };
}
