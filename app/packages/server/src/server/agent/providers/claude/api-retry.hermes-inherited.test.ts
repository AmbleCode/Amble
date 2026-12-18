// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// test/transcript.test.ts ("provider wait lines (issue 1353)") at 400e2399.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: the same cases against Claude Code's api_retry messages and Amble's status row.
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { describe, expect, it } from "vitest";
import { ClaudeApiRetryLine } from "./api-retry.js";

function message(value: Record<string, unknown>): SDKMessage {
  return value as unknown as SDKMessage;
}

const wait = message({
  type: "system",
  subtype: "api_retry",
  attempt: 2,
  max_retries: 3,
  retry_delay_ms: 60_000,
  error_status: 429,
  error: "rate_limit",
});

function waiting(): ClaudeApiRetryLine {
  const line = new ClaudeApiRetryLine();
  line.observe(wait, true);
  return line;
}

describe("Hermes Conduit provider wait lines", () => {
  it("shows the rate-limit wait instead of a bare Thinking", () => {
    expect(new ClaudeApiRetryLine().observe(wait, true)).toMatchObject([
      {
        type: "timeline",
        item: {
          status: "running",
          detail: { label: "Rate limited, retrying in 60s (attempt 2/3)", text: "429 rate_limit" },
        },
      },
    ]);
  });

  it("ignores a spinner face", () => {
    const status = message({ type: "system", subtype: "status", status: "requesting" });
    expect(new ClaudeApiRetryLine().observe(status, true)).toEqual([]);
  });

  it("ignores a wait line from a turn that is not running", () => {
    expect(new ClaudeApiRetryLine().observe(wait, false)).toEqual([]);
  });

  it.each([
    ["a reply word", message({ type: "stream_event", parent_tool_use_id: null })],
    [
      "a tool start",
      message({
        type: "assistant",
        parent_tool_use_id: null,
        message: { content: [{ type: "tool_use", name: "Bash", id: "t1" }] },
      }),
    ],
  ])("clears the wait on %s", (_, next) => {
    const line = waiting();
    expect(line.observe(next, true)).toMatchObject([{ item: { status: "completed" } }]);
    expect(line.settleFor({ type: "turn_completed", provider: "claude" })).toEqual([]);
  });

  it("clears the wait on the turn failing, and keeps the error when retries run out", () => {
    const line = waiting();
    expect(
      line.settleFor({ type: "turn_failed", provider: "claude", error: "Out of credits" }),
    ).toMatchObject([{ item: { status: "failed", error: "Out of credits" } }]);
    expect(line.settleFor({ type: "turn_completed", provider: "claude" })).toEqual([]);
  });

  it("keeps the line when a status update and a contentless frame follow it", () => {
    const line = waiting();
    const status = message({ type: "system", subtype: "status", status: "requesting" });
    expect(line.observe(status, true)).toEqual([]);
    expect(line.settleFor({ type: "turn_completed", provider: "claude" })).toHaveLength(1);
  });
});
