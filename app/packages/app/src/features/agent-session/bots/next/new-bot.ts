// New Bot in the new layout. Opening it makes an unnamed Bot on this device with no access to
// anything; the shared screen's name, title line and instructions then name it. Closing the place
// without naming keeps the Bot, as today's New Bot does. Nothing here sets what the Bot may do.
import { generateDraftId } from "@/stores/draft-keys";
import { addDot } from "../actions";
import { dotsRepository as repository } from "../device-store";
import { ApiError } from "../seams/errors";
import type { SeamNamedBot, SeamNewBotFields } from "../seams/host";

/** The longest each field may be on a Bot (as the Bots document holds them). */
const LIMITS = { name: 160, title: 2000, instructions: 16000 } as const;

/** The Bot made when New Bot opened and not yet named, or null. */
let started: string | null = null;

const holds = (id: string) => repository.getSnapshot().data.dots.some((dot) => dot.id === id);

/**
 * Makes the unnamed Bot New Bot names, with no Space, computer, profile or capability settings.
 * Asking again while one is still waiting for its name gives that one, so opening New Bot twice
 * (or twice from one place) never leaves two.
 */
export function startNewBot(): string | null {
  if (started && holds(started)) return started;
  const id = generateDraftId();
  if (!repository.change((current) => addDot(current, id))) {
    started = null;
    return null;
  }
  started = id;
  return id;
}

/** The place closed: the Bot stays as it is, and the next New Bot starts another. */
export function leaveNewBot(): void {
  started = null;
}

function tooLong(field: keyof typeof LIMITS): ApiError {
  return new ApiError(`The ${field} is too long.`, 400, "NEW_BOT_FIELD_TOO_LONG");
}

/**
 * Names the Bot that was started: its name, title line (kept only when given) and instructions,
 * and nothing else. Once named it is no longer waiting, so a second Create names nothing.
 */
export async function nameStartedBot(fields: SeamNewBotFields): Promise<SeamNamedBot> {
  const id = started;
  if (!id || !holds(id)) {
    throw new ApiError("New Bot was closed. Open it again to make a Bot.", 409, "NEW_BOT_CLOSED");
  }
  const name = fields.name.trim();
  const title = fields.title.trim();
  const instructions = fields.instructions.trim();
  if (name.length > LIMITS.name) throw tooLong("name");
  if (title.length > LIMITS.title) throw tooLong("title");
  if (instructions.length > LIMITS.instructions) throw tooLong("instructions");
  const saved = repository.change((current) => ({
    ...current,
    dots: current.dots.map((dot) =>
      dot.id === id ? { ...dot, name, instructions, ...(title ? { identity: title } : {}) } : dot,
    ),
  }));
  if (!saved) throw new ApiError("The Bot could not be saved.", 409, "NEW_BOT_NOT_SAVED");
  started = null;
  return { id, name, title, instructions };
}
