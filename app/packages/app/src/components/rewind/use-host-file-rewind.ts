import type { AgentCapabilityFlags } from "@getpaseo/protocol/agent-types";
import { useHostFeature } from "@/runtime/host-features";

/**
 * What this computer can do about files: show a reviewed restore, or run the provider's own rewind
 * when asked. File choices are hidden where it can do neither.
 */
export function useHostFileRewind(
  serverId: string | undefined,
  capabilities: AgentCapabilityFlags | null | undefined,
) {
  const review = useHostFeature(serverId, "safeRewindPreview");
  const provider = useHostFeature(serverId, "providerFileRewind");
  const files = review || provider;
  return {
    providerRestore: provider,
    capabilities:
      capabilities && !files
        ? { ...capabilities, supportsRewindFiles: false, supportsRewindBoth: false }
        : capabilities,
  };
}
