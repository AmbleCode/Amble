import {
  NativePreviewDiagnosticCodeSchema,
  type NativePreviewDiagnosticCode,
  type NativeBuildDiagnostics,
  type NativePreviewUpdateMode,
  type NativeRuntimeConsole,
  type NativeBuildTimeline,
} from "@getpaseo/protocol/native-preview-control";
import { createNativeBuildTimeline, type NativeBuildStepEvent } from "./build-timeline.js";
import type { NativeChangeBatch } from "./change-classification.js";
import { createAppIdleLifecycle } from "../../preview-lifecycle/app-idle/index.js";
import { previewIdleTimeoutMs, type PreviewIdleSettings } from "@getpaseo/protocol/preview-idle";

/** One native preview owned by an existing workspace; no workspace/process registry. */
export type NativePreviewPhase =
  | "preparing"
  | "downloading"
  | "building"
  | "booting"
  | "installing"
  | "launching"
  | "launched"
  | "stopped"
  | "failed";

const diagnosticCodes = new Set<string>(NativePreviewDiagnosticCodeSchema.options);

export interface NativePreviewLifecycleState {
  readonly projectId: string;
  readonly workspaceId: string;
  readonly targetId: string | null;
  readonly revision: number;
  readonly phase: NativePreviewPhase;
  readonly code?: NativePreviewDiagnosticCode;
  readonly idleDeadlineAt?: number;
  readonly idleStopped?: boolean;
  readonly buildDiagnostics?: NativeBuildDiagnostics;
  readonly runtimeConsole?: NativeRuntimeConsole;
  readonly buildTimeline?: NativeBuildTimeline;
}

export interface NativePreviewOwnedLaunch {
  /** Must await release of the exact build, simulator and streams; retry safe. */
  stop(): Promise<void>;
  leaseSignal?: AbortSignal;
  restartPackager?(signal: AbortSignal): Promise<void>;
  applyChanges?(
    batch: NativeChangeBatch,
    signal: AbortSignal,
  ): Promise<{ outcome: "reloaded" | "restart-required" | "preparation-required" }>;
  reload?(mode: "hot-reload" | "hot-restart", signal: AbortSignal): Promise<void>;
}

export interface NativePreviewLaunchOptions {
  updateMode?: NativePreviewUpdateMode;
  includeFlutter?: boolean;
  changes?: NativeChangeBatch;
}

export interface NativePreviewLifecycleDependencies {
  projectId: string;
  workspaceId: string;
  /** Existing workspace/session owner aborts this on revocation, removal or shutdown. */
  leaseSignal: AbortSignal;
  /** Live approved-project authority supplied by the existing workspace/session owner. */
  authorize(): boolean;
  inactivityRoute?(): "local" | "relay" | "unknown";
  idleSettings?(): PreviewIdleSettings;
  previousBuildTimeline?: NativeBuildTimeline;
  /** Host resource identity; never supplied by a remote request. */
  attemptPrefix?: string;
  settled?(): void;
  launch(input: {
    targetId: string;
    signal: AbortSignal;
    updateMode?: NativePreviewUpdateMode;
    includeFlutter?: boolean;
    changes?: NativeChangeBatch;
    buildDiagnostics(snapshot: NativeBuildDiagnostics): void;
    runtimeConsole(snapshot: NativeRuntimeConsole): void;
    buildStep(event: NativeBuildStepEvent): void;
    phase(value: Exclude<NativePreviewPhase, "launched" | "stopped" | "failed">): void;
  }): Promise<NativePreviewOwnedLaunch>;
}

export class NativePreviewLifecycleError extends Error {
  constructor(
    readonly code:
      | "NATIVE_TARGET_DENIED"
      | "NATIVE_SESSION_STALE"
      | "NATIVE_PREVIEW_CLEANUP_FAILED"
      | "NATIVE_PREVIEW_FAILED"
      | "NATIVE_PREVIEW_BUSY",
  ) {
    super(code);
    this.name = "NativePreviewLifecycleError";
  }
}

const idPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/u;
const progress = new Set<NativePreviewPhase>([
  "preparing",
  "downloading",
  "building",
  "booting",
  "installing",
  "launching",
]);

function diagnosticCode(error: unknown): NativePreviewDiagnosticCode {
  if (error && typeof error === "object") {
    const candidate = (error as { code?: unknown }).code;
    const message = error instanceof Error ? error.message : undefined;
    for (const value of [candidate, message]) {
      if (typeof value === "string" && diagnosticCodes.has(value))
        return value as NativePreviewDiagnosticCode;
    }
  }
  return "NATIVE_PREVIEW_FAILED";
}

export function createNativePreviewLifecycle(deps: NativePreviewLifecycleDependencies) {
  const { projectId, workspaceId, leaseSignal } = deps;
  if (!idPattern.test(projectId) || !idPattern.test(workspaceId))
    throw new NativePreviewLifecycleError("NATIVE_TARGET_DENIED");
  const authorize = deps.authorize.bind(deps);
  const launch = deps.launch.bind(deps);
  const attemptPrefix = deps.attemptPrefix ?? "launch";
  if (!/^[A-Za-z0-9_.:-]{1,80}$/u.test(attemptPrefix))
    throw new NativePreviewLifecycleError("NATIVE_TARGET_DENIED");
  const listeners = new Set<(state: NativePreviewLifecycleState) => void>();
  let state: NativePreviewLifecycleState = Object.freeze({
    projectId,
    workspaceId,
    targetId: null,
    revision: 0,
    phase: "stopped",
  });
  let disposed = false;
  let controller: AbortController | undefined;
  let pending: Promise<void> | undefined;
  let owned: NativePreviewOwnedLaunch | undefined;
  let releasing: Promise<void> | undefined;
  let revision = 0;
  let requests = 0;
  let idle: ReturnType<typeof createAppIdleLifecycle> | undefined;
  let confirmedRoute: "local" | "relay" | undefined;
  let updateSequence = 0;

  const allowed = () => {
    try {
      return !disposed && !leaseSignal.aborted && authorize();
    } catch {
      return false;
    }
  };
  const publish = (next: NativePreviewLifecycleState) => {
    const buildDiagnostics = next.revision === state.revision ? state.buildDiagnostics : undefined;
    const runtimeConsole = next.revision === state.revision ? state.runtimeConsole : undefined;
    state = Object.freeze({
      ...(buildDiagnostics ? { buildDiagnostics } : {}),
      ...(runtimeConsole ? { runtimeConsole } : {}),
      ...next,
      buildTimeline: timeline.snapshot(),
    });
    for (const listener of listeners) {
      try {
        listener(state);
      } catch {
        /* Observers cannot interrupt resource disposal. */
      }
    }
  };
  const timeline = createNativeBuildTimeline({
    signal: leaseSignal,
    authorize: allowed,
    previous: deps.previousBuildTimeline?.current ?? deps.previousBuildTimeline?.previous,
    changed(buildTimeline) {
      if (allowed()) publish({ ...state, buildTimeline });
    },
  });
  const reconcileIdle = (): boolean => {
    if (!allowed() || state.phase !== "launched" || !idle) return false;
    const route = deps.inactivityRoute?.() ?? "unknown";
    if (route !== "unknown") confirmedRoute = route;
    const timeoutMs = previewIdleTimeoutMs(confirmedRoute ?? null, deps.idleSettings?.());
    const accepted =
      timeoutMs === null
        ? idle.setEnabled(false)
        : idle.setTimeoutMs(timeoutMs) && idle.setEnabled(true);
    if (accepted && state.idleDeadlineAt !== idle.snapshot()?.deadlineAt) {
      const { idleDeadlineAt: _deadline, ...rest } = state;
      publish({
        ...rest,
        ...(idle.snapshot() ? { idleDeadlineAt: idle.snapshot()!.deadlineAt } : {}),
      });
    }
    return accepted;
  };
  const release = (): Promise<void> => {
    if (releasing) return releasing;
    const resource = owned;
    if (!resource) return Promise.resolve();
    releasing = Promise.resolve()
      .then(() => resource.stop())
      .then(
        () => {
          if (owned === resource) owned = undefined;
          return undefined;
        },
        () => {
          throw new NativePreviewLifecycleError("NATIVE_PREVIEW_CLEANUP_FAILED");
        },
      )
      .finally(() => {
        releasing = undefined;
        deps.settled?.();
      });
    return releasing;
  };
  const invalidate = () => {
    timeline.finish("cancelled");
    revision += 1;
    controller?.abort();
    return revision;
  };
  const settle = async () => {
    await pending?.catch(() => {});
    await release();
  };
  /** Previews that would not shut down cleanly before a newer one was started. */
  const leftovers = new Set<{ stop(): Promise<void> }>();
  const retryLeftovers = () => {
    for (const leftover of leftovers)
      void leftover.stop().then(
        () => leftovers.delete(leftover),
        () => undefined,
      );
  };
  // A preview that will not shut down must not stop the next one: each launch creates its own
  // Simulator. An explicit Stop still reports the failure.
  const clearForStart = async () => {
    try {
      await settle();
    } catch {
      if (owned) leftovers.add(owned);
      owned = undefined;
    }
  };
  const execute = async (
    targetId: string,
    current: number,
    signal: AbortSignal,
    options: NativePreviewLaunchOptions,
  ) => {
    try {
      if (current !== revision || signal.aborted || !allowed())
        throw new NativePreviewLifecycleError("NATIVE_SESSION_STALE");
      const resource = await launch({
        targetId,
        signal,
        ...options,
        buildDiagnostics(snapshot) {
          if (current !== revision || signal.aborted || !allowed()) return;
          publish({ ...state, buildDiagnostics: snapshot });
        },
        runtimeConsole(snapshot) {
          if (current !== revision || signal.aborted || !allowed()) return;
          publish({ ...state, runtimeConsole: snapshot });
        },
        buildStep(event) {
          if (current !== revision || signal.aborted || !allowed()) return;
          timeline.step(event);
        },
        phase(value) {
          if (current !== revision || signal.aborted || !allowed() || !progress.has(value)) return;
          publish({ projectId, workspaceId, targetId, revision: current, phase: value });
        },
      });
      // Keep the disposer before checking staleness, so a late completion cannot leak.
      const runtimeAborted = () => {
        if (current !== revision || signal.aborted || !allowed()) return;
        timeline.finish("failed");
        controller?.abort();
        idle?.dispose();
        idle = undefined;
        publish({ ...state, phase: "failed", code: "NATIVE_PREVIEW_FAILED" });
        void release().catch(() => {
          if (current === revision)
            publish({ ...state, phase: "failed", code: "NATIVE_PREVIEW_CLEANUP_FAILED" });
        });
      };
      owned = {
        restartPackager: resource.restartPackager?.bind(resource),
        applyChanges: resource.applyChanges?.bind(resource),
        reload: resource.reload?.bind(resource),
        async stop() {
          resource.leaseSignal?.removeEventListener("abort", runtimeAborted);
          await resource.stop();
        },
      };
      if (current !== revision || signal.aborted || !allowed() || resource.leaseSignal?.aborted) {
        await release();
        throw new NativePreviewLifecycleError("NATIVE_SESSION_STALE");
      }
      resource.leaseSignal?.addEventListener("abort", runtimeAborted, { once: true });
      timeline.finish("succeeded");
      publish({ projectId, workspaceId, targetId, revision: current, phase: "launched" });
      idle?.dispose();
      confirmedRoute = undefined;
      idle = createAppIdleLifecycle({
        enabled: false,
        canStop: () =>
          current === revision && allowed() && state.phase === "launched" && reconcileIdle(),
        now: Date.now,
        schedule(callback, delayMs) {
          const timer = setTimeout(callback, delayMs);
          timer.unref();
          return () => clearTimeout(timer);
        },
        stop: () => stop("idle"),
        changed(value) {
          if (current === revision && state.phase === "launched")
            publish({ ...state, idleDeadlineAt: value.deadlineAt });
        },
      });
      reconcileIdle();
    } catch (error) {
      const cleanupFailed =
        error instanceof NativePreviewLifecycleError &&
        error.code === "NATIVE_PREVIEW_CLEANUP_FAILED";
      if (current === revision) {
        timeline.finish(signal.aborted ? "cancelled" : "failed");
        publish({
          projectId,
          workspaceId,
          targetId,
          revision: current,
          phase: "failed",
          code: cleanupFailed ? "NATIVE_PREVIEW_CLEANUP_FAILED" : diagnosticCode(error),
        });
      }
      if (error instanceof NativePreviewLifecycleError) throw error;
      throw new NativePreviewLifecycleError("NATIVE_PREVIEW_FAILED");
    }
  };

  const stop = async (reason: "manual" | "idle" = "manual") => {
    const current = invalidate();
    idle?.dispose();
    idle = undefined;
    try {
      await settle();
      if (current === revision)
        publish({
          projectId,
          workspaceId,
          targetId: state.targetId,
          revision: current,
          phase: "stopped",
          ...(state.runtimeConsole
            ? {
                runtimeConsole: {
                  ...state.runtimeConsole,
                  state: "ended" as const,
                  code: "NATIVE_CONSOLE_CLOSED" as const,
                },
              }
            : {}),
          ...(reason === "idle" ? { idleStopped: true } : {}),
        });
    } catch {
      if (current === revision)
        publish({
          projectId,
          workspaceId,
          targetId: state.targetId,
          revision: current,
          phase: "failed",
          code: "NATIVE_PREVIEW_CLEANUP_FAILED",
        });
      throw new NativePreviewLifecycleError("NATIVE_PREVIEW_CLEANUP_FAILED");
    }
  };

  const revoke = () => {
    void stop().catch(() => {
      /* Retain failed cleanup for dispose/retry. */
    });
  };
  leaseSignal.addEventListener("abort", revoke, { once: true });
  if (leaseSignal.aborted) revoke();

  return {
    snapshot: () => state,
    hasPendingSourceWork: () =>
      Boolean(
        pending || releasing || (owned && (state.phase === "failed" || state.phase === "stopped")),
      ),
    onChanged(listener: (value: NativePreviewLifecycleState) => void) {
      if (disposed || listeners.size >= 32)
        throw new NativePreviewLifecycleError("NATIVE_SESSION_STALE");
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async start(
      targetId: string,
      options: NativePreviewLaunchOptions = {},
    ): Promise<NativePreviewLifecycleState> {
      if (!allowed()) throw new NativePreviewLifecycleError("NATIVE_TARGET_DENIED");
      if (!idPattern.test(targetId)) throw new NativePreviewLifecycleError("NATIVE_TARGET_DENIED");
      if (requests >= 16) throw new NativePreviewLifecycleError("NATIVE_PREVIEW_BUSY");
      requests += 1;
      idle?.dispose();
      idle = undefined;
      const current = invalidate();
      try {
        await clearForStart();
        if (current !== revision || !allowed())
          throw new NativePreviewLifecycleError("NATIVE_SESSION_STALE");
        controller = new AbortController();
        timeline.begin(`${attemptPrefix}:${current}`, { targetId, revision: current });
        publish({ projectId, workspaceId, targetId, revision: current, phase: "preparing" });
        const signal = controller.signal;
        const operation = Promise.resolve().then(() => execute(targetId, current, signal, options));
        pending = operation;
        try {
          await operation;
        } finally {
          if (pending === operation) pending = undefined;
        }
        return state;
      } finally {
        requests -= 1;
      }
    },
    async restartPackager(signal: AbortSignal): Promise<void> {
      const current = revision;
      const resource = owned;
      if (
        !allowed() ||
        signal.aborted ||
        state.phase !== "launched" ||
        !resource?.restartPackager ||
        !controller
      )
        throw new NativePreviewLifecycleError("NATIVE_TARGET_DENIED");
      try {
        timeline.begin(`${attemptPrefix}:${current}:packager:${++updateSequence}`, {
          targetId: state.targetId ?? undefined,
          revision: current,
        });
        timeline.step({ step: "packager", phase: "started" });
        await resource.restartPackager(AbortSignal.any([signal, controller.signal]));
        if (current !== revision || !allowed() || signal.aborted)
          throw new NativePreviewLifecycleError("NATIVE_SESSION_STALE");
        timeline.step({ step: "packager", phase: "succeeded" });
        timeline.finish("succeeded");
      } catch (error) {
        if (current === revision && owned === resource) timeline.finish("failed");
        if (current === revision && allowed() && !signal.aborted)
          publish({ ...state, phase: "failed", code: diagnosticCode(error) });
        throw error;
      }
    },
    async applyChanges(batch: NativeChangeBatch, signal: AbortSignal) {
      if (
        !allowed() ||
        signal.aborted ||
        state.phase !== "launched" ||
        !owned?.applyChanges ||
        !controller
      )
        return { outcome: "restart-required" as const };
      const current = revision;
      const resource = owned;
      timeline.begin(`${attemptPrefix}:${current}:update:${++updateSequence}`, {
        targetId: state.targetId ?? undefined,
        revision: current,
      });
      try {
        const result = await resource.applyChanges!(
          batch,
          AbortSignal.any([signal, controller.signal]),
        );
        if (!allowed() || signal.aborted || current !== revision || owned !== resource)
          throw new NativePreviewLifecycleError("NATIVE_SESSION_STALE");
        timeline.finish(result.outcome === "reloaded" ? "succeeded" : "cancelled");
        return result;
      } catch (error) {
        if (current === revision && owned === resource) timeline.finish("failed");
        throw error;
      }
    },
    async reload(mode: "hot-reload" | "hot-restart", signal: AbortSignal) {
      if (
        !allowed() ||
        signal.aborted ||
        state.phase !== "launched" ||
        !owned?.reload ||
        !controller
      )
        throw new NativePreviewLifecycleError("NATIVE_TARGET_DENIED");
      const current = revision,
        resource = owned;
      timeline.begin(`${attemptPrefix}:${current}:reload:${++updateSequence}`, {
        targetId: state.targetId ?? undefined,
        revision: current,
      });
      timeline.step({ step: mode, phase: "started" });
      try {
        await resource.reload!(mode, AbortSignal.any([signal, controller.signal]));
        if (!allowed() || signal.aborted || current !== revision || owned !== resource)
          throw new NativePreviewLifecycleError("NATIVE_SESSION_STALE");
        timeline.step({ step: mode, phase: "succeeded" });
        timeline.finish("succeeded");
      } catch (error) {
        if (current === revision && owned === resource) timeline.finish("failed");
        throw error;
      }
    },
    stop,
    idleDeadline: () => {
      reconcileIdle();
      return state.phase === "launched" ? idle?.snapshot()?.deadlineAt : undefined;
    },
    reconcileIdle,
    activity() {
      if (!reconcileIdle()) return false;
      return idle?.activity() ?? false;
    },
    async dispose() {
      disposed = true;
      leaseSignal.removeEventListener("abort", revoke);
      listeners.clear();
      retryLeftovers();
      await stop();
      timeline.dispose();
    },
  };
}
