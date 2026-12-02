import type { FastlaneActionParameters, StorePlatform } from "@getpaseo/protocol/store-submission";
import { probeReleaseEnvironment, type StoreReleaseEnvironment } from "./inspect.js";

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
      return "iOS capture needs a Mac with Xcode. Connect to a Mac, then check again.";
    if (!hasNativeIosProject(env, cwd))
      return "Generate the native iOS project on your Mac first, then add a UI Test target in Xcode.";
    if (!["Snapfile", "fastlane/Snapfile"].some((path) => env.exists(env.join(cwd, path))))
      return "Create and edit the Snapfile in Prepare screenshots, then check again.";
  }
  if (id === "android.screengrab") {
    if (!hasNativeAndroidProject(env, cwd))
      return "Generate the native Android project first (npx expo prebuild --platform android for an Expo project). This does not upload to a store.";
    if (
      !["Screengrabfile", "fastlane/Screengrabfile"].some((path) => env.exists(env.join(cwd, path)))
    )
      return "Create and edit the Screengrabfile in Prepare screenshots, then build the debug app and test APKs.";
  }
  if (id === "screenshots.frame") {
    const directory = env.join(cwd, screenshotOutput(parameters.screenshotPlatform ?? "ios"));
    if (!env.exists(directory))
      return "Capture screenshots first. Framing reads fastlane/screenshots for iOS or fastlane/metadata/android for Android.";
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
      return "Install ImageMagick on this computer, then check again. Fastlane downloads device frames on its first run.";
  }
  if (
    id === "ios.snapshot" &&
    !(await probeReleaseEnvironment(env, "xcodebuild", ["-version"], cwd)).ok
  )
    return "Install Xcode and select its command-line tools on the Mac, then check again.";
  if (id === "android.screengrab") {
    const result = await probeReleaseEnvironment(env, "adb", ["devices"], cwd);
    if (!result.ok || !/^\S+\s+device\s*$/m.test(result.stdout))
      return "Start an Android emulator or connect and authorize a device, then check again.";
  }
  return null;
}
