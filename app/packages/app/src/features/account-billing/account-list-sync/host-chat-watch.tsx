import { useEffect } from "react";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { useSessionStore } from "@/stores/session-store";
import { useAccountListSyncStore } from "./store";
import { useHostChatSyncStore } from "./host-chat-store";
import { startHostChatSync } from "./host-chat-sync";
import { applyHostChatVisibility } from "./host-chat-lists";

export function HostChatSyncWatch({ hydrated }: { hydrated: boolean }) {
  const enabled = useAccountListSyncStore((state) => state.enabled);
  useEffect(() => {
    if (!enabled || !hydrated) return;
    return startHostChatSync({
      sessions: () => useSessionStore.getState().sessions,
      pending: () => useHostChatSyncStore.getState().pending,
      savePending: (pending) => useHostChatSyncStore.getState().savePending(pending),
      changeId: () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
      subscribeIntents: (listener) =>
        useWorkspaceLayoutStore.subscribe((state, previous) => {
          if (
            state.chatVisibilityIntent &&
            state.chatVisibilityIntent !== previous.chatVisibilityIntent
          )
            listener(state.chatVisibilityIntent);
        }),
      subscribeHosts: (listener) =>
        useSessionStore.subscribe((state, previous) => {
          const entries = Object.entries(state.sessions);
          if (
            entries.length !== Object.keys(previous.sessions).length ||
            entries.some(([id, session]) => {
              const prior = previous.sessions[id];
              return (
                !prior ||
                session.agents !== prior.agents ||
                session.client !== prior.client ||
                session.clientGeneration !== prior.clientGeneration ||
                session.hasHydratedAgents !== prior.hasHydratedAgents
              );
            })
          )
            listener();
        }),
      apply: applyHostChatVisibility,
    });
  }, [enabled, hydrated]);
  return null;
}
