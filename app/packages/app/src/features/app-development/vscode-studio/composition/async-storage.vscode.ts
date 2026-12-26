import AsyncStorage from "@react-native-async-storage/async-storage";
import { withLegacyKeyFallback } from "../../../../storage/legacy-key-fallback";
import { createStudioAsyncStorage } from "../persistence";

// This overlay is resolved before owner stores import. The explicit boot owns the
// VS Code state port; account/private origin storage retains its existing owner.
// Metro resolves the AsyncStorage import below to the browser-origin package only for this
// file; every other importer receives this overlay. Wrap the package here, from the module that
// holds no AsyncStorage import, so the overlay never waits on a module that waits on it.
const api = typeof window === "undefined" ? undefined : window.__AMBLE_STUDIO_BOOT__?.api;
if (!api) throw new Error("AMBLE_STUDIO_PERSISTENCE_BOOT_REQUIRED");
export default createStudioAsyncStorage({
  api,
  fallback: withLegacyKeyFallback(AsyncStorage),
});
