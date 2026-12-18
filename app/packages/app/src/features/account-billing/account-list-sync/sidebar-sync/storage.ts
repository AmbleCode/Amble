import type { PersistStorage, StateStorage } from "zustand/middleware";
import { z } from "zod";
import { SidebarSyncEntrySchema } from "@getpaseo/protocol/sidebar-sync";

const schema = z.object({
  sourceId: z.string().min(1).max(200),
  entries: z.record(z.string().min(1).max(2048), SidebarSyncEntrySchema),
  hasSynced: z.boolean().optional(),
  /** This device has offered the pins and order it held before they joined this document. */
  listsOffered: z.boolean().optional(),
  /** Accounts whose older account-saved pins and order this device has already copied down. */
  copiedAccounts: z.array(z.string()).optional(),
});
export type SavedSidebarSync = z.infer<typeof schema>;

/** Refused writes retain the last durable envelope, independently of the wire budget. */
export function createSidebarSyncStorage(
  backing: StateStorage,
  reportFailure: (failed: boolean) => void,
): PersistStorage<SavedSidebarSync> {
  let writes = Promise.resolve();
  return {
    async getItem(name) {
      try {
        const raw = await backing.getItem(name);
        if (!raw) return null;
        const envelope = JSON.parse(raw);
        return { state: schema.parse(envelope.state), version: envelope.version };
      } catch {
        reportFailure(true);
        return null;
      }
    },
    setItem(name, envelope) {
      // Capture now; serializing a later mutation could acknowledge the wrong write.
      const raw = JSON.stringify(envelope);
      const valid =
        schema.safeParse(envelope.state).success &&
        new TextEncoder().encode(raw).length <= 4 * 1024 * 1024;
      const operation = writes.then(async () => {
        try {
          if (!valid) throw new Error("SIDEBAR_SYNC_STORAGE");
          await backing.setItem(name, raw);
          reportFailure(false);
        } catch {
          reportFailure(true);
        }
        return undefined;
      });
      writes = operation;
      return operation;
    },
    removeItem: (name) => backing.removeItem(name),
  };
}
