import { describe, expect, test } from "vitest";
import { IdentityChallengeRequestSchema } from "./client-identity.js";
import {
  allowsSecureDesktopControl,
  resolveSecureDesktopEnrollmentMode,
  SecureDesktopEnrollmentSchema,
  SecureDesktopKeyDescriptorSchema,
} from "./secure-desktop.js";

const KEY_ID = "0f7c8d3a-5b2e-4c19-9a83-2e6f1d4b7c50";
const PUBLIC_KEY = "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=";
const key = {
  version: 1 as const,
  keyId: KEY_ID,
  algorithm: "ed25519" as const,
  publicKey: PUBLIC_KEY,
  presence: "windows-hello" as const,
  hardwareBacked: true,
};

describe("owner secure-desktop key schema", () => {
  test("accepts one bounded Ed25519 descriptor", () => {
    expect(SecureDesktopKeyDescriptorSchema.parse(key)).toEqual(key);
  });

  test("refuses another algorithm, a short key or an unknown presence class", () => {
    expect(SecureDesktopKeyDescriptorSchema.safeParse({ ...key, algorithm: "rsa" }).success).toBe(
      false,
    );
    expect(SecureDesktopKeyDescriptorSchema.safeParse({ ...key, publicKey: "short" }).success).toBe(
      false,
    );
    expect(
      SecureDesktopKeyDescriptorSchema.safeParse({ ...key, presence: "none-of-these" }).success,
    ).toBe(false);
    expect(SecureDesktopKeyDescriptorSchema.safeParse({ ...key, keyId: "../escape" }).success).toBe(
      false,
    );
  });

  test("a control enrollment carries control authority; view-only never does", () => {
    const enrollment = {
      deviceId: "owner-phone",
      label: "Owner's iPhone",
      mode: "control" as const,
      key,
    };
    expect(SecureDesktopEnrollmentSchema.safeParse(enrollment).success).toBe(true);
    expect(allowsSecureDesktopControl("control")).toBe(true);
    expect(allowsSecureDesktopControl("view")).toBe(false);
  });

  test("control descends to view when the key cannot prove presence or hardware", () => {
    expect(resolveSecureDesktopEnrollmentMode("control", key)).toEqual({ mode: "control" });
    expect(resolveSecureDesktopEnrollmentMode("control", { ...key, presence: "none" })).toEqual({
      mode: "view",
      downgraded: "no-presence",
    });
    expect(
      resolveSecureDesktopEnrollmentMode("control", { ...key, hardwareBacked: false }),
    ).toEqual({ mode: "view", downgraded: "software-key" });
    expect(resolveSecureDesktopEnrollmentMode("view", key)).toEqual({ mode: "view" });
  });
});

describe("pairing identity carries the key additively", () => {
  test("an old identity challenge without a secure key still parses", () => {
    const base = {
      type: "lyre.identity.challenge" as const,
      operation: "owner.enroll" as const,
      authorityDigest: `${"A".repeat(86)}==`,
      publicKey: PUBLIC_KEY,
    };
    expect(IdentityChallengeRequestSchema.safeParse(base).success).toBe(true);
    expect(
      IdentityChallengeRequestSchema.safeParse({ ...base, secureDesktopKey: key }).success,
    ).toBe(true);
    expect(
      IdentityChallengeRequestSchema.safeParse({ ...base, secureDesktopKey: { version: 2 } })
        .success,
    ).toBe(false);
  });
});
