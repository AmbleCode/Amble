import { z } from "zod";
import {
  AUTOREVIEW_LIMIT_PER_DAY_MAX,
  AUTOREVIEW_LIMIT_PER_HOUR_MAX,
} from "@getpaseo/protocol/song-computer";
import type { ComputerActionKind, ComputerPolicy } from "../computer-policy/evaluator.js";

/**
 * Auto-review ACT slice (ADR-0183). The only thing this feature can do is skip the Owner's preview hold for
 * one low-risk action the Bot's own rules already allow, when every gate holds. It never allows what the
 * policy denies, never widens a grant, and every other outcome is "ask the Owner" (the behavior before it).
 */

/** Only opening a page. Clicking, typing and keys can change things, so they always ask. */
export const ACT_LOW_RISK_KINDS: readonly ComputerActionKind[] = ["navigate"];
export const ACT_LIMIT_PER_HOUR_MAX = AUTOREVIEW_LIMIT_PER_HOUR_MAX;
export const ACT_LIMIT_PER_DAY_MAX = AUTOREVIEW_LIMIT_PER_DAY_MAX;
/** Consecutive automatic approvals for one Bot with no Owner answer in between. Then it asks (unattended chain). */
export const ACT_MAX_UNATTENDED_STREAK = 3;
/** A decision that takes longer than this asks the Owner instead. */
export const ACT_DECIDE_TIMEOUT_MS = 3000;
export const ACT_MAX_BOTS = 512;
export const ACT_RECENT_MAX = 20;
export const ACT_SIGNOFF_FILE = "act-signoff.json";
export const ACT_SETTINGS_FILE = "settings.json";
export const ACT_SIGNOFF_ACK =
  "I have reviewed the auto-review act section of docs/security/threat-model.md and accept its residual risks.";

/** The Owner's sign-off record. A host file the Owner adds; Amble never writes it. */
export const ActSignoffSchema = z.strictObject({
  version: z.literal(1),
  scope: z.literal("autoreview-act"),
  signedOffBy: z.string().min(1).max(200),
  signedOffAt: z.string().min(10).max(40),
  acknowledgement: z.literal(ACT_SIGNOFF_ACK),
});

export const ActLimitsSchema = z.strictObject({
  maxPerHour: z.number().int().min(1).max(ACT_LIMIT_PER_HOUR_MAX),
  maxPerDay: z.number().int().min(1).max(ACT_LIMIT_PER_DAY_MAX),
});
export type ActLimits = z.infer<typeof ActLimitsSchema>;
export const ActSettingSchema = z
  .strictObject({
    maxPerHour: z.number().int().min(1).max(ACT_LIMIT_PER_HOUR_MAX),
    maxPerDay: z.number().int().min(1).max(ACT_LIMIT_PER_DAY_MAX),
    enabledAt: z.number().int().min(0),
  })
  .refine((value) => value.maxPerDay >= value.maxPerHour);
export type ActSetting = z.infer<typeof ActSettingSchema>;
export const ActSettingsFileSchema = z.strictObject({
  version: z.literal(1),
  bots: z.record(z.string().min(1).max(128), ActSettingSchema),
});

/** What the host seam hands the decider. All host-known; never page text or a tool argument. */
export interface ActDecisionInput {
  botId: string;
  actor: "owner" | "agent";
  kind: ComputerActionKind;
  /** The address the real gate judged. */
  url: string | null;
  residentUrl: string | null;
  /** A frozen copy of the policy the gate used. The preview flag is true here: that is why it was about to ask. */
  policy: ComputerPolicy;
  /** The digest of the held action, the same one the Owner's preview shows. */
  digest: string;
}

/**
 * The seam. The caller (the preview hold) treats anything other than the boolean `true` as "ask the Owner",
 * including a throw, a rejection and a timeout. It owns no authority: it decides nothing but "skip the ask".
 */
export interface BotsAutoReviewActDecider {
  tryAutoAllow(input: ActDecisionInput): Promise<boolean>;
  /** The Owner answered an approval for this Bot: the unattended streak starts over. */
  noteOwnerAnswered(botId: string): void;
}

export type ActErrorCode =
  | "SONG_COMPUTER_DENIED"
  | "SONG_COMPUTER_INVALID"
  | "SONG_COMPUTER_AUTOREVIEW_UNAVAILABLE";
export class BotsAutoReviewActError extends Error {
  constructor(readonly code: ActErrorCode) {
    super(code);
    this.name = "BotsAutoReviewActError";
  }
}
