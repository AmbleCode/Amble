// Contains work by Silent Hacks, Apache-2.0.
// Modified by Amble 2026-10-16:
// search authorized Amble snapshots only; exclude provider homes and hidden/tool text.
export { createConversationSearch } from "./internals.js";
export type {
  ConversationContentMatch,
  ConversationSearchCoverage,
  ConversationSearchOptions,
} from "./internals.js";
