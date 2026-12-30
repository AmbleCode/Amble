// The existing "paste pairing link" box also accepts a shared-chat link. It is handed over in
// memory, so the link's secret never appears in a route or browser history.
import { useCallback } from "react";
import { useRouter } from "expo-router";
import { WORKSPACE_SHARE_LINK_PREFIX } from "@getpaseo/protocol/workspace-share";
import { buildSettingsSectionRoute } from "@/utils/host-routes";
import { liveChats } from "./guest-ports";
import type { SavedSharedChat } from "./saved-chats";

let pending: string | null = null;

export function takePendingLink(): string | null {
  const link = pending;
  pending = null;
  return link;
}

/** Connects a joined chat and shows it. Only its share id is in the route, never the secret. */
export function useOpenJoinedChat() {
  const router = useRouter();
  return useCallback(
    (chat: SavedSharedChat) => {
      // Already connected: keep that connection and what has been typed.
      const live = liveChats.snapshot().chats;
      if (!live.some((entry) => entry.shareId === chat.shareId)) liveChats.open(chat);
      router.navigate({ pathname: "/shared-chat", params: { chat: chat.shareId } });
    },
    [router],
  );
}

/**
 * Returns a handler that is true when the pasted text was a shared-chat link. Where the caller
 * can show the join dialog itself it passes `onLink`; otherwise the link goes to Settings > Shared chats,
 * which opens the same dialog with it filled in.
 */
export function useSharedChatIntake(onLink?: (link: string) => void) {
  const router = useRouter();
  return useCallback(
    (raw: string): boolean => {
      if (!raw.trim().startsWith(WORKSPACE_SHARE_LINK_PREFIX)) return false;
      if (onLink) {
        onLink(raw.trim());
        return true;
      }
      pending = raw.trim();
      router.push(buildSettingsSectionRoute("shared-chats"));
      return true;
    },
    [onLink, router],
  );
}
