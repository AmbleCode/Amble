import { describe, expect, test } from "vitest";
import {
  UsageHistoryGetRequestMessageSchema,
  UsageHistoryGetResponseMessageSchema,
  UsageHistorySummary,
} from "./usage-history.js";

const request = {
  type: "usage.history.get.request",
  requestId: "req-1",
  since: "2026-12-11T00:00:00.000Z",
  until: "2026-12-18T00:00:00.000Z",
  resolution: "day",
  timeZone: "UTC",
};

const summary = {
  readAt: "2026-12-18T00:00:00.000Z",
  resolution: "day",
  timeZone: "UTC",
  buckets: [],
  sources: [],
  pricing: { status: "cached", fetchedAt: null, knownModels: 1 },
  scanDurationMs: 0,
};

describe("usage history protocol", () => {
  test("accepts a bounded history request", () => {
    expect(UsageHistoryGetRequestMessageSchema.parse(request)).toEqual(request);
  });

  test("rejects a non-ISO or missing time window", () => {
    expect(
      UsageHistoryGetRequestMessageSchema.safeParse({ ...request, since: "yesterday" }).success,
    ).toBe(false);
    expect(
      UsageHistoryGetRequestMessageSchema.safeParse({ ...request, until: undefined }).success,
    ).toBe(false);
  });

  test("carries an optional error and summary in the response", () => {
    const ok = UsageHistoryGetResponseMessageSchema.parse({
      type: "usage.history.get.response",
      payload: { requestId: "req-1", summary, error: null },
    });
    expect(ok.payload.summary?.readAt).toBe(summary.readAt);

    const failed = UsageHistoryGetResponseMessageSchema.parse({
      type: "usage.history.get.response",
      payload: { requestId: "req-1", summary: null, error: "Could not read transcripts" },
    });
    expect(failed.payload.error).toBe("Could not read transcripts");
    expect(UsageHistorySummary.parse(summary).buckets).toEqual([]);
  });
});
