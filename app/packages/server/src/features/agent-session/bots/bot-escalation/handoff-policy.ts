import { z } from "zod";
import type { BotHandoffChainRefusalCode } from "./handoff-chain.js";

export type BotHandoffRefusalCode =
  | "BOT_HANDOFF_DISABLED"
  | "BOT_HANDOFF_SELF"
  | "BOT_HANDOFF_TARGET_NOT_ALLOWED"
  | "BOT_HANDOFF_DEPTH_EXCEEDED"
  | "BOT_HANDOFF_RUN_CAP_EXCEEDED"
  | "BOT_HANDOFF_REPLY_TO_ASKER"
  | BotHandoffChainRefusalCode;

export class BotHandoffError extends Error {
  constructor(
    readonly code:
      | BotHandoffRefusalCode
      | "BOT_HANDOFF_DENIED"
      | "BOT_HANDOFF_DELIVERY_FAILED"
      | "BOT_HANDOFF_ATTACHMENT_REJECTED",
  ) {
    super(code);
    this.name = "BotHandoffError";
  }
}

export const HANDOFF_TASK_MAX = 4000;
export const HANDOFF_CONSTRAINTS_MAX = 2000;
export const HANDOFF_SHAPE_MAX = 500;

/** Attachment bounds mirroring the composer's accepted files: eight files, 8 MB each, 16 MB total. */
export const BOT_HANDOFF_MAX_ATTACHMENTS = 8;
export const BOT_HANDOFF_ATTACHMENT_MAX_BYTES = 8 * 1024 * 1024;
export const BOT_HANDOFF_ATTACHMENTS_MAX_BYTES = 16 * 1024 * 1024;
const HANDOFF_ATTACHMENT_MAX_CONTENT_CHARS =
  Math.ceil((BOT_HANDOFF_ATTACHMENT_MAX_BYTES * 4) / 3) + 1024;

/** The media types a Bot handoff accepts, matching the app's accepted file list. */
export const HANDOFF_ATTACHMENT_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "text/html",
] as const;
const HANDOFF_ATTACHMENT_MIME_SET = new Set<string>(HANDOFF_ATTACHMENT_MIME_TYPES);

export const BotHandoffAttachmentSchema = z.strictObject({
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(120),
  encoding: z.enum(["text", "base64"]).optional(),
  content: z.string().min(1).max(HANDOFF_ATTACHMENT_MAX_CONTENT_CHARS),
});
export type BotHandoffAttachmentInput = z.infer<typeof BotHandoffAttachmentSchema>;

/** One sender-supplied file, decoded and bounded. The host never reads a path on the sender's behalf. */
export interface BotHandoffAttachment {
  fileName: string;
  mimeType: string;
  bytes: Buffer;
}

function decodeAttachmentBytes(input: BotHandoffAttachmentInput): Buffer {
  if (input.encoding !== "base64") return Buffer.from(input.content, "utf8");
  const clean = input.content.replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(clean) || clean.length % 4 === 1) {
    throw new BotHandoffError("BOT_HANDOFF_ATTACHMENT_REJECTED");
  }
  const padded = clean.padEnd(clean.length + ((4 - (clean.length % 4)) % 4), "=");
  return Buffer.from(padded, "base64");
}

/** Decode and validate files a Bot supplies inline; nothing is truncated. */
export function decodeBotHandoffAttachments(
  inputs: readonly BotHandoffAttachmentInput[] | undefined,
): BotHandoffAttachment[] {
  if (!inputs?.length) return [];
  if (inputs.length > BOT_HANDOFF_MAX_ATTACHMENTS)
    throw new BotHandoffError("BOT_HANDOFF_ATTACHMENT_REJECTED");
  const decoded: BotHandoffAttachment[] = [];
  let total = 0;
  for (const input of inputs) {
    const mimeType = input.mimeType.trim().toLowerCase();
    if (!HANDOFF_ATTACHMENT_MIME_SET.has(mimeType))
      throw new BotHandoffError("BOT_HANDOFF_ATTACHMENT_REJECTED");
    const bytes = decodeAttachmentBytes({ ...input, mimeType });
    if (bytes.byteLength === 0 || bytes.byteLength > BOT_HANDOFF_ATTACHMENT_MAX_BYTES)
      throw new BotHandoffError("BOT_HANDOFF_ATTACHMENT_REJECTED");
    total += bytes.byteLength;
    if (total > BOT_HANDOFF_ATTACHMENTS_MAX_BYTES)
      throw new BotHandoffError("BOT_HANDOFF_ATTACHMENT_REJECTED");
    decoded.push({ fileName: input.fileName.trim(), mimeType, bytes });
  }
  return decoded;
}

/**
 * Model-supplied request. Reply location, asker identity and depth are absent: the host
 * decides them. Over-long values fail validation; nothing is truncated.
 */
export const BotHandoffRequestSchema = z.strictObject({
  targetAgentId: z.string().min(1).max(120).describe("A Bot from list_bots."),
  task: z.string().trim().min(1).max(HANDOFF_TASK_MAX),
  constraints: z.string().trim().max(HANDOFF_CONSTRAINTS_MAX).optional(),
  expectedAnswerShape: z.string().trim().max(HANDOFF_SHAPE_MAX).optional(),
  /**
   * Files you made for this handoff, such as a report, screenshot or draft. Pass the file's
   * whole contents: text for text files, or base64 pages for binary files. Only bytes you
   * supply here travel; the host never reads a path on your computer for a handoff.
   */
  attachments: z.array(BotHandoffAttachmentSchema).max(BOT_HANDOFF_MAX_ATTACHMENTS).optional(),
});
export type BotHandoffRequest = z.infer<typeof BotHandoffRequestSchema>;

/** Deployment-level decisions. Never read from model output. */
export interface BotHandoffPolicy {
  /** Host-approved target bot agent ids. An empty set refuses every target. */
  allowedTargetAgentIds: ReadonlySet<string>;
  /** Maximum chain depth; 0 disables handoff. */
  maxDepth: number;
  /** Maximum handoffs per run of the originating bot. */
  maxPerRun: number;
}

export interface BotHandoffRunState {
  /** Hops already between the original asker and the caller (0 for a root bot). */
  depth: number;
  /** Handoffs this run has already issued. */
  handoffsInRun: number;
  /**
   * The bot whose handoff started this run, when the caller was itself asked. Host state, never
   * from tool arguments. A bot that was asked answers in its reply; it does not hand back.
   */
  askedByAgentId?: string;
}

export type BotHandoffDecision =
  | { type: "allow"; depth: number }
  | { type: "refuse"; code: BotHandoffRefusalCode };

/** Parses BOT_HANDOFF_MAX_DEPTH. Missing or invalid (negative, fractional) uses the fallback. */
export function parseBotHandoffMaxDepth(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

export function evaluateBotHandoff(
  policy: BotHandoffPolicy,
  state: BotHandoffRunState,
  callerAgentId: string,
  targetAgentId: string,
): BotHandoffDecision {
  const refuse = (code: BotHandoffRefusalCode): BotHandoffDecision => ({ type: "refuse", code });
  if (policy.maxDepth <= 0) return refuse("BOT_HANDOFF_DISABLED");
  if (targetAgentId === callerAgentId) return refuse("BOT_HANDOFF_SELF");
  if (!policy.allowedTargetAgentIds.has(targetAgentId)) {
    return refuse("BOT_HANDOFF_TARGET_NOT_ALLOWED");
  }
  if (state.askedByAgentId !== undefined && targetAgentId === state.askedByAgentId) {
    return refuse("BOT_HANDOFF_REPLY_TO_ASKER");
  }
  const depth = state.depth + 1;
  if (depth > policy.maxDepth) return refuse("BOT_HANDOFF_DEPTH_EXCEEDED");
  if (state.handoffsInRun >= policy.maxPerRun) return refuse("BOT_HANDOFF_RUN_CAP_EXCEEDED");
  return { type: "allow", depth };
}
