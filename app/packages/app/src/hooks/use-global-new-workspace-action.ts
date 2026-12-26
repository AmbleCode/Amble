// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback } from "react";
import { router } from "expo-router";
import { useActionHandler } from "@/actions";
import { useNewChatRoute } from "@/components/quick-access/use-new-chat-route";
import { selectHostFeature } from "@/runtime/host-features";
import { useHosts } from "@/runtime/host-runtime";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { useSessionStore } from "@/stores/session-store";
import { selectWorkspace } from "@/stores/session-store-hooks/selectors";
import { buildNewWorkspaceRoute } from "@/utils/host-routes";

export function useGlobalNewWorkspaceAction() {
  const hosts = useHosts();
  const route = useNewChatRoute();
  const selection = useActiveWorkspaceSelection();
  const serverId = selection?.serverId ?? null;
  const workspaceId = selection?.workspaceId ?? null;

  const handle = useCallback(() => {
    if (hosts.length === 0) {
      return { handled: false } as const;
    }
    const state = useSessionStore.getState();
    // The next workspace starts where the active one is: with no project when it has none.
    if (serverId && selectWorkspace(state, serverId, workspaceId)?.projectId === null) {
      const noProject = selectHostFeature(state, serverId, "projectlessWorkspaces");
      router.navigate(buildNewWorkspaceRoute({ serverId, noProject }) as never);
    } else {
      router.navigate(route as never);
    }
    return undefined;
  }, [hosts.length, route, serverId, workspaceId]);

  useActionHandler("paseo/workspace.new", handle, { enabled: hosts.length > 0 });
}
