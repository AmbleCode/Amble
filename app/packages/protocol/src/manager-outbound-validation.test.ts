import { describe, expect, it } from "vitest";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

const response = {
  type: "session",
  message: {
    type: "manager.response",
    payload: {
      requestId: "request",
      result: {
        ok: false,
        code: "MANAGER_UNAVAILABLE",
        message: "Manager is unavailable.",
        uncertain: false,
      },
    },
  },
};

describe("Receiving Manager canonical response boundary", () => {
  it("receives a genuine boolean failure result through the SDK's validation entry", () => {
    // A successful read also lists the unknown variants it skipped: none here.
    expect(validateWSOutboundMessage(response)).toEqual({
      success: true,
      data: response,
      skipped: [],
    });
  });

  it.each(["false", "true", 0, null, undefined])(
    "denies a malformed boolean discriminator %s",
    (ok) => {
      const message = {
        ...response.message,
        payload: {
          ...response.message.payload,
          result: { ...response.message.payload.result, ok },
        },
      };
      expect(validateWSOutboundMessage({ ...response, message }).success).toBe(false);
    },
  );

  it("retains the closed result and full envelope instead of accepting unrecognized authority", () => {
    const message = {
      ...response.message,
      payload: {
        ...response.message.payload,
        result: { ...response.message.payload.result, ownerCredential: "undeclared" },
      },
    };
    expect(validateWSOutboundMessage({ ...response, message }).success).toBe(false);
    expect(
      validateWSOutboundMessage({ ...response, message: { ...response.message, granted: true } })
        .success,
    ).toBe(false);
    expect(validateWSOutboundMessage({ ...response, granted: true })).toEqual({
      success: true,
      data: response,
      skipped: [],
    });
  });

  it("validates peer administration through the same canonical closed response family", () => {
    const message = {
      type: "manager.peer.response",
      payload: { requestId: "request", result: { kind: "saved" } },
    };
    expect(validateWSOutboundMessage({ type: "session", message }).success).toBe(true);
    expect(
      validateWSOutboundMessage({
        type: "session",
        message: {
          ...message,
          payload: { ...message.payload, result: { kind: "saved", approved: true } },
        },
      }).success,
    ).toBe(false);
  });
});
