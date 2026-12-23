// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { Logger } from "pino";
import type {
  ScriptStatusUpdateMessage,
  SessionOutboundMessage,
  WorkspaceScriptPayload,
} from "@getpaseo/protocol/messages";
import type { PaseoConfig } from "@getpaseo/protocol/paseo-config-schema";
import type { ProjectConfigStore } from "../utils/paseo-config-file.js";
import { withDiscoveredScripts } from "../features/knowledge-and-memory/project-scripts/index.js";
import { getScriptConfigs, isServiceScript } from "../utils/worktree.js";
import { nonAppServiceNames } from "../utils/preview-app-rule.js";
import type { ScriptHealthEntry, ScriptHealthState } from "./script-health-monitor.js";
import {
  buildServiceTunnelExposureId,
  toWorkspaceScriptTunnel,
  type TunnelManager,
} from "./tunnels/index.js";
import type { WorkspaceScriptRuntimeStore } from "./workspace-script-runtime-store.js";
import { deriveProjectSlug } from "./workspace-git-metadata.js";
import type {
  ServiceProxySubsystem,
  ServiceProxyWorkspaceScriptProjection,
} from "./service-proxy.js";

interface SessionEmitter {
  emit(message: SessionOutboundMessage): void;
}

interface BuildWorkspaceScriptPayloadsOptions {
  workspaceId: string;
  paseoConfig: PaseoConfig | null;
  runtimeStore: WorkspaceScriptRuntimeStore;
  tunnelManager?: Pick<TunnelManager, "getExposure"> | null;
  resolveHealth?: (scriptName: string) => ScriptHealthState | null;
  /** Amble's public links: the workspace directory, proxy subsystem and proxy base stay optional. */
  workspaceDirectory?: string | null;
  daemonPort?: number | null;
  serviceProxyPublicBaseUrl?: string | null;
  serviceProxy?: ServiceProxySubsystem | null;
  gitMetadata?: {
    projectSlug: string;
    currentBranch: string | null;
  };
}

export interface ReadPaseoConfigForProjectionOptions {
  workspaceDirectory: string;
  logger: Logger;
  projectConfigStore: Pick<ProjectConfigStore, "readForProjection">;
}

export async function readPaseoConfigForProjection(
  options: ReadPaseoConfigForProjectionOptions,
): Promise<PaseoConfig | null> {
  const { workspaceDirectory, logger, projectConfigStore } = options;
  const result = withDiscoveredScripts(
    workspaceDirectory,
    await projectConfigStore.readForProjection(workspaceDirectory),
  );
  if (result.ok) {
    return result.config;
  }
  logger.warn(
    { configPath: result.configPath, workspaceDirectory, err: result.error },
    "Failed to parse paseo.json; treating workspace as having no scripts",
  );
  return null;
}

function toWireHealth(health: ScriptHealthState | null): WorkspaceScriptPayload["health"] {
  if (health === "pending" || health === null) {
    return null;
  }
  return health;
}

function sortPayloads(payloads: WorkspaceScriptPayload[]): WorkspaceScriptPayload[] {
  return payloads.sort((left, right) =>
    left.scriptName.localeCompare(right.scriptName, undefined, {
      numeric: true,
      sensitivity: "base",
    }),
  );
}

type RuntimeEntry = ReturnType<WorkspaceScriptRuntimeStore["listForWorkspace"]>[number];

interface BuildPayloadContext {
  /** Services of this workspace that are not previewable apps. */
  nonApps?: ReadonlySet<string>;
  workspaceId: string;
  tunnelManager?: Pick<TunnelManager, "getExposure"> | null;
  resolveHealth?: (scriptName: string) => ScriptHealthState | null;
  // Modified by Amble: project-declared preview backend sharing mode. Only a
  // `per-client` service carries it, so clients can gate without a second read.
  previewBackendMode: WorkspaceScriptPayload["backendMode"];
  /** Amble's public links; absent when the daemon runs without the proxy subsystem. */
  projectSlug?: string;
  branchName?: string | null;
  daemonPort?: number | null;
  serviceProxyPublicBaseUrl?: string | null;
  serviceProxy?: ServiceProxySubsystem | null;
}

/**
 * Amble's proxy projection for one service: its proxy hostname, registered port and URLs.
 * Null when this daemon serves no proxy; the payload then falls back to Amble's tunnel URL.
 */
function projectServiceProxy(
  ctx: BuildPayloadContext,
  scriptName: string,
): ServiceProxyWorkspaceScriptProjection | null {
  if (!ctx.serviceProxy) return null;
  return ctx.serviceProxy.projectWorkspaceServiceState({
    workspaceId: ctx.workspaceId,
    projectSlug: ctx.projectSlug ?? scriptName,
    branchName: ctx.branchName ?? null,
    scriptName,
    daemonPort: ctx.daemonPort ?? null,
    publicBaseUrl: ctx.serviceProxyPublicBaseUrl ?? null,
  });
}

function projectServiceTunnel(
  ctx: BuildPayloadContext,
  scriptName: string,
): {
  tunnel: NonNullable<WorkspaceScriptPayload["tunnel"]> | null;
  activeReadyTunnelUrl: string | null;
} {
  const exposure =
    ctx.tunnelManager?.getExposure(buildServiceTunnelExposureId(ctx.workspaceId, scriptName)) ??
    null;
  if (!exposure) {
    return { tunnel: null, activeReadyTunnelUrl: null };
  }
  return {
    tunnel: toWorkspaceScriptTunnel(exposure),
    activeReadyTunnelUrl: exposure.state === "ready" ? exposure.url : null,
  };
}

function buildConfiguredPlainScriptPayload(
  scriptName: string,
  runtimeEntry: RuntimeEntry | null,
): WorkspaceScriptPayload {
  return {
    scriptName,
    type: "script",
    hostname: scriptName,
    port: null,
    localProxyUrl: null,
    publicProxyUrl: null,
    proxyUrl: null,
    tunnel: null,
    lifecycle: runtimeEntry?.lifecycle ?? "stopped",
    health: null,
    exitCode: runtimeEntry?.exitCode ?? null,
    terminalId: runtimeEntry?.terminalId ?? null,
    // Modified by Amble: retained diagnostics use the same workspace.read boundary as capture.
    ...(runtimeEntry?.outputTail !== undefined ? { outputTail: runtimeEntry.outputTail } : {}),
    ...(runtimeEntry?.executionId ? { executionId: runtimeEntry.executionId } : {}),
  };
}

type ScriptProxyProjection = ReturnType<typeof projectServiceProxy>;

/** The address fields every script payload shares, with the proxy winning over the config. */
function scriptAddressFields(input: {
  scriptName: string;
  proxy: ScriptProxyProjection;
  port: number | null;
  tunnelUrl: string | null;
}): Pick<
  WorkspaceScriptPayload,
  "hostname" | "port" | "localProxyUrl" | "publicProxyUrl" | "proxyUrl"
> {
  const { scriptName, proxy, port, tunnelUrl } = input;
  return {
    hostname: proxy?.hostname ?? scriptName,
    port: proxy?.port ?? port,
    localProxyUrl: proxy?.localProxyUrl ?? null,
    publicProxyUrl: proxy?.publicProxyUrl ?? tunnelUrl,
    proxyUrl: proxy?.proxyUrl ?? tunnelUrl,
  };
}

/** Diagnostics that are present only when the runtime entry recorded them. */
function runtimeEntryExtras(runtimeEntry: RuntimeEntry | null): Partial<WorkspaceScriptPayload> {
  return {
    ...(runtimeEntry?.outputTail !== undefined ? { outputTail: runtimeEntry.outputTail } : {}),
    ...(runtimeEntry?.executionId ? { executionId: runtimeEntry.executionId } : {}),
  };
}

function buildConfiguredScriptPayload(
  scriptName: string,
  config: ReturnType<typeof getScriptConfigs> extends Map<string, infer V> ? V : never,
  runtimeEntry: RuntimeEntry | null,
  ctx: BuildPayloadContext,
): WorkspaceScriptPayload {
  if (!isServiceScript(config)) {
    return buildConfiguredPlainScriptPayload(scriptName, runtimeEntry);
  }

  const lifecycle = runtimeEntry?.lifecycle ?? "stopped";
  const isRunning = lifecycle === "running";
  const configuredPort = config.port ?? null;
  const port = isRunning ? (runtimeEntry?.port ?? configuredPort) : configuredPort;
  const { tunnel, activeReadyTunnelUrl } = isRunning
    ? projectServiceTunnel(ctx, scriptName)
    : { tunnel: null, activeReadyTunnelUrl: null };
  // Amble's public links: proxy hostname and URLs when the daemon serves the proxy, Amble's
  // tunnel URL otherwise.
  const proxy = projectServiceProxy(ctx, scriptName);

  return {
    scriptName,
    type: "service",
    ...scriptAddressFields({ scriptName, proxy, port, tunnelUrl: activeReadyTunnelUrl }),
    tunnel,
    lifecycle,
    health: isRunning ? toWireHealth(ctx.resolveHealth?.(scriptName) ?? null) : null,
    exitCode: runtimeEntry?.exitCode ?? null,
    terminalId: runtimeEntry?.terminalId ?? null,
    ...runtimeEntryExtras(runtimeEntry),
    // Omitted for shared projects so the existing payload shape is unchanged.
    ...(ctx.previewBackendMode === "per-client" ? { backendMode: "per-client" as const } : {}),
    ...(ctx.nonApps?.has(scriptName) ? { previewApp: false as const } : {}),
  };
}

function buildOrphanRuntimePayload(
  runtimeEntry: RuntimeEntry,
  ctx: BuildPayloadContext,
): WorkspaceScriptPayload {
  const isService = runtimeEntry.type === "service";
  const port = isService ? (runtimeEntry.port ?? null) : null;
  const { tunnel, activeReadyTunnelUrl } = isService
    ? projectServiceTunnel(ctx, runtimeEntry.scriptName)
    : { tunnel: null, activeReadyTunnelUrl: null };
  const proxy = isService ? projectServiceProxy(ctx, runtimeEntry.scriptName) : null;

  return {
    scriptName: runtimeEntry.scriptName,
    type: runtimeEntry.type,
    ...scriptAddressFields({
      scriptName: runtimeEntry.scriptName,
      proxy,
      port,
      tunnelUrl: isService ? activeReadyTunnelUrl : null,
    }),
    tunnel: isService ? tunnel : null,
    lifecycle: runtimeEntry.lifecycle,
    health:
      isService && port !== null
        ? toWireHealth(ctx.resolveHealth?.(runtimeEntry.scriptName) ?? null)
        : null,
    exitCode: runtimeEntry.exitCode,
    terminalId: runtimeEntry.terminalId,
    ...runtimeEntryExtras(runtimeEntry),
  };
}

export function buildWorkspaceScriptPayloads(
  options: BuildWorkspaceScriptPayloadsOptions,
): WorkspaceScriptPayload[] {
  const workspaceId = options.workspaceId;
  const workspaceDirectory = options.workspaceDirectory ?? null;
  const projectSlug =
    options.gitMetadata?.projectSlug ??
    (workspaceDirectory ? deriveProjectSlug(workspaceDirectory) : undefined);
  const scriptConfigs = getScriptConfigs(options.paseoConfig);
  const runtimeEntries = new Map(
    options.runtimeStore
      .listForWorkspace(workspaceId)
      .map((entry) => [entry.scriptName, entry] as const),
  );
  const ctx: BuildPayloadContext = {
    workspaceId,
    tunnelManager: options.tunnelManager,
    resolveHealth: options.resolveHealth,
    previewBackendMode: options.paseoConfig?.preview?.backendMode ?? "shared",
    nonApps: nonAppServiceNames(
      [...scriptConfigs.entries()].flatMap(([scriptName, config]) =>
        isServiceScript(config) ? [{ scriptName, app: config.app }] : [],
      ),
    ),
    ...(projectSlug ? { projectSlug } : {}),
    branchName: options.gitMetadata?.currentBranch ?? null,
    daemonPort: options.daemonPort ?? null,
    serviceProxyPublicBaseUrl: options.serviceProxyPublicBaseUrl ?? null,
    serviceProxy: options.serviceProxy ?? null,
  };

  const payloads: WorkspaceScriptPayload[] = [];

  for (const [scriptName, config] of scriptConfigs.entries()) {
    const runtimeEntry = runtimeEntries.get(scriptName) ?? null;
    payloads.push(buildConfiguredScriptPayload(scriptName, config, runtimeEntry, ctx));
  }

  for (const runtimeEntry of runtimeEntries.values()) {
    if (scriptConfigs.has(runtimeEntry.scriptName) || runtimeEntry.lifecycle !== "running") {
      continue;
    }
    payloads.push(buildOrphanRuntimePayload(runtimeEntry, ctx));
  }

  return sortPayloads(payloads);
}

function buildScriptStatusUpdateMessage(params: {
  workspaceId: string;
  scripts: WorkspaceScriptPayload[];
}): ScriptStatusUpdateMessage {
  return {
    type: "script_status_update",
    payload: {
      workspaceId: params.workspaceId,
      scripts: params.scripts,
    },
  };
}

export function createScriptStatusEmitter({
  sessions,
  runtimeStore,
  projectConfigStore,
  tunnelManager,
  resolveWorkspaceDirectory,
  resolveHealth,
  logger,
  onProjected,
  serviceProxy,
  daemonPort,
  serviceProxyPublicBaseUrl,
}: {
  sessions: () => SessionEmitter[];
  runtimeStore: WorkspaceScriptRuntimeStore;
  projectConfigStore: Pick<ProjectConfigStore, "readForProjection">;
  tunnelManager?: Pick<TunnelManager, "getExposure"> | null;
  resolveWorkspaceDirectory: (workspaceId: string) => string | null | Promise<string | null>;
  resolveHealth?: (workspaceId: string, scriptName: string) => ScriptHealthState | null;
  logger: Logger;
  onProjected?: (workspaceId: string, scripts: WorkspaceScriptPayload[]) => void;
  /** Amble's public links, when this daemon serves the proxy. */
  serviceProxy?: ServiceProxySubsystem | null;
  /** Read per emission: the daemon's listen port is bound after startup. */
  daemonPort?: () => number | null;
  serviceProxyPublicBaseUrl?: string | null;
}): (workspaceId: string, scripts?: ScriptHealthEntry[]) => Promise<void> {
  return async (workspaceId, scripts) => {
    try {
      const workspaceDirectory = await resolveWorkspaceDirectory(workspaceId);
      if (!workspaceDirectory) {
        return;
      }

      const scriptHealthByName = scripts
        ? new Map(scripts.map((script) => [script.scriptName, script.health] as const))
        : null;

      const projected = buildWorkspaceScriptPayloads({
        workspaceId,
        workspaceDirectory,
        daemonPort: daemonPort?.() ?? null,
        serviceProxyPublicBaseUrl,
        serviceProxy,
        paseoConfig: await readPaseoConfigForProjection({
          workspaceDirectory,
          logger,
          projectConfigStore,
        }),
        runtimeStore,
        tunnelManager,
        resolveHealth: (scriptName) =>
          scriptHealthByName
            ? (scriptHealthByName.get(scriptName) ?? null)
            : (resolveHealth?.(workspaceId, scriptName) ?? null),
      });

      onProjected?.(workspaceId, projected);

      const message = buildScriptStatusUpdateMessage({
        workspaceId,
        scripts: projected,
      });

      for (const session of sessions()) {
        session.emit(message);
      }
    } catch (error) {
      logger.warn({ err: error, workspaceId }, "Failed to project workspace script status");
    }
  };
}
