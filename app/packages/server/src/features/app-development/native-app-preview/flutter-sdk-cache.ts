import path from "node:path";
import { lstat, open, realpath } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assertFlutterAuthority, flutterContained } from "./flutter-project.js";
import type { FlutterInstalledSdk, FlutterReadinessInput } from "./flutter-readiness.js";

async function installedEntry(
  input: FlutterReadinessInput,
  root: string,
  relative: string,
  directory = false,
) {
  assertFlutterAuthority(input);
  const named = path.resolve(root, relative);
  if (!flutterContained(root, named)) throw new Error("FLUTTER_UNVERIFIED");
  const canonical = await realpath(named);
  assertFlutterAuthority(input);
  const metadata = await lstat(named);
  assertFlutterAuthority(input);
  if (
    canonical !== named ||
    metadata.isSymbolicLink() ||
    (directory ? !metadata.isDirectory() : !metadata.isFile())
  )
    throw new Error("FLUTTER_UNVERIFIED");
  return { named, metadata };
}

export async function readInstalledFlutterText(
  input: FlutterReadinessInput,
  root: string,
  relative: string,
): Promise<string> {
  const { named } = await installedEntry(input, root, relative);
  assertFlutterAuthority(input);
  const handle = await open(named, "r");
  try {
    assertFlutterAuthority(input);
    const metadata = await handle.stat();
    assertFlutterAuthority(input);
    if (!metadata.isFile() || metadata.size > 256 * 1024) throw new Error("FLUTTER_UNVERIFIED");
    const bytes = Buffer.alloc(256 * 1024 + 1);
    const read = await handle.read(bytes, 0, bytes.length, 0);
    assertFlutterAuthority(input);
    if (read.bytesRead > 256 * 1024) throw new Error("FLUTTER_UNVERIFIED");
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, read.bytesRead));
  } finally {
    await handle.close();
  }
}

export function flutterPubCache(input: FlutterReadinessInput): string {
  if (input.environment.PUB_CACHE) return input.environment.PUB_CACHE;
  return (input.platform ?? process.platform) === "win32"
    ? path.join(input.environment.LOCALAPPDATA ?? "", "Pub/Cache")
    : path.join(input.environment.HOME ?? "", ".pub-cache");
}

async function toolPackagesReady(
  input: FlutterReadinessInput,
  sdk: FlutterInstalledSdk,
): Promise<boolean> {
  const relative = "packages/flutter_tools/.dart_tool/package_config.json";
  const config = JSON.parse(await readInstalledFlutterText(input, sdk.root, relative));
  if (
    config.configVersion !== 2 ||
    !Array.isArray(config.packages) ||
    !config.packages.length ||
    config.packages.length > 2048
  )
    return false;
  const allowed = [sdk.root];
  const cache = flutterPubCache(input);
  if (path.isAbsolute(cache)) {
    const canonical = await realpath(cache).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return cache;
    });
    assertFlutterAuthority(input);
    allowed.push(canonical);
  }
  for (const entry of config.packages) {
    if (!entry || typeof entry.rootUri !== "string" || entry.rootUri.length > 4096) return false;
    const url = new URL(entry.rootUri, pathToFileURL(path.join(sdk.root, relative)));
    if (url.protocol !== "file:") return false;
    const candidate = fileURLToPath(url);
    if (!allowed.some((root) => flutterContained(root, candidate))) return false;
    let canonical: string;
    try {
      canonical = await realpath(candidate);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw error;
    }
    assertFlutterAuthority(input);
    if (!allowed.some((root) => flutterContained(root, canonical))) return false;
    try {
      await installedEntry(input, canonical, "pubspec.yaml");
    } catch (error) {
      // A referenced package root that does not exist makes the cache unverifiable, not missing.
      // The SDK's own flutter_tools manifest is different: its absence is an incomplete payload.
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      if (path.resolve(canonical) === path.resolve(sdk.root, "packages/flutter_tools")) throw error;
      return false;
    }
  }
  const manifest = await installedEntry(input, sdk.root, "packages/flutter_tools/pubspec.yaml");
  const lock = await installedEntry(input, sdk.root, "packages/flutter_tools/pubspec.lock");
  const packages = await installedEntry(input, sdk.root, relative);
  return (
    lock.metadata.mtimeMs >= manifest.metadata.mtimeMs &&
    packages.metadata.mtimeMs >= Math.max(lock.metadata.mtimeMs, manifest.metadata.mtimeMs)
  );
}

async function stamp(
  input: FlutterReadinessInput,
  sdk: FlutterInstalledSdk,
  name: string,
  expected?: string,
) {
  const version =
    expected ??
    (await readInstalledFlutterText(input, sdk.root, `bin/internal/${name}.version`)).trim();
  return (
    !!version &&
    (await readInstalledFlutterText(input, sdk.root, `bin/cache/${name}.stamp`)).trim() === version
  );
}

function hostDirectory(platform: NodeJS.Platform): string {
  if (platform === "darwin") return "darwin-x64";
  return `${platform === "win32" ? "windows" : "linux"}-${process.arch}`;
}

async function universalPayloads(
  input: FlutterReadinessInput,
  sdk: FlutterInstalledSdk,
): Promise<boolean> {
  const host = hostDirectory(input.platform ?? process.platform);
  for (const relative of [
    "bin/cache/pkg/sky_engine/pubspec.yaml",
    "bin/cache/pkg/flutter_gpu/pubspec.yaml",
    "bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf",
    "bin/cache/artifacts/gradle_wrapper/gradlew",
    "bin/cache/artifacts/gradle_wrapper/gradlew.bat",
    "bin/cache/artifacts/gradle_wrapper/gradle/wrapper/gradle-wrapper.jar",
    `bin/cache/artifacts/engine/${host}/font-subset${(input.platform ?? process.platform) === "win32" ? ".exe" : ""}`,
  ])
    await installedEntry(input, sdk.root, relative);
  for (const directory of [
    "common/flutter_patched_sdk",
    "common/flutter_patched_sdk_product",
    host,
  ]) {
    await installedEntry(input, sdk.root, `bin/cache/artifacts/engine/${directory}`, true);
  }
  if (!(await stamp(input, sdk, "material_fonts")) || !(await stamp(input, sdk, "gradle_wrapper")))
    return false;
  if ((input.platform ?? process.platform) !== "darwin") return true;
  // These are Flutter's universal cache prerequisites, independent of device use.
  for (const name of [
    "libimobiledevice",
    "libusbmuxd",
    "libplist",
    "openssl",
    "libimobiledeviceglue",
    "ios-deploy",
  ]) {
    if (!(await stamp(input, sdk, name))) return false;
    await installedEntry(input, sdk.root, `bin/cache/artifacts/${name}`, true);
  }
  await installedEntry(input, sdk.root, "bin/cache/artifacts/libimobiledevice/idevicesyslog");
  await installedEntry(input, sdk.root, "bin/cache/artifacts/libusbmuxd/iproxy");
  return true;
}

async function androidPayloads(
  input: FlutterReadinessInput,
  sdk: FlutterInstalledSdk,
  engine: string,
): Promise<boolean> {
  if (
    !(await stamp(input, sdk, "android-sdk", engine)) ||
    !(await stamp(input, sdk, "android-internal-build-artifacts", engine))
  )
    return false;
  const hostNames = { darwin: "darwin-x64", linux: "linux-x64", win32: "windows-x64" } as const;
  const platform = input.platform ?? process.platform;
  if (platform !== "darwin" && platform !== "linux" && platform !== "win32") return false;
  for (const architecture of ["arm", "arm64", "x64"]) {
    for (const mode of ["profile", "release"]) {
      await installedEntry(
        input,
        sdk.root,
        `bin/cache/artifacts/engine/android-${architecture}-${mode}/${hostNames[platform]}/gen_snapshot${platform === "win32" ? ".exe" : ""}`,
      );
    }
    for (const suffix of ["", "-profile", "-release"]) {
      await installedEntry(
        input,
        sdk.root,
        `bin/cache/artifacts/engine/android-${architecture}${suffix}/flutter.jar`,
      );
    }
  }
  return true;
}

async function iosPayloads(
  input: FlutterReadinessInput,
  sdk: FlutterInstalledSdk,
  engine: string,
): Promise<boolean> {
  if (!(await stamp(input, sdk, "ios-sdk", engine))) return false;
  for (const mode of ["ios", "ios-profile", "ios-release"]) {
    await installedEntry(
      input,
      sdk.root,
      `bin/cache/artifacts/engine/${mode}/Flutter.xcframework/Info.plist`,
    );
    await installedEntry(input, sdk.root, `bin/cache/artifacts/engine/${mode}/LICENSE`);
  }
  return true;
}

/** Refuse SDK self-preparation: --no-pub alone does not disable universal cache updates. */
export async function inspectFlutterSdkCache(
  input: FlutterReadinessInput,
  sdk: FlutterInstalledSdk,
): Promise<boolean> {
  const platform = input.platform ?? process.platform;
  if (!["darwin", "linux", "win32"].includes(platform)) return false;
  const engine = (
    await readInstalledFlutterText(input, sdk.root, "bin/internal/engine.version")
  ).trim();
  const version = JSON.parse(
    await readInstalledFlutterText(input, sdk.root, "bin/cache/flutter.version.json"),
  );
  if (
    !/^[a-f0-9]{40}$/u.test(engine) ||
    version.engineRevision !== engine ||
    !/^[a-f0-9]{40}$/u.test(version.frameworkRevision)
  )
    return false;
  if ((await readInstalledFlutterText(input, sdk.root, "bin/cache/engine.stamp")).trim() !== engine)
    return false;
  if (
    (await readInstalledFlutterText(input, sdk.root, "bin/cache/flutter_tools.stamp")).trim() !==
    `${version.frameworkRevision}:`
  )
    return false;
  if (
    !(await stamp(input, sdk, "flutter_sdk", engine)) ||
    !(await stamp(input, sdk, "font-subset", engine))
  )
    return false;
  if (!(await universalPayloads(input, sdk)) || !(await toolPackagesReady(input, sdk)))
    return false;
  const ready =
    input.targetPlatform === "ios"
      ? await iosPayloads(input, sdk, engine)
      : await androidPayloads(input, sdk, engine);
  assertFlutterAuthority(input);
  return ready;
}
