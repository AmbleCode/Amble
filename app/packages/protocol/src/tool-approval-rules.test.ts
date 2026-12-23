import { describe, expect, it } from "vitest";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";

describe("approval rules wire contract", () => {
  it("accepts each operation as sent, and nothing extra", () => {
    for (const operation of [
      { op: "list" },
      { op: "put", rule: "send_*", verb: "ask" },
      { op: "remove", rule: "send_*" },
      { op: "test", tool: "send_email", args: { to: "a@b.example" } },
      { op: "save_expired", agentId: "a1", expiredRequestId: "r1" },
    ]) {
      expect(
        SessionInboundMessageSchema.safeParse({
          type: "approval.rules.request",
          requestId: "q",
          operation,
        }).success,
      ).toBe(true);
    }
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "approval.rules.request",
        requestId: "q",
        operation: { op: "put", rule: "x", verb: "maybe" },
      }).success,
    ).toBe(false);
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "approval.rules.request",
        requestId: "q",
        operation: { op: "list", path: "/etc" },
      }).success,
    ).toBe(false);
  });

  it("accepts a response", () => {
    expect(
      SessionOutboundMessageSchema.safeParse({
        type: "approval.rules.response",
        payload: {
          requestId: "q",
          result: {
            op: "list",
            snapshot: { fileState: "ok", rules: [{ rule: "x", verb: "deny" }], expired: [] },
          },
        },
      }).success,
    ).toBe(true);
  });
});
