import { describe, expect, test } from "vitest";
import {
  LocalModelRecommendationRequestSchema,
  LocalModelRecommendationResponseSchema,
} from "./local-model-recommendation.js";

const payload = {
  requestId: "r1",
  generatedAt: "2026-09-20T00:00:00.000Z",
  expiresAt: "2026-09-20T00:05:00.000Z",
  hardware: {
    platform: "darwin",
    arch: "arm64",
    cpuCount: 10,
    cpuModel: "Apple M3",
    totalMemoryBytes: 32 * 1024 ** 3,
    freeMemoryBytes: 16 * 1024 ** 3,
    accelerator: "apple-silicon" as const,
    unifiedMemory: true,
  },
  budget: {
    totalMemoryBytes: 32 * 1024 ** 3,
    freeMemoryBytes: 16 * 1024 ** 3,
    budgetBytes: 8 * 1024 ** 3,
    limitedBy: "total" as const,
    totalShare: 0.25,
    freeShare: 0.6,
  },
  recommendations: [],
  fallback: "remote" as const,
  catalogVersion: "granite-4.2-2026-09",
  provisional: true,
};

describe("local model recommendation protocol", () => {
  test("accepts a request with and without a refresh flag", () => {
    expect(
      LocalModelRecommendationRequestSchema.parse({
        type: "localmodel.recommendation.request",
        requestId: "r1",
      }),
    ).toMatchObject({ requestId: "r1" });
    expect(
      LocalModelRecommendationRequestSchema.parse({
        type: "localmodel.recommendation.request",
        requestId: "r2",
        refresh: true,
      }),
    ).toMatchObject({ refresh: true });
  });

  test("accepts a remote fallback with a configured provider", () => {
    const parsed = LocalModelRecommendationResponseSchema.parse({
      type: "localmodel.recommendation.response",
      payload: {
        ...payload,
        remoteSuggestion: { providerId: "amble-ai", label: "Amble AI", kind: "managed" },
      },
    });
    expect(parsed.payload.remoteSuggestion?.providerId).toBe("amble-ai");
  });

  test("accepts a fit with a matched installed model", () => {
    const parsed = LocalModelRecommendationResponseSchema.parse({
      type: "localmodel.recommendation.response",
      payload: {
        ...payload,
        fallback: "local",
        recommendations: [
          {
            model: {
              id: "granite-4.2-3b-q4",
              family: "IBM Granite 4.2",
              tier: "3B",
              quantization: "Q4",
              qualityRank: 34,
              artifactBytes: 2.2 * 1024 ** 3,
              estimatedWorkingSetBytes: 3 * 1024 ** 3,
              contextLength: 131072,
              capabilities: { text: true },
            },
            headroomBytes: 5 * 1024 ** 3,
            reason: "Fits your budget.",
            installedModelId: "granite4.2:3b-q4_K_M",
          },
        ],
      },
    });
    expect(parsed.payload.recommendations[0]?.installedModelId).toBe("granite4.2:3b-q4_K_M");
  });

  test("rejects an unknown fallback and strips unexpected fields", () => {
    expect(
      LocalModelRecommendationResponseSchema.safeParse({
        type: "localmodel.recommendation.response",
        payload: { ...payload, fallback: "maybe" },
      }).success,
    ).toBe(false);
    const parsed = LocalModelRecommendationResponseSchema.parse({
      type: "localmodel.recommendation.response",
      payload: { ...payload, apiKey: "secret" },
    });
    expect(parsed.payload).not.toHaveProperty("apiKey");
  });
});
