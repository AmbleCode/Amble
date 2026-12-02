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
    readonly code: BotHandoffRefusalCode | "BOT_HANDOFF_DENIED" | "BOT_HANDOFF_DELIVERY_FAILED",
  ) {
    super(code);
    this.name = "BotHandoffError";
  }
}

export const HANDOFF_TASK_MAX = 4000;
export const HANDOFF_CONSTRAINTS_MAX = 2000;
export const HANDOFF_SHAPE_MAX = 500;

/**
 * Model-supplied request. Reply location, asker identity and depth are absent: the host
 * decides them. Over-long values fail validation; nothing is truncated.
 */
export const BotHandoffRequestSchema = z.strictObject({
  targetAgentId: z.string().min(1).max(120).describe("A Bot from list_bots."),
  task: z.string().trim().min(1).max(HANDOFF_TASK_MAX),
  constraints: z.string().trim().max(HANDOFF_CONSTRAINTS_MAX).optional(),
  expectedAnswerShape: z.string().trim().max(HANDOFF_SHAPE_MAX).optional(),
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
