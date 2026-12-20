import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, rename, rm } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

/** Bound on stored handoffs; older finished rows fall away first. */
export const HANDOFF_RECOVERY_MAX_RECORDS = 200;
const MAX_BYTES = 1024 * 1024;

const idText = z.string().min(1).max(200);
const isoNumber = z.number().int().safe().nonnegative();

export const HandoffAttemptKindSchema = z.enum(["handoff", "retry", "reassign", "resume"]);
export const HandoffAttemptSchema = z.strictObject({
  at: isoNumber,
  kind: HandoffAttemptKindSchema,
  targetAgentId: idText,
  outcome: z.enum(["delivered", "failed"]),
  progress: z.string().max(1000).nullable(),
});
export type HandoffAttempt = z.infer<typeof HandoffAttemptSchema>;

export const HandoffLedgerRecordSchema = z.strictObject({
  id: idText,
  revision: isoNumber,
  askerAgentId: idText,
  askerName: z.string().max(160).nullable(),
  targetAgentId: idText,
  targetName: z.string().max(160).nullable(),
  /** The canonical run handling the current attempt, so Pause stops only that run. */
  targetRunToken: z.string().min(1).max(200).nullable(),
  rootAgentId: idText,
  depth: z.number().int().min(0).max(32),
  task: z.string().min(1).max(4000),
  constraints: z.string().max(2000).optional(),
  expectedAnswerShape: z.string().max(500).optional(),
  outcome: z.enum(["open", "answered", "failed"]),
  paused: z.boolean(),
  /** Set when the failure was the delivery itself, not the target's work. */
  deliveryFailed: z.boolean(),
  /** The target has started or finished work for the current attempt. */
  hasRun: z.boolean(),
  lastProgress: z.string().max(1000).nullable(),
  attempts: z.array(HandoffAttemptSchema).min(1).max(100),
  createdAt: isoNumber,
  updatedAt: isoNumber,
  finishedAt: isoNumber.nullable(),
});
export type HandoffLedgerRecord = z.infer<typeof HandoffLedgerRecordSchema>;

const FileSchema = z.strictObject({
  version: z.literal(1),
  records: z.array(HandoffLedgerRecordSchema).max(HANDOFF_RECOVERY_MAX_RECORDS),
});

/** One ledger file: `<paseoHome>/bot/handoff-recovery/ledger.json`. */
export class FileBotHandoffLedgerStore {
  constructor(private readonly directory: string) {}

  private get target(): string {
    return path.join(this.directory, "ledger.json");
  }

  async load(): Promise<HandoffLedgerRecord[]> {
    let handle;
    try {
      const stat = await lstat(this.target);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES)
        throw new Error("HANDOFF_RECOVERY_UNAVAILABLE");
      handle = await open(this.target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    try {
      return FileSchema.parse(JSON.parse(await handle.readFile("utf8"))).records;
    } finally {
      await handle.close();
    }
  }

  async save(records: readonly HandoffLedgerRecord[]): Promise<void> {
    const bytes = JSON.stringify(FileSchema.parse({ version: 1, records }));
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporary = path.join(this.directory, `.${randomUUID()}.tmp`);
    try {
      const handle = await open(temporary, "wx", 0o600);
      try {
        await handle.writeFile(bytes, "utf8");
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(temporary, this.target);
    } finally {
      await rm(temporary, { force: true });
    }
  }
}
