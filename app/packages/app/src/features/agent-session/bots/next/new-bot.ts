// New Bot in the new layout. The form is the shared New Bot screen in a modal; Create makes the Bot
// with the name, title line and instructions typed, the look and computer picked, and no access to
// anything.
// Opening or closing the form makes nothing.
import { generateDraftId } from "@/stores/draft-keys";
import { addDot } from "../actions";
import { dotsRepository as repository } from "../device-store";
import type { DotsRepository } from "../repository";
import { ApiError } from "../seams/errors";
import type { SeamNamedBot, SeamNewBotFields } from "../seams/host";

/** The longest each field may be on a Bot (as the Bots document holds them). */
const LIMITS = { name: 160, title: 2000, instructions: 16000 } as const;
/** As many Bots as one device holds. */
export const BOT_LIMIT = 64;

function tooLong(field: keyof typeof LIMITS): ApiError {
  return new ApiError(`The ${field} is too long.`, 400, "NEW_BOT_FIELD_TOO_LONG");
}

/**
 * Makes a Bot in `store` with its name, title line (kept only when given), instructions, picked
 * look and picked computer, and nothing else: no Space, workspace, profile or capability settings.
 * A Bot is never made without a name.
 */
export async function createNamedBotInRepository(
  store: Pick<DotsRepository, "getSnapshot" | "change">,
  fields: SeamNewBotFields,
  createId: () => string = generateDraftId,
): Promise<SeamNamedBot> {
  const name = fields.name.trim();
  const title = fields.title.trim();
  const instructions = fields.instructions.trim();
  if (!name) throw new ApiError("Give the Bot a name.", 400, "NEW_BOT_NAME_REQUIRED");
  if (name.length > LIMITS.name) throw tooLong("name");
  if (title.length > LIMITS.title) throw tooLong("title");
  if (instructions.length > LIMITS.instructions) throw tooLong("instructions");
  if (store.getSnapshot().data.dots.length >= BOT_LIMIT) {
    throw new ApiError(
      "Bot limit reached. Delete a bot before adding another.",
      409,
      "NEW_BOT_LIMIT",
    );
  }
  const id = createId();
  const saved = store.change((current) => {
    const added = addDot(current, id, {
      name,
      instructions,
      mascot: fields.mascot,
      // Where its chats start and which computer keeps it. No workspace or source: no access.
      ...(fields.runsOn
        ? { computerBinding: { serverId: fields.runsOn, workspaceId: null, source: null } }
        : {}),
    });
    return title
      ? {
          ...added,
          dots: added.dots.map((dot) => (dot.id === id ? { ...dot, identity: title } : dot)),
        }
      : added;
  });
  if (!saved) throw new ApiError("The Bot could not be saved.", 409, "NEW_BOT_NOT_SAVED");
  return { id, name, title, instructions, ...(fields.mascot ? { mascot: fields.mascot } : {}) };
}

/**
 * Makes a Bot with its name, title line (kept only when given), instructions, picked look and
 * picked computer, and nothing else: no Space, workspace, profile or capability settings. A Bot is
 * never made without a name.
 */
export async function createNamedBot(fields: SeamNewBotFields): Promise<SeamNamedBot> {
  return createNamedBotInRepository(repository, fields);
}
