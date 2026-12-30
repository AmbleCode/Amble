import { readFile } from "node:fs/promises";
import { z } from "zod";
import { QueuedMessageDetailsSchema } from "@getpaseo/protocol/messages";
import { writeJsonFileAtomic } from "../../../server/atomic-file.js";

/** Far more than any queue holds; the oldest records fall away. */
export const MAX_KEPT_DETAILS = 500;

const DetailsSchema = QueuedMessageDetailsSchema.pick({
  deviceName: true,
  editedBy: true,
}).extend({
  editedAt: z.string().optional(),
  // Kept for the host only; never sent to clients.
  principalId: z.string().optional(),
  reasoningSummary: z.enum(["auto", "none"]).optional(),
  sourceAgentId: z.string().optional(),
  taskMode: z.enum(["agent", "plan", "debug", "multitask", "ask", "manager"]).optional(),
});

const FileSchema = z.array(
  z.object({ agentId: z.string(), messageId: z.string(), details: DetailsSchema }),
);

export type QueuedMessageDetails = z.infer<typeof DetailsSchema>;

/** Kept beside the host queue so its own storage stays as upstream defines it. */
export function createQueuedMessageDetails(filePath: string, onError: (error: unknown) => void) {
  let loading: Promise<Map<string, z.infer<typeof FileSchema>[number]>> | null = null;
  let saving: Promise<void> = Promise.resolve();
  const keyOf = (agentId: string, messageId: string) => `${agentId}\n${messageId}`;

  function load() {
    loading ??= readFile(filePath, "utf8")
      .then((text) => FileSchema.parse(JSON.parse(text)))
      .catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") onError(error);
        return [];
      })
      .then((rows) => new Map(rows.map((row) => [keyOf(row.agentId, row.messageId), row])));
    return loading;
  }

  return {
    async record(agentId: string, messageId: string, details: QueuedMessageDetails): Promise<void> {
      const rows = await load();
      rows.set(keyOf(agentId, messageId), { agentId, messageId, details });
      for (const oldest of rows.keys()) {
        if (rows.size <= MAX_KEPT_DETAILS) break;
        rows.delete(oldest);
      }
      // A lost record only costs a row its device name.
      saving = saving.then(() => writeJsonFileAtomic(filePath, [...rows.values()])).catch(onError);
      await saving;
    },
    async read(agentId: string, messageId: string): Promise<QueuedMessageDetails | undefined> {
      return (await load()).get(keyOf(agentId, messageId))?.details;
    },
  };
}

export type QueuedMessageDetailsStore = ReturnType<typeof createQueuedMessageDetails>;
