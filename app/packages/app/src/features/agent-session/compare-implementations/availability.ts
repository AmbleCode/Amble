import { isDevelopmentBuild } from "@/constants/build-profile";

/**
 * Owner decision for 0.2.6: Compare implementations is reachable in development builds only,
 * including its direct route. The screen, storage, text, translations and saved preference
 * stay in the tree.
 */
export const COMPARE_IMPLEMENTATIONS_ENTRY_ENABLED = isDevelopmentBuild;
