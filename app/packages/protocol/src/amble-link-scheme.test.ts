import { describe, expect, test } from "vitest";
import { canonicalAmbleLinkScheme } from "./amble-link-scheme.js";

describe("canonicalAmbleLinkScheme", () => {
  test("maps an lyre:// link onto the written amble:// form", () => {
    expect(canonicalAmbleLinkScheme("lyre://owner-lan#pin=abc")).toBe("amble://owner-lan#pin=abc");
  });

  test("is case-insensitive for the scheme and preserves the rest of the link", () => {
    expect(canonicalAmbleLinkScheme("LYRE://pair#key=Value")).toBe("amble://pair#key=Value");
  });

  test("leaves amble://, amble-foundation:// and non-link text untouched", () => {
    for (const value of [
      "amble://owner-lan#pin=abc",
      "lyre-foundation://account/callback",
      "https://app.amblecode.com/#offer=one",
      '{"kind":"lyre-owner-lan-v1"}',
    ]) {
      expect(canonicalAmbleLinkScheme(value)).toBe(value);
    }
  });

  test("only rewrites the scheme prefix, not a later lyre:// substring", () => {
    expect(canonicalAmbleLinkScheme("amble://h/note?text=lyre%3A%2F%2Fx")).toBe(
      "amble://h/note?text=lyre%3A%2F%2Fx",
    );
  });
});
