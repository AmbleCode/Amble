// COMPAT(retiredGenerativeUi): old chats still hold the Bot card tool calls removed in 0.2.10, and a
// computer on 0.2.9 still makes them. Their words are shown under the tool row; nothing is drawn.
import { isRetiredCardTool, retiredCardText } from "@getpaseo/protocol/retired-generative-ui";

const MAX_DEPTH = 5;

/** The envelope the host tool returned, wherever the provider put it in the call's output. */
function findEnvelope(value: unknown, depth = 0): Record<string, unknown> | null {
  if (depth > MAX_DEPTH || value === null || value === undefined) return null;
  if (typeof value === "string") {
    const text = value.trim();
    if (!text.startsWith("{") && !text.startsWith("[")) return null;
    try {
      return findEnvelope(JSON.parse(text), depth + 1);
    } catch {
      return null;
    }
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findEnvelope(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (record.type === "shown" && typeof record.component === "string") return record;
  for (const key of ["structuredContent", "content", "output", "result", "text"]) {
    const found = findEnvelope(record[key], depth + 1);
    if (found) return found;
  }
  return null;
}

/** What a finished card call said, or null when this call has no words to show. */
export function retiredCardCallText(
  toolName: string,
  status: string,
  detail: { type?: string; input?: unknown; output?: unknown } | undefined,
): string | null {
  if (!isRetiredCardTool(toolName)) return null;
  if (status !== "completed" || detail?.type !== "unknown") return null;
  const envelope = findEnvelope(detail.output);
  return retiredCardText(envelope?.value ?? detail.input) || null;
}
