import { useCallback, useEffect, useMemo } from "react";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { useSessionStore } from "@/stores/session-store";
import {
  subscribePreviewQuickAccessActions,
  updatePreviewQuickAccess,
} from "@/features/mobile-viewer/client-preview";
import { previewAgentActivity } from "./preview-quick-access-model";

/**
 * Developer-only activity metadata for the exact workspace. The legacy bounded payload
 * keeps an empty project list for native-module compatibility; app switching lives in Library.
 */
export function usePreviewQuickAccess({ active, serverId }: { active: boolean; serverId: string }) {
  const selection = useActiveWorkspaceSelection();
  const current = useMemo(
    () => (selection ? { serverId: selection.serverId, workspaceId: selection.workspaceId } : null),
    [selection],
  );
  const push = useCallback(() => {
    const session = useSessionStore.getState().sessions[serverId];
    const agents =
      current?.serverId === serverId
        ? [...(session?.agents.values() ?? [])].filter(
            (agent) => agent.workspaceId === current.workspaceId && !agent.archivedAt,
          )
        : [];
    const state = previewAgentActivity(agents);
    updatePreviewQuickAccess({
      projects: [],
      ...(current && state ? { activity: { ...current, state } } : {}),
    });
  }, [current, serverId]);
  useEffect(() => {
    if (!active) return;
    push();
    // Coalesce session-store updates without keeping app-list or service subscriptions alive.
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        push();
      }, 900);
    };
    const unsubscribe = useSessionStore.subscribe(schedule);
    return () => {
      if (timer) clearTimeout(timer);
      unsubscribe();
    };
  }, [active, push]);
  useEffect(() => {
    if (!active) return;
    return subscribePreviewQuickAccessActions((action) => {
      // Older native modules may still ask for refresh or emit the retired switcher action.
      if (action.action === "refresh") push();
    });
  }, [active, push]);
}
