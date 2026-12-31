import { createExpoPreviewDriver } from "./expo-driver.js";
import path from "node:path";
import { createSystemAndroidPreviewDriver } from "./android-driver.js";
import { createSystemIosPreviewDriver } from "./ios-driver.js";
import { createCarPlayScreen, resolveBaguette } from "./carplay.js";
import { createServeSim, resolveServeSim } from "./serve-sim.js";
import { resolveDuoHelper } from "./duo.js";
import { createSimulatorControl } from "./simulator-control.js";
import { legacyInputShadowed } from "./live-touch.js";
import { createXCTestBuildFactory } from "./xctest-build.js";
import { createXCTestInputBridgeFactory } from "./xctest-helper.js";
import type { NativeWorkspaceDriver } from "./workspace-host.js";
import { createFlutterPreviewDriver } from "./flutter-driver.js";
import type { FlutterPreviewDriverOptions } from "./flutter-driver.js";
import type { FlutterBuildStorage } from "./flutter-device.js";
import { runNativeCommand } from "./command.js";
import { nativeToolEnvironment } from "./environment.js";
import { spawnOwnedPipedProcess } from "../../../utils/project-process.js";
import { createExpoProjectPreparation, inspectExpoProject } from "./expo-project.js";
import { watchPreviewEnabled, wearPreviewEnabled } from "./experimental-flags.js";

/** Platform adapters share the existing workspace resource owner and paired transport. */
export function createSystemNativePreviewDriver(options: {
  managedRoot: string;
  environment: NodeJS.ProcessEnv;
  /** The person's choice to let Amble take a preview Simulator's input. On when not said. */
  controlsSimulator?(): boolean;
  commandLineToolsRoot?: () => Promise<string | undefined>;
  managedAndroidSdkRoot?: () => Promise<string | undefined>;
  managedJavaHome?: () => Promise<string | undefined>;
  flutterSdkRoot?: FlutterPreviewDriverOptions["flutterSdkRoot"];
  assertFlutterBuildStorage?: FlutterPreviewDriverOptions["assertFlutterBuildStorage"];
  prepareFlutterBuildStorage?: FlutterPreviewDriverOptions["prepareFlutterBuildStorage"];
  inspectFlutterBuildStorage?: FlutterPreviewDriverOptions["inspectFlutterBuildStorage"];
}): NativeWorkspaceDriver {
  const build = createXCTestBuildFactory({
    ...options,
    managedRoot: path.join(options.managedRoot, "xctest-builds-v1"),
  });
  const android = createSystemAndroidPreviewDriver({
    ...options,
    wearEnabled: wearPreviewEnabled(options.environment),
    managedRoot: path.join(options.managedRoot, "android-v1"),
  });
  const xctestInput = createXCTestInputBridgeFactory({
    environment: options.environment,
    ipcRoot: path.join(options.managedRoot, "xctest-sessions-v1"),
    prepare: build.prepare,
  });
  const serveSimAddon = resolveServeSim(options.environment);
  // The desktop app sets the directory only when the packaged addon is present.
  const simulatorControl = createSimulatorControl({
    enabled: options.controlsSimulator ?? (() => true),
    environment: nativeToolEnvironment(options.environment),
    cwd: "/",
  });
  const duoHelper = resolveDuoHelper(options.environment);
  const serveSim = serveSimAddon
    ? createServeSim({
        addonPath: serveSimAddon,
        orientation: (simulatorId, signal, screen) =>
          simulatorControl.orientation(simulatorId, signal, screen),
        goHome: (simulatorId, signal) => simulatorControl.home(simulatorId, signal),
        ...(duoHelper ? { duoHelper } : {}),
        inputShadowed: (simulatorId, signal) =>
          legacyInputShadowed({
            simulatorId,
            signal,
            environment: options.environment,
            cacheRoot: path.join(options.managedRoot, "ios-v1", "live-touch"),
          }),
      })
    : undefined;
  // Touch and swipe take serve-sim's direct path; text and rotation stay with the XCTest helper.
  const inputBridge = serveSim ? serveSim.withInput(xctestInput) : xctestInput;
  const baguette = resolveBaguette(options.environment);
  const ios = createSystemIosPreviewDriver({
    ...options,
    watchEnabled: watchPreviewEnabled(options.environment),
    managedRoot: path.join(options.managedRoot, "ios-v1"),
    inputBridge,
    ...(serveSim ? { serveSim, simulatorControl } : {}),
    ...(baguette
      ? {
          carPlay: createCarPlayScreen({
            executable: baguette,
            environment: nativeToolEnvironment(options.environment),
          }),
        }
      : {}),
  });
  const driver = createExpoPreviewDriver({
    native: composeNativePreviewDrivers(android, ios),
    environment: options.environment,
  });
  const preparation = createExpoProjectPreparation(options);
  const composed: NativeWorkspaceDriver = {
    ...driver,
    prepareProject: preparation.prepare,
    async inspect(input) {
      const result = await driver.inspect(input);
      const projectSetup = await inspectExpoProject(input);
      return { ...result, ...(projectSetup ? { projectSetup } : {}) };
    },
  };
  return createFlutterPreviewDriver({
    ...options,
    managedRoot: path.join(options.managedRoot, "flutter-v1"),
    native: composed,
    inputBridge,
    createFlutterInputBridge: (storage) => createStoredFlutterInputBridge(storage),
  });
}

function createStoredFlutterInputBridge(storage: FlutterBuildStorage) {
  const spawn: typeof spawnOwnedPipedProcess = (command, args, options) => {
    const environment = { ...options.env, ...storage.environment };
    if (!storage.launcher)
      return spawnOwnedPipedProcess(command, args, { ...options, env: environment });
    return spawnOwnedPipedProcess(
      storage.launcher.executable,
      [...storage.launcher.args, command, ...args],
      { ...options, env: environment },
    );
  };
  const run: typeof runNativeCommand = (command, args, options) => {
    const environment = { ...options.env, ...storage.environment };
    if (!storage.launcher) return runNativeCommand(command, args, { ...options, env: environment });
    return runNativeCommand(
      storage.launcher.executable,
      [...storage.launcher.args, command, ...args],
      { ...options, env: environment },
    );
  };
  const build = createXCTestBuildFactory({
    managedRoot: path.join(storage.managedRoot, "xctest-builds-v1"),
    environment: storage.environment,
    run,
  });
  return createXCTestInputBridgeFactory({
    environment: storage.environment,
    ipcRoot: path.join(storage.managedRoot, "xctest-sessions-v1"),
    prepare: build.prepare,
    run,
    spawn,
  });
}

export function composeNativePreviewDrivers(
  android: NativeWorkspaceDriver,
  ios: NativeWorkspaceDriver,
): NativeWorkspaceDriver {
  return {
    supportsWatchos: ios.supportsWatchos === true,
    supportsWearos: android.supportsWearos === true,
    supportsRuntimeConsole:
      android.supportsRuntimeConsole === true || ios.supportsRuntimeConsole === true,
    supportsBuildTimeline:
      android.supportsBuildTimeline === true || ios.supportsBuildTimeline === true,
    inspectBuildTarget(input) {
      if (input.targetId.startsWith("android_") || input.targetId.startsWith("wearos_"))
        return android.inspectBuildTarget?.(input) ?? Promise.resolve(null);
      return ios.inspectBuildTarget?.(input) ?? Promise.resolve(null);
    },
    async inspectDevices(input) {
      const results = await Promise.all([
        android.inspectDevices?.(input).catch(() => ({ devices: [] })) ??
          Promise.resolve({ devices: [] }),
        ios.inspectDevices?.(input).catch(() => ({ devices: [] })) ??
          Promise.resolve({ devices: [] }),
      ]);
      if (input.signal.aborted || !input.authorize()) throw new Error("NATIVE_TARGET_DENIED");
      return { devices: results.flatMap((result) => result.devices).slice(0, 32) };
    },
    async inspect(input) {
      const results = await Promise.all([android.inspect(input), ios.inspect(input)]);
      if (input.signal.aborted || !input.authorize()) throw new Error("NATIVE_TARGET_DENIED");
      const targets: Array<(typeof results)[number]["targets"][number] & { optional?: true }> =
        results.flatMap((result) => result.targets);
      // Extra devices such as iPads give way before the whole list is refused.
      for (let index = targets.length - 1; targets.length > 32 && index >= 0; index--)
        if (targets[index]?.optional) targets.splice(index, 1);
      const requirements = results.flatMap((result, index) =>
        result.requirements.map((item) => ({
          ...item,
          platform: item.platform ?? (index === 0 ? ("android" as const) : ("ios" as const)),
        })),
      );
      if (targets.length > 32 || requirements.length > 32)
        throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
      return {
        targets,
        requirements,
        setupRequired: results.some((result) => result.setupRequired),
      };
    },
    launch(input) {
      if (input.signal.aborted || !input.authorize())
        return Promise.reject(new Error("NATIVE_TARGET_DENIED"));
      if (input.expo?.androidApp || /^(?:android|wearos)_[a-f0-9]{24}$/u.test(input.targetId))
        return android.launch(input);
      // A CarPlay entry is an iPhone target with its own suffix.
      if (/^(?:ios|watchos)_[a-f0-9]{24}(?:_carplay)?$/u.test(input.targetId))
        return ios.launch(input);
      return Promise.reject(new Error("NATIVE_TARGET_DENIED"));
    },
  };
}
