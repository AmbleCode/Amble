import type { NativeSourceChange, NativeChangeAction } from "./change-classification.js";

/** Deleted and renamed files are classified without trying to open their old paths. */
export function classifyFlutterChange(
  change: NativeSourceChange,
  assets: readonly string[],
): NativeChangeAction | "hot-reload" {
  const value = change.path.replaceAll("\\", "/");
  const parts = value.split("/");
  if (
    !value ||
    value.length > 4096 ||
    value.includes(":") ||
    Array.from(value).some((character) => character.charCodeAt(0) < 32) ||
    parts.some((part) => !part || part === "." || part === "..")
  )
    return "none";
  if (
    [
      "pubspec.yaml",
      "pubspec.lock",
      ".dart_tool/package_config.json",
      ".flutter-plugins",
      ".flutter-plugins-dependencies",
      "ios/Podfile",
      "ios/Podfile.lock",
      "android/gradle/wrapper/gradle-wrapper.properties",
    ].includes(value)
  )
    return "prepare";
  if (
    parts.some((part) =>
      [".git", ".dart_tool", "build", "Pods", ".gradle", ".symlinks", "ephemeral", ".cxx"].includes(
        part,
      ),
    )
  )
    return "none";
  if (
    [
      "ios/Flutter/Generated.xcconfig",
      "ios/Flutter/flutter_export_environment.sh",
      "android/local.properties",
    ].includes(value) ||
    value.includes("GeneratedPluginRegistrant")
  )
    return "none";
  if (
    parts[0] === "ios" ||
    parts[0] === "android" ||
    /\.(?:c|cc|cpp|h|hpp|swift|m|mm|kt|java)$/u.test(value)
  )
    return "rebuild";
  if (
    value.endsWith(".dart") ||
    assets.some((asset) => value === asset || (asset.endsWith("/") && value.startsWith(asset)))
  )
    return "hot-reload";
  return "none";
}
