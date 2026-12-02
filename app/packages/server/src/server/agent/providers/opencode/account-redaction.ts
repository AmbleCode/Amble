import type { AgentStreamEvent, AgentTimelineItem } from "../../agent-sdk-types.js";
import { openCodeAccountFailure, OPENCODE_ACCOUNT_RUNTIME_FAILED } from "./accounts.js";

function redactedOpenCodeTimelineItem(item: AgentTimelineItem): AgentTimelineItem {
  if (item.type === "error" || (item.type === "notification" && item.level === "error"))
    return { ...item, message: openCodeAccountFailure(item.message) };
  if (item.type === "tool_call" && item.status === "failed") {
    const message = openCodeAccountFailure(item.error);
    return {
      type: "tool_call",
      callId: item.callId,
      name: item.name,
      status: "failed",
      error: { message },
      detail: { type: "plain_text", text: message },
    };
  }
  return item;
}
export function redactedOpenCodeStreamEvent(event: AgentStreamEvent): AgentStreamEvent {
  if (event.type === "turn_failed")
    return {
      type: event.type,
      provider: event.provider,
      error: openCodeAccountFailure(event.error),
      code: OPENCODE_ACCOUNT_RUNTIME_FAILED,
      ...(event.turnId ? { turnId: event.turnId } : {}),
    };
  if (event.type === "timeline")
    return { ...event, item: redactedOpenCodeTimelineItem(event.item) };
  if (event.type === "provider_subagent" && event.event.type === "timeline")
    return {
      ...event,
      event: { ...event.event, item: redactedOpenCodeTimelineItem(event.event.item) },
    };
  if (
    event.type === "provider_subagent" &&
    event.event.type === "upsert" &&
    event.event.status === "failed"
  )
    return {
      ...event,
      event: { ...event.event, subtitle: openCodeAccountFailure(event.event.subtitle) },
    };
  return event;
}
