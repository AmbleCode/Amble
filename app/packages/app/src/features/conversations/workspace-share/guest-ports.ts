// The app's own pinned encrypted channels, reused for a guest.
import { openOwnerChannel } from "@/features/remote-routes/remote-access/channel/index";
import type { GuestPorts } from "./guest-client";
import { createLiveChats } from "./live-chats";
import { createSavedChats } from "./saved-chats";
import { savedChatsStorage } from "./saved-chats-storage";

export const guestPorts: GuestPorts = {
  open: (route) => openOwnerChannel(route),
};

export const savedChats = createSavedChats(savedChatsStorage);

export const liveChats = createLiveChats(guestPorts, savedChats);
