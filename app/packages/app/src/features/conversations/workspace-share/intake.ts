// The existing "paste pairing link" box also accepts a shared-chat link. It is handed over in
// memory, so the link's secret never appears in a route or browser history.
import { useCallback } from "react";
import { useRouter } from "expo-router";
import { WORKSPACE_SHARE_LINK_PREFIX } from "@getpaseo/protocol/workspace-share";
import type { SavedSharedChat } from "./saved-chats";

let pending: string | null = null;
let pendingChat: SavedSharedChat | null = null;

export function takePendingLink(): string | null {
  const link = pending;
  pending = null;
  return link;
}

/** The chat just joined from Add computer, which the Shared chat page opens on arrival. */
export function takePendingChat(): SavedSharedChat | null {
  const chat = pendingChat;
  pendingChat = null;
  return chat;
}

/** The way back to chats already joined. */
export function useOpenSharedChats() {
  const router = useRouter();
  return useCallback(() => router.push("/shared-chat"), [router]);
}

/** Opens a chat joined from the Join a shared chat dialog in Add computer. */
export function useOpenJoinedChat() {
  const router = useRouter();
  return useCallback(
    (chat: SavedSharedChat) => {
      pendingChat = chat;
      router.push("/shared-chat");
    },
    [router],
  );
}

/**
 * Returns a handler that is true when the pasted text was a shared-chat link. Where the caller
 * can show the join dialog itself it passes `onLink`; otherwise the link goes to the Shared chat
 * page, which opens the same dialog with it filled in.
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
      router.push("/shared-chat");
      return true;
    },
    [onLink, router],
  );
}
