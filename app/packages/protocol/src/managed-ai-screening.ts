import { z } from "zod";

// COMPAT(ambleAiRemoved): managed AI screening was removed 2026-11-17. These schemas stay accepted
// but inert so older apps and hosts still parse the consent messages. Remove after 2027-06-30.

import {
  MANAGED_AI_SCREENING_POLICIES,
  MANAGED_AI_SCREENING_POLICY_EMIT,
} from "./amble-wire-names.js";

/** COMPAT(ambleWireNames): emitted in the v0.1.11 spelling; both spellings are accepted. */
export const MANAGED_AI_SCREENING_POLICY = MANAGED_AI_SCREENING_POLICY_EMIT;
export const ManagedAiScreeningConsentStateSchema = z
  .object({
    policyVersion: z.enum(MANAGED_AI_SCREENING_POLICIES),
    accepted: z.boolean(),
  })
  .strict();

/** Self-consent only: identity, billing subject and installation keys are host-owned. */
export const ManagedAiScreeningConsentRequestSchema = z
  .object({
    type: z.literal("managed.ai.screening.consent.request"),
    requestId: z.string().min(1).max(256),
    action: z.enum(["get", "accept", "revoke"]),
    policyVersion: z.enum(MANAGED_AI_SCREENING_POLICIES),
  })
  .strict();

export const ManagedAiScreeningConsentResponseSchema = z
  .object({
    type: z.literal("managed.ai.screening.consent.response"),
    payload: z
      .object({
        requestId: z.string().min(1).max(256),
        state: ManagedAiScreeningConsentStateSchema.nullable(),
        error: z.string().max(1000).nullable(),
      })
      .strict(),
  })
  .strict();

export type ManagedAiScreeningConsentState = z.infer<typeof ManagedAiScreeningConsentStateSchema>;
