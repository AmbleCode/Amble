// How the chat's Share reaches the team: the same per-computer access, on the computer's Devices
// page, with this chat's project ticked. Offered only while the account service offers teams.
import { useCallback } from "react";
import { router, type Href } from "expo-router";
import { useAccountUserId } from "@/features/account-billing/account/session/signed-in";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { useSessionStore } from "@/stores/session-store";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { setSharedProject } from "./shared-project";
import { exchangeOrganization } from "./transport";

/** Opens the team access for this computer, or null when there is nothing to offer. */
export function useTeamShare(
  serverId: string,
  agentId: string,
  onClose?: () => void,
): (() => void) | null {
  const userId = useAccountUserId();
  const supported = useHostFeature(serverId, "teamMemberAccess");
  const projectId = useSessionStore((state) => {
    const session = state.sessions[serverId];
    const workspaceId = session?.agents.get(agentId)?.workspaceId;
    return (workspaceId ? session?.workspaces.get(workspaceId)?.projectId : null) ?? null;
  });
  const teams = useFetchQuery({
    queryKey: ["team-share-offered", userId],
    dataShape: "value",
    staleTimeMs: 60_000,
    retry: false,
    enabled: supported && userId !== null,
    queryFn: async () => {
      await exchangeOrganization(userId!, { kind: "list", orgId: null });
      return true;
    },
  });
  const open = useCallback(() => {
    setSharedProject(serverId, projectId);
    onClose?.();
    router.push(buildSettingsHostSectionRoute(serverId, "devices") as Href);
  }, [onClose, projectId, serverId]);
  return supported && teams.data === true ? open : null;
}
