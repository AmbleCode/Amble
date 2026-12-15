import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import {
  acceptElevatedCounter,
  elevatedEnrollmentCode,
  elevatedInputNonce,
  elevatedSessionTranscript,
} from "./desktop-elevated-session.js";

const point = (fill: number) => {
  const key = new Uint8Array(65).fill(fill);
  key[0] = 4;
  return key;
};
const session = {
  deviceKey: point(1),
  serviceKey: point(2),
  deviceEphemeral: point(3),
  serviceEphemeral: point(4),
  challenge: new Uint8Array(32).fill(5),
};
const digest = (value: Uint8Array) => createHash("sha256").update(value).digest("hex");

describe("elevated input session encoding", () => {
  test("the signed transcript changes when any bound value changes", () => {
    const seen = new Set([digest(elevatedSessionTranscript("device", session))]);
    for (const name of Object.keys(session) as Array<keyof typeof session>) {
      const changed = Uint8Array.from(session[name]);
      changed[changed.length - 1]! ^= 1;
      seen.add(digest(elevatedSessionTranscript("device", { ...session, [name]: changed })));
    }
    // A service signature can never be replayed as a device signature.
    seen.add(digest(elevatedSessionTranscript("service", session)));
    expect(seen.size).toBe(7);
  });

  test("rejects values of the wrong size or key form", () => {
    for (const bad of [
      { ...session, deviceKey: new Uint8Array(64) },
      { ...session, serviceKey: new Uint8Array(65) },
      { ...session, challenge: new Uint8Array(16) },
    ])
      expect(() => elevatedSessionTranscript("device", bad)).toThrow();
  });

  test("a nonce is unique per direction and counter", () => {
    const nonces = [
      elevatedInputNonce("to-service", 1),
      elevatedInputNonce("to-service", 2),
      elevatedInputNonce("to-device", 1),
    ];
    expect(nonces.every((nonce) => nonce.length === 12)).toBe(true);
    expect(new Set(nonces.map(digest)).size).toBe(3);
    expect(() => elevatedInputNonce("to-service", 0)).toThrow();
    expect(() => elevatedInputNonce("to-service", 2 ** 53)).toThrow();
  });

  test("only a strictly newer counter is accepted", () => {
    expect(acceptElevatedCounter(0, 1)).toBe(true);
    expect(acceptElevatedCounter(5, 9)).toBe(true);
    for (const replayed of [5, 4, 0, -1, 1.5, Number.NaN, 2 ** 53])
      expect(acceptElevatedCounter(5, replayed)).toBe(false);
  });

  test("the enrollment code is short, readable and taken from a full digest", () => {
    const code = elevatedEnrollmentCode(new Uint8Array(32).fill(0xff));
    // 60 bits, so a local program cannot grind a key that shows another device's code.
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(elevatedEnrollmentCode(new Uint8Array(32))).not.toBe(code);
    expect(() => elevatedEnrollmentCode(new Uint8Array(8))).toThrow();
  });
});
