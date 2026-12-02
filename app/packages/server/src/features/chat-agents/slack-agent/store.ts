import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { SlackAgentConnectionConfigSchema } from "@getpaseo/protocol/slack-agent";
import { ensurePrivateFileAsync, writePrivateFileAtomic } from "../../../server/private-files.js";
import {
  SlackHostError,
  SlackInboundJobSchema,
  type SlackConversation,
  type SlackHostResult,
} from "./types.js";
export const MAX_SLACK_RECEIPTS = 1024;
export const MAX_SLACK_CONVERSATIONS = 512;
const MAX_STATE_BYTES = 16 * 1024 * 1024;
const EXPIRED_RECEIPT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const Conversation = z
  .object({ agentId: z.string().max(160), workspaceId: z.string().max(160) })
  .strict();
const Receipt = z
  .object({
    fingerprint: z.string().max(64),
    revision: z.string().max(160),
    connectionId: z.string().max(160),
    job: SlackInboundJobSchema,
    phase: z.enum(["admitted", "creating", "sending", "settled"]),
    conversation: Conversation.optional(),
    result: z
      .object({
        connectionId: z.string().max(160),
        jobId: z.string().max(160),
        status: z.enum(["working", "completed", "needs_input", "failed", "canceled", "denied"]),
        text: z.string().max(3000),
        agentId: z.string().max(160).optional(),
        workspaceId: z.string().max(160).optional(),
      })
      .strict()
      .optional(),
    delivery: z.enum(["sent", "pending", "unknown", "denied"]).optional(),
  })
  .strict();
const State = z
  .object({
    version: z.literal(1),
    connections: z
      .array(
        z
          .object({ connection: SlackAgentConnectionConfigSchema, revision: z.string().max(160) })
          .strict(),
      )
      .max(100),
    conversations: z
      .record(z.string(), Conversation)
      .refine((v) => Object.keys(v).length <= MAX_SLACK_CONVERSATIONS),
    receipts: z
      .record(z.string(), Receipt)
      .refine((v) => Object.keys(v).length <= MAX_SLACK_RECEIPTS),
  })
  .strict();
export type SlackState = z.infer<typeof State>;
export type SlackReceipt = z.infer<typeof Receipt>;
export function fingerprint(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
export function conversationKey(
  connectionId: string,
  revision: string,
  job: z.infer<typeof SlackInboundJobSchema>,
): string {
  return fingerprint([
    connectionId,
    revision,
    job.installationId,
    job.teamId,
    job.userId,
    job.channelId,
    job.threadTs,
    job.mode,
    job.projectId,
  ]);
}
export function receiptKey(connectionId: string, id: string): string {
  return fingerprint([connectionId, id]);
}
/** Dedicated private file; the existing host private-file owner retains platform permissions. */
export class SlackStateStore {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private readonly directory: string) {}
  private get file() {
    return path.join(this.directory, "state.json");
  }
  private async readUnlocked(): Promise<SlackState> {
    try {
      if ((await stat(this.file)).size > MAX_STATE_BYTES)
        throw new SlackHostError("SLACK_STATE_BOUNDS");
      await ensurePrivateFileAsync(this.file);
      return State.parse(JSON.parse(await readFile(this.file, "utf8")));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT")
        return { version: 1, connections: [], conversations: {}, receipts: {} };
      throw error;
    }
  }
  load(): Promise<SlackState> {
    const next = this.tail.then(() => this.readUnlocked());
    this.tail = next.catch(() => undefined);
    return next;
  }
  update<T>(operation: (state: SlackState) => T | Promise<T>): Promise<T> {
    const next = this.tail.then(async () => {
      const state = await this.readUnlocked();
      // Never evict an unexpired replay receipt or an uncertain delivery. Expired jobs
      // are independently denied at admission before a missing receipt is considered.
      for (const [key, receipt] of Object.entries(state.receipts)) {
        if (
          receipt.result &&
          Date.parse(receipt.job.expiresAt) + EXPIRED_RECEIPT_RETENTION_MS < Date.now()
        )
          delete state.receipts[key];
      }
      const result = await operation(state);
      const serialized = JSON.stringify(State.parse(state));
      if (Buffer.byteLength(serialized) > MAX_STATE_BYTES)
        throw new SlackHostError("SLACK_STATE_BOUNDS");
      await writePrivateFileAtomic(this.file, serialized);
      return result;
    });
    this.tail = next.catch(() => undefined);
    return next;
  }
}
export type { SlackConversation, SlackHostResult };
