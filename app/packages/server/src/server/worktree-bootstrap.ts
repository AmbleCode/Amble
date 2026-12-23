// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { Logger } from "pino";
import { formatWorktreeBootstrapReport } from "../features/workspaces/worktree-bootstrap/index.js";
import type { TerminalManager } from "../terminal/terminal-manager.js";
import type { TerminalSession } from "../terminal/terminal.js";
import {
  getScriptConfigs,
  getWorktreeTerminalSpecs,
  isServiceScript,
  paseoConfigParseError,
  processCarriageReturns,
  runWorktreeSetupCommands,
  type WorktreeConfig,
  type WorktreeSetupCommandResult,
  type WorktreeRuntimeEnv,
} from "../utils/worktree.js";
import type { ProjectConfigStore } from "../utils/paseo-config-file.js";
import { withDiscoveredScripts } from "../features/knowledge-and-memory/project-scripts/index.js";
import { allocateWorkspaceServicePort } from "./workspace-service-port-allocator.js";
import type { WorkspaceScriptRuntimeStore } from "./workspace-script-runtime-store.js";
import { closeServiceTunnel, type TunnelManager } from "./tunnels/index.js";
import type { ToolCallDetail } from "./agent/agent-sdk-types.js";
import {
  assertNoServiceEnvNameCollisions,
  buildWorkspaceServiceEnv,
  type WorkspaceServicePeer,
} from "./workspace-service-env.js";
import {
  ensureWorkspaceServicePortPlan,
  requirePlannedWorkspaceServicePort,
  refreshWorkspaceServicePort,
} from "./workspace-service-port-registry.js";
import type { ServiceProxySubsystem } from "./service-proxy.js";
import type { PaseoServicePortAllocation } from "@getpaseo/protocol/paseo-config-schema";
import { workspaceScriptInput } from "./session/workspace-scripts/terminal-input.js";

const MAX_WORKTREE_SETUP_COMMAND_OUTPUT_BYTES = 64 * 1024;
const WORKTREE_SETUP_TRUNCATION_MARKER = "\n...<output truncated in the middle>...\n";
const WORKTREE_BOOTSTRAP_TERMINAL_READY_TIMEOUT_MS = 1_500;

interface MiddleTruncationAccumulator {
  totalBytes: number;
  head: string;
  tail: string;
  truncated: boolean;
}

export type WorktreeSetupOutputAccumulator = MiddleTruncationAccumulator;
export interface WorktreeSetupProgressAccumulator {
  resultsByIndex: Map<number, WorktreeSetupCommandResult>;
  outputAccumulatorsByIndex: Map<number, WorktreeSetupOutputAccumulator>;
}

function byteLength(text: string): number {
  return Buffer.byteLength(text, "utf8");
}

function sliceFirstBytes(text: string, maxBytes: number): string {
  if (maxBytes <= 0 || text.length === 0) {
    return "";
  }
  const bytes = Buffer.from(text, "utf8");
  if (bytes.length <= maxBytes) {
    return text;
  }
  return bytes.subarray(0, maxBytes).toString("utf8");
}

function sliceLastBytes(text: string, maxBytes: number): string {
  if (maxBytes <= 0 || text.length === 0) {
    return "";
  }
  const bytes = Buffer.from(text, "utf8");
  if (bytes.length <= maxBytes) {
    return text;
  }
  return bytes.subarray(bytes.length - maxBytes).toString("utf8");
}

export function createWorktreeSetupOutputAccumulator(): WorktreeSetupOutputAccumulator {
  return {
    totalBytes: 0,
    head: "",
    tail: "",
    truncated: false,
  };
}

function getHeadTailBudgets(maxBytes: number): { headBytes: number; tailBytes: number } {
  const markerBytes = byteLength(WORKTREE_SETUP_TRUNCATION_MARKER);
  const availableBytes = Math.max(0, maxBytes - markerBytes);
  const headBytes = Math.floor(availableBytes / 2);
  const tailBytes = availableBytes - headBytes;
  return { headBytes, tailBytes };
}

export function appendWorktreeSetupOutputAccumulator(
  accumulator: WorktreeSetupOutputAccumulator,
  chunk: string,
): void {
  if (!chunk) {
    return;
  }
  accumulator.totalBytes += byteLength(chunk);

  if (!accumulator.truncated) {
    const combined = `${accumulator.head}${chunk}`;
    if (byteLength(combined) <= MAX_WORKTREE_SETUP_COMMAND_OUTPUT_BYTES) {
      accumulator.head = combined;
      return;
    }
    const { headBytes, tailBytes } = getHeadTailBudgets(MAX_WORKTREE_SETUP_COMMAND_OUTPUT_BYTES);
    accumulator.head = sliceFirstBytes(combined, headBytes);
    accumulator.tail = sliceLastBytes(combined, tailBytes);
    accumulator.truncated = true;
    return;
  }

  const { tailBytes } = getHeadTailBudgets(MAX_WORKTREE_SETUP_COMMAND_OUTPUT_BYTES);
  accumulator.tail = sliceLastBytes(`${accumulator.tail}${chunk}`, tailBytes);
}

function truncateTextInMiddle(
  text: string,
  maxBytes: number,
): { text: string; truncated: boolean } {
  if (maxBytes <= 0 || !text) {
    return { text: "", truncated: text.length > 0 };
  }
  if (byteLength(text) <= maxBytes) {
    return { text, truncated: false };
  }
  const { headBytes, tailBytes } = getHeadTailBudgets(maxBytes);
  return {
    text: `${sliceFirstBytes(text, headBytes)}${WORKTREE_SETUP_TRUNCATION_MARKER}${sliceLastBytes(text, tailBytes)}`,
    truncated: true,
  };
}

function renderMiddleTruncationAccumulator(accumulator: MiddleTruncationAccumulator): {
  text: string;
  truncated: boolean;
} {
  if (!accumulator.truncated) {
    return { text: accumulator.head, truncated: false };
  }
  return {
    text: `${accumulator.head}${WORKTREE_SETUP_TRUNCATION_MARKER}${accumulator.tail}`,
    truncated: true,
  };
}

function commandStatusFromResult(
  result: WorktreeSetupCommandResult,
): "running" | "completed" | "failed" {
  if (result.exitCode === null) {
    return "running";
  }
  return result.exitCode === 0 ? "completed" : "failed";
}

function buildWorktreeSetupCommandLog(input: {
  index: number;
  result: WorktreeSetupCommandResult;
  outputAccumulatorsByIndex?: Map<number, WorktreeSetupOutputAccumulator>;
}): { log: string; truncated: boolean } {
  const { index, result, outputAccumulatorsByIndex } = input;
  const accumulator = outputAccumulatorsByIndex?.get(index);
  const rendered = accumulator
    ? renderMiddleTruncationAccumulator(accumulator)
    : truncateTextInMiddle(
        `${result.stdout ?? ""}${result.stderr ?? ""}`,
        MAX_WORKTREE_SETUP_COMMAND_OUTPUT_BYTES,
      );

  return {
    log: processCarriageReturns(rendered.text),
    truncated: rendered.truncated,
  };
}

export function createWorktreeSetupProgressAccumulator(): WorktreeSetupProgressAccumulator {
  return {
    resultsByIndex: new Map(),
    outputAccumulatorsByIndex: new Map(),
  };
}

export function applyWorktreeSetupProgressEvent(
  accumulator: WorktreeSetupProgressAccumulator,
  event: Parameters<NonNullable<Parameters<typeof runWorktreeSetupCommands>[0]["onEvent"]>>[0],
): void {
  const existing = accumulator.resultsByIndex.get(event.index);
  const baseResult: WorktreeSetupCommandResult = existing ?? {
    command: event.command,
    cwd: event.cwd,
    stdout: "",
    stderr: "",
    exitCode: null,
    durationMs: 0,
  };

  if (event.type === "output") {
    const outputAccumulator =
      accumulator.outputAccumulatorsByIndex.get(event.index) ??
      createWorktreeSetupOutputAccumulator();
    appendWorktreeSetupOutputAccumulator(outputAccumulator, event.chunk);
    accumulator.outputAccumulatorsByIndex.set(event.index, outputAccumulator);
    accumulator.resultsByIndex.set(event.index, {
      ...baseResult,
      stdout: baseResult.stdout,
      stderr: baseResult.stderr,
    });
    return;
  }

  if (event.type === "command_completed") {
    accumulator.resultsByIndex.set(event.index, {
      ...baseResult,
      stdout: event.stdout,
      stderr: event.stderr,
      exitCode: event.exitCode,
      durationMs: event.durationMs,
    });
    return;
  }

  accumulator.resultsByIndex.set(event.index, baseResult);
}

export function getWorktreeSetupProgressResults(
  accumulator: WorktreeSetupProgressAccumulator,
): WorktreeSetupCommandResult[] {
  return Array.from(accumulator.resultsByIndex.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, result]) => result);
}

export function buildWorktreeSetupDetail(input: {
  worktree: WorktreeConfig;
  results: WorktreeSetupCommandResult[];
  outputAccumulatorsByIndex?: Map<number, WorktreeSetupOutputAccumulator>;
}): Extract<ToolCallDetail, { type: "worktree_setup" }> {
  let anyCommandTruncated = false;
  const commands = input.results.map((result, index) => {
    const renderedLog = buildWorktreeSetupCommandLog({
      index: index + 1,
      result,
      outputAccumulatorsByIndex: input.outputAccumulatorsByIndex,
    });
    if (renderedLog.truncated) {
      anyCommandTruncated = true;
    }
    return {
      index: index + 1,
      command: result.command,
      cwd: result.cwd,
      log: renderedLog.log,
      status: commandStatusFromResult(result),
      exitCode: result.exitCode,
      ...(result.durationMs > 0 ? { durationMs: result.durationMs } : {}),
    };
  });
  const preparationLog = input.worktree.bootstrap
    ? formatWorktreeBootstrapReport(input.worktree.bootstrap)
    : "";
  return {
    type: "worktree_setup",
    worktreePath: input.worktree.worktreePath,
    branchName: input.worktree.branchName,
    // COMPAT(workspaceSetupCombinedLog): added in v0.12.0, remove after 2027-04-20 once legacy wire schemas no longer require log.
    // Setup clients render commands[].log; retain the required wire field without duplicating output.
    log: "",
    commands,
    ...(preparationLog ? { preparationLog } : {}),
    ...(anyCommandTruncated ? { truncated: true } : {}),
  };
}

export async function waitForTerminalBootstrapReadiness(
  terminal: Pick<TerminalSession, "hasOutput" | "subscribe">,
): Promise<void> {
  if (terminal.hasOutput()) {
    return;
  }

  await new Promise<void>((resolve) => {
    let pendingResolve: (() => void) | null = resolve;
    let timeout: ReturnType<typeof setTimeout> | null = null;
    let unsubscribe: (() => void) | null = null;

    const finish = () => {
      if (!pendingResolve) {
        return;
      }
      const fn = pendingResolve;
      pendingResolve = null;
      if (timeout) {
        clearTimeout(timeout);
        timeout = null;
      }
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
      fn();
    };

    unsubscribe = terminal.subscribe((message) => {
      if (message.type !== "output") {
        return;
      }
      finish();
    });

    if (terminal.hasOutput()) {
      finish();
      return;
    }

    timeout = setTimeout(finish, WORKTREE_BOOTSTRAP_TERMINAL_READY_TIMEOUT_MS);
  });
}

export async function runWorktreeAutoTerminals(options: {
  workspaceId: string;
  worktree: WorktreeConfig;
  workspaceCwd: string;
  runtimeEnv: WorktreeRuntimeEnv;
  terminalManager: TerminalManager | null;
  projectConfigStore: Pick<ProjectConfigStore, "read">;
  logger?: Logger;
}): Promise<void> {
  if (!options.terminalManager) return;
  const terminalManager = options.terminalManager;
  await Promise.all(
    (
      await getWorktreeTerminalSpecs({
        repoRoot: options.workspaceCwd,
        projectConfigStore: options.projectConfigStore,
      })
    ).map(async (spec) => {
      try {
        const terminal = await terminalManager.createTerminal({
          origin: { source: "worktree", input: spec.command },
          cwd: options.workspaceCwd,
          name: spec.name,
          env: options.runtimeEnv,
          workspaceId: options.workspaceId,
        });
        await waitForTerminalBootstrapReadiness(terminal);
        terminal.send({ type: "input", data: `${spec.command}\r` });
      } catch (error) {
        options.logger?.warn(
          { workspaceId: options.workspaceId, command: spec.command, err: error },
          "Failed to bootstrap worktree terminal",
        );
      }
    }),
  );
}

// ---------------------------------------------------------------------------
// Script lifecycle helpers
// ---------------------------------------------------------------------------

export interface WorktreeScriptResult {
  scriptName: string;
  /** Amble's proxy hostname; null when no proxy route was registered. */
  hostname?: string | null;
  port: number | null;
  terminalId: string;
}

export interface SpawnWorkspaceScriptOptions {
  requireService?: boolean;
  repoRoot: string;
  workspaceId: string;
  branchName: string | null;
  scriptName: string;
  daemonListenHost?: string | null;
  runtimeStore: WorkspaceScriptRuntimeStore;
  terminalManager: TerminalManager;
  tunnelManager?: Pick<TunnelManager, "close"> | null;
  projectConfigStore: Pick<ProjectConfigStore, "read">;
  globalServicePorts?: PaseoServicePortAllocation;
  logger?: Logger;
  onLifecycleChanged?: () => void;
  /**
   * Amble's service proxy (public links and `*.localhost` routes). Amble replaced it with tunnels;
   * Amble keeps both until the tunnels follow-up retires the proxy. Absent: no route is registered.
   */
  projectSlug?: string;
  daemonPort?: number | null;
  serviceProxyPublicBaseUrl?: string | null;
  serviceProxy?: ServiceProxySubsystem | null;
}

interface ServiceScriptSetupResult {
  hostname: string | null;
  port: number;
  env: Record<string, string>;
}

async function setupServiceScript(params: {
  repoRoot: string;
  scriptConfigs: ReturnType<typeof getScriptConfigs>;
  config: { port?: number };
  scriptName: string;
  branchName: string | null;
  workspaceId: string;
  daemonListenHost: string | null | undefined;
  existingRuntimeEntry: ReturnType<WorkspaceScriptRuntimeStore["get"]>;
  servicePortAllocation: PaseoServicePortAllocation | undefined;
  projectSlug?: string;
  daemonPort?: number | null;
  serviceProxyPublicBaseUrl?: string | null;
  serviceProxy?: ServiceProxySubsystem | null;
}): Promise<ServiceScriptSetupResult> {
  const {
    scriptConfigs,
    repoRoot,
    config,
    scriptName,
    branchName,
    workspaceId,
    daemonListenHost,
    existingRuntimeEntry,
    servicePortAllocation,
  } = params;

  const serviceDeclarations: Array<{ scriptName: string; port?: number }> = [];
  for (const [configuredScriptName, scriptConfig] of scriptConfigs) {
    if (isServiceScript(scriptConfig)) {
      serviceDeclarations.push({
        scriptName: configuredScriptName,
        port: scriptConfig.port,
      });
    }
  }
  assertNoServiceEnvNameCollisions(
    serviceDeclarations.map((serviceDeclaration) => serviceDeclaration.scriptName),
  );

  const plannedPorts = await ensureWorkspaceServicePortPlan({
    workspaceId,
    services: serviceDeclarations,
    allocatePort: ({ scriptName: serviceScriptName, reservedPorts }) =>
      allocateWorkspaceServicePort({
        allocation: servicePortAllocation,
        cwd: repoRoot,
        scriptName: serviceScriptName,
        workspaceId,
        branchName,
        reservedPorts,
      }),
  });
  const port =
    existingRuntimeEntry?.lifecycle === "stopped"
      ? await refreshWorkspaceServicePort({
          workspaceId,
          service: { scriptName, port: config.port },
          allocatePort: ({ scriptName: serviceScriptName, reservedPorts }) =>
            allocateWorkspaceServicePort({
              allocation: servicePortAllocation,
              cwd: repoRoot,
              scriptName: serviceScriptName,
              workspaceId,
              branchName,
              reservedPorts,
            }),
        })
      : requirePlannedWorkspaceServicePort(plannedPorts, scriptName);

  const peers: WorkspaceServicePeer[] = [];
  for (const [peerScriptName, peerPort] of plannedPorts) {
    peers.push({
      scriptName: peerScriptName,
      port: peerScriptName === scriptName ? port : peerPort,
    });
  }

  const env = buildWorkspaceServiceEnv({
    scriptName,
    daemonListenHost,
    peers,
    projectSlug: params.projectSlug,
    branchName,
    daemonPort: params.daemonPort,
    serviceProxyPublicBaseUrl: params.serviceProxyPublicBaseUrl,
  });

  const registeredRoute =
    params.serviceProxy && params.projectSlug
      ? params.serviceProxy.registerWorkspaceService({
          port,
          workspaceId,
          projectSlug: params.projectSlug,
          branchName,
          scriptName,
          publicBaseUrl: params.serviceProxyPublicBaseUrl ?? null,
        })
      : null;
  return { hostname: registeredRoute?.hostname ?? null, port, env };
}

async function acquireWorkspaceScriptTerminal(params: {
  serviceScript: boolean;
  existingRuntimeEntry: ReturnType<WorkspaceScriptRuntimeStore["get"]>;
  terminalManager: TerminalManager;
  repoRoot: string;
  workspaceId: string;
  scriptName: string;
  command: string;
  env: Record<string, string> | undefined;
}): Promise<{ terminal: TerminalSession; reusableTerminal: TerminalSession | null }> {
  const {
    serviceScript,
    existingRuntimeEntry,
    terminalManager,
    repoRoot,
    workspaceId,
    scriptName,
    command,
    env,
  } = params;
  let reusableTerminal: TerminalSession | null = null;
  if (!serviceScript && existingRuntimeEntry?.terminalId) {
    reusableTerminal = terminalManager.getTerminal(existingRuntimeEntry.terminalId) ?? null;
  }
  const terminal =
    reusableTerminal ??
    (await terminalManager.createTerminal({
      origin: { source: "script", input: command },
      cwd: repoRoot,
      workspaceId,
      name: scriptName,
      title: scriptName,
      env,
    }));
  return { terminal, reusableTerminal };
}

/**
 * The terminal worker outlives the daemon, so a service started before a restart can still
 * be running while the in-memory runtime store, port plan and proxy route are gone.
 * Starting it again would run a second copy in a second terminal; attach to the first.
 */
function reattachSurvivingService(params: {
  workspaceId: string;
  scriptName: string;
  projectSlug: string | undefined;
  branchName: string | null;
  serviceProxyPublicBaseUrl: string | null | undefined;
  serviceProxy: ServiceProxySubsystem | null | undefined;
  runtimeStore: WorkspaceScriptRuntimeStore;
  terminalManager: TerminalManager;
  tunnelManager: Pick<TunnelManager, "close"> | null | undefined;
  logger?: Logger;
  onLifecycleChanged?: () => void;
}): WorktreeScriptResult | null {
  const { workspaceId, scriptName, runtimeStore, terminalManager, serviceProxy, logger } = params;
  const hints = runtimeStore.serviceHints;
  const hint = hints?.get({ workspaceId, scriptName });
  if (!hints || !hint) return null;
  const terminal = terminalManager.getTerminal(hint.terminalId);
  if (!terminal || terminal.workspaceId !== workspaceId || terminal.getExitInfo() !== null) {
    hints.remove({ workspaceId, scriptName });
    return null;
  }

  const projectSlug = params.projectSlug;
  const route =
    serviceProxy && projectSlug
      ? serviceProxy.registerWorkspaceService({
          port: hint.port,
          workspaceId,
          projectSlug,
          branchName: params.branchName,
          scriptName,
          publicBaseUrl: params.serviceProxyPublicBaseUrl ?? null,
        })
      : null;
  const hostname = route?.hostname ?? null;
  runtimeStore.set({
    workspaceId,
    scriptName,
    type: "service",
    lifecycle: "running",
    terminalId: terminal.id,
    exitCode: null,
    port: hint.port,
  });
  runtimeStore.attachExecutionOutput({ workspaceId, scriptName }, terminal);
  const unsubscribe = terminal.onExit((info) => {
    const current = runtimeStore.get({ workspaceId, scriptName });
    if (current?.terminalId !== terminal.id || current.lifecycle !== "running") return;
    unsubscribe();
    if (route) serviceProxy?.removeWorkspaceService({ workspaceId, scriptName });
    void closeServiceTunnel(params.tunnelManager, workspaceId, scriptName);
    hints.remove({ workspaceId, scriptName });
    runtimeStore.set({
      workspaceId,
      scriptName,
      type: "service",
      lifecycle: "stopped",
      terminalId: terminal.id,
      exitCode: info.exitCode,
      outputTail: info.lastOutputLines.join("\n"),
      port: null,
    });
    params.onLifecycleChanged?.();
    logger?.info({ scriptName, terminalId: terminal.id }, "Stopped worktree script");
  });
  logger?.info(
    { scriptName, hostname, port: hint.port, terminalId: terminal.id },
    `Reattached to running service: ${hostname ?? "127.0.0.1"} -> 127.0.0.1:${hint.port}`,
  );
  return { scriptName, hostname, port: hint.port, terminalId: terminal.id };
}

export async function spawnWorkspaceScript(
  options: SpawnWorkspaceScriptOptions,
): Promise<WorktreeScriptResult> {
  const {
    repoRoot,
    workspaceId,
    branchName,
    scriptName,
    daemonListenHost,
    runtimeStore,
    terminalManager,
    tunnelManager,
    projectConfigStore,
    globalServicePorts,
    logger,
    onLifecycleChanged,
    projectSlug,
    daemonPort,
    serviceProxyPublicBaseUrl,
    serviceProxy,
  } = options;
  const configResult = withDiscoveredScripts(repoRoot, await projectConfigStore.read(repoRoot));
  if (!configResult.ok) {
    throw paseoConfigParseError(configResult);
  }
  const scriptConfigs = getScriptConfigs(configResult.config);
  const config = scriptConfigs.get(scriptName);
  if (!config) {
    throw new Error(`Script '${scriptName}' is not configured in paseo.json`);
  }

  const serviceScript = isServiceScript(config);
  if (options.requireService && !serviceScript) throw new Error("CONFIGURED_SERVICE_REQUIRED");
  const scriptType = serviceScript ? "service" : "script";
  let hostname: string | null = null;
  let port: number | null = null;
  let runtimeRegistered = false;
  let disposeLifecycleListeners: (() => void) | null = null;

  try {
    if (runtimeStore.isRunning({ workspaceId, scriptName })) {
      throw new Error(`Script '${scriptName}' is already running`);
    }

    if (serviceScript) {
      const reattached = reattachSurvivingService({
        workspaceId,
        scriptName,
        projectSlug,
        branchName,
        serviceProxyPublicBaseUrl,
        serviceProxy,
        runtimeStore,
        terminalManager,
        tunnelManager,
        logger,
        onLifecycleChanged,
      });
      if (reattached) {
        onLifecycleChanged?.();
        return reattached;
      }
    }

    const existingRuntimeEntry = runtimeStore.get({ workspaceId, scriptName });
    let env: Record<string, string> | undefined;
    if (serviceScript) {
      await closeServiceTunnel(tunnelManager, workspaceId, scriptName);
      const serviceSetup = await setupServiceScript({
        repoRoot,
        scriptConfigs,
        config,
        scriptName,
        branchName,
        workspaceId,
        daemonListenHost,
        existingRuntimeEntry,
        servicePortAllocation: configResult.config?.worktree?.servicePorts ?? globalServicePorts,
        projectSlug,
        daemonPort,
        serviceProxyPublicBaseUrl,
        serviceProxy,
      });
      hostname = serviceSetup.hostname;
      port = serviceSetup.port;
      env = serviceSetup.env;
    }

    const { terminal, reusableTerminal } = await acquireWorkspaceScriptTerminal({
      serviceScript,
      existingRuntimeEntry,
      terminalManager,
      repoRoot,
      workspaceId,
      scriptName,
      command: config.command,
      env,
    });

    // A reused shell may report command completion before its final output callback
    // drains. Keep that chunk with the previous execution.
    await runtimeStore.waitForPreviousExecutionCapture({ workspaceId, scriptName });
    runtimeStore.set({
      workspaceId,
      scriptName,
      type: scriptType,
      lifecycle: "running",
      terminalId: terminal.id,
      exitCode: null,
      port,
    });
    runtimeRegistered = true;
    if (serviceScript && port !== null) {
      runtimeStore.serviceHints?.set({ workspaceId, scriptName, terminalId: terminal.id, port });
    }

    const stopRuntimeIfCurrent = (input: {
      exitCode: number | null;
      removeRoute: boolean;
      closeTunnel: boolean;
      outputTail?: string;
    }) => {
      const current = runtimeStore.get({ workspaceId, scriptName });
      if (current?.terminalId !== terminal.id || current.lifecycle !== "running") {
        return;
      }

      disposeLifecycleListeners?.();
      disposeLifecycleListeners = null;

      if (input.removeRoute && hostname) {
        serviceProxy?.removeWorkspaceService({ workspaceId, scriptName });
      }
      if (input.closeTunnel && serviceScript) {
        void closeServiceTunnel(tunnelManager, workspaceId, scriptName);
      }
      if (serviceScript) runtimeStore.serviceHints?.remove({ workspaceId, scriptName });
      runtimeStore.set({
        workspaceId,
        scriptName,
        type: scriptType,
        lifecycle: "stopped",
        terminalId: terminal.id,
        exitCode: input.exitCode,
        outputTail: input.outputTail,
        port: null,
      });
      onLifecycleChanged?.();
      logger?.info(
        {
          scriptName,
          exitCode: input.exitCode,
          terminalId: terminal.id,
        },
        "Stopped worktree script",
      );
    };

    const unsubscribeExit = terminal.onExit((info) => {
      stopRuntimeIfCurrent({
        exitCode: info.exitCode,
        removeRoute: true,
        closeTunnel: true,
        outputTail: info.lastOutputLines.join("\n"),
      });
    });

    let unsubscribeCommandFinished: (() => void) | null = null;
    if (!serviceScript) {
      unsubscribeCommandFinished = terminal.onCommandFinished((info) => {
        const key = { workspaceId, scriptName };
        const executionId = runtimeStore.get(key)?.executionId;
        stopRuntimeIfCurrent({ exitCode: info.exitCode, removeRoute: false, closeTunnel: false });
        if (!executionId) return;
        void runtimeStore.waitForExecutionCapture(executionId).then(() => {
          if (runtimeStore.retainExecutionOutput(key, executionId)) onLifecycleChanged?.();
          return undefined;
        });
      });
    }
    disposeLifecycleListeners = () => {
      unsubscribeExit();
      unsubscribeCommandFinished?.();
    };

    if (!reusableTerminal) {
      await waitForTerminalBootstrapReadiness(terminal);
    }
    // Capture this invocation before sending the command: the terminal may be reused for a
    // later run, so a terminal id alone is not a run identity.
    runtimeStore.attachExecutionOutput({ workspaceId, scriptName }, terminal);
    terminal.send({
      type: "input",
      data: workspaceScriptInput({ command: config.command, service: serviceScript }),
    });

    let startedMessage = "Started workspace script";
    if (serviceScript) {
      startedMessage = hostname
        ? `Registered script proxy: ${hostname} -> 127.0.0.1:${port}`
        : `Started workspace service on 127.0.0.1:${port}`;
    }
    logger?.info(
      {
        scriptName,
        hostname,
        port,
        terminalId: terminal.id,
        type: scriptType,
      },
      startedMessage,
    );

    onLifecycleChanged?.();
    return {
      scriptName,
      hostname,
      port,
      terminalId: terminal.id,
    };
  } catch (error) {
    disposeLifecycleListeners?.();
    if (hostname) {
      serviceProxy?.removeServiceRoutesByHostnames([hostname]);
    }
    if (serviceScript) {
      void closeServiceTunnel(tunnelManager, workspaceId, scriptName);
    }
    if (runtimeRegistered) {
      runtimeStore.remove({ workspaceId, scriptName });
      runtimeStore.serviceHints?.remove({ workspaceId, scriptName });
    }
    logger?.error(
      {
        err: error,
        scriptName,
        repoRoot,
        branchName,
        hostname,
        port,
        command: config.command,
      },
      "Failed to spawn worktree script",
    );
    throw error;
  }
}
