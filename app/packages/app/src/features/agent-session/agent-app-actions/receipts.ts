import { z } from "zod";
import { WorkflowDownloadPathSchema } from "@getpaseo/protocol/browser-automation/workflows";

const ReceiptSchema = z
  .object({
    requestId: z.string().min(1).max(200),
    path: WorkflowDownloadPathSchema,
    downloadId: z.string().min(1).max(200).optional(),
  })
  .strict();
const LedgerSchema = z
  .object({
    version: z.literal(1),
    receipts: z.array(ReceiptSchema).max(64),
  })
  .strict();
export type AgentDownloadReceipt = Omit<z.infer<typeof ReceiptSchema>, "requestId">;
export interface AgentDownloadReceipts {
  claim(
    requestId: string,
    path: string,
  ): Promise<{ kind: "new" | "existing"; receipt: AgentDownloadReceipt } | { kind: "unavailable" }>;
  update(requestId: string, receipt: AgentDownloadReceipt): Promise<boolean>;
}
export interface AgentDownloadReceiptStorage {
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
  locked<T>(operation: () => Promise<T>): Promise<T>;
}

/** Write ahead of dispatch; never discard malformed, full or unknown request history. */
export function createAgentDownloadReceipts(
  storage: AgentDownloadReceiptStorage,
): AgentDownloadReceipts {
  async function load() {
    const raw = await storage.read();
    if (raw === null)
      return { version: 1 as const, receipts: [] as z.infer<typeof ReceiptSchema>[] };
    if (raw.length > 100000) throw new Error("workflow_download_unavailable");
    const ledger = LedgerSchema.parse(JSON.parse(raw));
    if (
      new Set(ledger.receipts.map((receipt) => receipt.requestId)).size !== ledger.receipts.length
    )
      throw new Error("workflow_download_unavailable");
    return ledger;
  }
  return {
    async claim(requestId, path) {
      try {
        return await storage.locked(async () => {
          const ledger = await load();
          const prior = ledger.receipts.find((receipt) => receipt.requestId === requestId);
          if (prior)
            return {
              kind: "existing" as const,
              receipt: {
                path: prior.path,
                ...(prior.downloadId ? { downloadId: prior.downloadId } : {}),
              },
            };
          if (ledger.receipts.length >= 64) return { kind: "unavailable" as const };
          const receipt = ReceiptSchema.parse({ requestId, path });
          ledger.receipts.push(receipt);
          await storage.write(JSON.stringify(ledger));
          return { kind: "new" as const, receipt: { path } };
        });
      } catch {
        return { kind: "unavailable" };
      }
    },
    async update(requestId, receipt) {
      try {
        return await storage.locked(async () => {
          const ledger = await load();
          const index = ledger.receipts.findIndex((prior) => prior.requestId === requestId);
          if (index < 0 || ledger.receipts[index]!.path !== receipt.path) return false;
          ledger.receipts[index] = ReceiptSchema.parse({ requestId, ...receipt });
          await storage.write(JSON.stringify(ledger));
          return true;
        });
      } catch {
        return false;
      }
    },
  };
}
