import { describe, expect, test } from "vitest";
import { SessionInboundMessageSchema, WSOutboundMessageSchema } from "./messages.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

describe("saved checkout vault messages", () => {
  test.each([
    { type: "checkout_vault.list.request", requestId: "r" },
    { type: "checkout_vault.forget.request", requestId: "r", kind: "card", id: "card-1" },
    { type: "checkout_vault.forget.request", requestId: "r", kind: "address", id: "addr-1" },
  ])("registers $type inbound and requires its fields", (request) => {
    expect(SessionInboundMessageSchema.parse(request)).toEqual(request);
    const { requestId: _omit, ...missing } = request;
    expect(SessionInboundMessageSchema.safeParse(missing).success).toBe(false);
  });

  test("forget validates kind and a bounded id", () => {
    const base = { type: "checkout_vault.forget.request", requestId: "r", kind: "card" };
    expect(SessionInboundMessageSchema.safeParse({ ...base, id: "" }).success).toBe(false);
    expect(SessionInboundMessageSchema.safeParse({ ...base, id: "x".repeat(65) }).success).toBe(
      false,
    );
    expect(SessionInboundMessageSchema.safeParse({ ...base, kind: "all", id: "x" }).success).toBe(
      false,
    );
  });

  test.each(["checkout_vault.list.response", "checkout_vault.forget.response"])(
    "%s passes the source and generated validators and carries summaries only",
    (type) => {
      const payload = {
        requestId: "r",
        cards: [
          {
            id: "card-1",
            label: "Personal",
            brand: "Visa",
            holder: "Ada",
            last4: "4242",
            expMonth: 12,
            expYear: 2030,
            savedAt: "2026-12-18T00:00:00.000Z",
          },
        ],
        addresses: [
          {
            id: "addr-1",
            label: "Home",
            name: "Ada",
            line1: "12 Way",
            city: "London",
            postalCode: "SW1A 1AA",
            country: "UK",
            savedAt: "2026-12-18T00:00:00.000Z",
          },
        ],
      };
      const frame = { type: "session", message: { type, payload } };
      expect(WSOutboundMessageSchema.parse(frame)).toEqual(frame);
      expect(validateWSOutboundMessage(frame)).toEqual({ success: true, data: frame, skipped: [] });
      const withNumber = {
        type: "session",
        message: {
          type,
          payload: { ...payload, cards: [{ ...payload.cards[0], number: "4242424242424242" }] },
        },
      };
      // The Zod summaries drop extra fields, so an accidental full number never reaches a reader.
      expect(JSON.stringify(WSOutboundMessageSchema.parse(withNumber))).not.toContain(
        "4242424242424242",
      );
    },
  );
});
