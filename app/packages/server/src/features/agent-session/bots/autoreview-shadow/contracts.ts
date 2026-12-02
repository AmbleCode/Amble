import { z } from "zod";
import {
  COMPUTER_ACTION_KINDS,
  type ComputerActionKind,
  type ComputerPolicy,
} from "../computer-policy/evaluator.js";

/**
 * Auto-review, SHADOW MODE (ADR-0180). Everything here observes and records; nothing here can allow,
 * deny, hold or change a real action. The real engines decide first and alone.
 */

/** What the existing engine would do with the action. Never what it did, and never an instruction. */
export const SHADOW_VERDICTS = ["would_allow", "would_deny", "would_ask"] as const;
export type ShadowVerdict = (typeof SHADOW_VERDICTS)[number];

/** The rule or default that settled the verdict. A closed set of names, never free text. */
export const SHADOW_DECIDED_BY = [
  "rule",
  "default",
  "unparseable_url",
  "resident",
  "preview",
] as const;
export type ShadowDecidedBy = (typeof SHADOW_DECIDED_BY)[number];

/** The shadow bar a later slice would need before auto-review could ever act (ADR-0160, round 2). */
export const SHADOW_BAR_DAYS = 7;
export const SHADOW_BAR_ACTIONS = 100;

export const SHADOW_MAX_ENTRIES = 20_000;
export const SHADOW_MAX_FILE_BYTES = 16 * 1024 * 1024;
export const SHADOW_MAX_LINE_BYTES = 1024;
export const SHADOW_MAX_BOTS = 512;
export const SHADOW_MAX_PENDING = 256;
export const SHADOW_READ_MAX_RECENT = 200;
export const SHADOW_ID_MAX = 128;
export const DAY_MS = 24 * 60 * 60 * 1000;

/** One observation. Ids, enum names, counts and a truncated host hash only. No URL, page text, argument or secret. */
export const ShadowRecordSchema = z.strictObject({
  seq: z.number().int().min(1),
  at: z.number().int().min(0),
  botId: z.string().min(1).max(SHADOW_ID_MAX),
  actor: z.enum(["owner", "agent"]),
  kind: z.enum(COMPUTER_ACTION_KINDS),
  verdict: z.enum(SHADOW_VERDICTS),
  decidedBy: z.enum(SHADOW_DECIDED_BY),
  ruleIndex: z.number().int().min(0).max(63).nullable(),
  policyRevision: z.number().int().min(0),
  hostHash: z
    .string()
    .regex(/^[0-9a-f]{16}$/)
    .nullable(),
});
export type ShadowRecord = z.infer<typeof ShadowRecordSchema>;

/**
 * Auto-review ACT slice (ADR-0185): an automated decision, or a change to the Owner's setting, in the SAME chain.
 * Existing observation entries have no `type` and verify exactly as before. `digest` is the digest of the held
 * action (hex, never the action itself). No URL, argument or text is stored.
 */
export const AUTO_DECISION_EVENTS = ["allow", "enabled", "disabled", "killed"] as const;
export type AutoDecisionEvent = (typeof AUTO_DECISION_EVENTS)[number];
export const ShadowDecisionRecordSchema = z.strictObject({
  seq: z.number().int().min(1),
  at: z.number().int().min(0),
  botId: z.string().min(1).max(SHADOW_ID_MAX),
  type: z.literal("auto_decision"),
  event: z.enum(AUTO_DECISION_EVENTS),
  kind: z.enum(COMPUTER_ACTION_KINDS).nullable(),
  digest: z
    .string()
    .regex(/^[0-9a-f]{16,64}$/)
    .nullable(),
  policyRevision: z.number().int().min(0),
  hostHash: z
    .string()
    .regex(/^[0-9a-f]{16}$/)
    .nullable(),
});
export type ShadowDecisionRecord = z.infer<typeof ShadowDecisionRecordSchema>;
export type ShadowLogRecord = ShadowRecord | ShadowDecisionRecord;
export type ShadowLogDraft = Omit<ShadowRecord, "seq"> | Omit<ShadowDecisionRecord, "seq">;
export const isDecisionRecord = (record: ShadowLogRecord): record is ShadowDecisionRecord =>
  "type" in record;

export const ShadowChainEntrySchema = z.strictObject({
  record: z.union([ShadowRecordSchema, ShadowDecisionRecordSchema]),
  prev: z.string().regex(/^[0-9a-f]{64}$/),
  hash: z.string().regex(/^[0-9a-f]{64}$/),
});
export type ShadowChainEntry = z.infer<typeof ShadowChainEntrySchema>;

export const ShadowAnchorSchema = z.strictObject({
  version: z.literal(1),
  count: z.number().int().min(0),
  hash: z.string().regex(/^[0-9a-f]{64}$/),
});
export type ShadowAnchor = z.infer<typeof ShadowAnchorSchema>;

export type ShadowIntegrityCode =
  | "malformed"
  | "edited"
  | "deleted"
  | "reordered"
  | "truncated"
  | "anchor_missing"
  | "anchor_invalid"
  | "oversized"
  | "unreadable";
export type ShadowIntegrity =
  | { ok: true; count: number; head: string }
  | { ok: false; code: ShadowIntegrityCode; at: number | null };

/** The input the observer receives. All host-known; none of it is page text or tool arguments. */
export interface ShadowComputerObservation {
  botId: string;
  actor: "owner" | "agent";
  kind: ComputerActionKind;
  /** The address the real engine evaluates, or null when it skipped evaluation (blank page). */
  url: string | null;
  /** The page the tab already shows (the engine's "resident" check), or null when blank or not checked. */
  residentUrl: string | null;
  policy: ComputerPolicy;
}

/**
 * The seam. Contract: synchronous, returns nothing, never throws, never awaits, owns no timer. The caller
 * ignores its outcome and wraps the call, so even a hostile implementation cannot change the action.
 */
export interface BotsAutoReviewShadowObserver {
  observeComputerAction(input: ShadowComputerObservation): void;
}

export interface BotsAutoReviewShadowAccess {
  actor: "owner" | "agent";
  /** The session's Owner gate. A Viewer or an unpaired caller is false. */
  ownerAllowed(): boolean;
}

export type BotsAutoReviewShadowErrorCode =
  | "BOT_AUTOREVIEW_DENIED"
  | "BOT_AUTOREVIEW_DISABLED"
  | "BOT_AUTOREVIEW_UNAVAILABLE";

export class BotsAutoReviewShadowError extends Error {
  constructor(readonly code: BotsAutoReviewShadowErrorCode) {
    super(code);
    this.name = "BotsAutoReviewShadowError";
  }
}

export interface ShadowBotStatus {
  botId: string;
  observed: number;
  wouldAllow: number;
  wouldDeny: number;
  wouldAsk: number;
  firstObservedAt: number;
  daysElapsed: number;
  /** Informational only in this slice. Nothing reads it to let anything act. */
  meetsBar: boolean;
}

export interface ShadowReadResult {
  integrity: ShadowIntegrity;
  bar: { days: number; actions: number };
  bots: ShadowBotStatus[];
  recent: ShadowRecord[];
  /** Observations dropped because the queue or the log was full. Memory-only. */
  dropped: number;
  full: boolean;
}
