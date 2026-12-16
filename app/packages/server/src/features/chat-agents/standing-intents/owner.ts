import type {
  BotKnowledgeResult,
  BotStandingIntentRequest,
} from "@getpaseo/protocol/bot-knowledge";
import type { StandingIntentStore } from "./store.js";

type IntentsResult = Extract<BotKnowledgeResult, { type: "standing-intents" }>;

/**
 * The Owner's list of standing intents with cancel. Owner session only: the caller's `authorize`
 * is the session's own owner check, and no agent tool reaches this. It is the only place that
 * sees every Bot's intents.
 */
export function createStandingIntentsOwnerService(store: StandingIntentStore) {
  const list = async (): Promise<IntentsResult> => {
    const intents: IntentsResult["intents"] = [];
    for (const { ownerKey, intent } of await store.listAll())
      intents.push({ ...intent, botId: ownerKey.startsWith("bot:") ? ownerKey.slice(4) : null });
    return { type: "standing-intents", intents };
  };
  return {
    async execute(
      session: { authorize(): Promise<boolean> },
      request: BotStandingIntentRequest,
    ): Promise<IntentsResult> {
      if (!(await session.authorize())) throw new Error("BOT_KNOWLEDGE_DENIED");
      if (request.action === "intent_cancel") await store.cancel({ id: request.intentId });
      return list();
    },
  };
}
export type StandingIntentsOwnerService = ReturnType<typeof createStandingIntentsOwnerService>;
