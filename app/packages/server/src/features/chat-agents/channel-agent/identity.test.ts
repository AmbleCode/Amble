import { describe, expect, it } from "vitest";
import { canonicalSenderId, senderListed } from "./identity.js";

describe("sender identity aliasing", () => {
  it("matches a WhatsApp number however it was typed", () => {
    expect(senderListed("whatsapp-cloud", ["+1 (555) 123-4567"], "15551234567")).toBe(true);
    expect(senderListed("whatsapp-cloud", ["15551234567"], "15559999999")).toBe(false);
    expect(canonicalSenderId("whatsapp-cloud", "not a number")).toBe("not a number");
  });
  it("keeps exact ids on every other platform", () => {
    expect(senderListed("telegram", ["+15551234567"], "15551234567")).toBe(false);
    expect(senderListed("matrix", ["@a:b.org"], "@a:b.org")).toBe(true);
  });
});
