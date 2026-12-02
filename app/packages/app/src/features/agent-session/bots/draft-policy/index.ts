import AsyncStorage from "@/storage/legacy-key-storage";
import type { BotsDraftPolicy } from "./model";
import { createBotsDraftPolicyRepository } from "./repository";
import { createBotsDraftContextRepository } from "./context";

const repository = createBotsDraftPolicyRepository(AsyncStorage);
export const saveBotsDraftPolicy = (value: BotsDraftPolicy) => repository.save(value);
const contexts = createBotsDraftContextRepository(AsyncStorage);
export const saveBotsDraftContext = contexts.save;
export const loadBotsDraftContext = contexts.load;
export const clearBotsDraftPolicy = (draftId: string) => repository.clear(draftId);
export {
  BotsDraftPolicySchema,
  makeBotsDraftPolicy,
  botsCreationForHost,
  type BotsDraftPolicy,
} from "./model";

export { useBotsDraftPolicy } from "./use-draft-policy";
export { useBotsChatCreation } from "./chat-creation";
export { loadLockedBotsCreation } from "./locked-creation";
export { botsComposerDraftOwner } from "./resume";
export { useBotsCreationReview } from "./review";
