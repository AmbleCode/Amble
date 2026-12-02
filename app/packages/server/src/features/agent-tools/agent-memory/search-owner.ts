import type { PastConversationSearchResult } from "./search-contracts.js";
import {
  AgentMemoryError,
  type MemoryAccess,
} from "../../knowledge-and-memory/project-lessons/index.js";
import type { ConversationMemoryIndex } from "./conversation-index.js";
import { searchPastConversations, type PastConversationSearchPorts } from "./search.js";

/** The optional index may be disabled/unavailable without removing existing cache search. */
export function createMemoryConversationSearch(ports: {
  index?: Pick<ConversationMemoryIndex, "search">;
  cache: PastConversationSearchPorts;
}) {
  return async (
    access: MemoryAccess,
    query: string,
    signal?: AbortSignal,
  ): Promise<PastConversationSearchResult> => {
    if (ports.index) {
      try {
        const indexed = await ports.index.search(access, query, signal);
        if (indexed.coverage.status !== "unavailable") return indexed;
      } catch (error) {
        if (
          !(error instanceof AgentMemoryError) ||
          !["UNAVAILABLE", "CONSENT_REQUIRED"].includes(error.code)
        )
          throw error;
      }
    }
    return searchPastConversations(ports.cache, access, query, signal);
  };
}
