import type { BotRuntimeRequest, BotRuntimeResult } from "@getpaseo/protocol/bot-runtime";
import type { DotsData } from "../model";

/** A host answer, plus the linked conversations this device could not re-enroll first. */
export type BotsRuntimeAnswer = BotRuntimeResult & { skipped?: string[] };

export type BotsRuntimeSend = (
  hostId: string,
  request: BotRuntimeRequest,
) => Promise<BotRuntimeResult>;

/**
 * Re-enrolls the linked conversations, then sends the change. Pause is a safety control: a
 * conversation the computer refuses (archived, deleted, stale) is named in the answer and never
 * holds back the change. The computer still authorizes every request, including this one.
 */
export function createBotsRuntimeRequest(
  data: () => Pick<DotsData, "chats" | "dots">,
  send: BotsRuntimeSend,
) {
  return async (hostId: string, request: BotRuntimeRequest): Promise<BotsRuntimeAnswer> => {
    if (request.action !== "set_paused") return send(hostId, request);
    const { chats, dots } = data();
    const seen = new Set<string>();
    const skipped = new Set<string>();
    for (const chat of chats) {
      const { agentId, dotId } = chat;
      if (chat.serverId !== hostId || !agentId || !chat.workspaceId || seen.has(agentId)) continue;
      seen.add(agentId);
      try {
        await send(hostId, { action: "enroll_agent", agentId, dotId });
      } catch {
        skipped.add(dots.find((dot) => dot.id === dotId)?.name || chat.title || agentId);
      }
    }
    const result = await send(hostId, request);
    return skipped.size ? { ...result, skipped: [...skipped] } : result;
  };
}
