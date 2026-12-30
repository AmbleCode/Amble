import { randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { BotCorrectionRuleSchema } from "@getpaseo/protocol/bot-corrections";

const MAX_BYTES = 2 * 1024 * 1024;

/** One correction seen once: not shown to anyone until the same kind happens again. */
const NoteSchema = z.object({
  id: z.string(),
  dotId: z.string(),
  kind: z.string().max(160),
  quote: z.string().max(400),
  at: z.number(),
});

const ItemSchema = BotCorrectionRuleSchema.extend({
  kind: z.string().max(160),
  status: z.enum(["pending", "approved", "dismissed"]),
});

export const CorrectionsStateSchema = z.object({
  version: z.literal(1),
  /** Bots (dot ids) whose owner turned this on. Empty by default. */
  enabled: z.array(z.string()).max(512),
  notes: z.array(NoteSchema).max(400),
  items: z.array(ItemSchema).max(400),
  checks: z.object({ day: z.string(), count: z.number().int().nonnegative() }),
});
export type CorrectionsState = z.infer<typeof CorrectionsStateSchema>;
export type CorrectionItem = CorrectionsState["items"][number];

export const emptyCorrectionsState = (): CorrectionsState => ({
  version: 1,
  enabled: [],
  notes: [],
  items: [],
  checks: { day: "", count: 0 },
});

export interface CorrectionsPersistence {
  load(): Promise<unknown | null>;
  save(state: CorrectionsState): Promise<void>;
}

export class FileCorrectionsPersistence implements CorrectionsPersistence {
  constructor(private readonly file: string) {}
  async load(): Promise<unknown | null> {
    try {
      const info = await lstat(this.file);
      if (!info.isFile() || info.isSymbolicLink() || info.size > MAX_BYTES)
        throw new Error("BOT_CORRECTIONS_UNAVAILABLE");
      return JSON.parse(await readFile(this.file, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }
  async save(state: CorrectionsState): Promise<void> {
    await mkdir(path.dirname(this.file), { recursive: true, mode: 0o700 });
    const temporary = `${this.file}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, JSON.stringify(state), { mode: 0o600, flag: "wx" });
      await rename(temporary, this.file);
    } finally {
      await rm(temporary, { force: true });
    }
  }
}
