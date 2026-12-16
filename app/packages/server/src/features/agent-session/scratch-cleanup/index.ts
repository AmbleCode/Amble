import { ScratchCleanup, type ScratchCleanupOptions } from "./service.js";

/** Starts listening for the agent writes to track and the archived chats to clean. */
export function startScratchCleanup(options: ScratchCleanupOptions): ScratchCleanup {
  return new ScratchCleanup(options);
}
