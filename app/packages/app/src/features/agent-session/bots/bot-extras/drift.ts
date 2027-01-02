// "Instructions changed since this chat started". After paseo-bots' drift notice (MIT, Copyright
// (c) 2026 Ondrej Rehacek, commit cb48d0c, client/chat/DriftNotice.tsx; full notice:
// legal/licenses/paseo-bots-MIT.txt).
import type { Dot, DotChat } from "../model";
import type { BotExtras } from "./model";

/** Whether the Bot's instructions were edited after `chat` started and still differ. */
export function instructionsChangedSince(
  extras: Pick<BotExtras, "history">,
  dot: Pick<Dot, "id" | "instructions">,
  chat: Pick<DotChat, "createdAt" | "agentId"> | null,
): boolean {
  if (!chat?.agentId) return false;
  // The first version saved after the chat started holds what the chat was told.
  const told = extras.history[dot.id]?.find((entry) => entry.at > chat.createdAt);
  return told !== undefined && told.instructions !== dot.instructions;
}
