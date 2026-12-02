import type { BotsDraftPolicyStorage } from "../draft-policy/repository";
import { BotsCreationReceiptSchema, type createBotsCreationReceipts } from "./repository";

type ReceiptStore = Pick<ReturnType<typeof createBotsCreationReceipts>, "save" | "rememberKnown">;
export interface BotsCreationCompletion {
  draftId?: string;
  serverId: string;
  agentId: string;
  workspaceId?: string;
  lifecycle: "sent";
  required?: boolean;
}
const keyFor = (draftId: string) => {
  if (!draftId.trim() || draftId.length > 120) throw new Error("SONG_CREATION_DRAFT_MISMATCH");
  return `amble-song-prepared-draft-v1:${encodeURIComponent(draftId)}`;
};

/** Local bookkeeping must never turn an already-created canonical agent into a failed provider attempt. */
export function createBotsCreationCheckpoints(
  storage: BotsDraftPolicyStorage,
  receipts: ReceiptStore,
  onPending: () => void,
) {
  const prepared = new Set<string>();
  const queues = new Map<string, Promise<unknown>>();
  return {
    async prepare(draftId: string, dotId: string) {
      const key = keyFor(draftId);
      if (!dotId.trim() || dotId.length > 120) throw new Error("SONG_CREATION_DRAFT_MISMATCH");
      const value = JSON.stringify({ draftId, dotId });
      const write = async () => {
        const before = await storage.getItem(key);
        if (before !== null && before !== value) throw new Error("SONG_CREATION_DRAFT_MISMATCH");
        if (before === null) await storage.setItem(key, value);
        prepared.add(draftId);
      };
      const pending = (queues.get(key) ?? Promise.resolve())
        .catch(() => undefined)
        .then(() =>
          typeof navigator !== "undefined" && navigator.locks
            ? navigator.locks.request(key, write)
            : write(),
        );
      queues.set(key, pending);
      try {
        await pending;
      } finally {
        if (queues.get(key) === pending) queues.delete(key);
      }
    },
    async complete(input: BotsCreationCompletion): Promise<"untracked" | "saved" | "pending"> {
      if (!input.draftId) return "untracked";
      let known = input.required === true || prepared.has(input.draftId);
      try {
        if (!known) {
          const raw = await storage.getItem(keyFor(input.draftId));
          if (raw === null) return "untracked";
          if (raw.length > 1024) throw new Error("SONG_CREATION_RECEIPT_INVALID");
          const value: unknown = JSON.parse(raw);
          if (
            !value ||
            typeof value !== "object" ||
            !("draftId" in value) ||
            value.draftId !== input.draftId ||
            !("dotId" in value) ||
            typeof value.dotId !== "string" ||
            !value.dotId.trim()
          )
            throw new Error("SONG_CREATION_RECEIPT_INVALID");
          known = true;
          prepared.add(input.draftId);
        }
        const receipt = BotsCreationReceiptSchema.parse({
          draftId: input.draftId,
          serverId: input.serverId,
          workspaceId: input.workspaceId,
          agentId: input.agentId,
          lifecycle: input.lifecycle,
        });
        // Keep the exact known result while saving. The observer only acknowledges
        // once the complete canonical binding is actually committed in Song storage.
        receipts.rememberKnown(receipt);
        await receipts.save(receipt);
        return "saved";
      } catch {
        if (known) {
          try {
            onPending();
          } catch {
            /* Diagnostics cannot fail an already-created agent. */
          }
          return "pending";
        }
        // Ordinary creation has no Song persistence prerequisite.
        return "untracked";
      }
    },
  };
}
