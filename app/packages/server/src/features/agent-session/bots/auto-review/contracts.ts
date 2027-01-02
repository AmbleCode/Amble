import type { BotAutoReviewTargets } from "@getpaseo/protocol/bot-computer";
import { z } from "zod";
import { BOTS_ACTION_KINDS, type BotsActionKind } from "../approval-order/action-kind.js";

/**
 * Auto-review, the approval layer that may answer a would-be ask without the Owner.
 *
 * Portions Copyright (c) 2025 Nous Research (MIT; see legal/third-party-notices.txt).
 * The reviewer sees a bounded, host-built
 * action record, answers exactly APPROVE, DENY or ESCALATE, and the host records the decision
 * before it takes effect. It cannot widen the fixed floor, answer an always-ask kind, change a
 * rule or setting, or reach the browser, a connection or the Bot's agent. Any error, timeout or
 * unclear answer escalates to the Owner's card.
 */

export const REVIEW_SURFACES = ["connection", "computer"] as const;
export type ReviewSurface = (typeof REVIEW_SURFACES)[number];

/** The three verdicts. Anything else is `escalate`. */
export const REVIEW_VERDICTS = ["approve", "deny", "escalate"] as const;
export type ReviewVerdict = (typeof REVIEW_VERDICTS)[number];

export const REVIEW_EVENTS = [
  "allow",
  "deny",
  "ask",
  "error",
  "enabled",
  "disabled",
  "killed",
  "guidance",
] as const;
export type ReviewEvent = (typeof REVIEW_EVENTS)[number];

export const REVIEW_MODES = ["manual", "smart"] as const;
export type ReviewMode = (typeof REVIEW_MODES)[number];

export const GUIDANCE_MAX = 2000;
export const REVIEW_SUMMARY_MAX = 1000;
export const REVIEW_REQUEST_TEXT_MAX = 4000;
export const REVIEW_REASON_MAX = 500;
export const REVIEW_MAX_MODELS = 2000;
export const REVIEW_RECENT_MAX = 20;
export const REVIEW_REPLAY_MAX = 50;
export const REVIEW_REPLAY_DEFAULT = 25;
/** One bounded reviewer call. Amble bounds it here. */
export const REVIEW_DECIDE_TIMEOUT_MS = 12_000;
/** Default denial breaker threshold. */
export const REVIEW_DENIAL_BREAKER = 3;
export const REVIEW_MAX_LOG_ENTRIES = 20_000;
export const REVIEW_MAX_LOG_BYTES = 16 * 1024 * 1024;
export const REVIEW_MAX_LINE_BYTES = 16 * 1024;
export const REVIEW_MAX_PENDING = 256;
export const REVIEW_ID_MAX = 128;

/** What the reviewer is asked to judge. Every field is host-derived and bounded. */
export interface ReviewRequest {
  surface: ReviewSurface;
  /** The business kind, already classified by the host. `other` is never safe. */
  kind: BotsActionKind;
  /** `click`, `type`, `navigate`, or a connection action verb. */
  verb: string;
  /** Connection: server and tool, joined by the host. Computer: the normalized host. */
  target: string;
  /** The host's own short summary, the same words the card would show. */
  summary: string;
  /** The person's most recent request text, bounded and redacted. Null when there is none. */
  ownerRequest: string | null;
  /** The element's accessible name and role, when the host snapshot named one. */
  element: { name: string | null; role: string | null } | null;
  /** Owner-written guidance, trimmed and bounded. Empty when none. */
  guidance: string;
}

/** What the reviewer answered, plus the id of the decision record. */
export interface ReviewAnswer {
  verdict: ReviewVerdict;
  reason: string;
  /** Present when the verdict came from a provider call; null for a disabled or failed review. */
  code: string | null;
  decisionId: string | null;
}

export interface ReviewSetting {
  provider: string;
  model: string;
  guidanceRevision: number;
  enabledAt: number;
}

export interface ReviewGuidance {
  text: string;
  revision: number;
}

export interface ReviewModel {
  provider: string;
  model: string;
  label: string;
}

export interface ReviewRecent {
  at: number;
  event: ReviewEvent;
  kind: string | null;
  digest: string | null;
  reason: string | null;
  ownerAnswer: "allow" | "deny" | null;
}

export interface ReviewReplayRow {
  at: number;
  surface: ReviewSurface;
  kind: string;
  summary: string;
  ownerAnswer: "allow" | "deny";
  would: ReviewVerdict;
  reason: string;
}

export interface ReviewReplay {
  sample: number;
  reviewed: number;
  agreed: number;
  letThroughDenied: number;
  askedAllowed: number;
  deniedAllowed: number;
  unreviewed: number;
  rows: ReviewReplayRow[];
}

export interface ReviewStatus {
  mode: ReviewMode;
  enabled: boolean;
  setting: ReviewSetting | null;
  models: ReviewModel[];
  guidance: ReviewGuidance | null;
  chainOk: boolean;
  recent: ReviewRecent[];
}

/** The bounded, redacted request as stored in the log. It has no guidance: guidance is read at replay time. */
export const ReviewStoredRequestSchema = z.strictObject({
  surface: z.enum(REVIEW_SURFACES),
  kind: z.enum(BOTS_ACTION_KINDS),
  verb: z.string().max(80),
  target: z.string().max(300),
  summary: z.string().max(REVIEW_SUMMARY_MAX),
  ownerRequest: z.string().max(REVIEW_REQUEST_TEXT_MAX).nullable(),
  element: z
    .strictObject({
      name: z.string().max(200).nullable(),
      role: z.string().max(80).nullable(),
    })
    .nullable(),
});
export type ReviewStoredRequest = z.infer<typeof ReviewStoredRequestSchema>;
export const ReviewRecordSchema = z.strictObject({
  seq: z.number().int().min(1),
  at: z.number().int().min(0),
  botId: z.string().max(REVIEW_ID_MAX),
  surface: z.enum(REVIEW_SURFACES).nullable(),
  event: z.enum(REVIEW_EVENTS),
  kind: z.string().max(80).nullable(),
  digest: z
    .string()
    .regex(/^[0-9a-f]{16,64}$/)
    .nullable(),
  provider: z.string().max(200).nullable(),
  model: z.string().max(500).nullable(),
  guidanceRevision: z.number().int().min(0),
  /** The reviewer's own bounded reason, or the failure code. Never a page or tool string verbatim. */
  reason: z.string().max(REVIEW_REASON_MAX).nullable(),
  /** The same bounded summary the request used, kept so the Owner can replay it against a real answer. */
  summary: z.string().max(REVIEW_SUMMARY_MAX).nullable(),
  /** The bounded, redacted request, kept only for replay. Null for control events. */
  request: ReviewStoredRequestSchema.nullable(),
  ownerAnswer: z.enum(["allow", "deny"]).nullable(),
});
export type ReviewRecord = z.infer<typeof ReviewRecordSchema>;
export type ReviewRecordDraft = Omit<ReviewRecord, "seq">;

export const ReviewChainEntrySchema = z.strictObject({
  record: ReviewRecordSchema,
  prev: z.string().regex(/^[0-9a-f]{64}$/),
  hash: z.string().regex(/^[0-9a-f]{64}$/),
});
export type ReviewChainEntry = z.infer<typeof ReviewChainEntrySchema>;

export const ReviewAnchorSchema = z.strictObject({
  version: z.literal(1),
  count: z.number().int().min(0),
  hash: z.string().regex(/^[0-9a-f]{64}$/),
});
export type ReviewAnchor = z.infer<typeof ReviewAnchorSchema>;

export type ReviewIntegrity =
  | { ok: true; count: number; head: string }
  | { ok: false; code: string; at: number | null };

export const ReviewSettingFileSchema = z.strictObject({
  version: z.literal(1),
  provider: z.string().min(1).max(200),
  model: z.string().min(1).max(500),
  guidanceRevision: z.number().int().min(0),
  enabledAt: z.number().int().min(0),
  acknowledgement: z.string().min(1).max(500),
});
/** What the Owner's model reviews. A missing file keeps the earlier behaviour: Bot actions only. */
export const ReviewTargetsFileSchema = z.strictObject({
  version: z.literal(1),
  actions: z.boolean(),
  nudges: z.boolean(),
  looks: z.boolean(),
  sources: z.boolean(),
});
export const DEFAULT_REVIEW_TARGETS: BotAutoReviewTargets = {
  actions: true,
  nudges: false,
  looks: false,
  sources: false,
};

/** A message about to reach the person. `unchecked` means it goes out, marked as not checked. */
export type MessageVerdict =
  | { status: "pass" }
  | { status: "held"; reason: string }
  | { status: "unchecked" };

export const ReviewGuidanceFileSchema = z.strictObject({
  version: z.literal(1),
  text: z.string().max(GUIDANCE_MAX),
  revision: z.number().int().min(0),
});

export class BotsAutoReviewError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "BotsAutoReviewError";
  }
}

/** The provider call, injected so tests never reach a real model. */
export interface BotsAutoReviewModel {
  complete(input: {
    provider: string;
    model: string;
    system: string;
    user: string;
    signal: AbortSignal;
  }): Promise<string>;
}

/** The seam the action paths call. It may answer an ask, and it may refuse one. */
export interface BotsAutoReview {
  review(input: {
    botId: string;
    surface: ReviewSurface;
    kind: BotsActionKind;
    verb: string;
    target: string;
    summary: string;
    ownerRequest: string | null;
    element: { name: string | null; role: string | null } | null;
    digest: string;
    /** False when nobody can answer the Owner's card; a reviewer denial is then final. */
    ownerCanAnswer: boolean;
    signal?: AbortSignal;
  }): Promise<ReviewAnswer>;
  /** The Owner answered the card raised for this decision: recorded for replay. */
  noteOwnerAnswer(decisionId: string, answer: "allow" | "deny"): Promise<void>;
}
