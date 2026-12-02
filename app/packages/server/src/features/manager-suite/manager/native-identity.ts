import type { AgentPersistenceHandle } from "../../../server/agent/agent-sdk-types.js";
import type { ConversationBinding } from "./store.js";
import { managerDigest } from "./digest.js";

/** Uses the provider's native handle, not a Amble agent ID or mutable conversation label. */
export function managerConversationBinding(
  handle: AgentPersistenceHandle | null | undefined,
): ConversationBinding | undefined {
  if (!handle?.provider || !handle.sessionId) return undefined;
  const key = handle.nativeHandle ?? handle.sessionId;
  return {
    provider: handle.provider,
    nativeId: typeof key === "string" && key.length <= 256 ? key : managerDigest(key),
  };
}
