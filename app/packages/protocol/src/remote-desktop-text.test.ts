import { describe, expect, test } from "vitest";
import {
  normalizeStreamText,
  StreamInputEventSchema,
  StreamHostCapabilitiesSchema,
} from "./remote-desktop.js";
describe("committed stream text", () => {
  test("preserves complete Unicode and canonicalizes only newlines", () => {
    const unicode = "A!?中한😀e\u0301👨‍👩‍👧‍👦";
    expect(normalizeStreamText(unicode)).toBe(unicode);
    expect(normalizeStreamText("x\r\ny\rz\n")).toBe("x\ny\nz\n");
  });
  test("validates the entire bounded text before it can be injected", () => {
    for (const invalid of [
      "",
      "x\0y",
      "x\ty",
      "\ud800",
      "\udc00",
      "x\ud800y",
      "x".repeat(257),
      "😀".repeat(129),
    ])
      expect(normalizeStreamText(invalid)).toBeNull();
    expect(normalizeStreamText("😀".repeat(128))).toBe("😀".repeat(128));
    expect(
      StreamInputEventSchema.safeParse({ kind: "text", text: "valid", down: true }).success,
    ).toBe(false);
  });
  test("legacy key events and capabilities remain valid, and missing text support stays absent", () => {
    expect(StreamInputEventSchema.parse({ kind: "key", key: "a", down: true })).toEqual({
      kind: "key",
      key: "a",
      down: true,
    });
    expect(
      StreamHostCapabilitiesSchema.parse({ encoders: ["software"] }).textInput,
    ).toBeUndefined();
  });
});
