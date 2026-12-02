import { describe, expect, test, vi } from "vitest";
import { LocalModelRecommendationService } from "./recommendation-service.js";

const GIB = 1024 ** 3;

function savedProfile(modelId: string) {
  return {
    extends: "opencode",
    params: {
      localModel: {
        connection: { address: "http://localhost:11434" },
        model: {
          key: "local",
          modelId,
          displayName: modelId,
          provider: "ollama",
          baseUrl: "http://localhost:11434/v1",
          location: "computer",
          capabilities: { text: true },
          status: "ready",
        },
      },
    },
  };
}

function service(options?: {
  now?: () => number;
  ttlMs?: number;
  totalmem?: () => number;
  providers?: Record<string, unknown>;
}) {
  const totalmem = options?.totalmem ?? vi.fn(() => 32 * GIB);
  const instance = new LocalModelRecommendationService({
    store: { get: () => ({ providers: options?.providers ?? {} }) },
    hardwareEnvironment: {
      platform: "linux",
      arch: "x64",
      cpus: () => [{ model: "Test CPU" }],
      totalmem,
      freemem: () => 16 * GIB,
    },
    now: options?.now ?? (() => 1_000_000),
    ttlMs: options?.ttlMs ?? 5000,
  });
  return { instance, totalmem };
}

describe("LocalModelRecommendationService", () => {
  test("serves a cached result inside the TTL", () => {
    let now = 1_000_000;
    const { instance, totalmem } = service({ now: () => now });
    const first = instance.get();
    now += 1000;
    const second = instance.get();
    expect(second).toBe(first);
    expect(totalmem).toHaveBeenCalledTimes(1);
  });

  test("recomputes once the TTL expires", () => {
    let now = 1_000_000;
    const { instance, totalmem } = service({ now: () => now, ttlMs: 5000 });
    instance.get();
    now += 6000;
    instance.get();
    expect(totalmem).toHaveBeenCalledTimes(2);
  });

  test("force refresh bypasses the cache", () => {
    const { instance, totalmem } = service();
    instance.get();
    instance.get(true);
    expect(totalmem).toHaveBeenCalledTimes(2);
  });

  test("reports an expiry derived from the TTL", () => {
    const { instance } = service({ now: () => 1_000_000, ttlMs: 5000 });
    const result = instance.get();
    expect(Date.parse(result.expiresAt) - Date.parse(result.generatedAt)).toBe(5000);
  });

  test("marks an approved artifact already installed from saved local profiles", () => {
    const { instance } = service({
      providers: { "local-abc": savedProfile("granite4.2:3b-q4_K_M") },
    });
    const result = instance.get();
    const threeB = result.recommendations.find(
      (fit) => fit.model.tier === "3B" && fit.model.quantization === "Q4",
    );
    expect(threeB?.installedModelId).toBe("granite4.2:3b-q4_K_M");
  });
});
