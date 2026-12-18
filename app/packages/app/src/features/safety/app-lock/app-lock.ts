import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { createAppLock } from "./controller";

const KEY = "amble-app-lock";

export const appLock = createAppLock({
  device: {
    async canAuthenticate() {
      const level = await LocalAuthentication.getEnrolledLevelAsync();
      return level !== LocalAuthentication.SecurityLevel.NONE;
    },
    async authenticate(reason) {
      // Leaving the device fallback on keeps the passcode as the way back in.
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: reason,
        disableDeviceFallback: false,
      });
      return result.success;
    },
  },
  storage: {
    read: async () => (await SecureStore.getItemAsync(KEY)) === "1",
    write: (enabled) => SecureStore.setItemAsync(KEY, enabled ? "1" : "0"),
  },
});
