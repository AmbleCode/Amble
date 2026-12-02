import { z } from "zod";
import type { BotsDraftPolicyStorage } from "../draft-policy/repository";

export const BotsCreationReceiptSchema = z.strictObject({
  draftId: z.string().min(1).max(120),
  serverId: z.string().min(1).max(200),
  workspaceId: z.string().min(1).max(200),
  agentId: z.string().min(1).max(200),
  lifecycle: z.literal("sent"),
});
export type BotsCreationReceipt = z.infer<typeof BotsCreationReceiptSchema>;
const keyFor = (draftId: string) => {
  if (!draftId.trim() || draftId.length > 120) throw new Error("SONG_CREATION_RECEIPT_INVALID");
  return `amble-song-creation-receipt-v1:${encodeURIComponent(draftId)}`;
};
function parse(value: string, draftId: string) {
  if (value.length > 4096) throw new Error("SONG_CREATION_RECEIPT_INVALID");
  const receipt = BotsCreationReceiptSchema.parse(JSON.parse(value));
  if (receipt.draftId !== draftId) throw new Error("SONG_CREATION_RECEIPT_INVALID");
  return receipt;
}

/** Exact host results only. No creation, lookup by title or provider operation is owned here. */
export function createBotsCreationReceipts(storage: BotsDraftPolicyStorage) {
  let receipts: Record<string, BotsCreationReceipt> = {};
  const listeners = new Set<() => void>();
  const loaded = new Set<string>();
  const loading = new Map<string, Promise<void>>();
  const mutations = new Map<string, Promise<unknown>>();
  const publish = () => {
    for (const listener of listeners) listener();
  };
  const mutate = <T>(draftId: string, action: () => Promise<T>) => {
    const key = keyFor(draftId);
    const work = (mutations.get(key) ?? Promise.resolve())
      .catch(() => undefined)
      .then(() =>
        typeof navigator !== "undefined" && navigator.locks
          ? navigator.locks.request(key, action)
          : action(),
      );
    mutations.set(key, work);
    void work
      .finally(() => {
        if (mutations.get(key) === work) mutations.delete(key);
      })
      .catch(() => undefined);
    return work;
  };
  return {
    getState: () => ({ pendingByDraftId: receipts }),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** A known host result is an observation, not a claim that local persistence succeeded. */
    rememberKnown(raw: BotsCreationReceipt) {
      const receipt = BotsCreationReceiptSchema.parse(raw);
      const previous = receipts[receipt.draftId];
      if (previous && JSON.stringify(previous) !== JSON.stringify(receipt))
        throw new Error("SONG_CREATION_RECEIPT_CONFLICT");
      receipts = { ...receipts, [receipt.draftId]: receipt };
      publish();
    },
    async save(raw: BotsCreationReceipt) {
      const receipt = BotsCreationReceiptSchema.parse(raw);
      await mutate(receipt.draftId, async () => {
        const before = await storage.getItem(keyFor(receipt.draftId));
        if (
          before !== null &&
          JSON.stringify(parse(before, receipt.draftId)) !== JSON.stringify(receipt)
        )
          throw new Error("SONG_CREATION_RECEIPT_CONFLICT");
        if (before === null)
          await storage.setItem(keyFor(receipt.draftId), JSON.stringify(receipt));
        loaded.add(receipt.draftId);
        receipts = { ...receipts, [receipt.draftId]: receipt };
        publish();
      });
    },
    async load(draftIds: readonly string[]) {
      await Promise.all(
        draftIds.map((draftId) => {
          if (loaded.has(draftId)) return;
          const existing = loading.get(draftId);
          if (existing) return existing;
          const work = mutate(draftId, async () => {
            const value = await storage.getItem(keyFor(draftId));
            if (value !== null) {
              receipts = { ...receipts, [draftId]: parse(value, draftId) };
            }
            loaded.add(draftId);
            publish();
          });
          loading.set(draftId, work);
          void work
            .finally(() => {
              if (loading.get(draftId) === work) loading.delete(draftId);
            })
            .catch(() => undefined);
          return work;
        }),
      );
    },
    async acknowledge(receipt: BotsCreationReceipt) {
      await mutate(receipt.draftId, async () => {
        const value = await storage.getItem(keyFor(receipt.draftId));
        if (
          value !== null &&
          JSON.stringify(parse(value, receipt.draftId)) !== JSON.stringify(receipt)
        )
          throw new Error("SONG_CREATION_RECEIPT_CONFLICT");
        if (value !== null) await storage.removeItem(keyFor(receipt.draftId));
        const { [receipt.draftId]: _removed, ...rest } = receipts;
        receipts = rest;
        publish();
      });
    },
  };
}
