import { z } from "zod";
import { containsPassphrase } from "../../../safety/secret-redaction/index.js";

/**
 * `offer_check_in` (Stage 5 slice 2). A Bot may offer to keep an eye on one thing; the Owner
 * decides in a card. The tool is render-only: it validates what the Bot said and returns it. It
 * creates no schedule, writes no record and has no access to the scheduler, so an offer is not a
 * check-in until the Owner accepts it in the app, which then makes an ordinary schedule through the
 * Owner's own `schedule/*` permission. The offer carries `subject`,
 * `focus` and `link`.
 */
export const CHECK_IN_OFFER_TOOL = "offer_check_in";
export const CHECK_IN_SUBJECT_MAX = 120;
export const CHECK_IN_FOCUS_MAX = 600;
const LINK_MAX = 500;

/** Credential-shaped text is refused, as the app refuses it in the Owner's own form. */
const SECRET_PATTERNS: readonly RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/i,
  /\b(?:sk|pk|rk|ghp|gho|ghs|xox[abp]|AKIA)[-_A-Za-z0-9]{12,}/,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/,
  /\b(?:password|passwd|secret|token|api[_-]?key|authorization)\b["']?\s*[:=]\s*\S+/i,
];
const looksLikeSecret = (text: string) =>
  SECRET_PATTERNS.some((pattern) => pattern.test(text)) || containsPassphrase(text);

export const CHECK_IN_OFFER_INVALID = "SONG_CHECK_IN_OFFER_INVALID";
export const CHECK_IN_DENIED = "SONG_CHECK_IN_DENIED";

export const CheckInOfferInputSchema = z.strictObject({
  subject: z
    .string()
    .trim()
    .min(1)
    .max(CHECK_IN_SUBJECT_MAX)
    .describe('What to watch, in a few words the person reads: "Launch brief in Notion".'),
  focus: z
    .string()
    .trim()
    .max(CHECK_IN_FOCUS_MAX)
    .optional()
    .describe("What to look for there, in the person's terms."),
  link: z
    .string()
    .trim()
    .max(LINK_MAX)
    .optional()
    .describe("The page or place, when there is one to link to (http or https)."),
});
export type CheckInOfferInput = z.infer<typeof CheckInOfferInputSchema>;

export interface CheckInOfferResult {
  type: "offered";
  subject: string;
  focus?: string;
  link?: string;
  note: string;
}

const NOTE =
  "Nothing is scheduled. The person sees a card and decides; do not create a schedule or heartbeat for this yourself.";

/** Validates an offer and returns it unchanged in shape. Writes nothing. */
export function offerCheckIn(raw: unknown): CheckInOfferResult {
  const parsed = CheckInOfferInputSchema.safeParse(raw);
  if (!parsed.success) throw new Error(CHECK_IN_OFFER_INVALID);
  const { subject, focus, link } = parsed.data;
  if (looksLikeSecret(subject) || (focus && looksLikeSecret(focus)))
    throw new Error(CHECK_IN_OFFER_INVALID);
  let safeLink: string | undefined;
  if (link) {
    try {
      const url = new URL(link);
      if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password)
        throw new Error(CHECK_IN_OFFER_INVALID);
      if (looksLikeSecret(link) || url.search) throw new Error(CHECK_IN_OFFER_INVALID);
      safeLink = url.origin + url.pathname;
    } catch {
      throw new Error(CHECK_IN_OFFER_INVALID);
    }
  }
  return {
    type: "offered",
    subject,
    ...(focus ? { focus } : {}),
    ...(safeLink ? { link: safeLink } : {}),
    note: NOTE,
  };
}

/** A schedule name an Owner's check-in carries. Matches the app's marker, loosely on purpose. */
const CHECK_IN_NAME = /^\s*check[\s‐-―-]*in\s*(?:\([^)]*\))?\s*[:：]/i;
export const isCheckInScheduleName = (name: unknown): boolean =>
  typeof name === "string" && CHECK_IN_NAME.test(name.normalize("NFKC"));

const SCHEDULE_NAMING_TOOLS = new Set(["create_heartbeat", "create_schedule", "update_schedule"]);

/**
 * An agent never makes a check-in: only the Owner's accept in the app does. Called before every
 * agent tool handler (with the responsibilities dispatch check). It refuses an agent-made schedule
 * that carries the check-in name, so an unaccepted one cannot appear in the Owner's Check-ins.
 * Limit: it reads the name an agent supplies. An agent can still change the prompt or cadence of
 * an Owner's existing check-in through the ordinary schedule tools; those keep their own guards.
 */
export function assertAgentMakesNoCheckIn(
  callerAgentId: string | undefined,
  name: string,
  input: unknown,
) {
  if (!callerAgentId || !SCHEDULE_NAMING_TOOLS.has(name)) return;
  const given = input && typeof input === "object" ? (input as { name?: unknown }).name : undefined;
  if (isCheckInScheduleName(given)) throw new Error(CHECK_IN_DENIED);
}
