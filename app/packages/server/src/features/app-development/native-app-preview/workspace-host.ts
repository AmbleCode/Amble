import { createHash } from "node:crypto";
import path from "node:path";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import type { FileObserver } from "../../../server/file-observer/index.js";
import type {
  NativePreviewControlFactory,
  NativePreviewDiagnosticLogger,
} from "./control-session.js";
import {
  createNativeWorkspaceControl,
  type NativeWorkspaceControlDependencies,
} from "./workspace-control.js";
import { createNativePreviewChannelAdapter, type NativePreviewResolvedTarget } from "./channel.js";
import { createNativeSourceWatch } from "./source-watch.js";
import type {
  NativeChangeBatch,
  NativeChangeAction,
  NativeSourceChange,
} from "./change-classification.js";
import type { NativeBuildStepEvent } from "./build-timeline.js";
import type { NativeRuntimeConsoleCode } from "@getpaseo/protocol/native-preview-control";
import { createNativeBuildDiagnostics } from "./build-diagnostics.js";
import { createNativeRuntimeConsole } from "./runtime-console.js";
import type { NativeCommandOptions } from "./command.js";
import type {
  NativePreviewState,
  NativePreviewUpdateMode,
} from "@getpaseo/protocol/native-preview-control";
import { createNativeSetupControl } from "./managed-setup-control.js";
import type { AndroidManagedSetup } from "./android-managed-setup.js";
import { createExpoProjectControl } from "./expo-project.js";
import type { PreviewIdleSettings } from "@getpaseo/protocol/preview-idle";
import { createNativeMetadataGateway } from "./filesystem.js";
import { isLocalOwnerPrincipalId } from "../../../server/authorization/local-owner.js";

/** Folders a preview never rebuilds for. Agent worktrees under .claude can hold whole repositories. */
const UNWATCHED = [
  ".git",
  ".claude",
  ".amble",
  ".lyre",
  ".gradle",
  ".expo",
  ".release",
  "node_modules",
  "build",
  "output",
  "DerivedData",
  "Pods",
];

export interface NativeLaunchObservations {
  step(event: NativeBuildStepEvent): void;
  runtime(output: {
    source: "app-stdout" | "app-stderr" | "android-logcat" | "flutter";
    stream: "stdout" | "stderr";
    chunk: Uint8Array;
    level?: "debug" | "info" | "warning" | "error";
  }): void;
  runtimeState(event: {
    state: "starting" | "streaming" | "ended" | "unavailable";
    code?: NativeRuntimeConsoleCode;
  }): void;
}
export interface NativeBuildTargetSelection {
  targetId: string;
  projectPath: string;
  kind: "android-gradle" | "ios-xcode-project" | "ios-xcode-workspace" | "flutter";
  platform: "android" | "ios" | "watchos" | "wearos";
  framework?: "flutter" | "expo";
  scheme?: string;
  variant?: string;
  targetSelectionRevision: string;
}

function assertBuildTargetSelection(
  result: NativeBuildTargetSelection,
  targetId: string,
  includeFlutter?: boolean,
): void {
  if (
    result.targetId !== targetId ||
    (result.framework === "flutter" && !includeFlutter) ||
    !result.projectPath ||
    result.projectPath.length > 512 ||
    Array.from(result.projectPath).some(
      (character) =>
        character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127 || character === ":",
    ) ||
    path.posix.isAbsolute(result.projectPath) ||
    path.win32.isAbsolute(result.projectPath) ||
    result.projectPath.split(/[\\/]/u).includes("..") ||
    !/^[a-f0-9]{64}$/u.test(result.targetSelectionRevision)
  )
    throw new Error("NATIVE_TARGET_DENIED");
}

function sourceRootsOverlap(first: string, second: string): boolean {
  const windows = /^[A-Za-z]:[\\/]|^\\\\/u.test(first) || /^[A-Za-z]:[\\/]|^\\\\/u.test(second);
  const paths = windows ? path.win32 : path;
  const a = windows ? paths.resolve(first).toLowerCase() : paths.resolve(first);
  const b = windows ? paths.resolve(second).toLowerCase() : paths.resolve(second);
  const contains = (root: string, candidate: string) => {
    const relative = paths.relative(root, candidate);
    return (
      relative !== ".." && !relative.startsWith(`..${paths.sep}`) && !paths.isAbsolute(relative)
    );
  };
  return contains(a, b) || contains(b, a);
}

export interface NativeWorkspaceDriver {
  readonly supportsRuntimeConsole?: boolean;
  readonly supportsBuildTimeline?: boolean;
  readonly supportsWatchos?: boolean;
  readonly supportsWearos?: boolean;
  readonly supportsFlutter?: boolean;
  classifyChange?(input: {
    targetId: string;
    updateMode?: NativePreviewUpdateMode;
    change: NativeSourceChange;
  }): NativeChangeAction | undefined;
  inspectBuildTarget?(input: {
    root: string;
    targetId: string;
    includeFlutter?: boolean;
    signal: AbortSignal;
    authorize(): boolean;
  }): Promise<NativeBuildTargetSelection | null>;
  prepareProject?: (input: {
    root: string;
    platform: "ios" | "android";
    signal: AbortSignal;
    authorize(): boolean;
  }) => Promise<void>;
  inspect(input: {
    root: string;
    includeWatchos?: boolean;
    includeWearos?: boolean;
    includeFlutter?: boolean;
    signal: AbortSignal;
    authorize(): boolean;
  }): ReturnType<NativeWorkspaceControlDependencies["inspect"]>;
  inspectDevices?(input: {
    root: string;
    signal: AbortSignal;
    authorize(): boolean;
  }): Promise<{ devices: Array<{ id: string; platform: "ios" | "android"; label: string }> }>;
  launch(input: {
    root: string;
    workspaceId: string;
    previewId?: string;
    targetId: string;
    updateMode?: NativePreviewUpdateMode;
    includeFlutter?: boolean;
    changes?: NativeChangeBatch;
    observations?: NativeLaunchObservations;
    onBuildOutput?: NativeCommandOptions["onOutput"];
    /** Internal Expo preparation only; never accepted from a remote request. */
    expo?: { developmentServerUrl?: string; androidApp: boolean; bundleJavaScript?: boolean };
    signal: AbortSignal;
    authorize(): boolean;
    phase: Parameters<NativeWorkspaceControlDependencies["launch"]>[0]["phase"];
  }): Promise<
    Pick<
      NativePreviewResolvedTarget,
      | "viewport"
      | "capture"
      | "input"
      | "leaseSignal"
      | "startEncodedVideo"
      | "liveVideo"
      | "scaledVideo"
    > & {
      viewOnly?: boolean;
      restartPackager?(signal: AbortSignal): Promise<void>;
      applyChanges?(
        batch: NativeChangeBatch,
        signal: AbortSignal,
      ): Promise<{ outcome: "reloaded" | "restart-required" | "preparation-required" }>;
      reload?(mode: "hot-reload" | "hot-restart", signal: AbortSignal): Promise<void>;
      stop(): Promise<void>;
    }
  >;
}
export interface NativeWorkspaceHostDependencies {
  projects: Pick<ProjectRegistry, "get" | "subscribeToMutations">;
  workspaces: Pick<WorkspaceRegistry, "get" | "subscribeToMutations">;
  fileObserver?: Pick<FileObserver, "subscribe">;
  canonicalRoot?(root: string, authorize: () => boolean): Promise<string | null>;
  driver: NativeWorkspaceDriver;
  setup?: AndroidManagedSetup;
  logger?: NativePreviewDiagnosticLogger;
  idleSettings?(): PreviewIdleSettings;
  authorizeViewer(input: {
    principalId: string;
    projectId: string;
    workspaceId: string;
    targetId: string;
    scriptName?: string;
    grant: "view" | "control";
  }): Promise<() => boolean>;
}

/** One preview target, as a native grant names it. */
export interface NativeAgentGrantScope {
  projectId: string;
  workspaceId: string;
  targetId: string;
  scriptName: string;
  grant: "view" | "control";
}
export interface NativeListedPreview {
  /** Absent for the preview a client opened without its own id. */
  previewId?: string;
  state: NativePreviewState;
  /** Present only while the app runs and can be viewed. */
  running?: {
    targetId: string;
    scriptName: string;
    viewport: { width: number; height: number };
    viewOnly: boolean;
  };
}
interface NativeStatusRead {
  workspaceId: string;
  projectId: string;
  authorize(): Promise<boolean>;
  signal?: AbortSignal;
}

/** Disposable preview resources indexed by the existing registry, never a workspace registry. */
export function createNativeWorkspaceHost(deps: NativeWorkspaceHostDependencies) {
  type Running = Awaited<ReturnType<NativeWorkspaceDriver["launch"]>>;
  interface Entry {
    projectId: string;
    workspaceId: string;
    key: string;
    previewId?: string;
    preparation?: ReturnType<typeof createExpoProjectControl>;
    root: string;
    sourceRoot: string;
    controller: AbortController;
    inputSignal: AbortSignal;
    control?: ReturnType<typeof createNativeWorkspaceControl>;
    running?: Running;
    targetId?: string;
    release?: Promise<void>;
    releaseFailed?: boolean;
    launchId?: number;
    unlisten(): void;
  }
  const nativeScriptName = (entry: Entry) =>
    `native-${entry.targetId}${entry.previewId ? `-${entry.previewId}` : ""}`;
  const entries = new Map<string, Entry>();
  interface RetainedFailure {
    key: string;
    projectId: string;
    workspaceId: string;
    root: string;
    sourceRoot: string;
    launchId: number;
    state: NativePreviewState;
  }
  const failures = new Map<string, RetainedFailure>();
  let launchId = 0;
  let resourceSequence = 0;
  const forgetFailures = (workspaceId: string) => {
    for (const [key, failure] of failures)
      if (failure.workspaceId === workspaceId) failures.delete(key);
  };
  const rememberFailure = (entry: Entry) => {
    if (entry.controller.signal.aborted || entry.inputSignal.aborted) return;
    const state = entry.control?.peekState();
    if (
      !state ||
      (state.phase !== "failed" && !state.buildTimeline?.current) ||
      entry.launchId === undefined ||
      entries.get(entry.key) !== entry
    )
      return;
    failures.delete(entry.key);
    if (failures.size >= 8) failures.delete(failures.keys().next().value!);
    failures.set(entry.key, {
      key: entry.key,
      projectId: entry.projectId,
      workspaceId: entry.workspaceId,
      root: entry.root,
      sourceRoot: entry.sourceRoot,
      launchId: entry.launchId,
      state: structuredClone({
        ...state,
        ...(state.phase !== "failed" ? { phase: "stopped" as const } : {}),
        ...(state.runtimeConsole
          ? {
              runtimeConsole: {
                ...state.runtimeConsole,
                state: "ended" as const,
                code: "NATIVE_CONSOLE_CLOSED" as const,
              },
            }
          : {}),
      }),
    });
  };
  const failureSnapshots = (
    workspaceId: string,
    projectId: string,
    root: string,
    sourceRoot: string,
  ) => {
    const retained = [...failures.values()].filter(
      (failure) => failure.workspaceId === workspaceId,
    );
    if (
      retained.some(
        (failure) =>
          failure.projectId !== projectId ||
          failure.root !== root ||
          failure.sourceRoot !== sourceRoot,
      )
    ) {
      forgetFailures(workspaceId);
      throw new Error("NATIVE_TARGET_DENIED");
    }
    return retained;
  };
  const mergeSnapshots = (
    observed: Entry[],
    states: Array<NativePreviewState | undefined>,
    retained: RetainedFailure[],
  ) => {
    const snapshots = new Map(observed.map((entry, index) => [entry.key, states[index]]));
    for (const failure of retained) {
      const current = entries.get(failure.key);
      if (
        !current ||
        (current.launchId === failure.launchId && snapshots.get(failure.key)?.phase === "stopped")
      )
        snapshots.set(failure.key, failure.state);
    }
    return structuredClone(
      [...snapshots]
        .filter((item): item is [string, NativePreviewState] => item[1] !== undefined)
        .slice(0, 8),
    );
  };
  interface SourceMutation {
    projectId: string;
    root: string;
    controller: AbortController;
    done: Promise<void>;
    release(): void;
  }
  const sourceMutations = new Map<string, SourceMutation>();
  const idleWaiters = new Set<() => void>();
  let idleGeneration = 0;
  const notifyIdle = () => {
    idleGeneration++;
    for (const wake of idleWaiters) wake();
  };
  const awaitIdleChange = (generation: number, signal: AbortSignal, remaining: number) =>
    new Promise<void>((resolve, reject) => {
      if (idleWaiters.size >= 8) {
        reject(new Error("NATIVE_PREVIEW_BUSY"));
        return;
      }
      const finish = (error?: Error) => {
        clearTimeout(timer);
        idleWaiters.delete(wake);
        signal.removeEventListener("abort", abort);
        if (error) reject(error);
        else resolve();
      };
      const wake = () => finish();
      const abort = () => finish(new Error("NATIVE_TARGET_DENIED"));
      const timer = setTimeout(() => finish(new Error("NATIVE_PREVIEW_BUSY")), remaining);
      timer.unref?.();
      idleWaiters.add(wake);
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort();
      else if (idleGeneration !== generation) wake();
    });
  const canonicalRoot =
    deps.canonicalRoot ??
    ((root: string, authorize: () => boolean) =>
      createNativeMetadataGateway(root, authorize).realpath(root));
  let registryRevision = 0;
  let closed = false;
  let viewerRoute: (entry: Entry) => "local" | "relay" | "unknown" = () => "unknown";
  const release = (entry: Entry): Promise<void> => {
    entry.controller.abort();
    if (entry.release) return entry.release;
    entry.release = (async () => {
      try {
        await entry.control?.dispose();
      } finally {
        // The observer must be detached even when a native process needs a cleanup retry.
        entry.unlisten();
      }
      if (entries.get(entry.key) === entry) entries.delete(entry.key);
      notifyIdle();
      entry.releaseFailed = false;
      return undefined;
    })()
      .catch((error) => {
        entry.releaseFailed = true;
        throw error;
      })
      .then(() => undefined)
      .finally(() => {
        entry.release = undefined;
      });
    return entry.release;
  };
  const changed = (workspaceId: string) => {
    registryRevision++;
    notifyIdle();
    forgetFailures(workspaceId);
    sourceMutations.get(workspaceId)?.controller.abort();
    for (const entry of entries.values())
      if (entry.workspaceId === workspaceId) void release(entry).catch(() => {});
  };
  const unlistenWorkspace = deps.workspaces.subscribeToMutations?.((mutation) =>
    changed(mutation.workspaceId),
  );
  const unlistenProject = deps.projects.subscribeToMutations?.((mutation) => {
    registryRevision++;
    notifyIdle();
    for (const [key, failure] of failures)
      if (failure.projectId === mutation.projectId) failures.delete(key);
    for (const reservation of sourceMutations.values())
      if (reservation.projectId === mutation.projectId) reservation.controller.abort();
    for (const entry of entries.values())
      if (entry.projectId === mutation.projectId) changed(entry.workspaceId);
  });
  const mutationFor = (workspaceId: string, root: string) =>
    sourceMutations.get(workspaceId) ??
    [...sourceMutations.values()].find((reservation) => sourceRootsOverlap(reservation.root, root));
  const awaitSourceMutation = async (workspaceId: string, root: string, signal: AbortSignal) => {
    const reservation = mutationFor(workspaceId, root);
    if (!reservation) return;
    const abort = AbortSignal.any([signal, reservation.controller.signal]);
    if (abort.aborted) throw new Error("NATIVE_TARGET_DENIED");
    let rejectWait!: () => void;
    const denied = new Promise<never>((_resolve, reject) => {
      rejectWait = () => reject(new Error("NATIVE_TARGET_DENIED"));
      abort.addEventListener("abort", rejectWait, { once: true });
    });
    try {
      await Promise.race([reservation.done, denied]);
    } finally {
      abort.removeEventListener("abort", rejectWait);
    }
    if (abort.aborted || closed) throw new Error("NATIVE_TARGET_DENIED");
  };
  const loadOpenContext = async (input: Parameters<NativePreviewControlFactory["open"]>[0]) => {
    if (closed || input.signal.aborted || !(await input.authorized()))
      throw new Error("NATIVE_TARGET_DENIED");
    const workspace = await deps.workspaces.get(input.workspaceId);
    const project = workspace?.projectId ? await deps.projects.get(workspace.projectId) : null;
    if (
      !workspace ||
      workspace.archivedAt ||
      !project ||
      project.archivedAt ||
      input.signal.aborted ||
      closed ||
      !(await input.authorized())
    )
      throw new Error("NATIVE_TARGET_DENIED");
    return { workspace, project };
  };
  const clearExisting = async (existing: Entry | undefined, workspaceId: string) => {
    if (!existing) return;
    if (!existing.controller.signal.aborted && !existing.releaseFailed)
      throw new Error("NATIVE_PREVIEW_BUSY");
    try {
      await release(existing);
    } catch {
      throw new Error("NATIVE_PREVIEW_BUSY");
    }
    if (entries.has(workspaceId)) throw new Error("NATIVE_PREVIEW_BUSY");
  };
  const factory: NativePreviewControlFactory = {
    supportsRuntimeConsole: deps.driver.supportsRuntimeConsole === true,
    supportsBuildTimeline: deps.driver.supportsBuildTimeline === true,
    supportsFlutter: deps.driver.supportsFlutter === true,
    supportsBuildDiagnostics: true,
    supportsLiveUpdates: true,
    supportsWatchos: deps.driver.supportsWatchos === true,
    supportsWearos: deps.driver.supportsWearos === true,
    async open(input) {
      const openingRevision = registryRevision;
      const context = await loadOpenContext(input);
      const { workspace, project } = context;
      const sourceRoot = await canonicalRoot(workspace.cwd, () => !closed && !input.signal.aborted);
      if (!sourceRoot || !(await input.authorized())) throw new Error("NATIVE_TARGET_DENIED");
      const key = input.previewId ? `${input.workspaceId}:${input.previewId}` : input.workspaceId;
      const previous = failures.get(key);
      const previousBuildTimeline =
        previous?.projectId === project.projectId &&
        previous.root === workspace.cwd &&
        previous.sourceRoot === sourceRoot
          ? previous.state.buildTimeline
          : undefined;
      const existing = entries.get(key);
      await clearExisting(existing, key);
      if (openingRevision !== registryRevision || closed || input.signal.aborted)
        throw new Error("NATIVE_TARGET_DENIED");
      // Reserve after all awaits, so concurrent admissions cannot overwrite an owner.
      if (entries.has(key) || entries.size >= 8) throw new Error("NATIVE_PREVIEW_BUSY");
      const controller = new AbortController();
      const entry: Entry = {
        projectId: project.projectId,
        workspaceId: workspace.workspaceId,
        key,
        previewId: input.previewId,
        root: workspace.cwd,
        sourceRoot,
        controller,
        inputSignal: input.signal,
        unlisten: () => input.signal.removeEventListener("abort", abort),
      };
      const abort = () => {
        failures.delete(entry.key);
        void release(entry).catch(() => {});
      };
      const authorize = () =>
        !closed &&
        !controller.signal.aborted &&
        !input.signal.aborted &&
        entries.get(entry.key) === entry;
      const watchFailed = (error: unknown) => {
        deps.logger?.warn(
          {
            code: "NATIVE_WATCH_UNAVAILABLE",
            workspaceId: entry.workspaceId,
            reason: error instanceof Error ? error.message.slice(0, 512) : "unknown",
          },
          "Native preview is running without source watching",
        );
      };
      entries.set(entry.key, entry);
      failures.delete(entry.key);
      entry.preparation = deps.driver.prepareProject
        ? createExpoProjectControl({
            root: entry.root,
            signal: controller.signal,
            authorize,
            prepare: deps.driver.prepareProject.bind(deps.driver),
          })
        : undefined;
      entry.control = createNativeWorkspaceControl({
        ...(deps.logger ? { logger: deps.logger } : {}),
        settled: notifyIdle,
        attemptPrefix: `native:${++resourceSequence}`,
        previousBuildTimeline,
        idleSettings: deps.idleSettings,
        projectId: entry.projectId,
        workspaceId: entry.workspaceId,
        leaseSignal: controller.signal,
        authorize,
        inactivityRoute: () => {
          const actor = input.inactivityRoute?.() ?? "unknown";
          const viewer = viewerRoute(entry);
          if (actor === "local" || viewer === "local") return "local";
          if (actor === "relay" || viewer === "relay") return "relay";
          return "unknown";
        },
        projectSetup: entry.preparation,
        beforeUpdate: (signal) => awaitSourceMutation(entry.workspaceId, entry.sourceRoot, signal),
        setup: deps.setup
          ? createNativeSetupControl({
              setup: deps.setup,
              signal: controller.signal,
              authorized: () => authorize() && input.authorizedSetup?.() === true,
            })
          : undefined,
        inspect: (options) =>
          deps.driver.inspect({
            ...options,
            root: entry.root,
            signal: controller.signal,
            authorize,
          }),
        inspectDevices: deps.driver.inspectDevices
          ? () =>
              deps.driver.inspectDevices!({
                root: entry.root,
                signal: controller.signal,
                authorize,
              })
          : undefined,
        launch: async ({
          targetId,
          signal,
          phase,
          updateMode,
          includeFlutter,
          changes,
          buildDiagnostics,
          buildStep,
          runtimeConsole,
        }) => {
          if (!authorize() || !(await input.authorized())) throw new Error("NATIVE_TARGET_DENIED");
          entry.launchId = ++launchId;
          failures.delete(entry.key);
          let diagnosticSequence = 0;
          const makeDiagnostics = () =>
            createNativeBuildDiagnostics({
              root: entry.root,
              signal,
              authorize,
              changed: (snapshot) =>
                buildDiagnostics({ ...snapshot, sequence: ++diagnosticSequence }),
            });
          let diagnostics = makeDiagnostics();
          const observeUpdate = async <T>(work: () => Promise<T>): Promise<T> => {
            diagnostics = makeDiagnostics();
            buildDiagnostics({ ...diagnostics.snapshot(), sequence: ++diagnosticSequence });
            try {
              return await work();
            } finally {
              try {
                await diagnostics.finish();
              } finally {
                diagnostics.dispose();
              }
            }
          };
          const console = createNativeRuntimeConsole({
            root: entry.root,
            signal,
            authorize,
            changed: runtimeConsole,
          });
          let acquired: Running | undefined;
          const running = await Promise.resolve()
            .then(() =>
              deps.driver.launch({
                root: entry.root,
                workspaceId: entry.workspaceId,
                ...(entry.previewId ? { previewId: entry.previewId } : {}),
                targetId,
                updateMode,
                includeFlutter,
                changes,
                observations: {
                  step: buildStep,
                  runtime: console.push,
                  runtimeState: console.runtimeState,
                },
                onBuildOutput: (chunk) => diagnostics.push(chunk),
                signal,
                authorize,
                phase,
              }),
            )
            .then((resource) => {
              acquired = resource;
              return resource;
            })
            .finally(async () => {
              try {
                await diagnostics.finish();
              } finally {
                diagnostics.dispose();
              }
            })
            .catch(async (error) => {
              await acquired?.stop();
              await console.finish();
              console.dispose();
              throw error;
            });
          if (!authorize() || signal.aborted || !(await input.authorized())) {
            await running.stop();
            await console.finish();
            console.dispose();
            throw new Error("NATIVE_TARGET_DENIED");
          }
          entry.running = running;
          entry.targetId = targetId;
          return {
            leaseSignal: running.leaseSignal,
            restartPackager: running.restartPackager?.bind(running),
            applyChanges: running.applyChanges
              ? (batch, updateSignal) =>
                  observeUpdate(() => running.applyChanges!(batch, updateSignal))
              : undefined,
            reload: running.reload
              ? (mode, updateSignal) => observeUpdate(() => running.reload!(mode, updateSignal))
              : undefined,
            async stop() {
              try {
                await running.stop();
              } finally {
                await console.finish();
                console.dispose();
                if (entry.running === running) {
                  entry.running = undefined;
                  entry.targetId = undefined;
                }
              }
            },
          };
        },
        watch: deps.fileObserver
          ? (rebuild, selection) =>
              createNativeSourceWatch({
                classifyChange: (change) =>
                  deps.driver.classifyChange?.({
                    targetId: selection?.targetId ?? "",
                    updateMode: selection?.updateMode,
                    change,
                  }),
                expo:
                  selection?.updateMode !== undefined &&
                  (selection.targetId === "expo_android" || selection.targetId === "expo_ios"),
                updateMode:
                  selection?.updateMode ??
                  (selection?.targetId === "expo_ios" ? "bundled" : "live"),
                leaseSignal: controller.signal,
                authorize,
                subscribe(listener) {
                  let active = true;
                  const pending = deps.fileObserver!.subscribe(
                    entry.root,
                    (error, events) => {
                      if (!active) return;
                      if (error) {
                        watchFailed(error);
                        return;
                      }
                      for (const event of events) {
                        const relative = path.relative(entry.root, event.path);
                        if (relative) listener({ path: relative, type: event.type });
                      }
                    },
                    // The observer resolves relative paths against the daemon's own folder.
                    { ignore: UNWATCHED.map((name) => path.join(entry.root, name)) },
                  );
                  // A preview that can't watch its source still runs; it only stops updating itself.
                  void pending.catch(watchFailed);
                  return async () => {
                    active = false;
                    const subscription = await pending.catch(() => undefined);
                    await subscription?.unsubscribe();
                  };
                },
                rebuild,
                beforeRebuild: (signal) =>
                  awaitSourceMutation(entry.workspaceId, entry.sourceRoot, signal),
              })
          : undefined,
      });
      input.signal.addEventListener("abort", abort, { once: true });
      if (input.signal.aborted) {
        await release(entry);
        throw new Error("NATIVE_TARGET_DENIED");
      }
      return {
        signal: controller.signal,
        request: (action) => {
          // UI cleanup stops failed launches; retain safe state before stop clears the revision.
          const preserveFailure =
            action.kind === "stop" && entry.control?.peekState()?.phase === "failed";
          if (preserveFailure) rememberFailure(entry);
          if (
            mutationFor(entry.workspaceId, entry.sourceRoot) &&
            (action.kind === "start" || action.kind === "project-prepare")
          )
            return Promise.resolve({ ok: false, code: "NATIVE_PREVIEW_BUSY" });
          const siblings = [...entries.values()].filter(
            (other) => other.root === entry.root || other.projectId === entry.projectId,
          );
          if (
            (action.kind === "start" && siblings.some((other) => other.preparation?.busy())) ||
            (action.kind === "project-prepare" &&
              siblings.some((other) => other.control?.busy?.() || other.preparation?.busy()))
          )
            return Promise.resolve({ ok: false, code: "NATIVE_PREVIEW_BUSY" });
          return entry.control!.request(action).then((result) => {
            if (action.kind === "stop" && !preserveFailure) rememberFailure(entry);
            return result;
          });
        },
        busy: () => entry.control?.busy?.() ?? false,
        activity: () => entry.control?.activity() ?? false,
        idleDeadline: () => entry.control?.idleDeadline(),
        peekState: () => entry.control?.peekState?.(),
        dispose: () => release(entry),
      };
    },
  };
  type Admission = (
    input: { principalId: string; grant: "view" | "control" },
    scope: NativeAgentGrantScope,
  ) => Promise<() => boolean>;
  const createChannel = (admit: Admission) =>
    createNativePreviewChannelAdapter({
      onInactivityChanged(target) {
        const entry = [...entries.values()].find(
          (item) =>
            item.workspaceId === target.workspaceId &&
            item.targetId === target.targetId &&
            item.running === target.inactivityOwner &&
            item.running &&
            !item.controller.signal.aborted,
        );
        return entry?.control?.reconcileIdle?.() ?? false;
      },
      async resolveAuthorizedTarget(input) {
        const entry = [...entries.values()].find(
          (candidate) =>
            candidate.workspaceId === input.target.workspaceId &&
            candidate.targetId === input.targetId &&
            input.target.scriptName === nativeScriptName(candidate),
        );
        const running = entry?.running;
        if (
          !entry ||
          !running ||
          (running.viewOnly && input.grant === "control") ||
          entry.controller.signal.aborted ||
          input.signal.aborted ||
          entry.targetId !== input.targetId ||
          input.target.scriptName !== nativeScriptName(entry)
        )
          throw new Error("NATIVE_TARGET_DENIED");
        const allowed = await admit(input, {
          projectId: entry.projectId,
          workspaceId: entry.workspaceId,
          targetId: input.targetId,
          scriptName: input.target.scriptName,
          grant: input.grant,
        });
        const authorize = () =>
          !closed &&
          !entry.controller.signal.aborted &&
          !input.signal.aborted &&
          !running.leaseSignal.aborted &&
          entries.get(entry.key) === entry &&
          entry.running === running &&
          allowed();
        if (!authorize()) throw new Error("NATIVE_TARGET_DENIED");
        return {
          ...running,
          inactivityOwner: running,
          recordActivity: () => entry.control?.activity() ?? false,
          idleDeadline: () => entry.control?.idleDeadline(),
          projectId: entry.projectId,
          workspaceId: entry.workspaceId,
          targetId: input.targetId,
          deviceId: input.principalId.replace(/^(?:local:|direct:)/u, ""),
          grantId: `native_${createHash("sha256")
            .update(`${input.principalId}\0${entry.projectId}\0${input.targetId}`)
            .digest("hex")}`,
          grant: input.grant,
          leaseSignal: AbortSignal.any([entry.controller.signal, running.leaseSignal]),
          authorize,
        };
      },
    });
  const localChannel = createChannel(async () => () => true);
  const channel = createChannel(({ principalId }, scope) =>
    deps.authorizeViewer({ principalId, ...scope }),
  );
  /**
   * What the person who started an agent may do with a target: the local owner is admitted as on
   * the local viewer; any other pairing needs its live native grant.
   */
  const originatorGrant = async (
    originPrincipalId: string,
    scope: NativeAgentGrantScope,
  ): Promise<() => boolean> =>
    isLocalOwnerPrincipalId(originPrincipalId)
      ? () => true
      : deps.authorizeViewer({ principalId: `remote:${originPrincipalId}`, ...scope });
  viewerRoute = (entry) => {
    if (!entry.targetId || !entry.running || entry.controller.signal.aborted) return "unknown";
    const target = {
      workspaceId: entry.workspaceId,
      targetId: entry.targetId,
      inactivityOwner: entry.running,
    };
    const local = localChannel.inactivityRoute?.(target) ?? "unknown";
    const remote = channel.inactivityRoute?.(target) ?? "unknown";
    if (local === "local" || remote === "local") return "local";
    if (local === "relay" || remote === "relay") return "relay";
    return "unknown";
  };
  const acquireSourceWhenIdle = async (
    workspaceId: string,
    signal: AbortSignal,
    budget: number,
  ): Promise<() => void> => {
    if (!Number.isSafeInteger(budget) || budget < 1 || budget > 90_000)
      throw new Error("NATIVE_TARGET_DENIED");
    const deadline = performance.now() + budget;
    const registryAtStart = registryRevision;
    while (true) {
      if (registryRevision !== registryAtStart || closed || signal.aborted)
        throw new Error("NATIVE_TARGET_DENIED");
      const generation = idleGeneration;
      try {
        return await host.acquireSourceMutation(workspaceId, signal);
      } catch (error) {
        if (!(error instanceof Error) || error.message !== "NATIVE_PREVIEW_BUSY") throw error;
        const remaining = deadline - performance.now();
        if (remaining <= 0) throw error;
        await awaitIdleChange(generation, signal, remaining);
      }
    }
  };
  const mutationBusy = (workspaceId: string, sourceRoot: string, cwd: string) => {
    const current = [...entries.values()].filter(
      (entry) =>
        entry.workspaceId === workspaceId || sourceRootsOverlap(entry.sourceRoot, sourceRoot),
    );
    return (
      mutationFor(workspaceId, sourceRoot) ||
      sourceMutations.size >= 8 ||
      current.some(
        (entry) =>
          (entry.workspaceId === workspaceId && entry.root !== cwd) ||
          entry.controller.signal.aborted ||
          entry.control?.hasPendingBuild() ||
          entry.preparation?.busy(),
      )
    );
  };
  const readSnapshots = async (
    input: NativeStatusRead,
  ): Promise<Array<[string, NativePreviewState]>> => {
    const admitted = async () => {
      if (closed || input.signal?.aborted || !(await input.authorize())) {
        forgetFailures(input.workspaceId);
        throw new Error("NATIVE_TARGET_DENIED");
      }
      const workspace = await deps.workspaces.get(input.workspaceId);
      const project = workspace?.projectId ? await deps.projects.get(workspace.projectId) : null;
      if (
        !workspace ||
        workspace.archivedAt ||
        !project ||
        project.archivedAt ||
        workspace.projectId !== input.projectId ||
        project.projectId !== input.projectId ||
        closed ||
        input.signal?.aborted ||
        !(await input.authorize())
      ) {
        forgetFailures(input.workspaceId);
        throw new Error("NATIVE_TARGET_DENIED");
      }
      return workspace;
    };
    const workspace = await admitted();
    const sourceRoot = await canonicalRoot(workspace.cwd, () => !closed && !input.signal?.aborted);
    const retained = failureSnapshots(
      input.workspaceId,
      input.projectId,
      workspace.cwd,
      sourceRoot ?? "",
    );
    const observed = [...entries.values()].filter(
      (entry) => entry.workspaceId === input.workspaceId,
    );
    if (
      !sourceRoot ||
      observed.length > 8 ||
      observed.some(
        (entry) =>
          entry.projectId !== input.projectId ||
          entry.root !== workspace.cwd ||
          entry.sourceRoot !== sourceRoot ||
          entry.controller.signal.aborted,
      )
    ) {
      forgetFailures(input.workspaceId);
      throw new Error("NATIVE_TARGET_DENIED");
    }
    const states = observed.map((entry) => entry.control?.peekState?.());
    const current = await admitted();
    const currentRoot = await canonicalRoot(current.cwd, () => !closed && !input.signal?.aborted);
    const finalAllowed = await input.authorize();
    if (
      !currentRoot ||
      currentRoot !== sourceRoot ||
      closed ||
      input.signal?.aborted ||
      !finalAllowed ||
      current.cwd !== workspace.cwd ||
      observed.some(
        (entry, index) =>
          entries.get(entry.key) !== entry ||
          entry.controller.signal.aborted ||
          entry.control?.peekState?.()?.revision !== states[index]?.revision,
      ) ||
      retained.some((failure) => failures.get(failure.key) !== failure)
    ) {
      forgetFailures(input.workspaceId);
      throw new Error("NATIVE_TARGET_DENIED");
    }
    // Copies prevent a read-only observer from mutating retained diagnostics or lifecycle state.
    return mergeSnapshots(observed, states, retained);
  };
  const listed = (
    workspaceId: string,
    [key, state]: [string, NativePreviewState],
  ): NativeListedPreview => {
    const entry = entries.get(key);
    const running = entry?.running;
    const summary: NativeListedPreview = { state };
    if (key !== workspaceId) summary.previewId = key.slice(workspaceId.length + 1);
    if (entry && running && entry.targetId && !entry.controller.signal.aborted)
      summary.running = {
        targetId: entry.targetId,
        scriptName: nativeScriptName(entry),
        viewport: { ...running.viewport },
        viewOnly: running.viewOnly === true,
      };
    return summary;
  };
  const host = {
    factory,
    async acquireSourceMutation(
      workspaceId: string,
      signal: AbortSignal,
      options?: { waitForIdleMs?: number },
    ): Promise<() => void> {
      if (options?.waitForIdleMs !== undefined)
        return acquireSourceWhenIdle(workspaceId, signal, options.waitForIdleMs);
      if (closed || signal.aborted) throw new Error("NATIVE_TARGET_DENIED");
      const revision = registryRevision;
      const workspace = await deps.workspaces.get(workspaceId);
      const project = workspace?.projectId ? await deps.projects.get(workspace.projectId) : null;
      const sourceRoot = workspace
        ? await canonicalRoot(workspace.cwd, () => !closed && !signal.aborted)
        : null;
      if (
        !workspace ||
        workspace.archivedAt ||
        !project ||
        project.archivedAt ||
        !sourceRoot ||
        closed ||
        signal.aborted ||
        registryRevision !== revision
      )
        throw new Error("NATIVE_TARGET_DENIED");
      if (mutationBusy(workspaceId, sourceRoot, workspace.cwd))
        throw new Error("NATIVE_PREVIEW_BUSY");
      let complete!: () => void;
      const done = new Promise<void>((resolve) => {
        complete = resolve;
      });
      const reservation: SourceMutation = {
        projectId: project.projectId,
        root: sourceRoot,
        controller: new AbortController(),
        done,
        release() {
          if (sourceMutations.get(workspaceId) !== reservation) return;
          sourceMutations.delete(workspaceId);
          complete();
          notifyIdle();
        },
      };
      sourceMutations.set(workspaceId, reservation);
      for (const [key, failure] of failures)
        if (sourceRootsOverlap(failure.sourceRoot, sourceRoot)) failures.delete(key);
      return reservation.release;
    },
    async inspectBuildTarget(input: {
      workspaceId: string;
      targetId: string;
      includeFlutter?: boolean;
      signal: AbortSignal;
      authorize(): Promise<boolean>;
    }): Promise<(NativeBuildTargetSelection & { projectId: string; workspaceId: string }) | null> {
      const revision = registryRevision;
      const allowed = async () => {
        if (
          closed ||
          input.signal.aborted ||
          registryRevision !== revision ||
          !(await input.authorize())
        )
          return false;
        return !closed && !input.signal.aborted && registryRevision === revision;
      };
      if (!(await allowed())) throw new Error("NATIVE_TARGET_DENIED");
      const workspace = await deps.workspaces.get(input.workspaceId);
      const project = workspace?.projectId ? await deps.projects.get(workspace.projectId) : null;
      const root = workspace
        ? await canonicalRoot(
            workspace.cwd,
            () => !closed && !input.signal.aborted && registryRevision === revision,
          )
        : null;
      if (
        !workspace ||
        workspace.archivedAt ||
        !project ||
        project.archivedAt ||
        !root ||
        !(await allowed())
      )
        throw new Error("NATIVE_TARGET_DENIED");
      if (!deps.driver.inspectBuildTarget) return null;
      const result = await deps.driver.inspectBuildTarget({
        root: workspace.cwd,
        targetId: input.targetId,
        includeFlutter: input.includeFlutter,
        signal: input.signal,
        authorize: () => !closed && !input.signal.aborted && registryRevision === revision,
      });
      const current = await deps.workspaces.get(input.workspaceId);
      const currentProject = current?.projectId ? await deps.projects.get(current.projectId) : null;
      const currentRoot = current
        ? await canonicalRoot(
            current.cwd,
            () => !closed && !input.signal.aborted && registryRevision === revision,
          )
        : null;
      const placementCurrent = () =>
        Boolean(
          current &&
          !current.archivedAt &&
          currentProject &&
          !currentProject.archivedAt &&
          current.projectId === project.projectId &&
          current.cwd === workspace.cwd &&
          currentRoot === root,
        );
      if (!placementCurrent() || !(await allowed())) throw new Error("NATIVE_TARGET_DENIED");
      if (!result) return null;
      assertBuildTargetSelection(result, input.targetId, input.includeFlutter);
      return { ...result, projectId: project.projectId, workspaceId: workspace.workspaceId };
    },
    async readBuildStatus(input: NativeStatusRead): Promise<NativePreviewState[]> {
      return (await readSnapshots(input)).map(([, state]) => state);
    },
    /** `readBuildStatus` under the same checks, with what a caller needs to address each preview. */
    async listPreviews(input: NativeStatusRead): Promise<NativeListedPreview[]> {
      return (await readSnapshots(input)).map((snapshot) => listed(input.workspaceId, snapshot));
    },
    async agentAllowed(originPrincipalId: string, scope: NativeAgentGrantScope): Promise<boolean> {
      try {
        return (await originatorGrant(originPrincipalId, scope))();
      } catch {
        return false;
      }
    },
    /**
     * A channel for one agent: the same leases, input path and capture as a viewer's, admitted by
     * its originator's grant and by `current` on every operation. It is not a viewer for idle stop.
     */
    agentChannel(agent: { originPrincipalId: string; current(): boolean }) {
      return createChannel(async (_input, scope) => {
        if (!agent.current()) throw new Error("NATIVE_TARGET_DENIED");
        const granted = await originatorGrant(agent.originPrincipalId, scope);
        return () => agent.current() && granted();
      });
    },
    channel,
    // Only the OS-IPC local-owner mount composes this seam. Remote grants retain
    // the channel above; local viewing still requires the exact live app entry.
    localOwnerChannel: {
      ...localChannel,
      open(input: Parameters<typeof localChannel.open>[0]) {
        if (
          input.transport !== "local" ||
          !/^local-native-owner:[0-9a-f-]{36}$/u.test(input.principalId)
        )
          return Promise.reject(new Error("PREVIEW_ACCESS_DENIED"));
        return localChannel.open(input);
      },
    },
    targets: () =>
      [...entries.values()].flatMap((entry) =>
        entry.running && entry.targetId && !entry.controller.signal.aborted
          ? [
              {
                projectId: entry.projectId,
                workspaceId: entry.workspaceId,
                targetId: entry.targetId,
                scriptName: nativeScriptName(entry),
                title: "Native app",
              },
            ]
          : [],
      ),
    reconcileIdle() {
      for (const entry of entries.values()) entry.control?.reconcileIdle?.();
    },
    async dispose() {
      closed = true;
      notifyIdle();
      failures.clear();
      for (const reservation of sourceMutations.values()) reservation.controller.abort();
      unlistenWorkspace?.();
      unlistenProject?.();
      await Promise.all([...entries.values()].map(release));
    },
  };
  return host;
}
