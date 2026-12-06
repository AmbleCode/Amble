// Amble's own Delete bot, for the new layout: the same question Bot settings asks and the same
// guarded removal (`deleteSpecialist`: Space grants revoked on every computer first, each computer's
// schedules for the Bot deleted with it, and refused when a computer that owns it is unreachable).
import type { TFunction } from "i18next";
import { generateDraftId } from "@/stores/draft-keys";
import { confirmDialog } from "@/utils/confirm-dialog";
import { createPageActions } from "../actions";
import { dotsRepository as repository } from "../device-store";
import { requestBotsPages, supportsBotsPages } from "../host-pages";
import { useHostLinks } from "../host-sync/links";
import type { SeamBotRemoval } from "../seams/host";

async function saveBots(): Promise<void> {
  await repository.flush();
  if (repository.getSnapshot().status !== "saved") throw new Error("DOTS_SAVE_REQUIRED");
}

/**
 * The page actions the current layout gives Bot settings (Space grants, Bot removal and the rest),
 * over the device Bots store and each computer's own link. The Bot panel and Delete bot use these.
 */
export function framePageActions(notify: (message: string) => void) {
  return createPageActions({
    getData: () => repository.getSnapshot().data,
    change: repository.change,
    save: saveBots,
    createId: generateDraftId,
    request: requestBotsPages,
    supports: supportsBotsPages,
    isCurrent: () => true,
    notify,
    removeBot: async (serverId, botId) => {
      const link = useHostLinks.getState().links[serverId];
      if (link?.kind !== "linked") throw new Error("DOTS_HOST_UNAVAILABLE");
      return link.controller.removeBot(botId);
    },
  });
}

/** Delete bot as Bot settings runs it, for the Bot with `dotId`. */
export async function deleteBotLikeSettings(dotId: string, notify: (message: string) => void) {
  const dot = repository.getSnapshot().data.dots.find((row) => row.id === dotId);
  if (!dot) throw new Error("DOTS_BOT_NOT_FOUND");
  await framePageActions(notify).deleteSpecialist(dot);
}

/** Both halves the seams need to let a shared screen delete a Bot: Amble's question, then removal. */
export function frameBotRemoval(t: TFunction, notify: (message: string) => void): SeamBotRemoval {
  return {
    confirm: () =>
      confirmDialog({
        title: t("botsActions.deleteSpecialistTitle"),
        message: t("botsActions.deleteSpecialistMessage"),
        confirmLabel: t("botsActions.deleteSpecialistConfirm"),
        destructive: true,
      }),
    remove: (botId) => deleteBotLikeSettings(botId, notify),
  };
}

/**
 * Amble's own "Run this task now?" question for a routine, in the words the schedule controls use:
 * review the last run first; the saved instruction goes to the Bot's chat. True on yes.
 */
export function confirmRoutineRun(t: TFunction): () => Promise<boolean> {
  return () =>
    confirmDialog({
      title: t("Run this task now?"),
      message: t(
        "Review the previous run and its effects before running again. Amble will send the saved instruction to this Bot's conversation.",
      ),
      confirmLabel: t("Run task"),
    });
}
