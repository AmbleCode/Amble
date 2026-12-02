import { describe, expect, test } from "vitest";
import type { StreamItem } from "@/types/stream";
import { APPROX_CHARS_PER_TOKEN, estimateAgentThroughput, formatAgentThroughput } from "./model";

const START = new Date("2026-10-26T12:00:00.000Z");
const at = (ms: number) => new Date(START.getTime() + ms);

function assistant(text: string, ms: number): StreamItem {
  return {
    kind: "assistant_message",
    id: `assistant-${ms}`,
    text,
    timestamp: at(ms),
  };
}

function thought(text: string, ms: number): StreamItem {
  return {
    kind: "thought",
    id: `thought-${ms}`,
    text,
    timestamp: at(ms),
    status: "ready",
  };
}

describe("estimateAgentThroughput", () => {
  test("is unavailable without an open turn or before the first second", () => {
    expect(
      estimateAgentThroughput({ startedAt: null, items: [], now: START.getTime() }),
    ).toBeNull();
    expect(
      estimateAgentThroughput({
        startedAt: START,
        items: [assistant("hello", 100)],
        now: START.getTime() + 500,
      }),
    ).toBeNull();
  });

  test("counts assistant and reasoning text from the open turn only", () => {
    const rate = estimateAgentThroughput({
      startedAt: START,
      items: [
        assistant("from an earlier turn", -5000),
        assistant("x".repeat(72), 1000),
        thought("y".repeat(36), 2000),
        {
          kind: "user_message",
          id: "user",
          text: "z".repeat(10_000),
          timestamp: at(500),
        },
      ],
      now: START.getTime() + 4000,
    });

    expect(rate).toBeCloseTo((72 + 36) / APPROX_CHARS_PER_TOKEN / 4, 6);
  });

  test("uses the recorded end of a finished turn instead of the current time", () => {
    const rate = estimateAgentThroughput({
      startedAt: START,
      endedAt: START.getTime() + 2000,
      items: [assistant("x".repeat(72), 1000)],
      now: START.getTime() + 60_000,
    });

    expect(rate).toBeCloseTo(72 / APPROX_CHARS_PER_TOKEN / 2, 6);
  });

  test("rounds the label and keeps an estimate mark", () => {
    expect(formatAgentThroughput(42.4)).toBe("~42 tok/s");
    expect(formatAgentThroughput(0.1)).toBe("~1 tok/s");
    expect(formatAgentThroughput(null)).toBeNull();
  });
});
