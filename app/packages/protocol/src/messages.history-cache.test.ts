import { describe, expect, it } from "vitest";
import {
  FetchAgentTimelineRequestMessageSchema,
  FetchAgentTimelineResponseMessageSchema,
} from "./messages.js";

const request = {
  type: "fetch_agent_timeline_request",
  requestId: "request-1",
  agentId: "agent-1",
  direction: "tail",
};
const response = {
  type: "fetch_agent_timeline_response",
  payload: {
    requestId: "request-1",
    agentId: "agent-1",
    agent: null,
    direction: "tail",
    projection: "projected",
    epoch: "epoch-1",
    reset: false,
    staleCursor: false,
    gap: false,
    window: { minSeq: 0, maxSeq: 0, nextSeq: 1 },
    startCursor: null,
    endCursor: null,
    hasOlder: false,
    hasNewer: false,
    entries: [],
    error: null,
  },
};

describe("optional history snapshots", () => {
  it("retains authoritative requests and responses from older peers", () => {
    expect(FetchAgentTimelineRequestMessageSchema.parse(request).preferCached).toBeUndefined();
    expect(FetchAgentTimelineResponseMessageSchema.parse(response).payload.cached).toBeUndefined();
  });

  it("preserves explicit cache opt-in and authoritative refresh requests", () => {
    for (const preferCached of [true, false]) {
      expect(
        FetchAgentTimelineRequestMessageSchema.parse({ ...request, preferCached }).preferCached,
      ).toBe(preferCached);
    }
  });

  it("carries the display-only snapshot marker and capture time", () => {
    const cachedAt = "2026-10-07T06:00:00.000Z";
    expect(
      FetchAgentTimelineResponseMessageSchema.parse({
        ...response,
        payload: { ...response.payload, cached: true, cachedAt },
      }).payload,
    ).toMatchObject({ cached: true, cachedAt });
  });

  it("rejects invalid opt-in and snapshot timestamps", () => {
    expect(
      FetchAgentTimelineRequestMessageSchema.safeParse({ ...request, preferCached: "true" })
        .success,
    ).toBe(false);
    expect(
      FetchAgentTimelineResponseMessageSchema.safeParse({
        ...response,
        payload: { ...response.payload, cached: true, cachedAt: "yesterday" },
      }).success,
    ).toBe(false);
  });
});
