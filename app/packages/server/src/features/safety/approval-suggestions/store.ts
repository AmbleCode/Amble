import { mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  ApprovalSuggestionsError,
  DecisionReceiptSchema,
  MAX_RECEIPTS,
  MAX_PROJECT_RECEIPTS,
  RECEIPT_TTL_MS,
  type DecisionReceipt,
  type ReceiptStore,
} from "./contracts.js";

export function retainReceipts(
  receipts: readonly DecisionReceipt[],
  now: number,
): DecisionReceipt[] {
  const seen = new Set<string>();
  const perProject = new Map<string, number>();
  return [...receipts]
    .filter((receipt) => receipt.at <= now && receipt.at > now - RECEIPT_TTL_MS)
    .sort((a, b) => b.at - a.at)
    .filter((receipt) => {
      const count = perProject.get(receipt.projectKey) ?? 0;
      if (seen.has(receipt.id) || count >= MAX_PROJECT_RECEIPTS) return false;
      seen.add(receipt.id);
      perProject.set(receipt.projectKey, count + 1);
      return true;
    })
    .slice(0, MAX_RECEIPTS);
}

/** One instance per host. Directory is host-private, outside project-controlled files. */
export function createApprovalReceiptStore(directory: string): ReceiptStore {
  const file = path.join(directory, "decisions.json");
  let tail: Promise<unknown> = Promise.resolve();
  let pending = 0;
  return {
    transact(update) {
      if (pending >= 32)
        return Promise.reject(new ApprovalSuggestionsError("APPROVAL_SUGGESTIONS_BUSY"));
      pending++;
      const operation = tail.then(async () => {
        let temporary: string | undefined;
        try {
          let receipts: DecisionReceipt[];
          try {
            if ((await stat(file)).size > 2 * 1024 * 1024)
              throw new ApprovalSuggestionsError("APPROVAL_SUGGESTIONS_UNAVAILABLE");
            receipts = z
              .array(DecisionReceiptSchema)
              .max(MAX_RECEIPTS)
              .parse(JSON.parse(await readFile(file, "utf8")));
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
            receipts = [];
          }
          const next = update(receipts);
          const checked = z.array(DecisionReceiptSchema).max(MAX_RECEIPTS).parse(next.receipts);
          await mkdir(directory, { recursive: true, mode: 0o700 });
          temporary = path.join(directory, `${randomUUID()}.tmp`);
          await writeFile(temporary, JSON.stringify(checked), { mode: 0o600, flag: "wx" });
          await rename(temporary, file);
          temporary = undefined;
          return next.result;
        } catch (error) {
          if (error instanceof ApprovalSuggestionsError) throw error;
          throw new ApprovalSuggestionsError("APPROVAL_SUGGESTIONS_UNAVAILABLE");
        } finally {
          if (temporary) await unlink(temporary).catch(() => undefined);
        }
      });
      tail = operation
        .catch(() => undefined)
        .finally(() => {
          pending--;
        });
      return operation;
    },
  };
}
