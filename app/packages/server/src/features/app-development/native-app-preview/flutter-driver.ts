import path from "node:path";
import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import type { NativeWorkspaceDriver, NativeBuildTargetSelection } from "./workspace-host.js";
import {
  assertFlutterAuthority,
  inspectFlutterProject,
  readFlutterFile,
  type FlutterProject,
} from "./flutter-project.js";
import {
  inspectFlutterReadiness,
  resolveFlutterSdk,
  type FlutterReadinessRequirement,
} from "./flutter-readiness.js";
import { classifyFlutterChange } from "./flutter-changes.js";
import { startFlutterRunner } from "./flutter-runner.js";
import { acquireFlutterAndroidDevice, type FlutterAndroidOptions } from "./flutter-android.js";
import { acquireFlutterIosDevice, type FlutterIosSelection } from "./flutter-ios.js";
import {
  flutterToolEnvironment,
  type FlutterDevice,
  type FlutterDeviceInput,
  type FlutterBuildStorage,
} from "./flutter-device.js";
import type { IosTargetInputBridgeFactory } from "./ios-runtime.js";
import { inspectIosDestinations, isTablet, offeredTablets } from "./ios-destinations.js";
import { runNativeCommand } from "./command.js";
import { nativeToolEnvironment } from "./environment.js";

type InspectInput = Parameters<NativeWorkspaceDriver["inspect"]>[0];
type LaunchInput = Parameters<NativeWorkspaceDriver["launch"]>[0];
interface Selection {
  id: string;
  platform: "ios" | "android";
  label: string;
  ios?: FlutterIosSelection;
  project: FlutterProject;
}
export interface FlutterPreviewDriverOptions extends FlutterAndroidOptions {
  native: NativeWorkspaceDriver;
  managedRoot: string;
  environment: NodeJS.ProcessEnv;
  inputBridge: IosTargetInputBridgeFactory;
  platform?: NodeJS.Platform;
  flutterSdkRoot?: () => Promise<string | undefined>;
  assertFlutterBuildStorage?: (input: {
    root: string;
    managedRoot: string;
    signal: AbortSignal;
    authorize(): boolean;
  }) => Promise<void>;
  prepareFlutterBuildStorage?: (input: {
    root: string;
    managedRoot: string;
    signal: AbortSignal;
    authorize(): boolean;
  }) => Promise<FlutterBuildStorage>;
  inspectFlutterBuildStorage?: (input: {
    root: string;
    signal: AbortSignal;
    authorize(): boolean;
  }) => Promise<NodeJS.ProcessEnv>;
  createFlutterInputBridge?: (storage: FlutterBuildStorage) => IosTargetInputBridgeFactory;
  inspectProject?: typeof inspectFlutterProject;
  readiness?: typeof inspectFlutterReadiness;
  resolveSdk?: typeof resolveFlutterSdk;
  run?: typeof runNativeCommand;
  runner?: typeof startFlutterRunner;
  androidDevice?: (
    input: FlutterDeviceInput,
    options: FlutterAndroidOptions,
  ) => Promise<FlutterDevice>;
  iosDevice?: typeof acquireFlutterIosDevice;
}
const LABELS: Record<FlutterReadinessRequirement["id"], string> = {
  sdk: "Flutter SDK",
  "engine-artifacts": "Cached Flutter engine artifacts",
  packages: "Prepared Flutter packages",
  "native-project": "Flutter native project",
  "native-dependencies": "Prepared native dependencies",
};
function requirement(item: FlutterReadinessRequirement) {
  const details = {
    ready: "Installed preparation evidence is current.",
    missing: "Complete the existing Flutter setup or project preparation before starting.",
    unsupported: "Select a supported build computer for this target.",
    unknown: "Preparation could not be verified. Check setup and retry.",
  };
  return {
    id: `flutter-${item.platform ?? "shared"}-${item.id}`,
    label: LABELS[item.id],
    status: item.status,
    detail: details[item.status],
    ...(item.platform ? { platform: item.platform } : {}),
  };
}
async function simulatorChoices(input: InspectInput, options: FlutterPreviewDriverOptions) {
  const run = options.run ?? runNativeCommand;
  const command = (args: string[]) =>
    run("xcrun", args, {
      cwd: input.root,
      env: nativeToolEnvironment(options.environment),
      signal: input.signal,
      timeoutMs: 15_000,
      maxOutputBytes: 1024 * 1024,
    });
  try {
    const [runtimes, devices] = await Promise.all([
      command(["simctl", "list", "runtimes", "--json"]),
      command(["simctl", "list", "devicetypes", "--json"]),
    ]);
    assertFlutterAuthority(input);
    if (runtimes.exitCode || devices.exitCode) return [];
    const all = inspectIosDestinations(runtimes.stdout, devices.stdout, process.arch);
    const phones = all.filter((item) => !isTablet(item.deviceType)).slice(0, 8);
    return [...phones, ...offeredTablets(all)];
  } catch {
    assertFlutterAuthority(input);
    return [];
  }
}

async function prepareFlutterStorage(
  input: LaunchInput,
  options: FlutterPreviewDriverOptions,
  environment: NodeJS.ProcessEnv,
): Promise<FlutterBuildStorage> {
  const request = {
    root: input.root,
    managedRoot: options.managedRoot,
    signal: input.signal,
    authorize: input.authorize,
  };
  await options.assertFlutterBuildStorage?.(request);
  assertFlutterAuthority(input);
  const storage = (await options.prepareFlutterBuildStorage?.(request)) ?? {
    managedRoot: options.managedRoot,
    environment,
  };
  assertFlutterAuthority(input);
  if (!path.isAbsolute(storage.managedRoot)) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
  if (
    storage.launcher &&
    (!path.isAbsolute(storage.launcher.executable) ||
      storage.launcher.args.length > 32 ||
      storage.launcher.args.some((arg) => arg.length > 4096 || arg.includes("\0")))
  )
    throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
  if (storage.launcher && (await realpath(storage.launcher.workspaceRoot)) !== input.root)
    throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
  assertFlutterAuthority(input);
  return {
    ...storage,
    environment: flutterToolEnvironment({ ...environment, ...storage.environment }),
  };
}

/** First-class Flutter ownership wraps, rather than replaces, the existing native/Expo driver. */
export function createFlutterPreviewDriver(
  options: FlutterPreviewDriverOptions,
): NativeWorkspaceDriver {
  const platform = options.platform ?? process.platform;
  const known = new Map<string, Selection>();
  const environment = flutterToolEnvironment(options.environment);
  const project = options.inspectProject ?? inspectFlutterProject;
  const sdkInput = async (input: InspectInput, targetPlatform?: "ios" | "android") => {
    assertFlutterAuthority(input);
    const sdkRoot = await options.flutterSdkRoot?.();
    assertFlutterAuthority(input);
    let storageUnknown = false;
    let storageEnvironment: NodeJS.ProcessEnv = {};
    try {
      storageEnvironment = (await options.inspectFlutterBuildStorage?.(input)) ?? {};
      assertFlutterAuthority(input);
    } catch {
      assertFlutterAuthority(input);
      storageUnknown = true;
    }
    return {
      ...input,
      environment: {
        ...environment,
        ...flutterToolEnvironment(storageEnvironment),
        ...(options.environment.FLUTTER_ROOT
          ? { FLUTTER_ROOT: options.environment.FLUTTER_ROOT }
          : {}),
      },
      platform,
      targetPlatform,
      storageUnknown,
      ...(sdkRoot ? { sdkRoot } : {}),
    };
  };
  const selections = async (input: InspectInput) => {
    assertFlutterAuthority(input);
    const metadata = await project(input);
    if (!metadata) return null;
    const choices: Selection[] = [];
    const add = (targetPlatform: "ios" | "android", label: string, ios?: FlutterIosSelection) => {
      const id = `flutter_${targetPlatform}_${createHash("sha256")
        .update(
          `${path.resolve(input.root)}\0${targetPlatform}\0${ios?.runtime ?? ""}\0${ios?.deviceType ?? ""}`,
        )
        .digest("hex")
        .slice(0, 24)}`;
      choices.push({ id, platform: targetPlatform, label, ios, project: metadata });
    };
    if (metadata.platforms.includes("android")) add("android", "Flutter · Android");
    if (metadata.platforms.includes("ios") && platform === "darwin")
      for (const destination of await simulatorChoices(input, options))
        add("ios", `Flutter · ${destination.label}`, destination);
    for (const choice of choices) {
      known.delete(choice.id);
      known.set(choice.id, choice);
    }
    while (known.size > 64) known.delete(known.keys().next().value!);
    assertFlutterAuthority(input);
    return { metadata, choices };
  };
  const inspectBuildTarget: NonNullable<NativeWorkspaceDriver["inspectBuildTarget"]> = async (
    input,
  ) => {
    if (!input.targetId.startsWith("flutter_"))
      return options.native.inspectBuildTarget?.(input) ?? null;
    if (input.includeFlutter !== true) return null;
    const inventory = await selections(input);
    const selected = inventory?.choices.find((choice) => choice.id === input.targetId);
    if (!selected) return null;
    const lock = await readFlutterFile(input, "pubspec.lock");
    const packageConfig = await readFlutterFile(input, ".dart_tool/package_config.json");
    assertFlutterAuthority(input);
    const result: NativeBuildTargetSelection = {
      targetId: selected.id,
      kind: "flutter",
      platform: selected.platform,
      framework: "flutter",
      projectPath: ".",
      targetSelectionRevision: createHash("sha256")
        .update(
          `${selected.id}\0${selected.project.pubspec}\0${lock ?? ""}\0${packageConfig ?? ""}`,
        )
        .digest("hex"),
    };
    return result;
  };
  return {
    ...options.native,
    supportsFlutter: true,
    supportsRuntimeConsole: true,
    supportsBuildTimeline: true,
    inspectBuildTarget,
    classifyChange(input) {
      const selected = known.get(input.targetId);
      return selected
        ? classifyFlutterChange(input.change, selected.project.assets)
        : options.native.classifyChange?.(input);
    },
    async inspect(input) {
      if (input.includeFlutter !== true) return options.native.inspect(input);
      const inventory = await selections(input);
      if (!inventory) return options.native.inspect(input);
      const facts = await Promise.all(
        inventory.metadata.platforms.map(async (targetPlatform) => {
          const prepared = await sdkInput(input, targetPlatform);
          if (prepared.storageUnknown)
            return { ready: false, requirements: [], storageUnknown: true };
          return {
            ...(await (options.readiness ?? inspectFlutterReadiness)(prepared)),
            storageUnknown: false,
          };
        }),
      );
      assertFlutterAuthority(input);
      const rows = new Map<string, ReturnType<typeof requirement>>();
      for (const fact of facts)
        for (const item of fact.requirements) {
          const value = requirement(item);
          rows.set(value.id, value);
        }
      if (facts.some((fact) => fact.storageUnknown))
        rows.set("flutter-build-storage", {
          id: "flutter-build-storage",
          label: "Flutter build storage",
          status: "unknown",
          detail: "Build storage could not be verified. Check the selected computer and retry.",
        });
      if (
        inventory.metadata.platforms.includes("ios") &&
        platform === "darwin" &&
        !inventory.choices.some((choice) => choice.platform === "ios")
      )
        rows.set("flutter-ios-simulator", {
          id: "flutter-ios-simulator",
          platform: "ios",
          label: "iPhone Simulator",
          status: "missing",
          detail: "Install a compatible iOS Simulator runtime in Xcode, then retry.",
        });
      return {
        targets: inventory.choices.map((choice) => ({
          id: choice.id,
          platform: choice.platform,
          framework: "flutter" as const,
          label: choice.label.slice(0, 256),
          variants: [],
          schemes: [],
        })),
        requirements: [...rows.values()],
        setupRequired: [...rows.values()].some((item) => item.status !== "ready"),
      };
    },
    inspectDevices: options.native.inspectDevices
      ? (input) => options.native.inspectDevices!(input)
      : undefined,
    async launch(input) {
      if (!input.targetId.startsWith("flutter_")) return options.native.launch(input);
      assertFlutterAuthority(input);
      if (input.includeFlutter !== true || input.updateMode === "bundled")
        throw new Error("NATIVE_TARGET_DENIED");
      const inventory = await selections(input);
      const selected = inventory?.choices.find((choice) => choice.id === input.targetId);
      if (!selected) throw new Error("NATIVE_TARGET_DENIED");
      const admittedRoot = await realpath(input.root);
      assertFlutterAuthority(input);
      const admittedStorage = await prepareFlutterStorage(
        { ...input, root: admittedRoot },
        options,
        environment,
      );
      const preparation = await sdkInput({ ...input, root: admittedRoot }, selected.platform);
      if (preparation.storageUnknown) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
      preparation.environment = { ...preparation.environment, ...admittedStorage.environment };
      const readiness = await (options.readiness ?? inspectFlutterReadiness)(preparation);
      assertFlutterAuthority(input);
      if (!readiness.ready) throw new Error("NATIVE_PREVIEW_PREPARATION_REQUIRED");
      const sdk = await (options.resolveSdk ?? resolveFlutterSdk)(preparation);
      if (!sdk) throw new Error("NATIVE_PREVIEW_PREPARATION_REQUIRED");
      const configured = {
        ...options,
        managedRoot: admittedStorage.managedRoot,
        inputBridge: options.createFlutterInputBridge?.(admittedStorage) ?? options.inputBridge,
      };
      return launchSelectedFlutter(
        { ...input, root: admittedRoot },
        selected,
        sdk,
        configured,
        admittedStorage.environment,
        admittedStorage.launcher,
      );
    },
  };
}

async function launchSelectedFlutter(
  input: LaunchInput,
  selected: Selection,
  sdk: NonNullable<Awaited<ReturnType<typeof resolveFlutterSdk>>>,
  options: FlutterPreviewDriverOptions,
  environment: NodeJS.ProcessEnv,
  launcher?: FlutterBuildStorage["launcher"],
) {
  input.phase("booting");
  const deviceInput = {
    ...input,
    managedRoot: options.managedRoot,
    environment,
    platform: options.platform,
  };
  const device =
    selected.platform === "android"
      ? await (options.androidDevice ?? acquireFlutterAndroidDevice)(deviceInput, options)
      : await (options.iosDevice ?? acquireFlutterIosDevice)(
          deviceInput,
          selected.ios!,
          options.inputBridge,
        );
  let runner: Awaited<ReturnType<typeof startFlutterRunner>> | undefined;
  let opening: Promise<Awaited<ReturnType<typeof startFlutterRunner>>> | undefined;
  let stopping: Promise<void> | undefined;
  const stop = () =>
    (stopping ??= Promise.resolve()
      .then(async () => {
        // Never delete a device while Flutter's owned build/process tree still runs.
        await opening?.catch(() => undefined);
        await runner?.stop();
        await device.stop();
        input.signal.removeEventListener("abort", revoked);
        return undefined;
      })
      .catch((error) => {
        stopping = undefined;
        throw error;
      }));
  const revoked = () => {
    void stop().catch(() => {});
  };
  input.signal.addEventListener("abort", revoked, { once: true });
  try {
    assertFlutterAuthority(input);
    if (!(await device.verify(input.signal))) throw new Error("NATIVE_TARGET_DENIED");
    assertFlutterAuthority(input);
    input.phase("building");
    opening = (options.runner ?? startFlutterRunner)({
      ...input,
      sdk,
      deviceId: device.deviceId,
      environment: device.environment,
      launcher,
      signal: AbortSignal.any([input.signal, device.signal]),
    });
    runner = await opening;
    assertFlutterAuthority(input);
    input.phase("launching");
    const application = await device.bindApplication();
    assertFlutterAuthority(input);
    runner.confirmApplicationIdentity(application.applicationId);
    input.observations?.step({ step: "first-frame", phase: "succeeded" });
    return {
      ...application.view,
      leaseSignal: AbortSignal.any([input.signal, device.signal, runner.signal]),
      stop,
      reload: (mode: "hot-reload" | "hot-restart", signal: AbortSignal) =>
        runner!.reload(mode, signal),
      async applyChanges(
        batch: Parameters<
          NonNullable<Awaited<ReturnType<NativeWorkspaceDriver["launch"]>>["applyChanges"]>
        >[0],
        signal: AbortSignal,
      ) {
        if (batch.action === "prepare") return { outcome: "preparation-required" as const };
        if (batch.action !== "hot-reload" || batch.truncated)
          return { outcome: "restart-required" as const };
        await runner!.reload("hot-reload", signal);
        return { outcome: "reloaded" as const };
      },
    };
  } catch (error) {
    await stop();
    throw error;
  }
}
