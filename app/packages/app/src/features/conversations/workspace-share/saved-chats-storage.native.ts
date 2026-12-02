import * as SecureStore from "expo-secure-store";
import type { SecretStorage } from "./saved-chats";

const KEY = "amble.shared-chats.v1";
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const savedChatsStorage: SecretStorage = {
  read: () => SecureStore.getItemAsync(KEY, options),
  write: (value) => SecureStore.setItemAsync(KEY, value, options),
};
