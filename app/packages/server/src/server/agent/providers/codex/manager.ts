import type { AgentSessionConfig } from "../../agent-sdk-types.js";
import {
  MANAGER_TOOL_NAMES,
  ManagerError,
} from "../../../../features/manager-suite/manager/index.js";
import {
  assertCodexRemoteInferenceRuntime,
  codexRemoteInferenceConfig,
  codexRemoteInferenceLaunchArgs,
} from "./remote-inference.js";
import { applyCodexToolPolicy } from "./options.js";

/** Reuse the adapter's existing execution isolation while retaining the host's Manager endpoint. */
export function applyCodexManagerRequest(
  params: Record<string, unknown>,
  config: AgentSessionConfig,
): void {
  if (!config.managerCoordinator) return;
  const current = params.config as Record<string, unknown> | undefined;
  const servers = current?.mcp_servers as Record<string, unknown> | undefined;
  const amble = servers?.amble as Record<string, unknown> | undefined;
  if (!amble) throw new ManagerError("MANAGER_UNAVAILABLE");
  params.environments = [];
  params.approvalPolicy = "never";
  params.approvalsReviewer = "user";
  params.config = applyCodexToolPolicy(
    {
      ...current,
      ...codexRemoteInferenceConfig(),
      mcp_servers: { amble: { ...amble, enabled_tools: [...MANAGER_TOOL_NAMES] } },
    },
    { preapproved: MANAGER_TOOL_NAMES.map((tool) => ({ kind: "mcp", server: "amble", tool })) },
  );
  if ("threadId" in params) params.sandboxPolicy = { type: "readOnly" };
  else params.sandbox = "read-only";
  delete params.collaborationMode;
}

// Disable inherited tools/hooks before provider startup, then bind the admitted MCP endpoint per thread.
export const codexManagerLaunchArgs = codexRemoteInferenceLaunchArgs;

export function assertCodexManagerRuntime(enabled: boolean | undefined, userAgent: unknown): void {
  if (!enabled) return;
  try {
    assertCodexRemoteInferenceRuntime(true, userAgent);
  } catch {
    throw new Error(
      "MANAGER_PROVIDER_UNSUPPORTED: Update Codex to 0.156.0 or newer and refresh it in Amble before using Manager.",
    );
  }
}
