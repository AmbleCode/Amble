import type { DraftRecord } from "@/stores/draft-store/state";

const MAX_IN_USE_CHATS = 64;

/**
 * Chats on this computer with an unsent draft or pending attachments. The host keeps these
 * resident while idle unloading is on; the draft itself is client state and is never touched.
 */
export function agentIdsWithUnsentDraft(
  drafts: Record<string, DraftRecord>,
  serverId: string,
): string[] {
  const prefix = `agent:${serverId.trim()}:`;
  const ids: string[] = [];
  for (const [key, record] of Object.entries(drafts)) {
    if (!key.startsWith(prefix) || record.lifecycle !== "active") continue;
    const agentId = key.slice(prefix.length);
    if (!agentId || (!record.input.text.trim() && record.input.attachments.length === 0)) continue;
    ids.push(agentId);
    if (ids.length >= MAX_IN_USE_CHATS) break;
  }
  return ids;
}
