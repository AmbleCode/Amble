import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { describe, expect, it } from "vitest";
import { ClaudeApiRetryLine } from "./api-retry.js";

function retry(attempt: number, status: number | null = 529): SDKMessage {
  return {
    type: "system",
    subtype: "api_retry",
    attempt,
    max_retries: 10,
    retry_delay_ms: 1000,
    error_status: status,
    error: status === 429 ? "rate_limit" : "overloaded",
    uuid: "00000000-0000-0000-0000-000000000001",
    session_id: "s1",
  } as SDKMessage;
}

function output(
  type: "stream_event" | "assistant",
  extra: { parent_tool_use_id?: string | null; error?: string } = {},
): SDKMessage {
  return { type, parent_tool_use_id: null, ...extra } as unknown as SDKMessage;
}

function started() {
  const line = new ClaudeApiRetryLine();
  const [event] = line.observe(retry(1), true);
  if (event?.type !== "timeline" || event.item.type !== "tool_call") throw new Error("no row");
  return { line, item: event.item };
}

describe("ClaudeApiRetryLine", () => {
  it("shows a running line with the attempt and the cause", () => {
    expect(started().item).toMatchObject({
      name: "claude_retry",
      status: "running",
      detail: {
        type: "plain_text",
        label: "Retrying in 1s (attempt 1/10)",
        text: "529 overloaded",
      },
      metadata: { synthetic: true, source: "claude_api_retry", attempt: 1, maxRetries: 10 },
    });
  });

  it("updates the same line on the next attempt, including a rate limit", () => {
    const { line, item } = started();
    expect(line.observe(retry(2, 429), true)).toMatchObject([
      {
        item: {
          callId: item.callId,
          status: "running",
          detail: { label: "Rate limited, retrying in 1s (attempt 2/10)", text: "429 rate_limit" },
        },
      },
    ]);
  });

  it("names a connection error without a status code", () => {
    expect(new ClaudeApiRetryLine().observe(retry(1, null), true)).toMatchObject([
      { item: { detail: { text: "overloaded" } } },
    ]);
  });

  it.each(["stream_event", "assistant"] as const)("clears on success (%s)", (type) => {
    const { line, item } = started();
    expect(line.observe(output(type), true)).toMatchObject([
      { item: { callId: item.callId, status: "completed", detail: { label: "Reconnected" } } },
    ]);
    expect(line.observe(output(type), true)).toEqual([]);
  });

  it("stays up for subagent output and for Claude's own error message", () => {
    const { line } = started();
    expect(line.observe(output("assistant", { parent_tool_use_id: "toolu_1" }), true)).toEqual([]);
    expect(line.observe(output("stream_event", { parent_tool_use_id: "toolu_1" }), true)).toEqual(
      [],
    );
    expect(line.observe(output("assistant", { error: "overloaded" }), true)).toEqual([]);
  });

  it("clears on a completed turn", () => {
    const { line } = started();
    expect(line.settleFor({ type: "turn_completed", provider: "claude" })).toMatchObject([
      { item: { status: "completed" } },
    ]);
  });

  it("clears on failure with the failure text", () => {
    const { line } = started();
    expect(
      line.settleFor({ type: "turn_failed", provider: "claude", error: "API Error: 529" }),
    ).toMatchObject([{ item: { status: "failed", error: "API Error: 529" } }]);
  });

  it("clears on Stop", () => {
    const { line } = started();
    expect(
      line.settleFor({ type: "turn_canceled", provider: "claude", reason: "Interrupted" }),
    ).toMatchObject([{ item: { status: "canceled" } }]);
    expect(
      line.settleFor({ type: "turn_canceled", provider: "claude", reason: "Interrupted" }),
    ).toEqual([]);
  });

  it("does nothing outside a turn or without a retry", () => {
    const line = new ClaudeApiRetryLine();
    expect(line.observe(retry(1), false)).toEqual([]);
    expect(line.observe(output("assistant"), true)).toEqual([]);
    expect(line.settleFor({ type: "turn_completed", provider: "claude" })).toEqual([]);
  });
});
