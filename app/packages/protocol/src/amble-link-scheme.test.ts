import { describe, expect, test } from "vitest";
import { canonicalAmbleLinkScheme } from "./amble-link-scheme.js";

describe("canonicalAmbleLinkScheme", () => {
  test("maps an amble:// link onto the emitted amble:// form", () => {
    expect(canonicalAmbleLinkScheme("amble://owner-lan#pin=abc")).toBe("amble://owner-lan#pin=abc");
  });

  test("is case-insensitive for the scheme and preserves the rest of the link", () => {
    expect(canonicalAmbleLinkScheme("AMBLE://pair#key=Value")).toBe("amble://pair#key=Value");
  });

  test("leaves amble://, amble-foundation:// and non-link text untouched", () => {
    for (const value of [
      "amble://owner-lan#pin=abc",
      "amble-foundation://account/callback",
      "https://app.amblecode.com/#offer=one",
      '{"kind":"amble-owner-lan-v1"}',
    ]) {
      expect(canonicalAmbleLinkScheme(value)).toBe(value);
    }
  });

  test("only rewrites the scheme prefix, not a later amble:// substring", () => {
    expect(canonicalAmbleLinkScheme("amble://h/note?text=amble%3A%2F%2Fx")).toBe(
      "amble://h/note?text=amble%3A%2F%2Fx",
    );
  });
});
