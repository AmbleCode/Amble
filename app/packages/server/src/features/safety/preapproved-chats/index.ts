/** Public entry for pre-approved-only chats (ADR-0452). Hosts import from here only. */
export {
  createPreapprovedChats,
  formatSkipped,
  PREAPPROVED_FILE,
  refusalText,
  safeTarget,
  SKIPPED_MAX,
} from "./state.js";
export type { PreapprovedChats, PreapprovedChatsOptions } from "./state.js";
export { refuseWhilePreapprovedOnly } from "./seam.js";
export type { PreapprovedDecision } from "./seam.js";
export { handlePreapprovedChatRequest } from "./settings.js";
export type { PreapprovedChatPorts } from "./settings.js";
