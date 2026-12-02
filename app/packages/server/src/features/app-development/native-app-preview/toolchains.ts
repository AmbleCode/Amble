import path from "node:path";
import { NativeCommandError } from "./command.js";
import { inspectIosDestinations } from "./ios-destinations.js";
import type {
  NativeHostOperations,
  NativeProjectStructure,
  NativeSetupAction,
  NativeToolchainRequirement,
  NativeToolchainStatus,
} from "./types.js";

function requirement(
  id: NativeToolchainRequirement["id"],
  label: string,
  ready: boolean,
  readyDetail: string,
  missingDetail: string,
  version?: string,
): NativeToolchainRequirement {
  return {
    id,
    label,
    status: ready ? "ready" : "missing",
    detail: ready ? readyDetail : missingDetail,
    ...(version ? { version } : {}),
  };
}

function versionText(value: string): string | undefined {
  // Tool output may contain source, environment values or paths. Export only a
  // recognized product label and numeric version, never arbitrary first lines.
  const match =
    /(?:^|\n)(openjdk|java|javac|Xcode|Android Debug Bridge|Android emulator)(?: version)?\s+"?([0-9]+(?:[.][0-9]+){0,3})(?=["\s]|$)/u.exec(
      value,
    );
  return match ? `${match[1]} ${match[2]}` : undefined;
}

function executableName(name: string, platform: NodeJS.Platform): string {
  return platform === "win32" ? `${name}.exe` : name;
}

async function runProbe(
  operations: NativeHostOperations,
  executable: string,
  args: readonly string[],
) {
  try {
    return await operations.run(executable, args);
  } catch (error) {
    // Missing or unresponsive host tools need setup feedback, not a lost target
    // inventory. Cancellation, validation and cleanup failures must still abort.
    if (
      error instanceof NativeCommandError &&
      (error.code === "NATIVE_COMMAND_FAILED" || error.code === "NATIVE_COMMAND_TIMEOUT")
    )
      return { exitCode: 1, stdout: "", stderr: "" };
    throw error;
  }
}

async function commandAvailable(
  operations: NativeHostOperations,
  executable: string,
  args: readonly string[],
): Promise<{ ready: boolean; version?: string }> {
  const result = await runProbe(operations, executable, args);
  return {
    ready: result.exitCode === 0,
    version: versionText(result.stdout) ?? versionText(result.stderr),
  };
}

async function inspectExecutable(
  operations: NativeHostOperations,
  configuredPath: string | null,
  fallback: string,
  args: readonly string[],
): Promise<{ executable: string; ready: boolean; version?: string }> {
  const executable =
    configuredPath && (await operations.exists(configuredPath)) ? configuredPath : fallback;
  return { executable, ...(await commandAvailable(operations, executable, args)) };
}

async function listAndroidTargets(
  operations: NativeHostOperations,
  adb: { executable: string; ready: boolean },
  emulator: { executable: string; ready: boolean },
): Promise<string[]> {
  const targets: string[] = [];
  if (adb.ready) {
    const devices = await runProbe(operations, adb.executable, ["devices"]);
    if (devices.exitCode === 0) {
      for (const line of devices.stdout.split(/\r?\n/u).slice(1)) {
        const match = /^(\S+)\s+device(?:\s|$)/u.exec(line.trim());
        if (match?.[1] && /^emulator-[0-9]{4,5}$/u.test(match[1]))
          targets.push("Running Android emulator");
      }
    }
  }
  if (emulator.ready) {
    const avds = await runProbe(operations, emulator.executable, ["-list-avds"]);
    if (avds.exitCode === 0) {
      for (const name of avds.stdout
        .split(/\r?\n/u)
        .map((entry) => entry.trim())
        .filter(Boolean)) {
        if (/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/u.test(name))
          targets.push(`Android virtual device: ${name}`);
      }
    }
  }
  return [...new Set(targets)];
}

function actionsForMissingAndroid(
  requirements: readonly NativeToolchainRequirement[],
  hasTarget: boolean,
): NativeSetupAction[] {
  const missing = new Set(
    requirements.filter((entry) => entry.status !== "ready").map((entry) => entry.id),
  );
  const actions: NativeSetupAction[] = [];
  if (missing.has("java") || missing.has("java-compiler"))
    actions.push({
      id: "install-java",
      label: "Use a compatible JDK or review the managed Temurin 17 download",
      requiresUserAction: true,
    });
  if (
    missing.has("android-sdk") ||
    missing.has("android-platform-tools") ||
    missing.has("android-sdk-components")
  ) {
    actions.push({
      id: "review-android-license",
      label: "Review the Android SDK license",
      requiresUserAction: true,
    });
    actions.push({
      id: "install-android-sdk",
      label: "Review available managed Android SDK package downloads",
      requiresUserAction: true,
    });
  }
  if (missing.has("android-emulator"))
    actions.push({
      id: "install-android-emulator",
      label: "Review the host-specific managed emulator download",
      requiresUserAction: true,
    });
  if (!hasTarget)
    actions.push({
      id: "create-android-device",
      label: "Create an Amble Android virtual device",
      requiresUserAction: false,
    });
  return actions;
}

async function inspectAndroidSdkInventory(
  operations: NativeHostOperations,
  sdkRoot: string | undefined,
) {
  const inventory = async (part: string) =>
    sdkRoot && operations.listDirectories
      ? (await operations.listDirectories(path.join(sdkRoot, part))).slice(0, 512)
      : [];
  const platforms = (await inventory("platforms")).filter((name) =>
    /^android-[0-9]{1,3}$/u.test(name),
  );
  const buildTools = (await inventory("build-tools")).filter((name) =>
    /^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$/u.test(name),
  );
  const commandTools = (await inventory("cmdline-tools")).filter((name) =>
    /^(?:latest|[0-9]+(?:\.[0-9]+)*)$/u.test(name),
  );
  let hasPlatform = false;
  let hasBuildTools = false;
  let hasCommandTools = false;
  for (const name of platforms)
    hasPlatform ||= await operations.exists(path.join(sdkRoot!, "platforms", name, "android.jar"));
  for (const name of buildTools)
    hasBuildTools ||= await operations.exists(
      path.join(sdkRoot!, "build-tools", name, executableName("aapt", operations.platform)),
    );
  const managedCommandTools = operations.toolchainPaths.commandLineToolsRoot;
  hasCommandTools = managedCommandTools
    ? await operations.exists(path.join(managedCommandTools, "lib", "sdkmanager-classpath.jar"))
    : false;
  for (const name of commandTools)
    hasCommandTools ||= await operations.exists(
      path.join(sdkRoot!, "cmdline-tools", name, "lib", "sdkmanager-classpath.jar"),
    );
  return { hasPlatform, hasBuildTools, hasCommandTools };
}

async function inspectAndroid(
  project: NativeProjectStructure,
  operations: NativeHostOperations,
): Promise<NativeToolchainStatus> {
  const target = project.targets.find((entry) => entry.platform === "android");
  const requirements: NativeToolchainRequirement[] = [];
  const projectDirectory = target
    ? path.join(project.rootPath, target.projectPath)
    : project.rootPath;
  const wrapperName = operations.platform === "win32" ? "gradlew.bat" : "gradlew";
  const hasWrapper =
    Boolean(target) && (await operations.exists(path.join(projectDirectory, wrapperName)));
  requirements.push(
    requirement(
      "gradle-wrapper",
      "Gradle wrapper",
      hasWrapper,
      "The project controls its Gradle version.",
      "Add the Gradle wrapper to the Android project before previewing it.",
    ),
  );

  const javaHome = operations.toolchainPaths.javaHome;
  const javaFromHome = javaHome
    ? path.join(javaHome, "bin", executableName("java", operations.platform))
    : null;
  const java = await inspectExecutable(operations, javaFromHome, "java", ["-version"]);
  requirements.push(
    requirement(
      "java",
      "Java runtime",
      java.ready,
      "A Java runtime is available.",
      "No compatible Java runtime was found.",
      java.ready ? java.version : undefined,
    ),
  );

  const javac = await inspectExecutable(
    operations,
    javaHome ? path.join(javaHome, "bin", executableName("javac", operations.platform)) : null,
    "javac",
    ["-version"],
  );
  requirements.push(
    requirement(
      "java-compiler",
      "Java compiler",
      javac.ready,
      "A Java compiler is available; the selected project's Gradle compatibility still needs validation.",
      "A compatible JDK is needed. Review the managed Temurin 17 download on a supported host, or use an existing system or Android Studio JDK.",
      javac.ready ? javac.version : undefined,
    ),
  );

  const sdkRoot = operations.toolchainPaths.androidSdkRoot;
  const hasSdk = Boolean(sdkRoot) && (await operations.exists(sdkRoot!));
  requirements.push(
    requirement(
      "android-sdk",
      "Android SDK",
      hasSdk,
      "An Android SDK is configured.",
      "An Android SDK is needed. Reviewed managed package downloads are available on supported hosts after license review.",
    ),
  );

  const { hasPlatform, hasBuildTools, hasCommandTools } = await inspectAndroidSdkInventory(
    operations,
    sdkRoot,
  );
  requirements.push(
    requirement(
      "android-sdk-components",
      "Android build prerequisites",
      hasPlatform && hasBuildTools && hasCommandTools,
      "SDK platform, build tools and command-line tools are present; selected project and system-image compatibility still need validation.",
      "Android SDK command-line tools, platform and build tools are needed. Review their managed downloads on a supported host after license review.",
    ),
  );

  const configuredAdbPath = sdkRoot
    ? path.join(sdkRoot, "platform-tools", executableName("adb", operations.platform))
    : null;
  const adb = await inspectExecutable(operations, configuredAdbPath, "adb", ["version"]);
  requirements.push(
    requirement(
      "android-platform-tools",
      "Android platform tools",
      adb.ready,
      "ADB is available for app installation and device discovery.",
      "Android platform tools are missing. Review the managed download on a supported host after license review.",
      adb.ready ? adb.version : undefined,
    ),
  );

  const configuredEmulatorPath = sdkRoot
    ? path.join(sdkRoot, "emulator", executableName("emulator", operations.platform))
    : null;
  const emulator = await inspectExecutable(operations, configuredEmulatorPath, "emulator", [
    "-version",
  ]);
  requirements.push(
    requirement(
      "android-emulator",
      "Android emulator",
      emulator.ready,
      "The Android emulator is available.",
      "Android emulator is missing. A host-specific managed download is available after Google license review on supported computers.",
      emulator.ready ? emulator.version : undefined,
    ),
  );

  const availableTargets = await listAndroidTargets(operations, adb, emulator);
  const hasTarget = availableTargets.length > 0;
  requirements.push(
    requirement(
      "android-target",
      "Android preview target",
      hasTarget,
      "At least one Android emulator is available.",
      "Create an Android virtual device.",
    ),
  );

  const status = requirements.every((entry) => entry.status === "ready") ? "ready" : "needs-setup";
  return {
    platform: "android",
    status,
    requirements,
    actions: actionsForMissingAndroid(requirements, hasTarget),
    availableTargets,
  };
}

function parseAvailableIphones(stdout: string): string[] {
  try {
    const parsed = JSON.parse(stdout) as {
      devices?: Record<string, Array<{ name?: unknown; isAvailable?: unknown }>>;
    };
    return Object.values(parsed.devices ?? {})
      .flat()
      .filter((device) => device.isAvailable === true && typeof device.name === "string")
      .map((device) => device.name as string)
      .filter((name) => /^iPhone [A-Za-z0-9 ()+.-]{1,64}$/u.test(name))
      .slice(0, 64);
  } catch {
    return [];
  }
}

/** Preview creates its own simulator, so an installed runtime counts without any device. */
async function hasInstalledIphoneRuntime(operations: NativeHostOperations): Promise<boolean> {
  const runtimes = await runProbe(operations, "xcrun", ["simctl", "list", "runtimes", "--json"]);
  const types = await runProbe(operations, "xcrun", ["simctl", "list", "devicetypes", "--json"]);
  if (runtimes.exitCode !== 0 || types.exitCode !== 0) return false;
  try {
    return inspectIosDestinations(runtimes.stdout, types.stdout, process.arch).length > 0;
  } catch {
    return false;
  }
}

async function inspectIos(operations: NativeHostOperations): Promise<NativeToolchainStatus> {
  if (operations.platform !== "darwin") {
    return {
      platform: "ios",
      status: "unsupported",
      requirements: [
        {
          id: "host",
          label: "Mac host",
          status: "unsupported",
          detail: "Swift/iOS previews require a user-owned Mac running Xcode.",
        },
      ],
      actions: [],
      availableTargets: [],
    };
  }

  const xcode = await commandAvailable(operations, "xcodebuild", ["-version"]);
  const initialized =
    xcode.ready &&
    (await runProbe(operations, "xcodebuild", ["-checkFirstLaunchStatus"])).exitCode === 0;
  const simctl = await commandAvailable(operations, "xcrun", ["--find", "simctl"]);
  const simulatorList = simctl.ready
    ? await runProbe(operations, "xcrun", ["simctl", "list", "devices", "available", "--json"])
    : { exitCode: 1, stdout: "", stderr: "" };
  const availableTargets =
    simulatorList.exitCode === 0 ? parseAvailableIphones(simulatorList.stdout) : [];
  const runtimeReady =
    availableTargets.length > 0 || (simctl.ready && (await hasInstalledIphoneRuntime(operations)));
  const requirements: NativeToolchainRequirement[] = [
    requirement(
      "xcode",
      "Xcode",
      xcode.ready,
      "Full Xcode is installed.",
      "Install full Xcode and complete its first-launch setup.",
      xcode.ready ? xcode.version : undefined,
    ),
    requirement(
      "xcode-first-launch",
      "Xcode setup",
      initialized,
      "Xcode reports first-launch setup complete.",
      "Open Xcode to review its license and complete first-launch setup.",
    ),
    requirement(
      "simctl",
      "Simulator tools",
      simctl.ready,
      "Apple Simulator tools are available.",
      "Finish Xcode setup so simctl is installed.",
    ),
    requirement(
      "ios-simulator-runtime",
      "iOS Simulator runtime",
      runtimeReady,
      "An installed iOS runtime supports an iPhone Simulator.",
      "Install an iOS Simulator runtime through Xcode.",
    ),
  ];
  const actions: NativeSetupAction[] = [];
  if (!xcode.ready)
    actions.push({
      id: "install-xcode",
      label: "Install Xcode from Apple",
      requiresUserAction: true,
    });
  else if (!initialized || !simctl.ready)
    actions.push({
      id: "finish-xcode-setup",
      label: "Finish Xcode setup",
      requiresUserAction: true,
    });
  if (simctl.ready && !runtimeReady)
    actions.push({
      id: "install-ios-runtime",
      label: "Install an iOS Simulator runtime",
      requiresUserAction: true,
    });
  return {
    platform: "ios",
    status: requirements.every((entry) => entry.status === "ready") ? "ready" : "needs-setup",
    requirements,
    actions,
    availableTargets,
  };
}

export async function inspectNativeToolchains(
  project: NativeProjectStructure,
  operations: NativeHostOperations,
): Promise<NativeToolchainStatus[]> {
  const platforms = new Set(project.targets.map((target) => target.platform));
  const toolchains: NativeToolchainStatus[] = [];
  if (platforms.has("android")) toolchains.push(await inspectAndroid(project, operations));
  // A watch app is still built by Xcode; report the same toolchain instead of "not required".
  if (platforms.has("ios") || platforms.has("watchos"))
    toolchains.push(await inspectIos(operations));
  return toolchains;
}
