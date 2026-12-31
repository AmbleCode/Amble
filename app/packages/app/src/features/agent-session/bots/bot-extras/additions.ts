import type { DotsData } from "../model";
import type { BotExtras } from "./model";
import { renderPlaybooks, selectPlaybooks } from "./playbooks";
import type { BotExtrasStore } from "./store";

const DRAFT_ADDITIONS_LIMIT = 40;

/** The instructions of every team this Bot is on. */
export function teamInstructionsFor(
  extras: Pick<BotExtras, "teamInstructions">,
  data: Pick<DotsData, "projects">,
  dotId: string,
): string {
  return (data.projects ?? [])
    .filter((project) => project.dotIds.includes(dotId))
    .flatMap((project) => {
      const text = extras.teamInstructions[project.id]?.trim();
      return text
        ? [`Shared instructions for the ${JSON.stringify(project.name)} team:\n${text}`]
        : [];
    })
    .join("\n\n");
}

/** What a new chat with this Bot is told besides its own instructions, given its first message. */
export function botAdditions(
  extras: BotExtras,
  data: Pick<DotsData, "projects">,
  dotId: string,
  message: string,
): string {
  return [
    teamInstructionsFor(extras, data, dotId),
    renderPlaybooks(selectPlaybooks(message, extras.playbooks[dotId] ?? [])),
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * `instructions` with the team's instructions and matching playbooks for a new chat. The first
 * answer for a draft is kept, so sending it again after a failure gives the host the same text.
 */
export async function withBotAdditions(
  store: BotExtrasStore,
  input: {
    instructions: string;
    data: Pick<DotsData, "projects">;
    dotId: string;
    draftId: string;
    message: string;
  },
): Promise<string> {
  await store.whenReady();
  let added = store.getSnapshot().draftAdditions[input.draftId];
  if (added === undefined) {
    added = botAdditions(store.getSnapshot(), input.data, input.dotId, input.message).slice(
      0,
      40_000,
    );
    if (added) {
      const text = added;
      await store.change((current) => ({
        ...current,
        draftAdditions: Object.fromEntries(
          [...Object.entries(current.draftAdditions), [input.draftId, text]].slice(
            -DRAFT_ADDITIONS_LIMIT,
          ),
        ),
      }));
    }
  }
  return [input.instructions, added].filter(Boolean).join("\n\n");
}
