import path from "node:path";
import { createHash } from "node:crypto";
import { mkdir, readdir } from "node:fs/promises";
import { createSystemIosSimulatorTarget } from "./ios-target.js";
import { createSystemIosCaptureOperations } from "./ios-capture-system.js";
import { createIosCaptureAdapter } from "./ios-capture.js";
import { preferHelperFrames } from "./xctest-capture.js";
import { resolveNativeArtifactLocation } from "./artifact-path.js";
import { runNativeCommand } from "./command.js";
import type { IosSimulatorLease } from "./ios-adapter.js";
import type { IosTargetInputBridgeFactory, IosTargetInputBridge } from "./ios-runtime.js";
import type { NativeInteractionSession } from "./interaction.js";
import { assertFlutterAuthority } from "./flutter-project.js";
import {
  createFlutterOperations,
  flutterPngViewport,
  type FlutterDevice,
  type FlutterDeviceInput,
  type FlutterView,
} from "./flutter-device.js";

export interface FlutterIosSelection {
  runtime: string;
  deviceType: string;
}
async function artifactApplication(root: string): Promise<string> {
  const directory = await resolveNativeArtifactLocation(
    root,
    path.join(root, "build/ios/iphonesimulator"),
  );
  const entries = await readdir(directory, { withFileTypes: true });
  if (entries.length > 64) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
  const applications = entries.filter(
    (entry) =>
      entry.isDirectory() &&
      !entry.isSymbolicLink() &&
      /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,159}\.app$/u.test(entry.name),
  );
  if (applications.length !== 1) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
  return resolveNativeArtifactLocation(
    root,
    path.join(directory, applications[0]!.name, "Info.plist"),
  );
}

/** Public simctl target and capture APIs plus the existing target-scoped XCTest bridge. */
export async function acquireFlutterIosDevice(
  input: FlutterDeviceInput,
  selection: FlutterIosSelection,
  inputBridge: IosTargetInputBridgeFactory,
): Promise<FlutterDevice> {
  assertFlutterAuthority(input);
  const platform = input.platform ?? process.platform;
  if (platform !== "darwin") throw new Error("NATIVE_IOS_UNSUPPORTED_HOST");
  const target = await createSystemIosSimulatorTarget({
    ...selection,
    cwd: input.root,
    env: input.environment,
    signal: input.signal,
    platform,
  });
  const controller = new AbortController();
  const signal = AbortSignal.any([input.signal, controller.signal]);
  const operations = createFlutterOperations();
  const bridges = new Set<IosTargetInputBridge>();
  let prepared:
    | Awaited<ReturnType<NonNullable<IosTargetInputBridgeFactory["prepare"]>>>
    | undefined;
  let lease: IosSimulatorLease | undefined;
  let applicationIdentity: string | undefined;
  let stopping: Promise<void> | undefined;
  const stop = () =>
    (stopping ??= Promise.resolve()
      .then(async () => {
        controller.abort();
        await operations.close();
        const results = await Promise.allSettled([...bridges].map((bridge) => bridge.stop()));
        if (results.some((result) => result.status === "rejected"))
          throw new Error("NATIVE_PREVIEW_CLEANUP_FAILED");
        await prepared?.stop();
        if (applicationIdentity)
          await inputBridge.dispose?.({
            simulatorId: target.simulatorId,
            projectRoot: input.root,
            bundleId: applicationIdentity,
          });
        await lease?.release();
        await target.dispose();
        return undefined;
      })
      .catch((error) => {
        stopping = undefined;
        throw error;
      }));
  const verify = async (requested: AbortSignal) => {
    assertFlutterAuthority(input);
    if (signal.aborted || requested.aborted) return false;
    const verified = await target.verifyOwnedTarget(AbortSignal.any([signal, requested]));
    assertFlutterAuthority(input);
    return verified && !signal.aborted;
  };
  try {
    input.observations?.step({ step: "boot", phase: "started" });
    lease = await target.owner.acquire(target.simulatorId, { signal, timeoutMs: 120_000 });
    assertFlutterAuthority(input);
    input.observations?.step({ step: "boot", phase: "succeeded" });
    return {
      ...input,
      deviceId: target.simulatorId,
      signal,
      verify,
      stop,
      async bindApplication() {
        if (!(await verify(signal))) throw new Error("NATIVE_TARGET_DENIED");
        const plist = await artifactApplication(input.root);
        const result = await runNativeCommand(
          "plutil",
          ["-extract", "CFBundleIdentifier", "raw", "-o", "-", plist],
          {
            cwd: input.root,
            env: input.environment,
            signal,
            timeoutMs: 10_000,
            maxOutputBytes: 4096,
          },
        );
        const applicationId = result.stdout.trim();
        if (result.exitCode !== 0 || !/^[A-Za-z][A-Za-z0-9_.-]{1,199}$/u.test(applicationId))
          throw new Error("NATIVE_PREVIEW_FAILED");
        applicationIdentity = applicationId;
        const installed = await runNativeCommand(
          "xcrun",
          ["simctl", "get_app_container", target.simulatorId, applicationId, "app"],
          {
            cwd: input.root,
            env: input.environment,
            signal,
            timeoutMs: 10_000,
            maxOutputBytes: 8192,
          },
        );
        if (
          installed.exitCode !== 0 ||
          !path.isAbsolute(installed.stdout.trim()) ||
          !(await verify(signal))
        )
          throw new Error("NATIVE_TARGET_DENIED");
        const slot = createHash("sha256")
          .update(`${input.workspaceId}\0${input.previewId ?? ""}`)
          .digest("hex")
          .slice(0, 24);
        await mkdir(input.managedRoot, { recursive: true });
        const scratchRoot = await resolveNativeArtifactLocation(
          input.managedRoot,
          path.join(input.managedRoot, slot, "frames"),
        );
        await mkdir(scratchRoot, { recursive: true });
        const captureOperations = await createSystemIosCaptureOperations({
          scratchRoot,
          env: input.environment,
          platform,
        });
        const frame = await captureOperations.screenshot(target.simulatorId, {
          signal,
          timeoutMs: 10_000,
        });
        if (frame.exitCode !== 0) throw new Error("NATIVE_FRAME_INVALID");
        const viewport = flutterPngViewport(frame.bytes);
        const inputTarget = {
          simulatorId: target.simulatorId,
          projectRoot: input.root,
          bundleId: applicationId,
          viewport,
          verifyTarget: verify,
          signal,
          authorize: () => !signal.aborted && input.authorize(),
        };
        prepared = await inputBridge.prepare?.(inputTarget);
        prepared?.signal?.addEventListener("abort", () => controller.abort(), { once: true });
        if (prepared?.signal?.aborted) controller.abort();
        const bySession = new WeakMap<NativeInteractionSession, Promise<IosTargetInputBridge>>();
        const bridge = (session: NativeInteractionSession) => {
          let pending = bySession.get(session);
          if (!pending) {
            pending = inputBridge.start({ ...inputTarget, session }).then((value) => {
              bridges.add(value);
              return value;
            });
            bySession.set(session, pending);
            session.signal.addEventListener(
              "abort",
              () => {
                void pending?.then((value) => value.stop()).catch(() => {});
              },
              { once: true },
            );
          }
          return pending;
        };
        const view: FlutterView = {
          viewport,
          capture: ({ session, request }) =>
            operations.run(async () => {
              if (!(await verify(session.signal))) throw new Error("NATIVE_TARGET_DENIED");
              const adapter = createIosCaptureAdapter({
                target: { simulatorId: target.simulatorId, verifyOwnedTarget: verify },
                operations: preferHelperFrames(
                  captureOperations,
                  target.simulatorId,
                  prepared?.frames,
                ),
                session,
                timeoutMs: 10_000,
                platform,
              });
              return adapter.captureFrame(request);
            }),
          input: ({ session, envelope }) =>
            operations.run(async () => {
              session.assertAuthorized("input");
              if (!(await verify(session.signal))) throw new Error("NATIVE_TARGET_DENIED");
              const owned = await bridge(session);
              session.assertAuthorized("input");
              await owned.sendInput(envelope);
              session.assertAuthorized("input");
            }),
        };
        assertFlutterAuthority(input);
        return { applicationId, view };
      },
    };
  } catch (error) {
    await stop();
    throw error;
  }
}
