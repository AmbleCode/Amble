// The app's own pinned encrypted channels, reused for a guest.
import { isWeb } from "@/constants/platform";
import { openOwnerChannel } from "@/features/remote-routes/remote-access/channel/index";
import type { GuestPorts } from "./guest-client";
import { guestLanProof } from "./guest-lan-proof";
import { createLiveChats } from "./live-chats";
import { createSavedChats } from "./saved-chats";
import { savedChatsStorage } from "./saved-chats-storage";

export const guestPorts: GuestPorts = {
  open: async (route, secret, signal) => {
    // Only the local-network route has a kind, and only a browser or desktop window needs a proof.
    if (!isWeb || !secret || !("kind" in route)) return openOwnerChannel(route, signal);
    return openOwnerChannel(route, signal, await guestLanProof(secret, route.serverId));
  },
};

export const savedChats = createSavedChats(savedChatsStorage);

export const liveChats = createLiveChats(guestPorts, savedChats);
