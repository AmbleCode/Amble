// Web and desktop: browser storage of this app's own origin.
import type { SecretStorage } from "./saved-chats";

const KEY = "amble.shared-chats.v1";

export const savedChatsStorage: SecretStorage = {
  async read() {
    return localStorage.getItem(KEY);
  },
  async write(value) {
    localStorage.setItem(KEY, value);
  },
};
