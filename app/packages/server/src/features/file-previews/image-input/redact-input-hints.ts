import type { AgentStreamEvent } from "../../../server/agent/agent-sdk-types.js";

// Only the generated hint with the private input owner's exact names qualifies.
// No arbitrary host paths, output image URLs or historical output-store names.
const inputHint =
  /\[Image available at: (?:[A-Za-z]:[\\/]|\/)(?:(?!\[Image available at: )[^\r\n])*?[\\/]owner-[a-f0-9]{32}[\\/]request-[a-f0-9]{32}[\\/][a-f0-9]{64}\.(?:png|jpg)\]/g;

export function redactImageInputHints(text: string): string {
  return text.replace(inputHint, "[Image attached]");
}

export function redactImageInputEvent(event: AgentStreamEvent): AgentStreamEvent {
  if (event.type !== "timeline" || event.item.type !== "user_message") return event;
  const text = redactImageInputHints(event.item.text);
  return text === event.item.text ? event : { ...event, item: { ...event.item, text } };
}
