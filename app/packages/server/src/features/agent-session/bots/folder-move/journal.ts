// What has happened to each Bot folder, saved before and after every step so that an interrupted
// start can finish or take back exactly what it began.
import { mkdir, open, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { CopiedFiles } from "./copy.js";

/** The folder name Amble gives a Bot. Nothing else read from the journal is used as a path. */
export const BOT_FOLDER_NAME = /^bot-[0-9a-f]{40}$/;

const copiedSchema = z.record(
  z.string(),
  z.strictObject({
    size: z.number(),
    modifiedMs: z.number(),
    sha256: z.string(),
    confirmed: z.boolean().optional(),
  }),
);

export const BotFolderEntrySchema = z.strictObject({
  /**
   * `copying`: the original is in use. `switching`: records are being changed. `moved`: the new
   * folder is in use. `kept`: it stays where it is, for `reason`. `moved_back`: a person undid it.
   */
  state: z.enum(["copying", "switching", "moved", "kept", "moved_back"]),
  /** Which way the unfinished or last switch went. */
  direction: z.enum(["forward", "back"]),
  reason: z.string().max(60).optional(),
  detail: z.string().max(1000).optional(),
  updatedAt: z.string(),
  copied: copiedSchema.default({}),
  /** Which folder in staging this move made. Only that folder is ever cleared of stale files. */
  staged: z.string().max(40).optional(),
  /** Which folder a switch puts in place. Recovery never moves any other folder away. */
  published: z.string().max(40).optional(),
  /** Names what a move back sets aside, so recovery finds exactly it. */
  stamp: z
    .string()
    .regex(/^\d{1,16}$/)
    .optional(),
});
export type BotFolderEntry = z.infer<typeof BotFolderEntrySchema>;

export const BotFolderJournalSchema = z.strictObject({
  version: z.literal(1),
  bots: z.record(z.string().regex(BOT_FOLDER_NAME), BotFolderEntrySchema),
});
export type BotFolderJournal = z.infer<typeof BotFolderJournalSchema>;

export const journalDirectory = (home: string) => path.join(home, "song", "bot-folders");
export const journalFile = (home: string) => path.join(journalDirectory(home), "moves.json");

export interface JournalStore {
  load(): Promise<BotFolderJournal>;
  save(journal: BotFolderJournal): Promise<void>;
  audit(entry: Record<string, unknown>): Promise<void>;
}

/** A damaged journal stops every move: guessing could repeat a half-finished switch. */
export function fileJournalStore(home: string): JournalStore {
  const directory = journalDirectory(home);
  const file = journalFile(home);
  return {
    async load() {
      let text: string;
      try {
        text = await readFile(file, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return { version: 1, bots: {} };
        throw error;
      }
      return BotFolderJournalSchema.parse(JSON.parse(text));
    },
    async save(journal) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const temporary = `${file}.next`;
      await writeFile(temporary, JSON.stringify(journal), { mode: 0o600, flush: true });
      await rename(temporary, file);
    },
    async audit(entry) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const log = await open(path.join(directory, "audit.jsonl"), "a", 0o600);
      try {
        await log.writeFile(`${JSON.stringify(entry)}\n`);
        // On disk before the approval it records is saved.
        await log.sync();
      } finally {
        await log.close();
      }
    },
  };
}

export type { CopiedFiles };
