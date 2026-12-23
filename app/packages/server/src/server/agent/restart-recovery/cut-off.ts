// What a restart interrupted, for the prompt that continues the chat.
// Adapted from bb's restart-resume (MIT); see NOTICE.md beside this file.
import type { AgentTimelineItem } from "../agent-sdk-types.js";

const MAX_COMMAND_CHARS = 200;

export function oneLine(text: string): string {
  // The result goes inside a <paseo-system> block and inside backticks.
  const flat = text.replace(/[<>`]/g, "").replace(/\s+/g, " ").trim();
  return flat.length > MAX_COMMAND_CHARS ? `${flat.slice(0, MAX_COMMAND_CHARS)}…` : flat;
}

/**
 * The step the restart cut off: the last tool call of the last request that never finished. A
 * crash leaves it running; a graceful shutdown can leave it canceled.
 */
export function describeCutOffStep(timeline: readonly AgentTimelineItem[]): string | null {
  const settled = new Set<string>();
  for (let index = timeline.length - 1; index >= 0; index--) {
    const item = timeline[index];
    if (!item || item.type === "user_message") return null;
    if (item.type !== "tool_call") continue;
    if (item.status === "completed" || item.status === "failed") {
      settled.add(item.callId);
      continue;
    }
    if (settled.has(item.callId)) continue;
    if (item.detail.type === "shell") {
      const command = oneLine(item.detail.command);
      if (command) return `running \`${command}\``;
    }
    const name = oneLine(item.name);
    return name ? `using the \`${name}\` tool` : null;
  }
  return null;
}

/** Adds the cut-off step to the built-in prompt. A prompt the person wrote is left as written. */
export function withCutOffStep(prompt: string, builtIn: string, step: string | null): string {
  if (!step || prompt !== builtIn) return prompt;
  const note =
    `The restart cut you off while you were ${step}. The restart stopped it, not the person. ` +
    "Check what it finished, and run it again only if that is safe.\n";
  return prompt.replace("</paseo-system>", `${note}</paseo-system>`);
}
