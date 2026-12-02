import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { selectPreviewService } from "@/utils/preview-service-selection";
import { PreviewServiceStoppedError } from "./launch-error";

export { selectPreviewService } from "@/utils/preview-service-selection";

export type PreviewClient = Pick<
  DaemonClient,
  "readProjectPreviewPlan" | "writeProjectConfig" | "listWorkspaceScripts" | "startWorkspaceScript"
>;
export type PreviewConfigResult = Extract<
  Awaited<ReturnType<PreviewClient["readProjectPreviewPlan"]>>,
  { ok: true }
>;
export interface PreviewCommands {
  command: string;
  port: string;
  backend: string;
  backendPort: string;
}

export interface PreparedPreview {
  scriptName: string;
}

export function describePreviewConfig(result: PreviewConfigResult) {
  const configured = Object.entries(result.config?.scripts ?? {}).flatMap(([name, script]) =>
    script.type === "service" && typeof script.command === "string"
      ? [{ name, command: script.command }]
      : [],
  );
  const hasScripts = Object.keys(result.config?.scripts ?? {}).length > 0;
  const initialName =
    ["preview", "mobile", "frontend", "web", "dev"].find((name) =>
      configured.some((script) => script.name === name),
    ) ??
    configured[0]?.name ??
    "preview";
  const plan = result.previewPlan?.status === "ready" ? result.previewPlan : null;
  const commands: PreviewCommands = {
    command: plan?.scripts.preview.command ?? "",
    port: String(plan?.scripts.preview.port ?? 5173),
    backend: plan?.scripts.backend?.command ?? "",
    backendPort: plan?.scripts.backend?.port ? String(plan.scripts.backend.port) : "",
  };
  return { configured, hasScripts, initialName, commands };
}

function isValidPort(port: number | null): port is number {
  return port !== null && Number.isInteger(port) && port >= 1 && port <= 65535;
}

function readPort(value: string): number {
  const port = Number(value);
  if (!isValidPort(port))
    throw new Error("PREVIEW_CONFIG_INVALID: Enter a service port from 1 to 65535.");
  return port;
}

export async function savePreviewCommands(
  client: PreviewClient,
  repoRoot: string,
  result: PreviewConfigResult,
  draft: PreviewCommands,
) {
  const port = readPort(draft.port);
  if (!draft.command.trim())
    throw new Error("PREVIEW_CONFIG_INVALID: Enter the frontend start command.");
  const backend = draft.backend.trim()
    ? {
        type: "service" as const,
        command: draft.backend.trim(),
        ...(draft.backendPort.trim() ? { port: readPort(draft.backendPort) } : {}),
      }
    : null;
  if (backend?.port !== undefined && backend.port === port)
    throw new Error("PREVIEW_CONFIG_INVALID: Frontend and backend need distinct ports.");
  const written = await client.writeProjectConfig({
    repoRoot,
    expectedRevision: result.revision,
    config: {
      ...result.config,
      scripts: {
        preview: { type: "service", command: draft.command.trim(), port },
        ...(backend ? { backend } : {}),
      },
    },
  });
  if (!written.ok)
    throw new Error(
      `PREVIEW_CONFIG_WRITE: ${written.error.code}. Reload the project before retrying.`,
    );
}

/**
 * Prepares a registered project for mobile development without starting a process.
 * Existing workspace services remain the source of truth; a detected plan is only
 * persisted when the project has no configured service yet.
 */
export async function prepareProjectPreview(input: {
  client: PreviewClient;
  repoRoot: string;
  scripts?: readonly WorkspaceScriptPayload[];
  isActive(): boolean;
  onStatus(status: string): void;
}): Promise<PreparedPreview | null> {
  const { client, repoRoot, scripts = [], isActive, onStatus } = input;
  if (!isActive()) return null;
  onStatus("Preparing directory for mobile development...");

  const existing = selectPreviewService(scripts);
  if (existing) return { scriptName: existing.scriptName };

  const result = await client.readProjectPreviewPlan({ repoRoot, port: 5173 }).catch(() => {
    throw new Error("PREVIEW_CONFIG_READ: Unable to inspect the project on this host.");
  });
  if (!isActive()) return null;
  if (!result.ok) {
    throw new Error("PREVIEW_CONFIG_READ: Unable to inspect the project on this host.");
  }

  const config = describePreviewConfig(result);
  if (config.hasScripts) {
    if (config.configured.length === 0) {
      throw new Error(
        "PREVIEW_CONFIG_INVALID: This project has no configured app service. Mark its frontend script as a service in Project settings.",
      );
    }
    return { scriptName: config.initialName };
  }

  if (result.previewPlan?.status !== "ready") {
    throw new Error(
      "PREVIEW_CONFIG_INVALID: This project needs an app start command. Add one in Project settings and retry.",
    );
  }
  await savePreviewCommands(client, repoRoot, result, config.commands);
  return isActive() ? { scriptName: config.initialName } : null;
}

const LIST_FAILURE =
  "PREVIEW_LIST_FAILED: Unable to read app services. Reconnect to the host and retry.";
const START_FAILURE =
  "PREVIEW_START_FAILED: Unable to start an app service. Check its start command and dependencies.";

async function listServices(client: PreviewClient, workspaceId: string) {
  const result = await client.listWorkspaceScripts(workspaceId).catch(() => {
    throw new Error(LIST_FAILURE);
  });
  if (result.error || (result.workspaceId && result.workspaceId !== workspaceId))
    throw new Error(LIST_FAILURE);
  return result.scripts ?? [];
}

function readyPreview(scripts: WorkspaceScriptPayload[], names: string[], previewName: string) {
  let healthy = true;
  for (const name of names) {
    const script = scripts.find((entry) => entry.scriptName === name);
    if (!script || script.type !== "service")
      throw new Error(
        "PREVIEW_CONFIG_INVALID: An app service was removed. Review its start commands.",
      );
    if (script.lifecycle === "stopped") throw new PreviewServiceStoppedError(script);
    if (script.health !== "healthy") healthy = false;
  }
  if (!healthy) return null;
  const preview = scripts.find((script) => script.scriptName === previewName);
  return preview && isValidPort(preview.port) ? preview : null;
}

function validatePreviewService(target: WorkspaceScriptPayload | undefined) {
  // A stopped service can have no port until the existing host service owner allocates it.
  if (!target || target.type !== "service" || (target.port !== null && !isValidPort(target.port)))
    throw new Error(
      "PREVIEW_CONFIG_INVALID: Select a configured preview service with a valid port.",
    );
}

/** A project that declares `preview.backendMode: "per-client"` needs its own runtime. */
export function isPerClientPreview(target: WorkspaceScriptPayload | undefined): boolean {
  return target?.backendMode === "per-client";
}

export const PREVIEW_INSTANCE_UNSUPPORTED_MESSAGE =
  'PREVIEW_INSTANCE_UNSUPPORTED: This project runs a separate backend for each client. Open it on a host that provides per-client instances, or set preview.backendMode to "shared" in amble.json, lyre.json or paseo.json.';

/**
 * Safety net for the shared start path. A per-client project must never be started as
 * the one shared service; callers that support per-client instances branch to the
 * private viewer before reaching here. Old hosts omit `backendMode`, so existing
 * projects keep their shared behavior.
 */
export function assertPreviewBackendSupported(target: WorkspaceScriptPayload | undefined): void {
  if (isPerClientPreview(target)) throw new Error(PREVIEW_INSTANCE_UNSUPPORTED_MESSAGE);
}

/** Bounded UI launch sequence over the existing service owner. No process ownership. */
export async function startProjectPreview(input: {
  client: PreviewClient;
  workspaceId: string;
  scriptName: string;
  isActive(): boolean;
  onStatus(status: string): void;
  onServiceStarted?(terminalId: string): void;
  /** Every participating service terminal, including running services and late IDs. */
  onServiceTerminalAvailable?(terminalId: string): void;
  /** The selected frontend's terminal, including a service already starting. */
  onPreviewTerminalAvailable?(terminalId: string): void;
}): Promise<WorkspaceScriptPayload | null> {
  const { client, workspaceId, scriptName, isActive, onStatus } = input;
  if (!isActive()) return null;
  const scripts = await listServices(client, workspaceId);
  if (!isActive()) return null;
  const target = scripts.find((script) => script.scriptName === scriptName);
  validatePreviewService(target);
  assertPreviewBackendSupported(target);
  let revealedTerminalId: string | null = null;
  const revealPreviewTerminal = (terminalId: string | null | undefined) => {
    if (!terminalId || terminalId === revealedTerminalId || !isActive()) return;
    revealedTerminalId = terminalId;
    input.onPreviewTerminalAvailable?.(terminalId);
  };
  if (target?.lifecycle === "running") revealPreviewTerminal(target.terminalId);
  const companionNames = /^(?:mobile-test|desktop-test(?:-[23])?)$/.test(scriptName)
    ? ["backend-test", "backend", "api", "server"]
    : ["backend", "api", "server"];
  const companion = companionNames.find(
    (name) =>
      name !== scriptName &&
      scripts.some((script) => script.scriptName === name && script.type === "service"),
  );
  const names = companion ? [companion, scriptName] : [scriptName];
  const availableTerminals = new Set<string>();
  const revealServiceTerminal = (terminalId: string | null | undefined) => {
    if (!terminalId || availableTerminals.has(terminalId) || !isActive()) return;
    availableTerminals.add(terminalId);
    input.onServiceTerminalAvailable?.(terminalId);
  };
  for (const name of names) {
    if (!isActive()) return null;
    const existing = scripts.find((script) => script.scriptName === name);
    if (existing?.lifecycle === "running") {
      revealServiceTerminal(existing.terminalId);
      continue;
    }
    onStatus(`Starting ${name}...`);
    const started = await client.startWorkspaceScript(workspaceId, name).catch(() => {
      throw new Error(START_FAILURE);
    });
    if (!isActive()) return null;
    if (started.error) throw new Error(START_FAILURE);
    if (started.terminalId) input.onServiceStarted?.(started.terminalId);
    revealServiceTerminal(started.terminalId);
    if (name === scriptName) revealPreviewTerminal(started.terminalId);
  }
  onStatus("Waiting for app services to respond...");
  return waitForPreviewServices(input, names, revealPreviewTerminal, revealServiceTerminal);
}

/** After this long without a healthy service the person is told the server is still loading. */
export const PREVIEW_SLOW_START_MS = 30_000;
export const PREVIEW_SLOW_START_STATUS = "Still waiting for the server to load up...";

/**
 * Readiness stays scoped to the active launch and never owns the service process.
 * A slow server is not a failed one: polling continues until the service is healthy,
 * a service exits (PreviewServiceStoppedError carries its exit code) or the launch is
 * cancelled. Past 30 seconds the status says the server is still loading.
 */
async function waitForPreviewServices(
  input: Parameters<typeof startProjectPreview>[0],
  names: string[],
  revealPreviewTerminal: (terminalId: string | null | undefined) => void,
  revealServiceTerminal: (terminalId: string | null | undefined) => void,
): Promise<WorkspaceScriptPayload | null> {
  const { client, workspaceId, scriptName, isActive, onStatus } = input;
  const slowAt = Date.now() + PREVIEW_SLOW_START_MS;
  let announcedSlow = false;
  while (isActive()) {
    const current = await listServices(client, workspaceId);
    if (!isActive()) return null;
    for (const name of names)
      revealServiceTerminal(current.find((script) => script.scriptName === name)?.terminalId);
    revealPreviewTerminal(current.find((script) => script.scriptName === scriptName)?.terminalId);
    const preview = readyPreview(current, names, scriptName);
    if (preview) return isActive() ? preview : null;
    if (!announcedSlow && Date.now() >= slowAt) {
      announcedSlow = true;
      onStatus(PREVIEW_SLOW_START_STATUS);
    }
    await new Promise((resolve) => setTimeout(resolve, 750));
  }
  return null;
}
