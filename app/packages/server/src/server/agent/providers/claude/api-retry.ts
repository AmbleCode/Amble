// Amble: Claude Code reports each API retry as a `system` message with subtype `api_retry`.
// One status line per retry run, the same synthetic row Codex shows while it reconnects. When it
// shows, what it says and when it clears follow Hermes Conduit's provider wait line
// (hermes-conduit-desktop src/renderer/src/state/transcript.ts, MIT).
import { randomUUID } from "node:crypto";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import type { AgentStreamEvent, ToolCallTimelineItem } from "../../agent-sdk-types.js";
import { addAttempt, episodeMetadata, type RetryEpisodeCounts } from "../retry-episode.js";

type Outcome =
  | { status: "running" | "completed" | "canceled" }
  | { status: "failed"; error: string };

interface Retry {
  callId: string;
  attempt: number;
  maxRetries: number;
  delaySeconds: number;
  status: number | null;
  error: string;
  counts: RetryEpisodeCounts;
}

function isRateLimited(retry: Retry): boolean {
  return retry.status === 429 || retry.error === "rate_limit";
}

function retryLabel(retry: Retry): string {
  const wait = `in ${retry.delaySeconds}s (attempt ${retry.attempt}/${retry.maxRetries})`;
  return isRateLimited(retry) ? `Rate limited, retrying ${wait}` : `Retrying ${wait}`;
}

function toItem(retry: Retry, outcome: Outcome): ToolCallTimelineItem {
  const cause = retry.status === null ? retry.error : `${retry.status} ${retry.error}`;
  const base = {
    type: "tool_call" as const,
    callId: retry.callId,
    name: "claude_retry",
    detail: {
      type: "plain_text" as const,
      label: outcome.status === "completed" ? "Reconnected" : retryLabel(retry),
      text: cause,
      icon: "sparkles" as const,
    },
    metadata: {
      synthetic: true,
      source: "claude_api_retry",
      attempt: retry.attempt,
      maxRetries: retry.maxRetries,
      delaySeconds: retry.delaySeconds,
      rateLimited: isRateLimited(retry),
      ...episodeMetadata(retry.counts, outcome.status),
    },
  };
  if (outcome.status === "failed") return { ...base, status: "failed", error: outcome.error };
  return { ...base, status: outcome.status, error: null };
}

function row(item: ToolCallTimelineItem): AgentStreamEvent {
  return { type: "timeline", provider: "claude", item };
}

/** True for main-session output that proves the retried request got an answer. */
function answered(message: SDKMessage): boolean {
  if (message.type === "stream_event") return message.parent_tool_use_id === null;
  return message.type === "assistant" && message.parent_tool_use_id === null && !message.error;
}

export class ClaudeApiRetryLine {
  private active: Retry | null = null;

  /** Events to emit ahead of whatever `message` itself produces. */
  observe(message: SDKMessage, turnRunning: boolean): AgentStreamEvent[] {
    if (message.type === "system" && message.subtype === "api_retry") {
      if (!turnRunning) return [];
      this.active = {
        callId: this.active?.callId ?? `claude-retry:${randomUUID()}`,
        attempt: message.attempt,
        maxRetries: message.max_retries,
        delaySeconds: Math.max(1, Math.round(message.retry_delay_ms / 1000)),
        status: message.error_status,
        error: message.error,
        counts: addAttempt(
          this.active?.counts,
          Math.max(1, Math.round(message.retry_delay_ms / 1000)),
        ),
      };
      return [row(toItem(this.active, { status: "running" }))];
    }
    return this.active && answered(message) ? this.settle({ status: "completed" }) : [];
  }

  /** Events that close the line when `event` ends the turn. */
  settleFor(event: AgentStreamEvent): AgentStreamEvent[] {
    if (!this.active) return [];
    if (event.type === "turn_completed") return this.settle({ status: "completed" });
    if (event.type === "turn_failed") return this.settle({ status: "failed", error: event.error });
    if (event.type === "turn_canceled") return this.settle({ status: "canceled" });
    return [];
  }

  private settle(outcome: Outcome): AgentStreamEvent[] {
    const retry = this.active;
    if (!retry) return [];
    this.active = null;
    return [row(toItem(retry, outcome))];
  }
}
