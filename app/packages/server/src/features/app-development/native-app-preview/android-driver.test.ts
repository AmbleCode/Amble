import { mkdir, realpath, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
vi.mock("./toolchains.js", () => ({ inspectNativeToolchains: vi.fn(async () => []) }));
const provision = vi.hoisted(() => ({
  run: vi.fn(async () => ({ avdHome: "managed-avd", avdName: "Amble-Test" })),
}));
const runtime = vi.hoisted(() => ({
  run: vi.fn(async () => ({ stop: vi.fn(async () => undefined) })),
}));
vi.mock("./android-provision.js", () => ({ provisionManagedAndroidAvd: provision.run }));
vi.mock("./android-runtime.js", () => ({ launchSystemAndroidPreview: runtime.run }));
import { createSystemAndroidPreviewDriver } from "./android-driver.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});

async function wearProject() {
  const created = await createTempDir("amble-wear-driver-", { cleanup: "manual" });
  roots.push(created);
  const root = await realpath(created);
  const sdk = path.join(root, "sdk");
  for (const directory of [
    "watch/src/main",
    "phone",
    "sdk/platform-tools",
    "sdk/cmdline-tools/12.0",
    "sdk/build-tools/36.0.0",
    "sdk/system-images/android-36/android-wear/x86_64",
  ])
    await mkdir(path.join(root, directory), { recursive: true });
  await writeFile(
    path.join(sdk, "platform-tools", process.platform === "win32" ? "adb.exe" : "adb"),
    "",
  );
  await writeFile(path.join(root, "settings.gradle"), "include ':phone', ':watch'\n");
  for (const module of ["phone", "watch"])
    await writeFile(
      path.join(root, module, "build.gradle"),
      `plugins { id 'com.android.application' }\nandroid { defaultConfig { applicationId 'com.example.${module}' } }\n`,
    );
  await writeFile(
    path.join(root, "watch/src/main/AndroidManifest.xml"),
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><uses-feature android:name="android.hardware.type.watch"/></manifest>',
  );
  const properties = path.join(
    sdk,
    "system-images/android-36/android-wear/x86_64/source.properties",
  );
  await writeFile(
    properties,
    "Pkg.Revision=4\nAndroidVersion.ApiLevel=36\nSystemImage.TagId=android-wear\nSystemImage.Abi=x86_64\n",
  );
  const input = { root, signal: new AbortController().signal, authorize: () => true };
  const options = {
    managedRoot: path.join(root, ".amble"),
    environment: { ANDROID_HOME: sdk },
    architecture: "x64",
    platform: process.platform,
  };
  return { root, properties, input, options };
}

test.each([false, true])(
  "explicit Expo bundleJavaScript=%s selects the actual matching Gradle variant",
  async (bundleJavaScript) => {
    const f = await wearProject();
    const driver = createSystemAndroidPreviewDriver(f.options);
    const onBuildOutput = vi.fn();
    const running = await driver.launch({
      ...f.input,
      workspaceId: "w",
      targetId: "android_expo_app",
      phase: () => {},
      expo: { androidApp: true, bundleJavaScript },
      onBuildOutput,
    });
    expect(runtime.run).toHaveBeenLastCalledWith(
      expect.objectContaining({
        variant: bundleJavaScript ? "release" : "debug",
        bundleJavaScript,
        onBuildOutput,
      }),
    );
    await running.stop();
  },
);

test("Wear discovery is disabled by default and independent of the Apple flag", async () => {
  const f = await wearProject();
  const disabled = createSystemAndroidPreviewDriver(f.options);
  expect(disabled.supportsWearos).toBe(false);
  expect(
    (await disabled.inspect({ ...f.input, includeWearos: true })).targets.every(
      (target) => target.platform === "android",
    ),
  ).toBe(true);
  const enabled = createSystemAndroidPreviewDriver({ ...f.options, wearEnabled: true });
  expect(enabled.supportsWearos).toBe(true);
  expect((await enabled.inspect(f.input)).targets).toHaveLength(2);
  const result = await enabled.inspect({ ...f.input, includeWearos: true });
  expect(result.targets.filter((target) => target.platform === "android")).toHaveLength(1);
  expect(result.targets.filter((target) => target.platform === "wearos")).toHaveLength(3);
  expect(
    result.targets
      .filter((target) => target.platform === "wearos")
      .every((target) => target.viewOnly === true),
  ).toBe(true);
  expect(
    createSystemAndroidPreviewDriver({
      ...f.options,
      wearEnabled: true,
      platform: "win32",
      architecture: "arm64",
    }).supportsWearos,
  ).toBe(false);
});

test("Wear launch passes the selected image and shape, denies input and releases the runtime", async () => {
  const f = await wearProject();
  const input = vi.fn(async () => undefined);
  const stop = vi.fn(async () => undefined);
  const launch = vi.fn(async () => ({
    input,
    stop,
    viewport: { width: 384, height: 384 },
    leaseSignal: f.input.signal,
    capture: async () => {
      throw new Error("unused capture");
    },
  }));
  const driver = createSystemAndroidPreviewDriver({ ...f.options, wearEnabled: true, launch });
  const result = await driver.inspect({ ...f.input, includeWearos: true });
  const target = result.targets.find(
    (candidate) => candidate.platform === "wearos" && candidate.label.includes("Square"),
  )!;
  provision.run.mockClear();
  const running = await driver.launch({
    ...f.input,
    targetId: target.id,
    workspaceId: "workspace",
    phase: () => undefined,
  });
  expect(provision.run).toHaveBeenCalledWith(
    expect.objectContaining({
      wearImage: { platformId: "android-36", abi: "x86_64", deviceProfile: "wearos_square" },
    }),
  );
  expect(launch).toHaveBeenCalledWith(
    expect.objectContaining({ modulePath: "watch", variant: "debug", emulatorPort: 5582 }),
  );
  expect(running.viewOnly).toBe(true);
  await expect(
    running.input!({} as Parameters<NonNullable<typeof running.input>>[0]),
  ).rejects.toThrow("NATIVE_TARGET_DENIED");
  expect(input).not.toHaveBeenCalled();
  await running.stop();
  expect(stop).toHaveBeenCalledOnce();
});

test("a removed or changed Wear image invalidates the selected target before provisioning", async () => {
  const f = await wearProject();
  const driver = createSystemAndroidPreviewDriver({ ...f.options, wearEnabled: true });
  const target = (await driver.inspect({ ...f.input, includeWearos: true })).targets.find(
    (candidate) => candidate.platform === "wearos",
  )!;
  await rm(f.properties);
  provision.run.mockClear();
  runtime.run.mockClear();
  await expect(
    driver.launch({
      ...f.input,
      targetId: target.id,
      workspaceId: "workspace",
      phase: () => undefined,
    }),
  ).rejects.toThrow("NATIVE_PREVIEW_UNAVAILABLE");
  expect(provision.run).not.toHaveBeenCalled();
  expect(runtime.run).not.toHaveBeenCalled();
  const missing = await driver.inspect({ ...f.input, includeWearos: true });
  expect(missing.requirements).toContainEqual(
    expect.objectContaining({ id: "wear-system-image", platform: "wearos", status: "missing" }),
  );
});

test("does not consult Android setup when the project has no Android target", async () => {
  const root = await createTempDir("amble-ios-only-driver-", { cleanup: "manual" });
  roots.push(root);
  await mkdir(path.join(root, "App.xcodeproj"));
  await writeFile(path.join(root, "App.xcodeproj", "project.pbxproj"), "{}");
  const commandLineToolsRoot = vi.fn(async () => {
    throw new Error("ANDROID_SETUP_PATH_DENIED");
  });
  const driver = createSystemAndroidPreviewDriver({
    managedRoot: path.join(root, ".amble"),
    environment: {},
    commandLineToolsRoot,
  });
  await expect(
    driver.inspect({ root, signal: new AbortController().signal, authorize: () => true }),
  ).resolves.toEqual({ targets: [], requirements: [], setupRequired: false });
  expect(commandLineToolsRoot).not.toHaveBeenCalled();
});

test("inspects a real filesystem Android fixture without executing Gradle", async () => {
  const root = await createTempDir("amble-android-driver-", { cleanup: "manual" });
  roots.push(root);
  await mkdir(path.join(root, "app"));
  await writeFile(path.join(root, "settings.gradle"), `include ':app'\n`);
  await writeFile(
    path.join(root, "app", "build.gradle"),
    `plugins { id 'com.android.application' }\nandroid { defaultConfig { applicationId 'com.example.fixture' } }\n`,
  );
  const driver = createSystemAndroidPreviewDriver({
    managedRoot: path.join(root, ".amble"),
    environment: {},
  });
  const result = await driver.inspect({
    root,
    signal: new AbortController().signal,
    authorize: () => true,
  });
  expect(result.targets).toHaveLength(1);
  expect(result.targets[0]).toMatchObject({
    platform: "android",
    variants: ["debug"],
    schemes: [],
  });
  expect(result.targets[0]!.id).toMatch(/^android_[a-f0-9]{24}$/u);
});

test("denies inspection after authority revocation without reading further project state", async () => {
  const root = await createTempDir("amble-android-driver-denied-", { cleanup: "manual" });
  roots.push(root);
  let authorized = false;
  const driver = createSystemAndroidPreviewDriver({
    managedRoot: path.join(root, ".amble"),
    environment: {},
  });
  await expect(
    driver.inspect({ root, signal: new AbortController().signal, authorize: () => authorized }),
  ).rejects.toThrow("NATIVE_TARGET_DENIED");
});

test("reports unsupported Gradle selection instead of an empty ready inventory", async () => {
  const root = await createTempDir("amble-android-dynamic-", { cleanup: "manual" });
  roots.push(root);
  await mkdir(path.join(root, "app"));
  await writeFile(path.join(root, "settings.gradle.kts"), 'include(":app")');
  await writeFile(
    path.join(root, "app", "build.gradle.kts"),
    "plugins { alias(libs.plugins.android.application) }",
  );
  const driver = createSystemAndroidPreviewDriver({
    managedRoot: path.join(root, ".amble"),
    environment: {},
  });
  const result = await driver.inspect({
    root,
    signal: new AbortController().signal,
    authorize: () => true,
  });
  expect(result.targets).toEqual([]);
  expect(result.setupRequired).toBe(true);
  expect(result.requirements).toContainEqual(
    expect.objectContaining({ id: "android-application-selection", status: "unsupported" }),
  );
});

test("publishes literal flavor debug variants without executing Gradle", async () => {
  const root = await createTempDir("amble-android-driver-flavor-", { cleanup: "manual" });
  roots.push(root);
  await mkdir(path.join(root, "app"));
  await writeFile(path.join(root, "settings.gradle"), `include ':app'\n`);
  await writeFile(
    path.join(root, "app", "build.gradle"),
    `plugins { id 'com.android.application' }\nandroid { defaultConfig { applicationId 'com.example.fixture' } productFlavors { free { } paid { applicationId 'com.example.paid' } } }\n`,
  );
  const driver = createSystemAndroidPreviewDriver({
    managedRoot: path.join(root, ".amble"),
    environment: {},
  });
  const result = await driver.inspect({
    root,
    signal: new AbortController().signal,
    authorize: () => true,
  });
  expect(result.targets.map((target) => target.variants[0])).toEqual(["freeDebug", "paidDebug"]);
});

test("passes the selected debug variant and derived metadata path to runtime", async () => {
  const root = await createTempDir("amble-android-driver-launch-", { cleanup: "manual" });
  roots.push(root);
  const sdk = path.join(root, "sdk");
  await mkdir(path.join(root, "app"));
  await mkdir(path.join(sdk, "platform-tools"), { recursive: true });
  await mkdir(path.join(sdk, "cmdline-tools", "12.0"), { recursive: true });
  await mkdir(path.join(sdk, "build-tools", "35.0.0"), { recursive: true });
  await writeFile(path.join(sdk, "build-tools", "35.0.0", "aapt"), "");
  await writeFile(
    path.join(sdk, "platform-tools", process.platform === "win32" ? "adb.exe" : "adb"),
    "",
  );
  await writeFile(path.join(root, "settings.gradle"), `include ':app'\n`);
  await writeFile(
    path.join(root, "app", "build.gradle"),
    `plugins { id 'com.android.application' }\nandroid { defaultConfig { applicationId 'com.example.fixture' } productFlavors { free { } } }\n`,
  );
  const driver = createSystemAndroidPreviewDriver({
    managedRoot: path.join(root, ".amble"),
    environment: { ANDROID_HOME: sdk },
  });
  const inspected = await driver.inspect({
    root,
    signal: new AbortController().signal,
    authorize: () => true,
  });
  const target = inspected.targets[0]!;
  runtime.run.mockClear();
  await driver.launch({
    root,
    workspaceId: "workspace",
    targetId: target.id,
    signal: new AbortController().signal,
    authorize: () => true,
    phase: () => undefined,
  });
  expect(runtime.run).toHaveBeenCalledWith(
    expect.objectContaining({
      variant: "freeDebug",
      metadataRelativePath: path.join("apk", "free", "debug", "output-metadata.json"),
    }),
  );
});

test("does not launch a hostile variant identifier", async () => {
  runtime.run.mockClear();
  const root = await createTempDir("amble-android-driver-hostile-", { cleanup: "manual" });
  roots.push(root);
  const driver = createSystemAndroidPreviewDriver({
    managedRoot: path.join(root, ".amble"),
    environment: {},
  });
  await expect(
    driver.launch({
      root,
      workspaceId: "workspace",
      targetId: "android_../../bad",
      signal: new AbortController().signal,
      authorize: () => true,
      phase: () => undefined,
    }),
  ).rejects.toThrow();
  expect(runtime.run).not.toHaveBeenCalled();
});

test("passes plain debug without a flavor metadata override", async () => {
  runtime.run.mockClear();
  const root = await createTempDir("amble-android-driver-debug-", { cleanup: "manual" });
  roots.push(root);
  const sdk = path.join(root, "sdk");
  await mkdir(path.join(root, "app"), { recursive: true });
  await mkdir(path.join(sdk, "platform-tools"), { recursive: true });
  await mkdir(path.join(sdk, "cmdline-tools", "12.0"), { recursive: true });
  await mkdir(path.join(sdk, "build-tools", "35.0.0"), { recursive: true });
  await writeFile(
    path.join(sdk, "platform-tools", process.platform === "win32" ? "adb.exe" : "adb"),
    "",
  );
  await writeFile(path.join(root, "settings.gradle"), `include ':app'\n`);
  await writeFile(
    path.join(root, "app", "build.gradle"),
    `plugins { id 'com.android.application' }\nandroid { defaultConfig { applicationId 'com.example.fixture' } }\n`,
  );
  const driver = createSystemAndroidPreviewDriver({
    managedRoot: path.join(root, ".amble"),
    environment: { ANDROID_HOME: sdk },
  });
  const inspected = await driver.inspect({
    root,
    signal: new AbortController().signal,
    authorize: () => true,
  });
  await driver.launch({
    root,
    workspaceId: "workspace",
    targetId: inspected.targets[0]!.id,
    signal: new AbortController().signal,
    authorize: () => true,
    phase: () => undefined,
  });
  expect(runtime.run).toHaveBeenCalledWith(
    expect.objectContaining({ variant: "debug", metadataRelativePath: undefined }),
  );
});

test("uses a Amble-managed command-line-tools root when the selected SDK lacks one", async () => {
  const root = await createTempDir("amble-android-driver-managed-tools-", { cleanup: "manual" });
  roots.push(root);
  const sdk = path.join(root, "sdk");
  const managed = path.join(root, ".amble", "cmdline-tools", "12.0");
  await mkdir(path.join(root, "app"), { recursive: true });
  await mkdir(path.join(sdk, "platform-tools"), { recursive: true });
  await mkdir(path.join(sdk, "build-tools", "35.0.0"), { recursive: true });
  await writeFile(path.join(sdk, "build-tools", "35.0.0", "aapt"), "");
  await mkdir(path.join(managed, "lib"), { recursive: true });
  await mkdir(path.join(managed, "bin"), { recursive: true });
  await writeFile(path.join(managed, "lib", "sdkmanager-classpath.jar"), "");
  await writeFile(path.join(managed, "source.properties"), "Pkg.Revision=12.0.0");
  await writeFile(
    path.join(managed, "bin", process.platform === "win32" ? "avdmanager.bat" : "avdmanager"),
    "",
  );
  await writeFile(
    path.join(sdk, "platform-tools", process.platform === "win32" ? "adb.exe" : "adb"),
    "",
  );
  await writeFile(path.join(root, "settings.gradle"), `include ':app'\n`);
  await writeFile(
    path.join(root, "app", "build.gradle"),
    `plugins { id 'com.android.application' }\nandroid { defaultConfig { applicationId 'com.example.fixture' } }\n`,
  );
  const driver = createSystemAndroidPreviewDriver({
    managedRoot: path.join(root, ".amble"),
    environment: { ANDROID_HOME: sdk },
    commandLineToolsRoot: async () => managed,
  });
  provision.run.mockImplementationOnce(
    async (input: {
      commandLineToolsRoot: string;
      filesystem: { readFile(candidate: string, maxBytes: number): Promise<string> };
    }) => {
      await expect(
        input.filesystem.readFile(path.join(input.commandLineToolsRoot, "source.properties"), 1024),
      ).resolves.toBe("Pkg.Revision=12.0.0");
      return { avdHome: "managed-avd", avdName: "Amble-Test" };
    },
  );
  const inspected = await driver.inspect({
    root,
    signal: new AbortController().signal,
    authorize: () => true,
  });
  await driver.launch({
    root,
    workspaceId: "workspace-managed-tools",
    targetId: inspected.targets[0]!.id,
    signal: new AbortController().signal,
    authorize: () => true,
    phase: () => undefined,
  });
  expect(provision.run).toHaveBeenCalledWith(
    expect.objectContaining({
      commandLineToolsRoot: await realpath(managed),
      commandLineToolsVersion: "12.0",
    }),
  );
});

test("rejects a managed command-line-tools callback that escapes Amble storage", async () => {
  provision.run.mockClear();
  const root = await createTempDir("amble-android-driver-managed-escape-", { cleanup: "manual" });
  roots.push(root);
  const driver = createSystemAndroidPreviewDriver({
    managedRoot: path.join(root, ".amble"),
    environment: {},
    commandLineToolsRoot: async () => path.join(root, "outside", "12.0"),
  });
  await expect(
    driver.launch({
      root,
      workspaceId: "workspace-escape",
      targetId: "android_000000000000000000000000",
      signal: new AbortController().signal,
      authorize: () => true,
      phase: () => undefined,
    }),
  ).rejects.toThrow("NATIVE_PREVIEW_UNAVAILABLE");
  expect(provision.run).not.toHaveBeenCalledWith(
    expect.objectContaining({ commandLineToolsRoot: expect.anything() }),
  );
});

async function platformProject(compileSdk: number, installed: number[]) {
  const created = await createTempDir("amble-android-platform-", { cleanup: "manual" });
  roots.push(created);
  const root = await realpath(created);
  const sdk = path.join(root, "sdk");
  await mkdir(path.join(root, "app"), { recursive: true });
  await mkdir(path.join(sdk, "platform-tools"), { recursive: true });
  await writeFile(
    path.join(sdk, "platform-tools", process.platform === "win32" ? "adb.exe" : "adb"),
    "",
  );
  for (const api of installed) {
    await mkdir(path.join(sdk, "platforms", `android-${api}`), { recursive: true });
    await writeFile(path.join(sdk, "platforms", `android-${api}`, "android.jar"), "");
  }
  await writeFile(path.join(root, "settings.gradle"), "include ':app'\n");
  await writeFile(
    path.join(root, "app", "build.gradle"),
    `plugins { id 'com.android.application' }\nandroid { compileSdk ${compileSdk}\n defaultConfig { applicationId 'com.example.fixture' } }\n`,
  );
  const driver = createSystemAndroidPreviewDriver({
    managedRoot: path.join(root, ".amble"),
    environment: { ANDROID_HOME: sdk },
  });
  return {
    inspect: () =>
      driver.inspect({ root, signal: new AbortController().signal, authorize: () => true }),
  };
}

test("a project whose compileSdk is not installed reports the missing platform as a requirement", async () => {
  const missing = await (await platformProject(35, [36])).inspect();
  expect(missing.requirements).toContainEqual(
    expect.objectContaining({
      id: "android-sdk-platform",
      label: "Android SDK platform 35",
      status: "missing",
    }),
  );
  expect(missing.setupRequired).toBe(true);
  const present = await (await platformProject(35, [35, 36])).inspect();
  expect(present.requirements.some((item) => item.id === "android-sdk-platform")).toBe(false);
});
