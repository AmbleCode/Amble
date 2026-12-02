import { expect, test } from "vitest";
import { redactImageInputEvent, redactImageInputHints } from "./redact-input-hints.js";

const suffix = `/owner-${"a".repeat(32)}/request-${"b".repeat(32)}/${"c".repeat(64)}.png`;
const hint = (root: string) => `[Image available at: ${root}${suffix}]`;

test("redacts only complete generated input hints and preserves CRLF/adjacent text", () => {
  expect(
    redactImageInputHints(
      `before${hint("C:/private ] inputs")}after\r\n${hint("/private")}\r\nend`,
    ),
  ).toBe("before[Image attached]after\r\n[Image attached]\r\nend");
  expect(redactImageInputHints(hint("C:/private").replaceAll("/", "\\"))).toBe("[Image attached]");
  expect(redactImageInputHints(`[Image available at: C:/ordinary.png]${hint("C:/private")}`)).toBe(
    "[Image available at: C:/ordinary.png][Image attached]",
  );
});

test.each([
  hint("relative"),
  hint("https://example.test"),
  hint("C:/private").replace("owner-", "output-"),
  hint("C:/private").replace("a".repeat(32), "a".repeat(31)),
  hint("C:/private").replace("c".repeat(64), "C".repeat(64)),
  hint("C:/private").replace(".png", ".gif"),
  "[Image available at: C:/paseo-attachments/image.png]",
  `[Image available at: C:/private\r\n${suffix}]`,
])("preserves malformed or unrelated near-match %s", (text) => {
  expect(redactImageInputHints(text)).toBe(text);
});

test("does not rewrite assistant/output events or mutate the stored native entry", () => {
  const user = {
    type: "timeline" as const,
    provider: "pi",
    item: { type: "user_message" as const, text: hint("C:/private") },
  };
  const assistant = { ...user, item: { type: "assistant_message" as const, text: user.item.text } };
  expect(redactImageInputEvent(user)).toMatchObject({ item: { text: "[Image attached]" } });
  expect(user.item.text).toBe(hint("C:/private"));
  expect(redactImageInputEvent(assistant)).toBe(assistant);
});
