import backing from "../../../../storage/legacy-key-storage";
import { createStudioAsyncStorage } from "../persistence";

// This overlay is resolved before owner stores import. The explicit boot owns the
// VS Code state port; account/private origin storage retains its existing owner.
const api = typeof window === "undefined" ? undefined : window.__AMBLE_STUDIO_BOOT__?.api;
if (!api) throw new Error("AMBLE_STUDIO_PERSISTENCE_BOOT_REQUIRED");
export default createStudioAsyncStorage({ api, fallback: backing });
