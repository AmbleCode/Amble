// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { verifyPreviewService } from "../../../features/app-development/app-preview/index.js";
import type { AppIdleRegistry } from "../../../features/preview-lifecycle/app-idle/index.js";
import { randomUUID } from "node:crypto";
import { type WorkspaceRuntimeStore } from "../../workspace-runtime-store/index.js";
import type pino from "pino";
import type {
  ScriptStatusUpdateMessage,
  SessionOutboundMessage,
  StartWorkspaceScriptRequest,
  WorkspaceDescriptorPayload,
  WorkspaceScriptPayload,
  WorkspaceScriptExecutionSummary,
  WorkspaceScriptExecutionDetail,
} from "../../messages.js";
import type { TerminalManager } from "../../../terminal/terminal-manager.js";
import type { ServiceProxySubsystem } from "../../service-proxy.js";
import type { WorkspaceScriptRuntimeStore } from "../../workspace-script-runtime-store.js";
import type { ScriptHealthState } from "../../script-health-monitor.js";
import type {
  PersistedProjectRecord,
  PersistedWorkspaceRecord,
  ProjectRegistry,
  WorkspaceRegistry,
} from "../../workspace-registry.js";
import type {
  SpawnWorkspaceScriptOptions,
  WorktreeScriptResult,
} from "../../worktree-bootstrap.js";
import {
  buildWorkspaceScriptPayloads,
  readPaseoConfigForProjection,
} from "../../script-status-projection.js";
import { deriveProjectServiceSlug, deriveProjectSlug } from "../../workspace-git-metadata.js";
import type { PaseoServicePortAllocation } from "@getpaseo/protocol/paseo-config-schema";
import {
  getScriptConfigs,
  isServiceScript,
  readWorkspaceScriptConfig,
} from "../../../utils/worktree.js";

type WorkspaceScriptsPayload = WorkspaceDescriptorPayload["scripts"];

/**
 * The service-proxy-backed scripts a workspace exposes: build the scripts payload
 * snapshot, publish a script_status_update to every client, and start a script.
 *
 * The workspace descriptor builder, the script-status emission path, and the
 * start-script RPC all funnel through one assembly of buildWorkspaceScriptPayloads'
 * inputs and one "scripts available on this daemon?" guard, instead of duplicating
 * that assembly and guard across the session.
 */
export interface WorkspaceScriptsService {
  buildSnapshot(
    workspace: PersistedWorkspaceRecord,
    project?: PersistedProjectRecord | null,
  ): Promise<WorkspaceScriptsPayload>;
  emitStatusUpdate(workspaceId: string, workspaceDirectory: string): Promise<void>;
  list(workspaceId: string, verifyPreview?: boolean): Promise<WorkspaceScriptPayload[]>;
  isConfiguredService(target: { workspaceId: string; scriptName: string }): Promise<boolean>;
  listExecutions(
    workspaceId: string,
    scriptName: string,
  ): Promise<WorkspaceScriptExecutionSummary[]>;
  getExecution(input: {
    workspaceId: string;
    scriptName: string;
    executionId: string;
  }): Promise<WorkspaceScriptExecutionDetail>;
  launch(input: {
    workspaceId: string;
    scriptName: string;
    requireService?: boolean;
  }): Promise<WorkspaceScriptPayload>;
  stop(input: {
    workspaceId: string;
    scriptName: string;
    requireService?: boolean;
  }): Promise<WorkspaceScriptPayload>;
  keepRunning(input: { workspaceId: string; scriptName: string }): Promise<WorkspaceScriptPayload>;
  start(request: StartWorkspaceScriptRequest, options?: { requireService: boolean }): Promise<void>;
  dispose(): void;
}

export function createWorkspaceScriptsService(deps: {
  serviceProxy: ServiceProxySubsystem | null;
  scriptRuntimeStore: WorkspaceScriptRuntimeStore | null;
  terminalManager: TerminalManager | null;
  workspaceRegistry: Pick<WorkspaceRegistry, "get">;
  projectRegistry: Pick<ProjectRegistry, "get">;
  workspaceRuntimeStore: Pick<WorkspaceRuntimeStore, "get">;
  getDaemonTcpPort: (() => number | null) | null;
  getDaemonTcpHost: (() => string | null) | null;
  serviceProxyPublicBaseUrl: string | null;
  resolveScriptHealth: ((hostname: string) => ScriptHealthState | null) | null;
  getGlobalServicePorts: () => Promise<PaseoServicePortAllocation | undefined>;
  logger: pino.Logger;
  emit: (message: SessionOutboundMessage) => void;
  // Script status is daemon state, so it reaches every client, not only the requester.
  publishStatusUpdate: (message: ScriptStatusUpdateMessage) => void;
  spawnWorkspaceScript: (options: SpawnWorkspaceScriptOptions) => Promise<WorktreeScriptResult>;
  assertAutomationAllowed: (workspaceId: string) => Promise<void>;
  appIdle?: AppIdleRegistry;
  // Capture the requesting source before async work; bind only its resolved target.
  captureInactivityRoute?(): (target: {
    workspaceId: string;
    projectId: string;
    scriptName: string;
  }) => import("../../../features/preview-lifecycle/app-idle/index.js").AppIdleActor;
}): WorkspaceScriptsService {
  const {
    serviceProxy,
    scriptRuntimeStore,
    terminalManager,
    workspaceRegistry,
    projectRegistry,
    workspaceRuntimeStore,
    getDaemonTcpPort,
    getDaemonTcpHost,
    serviceProxyPublicBaseUrl,
    resolveScriptHealth,
    getGlobalServicePorts,
    logger,
    emit,
    publishStatusUpdate,
    spawnWorkspaceScript,
    assertAutomationAllowed,
  } = deps;
  const verificationLifetime = new AbortController();

  function resolveGitMetadata(
    workspace: PersistedWorkspaceRecord,
    project: { projectId: string; rootPath: string } | null,
  ) {
    const snapshot = workspaceRuntimeStore.get(workspace.cwd);
    const currentBranch = snapshot?.git.currentBranch ?? workspace.branch ?? null;
    if (project) {
      return {
        projectSlug: deriveProjectServiceSlug(project),
        currentBranch,
      };
    }
    return {
      projectSlug: deriveProjectSlug(
        workspace.cwd,
        snapshot?.git.isGit ? snapshot.git.remoteUrl : null,
      ),
      currentBranch,
    };
  }

  async function buildSnapshot(
    workspace: PersistedWorkspaceRecord,
    project: PersistedProjectRecord | null = null,
  ): Promise<WorkspaceScriptsPayload> {
    if (!serviceProxy || !scriptRuntimeStore) {
      return [];
    }
    const scripts = buildWorkspaceScriptPayloads({
      workspaceId: workspace.workspaceId,
      workspaceDirectory: workspace.cwd,
      paseoConfig: await readPaseoConfigForProjection(workspace.cwd, logger),
      serviceProxy,
      runtimeStore: scriptRuntimeStore,
      daemonPort: getDaemonTcpPort?.() ?? null,
      serviceProxyPublicBaseUrl,
      gitMetadata: resolveGitMetadata(workspace, project),
      resolveHealth: resolveScriptHealth ?? undefined,
    });
    function projectIdleStatus(script: (typeof scripts)[number]) {
      if (script.type !== "service") return script;
      const idle = deps.appIdle?.snapshot(
        { workspaceId: workspace.workspaceId, scriptName: script.scriptName },
        script.lifecycle === "running" ? (script.terminalId ?? undefined) : undefined,
      );
      return idle
        ? {
            ...script,
            ...(script.lifecycle === "running" ? { idleDeadlineAt: idle.deadlineAt } : {}),
            ...(script.lifecycle === "running" && idle.stopFailed ? { idleStopFailed: true } : {}),
            ...(script.lifecycle === "stopped" && idle.stoppedForIdle ? { idleStopped: true } : {}),
          }
        : script;
    }
    return scripts.map(projectIdleStatus);
  }

  async function emitStatusUpdate(workspaceId: string, _workspaceDirectory: string): Promise<void> {
    try {
      const workspace = await workspaceRegistry.get(workspaceId);
      if (!workspace) return;
      const project = await projectRegistry.get(workspace.projectId);
      publishStatusUpdate({
        type: "script_status_update",
        payload: { workspaceId, scripts: await buildSnapshot(workspace, project) },
      });
    } catch (error) {
      logger.warn({ err: error, workspaceId }, "Failed to project workspace script status");
    }
  }

  async function getWorkspace(workspaceId: string) {
    const workspace = await workspaceRegistry.get(workspaceId);
    if (!workspace) {
      throw new Error(`Workspace not found: ${workspaceId}`);
    }
    return workspace;
  }

  function requireAvailable(): {
    serviceProxy: ServiceProxySubsystem;
    runtimeStore: WorkspaceScriptRuntimeStore;
    terminalManager: TerminalManager;
  } {
    if (!terminalManager || !serviceProxy || !scriptRuntimeStore) {
      throw new Error("Workspace scripts are not available on this daemon");
    }
    return { serviceProxy, runtimeStore: scriptRuntimeStore, terminalManager };
  }

  async function listExecutions(
    workspaceId: string,
    scriptName: string,
  ): Promise<WorkspaceScriptExecutionSummary[]> {
    if (!scriptRuntimeStore) throw new Error("WORKSPACE_SCRIPT_EXECUTIONS_UNAVAILABLE");
    if (!(await workspaceRegistry.get(workspaceId)))
      throw new Error("WORKSPACE_SCRIPT_WORKSPACE_NOT_FOUND");
    await scriptRuntimeStore.waitForPreviousExecutionCapture({ workspaceId, scriptName });
    return scriptRuntimeStore.listExecutions(workspaceId, scriptName);
  }

  async function getExecution(input: {
    workspaceId: string;
    scriptName: string;
    executionId: string;
  }): Promise<WorkspaceScriptExecutionDetail> {
    if (!scriptRuntimeStore) throw new Error("WORKSPACE_SCRIPT_EXECUTIONS_UNAVAILABLE");
    if (!(await workspaceRegistry.get(input.workspaceId)))
      throw new Error("WORKSPACE_SCRIPT_WORKSPACE_NOT_FOUND");
    const execution = scriptRuntimeStore.getExecution(input.workspaceId, input.executionId);
    if (!execution || execution.scriptName !== input.scriptName)
      throw new Error("WORKSPACE_SCRIPT_EXECUTION_NOT_FOUND");
    await scriptRuntimeStore.waitForExecutionCapture(input.executionId);
    const settled = scriptRuntimeStore.getExecution(input.workspaceId, input.executionId);
    if (!settled || settled.scriptName !== input.scriptName)
      throw new Error("WORKSPACE_SCRIPT_EXECUTION_NOT_FOUND");
    return settled;
  }

  async function list(
    workspaceId: string,
    verifyPreview = false,
  ): Promise<WorkspaceScriptPayload[]> {
    const available = requireAvailable();
    const workspace = await getWorkspace(workspaceId);
    const project = await projectRegistry.get(workspace.projectId);
    const scripts = await buildSnapshot(workspace, project);
    if (!verifyPreview) return scripts;
    return Promise.all(
      scripts.map(async (script) => {
        if (script.type !== "service") return script;
        const verification = await verifyPreviewService(() => {
          const runtime = available.runtimeStore.get({
            workspaceId,
            scriptName: script.scriptName,
          });
          if (
            runtime?.lifecycle !== "running" ||
            runtime.type !== "service" ||
            !available.terminalManager.getTerminal(runtime.terminalId)
          )
            return null;
          const route = available.serviceProxy
            .getWorkspaceHealthTargets(workspaceId)
            .find((entry) => entry.scriptName === script.scriptName);
          return route
            ? { hostname: route.hostname, port: route.port, terminalId: runtime.terminalId }
            : null;
        }, verificationLifetime.signal);
        script.verification = verification;
        return script;
      }),
    );
  }

  async function launchProcess(input: {
    workspaceId: string;
    scriptName: string;
    requireService?: boolean;
  }) {
    const available = requireAvailable();
    const bindActorRoute = deps.captureInactivityRoute?.();
    const globalServicePorts = await getGlobalServicePorts();
    const workspace = await getWorkspace(input.workspaceId);
    await assertAutomationAllowed(workspace.workspaceId);
    const project = await projectRegistry.get(workspace.projectId);
    const gitMetadata = resolveGitMetadata(workspace, project);
    const result = await spawnWorkspaceScript({
      repoRoot: workspace.cwd,
      workspaceId: workspace.workspaceId,
      projectSlug: gitMetadata.projectSlug,
      branchName: gitMetadata.currentBranch,
      scriptName: input.scriptName,
      daemonPort: getDaemonTcpPort?.() ?? null,
      daemonListenHost: getDaemonTcpHost?.() ?? null,
      serviceProxyPublicBaseUrl,
      serviceProxy: available.serviceProxy,
      runtimeStore: available.runtimeStore,
      terminalManager: available.terminalManager,
      globalServicePorts,
      logger,
      requireService: input.requireService,
      onLifecycleChanged: () => {
        const current = available.runtimeStore.get({
          workspaceId: workspace.workspaceId,
          scriptName: input.scriptName,
        });
        if (current?.lifecycle === "stopped")
          deps.appIdle?.finish(
            { workspaceId: workspace.workspaceId, scriptName: input.scriptName },
            current.terminalId,
          );
        void emitStatusUpdate(workspace.workspaceId, workspace.cwd);
      },
    });
    const runtime = available.runtimeStore.get({
      workspaceId: workspace.workspaceId,
      scriptName: input.scriptName,
    });
    if (
      runtime?.lifecycle === "running" &&
      runtime.type === "service" &&
      runtime.terminalId === result.terminalId
    )
      deps.appIdle?.begin(
        { workspaceId: workspace.workspaceId, scriptName: input.scriptName },
        runtime.terminalId,
        bindActorRoute?.({
          workspaceId: workspace.workspaceId,
          projectId: workspace.projectId,
          scriptName: input.scriptName,
        }),
      );
    return { workspace, project, terminalId: result.terminalId };
  }

  async function launch(input: {
    workspaceId: string;
    scriptName: string;
    requireService?: boolean;
  }): Promise<WorkspaceScriptPayload> {
    try {
      const { workspace, project } = await launchProcess(input);
      const script = (await buildSnapshot(workspace, project)).find(
        (entry) => entry.scriptName === input.scriptName,
      );
      if (!script) {
        throw new Error(`Script '${input.scriptName}' did not produce a status record`);
      }
      void emitStatusUpdate(workspace.workspaceId, workspace.cwd);
      return script;
    } catch (error) {
      const errorCode = "PREVIEW_LAUNCH_FAILED";
      emit({
        type: "activity_log",
        payload: {
          id: randomUUID(),
          timestamp: new Date(),
          type: "error",
          content: `${errorCode}: Unable to start the app service. Check its command and dependencies.`,
          metadata: {
            appLaunchFailed: true,
            errorCode,
            workspaceId: input.workspaceId,
            scriptName: input.scriptName,
          },
        },
      });
      throw error;
    }
  }

  async function stop(input: {
    workspaceId: string;
    scriptName: string;
    requireService?: boolean;
  }): Promise<WorkspaceScriptPayload> {
    const available = requireAvailable();
    const workspace = await getWorkspace(input.workspaceId);
    const project = await projectRegistry.get(workspace.projectId);
    const runtime = available.runtimeStore.get(input);
    if (!runtime || runtime.lifecycle !== "running") {
      throw new Error(`Script '${input.scriptName}' is not running`);
    }
    if (!available.terminalManager.getTerminal(runtime.terminalId)) {
      throw new Error(`Terminal for script '${input.scriptName}' is no longer available`);
    }

    if (
      input.requireService &&
      (runtime?.type !== "service" ||
        !(await buildSnapshot(workspace, project)).some(
          (script) => script.scriptName === input.scriptName && script.type === "service",
        ))
    )
      throw new Error("CONFIGURED_SERVICE_REQUIRED");
    deps.appIdle?.finish(input, runtime.terminalId);
    // The launcher's terminal exit listener owns route removal and runtime state updates.
    await available.terminalManager.killTerminalAndWait(runtime.terminalId);

    const script = (await buildSnapshot(workspace, project)).find(
      (entry) => entry.scriptName === input.scriptName,
    );
    if (!script) {
      throw new Error(`Script '${input.scriptName}' did not produce a status record`);
    }
    void emitStatusUpdate(workspace.workspaceId, workspace.cwd);
    return script;
  }

  async function keepRunning(input: { workspaceId: string; scriptName: string }) {
    const available = requireAvailable();
    const workspace = await getWorkspace(input.workspaceId);
    await assertAutomationAllowed(workspace.workspaceId);
    const project = await projectRegistry.get(workspace.projectId);
    const runtime = available.runtimeStore.get(input);
    const snapshot = await buildSnapshot(workspace, project);
    if (
      runtime?.type !== "service" ||
      runtime.lifecycle !== "running" ||
      !snapshot.some(
        (script) => script.scriptName === input.scriptName && script.type === "service",
      ) ||
      !deps.appIdle?.activity(input, runtime.terminalId)
    )
      throw new Error("PREVIEW_KEEP_RUNNING_DENIED");
    const script = (await buildSnapshot(workspace, project)).find(
      (entry) => entry.scriptName === input.scriptName,
    );
    if (!script) throw new Error("PREVIEW_KEEP_RUNNING_DENIED");
    return script;
  }

  async function start(
    request: StartWorkspaceScriptRequest,
    options?: { requireService: boolean },
  ): Promise<void> {
    try {
      const { workspace, terminalId } = await launchProcess({
        ...request,
        requireService: options?.requireService,
      });
      void emitStatusUpdate(workspace.workspaceId, workspace.cwd);
      emit({
        type: "start_workspace_script_response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          scriptName: request.scriptName,
          terminalId,
          error: null,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to start workspace script";
      logger.error(
        { err: error, workspaceId: request.workspaceId, scriptName: request.scriptName },
        "Failed to start workspace script",
      );
      emit({
        type: "start_workspace_script_response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          scriptName: request.scriptName,
          terminalId: null,
          error: message,
        },
      });
    }
  }

  return {
    buildSnapshot,
    emitStatusUpdate,
    list,
    listExecutions,
    getExecution,
    isConfiguredService: async (target) => {
      requireAvailable();
      const workspace = await getWorkspace(target.workspaceId);
      // Explicit scripts override discovered defaults. Admission needs their live
      // type, not the task catalog, service URLs, health or idle presentation.
      const saved = await readWorkspaceScriptConfig(workspace.cwd);
      if (saved.ok) {
        const declared = getScriptConfigs(saved.config).get(target.scriptName);
        if (declared) return isServiceScript(declared);
      }
      // Preserve discovered services and running orphan runtime eligibility.
      return (await list(target.workspaceId)).some(
        (script) => script.scriptName === target.scriptName && script.type === "service",
      );
    },
    launch,
    stop,
    keepRunning,
    start,
    dispose: () => verificationLifetime.abort(),
  };
}
