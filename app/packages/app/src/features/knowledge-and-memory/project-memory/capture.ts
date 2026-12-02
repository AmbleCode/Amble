import type { StreamItem } from "@/types/stream";

export interface MemoryCaptureSource {
  id: string;
  /** Canonical committed message identity, distinct from the rendered row/client ID. */
  messageId?: string;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
  conversationId: string;
  provider: string | null;
}

/** Only visible conversation messages are candidates; tool results and thoughts stay separate. */
export function collectMemoryCaptureSources(
  items: readonly StreamItem[],
  conversationId: string | null,
  provider: string | null,
): MemoryCaptureSource[] {
  if (!conversationId) return [];
  const unique = new Map<string, MemoryCaptureSource>();
  for (const item of items) {
    if (item.kind !== "user_message" && item.kind !== "assistant_message") continue;
    if (!item.text.trim() || !Number.isFinite(item.timestamp.getTime())) continue;
    unique.set(item.id, {
      id: item.id,
      ...(item.messageId ? { messageId: item.messageId } : {}),
      role: item.kind === "user_message" ? "user" : "assistant",
      text: item.text,
      timestamp: item.timestamp.toISOString(),
      conversationId,
      provider,
    });
  }
  return [...unique.values()].slice(-20).toReversed();
}

/** Provenance is ordinary entry text so the strict portable v1 artifact remains readable. */
export function capturedDecisionText(source: MemoryCaptureSource): string {
  const citation = `\n\nSource: conversation ${source.conversationId}; message ${source.id}; ${source.role}; ${source.timestamp}.`;
  return `${source.text.slice(0, Math.max(0, 4000 - citation.length))}${citation}`;
}
