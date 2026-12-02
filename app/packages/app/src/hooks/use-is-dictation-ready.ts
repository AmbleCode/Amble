// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback } from "react";

import type { HostRuntimeAgentDirectoryStatus } from "@/runtime/host-runtime";
import { useManagedVoice } from "@/features/voice/managed-voice";
import { useSessionStore } from "@/stores/session-store";
import { getVoiceReadinessState } from "@/utils/server-info-capabilities";

function isLegacyDictationReady(agentDirectoryStatus: HostRuntimeAgentDirectoryStatus): boolean {
  return (
    agentDirectoryStatus === "ready" ||
    agentDirectoryStatus === "revalidating" ||
    agentDirectoryStatus === "error_after_ready"
  );
}

export function useIsDictationReady({
  serverId,
  isConnected,
  agentDirectoryStatus,
}: {
  serverId: string;
  isConnected: boolean;
  agentDirectoryStatus: HostRuntimeAgentDirectoryStatus;
}): boolean {
  const managed = useManagedVoice(serverId);
  // A host that advertises a managed allowance and reports it exhausted or unavailable stops
  // dictation; a host that advertises none (local speech, older daemons) keeps its own readiness.
  const managedBlocks = (managed.usage !== null || managed.daily !== null) && !managed.allowed;
  const dictationCapabilityEnabled = useSessionStore(
    useCallback(
      (state) => {
        const serverInfo = state.sessions[serverId]?.serverInfo ?? null;
        return (
          getVoiceReadinessState({
            serverInfo,
            mode: "dictation",
          })?.enabled ?? null
        );
      },
      [serverId],
    ),
  );

  if (!isConnected || managedBlocks) {
    return false;
  }

  return dictationCapabilityEnabled ?? isLegacyDictationReady(agentDirectoryStatus);
}
