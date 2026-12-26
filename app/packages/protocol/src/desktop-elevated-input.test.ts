import { describe, expect, test } from "vitest";
import {
  ELEVATED_MAX_WHEEL_NOTCHES,
  elevatedEligible,
  elevatedInputCommand,
  elevatedInputPlaintext,
  elevatedSecureAttentionPlaintext,
} from "./desktop-elevated-input.js";

describe("elevated input plaintext", () => {
  test("pointer presses and releases carry position, button and space; bare moves do not", () => {
    expect(
      elevatedInputCommand({ kind: "pointer", x: 1, y: 2, down: true, space: "normalized" }),
    ).toEqual({ kind: "mouse", action: "down", x: 1, y: 2, button: "left", normalized: true });
    expect(
      elevatedInputCommand({ kind: "pointer", x: 5, y: 6, down: false, button: "right" }),
    ).toEqual({ kind: "mouse", action: "up", x: 5, y: 6, button: "right" });
    expect(elevatedInputCommand({ kind: "pointer", x: 1, y: 2 })).toBeNull();
    expect(elevatedEligible({ kind: "pointer", x: 1, y: 2 })).toBe(false);
  });

  test("keys keep their physical code and add a virtual key for letters and digits", () => {
    expect(elevatedInputCommand({ kind: "key", key: "a", code: "KeyA", down: false })).toEqual({
      kind: "key",
      key: "a",
      code: "KeyA",
      down: false,
      vk: 65,
    });
    expect(elevatedInputCommand({ kind: "key", key: "Escape" })).toEqual({
      kind: "key",
      key: "Escape",
      down: true,
    });
  });

  test("text is normalized and bad text has no command", () => {
    expect(elevatedInputCommand({ kind: "text", text: "a\r\nb" })).toEqual({
      kind: "text",
      text: "a\nb",
    });
    expect(elevatedInputCommand({ kind: "text", text: "\u0007" })).toBeNull();
  });

  test("wheel travel is clamped to what the service accepts and zero is dropped", () => {
    expect(elevatedInputCommand({ kind: "scroll", dx: 4000, dy: -4000 })).toEqual({
      kind: "wheel",
      dx: ELEVATED_MAX_WHEEL_NOTCHES,
      dy: -ELEVATED_MAX_WHEEL_NOTCHES,
    });
    expect(elevatedInputCommand({ kind: "scroll", dx: 0, dy: 0 })).toBeNull();
  });

  test("plaintext is compact JSON under the sealed bound", () => {
    const bytes = elevatedInputPlaintext({ kind: "text", text: "x".repeat(256) })!;
    expect(bytes.length).toBeLessThan(4096);
    expect(JSON.parse(new TextDecoder().decode(bytes))).toMatchObject({ kind: "text" });
  });

  test("secure attention is its own exact event, never a key combination", () => {
    expect(new TextDecoder().decode(elevatedSecureAttentionPlaintext())).toBe('{"kind":"sas"}');
    // No key, chord or text event the viewer can produce yields the sas kind.
    for (const event of [
      { kind: "key", key: "Delete", code: "Delete", down: true },
      { kind: "key", key: "Control", code: "ControlLeft", down: true },
      { kind: "text", text: "sas" },
    ] as const)
      expect(elevatedInputCommand(event)).not.toMatchObject({ kind: "sas" });
  });
});
