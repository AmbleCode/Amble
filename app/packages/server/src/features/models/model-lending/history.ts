import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  ModelLendingHistoryEntrySchema,
  type ModelLendingHistoryEntry,
} from "@getpaseo/protocol/model-lending";
import { writePrivateFileAtomicSync } from "../../../server/private-files.js";

const MAX_ENTRIES = 5_000;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1_000;
const recordSchema = ModelLendingHistoryEntrySchema.extend({ id: z.string().uuid() }).strict();
const fileSchema = z.object({ version: z.literal(1), entries: z.array(recordSchema) }).strict();
type RecordEntry = z.infer<typeof recordSchema>;

/** Only metadata enters this store. Writes are serialized after the inference reply. */
export class ModelLendingHistory {
  private readonly file: string;
  private entries: RecordEntry[];
  private pending: Promise<void> = Promise.resolve();
  private scheduled = false;

  constructor(
    paseoHome: string,
    private readonly warn: (code: string, error: unknown) => void,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.file = path.join(paseoHome, "model-lending-history.json");
    try {
      this.entries = fileSchema.parse(JSON.parse(readFileSync(this.file, "utf8"))).entries;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") this.entries = [];
      else throw new Error("MODEL_LENDING_HISTORY_CORRUPT", { cause: error });
    }
  }

  private logWriteFailure(error: unknown): void {
    try {
      this.warn("MODEL_LENDING_HISTORY_WRITE_FAILED", error);
    } catch {
      // Diagnostics cannot affect an inference reply or the next queued write.
    }
  }

  record(entry: ModelLendingHistoryEntry): void {
    try {
      const safe = ModelLendingHistoryEntrySchema.parse(entry);
      this.entries.push({ ...safe, id: randomUUID() });
    } catch (error) {
      this.logWriteFailure(error);
      return;
    }
    if (this.scheduled) return;
    this.scheduled = true;
    this.pending = this.pending
      .then(() => new Promise<void>((resolve) => setImmediate(resolve)))
      .then(() => {
        this.scheduled = false;
        const cutoff = this.now().getTime() - MAX_AGE_MS;
        this.entries = this.entries
          .filter((item) => Date.parse(item.endedAt) >= cutoff)
          .slice(-MAX_ENTRIES);
        writePrivateFileAtomicSync(
          this.file,
          JSON.stringify({ version: 1, entries: this.entries }),
        );
        return undefined;
      })
      .catch((error: unknown) => {
        this.scheduled = false;
        this.logWriteFailure(error);
        return undefined;
      });
  }

  page(cursor?: string, limit = 50): { history: ModelLendingHistoryEntry[]; nextCursor?: string } {
    if (!Number.isInteger(limit) || limit < 1 || limit > 200)
      throw new Error("MODEL_LENDING_HISTORY_LIMIT_INVALID");
    const newest = [...this.entries]
      .filter((entry) => Date.parse(entry.endedAt) >= this.now().getTime() - MAX_AGE_MS)
      .sort((a, b) => Date.parse(b.endedAt) - Date.parse(a.endedAt) || b.id.localeCompare(a.id));
    const start = cursor ? newest.findIndex((entry) => entry.id === cursor) + 1 : 0;
    if (cursor && start === 0) throw new Error("MODEL_LENDING_HISTORY_CURSOR_INVALID");
    const slice = newest.slice(start, start + limit);
    return {
      history: slice.map(({ id: _id, ...entry }) => entry),
      ...(start + limit < newest.length ? { nextCursor: slice.at(-1)!.id } : {}),
    };
  }

  async flush(): Promise<void> {
    await this.pending;
  }
}
