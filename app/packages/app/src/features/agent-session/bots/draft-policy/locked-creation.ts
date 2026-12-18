import AsyncStorage from "@/storage/legacy-key-storage";
import type { BotCreationIntent } from "@getpaseo/protocol/bot-creation";
import { botsSpacesElsewhere, isIdentityOnlyBotsDraft } from "./model";
import type { BotsDraftPolicyStorage } from "./repository";
import { createBotsSendReviews } from "./review-repository";
import { assertBotsDraftSendable, type BotsDraftData } from "./standing";
import { readBotsDraftData } from "./bots-data";

/**
 * The Bot's reviewed creation request for a draft the first send already locked, for a later retry
 * from the workspace draft tab. A Bot draft without one is refused, never sent as an ordinary chat,
 * including one another device prepared.
 */
export function createLockedBotsCreationLoader(
  storage: BotsDraftPolicyStorage,
  readData: () => Promise<BotsDraftData>,
) {
  const reviews = createBotsSendReviews(storage);
  return async (
    draftId: string | undefined,
    serverId: string,
  ): Promise<BotCreationIntent | undefined> => {
    if (!draftId) return undefined;
    const policy = await assertBotsDraftSendable(storage, {
      draftId,
      serverIds: [serverId],
      readData,
    });
    if (!policy) return undefined;
    const review = await reviews.load(draftId, serverId);
    if (review?.locked) return review.intent;
    if (isIdentityOnlyBotsDraft(policy) || botsSpacesElsewhere(policy, serverId)) return undefined;
    throw new Error("BOT_CREATION_REVIEW_REQUIRED");
  };
}
export const loadLockedBotsCreation = createLockedBotsCreationLoader(
  AsyncStorage,
  readBotsDraftData,
);
