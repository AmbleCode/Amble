import type { RestartRecoveryNotice } from "@getpaseo/protocol/messages";
import { useEffect, useMemo } from "react";
import { useShallow } from "zustand/shallow";
import { useSidebarCallouts } from "@/contexts/sidebar-callout-context";
import { useSessionStore } from "@/stores/session-store";
import { buildRestartRecoveryCallout } from "./restart-recovery-callout-policy";

/**
 * Shows the sidebar note when a connected computer restarted while chats were working. Dismissal
 * is stored per computer and recovery time. Mounted once in the app shell.
 */
export function RestartRecoveryCalloutSource() {
  const callouts = useSidebarCallouts();
  const entries = useSessionStore(
    useShallow(
      (state): Array<string | RestartRecoveryNotice> =>
        Object.entries(state.sessions).flatMap(([serverId, session]) => {
          const notice = session?.serverInfo?.restartRecovery;
          return notice ? [serverId, notice] : [];
        }),
    ),
  );
  const built = useMemo(() => {
    const items = [];
    for (let i = 0; i + 1 < entries.length; i += 2) {
      const serverId = entries[i];
      const notice = entries[i + 1];
      if (typeof serverId === "string" && typeof notice === "object") {
        items.push(buildRestartRecoveryCallout(serverId, notice));
      }
    }
    return items;
  }, [entries]);

  useEffect(() => {
    const releases = built.map((callout) => callouts.show(callout));
    return () => {
      for (const release of releases) release();
    };
  }, [built, callouts]);

  return null;
}
