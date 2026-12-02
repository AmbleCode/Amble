import type { SongBotDocument } from "@getpaseo/protocol/song-bots";

/**
 * Which Bot this computer recorded a conversation as, apart from a Pages binding: its runtime
 * enrollment, or else the chat saved in this computer's Bots document. Null when neither names it.
 */
export function createRecordedBotLookup(ports: {
  serverId: string;
  enrolledDotId(agentId: string): Promise<string | null>;
  document(): Promise<SongBotDocument>;
}) {
  return async (agentId: string): Promise<string | null> => {
    const enrolled = await ports.enrolledDotId(agentId);
    if (enrolled) return enrolled;
    const saved = (await ports.document()).chats.find(
      (chat) => chat.agentId === agentId && chat.serverId === ports.serverId,
    );
    return saved?.dotId ?? null;
  };
}
