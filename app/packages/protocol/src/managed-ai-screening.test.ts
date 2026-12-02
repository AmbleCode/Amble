import { expect, test } from "vitest";
import {
  MANAGED_AI_SCREENING_POLICY,
  ManagedAiScreeningConsentRequestSchema,
} from "./managed-ai-screening.js";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";

test.each([undefined, false, true])(
  "server info retains optional screening operation support=%s",
  (support) => {
    const message = {
      type: "status",
      payload: {
        status: "server_info",
        serverId: "fixture",
        // oxlint-disable-next-line unicorn/no-useless-spread -- restored verbatim from the Amble suite
        features: { ...(support === undefined ? {} : { managedAiScreeningConsent: support }) },
      },
    };
    const parsed = SessionOutboundMessageSchema.parse(message);
    expect(parsed).toEqual(message);
    expect(JSON.stringify(parsed)).not.toContain("accepted");
  },
);

test("self-consent carries policy and decision, never caller or billing authority", () => {
  const message = {
    type: "managed.ai.screening.consent.request",
    requestId: "fixture",
    action: "accept",
    policyVersion: MANAGED_AI_SCREENING_POLICY,
  };
  expect(SessionInboundMessageSchema.safeParse(message).success).toBe(true);
  expect(
    ManagedAiScreeningConsentRequestSchema.safeParse({ ...message, policyVersion: "old" }).success,
  ).toBe(false);
  for (const field of [
    "principalId",
    "clientId",
    "billingSubject",
    "installationFingerprint",
    "hostId",
  ])
    expect(
      ManagedAiScreeningConsentRequestSchema.safeParse({ ...message, [field]: "forged" }).success,
    ).toBe(false);
  expect(
    SessionOutboundMessageSchema.safeParse({
      type: "managed.ai.screening.consent.response",
      payload: {
        requestId: "fixture",
        state: { policyVersion: MANAGED_AI_SCREENING_POLICY, accepted: false },
        error: null,
      },
    }).success,
  ).toBe(true);
});
