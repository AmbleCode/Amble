import { randomUUID } from "node:crypto";
import { mkdir, realpath } from "node:fs/promises";
import { realpathSync } from "node:fs";
import path from "node:path";
import {
  LocalPublishConfigurationSchema,
  type LocalPublishConfiguration,
  type LocalPublishOperation,
  type LocalPublishRelease,
  type LocalPublishSnapshot,
  type LocalPublishAttempt,
  type LocalPublishServing,
} from "@getpaseo/protocol/local-publish";
import type { PreviewTarget } from "@getpaseo/protocol/preview-target";
import { LocalPublishError, LOCAL_PUBLISH_CODES, localPublishFailure } from "./errors.js";
import {
  LOCAL_PUBLISH_LIMITS,
  type ApprovedScope,
  type LocalPublishManager,
  type LocalPublishManagerOptions,
  type OwnedRuntime,
  type StoredApp,
  type StoredRelease,
  type StoredState,
  type StoredWorkspace,
} from "./types.js";
import { createLocalPublishStorage, emptyState, parseState } from "./store.js";
import {
  captureArtifact,
  downloadDescriptors,
  isUnchangedArtifact,
  measureArtifactStorage,
  readArtifactChunk,
  removeOwnedRelease,
  safeRelative,
  verifyDownloadManifest,
  readBuildArtifactFile,
  publicFile,
  PACKAGE_FILE,
} from "./artifacts.js";
import { runBuild } from "./process.js";
import { startReleaseRuntime } from "./runtime.js";
import { localPublishAppId, localPublishTarget, localPublishReleaseId } from "./targets.js";
import { createFixedRuntimes } from "./fixed-runtimes.js";
import { suggestLocalPublishRecipes } from "./recipes.js";
import { dueApps } from "./cadence.js";

const key = (workspaceId: string, appId: string) => JSON.stringify([workspaceId, appId]);
const summary = ({
  releaseId,
  createdAt,
  mode,
  fileCount,
  totalBytes,
}: StoredRelease): LocalPublishRelease => ({ releaseId, createdAt, mode, fileCount, totalBytes });
const sameScope = (a: ApprovedScope, b: ApprovedScope) =>
  a.projectId === b.projectId && a.cwd === b.cwd;
const ownApp = (workspace: StoredWorkspace | undefined, appId: string) =>
  workspace && Object.hasOwn(workspace.apps, appId) ? workspace.apps[appId] : undefined;
function appPreviewTargets(workspaceId: string, app: StoredApp, includeBuildVersions: boolean) {
  const latest = { ...localPublishTarget(workspaceId, app.config.appId), title: app.config.name };
  if (!includeBuildVersions) return [latest];
  const versions = [...app.releases, ...app.retained]
    .filter((release) => release.mode !== "files")
    .map((release) =>
      Object.assign(localPublishTarget(workspaceId, app.config.appId, release.releaseId), {
        title: app.config.name,
        buildVersion: {
          appId: app.config.appId,
          releaseId: release.releaseId,
          createdAt: release.createdAt,
        },
      }),
    )
    .filter((target) => target.scriptName.length <= 200);
  return [{ ...latest, buildVersion: { appId: app.config.appId } }, ...versions];
}
export function createLocalPublishManager(
  options: LocalPublishManagerOptions,
): LocalPublishManager {
  const root = path.join(options.paseoHome, "local-publish-v1");
  const storage = options.storage ?? createLocalPublishStorage(root);
  const limits = { ...LOCAL_PUBLISH_LIMITS, ...options.limits };
  const now = options.now ?? Date.now;
  const schedule =
    options.schedule ??
    ((callback: () => void, delay: number) => {
      const timer = setTimeout(callback, delay);
      timer.unref();
      return () => clearTimeout(timer);
    });
  let state: StoredState = emptyState();
  let initialized = false;
  let initializing: Promise<void> | null = null;
  let disposed = false;
  let closing = false;
  let mutation: Promise<unknown> = Promise.resolve();
  let pruning: Promise<void> | null = null;
  let cancelTimer: (() => void) | null = null;
  const runtimes = new Map<string, OwnedRuntime>();
  const starting = new Map<string, Promise<void>>();
  const startupControllers = new Map<string, AbortController>();
  const attempts = new Map<string, LocalPublishAttempt>();
  const servingErrors = new Map<string, ConstructorParameters<typeof LocalPublishError>[0]>();
  const requestedRoots = new Map<string, string>();
  const invalidScopes = new Set<string>();
  const listeners = new Set<(target: PreviewTarget) => void>();
  const buildReaders = new Map<string, number>();
  const disposers: Array<() => void> = [];
  let active: {
    workspaceId: string;
    appId: string;
    runId: string;
    revision: number;
    controller: AbortController;
    done: Promise<void>;
  } | null = null;
  const time = () => new Date(now()).toISOString();
  const fixed = createFixedRuntimes({
    limit: limits.fixedRuntimes,
    async release(target) {
      if (pruning) await pruning;
      await executionScope(target.workspaceId);
      const entry = await retainedTarget(target);
      if (!appRecord(target.workspaceId, entry.appId).servingEnabled)
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.STOPPED);
      if (entry.release.mode === "files")
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.INVALID_CONFIG);
      return entry.release;
    },
    async validate(target, release) {
      await executionScope(target.workspaceId);
      const entry = await retainedTarget(target);
      if (
        entry.release.releaseId !== release.releaseId ||
        !sameScope(entry.release.scope, release.scope) ||
        !appRecord(target.workspaceId, entry.appId).servingEnabled ||
        closing ||
        disposed
      )
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.STOPPED);
    },
    start: (target, release, signal, exited) =>
      startReleaseRuntime(root, target.workspaceId, release, limits, signal, exited),
    changed: emitTarget,
  });
  function workspaceRecord(workspaceId: string): StoredWorkspace | undefined {
    return Object.hasOwn(state.workspaces, workspaceId) ? state.workspaces[workspaceId] : undefined;
  }
  function appRecord(workspaceId: string, appId: string): StoredApp {
    const app = ownApp(workspaceRecord(workspaceId), appId);
    if (!app) throw new LocalPublishError(LOCAL_PUBLISH_CODES.INVALID_CONFIG);
    return app;
  }
  function emit(workspaceId: string, appId: string): void {
    emitTarget(localPublishTarget(workspaceId, appId));
  }
  function emitTarget(target: PreviewTarget): void {
    for (const listener of listeners) {
      try {
        listener(target);
      } catch {
        options.logger.warn({ code: LOCAL_PUBLISH_CODES.UNAVAILABLE }, "Local app observer failed");
      }
    }
  }
  function selectRelease(app: StoredApp, releaseId: string | null): void {
    if (releaseId && !app.releases.some((release) => release.releaseId === releaseId)) {
      const index = app.retained.findIndex((release) => release.releaseId === releaseId);
      if (index < 0) throw new LocalPublishError(LOCAL_PUBLISH_CODES.RELEASE_MISSING);
      app.releases.unshift(...app.retained.splice(index, 1));
    }
    app.currentReleaseId = releaseId;
    const current = app.releases.find((release) => release.releaseId === releaseId);
    const ordered = current
      ? [current, ...app.releases.filter((release) => release !== current)]
      : app.releases;
    const overflow = ordered.slice(limits.historyPerApp);
    if (app.retained.length + overflow.length > 4096)
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.CAPACITY);
    app.releases = ordered.slice(0, limits.historyPerApp);
    app.retained.push(...overflow);
  }
  function recoverSavedApp(app: StoredApp): boolean {
    let changed = false;
    if (
      app.currentReleaseId &&
      !app.releases.some((release) => release.releaseId === app.currentReleaseId) &&
      app.retained.some((release) => release.releaseId === app.currentReleaseId)
    ) {
      selectRelease(app, app.currentReleaseId);
      changed = true;
    }
    if (app.lastBuild?.status === "building") {
      app.lastBuild = {
        ...app.lastBuild,
        status: "failed",
        finishedAt: time(),
        code: LOCAL_PUBLISH_CODES.INTERRUPTED,
      };
      changed = true;
    }
    return changed;
  }
  function referencedRelease(workspaceId: string, releaseId: string): boolean {
    const workspace = workspaceRecord(workspaceId);
    if (
      buildReaders.has(key(workspaceId, releaseId)) ||
      fixed.references(workspaceId, releaseId) ||
      Object.entries(workspace?.apps ?? {}).some(([appId]) =>
        options.isReleasePinned?.(workspaceId, appId, releaseId),
      )
    )
      return true;
    if (
      Object.values(workspace?.apps ?? {}).some(
        (app) =>
          app.currentReleaseId === releaseId ||
          app.releases.some((release) => release.releaseId === releaseId),
      )
    )
      return true;
    if ([...runtimes.values()].some((runtime) => runtime.releaseId === releaseId)) return true;
    return [...starting.keys()].some(
      (slot) => (JSON.parse(slot) as [string, string])[0] === workspaceId,
    );
  }
  async function pruneUnusedArtifacts(): Promise<void> {
    if (pruning) return pruning;
    pruning = (async () => {
      for (const [workspaceId, workspace] of Object.entries(state.workspaces)) {
        const releases = [
          ...workspace.retained,
          ...Object.values(workspace.apps).flatMap((app) => app.retained),
        ];
        for (const release of releases) {
          if (disposed || closing) return;
          if (
            referencedRelease(workspaceId, release.releaseId) ||
            !(await isUnchangedArtifact(root, workspaceId, release, limits)) ||
            referencedRelease(workspaceId, release.releaseId)
          )
            continue;
          await removeOwnedRelease(root, workspaceId, release.releaseId);
          await save((draft) => {
            const current = draft.workspaces[workspaceId];
            if (!current) return;
            current.retained = current.retained.filter(
              (item) => item.releaseId !== release.releaseId,
            );
            for (const app of Object.values(current.apps))
              app.retained = app.retained.filter((item) => item.releaseId !== release.releaseId);
          });
        }
      }
    })().catch(() => {
      options.logger.warn({ code: LOCAL_PUBLISH_CODES.UNAVAILABLE }, "Local app cleanup deferred");
    });
    try {
      await pruning;
    } finally {
      pruning = null;
    }
  }
  async function save(
    action: (draft: StoredState) => void,
    assertAuthorized?: () => void,
  ): Promise<void> {
    const pending = mutation
      .catch(() => {})
      .then(async () => {
        if (disposed) throw new LocalPublishError(LOCAL_PUBLISH_CODES.UNAVAILABLE);
        assertAuthorized?.();
        const draft = structuredClone(state);
        action(draft);
        assertAuthorized?.();
        try {
          await storage.write(draft);
        } catch (error) {
          throw localPublishFailure(error, LOCAL_PUBLISH_CODES.SAVE_FAILED);
        }
        state = draft;
        return undefined;
      });
    mutation = pending;
    await pending;
  }
  async function restoreSelection(
    workspaceId: string,
    appId: string,
    failedReleaseId: string,
    previousReleaseId: string | null,
    previousServingEnabled: boolean,
    committedWorkspaceRevision: number,
  ): Promise<void> {
    await save((draft) => {
      const workspace = draft.workspaces[workspaceId];
      const app = ownApp(workspace, appId);
      if (!app || app.currentReleaseId !== failedReleaseId) return;
      selectRelease(app, previousReleaseId);
      // A queued Stop/configuration owns its newer preference. Compensation only
      // restores our own serving change when no later management save superseded it.
      if (workspace!.revision === committedWorkspaceRevision)
        app.servingEnabled = previousServingEnabled;
    });
  }
  function syncScopeValid(workspaceId: string): boolean {
    const stored = workspaceRecord(workspaceId);
    if (!stored || invalidScopes.has(workspaceId)) return false;
    try {
      return (
        realpathSync.native(requestedRoots.get(workspaceId) ?? stored.scope.cwd) ===
        stored.scope.cwd
      );
    } catch {
      return false;
    }
  }
  function assertRuntimeCurrent(
    workspaceId: string,
    controller: AbortController,
    runtime: OwnedRuntime,
  ): void {
    if (controller.signal.aborted || !syncScopeValid(workspaceId) || !runtime.alive())
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.SCOPE_DENIED);
  }
  async function resolveScope(
    workspaceId: string,
    permitReapproval = false,
  ): Promise<ApprovedScope> {
    const workspace = await options.workspaces.get(workspaceId);
    const project = workspace?.projectId ? await options.projects.get(workspace.projectId) : null;
    if (!workspace?.projectId || workspace.archivedAt || !project || project.archivedAt) {
      if (workspaceRecord(workspaceId)) invalidate(workspaceId);
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.SCOPE_DENIED);
    }
    let cwd: string;
    try {
      cwd = await realpath(workspace.cwd);
    } catch {
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.SCOPE_DENIED);
    }
    const scope = { projectId: workspace.projectId, cwd };
    const stored = workspaceRecord(workspaceId);
    requestedRoots.set(workspaceId, workspace.cwd);
    if (!permitReapproval && stored && !sameScope(stored.scope, scope)) {
      invalidate(workspaceId);
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.SCOPE_DENIED);
    }
    if (!permitReapproval && invalidScopes.has(workspaceId))
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.SCOPE_DENIED);
    return scope;
  }
  async function executionScope(workspaceId: string): Promise<ApprovedScope> {
    const scope = await resolveScope(workspaceId);
    try {
      await options.assertAutomationAllowed(workspaceId);
    } catch {
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.AUTOMATION_DENIED);
    }
    if (!sameScope(scope, await resolveScope(workspaceId)))
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.SCOPE_DENIED);
    return scope;
  }
  async function retire(workspaceId: string, appId: string): Promise<void> {
    await fixed.retire(workspaceId, appId);
    const runtime = runtimes.get(key(workspaceId, appId));
    runtimes.delete(key(workspaceId, appId));
    if (runtime) {
      emit(workspaceId, appId);
      await runtime.close();
    }
  }
  function invalidate(workspaceId: string): void {
    invalidScopes.add(workspaceId);
    void fixed.retire(workspaceId).catch(() => {});
    if (active?.workspaceId === workspaceId) active.controller.abort();
    for (const appId of Object.keys(workspaceRecord(workspaceId)?.apps ?? {})) {
      startupControllers.get(key(workspaceId, appId))?.abort();
      servingErrors.set(key(workspaceId, appId), LOCAL_PUBLISH_CODES.SCOPE_DENIED);
      void retire(workspaceId, appId).catch(() =>
        options.logger.warn(
          { code: LOCAL_PUBLISH_CODES.UNAVAILABLE },
          "Local app retirement failed",
        ),
      );
    }
    if (initialized && !disposed)
      void save((draft) => {
        const workspace = draft.workspaces[workspaceId];
        if (workspace)
          for (const app of Object.values(workspace.apps)) {
            app.automaticBuildsPaused = true;
            app.nextBuildAt = null;
          }
      })
        .then(armTimer)
        .catch(() => {});
  }
  async function snapshot(workspaceId: string, appId?: string): Promise<LocalPublishSnapshot> {
    const scope = await resolveScope(workspaceId);
    const stored = workspaceRecord(workspaceId);
    const apps = Object.entries(stored?.apps ?? {})
      .filter(([id]) => !appId || id === appId)
      .map(([id, app]) => {
        const runtime = runtimes.get(key(workspaceId, id));
        const error = servingErrors.get(key(workspaceId, id));
        let serving: LocalPublishServing = { state: "stopped" };
        if (runtime?.alive()) serving = { state: "running", releaseId: runtime.releaseId };
        else if (error) serving = { state: "failed", code: error };
        return {
          config: structuredClone(app.config),
          revision: app.revision,
          target: localPublishTarget(workspaceId, id),
          currentReleaseId: app.currentReleaseId,
          history: app.releases.map(summary),
          lastBuild: structuredClone(attempts.get(key(workspaceId, id)) ?? app.lastBuild),
          serving,
          automaticBuildsPaused: app.automaticBuildsPaused,
          nextBuildAt: app.nextBuildAt,
        };
      });
    return {
      workspaceId,
      revision: stored?.revision ?? 0,
      apps,
      suggestions: await suggestLocalPublishRecipes(scope.cwd),
    };
  }
  function armTimer(): void {
    cancelTimer?.();
    cancelTimer = null;
    if (disposed || closing || !initialized || active) return;
    const due = dueApps(state).find((entry) => !invalidScopes.has(entry.workspaceId));
    if (!due) return;
    cancelTimer = schedule(
      () => {
        cancelTimer = null;
        void runDue().catch(() => {});
      },
      Math.max(0, due.at - now()),
    );
  }
  async function runDue(): Promise<void> {
    if (disposed || closing || active) return;
    const due = dueApps(state).find(
      (entry) => entry.at <= now() && !invalidScopes.has(entry.workspaceId),
    );
    if (!due) {
      armTimer();
      return;
    }
    try {
      await beginBuild(due.workspaceId, due.appId);
    } catch (error) {
      const failure = localPublishFailure(error);
      await save((draft) => {
        const app = ownApp(draft.workspaces[due.workspaceId], due.appId);
        if (app) {
          app.automaticBuildsPaused = true;
          app.nextBuildAt = null;
        }
      }).catch(() => {});
      options.logger.warn({ code: failure.code }, "Automatic local app build did not start");
      armTimer();
    }
  }
  async function initialize(): Promise<void> {
    if (initialized) return;
    if (initializing) return initializing;
    initializing = (async () => {
      await mkdir(root, { recursive: true });
      const loaded = await storage.read();
      state = loaded === null ? emptyState() : parseState(loaded);
      const workspaces = Object.values(state.workspaces);
      if (
        workspaces.reduce((count, workspace) => count + Object.keys(workspace.apps).length, 0) >
          limits.appsPerHost ||
        workspaces.reduce(
          (count, workspace) =>
            count + workspace.retiredIds.length + Object.keys(workspace.apps).length,
          0,
        ) > limits.lifetimeIdsPerHost ||
        workspaces.some(
          (workspace) =>
            Object.keys(workspace.apps).length > limits.appsPerWorkspace ||
            workspace.retiredIds.length + Object.keys(workspace.apps).length >
              limits.lifetimeIdsPerWorkspace,
        )
      )
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.CAPACITY);
      let changed = false;
      for (const workspace of Object.values(state.workspaces))
        for (const app of Object.values(workspace.apps)) if (recoverSavedApp(app)) changed = true;
      if (changed) await storage.write(state);
      initialized = true;
      if (options.workspaces.subscribeToMutations)
        disposers.push(
          options.workspaces.subscribeToMutations((event) => {
            const stored = workspaceRecord(event.workspaceId);
            if (!stored) return;
            try {
              // A removal now carries the removed record, so the event kind decides, not its absence.
              if (
                event.kind !== "upsert" ||
                !event.workspace ||
                event.workspace.archivedAt ||
                event.workspace.projectId !== stored.scope.projectId ||
                realpathSync.native(event.workspace.cwd) !== stored.scope.cwd
              )
                invalidate(event.workspaceId);
            } catch {
              invalidate(event.workspaceId);
            }
          }),
        );
      if (options.projects.subscribeToMutations)
        disposers.push(
          options.projects.subscribeToMutations((event) => {
            if (event.project && !event.project.archivedAt) return;
            for (const [workspaceId, workspace] of Object.entries(state.workspaces))
              if (workspace.scope.projectId === event.projectId) invalidate(workspaceId);
          }),
        );
      for (const [workspaceId, workspace] of Object.entries(state.workspaces)) {
        if (closing) break;
        try {
          await resolveScope(workspaceId);
          for (const [appId, app] of Object.entries(workspace.apps))
            if (app.servingEnabled && app.currentReleaseId)
              await startRetained(workspaceId, appId).catch((error) => {
                servingErrors.set(key(workspaceId, appId), localPublishFailure(error).code);
              });
        } catch {
          invalidate(workspaceId);
        }
      }
      armTimer();
    })();
    try {
      await initializing;
    } catch (error) {
      initializing = null;
      throw localPublishFailure(error);
    }
  }
  async function configure(
    input: Extract<LocalPublishOperation, { operation: "configure" }>,
    assertAuthorized?: () => void,
  ): Promise<void> {
    const parsed = LocalPublishConfigurationSchema.safeParse(input.config);
    if (!parsed.success || !safeRelative(parsed.data.outputDirectory))
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.INVALID_CONFIG);
    const config = parsed.data;
    const scope = await resolveScope(input.workspaceId, true);
    assertAuthorized?.();
    const before = workspaceRecord(input.workspaceId);
    const scopeChanged = !!before && !sameScope(before.scope, scope);
    await save((draft) => {
      let workspace = Object.hasOwn(draft.workspaces, input.workspaceId)
        ? draft.workspaces[input.workspaceId]
        : undefined;
      if ((workspace?.revision ?? 0) !== input.expectedRevision)
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.STALE_CONFIG);
      if (!workspace) {
        workspace = { revision: 0, scope, apps: {}, retiredIds: [], retained: [] };
        Object.defineProperty(draft.workspaces, input.workspaceId, {
          value: workspace,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      }
      if (workspace.retiredIds.includes(config.appId))
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.INVALID_CONFIG);
      const existing = ownApp(workspace, config.appId);
      if (!existing) assertConfigurationCapacity(draft, workspace);
      if (scopeChanged)
        for (const app of Object.values(workspace.apps)) {
          app.automaticBuildsPaused = true;
          app.nextBuildAt = null;
          app.servingEnabled = false;
        }
      workspace.scope = scope;
      workspace.apps[config.appId] = configuredApp(config, existing, scopeChanged);
      workspace.revision++;
    }, assertAuthorized);
    if (
      active?.workspaceId === input.workspaceId &&
      (scopeChanged || active.appId === config.appId)
    )
      active.controller.abort();
    startupControllers.get(key(input.workspaceId, config.appId))?.abort();
    if (scopeChanged)
      for (const appId of Object.keys(before!.apps)) await retire(input.workspaceId, appId);
    invalidScopes.delete(input.workspaceId);
    armTimer();
  }
  function assertConfigurationCapacity(draft: StoredState, workspace: StoredWorkspace): void {
    const all = Object.values(draft.workspaces);
    if (
      Object.keys(workspace.apps).length >= limits.appsPerWorkspace ||
      all.reduce((sum, item) => sum + Object.keys(item.apps).length, 0) >= limits.appsPerHost ||
      Object.keys(workspace.apps).length + workspace.retiredIds.length >=
        limits.lifetimeIdsPerWorkspace ||
      all.reduce((sum, item) => sum + Object.keys(item.apps).length + item.retiredIds.length, 0) >=
        limits.lifetimeIdsPerHost
    )
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.CAPACITY);
  }
  function configuredApp(
    config: LocalPublishConfiguration,
    existing: StoredApp | undefined,
    scopeChanged: boolean,
  ): StoredApp {
    return {
      config: structuredClone(config),
      revision: (existing?.revision ?? 0) + 1,
      currentReleaseId: existing?.currentReleaseId ?? null,
      releases: existing?.releases ?? [],
      retained: existing?.retained ?? [],
      lastBuild: existing?.lastBuild ?? null,
      servingEnabled: !scopeChanged && (existing?.servingEnabled ?? false),
      automaticBuildsPaused: false,
      nextBuildAt:
        config.cadence.kind === "interval"
          ? new Date(now() + config.cadence.minutes * 60_000).toISOString()
          : null,
    };
  }
  async function beginBuild(
    workspaceId: string,
    appId: string,
    assertAuthorized?: () => void,
  ): Promise<string> {
    if (active) {
      if (active.workspaceId !== workspaceId || active.appId !== appId)
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.BUSY);
      const attempt = attempts.get(key(workspaceId, appId));
      if (attempt?.runId !== active.runId || attempt.status === "building") return active.runId;
      // That run already reported its result and is only cleaning up. Joining it
      // would answer this request without building anything.
      await active.done;
    }
    const scope = await executionScope(workspaceId);
    await pruneUnusedArtifacts();
    await measureArtifactStorage(root, limits);
    assertAuthorized?.();
    const app = appRecord(workspaceId, appId);
    const revision = app.revision;
    const config = structuredClone(app.config);
    const runId = randomUUID();
    const controller = new AbortController();
    // Reserve synchronously before any persistence await so two admitted requests
    // cannot both allocate host build capacity.
    const running = { workspaceId, appId, runId, revision, controller, done: Promise.resolve() };
    if (active) throw new LocalPublishError(LOCAL_PUBLISH_CODES.BUSY);
    active = running;
    cancelTimer?.();
    cancelTimer = null;
    const attempt: LocalPublishAttempt = { runId, startedAt: time(), status: "building" };
    let admitted = false;
    let authorityWithdrawn = false;
    try {
      await save((draft) => {
        const current = ownApp(draft.workspaces[workspaceId], appId);
        if (!current || current.revision !== revision)
          throw new LocalPublishError(LOCAL_PUBLISH_CODES.STALE_CONFIG);
        current.lastBuild = attempt;
      }, assertAuthorized);
      admitted = true;
      try {
        assertAuthorized?.();
      } catch (error) {
        authorityWithdrawn = true;
        throw error;
      }
      if (controller.signal.aborted || closing || disposed)
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.BUILD_CANCELED);
      attempts.set(key(workspaceId, appId), attempt);
      running.done = Promise.resolve().then(() => executeBuild(running, scope, config));
      void running.done.catch(() => {});
      return runId;
    } catch (error) {
      if (admitted) {
        const failed: LocalPublishAttempt = {
          ...attempt,
          status: authorityWithdrawn ? "failed" : "canceled",
          finishedAt: time(),
          code: authorityWithdrawn
            ? LOCAL_PUBLISH_CODES.SCOPE_DENIED
            : LOCAL_PUBLISH_CODES.BUILD_CANCELED,
        };
        attempts.set(key(workspaceId, appId), failed);
        await save((draft) => {
          const current = ownApp(draft.workspaces[workspaceId], appId);
          if (current?.lastBuild?.runId === runId) current.lastBuild = failed;
        }).catch(() => {});
      }
      if (active === running) active = null;
      armTimer();
      throw error;
    }
  }
  async function executeBuild(
    running: NonNullable<typeof active>,
    scope: ApprovedScope,
    config: LocalPublishConfiguration,
  ): Promise<void> {
    const { workspaceId, appId, runId, revision, controller } = running;
    const releaseId = randomUUID();
    let release: StoredRelease | null = null;
    let candidate: OwnedRuntime | null = null;
    let promoted = false;
    let durable = false;
    let previousReleaseId: string | null = null;
    let previousServingEnabled = false;
    let committedWorkspaceRevision = 0;
    let serverStartAttempted = false;
    try {
      if (config.buildCommand)
        await runBuild(config.buildCommand, scope.cwd, controller.signal, limits);
      if (!sameScope(scope, await executionScope(workspaceId)))
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.SCOPE_DENIED);
      release = await captureArtifact({
        root,
        workspaceId,
        releaseId,
        scope,
        config,
        limits,
        signal: controller.signal,
        createdAt: time(),
      });
      await measureArtifactStorage(root, limits, controller.signal);
      serverStartAttempted = release.mode === "server";
      candidate = await startReleaseRuntime(
        root,
        workspaceId,
        release,
        limits,
        controller.signal,
        () => runtimeExited(workspaceId, appId, releaseId),
      );
      await measureArtifactStorage(root, limits, controller.signal);
      if (
        !sameScope(scope, await executionScope(workspaceId)) ||
        controller.signal.aborted ||
        !candidate.alive()
      )
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.BUILD_CANCELED);
      const successful: LocalPublishAttempt = {
        runId,
        startedAt: attempts.get(key(workspaceId, appId))!.startedAt,
        finishedAt: time(),
        status: "succeeded",
      };
      const completed = release;
      await save((draft) => {
        const app = ownApp(draft.workspaces[workspaceId], appId);
        if (
          !app ||
          app.revision !== revision ||
          controller.signal.aborted ||
          !sameScope(draft.workspaces[workspaceId]!.scope, scope) ||
          !candidate!.alive()
        )
          throw new LocalPublishError(LOCAL_PUBLISH_CODES.BUILD_CANCELED);
        previousReleaseId = app.currentReleaseId;
        previousServingEnabled = app.servingEnabled;
        committedWorkspaceRevision = draft.workspaces[workspaceId]!.revision;
        app.releases.unshift(completed);
        selectRelease(app, releaseId);
        app.lastBuild = successful;
        app.servingEnabled = true;
        if (app.config.cadence.kind === "interval" && !app.automaticBuildsPaused)
          app.nextBuildAt = new Date(now() + app.config.cadence.minutes * 60_000).toISOString();
      });
      durable = true;
      assertRuntimeCurrent(workspaceId, controller, candidate);
      const previous = runtimes.get(key(workspaceId, appId));
      runtimes.set(key(workspaceId, appId), candidate);
      promoted = true;
      servingErrors.delete(key(workspaceId, appId));
      attempts.set(key(workspaceId, appId), successful);
      emit(workspaceId, appId);
      if (previous) await previous.close();
    } catch (error) {
      const failure = localPublishFailure(error);
      if (!promoted) {
        if (candidate) await candidate.close().catch(() => {});
        if (durable)
          await restoreSelection(
            workspaceId,
            appId,
            releaseId,
            previousReleaseId,
            previousServingEnabled,
            committedWorkspaceRevision,
          ).catch(() => {});
        else if (release && !serverStartAttempted)
          await removeOwnedRelease(root, workspaceId, releaseId).catch(() => {});
      }
      const attempt: LocalPublishAttempt = {
        runId,
        startedAt: attempts.get(key(workspaceId, appId))?.startedAt ?? time(),
        finishedAt: time(),
        status: failure.code === LOCAL_PUBLISH_CODES.BUILD_CANCELED ? "canceled" : "failed",
        code: failure.code,
      };
      attempts.set(key(workspaceId, appId), attempt);
      await save((draft) => {
        const app = ownApp(draft.workspaces[workspaceId], appId);
        if (app?.lastBuild?.runId === runId) {
          app.lastBuild = attempt;
          if (app.config.cadence.kind === "interval" && !app.automaticBuildsPaused)
            app.nextBuildAt = new Date(now() + app.config.cadence.minutes * 60_000).toISOString();
        }
      }).catch(() => {});
      options.logger.warn({ code: failure.code }, "Local app build failed");
    } finally {
      if (active === running) active = null;
      armTimer();
    }
  }
  function runtimeExited(workspaceId: string, appId: string, releaseId: string): void {
    const runtime = runtimes.get(key(workspaceId, appId));
    if (runtime?.releaseId !== releaseId) return;
    runtimes.delete(key(workspaceId, appId));
    servingErrors.set(key(workspaceId, appId), LOCAL_PUBLISH_CODES.START_FAILED);
    emit(workspaceId, appId);
    void runtime.close().catch(() => {});
  }
  async function startRetained(
    workspaceId: string,
    appId: string,
    selectedReleaseId?: string,
    assertAuthorized?: () => void,
    ownerStart = false,
  ): Promise<void> {
    const slot = key(workspaceId, appId);
    const pending = starting.get(slot);
    if (pending) {
      const pendingController = startupControllers.get(slot);
      await pending.catch(() => {});
      assertAuthorized?.();
      if (pendingController?.signal.aborted)
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.STOPPED);
      // The previous caller's authority and selected release are not this
      // caller's intent. Re-enter the normal checks after the shared work ends.
      return startRetained(workspaceId, appId, selectedReleaseId, assertAuthorized, ownerStart);
    }
    if (disposed || closing) throw new LocalPublishError(LOCAL_PUBLISH_CODES.UNAVAILABLE);
    const controller = new AbortController();
    startupControllers.set(slot, controller);
    const task = (async () => {
      if (ownerStart && active?.workspaceId === workspaceId)
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.BUSY);
      const scope = await executionScope(workspaceId);
      assertAuthorized?.();
      const app = appRecord(workspaceId, appId);
      if (!ownerStart && !app.servingEnabled)
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.STOPPED);
      const releaseId = selectedReleaseId ?? app.currentReleaseId;
      const release = app.releases.find((item) => item.releaseId === releaseId);
      if (!release || !sameScope(release.scope, scope))
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.RELEASE_MISSING);
      const prior = runtimes.get(slot);
      if (prior?.releaseId === releaseId && prior.alive()) return;
      const revision = app.revision;
      const previousReleaseId = app.currentReleaseId;
      const previousServingEnabled = app.servingEnabled;
      let committedWorkspaceRevision = 0;
      let durable = false;
      const candidate = await startReleaseRuntime(
        root,
        workspaceId,
        release,
        limits,
        controller.signal,
        () => runtimeExited(workspaceId, appId, release.releaseId),
      );
      try {
        await measureArtifactStorage(root, limits, controller.signal);
        if (!sameScope(scope, await executionScope(workspaceId)))
          throw new LocalPublishError(LOCAL_PUBLISH_CODES.SCOPE_DENIED);
        await save((draft) => {
          const current = ownApp(draft.workspaces[workspaceId], appId);
          if (
            !current ||
            current.revision !== revision ||
            controller.signal.aborted ||
            !candidate.alive()
          )
            throw new LocalPublishError(LOCAL_PUBLISH_CODES.STALE_CONFIG);
          selectRelease(current, release.releaseId);
          current.servingEnabled = true;
          if (ownerStart) draft.workspaces[workspaceId]!.revision++;
          committedWorkspaceRevision = draft.workspaces[workspaceId]!.revision;
        }, assertAuthorized);
        durable = true;
        assertAuthorized?.();
        assertRuntimeCurrent(workspaceId, controller, candidate);
        runtimes.set(slot, candidate);
        servingErrors.delete(slot);
        emit(workspaceId, appId);
        if (prior) await prior.close();
      } catch (error) {
        await candidate.close();
        if (durable)
          await restoreSelection(
            workspaceId,
            appId,
            release.releaseId,
            previousReleaseId,
            previousServingEnabled,
            committedWorkspaceRevision,
          ).catch(() => {});
        throw error;
      }
    })();
    starting.set(slot, task);
    try {
      await task;
    } finally {
      if (starting.get(slot) === task) starting.delete(slot);
      if (startupControllers.get(slot) === controller) startupControllers.delete(slot);
    }
  }
  async function retainedTarget(
    target: PreviewTarget,
    releaseId?: string,
  ): Promise<{ appId: string; release: StoredRelease }> {
    if (disposed || closing) throw new LocalPublishError(LOCAL_PUBLISH_CODES.UNAVAILABLE);
    const appId = localPublishAppId(target);
    if (!appId) throw new LocalPublishError(LOCAL_PUBLISH_CODES.INVALID_CONFIG);
    const scope = await resolveScope(target.workspaceId);
    const app = appRecord(target.workspaceId, appId);
    const pinned = localPublishReleaseId(target);
    if (pinned && releaseId && pinned !== releaseId)
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.RELEASE_MISSING);
    const release = [...app.releases, ...app.retained].find(
      (item) => item.releaseId === (pinned ?? releaseId ?? app.currentReleaseId),
    );
    if (!release || !sameScope(release.scope, scope))
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.RELEASE_MISSING);
    return { appId, release };
  }
  async function stopApp(
    workspaceId: string,
    appId: string,
    expectedRevision: number | undefined,
    assertAuthorized?: () => void,
  ): Promise<void> {
    await save((draft) => {
      const workspace = draft.workspaces[workspaceId]!;
      if (expectedRevision !== undefined && workspace.revision !== expectedRevision)
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.STALE_CONFIG);
      const current = ownApp(workspace, appId);
      if (!current) throw new LocalPublishError(LOCAL_PUBLISH_CODES.INVALID_CONFIG);
      if (expectedRevision !== undefined) {
        if (workspace.retained.length + current.releases.length + current.retained.length > 4096)
          throw new LocalPublishError(LOCAL_PUBLISH_CODES.CAPACITY);
        workspace.retiredIds.push(appId);
        workspace.retained.push(...current.releases, ...current.retained);
        delete workspace.apps[appId];
      } else {
        current.servingEnabled = false;
        current.automaticBuildsPaused = true;
        current.nextBuildAt = null;
      }
      workspace.revision++;
    }, assertAuthorized);
    if (active?.workspaceId === workspaceId && active.appId === appId) active.controller.abort();
    startupControllers.get(key(workspaceId, appId))?.abort();
    await retire(workspaceId, appId);
    emit(workspaceId, appId);
    armTimer();
  }
  const manager: LocalPublishManager = {
    initialize,
    async withBuildRelease(target, releaseId, assertAuthorized, consume) {
      target = structuredClone(target);
      await assertAuthorized();
      await initialize();
      if (pruning) await pruning;
      await assertAuthorized();
      const entry = await retainedTarget(target, releaseId);
      if (
        entry.release.mode === "files" ||
        entry.release.files.some(
          (file) =>
            !safeRelative(file.name) ||
            PACKAGE_FILE.test(file.name) ||
            (entry.release.mode === "static" && !publicFile(file.name)),
        )
      )
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_DENIED);
      const slot = key(target.workspaceId, releaseId);
      buildReaders.set(slot, (buildReaders.get(slot) ?? 0) + 1);
      let closed = false;
      const assertCurrent = async () => {
        await assertAuthorized();
        if (closed) throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_DENIED);
        const current = await retainedTarget(target, releaseId);
        if (
          current.release.releaseId !== entry.release.releaseId ||
          JSON.stringify(current.release.files) !== JSON.stringify(entry.release.files)
        )
          throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
        await assertAuthorized();
      };
      try {
        await assertCurrent();
        const result = await consume({
          release: {
            releaseId,
            createdAt: entry.release.createdAt,
            mode: entry.release.mode as "static" | "server",
            spaFallback:
              entry.release.config.mode === "static" && (entry.release.config.spaFallback ?? false),
            files: entry.release.files.map(({ name, size, sha256 }) => ({ name, size, sha256 })),
          },
          assertCurrent,
          async readFile(name, signal) {
            await assertCurrent();
            const bytes = await readBuildArtifactFile(
              root,
              target.workspaceId,
              entry.release,
              name,
              signal,
            );
            await assertCurrent();
            return bytes;
          },
        });
        await assertCurrent();
        return result;
      } finally {
        closed = true;
        const remaining = (buildReaders.get(slot) ?? 1) - 1;
        if (remaining) buildReaders.set(slot, remaining);
        else buildReaders.delete(slot);
      }
    },
    async manage(input, authority) {
      await initialize();
      if (disposed || closing) throw new LocalPublishError(LOCAL_PUBLISH_CODES.UNAVAILABLE);
      const assertAuthorized = authority?.assertAuthorized;
      assertAuthorized?.();
      if (input.operation === "inspect")
        return { snapshot: await snapshot(input.workspaceId, input.appId) };
      if (input.operation === "configure") {
        await configure(input, assertAuthorized);
        return { snapshot: await snapshot(input.workspaceId) };
      }
      await resolveScope(input.workspaceId);
      assertAuthorized?.();
      const app = appRecord(input.workspaceId, input.appId);
      if (input.operation === "build") {
        const acceptedRunId = await beginBuild(input.workspaceId, input.appId, assertAuthorized);
        return { snapshot: await snapshot(input.workspaceId), acceptedRunId };
      }
      if (input.operation === "start" || input.operation === "rollback") {
        await startRetained(
          input.workspaceId,
          input.appId,
          input.operation === "rollback" ? input.releaseId : undefined,
          assertAuthorized,
          true,
        );
        return { snapshot: await snapshot(input.workspaceId) };
      }
      if (input.operation === "stop" || input.operation === "remove") {
        await stopApp(
          input.workspaceId,
          input.appId,
          input.operation === "remove" ? input.expectedRevision : undefined,
          assertAuthorized,
        );
        return { snapshot: await snapshot(input.workspaceId) };
      }
      const target = localPublishTarget(input.workspaceId, app.config.appId);
      if (input.operation === "download-files") {
        const files = await manager.listDownloadFiles(target, input.releaseId);
        assertAuthorized?.();
        return { snapshot: await snapshot(input.workspaceId), files };
      }
      if (input.operation === "download-chunk") {
        const chunk = await manager.readDownloadChunk(
          target,
          input.releaseId,
          input.fileId,
          input.offset,
          input.length,
        );
        assertAuthorized?.();
        return { snapshot: await snapshot(input.workspaceId), chunk };
      }
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.INVALID_CONFIG);
    },
    async isConfiguredTarget(target) {
      try {
        await initialize();
        const appId = localPublishAppId(target);
        if (!appId) return false;
        await resolveScope(target.workspaceId);
        if (localPublishReleaseId(target)) await retainedTarget(target);
        return !!ownApp(workspaceRecord(target.workspaceId), appId);
      } catch {
        return false;
      }
    },
    resolvePreviewRuntime(target) {
      const appId = localPublishAppId(target);
      if (!appId || disposed || !syncScopeValid(target.workspaceId)) return null;
      const runtime = localPublishReleaseId(target)
        ? fixed.resolve(target)
        : runtimes.get(key(target.workspaceId, appId));
      return runtime?.alive()
        ? { port: runtime.port, runtimeId: runtime.runtimeId, releaseId: runtime.releaseId }
        : null;
    },
    async interactivePreviewAvailable(target) {
      try {
        await initialize();
        const appId = localPublishAppId(target);
        if (!appId) return false;
        await resolveScope(target.workspaceId);
        const app = ownApp(workspaceRecord(target.workspaceId), appId);
        if (localPublishReleaseId(target)) {
          const entry = await retainedTarget(target);
          return !!app?.servingEnabled && entry.release.mode !== "files";
        }
        const runtime = runtimes.get(key(target.workspaceId, appId));
        const release = app?.releases.find((item) => item.releaseId === runtime?.releaseId);
        return !!runtime?.alive() && !!release && release.mode !== "files";
      } catch {
        return false;
      }
    },
    async ensureServing(target, assertAuthorized) {
      await initialize();
      if (pruning) await pruning;
      const appId = localPublishAppId(target);
      if (!appId) throw new LocalPublishError(LOCAL_PUBLISH_CODES.INVALID_CONFIG);
      if (localPublishReleaseId(target)) await fixed.ensure(target, assertAuthorized);
      else {
        await assertAuthorized?.();
        await startRetained(target.workspaceId, appId);
        await assertAuthorized?.();
      }
    },
    async listPreviewTargets(includeBuildVersions = false) {
      await initialize();
      const targets: Awaited<ReturnType<LocalPublishManager["listPreviewTargets"]>> = [];
      for (const [workspaceId, workspace] of Object.entries(state.workspaces)) {
        try {
          await resolveScope(workspaceId);
          for (const app of Object.values(workspace.apps))
            targets.push(...appPreviewTargets(workspaceId, app, includeBuildVersions));
        } catch {}
      }
      return targets;
    },
    async listDownloadFiles(target, releaseId) {
      const entry = await retainedTarget(target, releaseId);
      await verifyDownloadManifest(root, target.workspaceId, entry.release);
      const files = downloadDescriptors(entry.release);
      const current = await retainedTarget(target, entry.release.releaseId);
      if (current.release !== entry.release)
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
      return files;
    },
    async readDownloadChunk(target, releaseId, fileId, offset, length) {
      const entry = await retainedTarget(target, releaseId);
      const chunk = await readArtifactChunk(
        root,
        target.workspaceId,
        entry.release,
        fileId,
        offset,
        length,
        limits,
      );
      const current = await retainedTarget(target, releaseId);
      if (current.release !== entry.release)
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
      return chunk;
    },
    subscribeTargetChanges(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async dispose() {
      if (disposed) return;
      closing = true;
      cancelTimer?.();
      cancelTimer = null;
      active?.controller.abort();
      for (const controller of startupControllers.values()) controller.abort();
      // Finish the already-owned cancellation bookkeeping before closing storage.
      // `closing` prevents that work from rearming the already-canceled timer.
      if (active) await active.done;
      if (pruning) await pruning;
      disposed = true;
      await fixed.dispose();
      for (const dispose of disposers) dispose();
      await Promise.allSettled(starting.values());
      await Promise.allSettled([...runtimes.values()].map((runtime) => runtime.close()));
      runtimes.clear();
      listeners.clear();
    },
  };
  return manager;
}
