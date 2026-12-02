import type { NativePreviewUpdateMode } from "@getpaseo/protocol/native-preview-control";

export interface NativeSourceChange {
  path: string;
  type: "create" | "update" | "delete";
}

export type NativeChangeAction =
  | "none"
  | "refresh"
  | "hot-reload"
  | "restart-packager"
  | "rebuild"
  | "prepare";

export interface NativeChangeSelection {
  expo?: boolean;
  updateMode?: NativePreviewUpdateMode;
}

export interface NativeChangeBatch {
  action: Exclude<NativeChangeAction, "none" | "refresh">;
  changes: readonly NativeSourceChange[];
  truncated: boolean;
}

const EXCLUDED = new Set([
  ".git",
  "node_modules",
  "build",
  "deriveddata",
  ".gradle",
  ".amble",
  ".lyre",
  "output",
  "pods",
  ".expo",
]);
const NATIVE_EXTENSIONS = new Set([
  ".kt",
  ".java",
  ".swift",
  ".m",
  ".mm",
  ".h",
  ".gradle",
  ".kts",
  ".xml",
  ".plist",
  ".pbxproj",
  ".xcconfig",
  ".xcscheme",
  ".xcworkspacedata",
  ".storyboard",
  ".xib",
  ".strings",
  ".stringsdict",
  ".xcstrings",
  ".entitlements",
  ".c",
  ".cpp",
  ".hpp",
  ".metal",
  ".xcassets",
]);
const DEPENDENCIES = new Set([
  "package.json",
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lock",
  "bun.lockb",
  "podfile",
  "podfile.lock",
  "gemfile",
  "gemfile.lock",
]);
const NATIVE_BUILD_FILES = new Set([
  "libs.versions.toml",
  "package.resolved",
  "gradlew",
  "gradlew.bat",
]);
const RUNTIME_EXTENSIONS =
  /\.(?:[cm]?[jt]sx?|json|css|scss|sass|less|html?|png|jpe?g|gif|webp|avif|svg|ico|ttf|otf|woff2?|mp[34]|wav|ogg|wasm)$/iu;

function sourceParts(input: string): string[] | null {
  if (!input || Buffer.byteLength(input, "utf8") > 4096 || input.includes(":")) return null;
  if (
    [...input].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
  )
    return null;
  const parts = input.replaceAll("\\", "/").split("/");
  return parts.some(
    (part) => !part || part === "." || part === ".." || EXCLUDED.has(part.toLowerCase()),
  )
    ? null
    : parts;
}

function expoMetadataChange(
  parts: string[],
  basename: string,
  updateMode?: NativePreviewUpdateMode,
): NativeChangeAction | undefined {
  const rootFile = parts.length === 1;
  if (
    DEPENDENCIES.has(basename) ||
    (rootFile && /^app\.(?:json|config\.[cm]?[jt]s)$/u.test(basename))
  )
    return "prepare";
  if (
    rootFile &&
    (/^(?:metro|babel)\.config\.[cm]?[jt]s$/u.test(basename) || /^\.env(?:\..+)?$/u.test(basename))
  )
    return updateMode === "bundled" ? "rebuild" : "restart-packager";
  if (parts[0] === "plugins" || basename === "react-native.config.js") return "prepare";
  return undefined;
}

/** Deleted paths are classified lexically; admission and reads stay with the filesystem gateway. */
export function classifyNativePreviewChange(
  change: NativeSourceChange,
  selection: NativeChangeSelection = {},
): NativeChangeAction {
  const parts = sourceParts(change.path);
  if (!parts) return "none";
  const basename = parts.at(-1)!.toLowerCase();
  if (selection.expo) {
    const metadata = expoMetadataChange(parts, basename, selection.updateMode);
    if (metadata) return metadata;
  }
  if (parts.some((part) => /\.(?:xcassets|bundle)$/iu.test(part))) return "rebuild";
  const sourceIndex = parts.indexOf("src");
  if (
    sourceIndex >= 0 &&
    parts.slice(sourceIndex + 1).some((part) => part === "res" || part === "assets")
  )
    return "rebuild";
  if (NATIVE_BUILD_FILES.has(basename) || basename.endsWith(".properties")) return "rebuild";
  const dot = basename.lastIndexOf(".");
  if (dot >= 0 && NATIVE_EXTENSIONS.has(basename.slice(dot))) return "rebuild";
  if (selection.expo && (parts[0] === "ios" || parts[0] === "android")) return "rebuild";
  if (selection.expo && RUNTIME_EXTENSIONS.test(basename))
    return selection.updateMode === "bundled" ? "rebuild" : "refresh";
  return "none";
}

export function nativeChangePriority(action: NativeChangeAction): number {
  return ["none", "refresh", "hot-reload", "restart-packager", "rebuild", "prepare"].indexOf(
    action,
  );
}
