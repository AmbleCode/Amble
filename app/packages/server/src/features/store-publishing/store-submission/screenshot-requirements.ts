import type { FastlaneActionParameters, StorePlatform } from "@getpaseo/protocol/store-submission";
import { probeReleaseEnvironment, type StoreReleaseEnvironment } from "./inspect.js";
import { RELEASE_TOOL_REQUIREMENTS } from "./requirement-messages.js";

export function hasNativeAndroidProject(
  env: Pick<StoreReleaseEnvironment, "exists" | "join">,
  cwd: string,
): boolean {
  return ["gradlew", "gradlew.bat"].some((name) => env.exists(env.join(cwd, "android", name)));
}

export function hasNativeIosProject(
  env: Pick<StoreReleaseEnvironment, "exists" | "join" | "readDir">,
  cwd: string,
): boolean {
  try {
    return (env.readDir?.(env.join(cwd, "ios")) ?? []).some((name) =>
      /\.xc(workspace|odeproj)$/.test(name),
    );
  } catch {
    return false;
  }
}

export function screenshotOutput(platform: StorePlatform): string {
  return platform === "android" ? "fastlane/metadata/android" : "fastlane/screenshots";
}

/** Check only facts we can prove. Configured custom APK/test paths remain Fastlane-owned. */
export function screenshotRequirement(
  env: StoreReleaseEnvironment,
  cwd: string,
  id: string,
  parameters: FastlaneActionParameters = {},
): string | null {
  if (id === "ios.snapshot") {
    if ((env.platform ?? process.platform) !== "darwin")
      return RELEASE_TOOL_REQUIREMENTS.iosCaptureNeedsMac;
    if (!hasNativeIosProject(env, cwd)) return RELEASE_TOOL_REQUIREMENTS.iosProject;
    if (!["Snapfile", "fastlane/Snapfile"].some((path) => env.exists(env.join(cwd, path))))
      return RELEASE_TOOL_REQUIREMENTS.snapfile;
  }
  if (id === "android.screengrab") {
    if (!hasNativeAndroidProject(env, cwd)) return RELEASE_TOOL_REQUIREMENTS.androidProject;
    if (
      !["Screengrabfile", "fastlane/Screengrabfile"].some((path) => env.exists(env.join(cwd, path)))
    )
      return RELEASE_TOOL_REQUIREMENTS.screengrabfile;
  }
  if (id === "screenshots.frame") {
    const directory = env.join(cwd, screenshotOutput(parameters.screenshotPlatform ?? "ios"));
    if (!env.exists(directory)) return RELEASE_TOOL_REQUIREMENTS.framingNeedsOutput;
  }
  return null;
}

/** Host-owned probes; stdout never crosses the feature boundary. */
export async function screenshotToolRequirement(
  env: StoreReleaseEnvironment,
  cwd: string,
  id: string,
): Promise<string | null> {
  if (id === "screenshots.frame") {
    if (
      !(await probeReleaseEnvironment(env, "magick", ["-version"], cwd)).ok &&
      !(await probeReleaseEnvironment(env, "convert", ["-version"], cwd)).stdout.includes(
        "ImageMagick",
      )
    )
      return RELEASE_TOOL_REQUIREMENTS.imageMagick;
  }
  if (
    id === "ios.snapshot" &&
    !(await probeReleaseEnvironment(env, "xcodebuild", ["-version"], cwd)).ok
  )
    return RELEASE_TOOL_REQUIREMENTS.xcode;
  if (id === "android.screengrab") {
    const result = await probeReleaseEnvironment(env, "adb", ["devices"], cwd);
    if (!result.ok || !/^\S+\s+device\s*$/m.test(result.stdout))
      return RELEASE_TOOL_REQUIREMENTS.androidDevice;
  }
  return null;
}
