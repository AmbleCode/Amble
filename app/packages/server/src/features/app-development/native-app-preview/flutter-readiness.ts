import path from "node:path";
import { lstat, realpath } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  assertFlutterAuthority,
  flutterContained,
  readFlutterFile,
  type FlutterContext,
} from "./flutter-project.js";
import { flutterPubCache, inspectFlutterSdkCache } from "./flutter-sdk-cache.js";

export interface FlutterReadinessInput extends FlutterContext {
  environment: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  sdkRoot?: string;
  targetPlatform?: "android" | "ios";
  intent?: "development" | "archive";
}
export type FlutterReadinessId =
  | "sdk"
  | "engine-artifacts"
  | "packages"
  | "native-project"
  | "native-dependencies";
export interface FlutterReadinessRequirement {
  id: FlutterReadinessId;
  status: "ready" | "missing" | "unknown" | "unsupported";
  code: "FLUTTER_READY" | "FLUTTER_MISSING" | "FLUTTER_UNVERIFIED" | "FLUTTER_UNSUPPORTED";
  recovery:
    | "none"
    | "install-flutter"
    | "prepare-flutter-packages"
    | "prepare-native-project"
    | "select-supported-host"
    | "retry-readiness";
  platform?: "android" | "ios";
}
export interface FlutterReadinessResult {
  ready: boolean;
  requirements: FlutterReadinessRequirement[];
}
export interface FlutterInstalledSdk {
  root: string;
  dart: string;
  snapshot: string;
}

async function sdkCandidates(input: FlutterReadinessInput): Promise<string[]> {
  if (input.sdkRoot) return [input.sdkRoot];
  const candidates = input.environment.FLUTTER_ROOT ? [input.environment.FLUTTER_ROOT] : [];
  const executable = (input.platform ?? process.platform) === "win32" ? "flutter.bat" : "flutter";
  const directories = (input.environment.PATH ?? input.environment.Path ?? "")
    .split(path.delimiter)
    .filter(Boolean)
    .slice(0, 64);
  for (const directory of directories) {
    if (
      !path.isAbsolute(directory) ||
      flutterContained(path.resolve(input.root), path.resolve(directory))
    )
      continue;
    try {
      const installed = await realpath(path.join(directory, executable));
      assertFlutterAuthority(input);
      candidates.push(path.dirname(path.dirname(installed)));
    } catch (error) {
      assertFlutterAuthority(input);
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return [...new Set(candidates)];
}

/** SDK roots are selected from host configuration, never an incoming project executable. */
export async function resolveFlutterSdk(
  input: FlutterReadinessInput,
): Promise<FlutterInstalledSdk | null> {
  assertFlutterAuthority(input);
  const projectRoot = await realpath(input.root);
  assertFlutterAuthority(input);
  const candidates = await sdkCandidates(input);
  for (const candidate of candidates.slice(0, 64)) {
    if (
      !candidate ||
      !path.isAbsolute(candidate) ||
      candidate.includes("\0") ||
      flutterContained(path.resolve(input.root), path.resolve(candidate))
    )
      continue;
    try {
      const root = await realpath(candidate);
      assertFlutterAuthority(input);
      if (flutterContained(projectRoot, root)) continue;
      const dart = path.join(
        root,
        "bin/cache/dart-sdk/bin",
        (input.platform ?? process.platform) === "win32" ? "dart.exe" : "dart",
      );
      const snapshot = path.join(root, "bin/cache/flutter_tools.snapshot");
      const metadata = await Promise.all([lstat(dart), lstat(snapshot)]);
      assertFlutterAuthority(input);
      const canonical = await Promise.all([realpath(dart), realpath(snapshot)]);
      assertFlutterAuthority(input);
      if (
        metadata.every((item) => item.isFile() && !item.isSymbolicLink()) &&
        canonical[0] === dart &&
        canonical[1] === snapshot
      )
        return { root, dart, snapshot };
    } catch (error) {
      assertFlutterAuthority(input);
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return null;
}
async function packagesReady(
  input: FlutterReadinessInput,
  sdk: FlutterInstalledSdk,
): Promise<"ready" | "missing" | "unknown"> {
  const text = await readFlutterFile(input, ".dart_tool/package_config.json");
  const lock = await readFlutterFile(input, "pubspec.lock");
  if (!text || !lock) return "missing";
  const config = JSON.parse(text);
  if (
    config.configVersion !== 2 ||
    !Array.isArray(config.packages) ||
    config.packages.length > 2048 ||
    !config.packages.length
  )
    return "unknown";
  const root = await realpath(input.root);
  assertFlutterAuthority(input);
  const cache = flutterPubCache(input);
  const allowedRoots = [
    root,
    sdk.root,
    ...(path.isAbsolute(cache) ? [await realpath(cache).catch(() => cache)] : []),
  ];
  assertFlutterAuthority(input);
  for (const entry of config.packages) {
    if (typeof entry.rootUri !== "string" || entry.rootUri.length > 4096) return "unknown";
    const url = new URL(
      entry.rootUri,
      pathToFileURL(path.join(root, ".dart_tool/package_config.json")),
    );
    if (url.protocol !== "file:") return "unknown";
    const candidate = fileURLToPath(url);
    if (!allowedRoots.some((base) => flutterContained(base, candidate))) return "unknown";
    const canonical = await realpath(candidate);
    assertFlutterAuthority(input);
    if (!allowedRoots.some((base) => flutterContained(base, canonical))) return "unknown";
    const metadata = await lstat(path.join(canonical, "pubspec.yaml"));
    assertFlutterAuthority(input);
    if (!metadata.isFile() || metadata.isSymbolicLink()) return "unknown";
  }
  // A configuration generated before a changed manifest/lock requires explicit package preparation.
  const files = await Promise.all(
    ["pubspec.yaml", "pubspec.lock", ".dart_tool/package_config.json"].map((name) =>
      lstat(path.join(root, name)),
    ),
  );
  assertFlutterAuthority(input);
  return files[2]!.mtimeMs >= Math.max(files[0]!.mtimeMs, files[1]!.mtimeMs) ? "ready" : "unknown";
}
function row(
  id: FlutterReadinessId,
  status: FlutterReadinessRequirement["status"],
  recovery: FlutterReadinessRequirement["recovery"],
  platform?: "android" | "ios",
): FlutterReadinessRequirement {
  const codes = {
    ready: "FLUTTER_READY",
    missing: "FLUTTER_MISSING",
    unsupported: "FLUTTER_UNSUPPORTED",
    unknown: "FLUTTER_UNVERIFIED",
  } as const;
  const code = codes[status];
  return {
    id,
    status,
    code,
    recovery: status === "ready" ? "none" : recovery,
    ...(platform ? { platform } : {}),
  };
}
async function fact(
  input: FlutterReadinessInput,
  action: () => Promise<boolean | "ready" | "missing" | "unknown">,
): Promise<FlutterReadinessRequirement["status"]> {
  try {
    const result = await action();
    assertFlutterAuthority(input);
    if (result === true) return "ready";
    if (result === false) return "unknown";
    return result;
  } catch (error) {
    assertFlutterAuthority(input);
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "unknown";
  }
}
async function nativeDependenciesReady(input: FlutterReadinessInput): Promise<boolean | "missing"> {
  const podfile = await readFlutterFile(input, "ios/Podfile");
  if (!podfile) return true;
  const lock = await readFlutterFile(input, "ios/Podfile.lock");
  const manifest = await readFlutterFile(input, "ios/Pods/Manifest.lock");
  if (!lock || !manifest) return "missing";
  if (lock !== manifest) return false;
  const lockMetadata = await lstat(path.join(input.root, "ios/Podfile.lock"));
  assertFlutterAuthority(input);
  for (const relative of ["ios/Podfile", "pubspec.lock", ".flutter-plugins-dependencies"]) {
    if ((await readFlutterFile(input, relative)) === null) continue;
    const metadata = await lstat(path.join(input.root, relative));
    assertFlutterAuthority(input);
    if (metadata.mtimeMs > lockMetadata.mtimeMs) return false;
  }
  return true;
}
/** Passive facts only: even flutter --version can bootstrap an incomplete SDK, so it is not executed. */
export async function inspectFlutterReadiness(
  input: FlutterReadinessInput,
): Promise<FlutterReadinessResult> {
  assertFlutterAuthority(input);
  let sdk: FlutterInstalledSdk | null = null;
  const sdkStatus = await fact(input, async () => {
    sdk = await resolveFlutterSdk(input);
    return sdk ? "ready" : "missing";
  });
  const requirements = [row("sdk", sdkStatus, "install-flutter")];
  if (input.targetPlatform === "ios" && (input.platform ?? process.platform) !== "darwin") {
    requirements.push(row("native-project", "unsupported", "select-supported-host", "ios"));
  } else if (sdk) {
    const installed: FlutterInstalledSdk = sdk;
    requirements.push(
      row(
        "engine-artifacts",
        await fact(input, () => inspectFlutterSdkCache(input, installed)),
        "install-flutter",
        input.targetPlatform,
      ),
    );
    requirements.push(
      row(
        "packages",
        await fact(input, () => packagesReady(input, installed)),
        "prepare-flutter-packages",
      ),
    );
    if (input.targetPlatform) {
      const relative =
        input.targetPlatform === "ios"
          ? "ios/Runner/Info.plist"
          : "android/app/src/main/AndroidManifest.xml";
      requirements.push(
        row(
          "native-project",
          await fact(input, async () =>
            (await readFlutterFile(input, relative)) ? "ready" : "missing",
          ),
          "prepare-native-project",
          input.targetPlatform,
        ),
      );
    }
    if (input.targetPlatform === "ios") {
      requirements.push(
        row(
          "native-dependencies",
          await fact(input, () => nativeDependenciesReady(input)),
          "prepare-native-project",
          "ios",
        ),
      );
    }
  }
  assertFlutterAuthority(input);
  return { ready: requirements.every((item) => item.status === "ready"), requirements };
}
