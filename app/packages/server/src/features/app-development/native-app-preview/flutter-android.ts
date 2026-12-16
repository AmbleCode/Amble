import { NATIVE_PREVIEW_MAX_FRAME_BYTES } from "@getpaseo/protocol/native-preview";
import path from "node:path";
import { createHash } from "node:crypto";
import { access, mkdir, readdir, realpath, rm } from "node:fs/promises";
import { androidJavaHome, androidSdkCandidates, withAndroidJavaHome } from "./environment.js";
import { createNativeMetadataGateway } from "./filesystem.js";
import { resolveNativeArtifactLocation } from "./artifact-path.js";
import { provisionManagedAndroidAvd } from "./android-provision.js";
import { createAndroidTargetLease } from "./android-target.js";
import { createAndroidInteractionAdapter } from "./android-interaction.js";
import { runNativeCommand, runNativeBinaryCommand } from "./command.js";
import { assertFlutterAuthority } from "./flutter-project.js";
import {
  createFlutterOperations,
  flutterPngViewport,
  flutterToolEnvironment,
  type FlutterDevice,
  type FlutterDeviceInput,
  type FlutterView,
} from "./flutter-device.js";
import type { NativeInteractionSession } from "./interaction.js";

const ports = new Set<number>();
const exists = (candidate: string) =>
  access(candidate).then(
    () => true,
    () => false,
  );
export interface FlutterAndroidOptions {
  managedAndroidSdkRoot?: () => Promise<string | undefined>;
  managedJavaHome?: () => Promise<string | undefined>;
  commandLineToolsRoot?: () => Promise<string | undefined>;
}
async function directoryNames(root: string) {
  const names = await readdir(root, { withFileTypes: true });
  if (names.length > 256) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
  return names
    .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}
async function toolSelection(input: FlutterDeviceInput, options: FlutterAndroidOptions) {
  const environment = flutterToolEnvironment(input.environment);
  const sdkCandidates = [
    ...androidSdkCandidates(environment, process.platform),
    await options.managedAndroidSdkRoot?.(),
  ];
  assertFlutterAuthority(input);
  let sdkRoot: string | undefined;
  for (const candidate of sdkCandidates) {
    if (!candidate || !path.isAbsolute(candidate)) continue;
    const canonical = await realpath(candidate).catch(() => undefined);
    assertFlutterAuthority(input);
    if (
      canonical &&
      (await exists(
        path.join(canonical, "platform-tools", process.platform === "win32" ? "adb.exe" : "adb"),
      ))
    ) {
      sdkRoot = canonical;
      break;
    }
  }
  const java =
    (await androidJavaHome(environment, process.platform, exists)) ??
    (await options.managedJavaHome?.());
  assertFlutterAuthority(input);
  if (!sdkRoot || !java || !["x64", "arm64"].includes(process.arch))
    throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
  const buildTools = (await directoryNames(path.join(sdkRoot, "build-tools"))).findLast((name) =>
    /^\d+\.\d+\.\d+$/u.test(name),
  );
  const commandLineToolsRoot = await options.commandLineToolsRoot?.();
  const commandTools = commandLineToolsRoot
    ? path.basename(commandLineToolsRoot)
    : (await directoryNames(path.join(sdkRoot, "cmdline-tools"))).findLast((name) =>
        /^(?:latest|\d+(?:\.\d+){0,3})$/u.test(name),
      );
  assertFlutterAuthority(input);
  if (!buildTools || !commandTools) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
  return {
    sdkRoot,
    buildTools,
    commandTools,
    commandLineToolsRoot,
    environment: withAndroidJavaHome(environment, java, process.platform),
  };
}

/** Flutter owns the app build; the established Android owner still owns the disposable emulator. */
export async function acquireFlutterAndroidDevice(
  input: FlutterDeviceInput,
  options: FlutterAndroidOptions = {},
): Promise<FlutterDevice> {
  assertFlutterAuthority(input);
  const tools = await toolSelection(input, options);
  const slot = createHash("sha256")
    .update(`${input.workspaceId}\0${input.previewId ?? ""}`)
    .digest("hex")
    .slice(0, 24);
  await mkdir(input.managedRoot, { recursive: true });
  const managedRoot = await resolveNativeArtifactLocation(
    input.managedRoot,
    path.join(input.managedRoot, slot),
  );
  await mkdir(managedRoot, { recursive: true });
  const fs = createNativeMetadataGateway(managedRoot, input.authorize);
  const sdkFs = createNativeMetadataGateway(tools.sdkRoot, input.authorize);
  const commandFs = tools.commandLineToolsRoot
    ? createNativeMetadataGateway(tools.commandLineToolsRoot, input.authorize)
    : undefined;
  const metadata = (candidate: string) => {
    if (candidate.startsWith(`${tools.sdkRoot}${path.sep}`)) return sdkFs;
    if (
      tools.commandLineToolsRoot &&
      candidate.startsWith(`${tools.commandLineToolsRoot}${path.sep}`)
    )
      return commandFs!;
    return fs;
  };
  const avd = await provisionManagedAndroidAvd({
    sdkRoot: tools.sdkRoot,
    managedRoot,
    architecture: process.arch as "x64" | "arm64",
    commandLineToolsVersion: tools.commandTools,
    ...(tools.commandLineToolsRoot ? { commandLineToolsRoot: tools.commandLineToolsRoot } : {}),
    env: tools.environment,
    signal: input.signal,
    authorize: input.authorize,
    filesystem: {
      exists,
      realpath: (candidate) => metadata(candidate).realpath(candidate),
      readFile: (candidate, max) => metadata(candidate).readFile(candidate, max),
      mkdir: async (candidate) => {
        await mkdir(await resolveNativeArtifactLocation(managedRoot, candidate), {
          recursive: true,
        });
      },
      removeOwnedAvd: async (directory, ini) => {
        for (const candidate of [directory, ini]) {
          const admitted = await resolveNativeArtifactLocation(managedRoot, candidate);
          if (path.dirname(admitted) !== path.join(managedRoot, "avd-v1"))
            throw new Error("NATIVE_TARGET_DENIED");
          await rm(admitted, { recursive: candidate === directory, force: true });
        }
      },
    },
  });
  assertFlutterAuthority(input);
  // Separate bounded range from ordinary native previews; target owner also refuses occupied ports.
  const port = Array.from({ length: 8 }, (_, index) => 5600 + index * 2).find(
    (value) => !ports.has(value),
  );
  if (port === undefined) throw new Error("NATIVE_PREVIEW_BUSY");
  ports.add(port);
  const controller = new AbortController();
  const signal = AbortSignal.any([input.signal, controller.signal]);
  const environment = {
    ...tools.environment,
    ANDROID_HOME: tools.sdkRoot,
    ANDROID_SDK_ROOT: tools.sdkRoot,
    ANDROID_AVD_HOME: avd.avdHome,
  };
  const target = createAndroidTargetLease({
    sdkRoot: tools.sdkRoot,
    avdHome: avd.avdHome,
    avdName: avd.avdName,
    emulatorPort: port,
    serial: `emulator-${port}`,
    filesystem: createNativeMetadataGateway(avd.avdHome, input.authorize),
    cwd: input.root,
    env: environment,
  });
  const adb = path.join(
    tools.sdkRoot,
    "platform-tools",
    process.platform === "win32" ? "adb.exe" : "adb",
  );
  const operations = createFlutterOperations();
  let stopping: Promise<void> | undefined;
  const stop = () =>
    (stopping ??= Promise.resolve()
      .then(async () => {
        controller.abort();
        await operations.close();
        await target.release();
        ports.delete(port);
        return undefined;
      })
      .catch((error) => {
        stopping = undefined;
        throw error;
      }));
  const verify = async (requested: AbortSignal) => {
    assertFlutterAuthority(input);
    if (signal.aborted || requested.aborted) return false;
    const result = await target.verifyOwnedTarget(AbortSignal.any([signal, requested]));
    assertFlutterAuthority(input);
    return result && !signal.aborted;
  };
  try {
    input.observations?.step({ step: "boot", phase: "started" });
    await target.acquire(signal);
    assertFlutterAuthority(input);
    input.observations?.step({ step: "boot", phase: "succeeded" });
    return {
      ...input,
      signal,
      environment,
      deviceId: target.serial,
      verify,
      stop,
      async bindApplication() {
        if (!(await verify(signal))) throw new Error("NATIVE_TARGET_DENIED");
        const apk = await resolveNativeArtifactLocation(
          input.root,
          path.join(input.root, "build/app/outputs/flutter-apk/app-debug.apk"),
        );
        const aapt = path.join(
          tools.sdkRoot,
          "build-tools",
          tools.buildTools,
          process.platform === "win32" ? "aapt.exe" : "aapt",
        );
        const badging = await runNativeCommand(aapt, ["dump", "badging", apk], {
          cwd: input.root,
          env: environment,
          signal,
          timeoutMs: 15_000,
          maxOutputBytes: 128 * 1024,
        });
        const applicationId = /^package: name='([A-Za-z][A-Za-z0-9_.]{1,199})'/mu.exec(
          badging.stdout,
        )?.[1];
        if (badging.exitCode !== 0 || !applicationId) throw new Error("NATIVE_PREVIEW_FAILED");
        const installed = await runNativeCommand(
          adb,
          ["-s", target.serial, "shell", "pm", "path", applicationId],
          {
            cwd: input.root,
            env: environment,
            signal,
            timeoutMs: 15_000,
            maxOutputBytes: 16 * 1024,
          },
        );
        if (
          installed.exitCode !== 0 ||
          !/^package:\//mu.test(installed.stdout) ||
          !(await verify(signal))
        )
          throw new Error("NATIVE_TARGET_DENIED");
        const frame = await runNativeBinaryCommand(
          adb,
          ["-s", target.serial, "exec-out", "screencap", "-p"],
          {
            cwd: input.root,
            env: environment,
            signal,
            timeoutMs: 10_000,
            maxOutputBytes: NATIVE_PREVIEW_MAX_FRAME_BYTES,
          },
        );
        if (frame.exitCode !== 0) throw new Error("NATIVE_FRAME_INVALID");
        const viewport = flutterPngViewport(frame.stdout);
        const adapters = new WeakMap<
          NativeInteractionSession,
          ReturnType<typeof createAndroidInteractionAdapter>
        >();
        const adapter = (session: NativeInteractionSession) => {
          let value = adapters.get(session);
          if (!value) {
            value = createAndroidInteractionAdapter({
              target: { serial: target.serial, verifyOwnedTarget: verify },
              session,
              operations: {
                run: async (executable, args, command) => {
                  if (executable !== "adb" || !(await verify(command.signal)))
                    throw new Error("NATIVE_TARGET_DENIED");
                  return runNativeCommand(adb, args, {
                    ...command,
                    cwd: input.root,
                    env: environment,
                    signal: AbortSignal.any([signal, command.signal]),
                  });
                },
                runBinary: async (executable, args, command) => {
                  if (executable !== "adb" || !(await verify(command.signal)))
                    throw new Error("NATIVE_TARGET_DENIED");
                  const result = await runNativeBinaryCommand(adb, args, {
                    ...command,
                    cwd: input.root,
                    env: environment,
                    signal: AbortSignal.any([signal, command.signal]),
                    maxOutputBytes: NATIVE_PREVIEW_MAX_FRAME_BYTES,
                  });
                  return { exitCode: result.exitCode, bytes: result.stdout };
                },
              },
            });
            adapters.set(session, value);
          }
          return value;
        };
        const view: FlutterView = {
          viewport,
          capture: ({ session, request }) =>
            operations.run(() => adapter(session).captureFrame(request)),
          input: ({ session, envelope }) =>
            operations.run(() => adapter(session).sendInput(envelope)),
        };
        return { applicationId, view };
      },
    };
  } catch (error) {
    await stop();
    throw error;
  }
}
