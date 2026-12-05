import path from "node:path";
import os from "node:os";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";

export async function createFlutterFixture() {
  return realpath(await mkdtemp(path.join(os.tmpdir(), "amble-flutter-fixture-")));
}
export async function removeFlutterFixture(root: string) {
  if (
    path.dirname(root) !== (await realpath(os.tmpdir())) ||
    !path.basename(root).startsWith("amble-flutter-")
  )
    throw new Error("Unexpected Flutter fixture path");
  await rm(root, { recursive: true, force: true });
}
export async function flutterFixtureFile(
  root: string,
  relative: string,
  text: string | Uint8Array = "",
) {
  const candidate = path.resolve(root, relative);
  if (!candidate.startsWith(`${root}${path.sep}`)) throw new Error("Unexpected fixture file");
  await mkdir(path.dirname(candidate), { recursive: true });
  await writeFile(candidate, text);
}
export function flutterFixturePng() {
  const bytes = new Uint8Array(33);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set(new TextEncoder().encode("IHDR"), 12);
  view.setUint32(16, 320);
  view.setUint32(20, 640);
  return bytes;
}
export async function installFlutterSdkFixture(
  root: string,
  platform: NodeJS.Platform = process.platform,
) {
  const engine = "a".repeat(40),
    framework = "b".repeat(40);
  const host =
    platform === "darwin"
      ? "darwin-x64"
      : `${platform === "win32" ? "windows" : "linux"}-${process.arch}`;
  const snapshotHost =
    platform === "darwin" ? "darwin-x64" : `${platform === "win32" ? "windows" : "linux"}-x64`;
  const executable = platform === "win32" ? ".exe" : "";
  const files = [
    `bin/cache/dart-sdk/bin/dart${executable}`,
    "bin/cache/flutter_tools.snapshot",
    "bin/cache/pkg/sky_engine/pubspec.yaml",
    "bin/cache/pkg/flutter_gpu/pubspec.yaml",
    "bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf",
    "bin/cache/artifacts/gradle_wrapper/gradlew",
    "bin/cache/artifacts/gradle_wrapper/gradlew.bat",
    "bin/cache/artifacts/gradle_wrapper/gradle/wrapper/gradle-wrapper.jar",
    `bin/cache/artifacts/engine/${host}/font-subset${executable}`,
    "bin/cache/artifacts/engine/common/flutter_patched_sdk/platform_strong.dill",
    "bin/cache/artifacts/engine/common/flutter_patched_sdk_product/platform_strong.dill",
    "packages/flutter_tools/pubspec.yaml",
    "packages/flutter_tools/pubspec.lock",
  ];
  for (const architecture of ["arm", "arm64", "x64"]) {
    for (const suffix of ["", "-profile", "-release"])
      files.push(`bin/cache/artifacts/engine/android-${architecture}${suffix}/flutter.jar`);
    for (const mode of ["profile", "release"])
      files.push(
        `bin/cache/artifacts/engine/android-${architecture}-${mode}/${snapshotHost}/gen_snapshot${executable}`,
      );
  }
  for (const mode of ["ios", "ios-profile", "ios-release"]) {
    files.push(
      `bin/cache/artifacts/engine/${mode}/Flutter.xcframework/Info.plist`,
      `bin/cache/artifacts/engine/${mode}/LICENSE`,
    );
  }
  for (const relative of files) await flutterFixtureFile(root, relative, "prepared payload");
  await flutterFixtureFile(root, "bin/internal/engine.version", engine);
  await flutterFixtureFile(root, "bin/cache/engine.stamp", engine);
  await flutterFixtureFile(
    root,
    "bin/cache/flutter.version.json",
    JSON.stringify({ engineRevision: engine, frameworkRevision: framework }),
  );
  await flutterFixtureFile(root, "bin/cache/flutter_tools.stamp", `${framework}:`);
  await flutterFixtureFile(
    root,
    "packages/flutter_tools/.dart_tool/package_config.json",
    JSON.stringify({
      configVersion: 2,
      packages: [{ name: "flutter_tools", rootUri: "../../" }],
    }),
  );
  for (const name of [
    "flutter_sdk",
    "font-subset",
    "android-sdk",
    "android-internal-build-artifacts",
    "ios-sdk",
  ])
    await flutterFixtureFile(root, `bin/cache/${name}.stamp`, engine);
  const versioned = [
    "material_fonts",
    "gradle_wrapper",
    ...(platform === "darwin"
      ? [
          "libimobiledevice",
          "libusbmuxd",
          "libplist",
          "openssl",
          "libimobiledeviceglue",
          "ios-deploy",
        ]
      : []),
  ];
  for (const name of versioned) {
    await flutterFixtureFile(root, `bin/internal/${name}.version`, "prepared");
    await flutterFixtureFile(root, `bin/cache/${name}.stamp`, "prepared");
    if (platform === "darwin")
      await flutterFixtureFile(root, `bin/cache/artifacts/${name}/fixture-payload`, "prepared");
  }
  if (platform === "darwin") {
    await flutterFixtureFile(
      root,
      "bin/cache/artifacts/libimobiledevice/idevicesyslog",
      "prepared",
    );
    await flutterFixtureFile(root, "bin/cache/artifacts/libusbmuxd/iproxy", "prepared");
  }
  await flutterFixtureFile(
    root,
    "packages/flutter_tools/.dart_tool/package_config.json",
    JSON.stringify({ configVersion: 2, packages: [{ name: "flutter_tools", rootUri: "../../" }] }),
  );
}
