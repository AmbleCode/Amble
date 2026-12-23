import { useSessionStore } from "@/stores/session-store";

/**
 * True when the host operator turned this control off (`server_info.disabledFeatures`). A host
 * that does not report the list shows every control. The host also refuses the matching request,
 * so this only keeps people from reaching a control that would fail.
 */
export function useOperatorFeatureDisabled(
  serverId: string | null | undefined,
  featureId: string,
): boolean {
  const id = serverId?.trim() ?? "";
  return useSessionStore(
    (state) => state.sessions[id]?.serverInfo?.disabledFeatures?.includes(featureId) === true,
  );
}
