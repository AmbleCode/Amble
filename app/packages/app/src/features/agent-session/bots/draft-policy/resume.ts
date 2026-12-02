import AsyncStorage from "@/storage/legacy-key-storage";
import type { Dot } from "../model";
import { createBotsDraftPolicyRepository, type BotsDraftPolicyStorage } from "./repository";

/**
 * The Bot to prepare a composer draft with. A draft its Bot already names is only saved again, unless
 * this device holds no request for it: the request stays on the device that prepares it, so one
 * prepared elsewhere is prepared here too, as if the Bot did not name it yet. A saved request that
 * cannot be read is left for the composer to report.
 */
export function createBotsComposerResume(storage: BotsDraftPolicyStorage) {
  const policies = createBotsDraftPolicyRepository(storage);
  return async (dot: Dot, draftId: string): Promise<Dot> => {
    if (dot.composerDraftId !== draftId) return dot;
    try {
      if ((await policies.load(draftId)) || (await policies.choseOrdinary(draftId))) return dot;
    } catch {
      return dot;
    }
    return { ...dot, composerDraftId: undefined };
  };
}
export const botsComposerDraftOwner = createBotsComposerResume(AsyncStorage);
