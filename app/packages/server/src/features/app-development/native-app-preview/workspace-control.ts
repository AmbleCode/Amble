import {
  NativePreviewControlRequestSchema,
  NativePreviewDeviceSchema,
  NativePreviewRequirementSchema,
  NativePreviewTargetSchema,
  NativeProjectSetupSchema,
  type NativeProjectSetup,
  type NativePreviewControlRequest,
  type NativePreviewControlResponse,
  type NativePreviewUpdateMode,
} from "@getpaseo/protocol/native-preview-control";
import type { NativeChangeBatch } from "./change-classification.js";
import type { NativePreviewDiagnosticLogger } from "./control-session.js";
import {
  createNativePreviewLifecycle,
  type NativePreviewLifecycleDependencies,
} from "./lifecycle.js";

type Result = NativePreviewControlResponse["payload"]["result"];
interface Inventory {
  targets: Array<{
    id: string;
    platform: "android" | "ios" | "watchos" | "wearos";
    viewOnly?: boolean;
    framework?: "flutter";
    label: string;
    variants: string[];
    schemes: string[];
    /** Internal project/scheme identity; omitted from public inventory. */
    buildSelectionKey?: string;
    simulators?: string[];
  }>;
  requirements: Array<{
    id: string;
    platform?: "android" | "ios" | "watchos" | "wearos";
    label: string;
    status: "ready" | "missing" | "unknown" | "unsupported";
    detail: string;
  }>;
  setupRequired: boolean;
  projectSetup?: NativeProjectSetup;
}
export interface NativeWorkspaceControlDependencies extends Omit<
  NativePreviewLifecycleDependencies,
  "launch"
> {
  inspect(options?: {
    includeWatchos?: boolean;
    includeWearos?: boolean;
    includeFlutter?: boolean;
  }): Promise<Inventory>;
  inspectDevices?(): Promise<{
    devices: Array<{ id: string; platform: "ios" | "android"; label: string }>;
  }>;
  launch(
    input: Parameters<NativePreviewLifecycleDependencies["launch"]>[0],
  ): ReturnType<NativePreviewLifecycleDependencies["launch"]>;
  watch?: (
    rebuild: (signal: AbortSignal, batch?: NativeChangeBatch) => Promise<void>,
    selection?: { targetId: string; updateMode?: NativePreviewUpdateMode },
  ) => { dispose(): Promise<void> };
  beforeUpdate?(signal: AbortSignal): Promise<void>;
  settled?(): void;
  setup?: {
    request(action: NativePreviewControlRequest["action"]): Promise<Result>;
    dispose(): Promise<void>;
  };
  projectSetup?: {
    busy(): boolean;
    request(action: NativePreviewControlRequest["action"]): Promise<Result>;
    dispose(): Promise<void>;
  };
  logger?: NativePreviewDiagnosticLogger;
}
const failure = (
  code:
    | "NATIVE_TARGET_DENIED"
    | "NATIVE_PREVIEW_FAILED"
    | "NATIVE_PREVIEW_CLEANUP_FAILED"
    | "NATIVE_PREVIEW_BUSY"
    | "NATIVE_PREVIEW_UNAVAILABLE",
): Result => ({ ok: false, code });

function visiblePlatform(
  platform: Inventory["requirements"][number]["platform"],
  watchos: boolean,
  wearos: boolean,
) {
  return (platform !== "watchos" || watchos) && (platform !== "wearos" || wearos);
}
function inspectionOptions(watchos: boolean, wearos: boolean, flutter: boolean) {
  return watchos || wearos || flutter
    ? {
        ...(watchos ? { includeWatchos: true } : {}),
        ...(wearos ? { includeWearos: true } : {}),
        ...(flutter ? { includeFlutter: true } : {}),
      }
    : undefined;
}
function validStartTarget(
  target: Inventory["targets"][number] | undefined,
  action: Extract<NativePreviewControlRequest["action"], { kind: "start" }>,
): target is Inventory["targets"][number] {
  if (!target || action.simulatorId) return false;
  return (
    (target.framework !== "flutter" || action.includeFlutter === true) &&
    visiblePlatform(
      target.platform,
      action.includeWatchos === true,
      action.includeWearos === true,
    ) &&
    (!action.variant || target.variants.includes(action.variant)) &&
    (!action.scheme || target.schemes.includes(action.scheme))
  );
}

export function createNativeWorkspaceControl(deps: NativeWorkspaceControlDependencies) {
  deps = {
    ...deps,
    inspect: deps.inspect.bind(deps),
    authorize: deps.authorize.bind(deps),
    launch: deps.launch.bind(deps),
  };
  const lifecycle = createNativePreviewLifecycle(deps);
  let inventory: Inventory | undefined;
  let inspectedWatchos = false;
  let inspectedWearos = false;
  let inspectedFlutter = false;
  let inspection: Promise<Inventory> | undefined;
  let disposed = false;
  let fullyDisposed = false;
  let disposal: Promise<void> | undefined;
  const hasAuthority = () => !disposed && !deps.leaseSignal.aborted && deps.authorize();
  let starts = 0;
  let selectingStarts = 0;
  let generation = 0;
  let watchedTarget: string | undefined;
  let watchedMode: NativePreviewUpdateMode | undefined;
  let activeStart: Promise<unknown> | undefined;
  let activeReload: Promise<void> | undefined;
  let rebuilding = 0;
  let watcher: { dispose(): Promise<void> } | undefined;
  const inspect = async (
    includeWatchos = false,
    includeWearos = false,
    includeFlutter = false,
  ): Promise<Inventory> => {
    if (inspection) {
      await inspection;
      if (
        inspectedWatchos === includeWatchos &&
        inspectedWearos === includeWearos &&
        inspectedFlutter === includeFlutter &&
        inventory
      )
        return inventory;
    }
    inspection = Promise.resolve()
      .then(() => deps.inspect(inspectionOptions(includeWatchos, includeWearos, includeFlutter)))
      .then((value) => {
        if (value.targets.length > 32 || value.requirements.length > 32)
          throw new Error("bounded inventory");
        const targets = value.targets.map((target) => {
          const publicTarget = {
            id: target.id,
            platform: target.platform,
            label: target.label,
            variants: target.variants,
            schemes: target.schemes,
            ...(includeFlutter && target.framework === "flutter"
              ? { framework: "flutter" as const }
              : {}),
            ...((target.platform === "watchos" || target.platform === "wearos") && target.viewOnly
              ? { viewOnly: true }
              : {}),
          };
          return NativePreviewTargetSchema.parse(publicTarget);
        });
        const requirements = value.requirements.map((item) =>
          NativePreviewRequirementSchema.parse(item),
        );
        if (disposed || deps.leaseSignal.aborted || !deps.authorize())
          throw new Error("NATIVE_TARGET_DENIED");
        inspectedWatchos = includeWatchos;
        inspectedWearos = includeWearos;
        inspectedFlutter = includeFlutter;
        const visibleTargets = targets.filter((target) =>
          visiblePlatform(target.platform, includeWatchos, includeWearos),
        );
        const visibleRequirements = requirements.filter((item) =>
          visiblePlatform(item.platform, includeWatchos, includeWearos),
        );
        return (inventory = {
          targets: visibleTargets,
          requirements: visibleRequirements,
          setupRequired:
            requirements.length === visibleRequirements.length
              ? value.setupRequired === true
              : visibleRequirements.some((item) => item.status !== "ready"),
          ...(value.projectSetup
            ? { projectSetup: NativeProjectSetupSchema.parse(value.projectSetup) }
            : {}),
        });
      })
      .finally(() => {
        inspection = undefined;
      });
    return inspection;
  };
  const state = (): NonNullable<Extract<Result, { ok: true }>["state"]> => {
    const current = lifecycle.snapshot();
    return {
      projectId: current.projectId,
      workspaceId: current.workspaceId,
      targetId: current.targetId,
      revision: current.revision,
      phase: current.phase,
      ...(current.code ? { code: current.code } : {}),
      ...(current.idleDeadlineAt ? { idleDeadlineAt: current.idleDeadlineAt } : {}),
      ...(current.idleStopped ? { idleStopped: true } : {}),
      ...(current.buildDiagnostics ? { buildDiagnostics: current.buildDiagnostics } : {}),
      ...(current.runtimeConsole ? { runtimeConsole: current.runtimeConsole } : {}),
      ...(current.buildTimeline ? { buildTimeline: current.buildTimeline } : {}),
    };
  };
  const disposeWatch = async () => {
    await watcher?.dispose();
    watcher = undefined;
    watchedTarget = undefined;
    watchedMode = undefined;
  };
  const currentWatch = (
    signal: AbortSignal,
    targetId: string,
    updateMode: NativePreviewUpdateMode | undefined,
    currentGeneration: number,
  ) =>
    !signal.aborted &&
    watchedTarget === targetId &&
    watchedMode === updateMode &&
    !disposed &&
    currentGeneration === generation &&
    lifecycle.snapshot().phase !== "stopped";
  const ensureWatch = (targetId: string, updateMode?: NativePreviewUpdateMode) => {
    if (!deps.watch || watcher) return;
    watchedTarget = targetId;
    watchedMode = updateMode;
    watcher = deps.watch(
      async (signal, batch) => {
        rebuilding++;
        try {
          const currentGeneration = generation;
          await deps.beforeUpdate?.(signal);
          await activeStart?.catch(() => undefined);
          await activeReload?.catch(() => undefined);
          if (!currentWatch(signal, targetId, updateMode, currentGeneration)) return;
          const cancelRebuild = () => {
            if (currentGeneration === generation) void lifecycle.stop().catch(() => undefined);
          };
          signal.addEventListener("abort", cancelRebuild, { once: true });
          try {
            if (batch?.action === "hot-reload") {
              const result = await lifecycle.applyChanges(batch, signal);
              if (result.outcome !== "reloaded")
                await lifecycle.start(targetId, {
                  updateMode,
                  includeFlutter: true,
                  changes: {
                    ...batch,
                    action: result.outcome === "preparation-required" ? "prepare" : "rebuild",
                  },
                });
            } else if (
              batch?.action === "restart-packager" &&
              lifecycle.snapshot().phase === "launched"
            )
              await lifecycle.restartPackager(signal);
            else
              await lifecycle.start(targetId, {
                updateMode,
                includeFlutter:
                  inventory?.targets.find((target) => target.id === targetId)?.framework ===
                    "flutter" || undefined,
                changes: batch,
              });
          } finally {
            signal.removeEventListener("abort", cancelRebuild);
          }
          if (signal.aborted || currentGeneration !== generation) return;
        } finally {
          rebuilding--;
          deps.settled?.();
        }
      },
      { targetId, updateMode },
    );
  };
  const selectWatch = async (targetId: string, updateMode?: NativePreviewUpdateMode) => {
    if (watcher && (watchedTarget !== targetId || watchedMode !== updateMode)) {
      await lifecycle.stop();
      await disposeWatch();
    }
    ensureWatch(targetId, updateMode);
  };
  const startTarget = async (request: NativePreviewControlRequest): Promise<Result> => {
    if (deps.projectSetup?.busy()) return failure("NATIVE_PREVIEW_BUSY");
    if (request.action.kind !== "start") return failure("NATIVE_TARGET_DENIED");
    if (starts + selectingStarts >= 8 || rebuilding > 0) return failure("NATIVE_PREVIEW_BUSY");
    selectingStarts++;
    try {
      const action = request.action;
      const requestedGeneration = generation;
      const includeWatchos = action.includeWatchos === true;
      const includeWearos = action.includeWearos === true;
      const includeFlutter = action.includeFlutter === true;
      const current =
        inventory &&
        inspectedWatchos === includeWatchos &&
        inspectedWearos === includeWearos &&
        inspectedFlutter === includeFlutter
          ? inventory
          : await inspect(includeWatchos, includeWearos, includeFlutter);
      if (requestedGeneration !== generation) return failure("NATIVE_TARGET_DENIED");
      const target = current.targets.find((item) => item.id === action.targetId);
      if (!hasAuthority()) return failure("NATIVE_TARGET_DENIED");
      if (!validStartTarget(target, action)) return failure("NATIVE_TARGET_DENIED");
      await selectWatch(target.id, action.updateMode);
      if (!hasAuthority() || requestedGeneration !== generation)
        return failure("NATIVE_TARGET_DENIED");
      starts++;
      const starting = lifecycle
        .start(target.id, {
          updateMode: action.updateMode,
          ...(includeFlutter ? { includeFlutter: true } : {}),
        })
        .finally(() => {
          starts--;
          deps.settled?.();
          if (activeStart === starting) activeStart = undefined;
        });
      activeStart = starting;
      void starting.catch(() => undefined);
      return { ok: true };
    } finally {
      selectingStarts--;
    }
  };
  const prepareProject = async (request: NativePreviewControlRequest): Promise<Result> => {
    const phase = lifecycle.snapshot().phase;
    if (
      request.action.kind === "project-prepare" &&
      (selectingStarts > 0 || starts > 0 || watcher || (phase !== "stopped" && phase !== "failed"))
    )
      return failure("NATIVE_PREVIEW_BUSY");
    inventory = undefined;
    return deps.projectSetup
      ? deps.projectSetup.request(request.action)
      : failure("NATIVE_PREVIEW_UNAVAILABLE");
  };
  const reloadTarget = async (
    action: Extract<NativePreviewControlRequest["action"], { kind: "reload" }>,
  ): Promise<Result> => {
    const selected = inventory?.targets.find((target) => target.id === state().targetId);
    if (selected?.framework !== "flutter" || !inspectedFlutter)
      return failure("NATIVE_TARGET_DENIED");
    if (rebuilding || starts || selectingStarts) return failure("NATIVE_PREVIEW_BUSY");
    const attempt = generation;
    rebuilding++;
    try {
      await deps.beforeUpdate?.(deps.leaseSignal);
      if (!hasAuthority() || attempt !== generation) return failure("NATIVE_TARGET_DENIED");
      const operation = lifecycle.reload(action.mode, deps.leaseSignal);
      activeReload = operation;
      try {
        await operation;
      } finally {
        if (activeReload === operation) activeReload = undefined;
      }
      return { ok: true, state: state() };
    } finally {
      rebuilding--;
    }
  };
  const deviceInventory = async (): Promise<Result> => {
    if (!deps.inspectDevices) return { ok: true, devices: [] };
    const result = await deps.inspectDevices();
    if (!hasAuthority()) return failure("NATIVE_TARGET_DENIED");
    const devices = result.devices.map((device) => NativePreviewDeviceSchema.parse(device));
    if (devices.length > 32) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
    return { ok: true, devices };
  };
  const execute = async (request: NativePreviewControlRequest): Promise<Result> => {
    if (!hasAuthority()) return failure("NATIVE_TARGET_DENIED");
    if (request.action.kind === "inspect") {
      const { projectSetup, ...legacy } = await inspect(
        request.action.includeWatchos === true,
        request.action.includeWearos === true,
        request.action.includeFlutter === true,
      );
      return {
        ok: true,
        inventory: {
          ...legacy,
          ...(request.action.includeProjectSetup && projectSetup ? { projectSetup } : {}),
        },
      };
    }
    if (request.action.kind === "devices") return deviceInventory();
    if (request.action.kind.startsWith("project-")) {
      return prepareProject(request);
    }
    if (
      request.action.kind === "setup-inspect" ||
      request.action.kind === "setup-status" ||
      request.action.kind === "setup-install" ||
      request.action.kind === "setup-cancel"
    )
      return deps.setup
        ? deps.setup.request(request.action)
        : failure("NATIVE_PREVIEW_UNAVAILABLE");
    if (request.action.kind === "status") return { ok: true, state: state() };
    if (request.action.kind === "reload") return reloadTarget(request.action);
    if (request.action.kind === "keep-running") {
      if (!lifecycle.activity()) return failure("NATIVE_TARGET_DENIED");
      return { ok: true, state: state() };
    }
    if (request.action.kind === "stop") {
      generation++;
      const stopping = lifecycle.stop();
      void stopping.catch(() => {});
      await disposeWatch();
      await stopping;
      return { ok: true, state: state() };
    }
    return startTarget(request);
  };
  return {
    peekState: () => (hasAuthority() ? state() : undefined),
    hasPendingBuild: () =>
      lifecycle.hasPendingSourceWork() ||
      selectingStarts > 0 ||
      starts > 0 ||
      rebuilding > 0 ||
      deps.projectSetup?.busy() === true ||
      !["launched", "stopped", "failed"].includes(lifecycle.snapshot().phase),
    busy: () => {
      const phase = lifecycle.snapshot().phase;
      return Boolean(
        selectingStarts || starts || watcher || (phase !== "stopped" && phase !== "failed"),
      );
    },
    activity: () => lifecycle.activity(),
    reconcileIdle: () => lifecycle.reconcileIdle(),
    idleDeadline: () => lifecycle.idleDeadline(),
    async request(input: NativePreviewControlRequest["action"]): Promise<Result> {
      if (disposed) return failure("NATIVE_TARGET_DENIED");
      const parsed = NativePreviewControlRequestSchema.safeParse({
        type: "native.preview.control.request",
        requestId: "control",
        workspaceId: deps.workspaceId,
        action: input,
      });
      if (!parsed.success) return failure("NATIVE_TARGET_DENIED");
      try {
        return await execute(parsed.data);
      } catch (error) {
        // The request path used to drop the cause here. Keep the wire code, keep the reason.
        deps.logger?.warn(
          {
            code: "NATIVE_PREVIEW_FAILED",
            action: parsed.data.action.kind,
            ...(error instanceof Error
              ? { reason: error.message.slice(0, 512), error: error.name }
              : { reason: typeof error === "string" ? error.slice(0, 512) : "unknown" }),
          },
          "Native preview workspace request failed",
        );
        // "Cleanup did not finish" says what to do; a bare failure does not.
        return failure(
          error instanceof Error && error.message === "NATIVE_PREVIEW_CLEANUP_FAILED"
            ? "NATIVE_PREVIEW_CLEANUP_FAILED"
            : "NATIVE_PREVIEW_FAILED",
        );
      } finally {
        deps.settled?.();
      }
    },
    async dispose(): Promise<void> {
      if (fullyDisposed) return;
      if (disposal) return disposal;
      disposed = true;
      generation++;
      disposal = Promise.resolve()
        .then(async () => {
          const stopping = lifecycle.stop();
          void stopping.catch(() => {});
          await disposeWatch();
          await stopping;
          await deps.setup?.dispose();
          await deps.projectSetup?.dispose();
          await lifecycle.dispose();
          await inspection?.catch(() => undefined);
          fullyDisposed = true;
          return undefined;
        })
        .finally(() => {
          disposal = undefined;
        });
      return disposal;
    },
  };
}
