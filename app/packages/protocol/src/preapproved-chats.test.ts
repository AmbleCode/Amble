import { describe, expect, it } from "vitest";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";

describe("pre-approved-only chat wire contract", () => {
  it("accepts get and set, and nothing extra", () => {
    for (const operation of [
      { op: "get", agentId: "a" },
      { op: "set", agentId: "a", enabled: true },
    ]) {
      expect(
        SessionInboundMessageSchema.safeParse({
          type: "approval.preapproved.request",
          requestId: "q",
          operation,
        }).success,
      ).toBe(true);
    }
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "approval.preapproved.request",
        requestId: "q",
        operation: { op: "set", agentId: "a", enabled: "yes" },
      }).success,
    ).toBe(false);
  });

  it("accepts a response with a refusal reason", () => {
    expect(
      SessionOutboundMessageSchema.safeParse({
        type: "approval.preapproved.response",
        payload: {
          requestId: "q",
          report: { agentId: "a", enabled: false, items: [], total: 0 },
          refused: "mode_too_open",
        },
      }).success,
    ).toBe(true);
  });
});
