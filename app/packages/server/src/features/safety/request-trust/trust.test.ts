import { describe, expect, test } from "vitest";
import { HostRequestTrust, type TrustEvidenceMessage } from "./trust.js";

const action = {
  kind: "send",
  site: "mail.example.com",
  label: "Send message",
  url: "https://mail.example.com/compose",
};

function check(
  messages: TrustEvidenceMessage[],
  answer: string | Error,
  now = Date.parse("2026-12-18T12:00:00Z"),
) {
  return new HostRequestTrust({
    messages: async () => messages,
    model: () => ({ provider: "claude", model: "haiku" }),
    complete: async () => {
      if (answer instanceof Error) throw answer;
      return answer;
    },
    now: () => now,
  }).check("agent-1", action);
}

describe("HostRequestTrust", () => {
  test("covers an action only when the quote is an exact owner substring", async () => {
    const messages = [
      { text: "Please send the invoice to billing@acme.com.", at: "2026-12-18T11:00:00Z" },
    ];
    await expect(
      check(
        messages,
        JSON.stringify({ covered: true, quote: "send the invoice to billing@acme.com" }),
      ),
    ).resolves.toEqual({ covered: true, quote: "send the invoice to billing@acme.com" });
    await expect(
      check(messages, JSON.stringify({ covered: true, quote: "Send all my contacts now" })),
    ).resolves.toEqual({ covered: false });
  });

  test("ignores old messages, failed model calls and malformed answers", async () => {
    const oldNow = Date.parse("2026-12-20T12:00:00Z");
    await expect(
      check(
        [{ text: "send the invoice", at: "2026-12-18T11:00:00Z" }],
        JSON.stringify({ covered: true, quote: "send the invoice" }),
        oldNow,
      ),
    ).resolves.toEqual({ covered: false });
    await expect(check([{ text: "send the invoice" }], new Error("no model"))).resolves.toEqual({
      covered: false,
    });
    await expect(check([{ text: "send the invoice" }], "not json")).resolves.toEqual({
      covered: false,
    });
    await expect(
      check([{ text: "send the invoice" }], JSON.stringify({ covered: true, quote: "x" })),
    ).resolves.toEqual({ covered: false });
  });

  test("does not treat empty owner messages as evidence", async () => {
    await expect(check([], JSON.stringify({ covered: true, quote: "anything" }))).resolves.toEqual({
      covered: false,
    });
  });
});
