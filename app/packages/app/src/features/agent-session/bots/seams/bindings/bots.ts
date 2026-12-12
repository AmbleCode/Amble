// What shared screens may call for Bots. Everything is the seam's own except Delete, which first
// asks the person Amble's own Delete bot question through the frame, and deletes only on their yes.
import { ApiError } from "../errors";
import * as seam from "../api/bots";
import { botNotFound, readBotsDocument } from "../api/shared";
import { askToDeleteBot } from "../person";

export * from "../api/bots";

/** The code for a Delete the person said no to. */
export const BOT_DELETE_CANCELLED = "BOT_DELETE_CANCELLED";

/**
 * Deletes a Bot once the person says yes to Amble's own Delete bot question for it. On no, nothing
 * is deleted and the call is refused with `BOT_DELETE_CANCELLED`.
 */
export async function deleteBot(organizationId: string, botId: string): Promise<void> {
  const { document } = await readBotsDocument();
  const bot = document.bots.find((row) => row.id === botId);
  if (!bot) throw botNotFound(botId);
  const confirmation = await askToDeleteBot({ id: bot.id, name: bot.name });
  if (!confirmation) throw new ApiError("The Bot was kept.", 409, BOT_DELETE_CANCELLED);
  return seam.deleteBot(organizationId, botId, confirmation);
}
