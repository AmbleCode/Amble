import { describe, expect, test } from "vitest";
import type { LocalModelHardware } from "@getpaseo/protocol/local-model-recommendation";
import { computeLocalModelMemoryBudget, readLocalModelHardware } from "./hardware.js";
import {
  configuredRemoteProviders,
  matchInstalledModel,
  recommendLocalModels,
} from "./recommendation.js";
import { APPROVED_LOCAL_MODELS } from "./approved-models.js";

const GIB = 1024 ** 3;

function hardware(overrides: Partial<LocalModelHardware> = {}): LocalModelHardware {
  return {
    platform: "darwin",
    arch: "arm64",
    cpuCount: 10,
    totalMemoryBytes: 32 * GIB,
    freeMemoryBytes: 16 * GIB,
    accelerator: "apple-silicon",
    unifiedMemory: true,
    ...overrides,
  };
}

describe("readLocalModelHardware", () => {
  test("reads total and free memory and clamps free to total", () => {
    const snapshot = readLocalModelHardware({
      platform: "linux",
      arch: "x64",
      cpus: () => [{ model: "Test CPU" }],
      totalmem: () => 8 * GIB,
      freemem: () => 100 * GIB,
    });
    expect(snapshot.totalMemoryBytes).toBe(8 * GIB);
    expect(snapshot.freeMemoryBytes).toBe(8 * GIB);
    expect(snapshot.cpuCount).toBe(1);
    expect(snapshot.cpuModel).toBe("Test CPU");
    expect(snapshot.accelerator).toBe("unknown");
    expect(snapshot.unifiedMemory).toBe(false);
  });

  test("treats Apple Silicon as unified memory", () => {
    const snapshot = readLocalModelHardware({
      platform: "darwin",
      arch: "arm64",
      cpus: () => [{ model: "Apple M3" }],
      totalmem: () => 16 * GIB,
      freemem: () => 8 * GIB,
    });
    expect(snapshot.accelerator).toBe("apple-silicon");
    expect(snapshot.unifiedMemory).toBe(true);
  });
});

describe("computeLocalModelMemoryBudget", () => {
  test("uses the lesser of 25% total and 60% free, reporting the binding share", () => {
    const budget = computeLocalModelMemoryBudget(hardware());
    expect(budget.budgetBytes).toBe(Math.floor(32 * GIB * 0.25));
    expect(budget.limitedBy).toBe("total");
  });

  test("is limited by free memory when little is available", () => {
    const budget = computeLocalModelMemoryBudget(hardware({ freeMemoryBytes: 4 * GIB }));
    expect(budget.budgetBytes).toBe(Math.floor(4 * GIB * 0.6));
    expect(budget.limitedBy).toBe("free");
  });
});

describe("recommendLocalModels", () => {
  const generatedAt = "2026-09-20T00:00:00.000Z";
  const expiresAt = "2026-09-20T00:05:00.000Z";

  test("recommends the highest-quality approved artifact that fits", () => {
    const result = recommendLocalModels({ hardware: hardware(), generatedAt, expiresAt });
    expect(result.fallback).toBe("local");
    expect(result.recommendations[0]?.model.id).toBe("granite-4.2-8b-q4");
    expect(result.recommendations[0]?.headroomBytes).toBeGreaterThanOrEqual(0);
    expect(result.recommendations.every((fit) => fit.headroomBytes >= 0)).toBe(true);
    expect(result.provisional).toBe(true);
    expect(result.catalogVersion).toBeTruthy();
  });

  test("orders fits by descending quality and never recommends one that does not fit", () => {
    const result = recommendLocalModels({ hardware: hardware(), generatedAt, expiresAt });
    const ranks = result.recommendations.map((fit) => fit.model.qualityRank);
    expect(ranks).toEqual([...ranks].sort((a, b) => b - a));
    expect(
      result.recommendations.every(
        (fit) => fit.model.estimatedWorkingSetBytes <= result.budget.budgetBytes,
      ),
    ).toBe(true);
  });

  test("falls back to remote when no approved artifact fits", () => {
    const result = recommendLocalModels({
      hardware: hardware({ totalMemoryBytes: 2 * GIB, freeMemoryBytes: 2 * GIB }),
      generatedAt,
      expiresAt,
    });
    expect(result.recommendations).toEqual([]);
    expect(result.fallback).toBe("remote");
  });

  test("names a configured remote provider in the fallback", () => {
    const result = recommendLocalModels({
      hardware: hardware({ totalMemoryBytes: 2 * GIB, freeMemoryBytes: 2 * GIB }),
      remoteProviders: [{ providerId: "amble-ai", label: "Amble AI", kind: "managed" }],
      generatedAt,
      expiresAt,
    });
    expect(result.fallback).toBe("remote");
    expect(result.remoteSuggestion).toEqual({
      providerId: "amble-ai",
      label: "Amble AI",
      kind: "managed",
    });
  });

  test("does not report a remote suggestion when local models fit", () => {
    const result = recommendLocalModels({
      hardware: hardware(),
      remoteProviders: [{ providerId: "amble-ai", label: "Amble AI", kind: "managed" }],
      generatedAt,
      expiresAt,
    });
    expect(result.remoteSuggestion).toBeUndefined();
  });
});

describe("matchInstalledModel", () => {
  const artifact = APPROVED_LOCAL_MODELS.find((model) => model.id === "granite-4.2-3b-q4")!;

  test("matches a saved model that names the family, tier and quantization", () => {
    expect(
      matchInstalledModel(artifact, [
        { modelId: "granite4.2:3b-q4_K_M" },
        { modelId: "llama3.2:3b" },
      ]),
    ).toBe("granite4.2:3b-q4_K_M");
  });

  test("does not match a different tier or quantization", () => {
    expect(matchInstalledModel(artifact, [{ modelId: "granite4.2:8b-q4" }])).toBeUndefined();
    expect(matchInstalledModel(artifact, [{ modelId: "granite4.2:3b-q2" }])).toBeUndefined();
    expect(matchInstalledModel(artifact, [{ modelId: "granite4.2:3b" }])).toBeUndefined();
  });

  test("marks the matching fit and leaves the others unmarked", () => {
    const result = recommendLocalModels({
      hardware: hardware(),
      installedModels: [{ modelId: "granite4.2:3b-q4_K_M" }],
      generatedAt: "2026-09-20T00:00:00.000Z",
      expiresAt: "2026-09-20T00:05:00.000Z",
    });
    const top = result.recommendations[0];
    const threeB = result.recommendations.find(
      (fit) => fit.model.tier === "3B" && fit.model.quantization === "Q4",
    );
    expect(threeB?.installedModelId).toBe("granite4.2:3b-q4_K_M");
    expect(top?.installedModelId).toBeUndefined();
  });
});

describe("configuredRemoteProviders", () => {
  test("reports bound remote providers and ignores disabled or unbound ones", () => {
    const suggestions = configuredRemoteProviders({
      // COMPAT(ambleAiRemoved): the hosted managed provider was removed 2026-11-17.
      "remote-managed": { label: "Amble managed", enabled: true },
      "remote-laptop": {
        extends: "remote",
        label: "Laptop",
        remoteModel: { provider: "remote-laptop", model: "qwen" },
      },
      "remote-disabled": {
        extends: "remote",
        enabled: false,
        remoteModels: [{ provider: "x", model: "y" }],
      },
      "local-abc": { extends: "opencode", enabled: true },
    });
    expect(suggestions).toEqual([
      { providerId: "remote-laptop", label: "Laptop", kind: "remote-model" },
    ]);
  });

  test("returns nothing when no remote provider is configured", () => {
    expect(configuredRemoteProviders({ "local-abc": { extends: "opencode" } })).toEqual([]);
  });
});
