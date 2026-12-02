import { z } from "zod";
import { mutateBotsDraftStorage, type BotsDraftPolicyStorage } from "./repository";

const ContextSchema = z.strictObject({
  draftId: z.string().min(1).max(120),
  instructions: z.string().max(650000),
});

/** Kept apart from access policy: reference snapshots grant no capabilities. */
export function createBotsDraftContextRepository(storage: BotsDraftPolicyStorage) {
  const keyFor = (draftId: string) => `amble-song-draft-context-v1:${encodeURIComponent(draftId)}`;
  return {
    async save(draftId: string, instructions: string) {
      const parsed = ContextSchema.safeParse({ draftId, instructions });
      if (!parsed.success) throw new Error("SONG_DRAFT_CONTEXT_INVALID");
      const value = parsed.data;
      const key = keyFor(value.draftId);
      const serialized = JSON.stringify(value);
      await mutateBotsDraftStorage(storage, key, async () => {
        const previous = await storage.getItem(key);
        if (previous !== null && previous !== serialized)
          throw new Error(
            "Start a new chat to change specialist instructions or sources after a send attempt. SONG_DRAFT_CONTEXT_CONFLICT",
          );
        if (previous === null) await storage.setItem(key, serialized);
      });
    },
    async load(draftId: string) {
      const serialized = await storage.getItem(keyFor(draftId));
      if (serialized === null) return null;
      if (serialized.length > 1400000) throw new Error("SONG_DRAFT_CONTEXT_INVALID");
      try {
        const value = ContextSchema.parse(JSON.parse(serialized));
        if (value.draftId !== draftId) throw new Error("SONG_DRAFT_CONTEXT_INVALID");
        return value.instructions;
      } catch {
        throw new Error("SONG_DRAFT_CONTEXT_INVALID");
      }
    },
  };
}
