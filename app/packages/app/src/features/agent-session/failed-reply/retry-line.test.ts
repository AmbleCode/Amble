// hermes-conduit: retry receipt cases (hermes-agent tests/agent/test_turn_retry_receipt.py, MIT),
// read through Amble's retry row.
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import { describe, expect, it } from "vitest";
import { retryLineDetail } from "./retry-line";

const detail: ToolCallDetail = {
  type: "plain_text",
  label: "Retrying in 4s (attempt 2/3)",
  text: "529 overloaded",
};
const open = {
  source: "claude_api_retry",
  attempt: 2,
  maxRetries: 3,
  delaySeconds: 4,
};

function labelOf(status: string, metadata: Record<string, unknown>) {
  const result = retryLineDetail({ status, detail, metadata });
  return result.type === "plain_text" ? result.label : undefined;
}

describe("retry row for a closed episode", () => {
  it("names the attempts and the time waited when the episode was repaired", () => {
    expect(
      labelOf("completed", {
        ...open,
        attempts: 2,
        waitedSeconds: 6,
        resolution: "repaired",
      }),
    ).toBe("Reconnected (attempts: 2, waited 6s)");
  });

  it("says it gave up when the retries ran out, and stopped when the turn was canceled", () => {
    expect(labelOf("failed", { ...open, attempts: 3, waitedSeconds: 14 })).toBe(
      "Gave up (attempts: 3, waited 14s)",
    );
    expect(labelOf("canceled", { ...open, attempts: 1, waitedSeconds: 4 })).toBe(
      "Stopped (attempts: 1, waited 4s)",
    );
  });

  it("keeps the older wording for rows saved without counts", () => {
    expect(labelOf("completed", open)).toBe("Reconnected");
    expect(labelOf("failed", open)).toBe("Retrying in 4s (attempt 2/3)");
  });

  it("keeps the latest attempt while the episode is open", () => {
    expect(labelOf("running", { ...open, attempts: 2, waitedSeconds: 6 })).toBe(
      "Retrying in 4s (attempt 2/3)",
    );
  });
});
