// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback } from "react";
import { router } from "expo-router";
import { useNewChatRoute } from "@/components/quick-access/use-new-chat-route";
import { useKeyboardActionHandler } from "@/hooks/use-keyboard-action-handler";
import type { KeyboardActionId } from "@/keyboard/keyboard-action-dispatcher";
import { useHosts } from "@/runtime/host-runtime";

const WORKSPACE_NEW_ACTIONS: readonly KeyboardActionId[] = ["workspace.new"];

export function useGlobalNewWorkspaceAction() {
  const hosts = useHosts();
  const route = useNewChatRoute();

  const handle = useCallback(() => {
    if (hosts.length === 0) {
      return false;
    }
    router.navigate(route as never);
    return true;
  }, [hosts.length, route]);

  useKeyboardActionHandler({
    handlerId: "workspace-new-global",
    actions: WORKSPACE_NEW_ACTIONS,
    enabled: hosts.length > 0,
    priority: 0,
    handle,
  });
}
