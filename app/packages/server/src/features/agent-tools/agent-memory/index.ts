export { AgentMemorySessions } from "./sessions.js";
export type { SessionMemorySnapshot } from "./sessions.js";
export { OWNER_FACT_PROJECT, UserProfileMemory } from "./user-profile.js";
export type { UserProfilePersistence, UserProfileState, UserProfileView } from "./user-profile.js";
export { FileUserMemoryStorage } from "./user-storage.js";
export { registerAgentMemoryToolsInScope } from "./tools.js";
export type { AgentMemoryToolPort } from "./tools.js";
export { searchPastConversations } from "./search.js";
export type { PastConversationSearchPorts } from "./search.js";
export type { PastConversationSearchResult } from "./search-contracts.js";
export { ConversationMemoryIndex } from "./conversation-index.js";
export type {
  ConversationMemoryIndexPorts,
  IndexedConversationSource,
} from "./conversation-index.js";
export {
  containsMemoryContext,
  fenceMemoryContext,
  stripMemoryContext,
  MEMORY_FENCE_OPEN,
  MEMORY_FENCE_CLOSE,
} from "./memory-fence.js";
export { createMemoryConversationSearch } from "./search-owner.js";
