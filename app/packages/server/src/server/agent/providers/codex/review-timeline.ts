import type { AgentTimelineItem } from "../../agent-sdk-types.js";

/** Map Codex's native review entered/exited items onto the shared timeline. */
export function mapNativeReviewTimelineItem(
  item: Record<string, unknown>,
  reviewType: "enteredReviewMode" | "exitedReviewMode",
): AgentTimelineItem | null {
  return typeof item.review === "string"
    ? {
        type: "assistant_message",
        messageId: typeof item.id === "string" ? `${reviewType}:${item.id}` : undefined,
        text:
          reviewType === "enteredReviewMode"
            ? `AI review started: ${item.review}`
            : `AI review result\n\n${item.review}`,
      }
    : null;
}
