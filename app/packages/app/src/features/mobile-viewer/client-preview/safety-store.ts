import AsyncStorage from "@/storage/legacy-key-storage";
import { createBlockedAppSenders } from "./blocked-senders";

/** No read or event listener starts at import. Each subscriber owns its listener. */
export const sharedAppBlocks = createBlockedAppSenders({
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  exclusive: (operation) =>
    typeof navigator !== "undefined" && navigator.locks
      ? navigator.locks.request("amble-shared-app-blocked-senders-v1", operation)
      : operation(),
  subscribe: (listener) => {
    if (typeof window === "undefined" || typeof window.addEventListener !== "function")
      return () => {};
    const changed = (event: StorageEvent) => {
      if (event.key === null || event.key.endsWith("amble-shared-app-blocked-senders-v1"))
        listener(event.newValue);
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  },
});
