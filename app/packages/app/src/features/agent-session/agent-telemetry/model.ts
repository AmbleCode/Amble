import type { StreamItem } from "@/types/stream";

/** Rough English/code average; providers do not report a live token count for every stream. */
export const APPROX_CHARS_PER_TOKEN = 3.6;

const MIN_ELAPSED_MS = 1000;

export interface AgentThroughputInput {
  /** Start of the current or last observed turn. */
  startedAt: Date | null;
  /** End of a finished turn; omit or pass null for an open turn. */
  endedAt?: number | null;
  /** The agent's current stream tail. */
  items: readonly StreamItem[];
  now: number;
}

/**
 * Estimates output tokens per second from the assistant and reasoning text
 * streamed during the current or last turn. This is a turn-average estimate,
 * not a provider-reported decode rate: it includes tool and prefill waits, and
 * it is unavailable before text starts streaming.
 */
export function estimateAgentThroughput(input: AgentThroughputInput): number | null {
  const startedAtMs = input.startedAt?.getTime();
  if (typeof startedAtMs !== "number" || !Number.isFinite(startedAtMs)) return null;
  const endMs = input.endedAt ?? input.now;
  const elapsedMs = endMs - startedAtMs;
  if (elapsedMs < MIN_ELAPSED_MS) return null;

  let characters = 0;
  for (const item of input.items) {
    if (item.timestamp.getTime() < startedAtMs) continue;
    if (item.kind === "assistant_message" || item.kind === "thought") {
      characters += item.text.length;
    }
  }
  if (characters <= 0) return null;

  const tokens = characters / APPROX_CHARS_PER_TOKEN;
  const rate = tokens / (elapsedMs / 1000);
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

/** Marks the estimate with a tilde so an approximated rate never reads as provider telemetry. */
export function formatAgentThroughput(rate: number | null): string | null {
  if (rate === null || !Number.isFinite(rate) || rate <= 0) return null;
  return `~${Math.max(1, Math.round(rate))} tok/s`;
}
