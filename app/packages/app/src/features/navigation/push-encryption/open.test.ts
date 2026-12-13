import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import type { PushEncryption, SealedPush } from "@getpaseo/protocol/push-encryption";
import { openSealedPush, resolveSealedPushTap } from "./open";
import { EMPTY_PUSH_KEY_RING, type PushKeyRing } from "./ring";

// The same vector the host's test decrypts with node:crypto.
const vector = JSON.parse(
  readFileSync(
    new URL("../../../../../protocol/src/push-encryption.vector.json", import.meta.url),
    "utf8",
  ),
) as { key: PushEncryption; envelope: SealedPush; content: { data: Record<string, unknown> } };

const ring: PushKeyRing = {
  ...EMPTY_PUSH_KEY_RING,
  enabled: true,
  preview: "full",
  keys: { "srv-1": vector.key },
};
const sealed = { ambleSealed: vector.envelope };

describe("sealed push on the phone", () => {
  test("opens what the computer sealed", () => {
    expect(openSealedPush(vector.envelope, ring)).toEqual(vector.content);
  });

  test("refuses a changed envelope, an unknown key and another computer's key", () => {
    const last = vector.envelope.ct.at(-2) === "A" ? "B" : "A";
    const changed = `${vector.envelope.ct.slice(0, -2)}${last}${vector.envelope.ct.at(-1)}`;
    expect(openSealedPush({ ...vector.envelope, ct: changed }, ring)).toBeNull();
    expect(openSealedPush({ ...vector.envelope, iat: vector.envelope.iat + 1 }, ring)).toBeNull();
    expect(openSealedPush(vector.envelope, { ...ring, keys: {} })).toBeNull();
    expect(openSealedPush(vector.envelope, { ...ring, keys: { "srv-2": vector.key } })).toBeNull();
  });

  test("approves only what the lock screen showed in full", () => {
    const tap = (preview: PushKeyRing["preview"], actionIdentifier: string) =>
      resolveSealedPushTap({ data: sealed, actionIdentifier }, { ...ring, preview });
    expect(tap("full", "approve")).toEqual({
      data: vector.content.data,
      actionIdentifier: "approve",
    });
    expect(tap("names", "approve").actionIdentifier).toBe("");
    expect(tap("generic", "approve").actionIdentifier).toBe("");
    expect(tap("generic", "deny").actionIdentifier).toBe("deny");
  });

  test("an envelope that does not open routes nowhere", () => {
    expect(
      resolveSealedPushTap({ data: sealed, actionIdentifier: "approve" }, { ...ring, keys: {} }),
    ).toEqual({ data: {}, actionIdentifier: "" });
  });

  test("with encryption on, a readable push opens but cannot answer; with it off, it can", () => {
    const input = { data: vector.content.data, actionIdentifier: "approve" };
    expect(resolveSealedPushTap(input, ring)).toEqual({ ...input, actionIdentifier: "" });
    expect(resolveSealedPushTap(input, EMPTY_PUSH_KEY_RING)).toBe(input);
  });
});
