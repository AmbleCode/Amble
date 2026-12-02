import { describe, expect, test } from "vitest";
import { z } from "zod";
import {
  ModelLendingActivityResponseSchema,
  ModelLendingEligibilitySchema,
  ModelLendingGetResponseSchema,
  ModelLendingSetRequestSchema,
  ModelLendingSettingsSchema,
} from "./model-lending.js";
import { SessionOutboundMessageSchema } from "./messages.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

const legacyReply = {
  type: "remote.models.lending.get.response" as const,
  payload: {
    requestId: "request",
    grant: [{ provider: "old-subscription" }],
    limits: {},
    developers: [{ principalId: "developer", label: "Developer" }],
    migratedGrant: true,
  },
};
const eligibility = {
  provider: "direct-key-work",
  allowed: true,
  reason: "Uses the OpenAI API with a key kept on this computer.",
};

describe("model lending eligibility compatibility", () => {
  test("accepts old hosts without approving their saved grants", () => {
    const parsed = ModelLendingGetResponseSchema.parse(legacyReply);
    expect(parsed.payload.eligibility).toBeUndefined();
    expect(parsed.payload.grant).toEqual(legacyReply.payload.grant);
  });

  test("carries host eligibility through the shared wire schema", () => {
    const response = {
      ...legacyReply,
      payload: { ...legacyReply.payload, eligibility: [eligibility] },
    };
    expect(SessionOutboundMessageSchema.parse(response)).toEqual(response);
    expect(validateWSOutboundMessage({ type: "session", message: response })).toMatchObject({
      success: true,
      data: { type: "session", message: response },
    });
  });

  test("older clients strip optional eligibility and retain their original reply", () => {
    const oldSchema = z.object({
      type: z.literal("remote.models.lending.get.response"),
      payload: z.object({
        requestId: z.string().min(1).max(500),
        ...ModelLendingSettingsSchema.shape,
        developers: z.array(z.object({ principalId: z.string(), label: z.string() })),
        migratedGrant: z.boolean().optional(),
      }),
    });
    expect(
      oldSchema.parse({
        ...legacyReply,
        payload: { ...legacyReply.payload, eligibility: [eligibility] },
      }),
    ).toEqual(legacyReply);
  });

  test("carries the saved key name through lending activity without client setup", () => {
    expect(
      ModelLendingGetResponseSchema.parse({
        ...legacyReply,
        payload: {
          ...legacyReply.payload,
          eligibility: [eligibility],
          eligibilityLabels: { "direct-key-work": "Work key" },
        },
      }).payload.eligibilityLabels?.["direct-key-work"],
    ).toBe("Work key");
    expect(
      ModelLendingActivityResponseSchema.parse({
        type: "remote.models.lending.activity.response",
        payload: {
          requestId: "request",
          active: [
            {
              requestId: "source-request",
              principalId: "owner",
              principalLabel: "MacBook",
              provider: "direct-key-work",
              providerLabel: "Work key",
              model: "opencode-go/deepseek-v4.1-flash",
              startedAt: "2026-10-26T16:00:00.000Z",
            },
          ],
          history: [],
        },
      }).payload.active[0]?.providerLabel,
    ).toBe("Work key");
  });

  test("bounds metadata and rejects credentials or incomplete eligibility", () => {
    for (const entry of [
      { ...eligibility, apiKey: "secret" },
      { ...eligibility, label: "unknown to the strict entry schema" },
      { ...eligibility, allowed: undefined },
      { ...eligibility, reason: "x".repeat(501) },
      { ...eligibility, provider: "" },
    ]) {
      expect(ModelLendingEligibilitySchema.safeParse(entry).success).toBe(false);
    }
    expect(
      ModelLendingGetResponseSchema.safeParse({
        ...legacyReply,
        payload: { ...legacyReply.payload, eligibility: Array(257).fill(eligibility) },
      }).success,
    ).toBe(false);
  });

  test("clients cannot supply eligibility approval with a grant", () => {
    expect(
      ModelLendingSetRequestSchema.safeParse({
        type: "remote.models.lending.set.request",
        requestId: "request",
        grant: [{ provider: "subscription" }],
        limits: {},
        eligibility: [{ ...eligibility, provider: "subscription" }],
      }).success,
    ).toBe(false);
  });
});
