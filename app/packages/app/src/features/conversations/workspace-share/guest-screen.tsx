import { useEffect } from "react";
import { Redirect, useLocalSearchParams } from "expo-router";
import { buildSettingsSectionRoute } from "@/utils/host-routes";
import { liveChats } from "./guest-ports";
import { SharedChatView } from "./shared-chat-view";
import { useLiveChats } from "./use-live-chats";

/**
 * One joined chat, at `/shared-chat?chat=<shareId>`. It uses no paired computer and offers no
 * host, agent, file or terminal navigation. Joining and the list of joined chats live in
 * Settings > Shared chats and the sidebar's Shared group; the address without a chat, which was
 * the old Shared chat page, sends a person there.
 */
export function SharedChatScreen() {
  const { chat } = useLocalSearchParams<{ chat?: string }>();
  const live = useLiveChats();
  useEffect(() => {
    void liveChats.start();
  }, []);
  const open = live.chats.find((entry) => entry.shareId === chat);
  if (open) return <SharedChatView key={open.shareId} shareId={open.shareId} state={open.state} />;
  // Wait for the saved chats to connect before deciding that this one has ended.
  if (chat && !live.loaded) return null;
  // COMPAT(sharedChatPageRedirect): the standalone Shared chat page was removed. An old link, a
  // pasted-link hand-off or a chat that has ended opens Settings > Shared chats instead. Added
  // 2026-12-23, remove after 2027-06-23.
  return <Redirect href={buildSettingsSectionRoute("shared-chats")} />;
}
