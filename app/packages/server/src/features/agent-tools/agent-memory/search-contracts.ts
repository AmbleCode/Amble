import type { MemoryScan } from "../../knowledge-and-memory/project-lessons/index.js";

export interface PastConversationSearchResult {
  matches: {
    conversationId: string;
    timestamp: string | null;
    seq: number | null;
    snippet: string;
    source: "user" | "assistant";
    cachedAt: string;
    scan: MemoryScan;
  }[];
  coverage: { status: "complete" | "partial" | "unavailable"; truncated: boolean; stale: boolean };
}
