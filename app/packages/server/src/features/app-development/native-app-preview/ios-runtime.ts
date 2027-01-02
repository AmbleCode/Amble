import { runNativeCommand, type NativeCommandOptions } from "./command.js";
import { NativePreviewViewportSchema } from "@getpaseo/protocol/native-preview";
import type { NativeInteractionSession } from "./interaction.js";
import { createSystemIosCaptureOperations } from "./ios-capture-system.js";
import { createIosCaptureAdapter } from "./ios-capture.js";
import type { CarPlayScreen } from "./carplay.js";
import type { ServeSim } from "./serve-sim.js";
import { duoPoseOf, isDuo, type DuoPose } from "./duo.js";
import type { SimulatorControl } from "./simulator-control.js";
import {
  preferHelperFrames,
  type XCTestElementSource,
  type XCTestFrameSource,
} from "./xctest-capture.js";
import { iosSnapshot } from "./screen-elements.js";
import { createLiveTouchRouter } from "./live-touch.js";
import path from "node:path";
import {
  createIosPreviewAdapter,
  type IosPreviewPathGateway,
  type IosPreviewProcessOwner,
  type IosSimulatorLease,
  type IosSimulatorOwner,
} from "./ios-adapter.js";
import { createSystemIosPreviewProcessOwner } from "./ios-process.js";
import { createSystemIosSimulatorTarget, type IosSystemSimulatorTarget } from "./ios-target.js";
import { resolveNativeArtifactLocation } from "./artifact-path.js";
import type { NativePreviewResolvedTarget } from "./channel.js";
import type { NativeProjectTarget } from "./types.js";
import { createSystemWatchSimulatorTarget } from "./watch-target.js";
import type { NativeLaunchObservations } from "./workspace-host.js";
import { launchIosAppConsole } from "./runtime-console-ios.js";

export interface IosTargetInputBridge {
  sendInput(envelope: unknown): Promise<void>;
  stop(): Promise<void>;
}

export interface PreparedIosInput {
  stop(): Promise<void>;
  signal?: AbortSignal;
  /** The running helper's own view of this simulator's screen, when it offers one. */
  frames?: XCTestFrameSource;
  /** The running helper's accessibility tree for the front app. */
  elements?: XCTestElementSource;
}

/** Implementations must be target-scoped; this feature does not provide a generic iOS input path. */
export interface IosInputTarget {
  /** An iPhone Duo, whose two screens take touches separately and which can be folded. */
  foldable?: boolean;
  /** Which simulator the input helper is built for; iPhone and iPad when absent. */
  platform?: "ios" | "watchos";
  simulatorId: string;
  projectRoot: string;
  bundleId: string;
  viewport: { width: number; height: number };
  /** The screen as currently rotated, when it differs from the prepared viewport. */
  orientedViewport?: { width: number; height: number };
  /** The size of the frame last captured; input is expressed in those pixels. */
  currentViewport?(): { width: number; height: number };
  verifyTarget(signal: AbortSignal): Promise<boolean>;
  signal: AbortSignal;
  authorize(): boolean;
}
export interface IosTargetInputBridgeFactory {
  prepare?(input: IosInputTarget): Promise<PreparedIosInput>;
  dispose?(target: Pick<IosInputTarget, "simulatorId" | "projectRoot" | "bundleId">): Promise<void>;
  /** False after a disconnected viewer's pending action retired the helper. */
  isPrepared?(
    target: Pick<IosInputTarget, "simulatorId" | "projectRoot" | "bundleId" | "viewport">,
  ): boolean;
  start(
    input: IosInputTarget & { session: NativeInteractionSession },
  ): Promise<IosTargetInputBridge>;
}

export interface SystemIosPreviewSelection {
  onBuildOutput?: NativeCommandOptions["onOutput"];
  observations?: NativeLaunchObservations;
  developmentServerUrl?: string;
  projectRoot: string;
  target: NativeProjectTarget;
  scheme: string;
  runtime: string;
  deviceType: string;
  simulatorPlatform?: "ios" | "watchos";
  companion?: { runtime: string; deviceType: string };
  /** Preview the CarPlay screen of this iPhone Simulator instead of the phone. */
  carPlay?: CarPlayScreen;
  /** Live video from the simulator's framebuffer, where the host has serve-sim. */
  serveSim?: ServeSim;
  /** Takes the Simulator's input back from Device Hub when the person allows it. */
  simulatorControl?: SimulatorControl;
  artifactRoot: string;
  bundleJavaScript?: boolean;
  scratchRoot: string;
  env: NodeJS.ProcessEnv;
  signal: AbortSignal;
  authorize(): boolean;
  processOwner?: IosPreviewProcessOwner;
  pathGateway: IosPreviewPathGateway;
  inputBridge: IosTargetInputBridgeFactory;
  targetFactory?: typeof createSystemIosSimulatorTarget;
  watchTargetFactory?: typeof createSystemWatchSimulatorTarget;
  captureOperationsFactory?: typeof createSystemIosCaptureOperations;
  timeoutMs?: number;
  platform?: NodeJS.Platform;
  phase?(value: "building" | "booting" | "installing" | "launching"): void;
}

function assertAllowed(input: SystemIosPreviewSelection, signal: AbortSignal): void {
  if (signal.aborted || !input.authorize()) throw new Error("NATIVE_TARGET_DENIED");
}

function pngViewport(bytes: Uint8Array) {
  if (
    bytes.byteLength < 33 ||
    ![137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)
  )
    throw new Error("NATIVE_FRAME_INVALID");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(8) !== 13 || String.fromCharCode(...bytes.subarray(12, 16)) !== "IHDR")
    throw new Error("NATIVE_FRAME_INVALID");
  return Object.freeze(
    NativePreviewViewportSchema.parse({ width: view.getUint32(16), height: view.getUint32(20) }),
  );
}

async function createSelectedAppleTarget(
  options: SystemIosPreviewSelection,
  platform: NodeJS.Platform,
  timeoutMs: number,
) {
  const targetOptions = {
    runtime: options.runtime,
    deviceType: options.deviceType,
    cwd: options.projectRoot,
    env: options.env,
    platform,
    signal: options.signal,
    timeoutMs,
  };
  let target;
  if (options.simulatorPlatform === "watchos") {
    if (!options.companion) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
    target = await (options.watchTargetFactory ?? createSystemWatchSimulatorTarget)({
      ...targetOptions,
      companion: options.companion,
    });
  } else target = await (options.targetFactory ?? createSystemIosSimulatorTarget)(targetOptions);
  if (options.signal.aborted || !options.authorize()) {
    await target.dispose();
    throw new Error("NATIVE_TARGET_DENIED");
  }
  return target;
}

/** For a CarPlay preview, attaches the car first: it is the screen captured and touched. */
async function selectScreenInput(
  options: SystemIosPreviewSelection,
  simulatorId: string,
  signal: AbortSignal,
) {
  if (!options.carPlay) return options.inputBridge;
  await options.carPlay.attach({
    simulatorId,
    scratchRoot: options.scratchRoot,
    signal,
    timeoutMs: Math.min(options.timeoutMs ?? 120_000, 120_000),
  });
  return options.carPlay.input;
}

async function prepareSelectedInput(options: SystemIosPreviewSelection, target: IosInputTarget) {
  if (options.carPlay) return undefined;
  if (options.simulatorPlatform !== "watchos") return options.inputBridge.prepare?.(target);
  // A watch preview that cannot take input still shows its picture.
  return options.inputBridge.prepare?.(target).catch(() => undefined);
}

// How often a gesture also asks whether Device Hub has taken the input since.
const CONTROL_CHECK_MS = 2_000;
const SHUTDOWN_CHECK_MS = 10_000;

/**
 * A car's screen has its own input, a Duo's goes through a guest helper Device Hub does not block,
 * and without serve-sim there is no direct input to keep.
 */
function directControl(options: SystemIosPreviewSelection): SimulatorControl | undefined {
  const own = options.carPlay || isDuo(options.deviceType);
  return options.serveSim && !own ? options.simulatorControl : undefined;
}

/** The first event of an action, never the middle of a drag. */
function startsGesture(envelope: unknown): boolean {
  const input = (envelope as { input?: { kind?: string; action?: string } }).input;
  return input !== undefined && (input.kind !== "touch" || input.action === "down");
}

async function openDevelopmentServer(
  options: SystemIosPreviewSelection,
  simulatorId: string,
  signal: AbortSignal,
): Promise<void> {
  const result = await runNativeCommand(
    "xcrun",
    ["simctl", "openurl", simulatorId, options.developmentServerUrl!],
    { cwd: options.projectRoot, env: options.env, signal, timeoutMs: 15000 },
  );
  if (result.exitCode !== 0) throw new Error("NATIVE_PREVIEW_FAILED");
}

function rotate(screen: { width: number; height: number }, envelope: unknown): void {
  const { input } = envelope as { input?: { kind?: string; value?: string } };
  if (input?.kind !== "orientation") return;
  const { width, height } = screen;
  if ((input.value === "landscape") === width > height) return;
  screen.width = height;
  screen.height = width;
}

function foldTo(envelope: unknown): DuoPose | undefined {
  const { input } = envelope as { input?: { kind?: string; value?: string } };
  if (input?.kind !== "fold") return undefined;
  return input.value === "open" ? "open" : "folded";
}

/**
 * Behind the home screen the helper keeps picturing the screen it last saw the app on, so after a
 * fold its frame of the dark one is dropped and `simctl` pictures the lit one instead.
 */
function framesOfScreen(
  frames: XCTestFrameSource | undefined,
  folded: () => DuoPose | undefined,
): XCTestFrameSource | undefined {
  if (!frames) return undefined;
  return async (signal) => {
    const bytes = await frames(signal);
    const wanted = folded();
    if (!bytes || !wanted) return bytes;
    return duoPoseOf(pngViewport(bytes)) === wanted ? bytes : undefined;
  };
}

/** Composes the host-owned iOS build, simulator, capture and target-scoped input seams. */
export async function launchSystemIosPreview(input: SystemIosPreviewSelection) {
  const platform = input.platform ?? process.platform;
  if (platform !== "darwin") throw new Error("NATIVE_IOS_UNSUPPORTED_HOST");
  const options = { ...input, env: Object.freeze({ ...input.env }) };
  assertAllowed(options, options.signal);

  const controller = new AbortController();
  const buildController = new AbortController();
  // After startup, cleanup is ordered explicitly: input helper before simulator/app.
  let buildPending = true;
  const cancelBuild = () => {
    if (buildPending) buildController.abort();
  };
  controller.signal.addEventListener("abort", cancelBuild);
  let stop!: () => Promise<void>;
  const abort = () => {
    controller.abort();
    void stop?.().catch(() => {});
  };
  const signal = controller.signal;
  const timeoutMs = options.timeoutMs ?? 120_000;
  const processOwner =
    options.processOwner ??
    createSystemIosPreviewProcessOwner({
      cwd: options.projectRoot,
      env: options.env,
      platform,
      onBuildOutput: options.onBuildOutput,
      observations: options.observations,
    });
  const watch = options.simulatorPlatform === "watchos";
  const reportStep = (event: Parameters<NativeLaunchObservations["step"]>[0]) =>
    options.observations?.step(event);
  const reportConsoleAvailability = () => {
    if (watch)
      options.observations?.runtimeState({
        state: "unavailable",
        code: "NATIVE_CONSOLE_UNAVAILABLE",
      });
  };
  const target = await createSelectedAppleTarget(options, platform, timeoutMs);
  let heldLease: IosSimulatorLease | undefined;
  let consoleSource: Awaited<ReturnType<typeof launchIosAppConsole>>["source"];
  let releasedLease = false;
  let adapterSession:
    | Awaited<ReturnType<ReturnType<typeof createIosPreviewAdapter>["start"]>>
    | undefined;
  const operations = new Set<Promise<unknown>>();
  interface BridgeOwner {
    pending: Promise<IosTargetInputBridge>;
    dispose(): Promise<void>;
    unlisten(): void;
  }
  const bridges = new Map<NativeInteractionSession, BridgeOwner>();
  let stopping: Promise<void> | undefined;
  let preparedInput: PreparedIosInput | undefined;
  let liveTouch: ReturnType<typeof createLiveTouchRouter> | undefined;
  const releaseLease = async () => {
    if (releasedLease || !heldLease) return;
    await heldLease.release();
    releasedLease = true;
  };
  stop = async (): Promise<void> => {
    if (stopping) return stopping;
    liveTouch?.stop();
    controller.abort();
    options.signal.removeEventListener("abort", abort);
    preparedInput?.signal?.removeEventListener("abort", abort);
    stopping = (async () => {
      await Promise.allSettled(operations);
      const results = await Promise.allSettled(
        [...bridges.values()].map((bridge) => bridge.dispose()),
      );
      results.push(
        ...(await Promise.allSettled([
          Promise.resolve().then(() => preparedInput?.stop()),
          Promise.resolve().then(() =>
            adapterSession
              ? options.inputBridge.dispose?.({
                  simulatorId: target.simulatorId,
                  projectRoot: options.projectRoot,
                  bundleId: adapterSession.bundleId,
                })
              : undefined,
          ),
        ])),
      );
      results.push(
        ...(await Promise.allSettled([Promise.resolve().then(() => consoleSource?.stop())])),
      );
      results.push(
        ...(await Promise.allSettled([adapterSession ? adapterSession.stop() : releaseLease()])),
      );
      controller.signal.removeEventListener("abort", cancelBuild);
      results.push(...(await Promise.allSettled([target.dispose()])));
      const failed = results.find(
        (result): result is PromiseRejectedResult => result.status === "rejected",
      );
      if (failed) throw failed.reason;
    })().finally(() => {
      stopping = undefined;
    });
    return stopping;
  };
  const tracked = async <T>(operation: () => Promise<T>): Promise<T> => {
    assertAllowed(options, signal);
    if (operations.size >= 4) throw new Error("NATIVE_PREVIEW_BUSY");
    const pending = operation();
    operations.add(pending);
    try {
      const result = await pending;
      assertAllowed(options, signal);
      return result;
    } finally {
      operations.delete(pending);
    }
  };
  try {
    options.signal.addEventListener("abort", abort, { once: true });
    if (options.signal.aborted) abort();
    assertAllowed(options, signal);
    const simulatorId = target.simulatorId;
    options.phase?.("booting");
    reportStep({ step: "boot", phase: "started" });
    heldLease = await target.owner.acquire(simulatorId, { signal, timeoutMs });
    reportStep({ step: "boot", phase: "succeeded" });
    assertAllowed(options, signal);
    // Before the app is installed and launched: taking control closes running apps.
    const control = directControl(options);
    if (control) await control.take(simulatorId, signal);
    assertAllowed(options, signal);
    let consumed = false;
    const simulatorOwner: IosSimulatorOwner = {
      acquire: async (targetSimulatorId, acquireOptions) => {
        if (
          consumed ||
          targetSimulatorId !== target.simulatorId ||
          !heldLease ||
          acquireOptions.signal.aborted
        )
          throw new Error("NATIVE_TARGET_DENIED");
        consumed = true;
        const lease = heldLease;
        return {
          ...lease,
          install: async (appPath, operation) => {
            options.observations?.step({ step: "install", phase: "started" });
            const result = await lease.install(appPath, operation);
            options.observations?.step({
              step: "install",
              phase: result.exitCode ? "failed" : "succeeded",
            });
            return result;
          },
          launch: async (bundleId, operation) => {
            options.observations?.step({ step: "launch", phase: "started" });
            const captured =
              options.observations && !watch
                ? await launchIosAppConsole({
                    simulatorId,
                    bundleId,
                    cwd: options.projectRoot,
                    env: options.env,
                    signal: AbortSignal.any([signal, operation.signal]),
                    authorize: options.authorize,
                    verifyTarget: target.verifyOwnedTarget.bind(target),
                    observations: options.observations,
                    fallback: () => lease.launch(bundleId, operation),
                  })
                : undefined;
            if (captured) consoleSource = captured.source;
            const result = captured?.result ?? (await lease.launch(bundleId, operation));
            options.observations?.step({
              step: "launch",
              phase: result.exitCode ? "failed" : "succeeded",
            });
            return result;
          },
        };
      },
    };
    const pathGateway: IosPreviewPathGateway = {
      ...options.pathGateway,
      resolveArtifactLocation: async (root, appPath) => {
        const resolved = await resolveNativeArtifactLocation(root, appPath);
        return options.pathGateway.resolveArtifactLocation(root, resolved);
      },
    };
    const adapter = createIosPreviewAdapter(processOwner, simulatorOwner, pathGateway, {
      platform,
    });
    adapterSession = await adapter.start({
      projectRoot: options.projectRoot,
      target: options.target,
      scheme: options.scheme,
      simulatorId,
      artifactRoot: options.artifactRoot,
      bundleJavaScript: options.bundleJavaScript,
      simulatorPlatform: options.simulatorPlatform,
      carPlay: Boolean(options.carPlay),
      signal: buildController.signal,
      timeoutMs,
      phase: options.phase,
    });
    reportConsoleAvailability();
    if (options.developmentServerUrl) {
      assertAllowed(options, signal);
      if (!(await target.verifyOwnedTarget(signal))) throw new Error("NATIVE_TARGET_DENIED");
      await openDevelopmentServer(options, simulatorId, signal);
    }
    buildPending = false;
    assertAllowed(options, signal);
    const inputFactory = await selectScreenInput(options, simulatorId, signal);
    const captureOperations = await (
      options.captureOperationsFactory ?? createSystemIosCaptureOperations
    )({
      scratchRoot: options.scratchRoot,
      env: options.env,
      platform,
      external: Boolean(options.carPlay),
    });
    reportStep({ step: "first-frame", phase: "started" });
    const initial = await captureOperations.screenshot(simulatorId, {
      signal,
      timeoutMs: Math.min(timeoutMs, 120_000),
    });
    assertAllowed(options, signal);
    if (initial.exitCode !== 0) throw new Error("NATIVE_FRAME_INVALID");
    const viewport = pngViewport(initial.bytes);
    reportStep({ step: "first-frame", phase: "succeeded" });
    // Rotated in place: every later viewer reads the screen as it is now, even through a copy.
    const screen = { ...viewport };
    const inputTarget: IosInputTarget = {
      ...(watch ? { platform: "watchos" as const } : {}),
      simulatorId,
      projectRoot: options.projectRoot,
      bundleId: adapterSession.bundleId,
      viewport,
      verifyTarget: (verificationSignal) => target.verifyOwnedTarget(verificationSignal),
      signal,
      authorize: () => options.authorize() && !signal.aborted,
    };
    preparedInput = await prepareSelectedInput(options, inputTarget);
    preparedInput?.signal?.addEventListener("abort", abort, { once: true });
    if (preparedInput?.signal?.aborted) abort();
    assertAllowed(options, signal);
    let preparingReplacement: Promise<void> | undefined;
    const inputTargetHandle = () => ({
      ...(watch ? { platform: "watchos" as const } : {}),
      simulatorId,
      projectRoot: options.projectRoot,
      bundleId: adapterSession!.bundleId,
      viewport,
    });
    /**
     * A viewer whose action was still running when it disconnected terminates
     * the old helper. Re-preparing the same target-scoped helper attaches to the
     * running app again; it never launches, builds or consumes a new app lease.
     */
    const ensureInputPrepared = async (): Promise<void> => {
      // A CarPlay screen has its own input and no helper to re-attach.
      if (options.carPlay || !options.inputBridge.isPrepared) return;
      const handle = inputTargetHandle();
      if (options.inputBridge.isPrepared(handle)) return;
      if (!preparingReplacement) {
        preparingReplacement = (async () => {
          assertAllowed(options, signal);
          const replacement = await prepareSelectedInput(options, {
            ...inputTarget,
            ...handle,
            verifyTarget: (verificationSignal) => target.verifyOwnedTarget(verificationSignal),
            signal,
            authorize: () => options.authorize() && !signal.aborted,
          });
          if (!replacement) throw new Error("IOS_XCTEST_HELPER_UNAVAILABLE");
          if (signal.aborted || !options.authorize()) {
            await replacement.stop().catch(() => undefined);
            throw new Error("NATIVE_TARGET_DENIED");
          }
          preparedInput = replacement;
          preparedInput.signal?.addEventListener("abort", abort, { once: true });
          if (preparedInput.signal?.aborted) abort();
        })().finally(() => {
          preparingReplacement = undefined;
        });
      }
      await preparingReplacement;
      assertAllowed(options, signal);
      const handleNow = inputTargetHandle();
      if (options.inputBridge.isPrepared(handleNow) === false)
        throw new Error("IOS_XCTEST_HELPER_UNAVAILABLE");
    };
    const foldable = isDuo(options.deviceType);
    /** The screen last asked for by a fold; undefined until someone folds. */
    let foldedTo: DuoPose | undefined;
    let controlCheckedAt = Date.now();
    let takingBack: Promise<void> | undefined;
    /** Device Hub can take the input while a preview is open: take it back and reopen the app. */
    const keepControl = async (): Promise<void> => {
      if (!control || (!takingBack && Date.now() - controlCheckedAt < CONTROL_CHECK_MS)) return;
      takingBack ??= (async () => {
        if (!(await control.take(simulatorId, signal))) return;
        // The restart ended the app and every input connection to the old daemon.
        await Promise.allSettled([...bridges.values()].map((bridge) => bridge.dispose()));
        const operation = { signal, timeoutMs: Math.min(timeoutMs, 60_000) };
        const launched = await heldLease!.launch(adapterSession!.bundleId, operation);
        if (launched.exitCode !== 0) throw new Error("NATIVE_PREVIEW_FAILED");
        if (options.developmentServerUrl) await openDevelopmentServer(options, simulatorId, signal);
      })().finally(() => {
        controlCheckedAt = Date.now();
        takingBack = undefined;
      });
      await takingBack;
    };
    const getBridge = async (session: NativeInteractionSession) => {
      const existing = bridges.get(session);
      if (existing) return existing.pending;
      session.assertAuthorized("input");
      if (bridges.size >= 8) throw new Error("NATIVE_PREVIEW_BUSY");
      const bridgeSignal = AbortSignal.any([signal, session.signal]);
      const startInput = () =>
        inputFactory.start({
          ...inputTargetHandle(),
          ...(foldable ? { foldable } : {}),
          orientedViewport: { ...screen },
          currentViewport: () => ({ ...screen }),
          verifyTarget: (verificationSignal) => target.verifyOwnedTarget(verificationSignal),
          session,
          signal: bridgeSignal,
          authorize: () => options.authorize() && !bridgeSignal.aborted,
        });
      const pending = (async () => {
        await ensureInputPrepared();
        try {
          return await startInput();
        } catch (error) {
          // A concurrent revocation may have retired the helper between the
          // readiness check and start. Reattach to the same app once.
          if (
            bridgeSignal.aborted ||
            signal.aborted ||
            !options.authorize() ||
            options.carPlay ||
            !options.inputBridge.isPrepared ||
            options.inputBridge.isPrepared(inputTargetHandle())
          )
            throw error;
          await ensureInputPrepared();
          return startInput();
        }
      })();
      let disposal: Promise<void> | undefined;
      const owner: BridgeOwner = {
        pending,
        unlisten: () => session.signal.removeEventListener("abort", revoked),
        dispose: () =>
          (disposal ??= (async () => {
            // Factory rejection means it owns its failed startup cleanup.
            const bridge = await pending.catch(() => undefined);
            await bridge?.stop();
            owner.unlisten();
            if (bridges.get(session) === owner) bridges.delete(session);
          })().finally(() => {
            disposal = undefined;
          })),
      };
      const revoked = () => {
        void owner.dispose().catch(() => {});
      };
      bridges.set(session, owner);
      session.signal.addEventListener("abort", revoked, { once: true });
      try {
        const created = await pending;
        if (bridgeSignal.aborted) {
          await owner.dispose();
          throw new Error("NATIVE_SESSION_STALE");
        }
        return created;
      } catch (error) {
        await owner.dispose();
        throw error;
      }
    };
    watchForShutdown(target, signal, abort);
    return {
      viewport: screen,
      leaseSignal: signal,
      capture: ({ session, request }: Parameters<NativePreviewResolvedTarget["capture"]>[0]) =>
        tracked(async () => {
          const capture = createIosCaptureAdapter({
            target: {
              simulatorId,
              verifyOwnedTarget: async (captureSignal) =>
                !signal.aborted &&
                options.authorize() &&
                (await target.verifyOwnedTarget(captureSignal)),
            },
            operations: preferHelperFrames(
              captureOperations,
              simulatorId,
              framesOfScreen(preparedInput?.frames, () => foldedTo),
            ),
            session,
            // A project's build deadline must not become a per-frame deadline.
            timeoutMs: Math.min(timeoutMs, 10_000),
            platform,
          });
          const frame = await capture.captureFrame(request);
          screen.width = frame.width;
          screen.height = frame.height;
          return frame;
        }),
      describe: ({
        session,
      }: Parameters<NonNullable<NativePreviewResolvedTarget["describe"]>>[0]) =>
        tracked(async () => {
          const source = preparedInput?.elements;
          if (!source) throw new Error("IOS_XCTEST_ELEMENTS_UNAVAILABLE");
          session.assertAuthorized("frame");
          const owned = async () =>
            !signal.aborted && options.authorize() && (await target.verifyOwnedTarget(signal));
          if (!(await owned())) throw new Error("NATIVE_TARGET_DENIED");
          const helper = await source(session.signal);
          session.assertAuthorized("frame");
          if (!(await owned())) throw new Error("NATIVE_TARGET_DENIED");
          return iosSnapshot(helper, { width: screen.width, height: screen.height });
        }),
      input: ({
        session,
        envelope,
      }: Parameters<NonNullable<NativePreviewResolvedTarget["input"]>>[0]) =>
        tracked(async () => {
          session.assertAuthorized("input");
          if (startsGesture(envelope)) await keepControl();
          // iPhone and iPad pointers move live when the touch helper is ready; everything else,
          // and any case it cannot take, goes through XCTest as before.
          if (!options.serveSim && usesLiveTouch({ ...options, watch })) {
            liveTouch ??= createLiveTouchRouter({
              simulatorId,
              cacheRoot: path.join(options.scratchRoot, "live-touch"),
              environment: options.env,
              signal,
              screen: () => ({ width: screen.width, height: screen.height }),
            });
            const raw = (envelope as { input?: unknown }).input;
            if (liveTouch.handle(raw, () => session.sendInput(envelope) as never)) {
              session.assertAuthorized("input");
              return;
            }
          }
          const bridge = await getBridge(session);
          session.assertAuthorized("input");
          await bridge.sendInput(envelope);
          foldedTo = foldTo(envelope) ?? foldedTo;
          // A car screen never turns.
          if (!options.carPlay) rotate(screen, envelope);
          session.assertAuthorized("input");
        }),
      ...(options.serveSim
        ? {
            liveVideo: offersLiveVideo({
              deviceType: options.deviceType,
              carPlay: Boolean(options.carPlay),
            }),
            // A turned screen keeps the panel's own frame shape.
            scaledVideo: true,
            startEncodedVideo: async ({
              session,
              signal: videoSignal,
              deliver,
              quality,
            }: Parameters<NonNullable<NativePreviewResolvedTarget["startEncodedVideo"]>>[0]) => {
              assertAllowed(options, signal);
              session.assertAuthorized("frame");
              if (!(await target.verifyOwnedTarget(videoSignal)))
                throw new Error("NATIVE_TARGET_DENIED");
              return options.serveSim!.startVideo({
                simulatorId,
                screen: options.carPlay ? "carplay" : "device",
                viewport: { ...screen },
                // A watch screen is small; the route's limit is far more than it needs.
                ...(watch
                  ? {
                      maxBitrate: Math.min(quality?.maxBitrate ?? Infinity, WATCH_MAX_BITRATE),
                    }
                  : quality
                    ? { maxBitrate: quality.maxBitrate }
                    : {}),
                signal: AbortSignal.any([signal, videoSignal, session.signal]),
                deliver: async (unit, producerSignal) => {
                  assertAllowed(options, signal);
                  session.assertAuthorized("frame");
                  await deliver(unit, producerSignal);
                },
              });
            },
          }
        : {}),
      stop,
    };
  } catch (error) {
    await stop();
    throw error;
  }
}

/**
 * Ends a preview whose Simulator was shut down or deleted from outside Amble, which otherwise
 * stays listed as running. Two readings in a row, so a restart in progress is left alone.
 */
function watchForShutdown(
  // A watch target has no shutdown reading of its own.
  target: { simulatorId: string } & Pick<IosSystemSimulatorTarget, "isShutDown">,
  signal: AbortSignal,
  end: () => void,
): void {
  if (!target.isShutDown || signal.aborted) return;
  let seen = 0;
  let checking = false;
  const timer = setInterval(() => {
    if (checking) return;
    checking = true;
    void target.isShutDown!(signal)
      .then((gone) => {
        seen = gone ? seen + 1 : 0;
        if (seen >= 2 && !signal.aborted) end();
        return undefined;
      })
      .catch(() => undefined)
      .finally(() => {
        checking = false;
      });
  }, SHUTDOWN_CHECK_MS);
  timer.unref?.();
  signal.addEventListener("abort", () => clearInterval(timer), { once: true });
}

const WATCH_MAX_BITRATE = 1_500_000;

/**
 * Live video is offered only where video and input have been seen to work. An iPhone Duo's two
 * screens are not followed yet, so it keeps screenshots; its CarPlay screen is its own display.
 */
export function offersLiveVideo(preview: { deviceType: string; carPlay: boolean }): boolean {
  return preview.carPlay || !isDuo(preview.deviceType);
}

/**
 * The live-touch helper addresses one touch target, the one single-screen iPhones and iPads use.
 * A watch, a car screen and iPhone Duo (whose screens have their own targets) never take it.
 */
export function usesLiveTouch(preview: {
  deviceType: string;
  carPlay?: unknown;
  watch: boolean;
}): boolean {
  return !preview.carPlay && !preview.watch && !isDuo(preview.deviceType);
}
