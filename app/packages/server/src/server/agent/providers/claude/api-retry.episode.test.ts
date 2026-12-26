// Cases follow hermes-agent tests/agent/test_turn_retry_receipt.py (MIT): an episode is reported
// once, with its attempts, the time waited and how it ended; counts only, never text.
// hermes-conduit: retry receipt cases.
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { describe, expect, it } from "vitest";
import { ClaudeApiRetryLine } from "./api-retry.js";

function retry(attempt: number, delayMs: number): SDKMessage {
  return {
    type: "system",
    subtype: "api_retry",
    attempt,
    max_retries: 3,
    retry_delay_ms: delayMs,
    error_status: 529,
    error: "overloaded SECRET-BODY",
  } as unknown as SDKMessage;
}

function metadataOf(events: ReturnType<ClaudeApiRetryLine["settleFor"]>) {
  const [event] = events;
  if (event?.type !== "timeline" || event.item.type !== "tool_call") throw new Error("no row");
  return event.item.metadata as Record<string, unknown>;
}

describe("Claude retry episodes", () => {
  it("counts every attempt and the seconds waited, and resolves as repaired once", () => {
    const line = new ClaudeApiRetryLine();
    line.observe(retry(1, 2_000), true);
    line.observe(retry(2, 4_000), true);
    const closing = line.observe(
      {
        type: "stream_event",
        parent_tool_use_id: null,
      } as unknown as SDKMessage,
      true,
    );
    expect(metadataOf(closing)).toMatchObject({
      attempts: 2,
      waitedSeconds: 6,
      resolution: "repaired",
    });
    expect(line.settleFor({ type: "turn_completed", provider: "claude" })).toEqual([]);
  });

  it("resolves as exhausted when the turn fails and as stopped when it is canceled", () => {
    const failed = new ClaudeApiRetryLine();
    failed.observe(retry(1, 1_000), true);
    expect(
      metadataOf(
        failed.settleFor({
          type: "turn_failed",
          provider: "claude",
          error: "x",
        }),
      ),
    ).toMatchObject({ attempts: 1, resolution: "exhausted" });

    const stopped = new ClaudeApiRetryLine();
    stopped.observe(retry(1, 5_000), true);
    stopped.observe(retry(2, 5_000), true);
    expect(
      metadataOf(stopped.settleFor({ type: "turn_canceled", provider: "claude" })),
    ).toMatchObject({ attempts: 2, waitedSeconds: 10, resolution: "stopped" });
  });

  it("leaves an open row without a resolution", () => {
    const [event] = new ClaudeApiRetryLine().observe(retry(1, 1_000), true);
    const metadata = (event as { item: { metadata: Record<string, unknown> } }).item.metadata;
    expect(metadata).toMatchObject({ attempts: 1, waitedSeconds: 1 });
    expect(metadata).not.toHaveProperty("resolution");
  });

  it("starts a new episode at one attempt after the previous one closed", () => {
    const line = new ClaudeApiRetryLine();
    line.observe(retry(1, 1_000), true);
    line.settleFor({ type: "turn_completed", provider: "claude" });
    const [reopened] = line.observe(retry(1, 3_000), true);
    expect((reopened as { item: { metadata: unknown } }).item.metadata).toMatchObject({
      attempts: 1,
      waitedSeconds: 3,
    });
  });

  it("keeps only counts in the row metadata, never the provider's error body", () => {
    const line = new ClaudeApiRetryLine();
    line.observe(retry(1, 1_000), true);
    const closing = line.settleFor({
      type: "turn_completed",
      provider: "claude",
    });
    expect(JSON.stringify(metadataOf(closing))).not.toContain("SECRET-BODY");
  });
});
