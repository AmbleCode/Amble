import { z } from "zod";

/**
 * What an approval card says about the request in front of the person, read by the host and carried
 * in `request.metadata.approvalFacts` (ADR-0452). Every field is a host report, not an agent claim,
 * and each says how the host knows it. Based on Hermes Agent `approval/boundary.py` and the
 * connector approval cards (MIT, Nous Research).
 */
export const APPROVAL_FACTS_KEY = "approvalFacts";

/** `verified`: checked for this call. `configured`: read from settings, not probed. `unknown`: the host has no fact. */
export const ApprovalFactSourceSchema = z.enum(["verified", "configured", "unknown"]);

export const ApprovalRunsOnSchema = z
  .object({
    /** The computer running Amble, a sandbox on it, or another computer that asks its own owner. */
    where: z.enum(["this_computer", "sandbox", "other_computer"]),
    /** This computer's name, or the other computer's id as the agent gave it. */
    computerName: z.string().max(200).optional(),
    source: ApprovalFactSourceSchema,
    files: z
      .object({
        /** `computer`: everything this account can open. `listed`: only `paths`. */
        scope: z.enum(["computer", "listed", "unknown"]),
        /** Container-side folders, each marked read-only when it is. */
        paths: z.array(z.string().max(300)).max(20).optional(),
        source: ApprovalFactSourceSchema,
      })
      .strict()
      .optional(),
    network: z
      .object({
        policy: z.enum(["on", "off", "unknown"]),
        source: ApprovalFactSourceSchema,
      })
      .strict()
      .optional(),
  })
  .strict();

export const ApprovalRecipientSchema = z
  .object({
    /** The argument the value came from, such as `to` or `channel`. */
    field: z.string().max(60),
    /** The address or target itself, with any display name removed. */
    value: z.string().max(320),
    /** The display name that came with it, shown beside the real address. */
    shownAs: z.string().max(200).optional(),
  })
  .strict();

export const ApprovalSharedChatSchema = z
  .object({
    /** Only the owner's own client can allow in a shared chat. Anyone can deny. */
    answerBy: z.literal("owner"),
    /** True when this card still offers an answer that is remembered. */
    always: z.boolean(),
  })
  .strict();

export const ApprovalFactsSchema = z
  .object({
    runsOn: ApprovalRunsOnSchema.optional(),
    recipients: z.array(ApprovalRecipientSchema).max(20).optional(),
    /** The recipients were more than the card lists. */
    recipientsCut: z.boolean().optional(),
    sharedChat: ApprovalSharedChatSchema.optional(),
  })
  .strict();

export type ApprovalFacts = z.infer<typeof ApprovalFactsSchema>;
export type ApprovalRunsOn = z.infer<typeof ApprovalRunsOnSchema>;
export type ApprovalRecipient = z.infer<typeof ApprovalRecipientSchema>;

/** The facts a request carries, or null when it has none or they do not read. */
export function approvalFactsOf(
  metadata: Record<string, unknown> | undefined,
): ApprovalFacts | null {
  const parsed = ApprovalFactsSchema.safeParse(metadata?.[APPROVAL_FACTS_KEY]);
  return parsed.success ? parsed.data : null;
}
