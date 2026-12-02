import { describe, expect, it, vi } from "vitest";
import type { LocalModelRecommendationResult } from "@getpaseo/protocol/local-model-recommendation";
import { createModelRecommendationModel, recommendationRefreshDelay } from "./model";

const result: LocalModelRecommendationResult = {
  generatedAt: "2026-09-20T00:00:00.000Z",
  expiresAt: "2026-09-20T00:05:00.000Z",
  hardware: {
    platform: "darwin",
    arch: "arm64",
    cpuCount: 10,
    totalMemoryBytes: 32 * 1024 ** 3,
    freeMemoryBytes: 16 * 1024 ** 3,
    accelerator: "apple-silicon",
    unifiedMemory: true,
  },
  budget: {
    totalMemoryBytes: 32 * 1024 ** 3,
    freeMemoryBytes: 16 * 1024 ** 3,
    budgetBytes: 8 * 1024 ** 3,
    limitedBy: "total",
    totalShare: 0.25,
    freeShare: 0.6,
  },
  recommendations: [],
  fallback: "remote",
  catalogVersion: "granite-4.2-2026-09",
  provisional: true,
};

describe("model recommendation app controller", () => {
  it("loads a recommendation on start", async () => {
    const recommendLocalModel = vi.fn().mockResolvedValue(result);
    const model = createModelRecommendationModel({ recommendLocalModel });
    await model.start();
    expect(recommendLocalModel).toHaveBeenCalledWith({});
    expect(model.getSnapshot()).toMatchObject({ phase: "ready", result });
  });

  it("forces a refresh when asked", async () => {
    const recommendLocalModel = vi.fn().mockResolvedValue(result);
    const model = createModelRecommendationModel({ recommendLocalModel });
    await model.refresh();
    expect(recommendLocalModel).toHaveBeenCalledWith({ refresh: true });
  });

  it("reports an error when the client is unavailable", async () => {
    const model = createModelRecommendationModel({});
    await model.start();
    expect(model.getSnapshot().phase).toBe("error");
    expect(model.getSnapshot().diagnostic?.code).toBe(
      "LOCAL_MODEL_RECOMMENDATION_HOST_UNAVAILABLE",
    );
  });

  it("reports an error when the client rejects", async () => {
    const model = createModelRecommendationModel({
      recommendLocalModel: vi.fn().mockRejectedValue(new Error("offline")),
    });
    await model.start();
    expect(model.getSnapshot().phase).toBe("error");
  });

  it("schedules a refresh from a ready expiry", () => {
    const now = Date.parse("2026-09-20T00:00:00.000Z");
    expect(recommendationRefreshDelay("ready", result.expiresAt, now)).toBe(5 * 60 * 1000);
  });

  it("never auto-retries a diagnostic result or an invalid expiry", () => {
    expect(recommendationRefreshDelay("error", result.expiresAt, 0)).toBeUndefined();
    expect(recommendationRefreshDelay("loading", result.expiresAt, 0)).toBeUndefined();
    expect(recommendationRefreshDelay("ready", undefined, 0)).toBeUndefined();
    expect(recommendationRefreshDelay("ready", "not-a-date", 0)).toBeUndefined();
    expect(
      recommendationRefreshDelay("ready", result.expiresAt, Date.parse(result.expiresAt) + 1),
    ).toBe(0);
  });

  it("ignores a stale response after a newer request", async () => {
    let resolveFirst!: (value: LocalModelRecommendationResult) => void;
    const first = new Promise<LocalModelRecommendationResult>((resolve) => {
      resolveFirst = resolve;
    });
    const recommendLocalModel = vi.fn().mockReturnValueOnce(first).mockResolvedValueOnce(result);
    const model = createModelRecommendationModel({ recommendLocalModel });
    const pending = model.start();
    await model.refresh();
    resolveFirst({ ...result, catalogVersion: "stale" });
    await pending;
    expect(model.getSnapshot().result?.catalogVersion).toBe("granite-4.2-2026-09");
  });
});
