import { useEffect, useReducer } from "react";
import { useNotificationPreferences } from "./preferences";
import { isWorkspaceNotificationMuted } from "@getpaseo/protocol/workspace-notifications";

/** Repaint an open menu at expiry; delivery independently checks the actual deadline. */
export function useWorkspaceMute(serverId: string, workspaceId: string) {
  const mutes = useNotificationPreferences((state) => state.workspaceMutes[serverId]);
  const until = mutes?.[workspaceId];
  const muted = isWorkspaceNotificationMuted(mutes, workspaceId);
  const [revision, refresh] = useReducer((value: number) => value + 1, 0);
  useEffect(() => {
    if (typeof until !== "number") return;
    const remaining = until - Date.now();
    if (remaining <= 0) {
      if (muted) refresh();
      return;
    }
    // Persisted timestamps can exceed a JS timer's maximum delay.
    const timer = setTimeout(refresh, Math.min(remaining, 2_147_483_647));
    return () => clearTimeout(timer);
  }, [until, muted, revision]);
  return { until, muted };
}
