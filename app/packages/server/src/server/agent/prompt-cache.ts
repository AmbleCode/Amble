// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 Hermes Conduit, github.com/kaishi00/hermes-conduit-desktop):
// the prompt cache deadline idea in src/renderer/src/state/promptCache.ts at 400e2399.
// Modified by Amble: providers here report cached input tokens and context usage instead of a gateway
// deadline, so the host derives the deadline from the provider's cache window and last usage event.
import type { AgentUsage } from "./agent-sdk-types.js";

/**
 * How long a provider keeps a prompt cached after the last model request when the
 * prompt is long enough to cache. Anthropic's default ephemeral cache is five minutes;
 * other providers that report cached input tokens are treated the same while no more
 * precise deadline is known. A provider that reports its own deadline wins.
 */
export const PROMPT_CACHE_TTL_SECONDS = 300;

/** Anthropic only writes its prompt cache for prompts at least this long. */
export const PROMPT_CACHE_MIN_PROMPT_TOKENS = 1024;

/**
 * The cache deadline (epoch seconds) after a usage event, given what the agent knew
 * before it. `undefined` means keep whatever the agent knew (a partial usage frame
 * says nothing about the cache). 0 means known cold.
 */
export function resolvePromptCacheWarmUntil(input: {
  provider: string;
  usage: AgentUsage;
  previous?: number;
  nowMs?: number;
}): number | undefined {
  const { provider, usage, previous, nowMs = Date.now() } = input;
  if (typeof usage.promptCacheWarmUntil === "number") {
    return Number.isFinite(usage.promptCacheWarmUntil)
      ? Math.max(0, Math.floor(usage.promptCacheWarmUntil))
      : previous;
  }
  if (typeof usage.cachedInputTokens !== "number" || usage.cachedInputTokens < 0) {
    return previous;
  }
  if (usage.cachedInputTokens > 0) {
    return Math.floor(nowMs / 1000) + PROMPT_CACHE_TTL_SECONDS;
  }
  // Claude writes its prompt cache without reporting a cache read on the first turn.
  // A long enough prompt (context usage over the cache minimum) is therefore warm even
  // when this turn had no cache hit yet.
  if (
    provider === "claude" &&
    (usage.contextWindowUsedTokens ?? 0) >= PROMPT_CACHE_MIN_PROMPT_TOKENS
  ) {
    return Math.floor(nowMs / 1000) + PROMPT_CACHE_TTL_SECONDS;
  }
  return 0;
}

/** The agent's usage after a cache-invalidating change (model switch, compaction, fresh chat). */
export function markPromptCacheCold(usage: AgentUsage | undefined): AgentUsage | undefined {
  return usage ? { ...usage, promptCacheWarmUntil: 0 } : undefined;
}
