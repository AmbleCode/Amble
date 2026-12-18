import { SANDBOX_TOOLS_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import type {
  SandboxToolsGetRequest,
  SandboxToolsSetRequest,
  SandboxToolsSettings,
  SandboxToolsSnapshot,
} from "@getpaseo/protocol/sandbox-tools";
import type { SessionOutboundMessage } from "../../../server/messages.js";
import {
  SandboxToolsConfigSchema,
  readSandboxToolsConfig,
  saveSandboxToolsConfig,
  type SandboxToolsConfig,
} from "./config.js";

export type SandboxToolsRequest = SandboxToolsGetRequest | SandboxToolsSetRequest;

export interface SandboxToolsSessionPorts {
  /** This computer's Amble home. The client never supplies or learns it. */
  home: string;
  /** Live owner authority, rechecked for every request. */
  canManage(): boolean;
  emit(message: SessionOutboundMessage): void;
  /** The engine a sandbox would use now. Defaults to asking Docker, then Podman. */
  detectEngine?: () => Promise<"docker" | "podman" | null>;
}

function toSettings(config: SandboxToolsConfig): SandboxToolsSettings {
  return {
    enabled: config.enabled,
    mode: config.mode,
    scope: config.scope,
    backend: config.backend,
    workspaceAccess: config.workspaceAccess,
    extraFolders: config.extraFolders.map((folder) => ({
      hostPath: folder.hostPath,
      ...(folder.containerPath ? { containerPath: folder.containerPath } : {}),
      readOnly: folder.readOnly,
    })),
    image: config.image,
    ...(config.setupCommand ? { setupCommand: config.setupCommand } : {}),
    network: config.network,
  };
}

async function defaultDetectEngine(): Promise<"docker" | "podman" | null> {
  const { ContainerCliRuntime } = await import("../../cloud/temporary-containers/index.js");
  return (await new ContainerCliRuntime().engine())?.command ?? null;
}

export async function inspectSandboxTools(
  home: string,
  detectEngine: () => Promise<"docker" | "podman" | null> = defaultDetectEngine,
): Promise<SandboxToolsSnapshot> {
  const read = readSandboxToolsConfig(home);
  const engine = await detectEngine().catch(() => null);
  return {
    settings: toSettings(read.config),
    fileState: read.fileState,
    ...(read.ok ? {} : { message: read.message }),
    engine,
  };
}

/** The `sandbox.tools.*` seam: reads or saves `sandbox-tools.json`, owner only. */
export async function handleSandboxToolsRequest(
  request: SandboxToolsRequest,
  ports: SandboxToolsSessionPorts,
): Promise<void> {
  const fail = (code: string, error: string) =>
    ports.emit({
      type: "rpc_error",
      payload: { requestId: request.requestId, requestType: request.type, code, error },
    });
  if (!ports.canManage()) {
    fail(
      SANDBOX_TOOLS_DIAGNOSTIC_CODES.DENIED,
      "Sandboxed agent tools require owner access to this computer.",
    );
    return;
  }
  if (request.type === "sandbox.tools.get.request") {
    ports.emit({
      type: "sandbox.tools.get.response",
      payload: {
        requestId: request.requestId,
        snapshot: await inspectSandboxTools(ports.home, ports.detectEngine),
      },
    });
    return;
  }
  // Keep the saved fields this screen does not edit (limits, user, env, idle time).
  const existing = readSandboxToolsConfig(ports.home);
  if (!existing.ok && existing.fileState === "unreadable") {
    fail(
      SANDBOX_TOOLS_DIAGNOSTIC_CODES.SAVE_FAILED,
      "Amble could not read the sandbox settings file, so it was not changed.",
    );
    return;
  }
  const merged = {
    ...(existing.ok ? existing.config : {}),
    ...request.settings,
    // An omitted setup command means the person cleared it.
    setupCommand: request.settings.setupCommand,
  };
  const parsed = SandboxToolsConfigSchema.safeParse(merged);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    fail(
      SANDBOX_TOOLS_DIAGNOSTIC_CODES.INVALID,
      `${issue?.path.join(".") || "settings"}: ${issue?.message ?? "invalid"}`,
    );
    return;
  }
  try {
    await saveSandboxToolsConfig(ports.home, parsed.data);
  } catch {
    fail(
      SANDBOX_TOOLS_DIAGNOSTIC_CODES.SAVE_FAILED,
      "Amble could not save the sandbox settings. The previous file is unchanged.",
    );
    return;
  }
  ports.emit({
    type: "sandbox.tools.set.response",
    payload: {
      requestId: request.requestId,
      snapshot: await inspectSandboxTools(ports.home, ports.detectEngine),
    },
  });
}
