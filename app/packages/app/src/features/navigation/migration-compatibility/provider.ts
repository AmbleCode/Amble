import type { AgentRuntimeInfo, ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";

export type ProviderCompatibilityStatus =
  | "ready"
  | "notInstalled"
  | "disabled"
  | "unavailable"
  | "unknown";
export interface ProviderCompatibility {
  label: string | null;
  status: ProviderCompatibilityStatus;
  tools: "supported" | "unsupported" | "unknown";
  model: string | null;
  mode: string | null;
}

function readiness(
  snapshot: ProviderSnapshotEntry | null | undefined,
): ProviderCompatibilityStatus {
  if (!snapshot) return "unknown";
  if (snapshot.notInstalled) return "notInstalled";
  if (!snapshot.enabled) return "disabled";
  return snapshot.status === "ready" ? "ready" : "unavailable";
}

function toolSupport(reported: boolean | undefined): ProviderCompatibility["tools"] {
  if (reported === undefined) return "unknown";
  return reported ? "supported" : "unsupported";
}

/** A provider capability and running model do not prove that any configuration was loaded. */
export function summarizeProviderCompatibility(
  snapshot: ProviderSnapshotEntry | null | undefined,
  runtime: AgentRuntimeInfo | null | undefined,
): ProviderCompatibility {
  const matchingRuntime = snapshot && runtime?.provider === snapshot.provider ? runtime : null;
  return {
    label: snapshot?.label ?? snapshot?.provider ?? null,
    status: readiness(snapshot),
    tools: toolSupport(snapshot?.supportsMcpServers),
    model: matchingRuntime?.model ?? null,
    mode: matchingRuntime?.modeId ?? null,
  };
}
