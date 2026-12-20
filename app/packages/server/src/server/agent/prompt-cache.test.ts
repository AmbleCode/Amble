import { describe, expect, it } from "vitest";
import {
  PROMPT_CACHE_TTL_SECONDS,
  markPromptCacheCold,
  resolvePromptCacheWarmUntil,
} from "./prompt-cache.js";

const nowMs = 1_700_000_000_000;

describe("prompt cache deadlines", () => {
  it("takes a provider's own deadline when it sends one", () => {
    expect(
      resolvePromptCacheWarmUntil({
        provider: "claude",
        usage: { promptCacheWarmUntil: 1_700_000_300.9 },
        nowMs,
      }),
    ).toBe(1_700_000_300);
    expect(
      resolvePromptCacheWarmUntil({
        provider: "claude",
        usage: { promptCacheWarmUntil: 0 },
        nowMs,
      }),
    ).toBe(0);
  });

  it("is warm for one cache window after cached input is reported", () => {
    expect(
      resolvePromptCacheWarmUntil({
        provider: "codex",
        usage: { cachedInputTokens: 500 },
        nowMs,
      }),
    ).toBe(1_700_000_000 + PROMPT_CACHE_TTL_SECONDS);
  });

  it("treats a long Claude prompt as warm on its first cached write, and a short one as cold", () => {
    expect(
      resolvePromptCacheWarmUntil({
        provider: "claude",
        usage: { cachedInputTokens: 0, contextWindowUsedTokens: 4_000 },
        nowMs,
      }),
    ).toBe(1_700_000_000 + PROMPT_CACHE_TTL_SECONDS);
    expect(
      resolvePromptCacheWarmUntil({
        provider: "claude",
        usage: { cachedInputTokens: 0, contextWindowUsedTokens: 300 },
        nowMs,
      }),
    ).toBe(0);
  });

  it("leaves the previous deadline alone for a partial usage frame", () => {
    expect(
      resolvePromptCacheWarmUntil({
        provider: "claude",
        usage: { contextWindowUsedTokens: 175 },
        previous: 1_700_000_200,
        nowMs,
      }),
    ).toBe(1_700_000_200);
  });

  it("clears the deadline when the cache is known cold", () => {
    expect(
      resolvePromptCacheWarmUntil({
        provider: "opencode",
        usage: { cachedInputTokens: 0 },
        previous: 1_700_000_200,
        nowMs,
      }),
    ).toBe(0);
  });

  it("marks usage cold after a model switch", () => {
    expect(markPromptCacheCold({ inputTokens: 1, promptCacheWarmUntil: 1_700_000_300 })).toEqual({
      inputTokens: 1,
      promptCacheWarmUntil: 0,
    });
    expect(markPromptCacheCold(undefined)).toBeUndefined();
  });
});
