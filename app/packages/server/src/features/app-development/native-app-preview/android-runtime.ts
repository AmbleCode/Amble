import path from "node:path";
import {
  NativePreviewViewportSchema,
  NATIVE_PREVIEW_MAX_FRAME_BYTES,
} from "@getpaseo/protocol/native-preview";
import { createAndroidPreviewAdapter } from "./android-adapter.js";
import { createAndroidTargetLease } from "./android-target.js";
import { createAndroidInteractionAdapter } from "./android-interaction.js";
import { createNativeMetadataGateway } from "./filesystem.js";
import { runNativeCommand, runNativeBinaryCommand, type NativeCommandOptions } from "./command.js";
import type { NativePreviewResolvedTarget } from "./channel.js";
import type { NativeInteractionSession } from "./interaction.js";
import {
  androidAdbServerPort,
  openAndroidScrcpyControl,
  openAndroidScrcpyVideo,
} from "./android-scrcpy.js";
import { createAndroidScrcpyControl } from "./android-scrcpy-control.js";
import { startAndroidScrcpyVideo } from "./android-scrcpy-video.js";
import type { NativeEncodedVideoSource } from "./channel.js";
import type { NativeLaunchObservations } from "./workspace-host.js";
import { startAndroidRuntimeConsole } from "./runtime-console-android.js";

export interface SystemAndroidPreviewSelection {
  expo?: { developmentServerUrl?: string; androidApp: boolean; bundleJavaScript?: boolean };
  onBuildOutput?: NativeCommandOptions["onOutput"];
  observations?: NativeLaunchObservations;
  projectRoot: string;
  projectPath: string;
  modulePath: string;
  variant: string;
  bundleJavaScript?: boolean;
  metadataRelativePath?: string;
  /** Approved installed SDK and Amble-owned AVD; this function never accepts licenses. */
  sdkRoot: string;
  buildToolsVersion: string;
  avdHome: string;
  avdName: string;
  emulatorPort: number;
  /** Wear OS: clear the tray/setup and charging screens after boot, before the app. */
  wearos?: boolean;
  env: NodeJS.ProcessEnv;
  signal: AbortSignal;
  authorize(): boolean;
  timeoutMs?: number;
  runCommand?: typeof runNativeCommand;
  phase?(value: "building" | "booting" | "installing" | "launching"): void;
}

function androidAppCommand(executable: string, args: readonly string[]) {
  if (executable !== "adb") return undefined;
  if (args[2] === "install") return "install";
  if (args[2] === "shell" && args[3] === "am" && args[4] === "start") return "launch";
  return undefined;
}

function androidCommandStep(executable: string, args: readonly string[]) {
  if (args.some((arg) => /^:?[A-Za-z0-9_:]*assemble[A-Za-z0-9_]+$/u.test(arg))) return "build";
  return androidAppCommand(executable, args);
}

function androidViewport(result: { exitCode: number; stdout: Uint8Array }) {
  const png = result.stdout;
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (
    result.exitCode !== 0 ||
    png.length < 33 ||
    !signature.every((byte, index) => png[index] === byte)
  )
    throw new Error("NATIVE_FRAME_INVALID");
  const header = new DataView(png.buffer, png.byteOffset, png.byteLength);
  if (header.getUint32(8) !== 13 || String.fromCharCode(...png.subarray(12, 16)) !== "IHDR")
    throw new Error("NATIVE_FRAME_INVALID");
  return Object.freeze(
    NativePreviewViewportSchema.parse({
      width: header.getUint32(16),
      height: header.getUint32(20),
    }),
  );
}

/** Production composition uses the existing project-process and filesystem owners. */
export async function launchSystemAndroidPreview(input: SystemAndroidPreviewSelection) {
  const options = { ...input, env: Object.freeze({ ...input.env }) };
  const runCommand = options.runCommand ?? runNativeCommand;
  const authorize = input.authorize.bind(input);
  const assertAllowed = () => {
    if (options.signal.aborted || !authorize()) throw new Error("NATIVE_TARGET_DENIED");
  };
  assertAllowed();
  if (!/^[0-9]+\.[0-9]+\.[0-9]+$/u.test(options.buildToolsVersion))
    throw new Error("NATIVE_TARGET_DENIED");
  const suffix = process.platform === "win32" ? ".exe" : "";
  const adb = path.join(options.sdkRoot, "platform-tools", `adb${suffix}`);
  const env = {
    ...options.env,
    ANDROID_HOME: options.sdkRoot,
    ANDROID_SDK_ROOT: options.sdkRoot,
    ANDROID_AVD_HOME: options.avdHome,
  };
  const controller = new AbortController();
  const abort = () => controller.abort();
  const target = createAndroidTargetLease({
    sdkRoot: options.sdkRoot,
    avdHome: options.avdHome,
    avdName: options.avdName,
    emulatorPort: options.emulatorPort,
    ...(options.wearos ? { wearos: true } : {}),
    serial: `emulator-${options.emulatorPort}`,
    cwd: options.projectRoot,
    env,
    filesystem: createNativeMetadataGateway(options.avdHome, authorize),
    run: runCommand,
  });
  const adapter = createAndroidPreviewAdapter({
    bundleJavaScript: options.bundleJavaScript,
    rootPath: options.projectRoot,
    projectPath: options.projectPath,
    modulePath: options.modulePath,
    variant: options.variant,
    metadataRelativePath: options.metadataRelativePath,
    timeoutMs: options.timeoutMs,
    target: {
      ...target,
      acquire: async (signal) => {
        options.phase?.("booting");
        options.observations?.step({ step: "boot", phase: "started" });
        await target.acquire(signal);
        options.observations?.step({ step: "boot", phase: "succeeded" });
      },
    },
    aaptExecutable: path.join(
      options.sdkRoot,
      "build-tools",
      options.buildToolsVersion,
      `aapt${suffix}`,
    ),
    operations: {
      platform: process.platform,
      filesystem: createNativeMetadataGateway(options.projectRoot, authorize),
      run: async (executable, args, command) => {
        assertAllowed();
        const step = androidCommandStep(executable, args);
        const appCommand = androidAppCommand(executable, args);
        if (step) options.observations?.step({ step, phase: "started" });
        if (appCommand === "install") options.phase?.("installing");
        if (appCommand === "launch") options.phase?.("launching");
        if (options.expo && !options.expo.bundleJavaScript && appCommand === "launch") {
          const reverse = await runCommand(
            adb,
            ["-s", target.serial, "reverse", "tcp:8081", "tcp:8081"],
            { ...command, env },
          );
          if (reverse.exitCode !== 0) throw new Error("NATIVE_PREVIEW_FAILED");
          assertAllowed();
        }
        const result = await runCommand(executable === "adb" ? adb : executable, args, {
          ...command,
          env,
          ...(step === "build" ? { onOutput: options.onBuildOutput } : {}),
        });
        assertAllowed();
        if (step)
          options.observations?.step({
            step,
            phase:
              result.exitCode === 0 && !/(?:^|\n)\s*Error:/u.test(result.stdout)
                ? "succeeded"
                : "failed",
          });
        return result;
      },
    },
  });
  const operations = new Set<Promise<unknown>>();
  const videoSources = new Set<NativeEncodedVideoSource>();
  let startingVideo = false;
  let consoleSource: Awaited<ReturnType<typeof startAndroidRuntimeConsole>>;
  const interactions = new WeakMap<
    NativeInteractionSession,
    ReturnType<typeof createAndroidInteractionAdapter>
  >();
  const scrcpyTarget = (signal: AbortSignal) => ({
    serial: target.serial,
    adbServerPort: androidAdbServerPort(env),
    directory: path.join(options.avdHome, "amble-scrcpy"),
    signal,
  });
  const liveInput = createAndroidScrcpyControl({
    signal: controller.signal,
    open: async (signal) => {
      assertAllowed();
      return openAndroidScrcpyControl(scrcpyTarget(signal));
    },
  });
  const interaction = (session: NativeInteractionSession) => {
    assertAllowed();
    if (controller.signal.aborted || session.signal.aborted)
      throw new Error("NATIVE_SESSION_STALE");
    let value = interactions.get(session);
    if (!value) {
      value = createAndroidInteractionAdapter({
        target,
        session,
        live: liveInput,
        operations: {
          run: async (executable, args, command) => {
            assertAllowed();
            if (executable !== "adb") throw new Error("NATIVE_TARGET_DENIED");
            return runNativeCommand(adb, args, {
              ...command,
              signal: AbortSignal.any([command.signal, controller.signal]),
              cwd: options.projectRoot,
              env,
            });
          },
          runBinary: async (executable, args, command) => {
            assertAllowed();
            if (executable !== "adb") throw new Error("NATIVE_TARGET_DENIED");
            const result = await runNativeBinaryCommand(adb, args, {
              ...command,
              signal: AbortSignal.any([command.signal, controller.signal]),
              cwd: options.projectRoot,
              env,
              maxOutputBytes: NATIVE_PREVIEW_MAX_FRAME_BYTES,
            });
            return { exitCode: result.exitCode, bytes: result.stdout };
          },
        },
      });
      interactions.set(session, value);
    }
    return value;
  };
  const tracked = async <T>(start: () => Promise<T>): Promise<T> => {
    if (operations.size >= 4) throw new Error("NATIVE_PREVIEW_BUSY");
    const operation = start();
    operations.add(operation);
    try {
      const result = await operation;
      assertAllowed();
      if (controller.signal.aborted) throw new Error("NATIVE_SESSION_STALE");
      return result;
    } finally {
      operations.delete(operation);
    }
  };
  let stopping: Promise<void> | undefined;
  const stop = (): Promise<void> => {
    if (stopping) return stopping;
    controller.abort();
    for (const source of videoSources) source.stop();
    options.signal.removeEventListener("abort", abort);
    stopping = (async () => {
      await consoleSource?.stop();
      await Promise.allSettled(operations);
      await liveInput.close();
      try {
        await adapter.stop();
      } finally {
        await target.release();
      }
    })().finally(() => {
      stopping = undefined;
    });
    return stopping;
  };
  try {
    options.signal.addEventListener("abort", abort, { once: true });
    if (options.signal.aborted) abort();
    options.phase?.("building");
    await adapter.start(controller.signal);
    if (options.expo?.developmentServerUrl) {
      assertAllowed();
      if (!(await target.verifyOwnedTarget(controller.signal)))
        throw new Error("NATIVE_TARGET_DENIED");
      const applicationId = adapter.snapshot().launch?.applicationId;
      if (!applicationId) throw new Error("NATIVE_PREVIEW_FAILED");
      const result = await runCommand(
        adb,
        [
          "-s",
          target.serial,
          "shell",
          "am",
          "start",
          "-W",
          "-a",
          "android.intent.action.VIEW",
          "-p",
          applicationId,
          "-d",
          options.expo.developmentServerUrl,
        ],
        {
          cwd: options.projectRoot,
          env,
          signal: controller.signal,
          timeoutMs: 15000,
        },
      );
      if (result.exitCode !== 0) throw new Error("NATIVE_PREVIEW_FAILED");
    }
    assertAllowed();
    if (options.observations && adapter.snapshot().launch)
      consoleSource = await startAndroidRuntimeConsole({
        adb,
        serial: target.serial,
        applicationId: adapter.snapshot().launch!.applicationId,
        cwd: options.projectRoot,
        env,
        signal: controller.signal,
        authorize,
        verifyTarget: target.verifyOwnedTarget.bind(target),
        observations: options.observations,
        run: runCommand,
      });
    if (!(await target.verifyOwnedTarget(controller.signal)))
      throw new Error("NATIVE_TARGET_DENIED");
    assertAllowed();
    options.observations?.step({ step: "first-frame", phase: "started" });
    const result = await runNativeBinaryCommand(
      adb,
      ["-s", target.serial, "exec-out", "screencap", "-p"],
      {
        cwd: options.projectRoot,
        env,
        signal: controller.signal,
        timeoutMs: 15_000,
        maxOutputBytes: NATIVE_PREVIEW_MAX_FRAME_BYTES,
      },
    );
    const viewport = androidViewport(result);
    assertAllowed();
    options.observations?.step({ step: "first-frame", phase: "succeeded" });
    return {
      viewport,
      leaseSignal: controller.signal,
      stop,
      // scrcpy turns the picture with the emulator and scales it to what the route asked for.
      scaledVideo: true,
      startEncodedVideo: async ({
        session,
        signal,
        deliver,
        quality,
      }: Parameters<NonNullable<NativePreviewResolvedTarget["startEncodedVideo"]>>[0]) => {
        assertAllowed();
        session.assertAuthorized("frame");
        if (signal.aborted || controller.signal.aborted) throw new Error("NATIVE_SESSION_STALE");
        if (startingVideo || videoSources.size) throw new Error("NATIVE_PREVIEW_BUSY");
        startingVideo = true;
        const combined = AbortSignal.any([controller.signal, signal, session.signal]);
        let source: NativeEncodedVideoSource | undefined;
        const stopVideo = () => source?.stop();
        combined.addEventListener("abort", stopVideo, { once: true });
        try {
          source = await tracked(async () => {
            const started = await startAndroidScrcpyVideo({
              session,
              ...(quality ? { quality } : {}),
              target: {
                serial: target.serial,
                verifyOwnedTarget: async (operationSignal) => {
                  if (combined.aborted) return false;
                  assertAllowed();
                  const owned = await target.verifyOwnedTarget(
                    AbortSignal.any([combined, operationSignal]),
                  );
                  assertAllowed();
                  return owned && !combined.aborted;
                },
              },
              viewport,
              open: (video, openSignal) =>
                openAndroidScrcpyVideo({
                  ...scrcpyTarget(AbortSignal.any([combined, openSignal])),
                  video,
                }),
              deliver: async (unit, producerSignal) => {
                assertAllowed();
                session.assertAuthorized("frame");
                if (combined.aborted) throw new Error("NATIVE_SESSION_STALE");
                await deliver(unit, AbortSignal.any([combined, producerSignal]));
                assertAllowed();
                session.assertAuthorized("frame");
                if (combined.aborted) throw new Error("NATIVE_SESSION_STALE");
              },
            });
            source = started;
            void started.done.catch(() => {});
            // Register teardown before startup resolves, so a simultaneous host
            // stop cannot release the emulator ahead of a newly started recorder.
            videoSources.add(started);
            operations.add(started.done);
            void started.done
              .finally(() => {
                videoSources.delete(started);
                operations.delete(started.done);
              })
              .catch(() => {});
            if (combined.aborted) {
              started.stop();
              await started.done.catch(() => {});
              throw new Error("NATIVE_SESSION_STALE");
            }
            return started;
          });
          if (combined.aborted) throw new Error("NATIVE_SESSION_STALE");
          const ownedSource = source;
          const done = ownedSource.done.finally(() => {
            combined.removeEventListener("abort", stopVideo);
          });
          void done.catch(() => {});
          return { stop: () => ownedSource.stop(), done };
        } catch (error) {
          source?.stop();
          if (source) await source.done.catch(() => {});
          combined.removeEventListener("abort", stopVideo);
          throw error;
        } finally {
          startingVideo = false;
        }
      },
      capture: ({ session, request }: Parameters<NativePreviewResolvedTarget["capture"]>[0]) =>
        tracked(() => interaction(session).captureFrame(request)),
      describe: ({
        session,
      }: Parameters<NonNullable<NativePreviewResolvedTarget["describe"]>>[0]) =>
        tracked(() => interaction(session).describeScreen()),
      input: ({
        session,
        envelope,
      }: Parameters<NonNullable<NativePreviewResolvedTarget["input"]>>[0]) =>
        tracked(() => interaction(session).sendInput(envelope)),
    };
  } catch (error) {
    await stop();
    throw error;
  }
}
