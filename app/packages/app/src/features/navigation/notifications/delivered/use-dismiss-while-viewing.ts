import { useEffect } from "react";
import { useAppActivelyVisible } from "@/hooks/use-app-visible";
import { dismissChatNotifications } from "./dismiss";

/** Clears a chat's stale alerts when it is opened, or the app returns with it on screen. */
export function useDismissWhileViewing(
  serverId: string,
  agentId: string | null | undefined,
  focused: boolean,
): void {
  const viewing = useAppActivelyVisible() && focused;
  useEffect(() => {
    if (viewing && agentId) void dismissChatNotifications({ serverId, agentId });
  }, [viewing, serverId, agentId]);
}
