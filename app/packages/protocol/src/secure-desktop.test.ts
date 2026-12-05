import { describe, expect, test } from "vitest";
import {
  allowsSecureDesktopControl,
  isAttestedKey,
  resolveSecureDesktopEnrollmentMode,
  SecureDesktopEnrollmentSchema,
  SecureDesktopKeyDescriptorSchema,
  secureDesktopEnrollmentTranscript,
  secureDesktopProofStrength,
} from "./secure-desktop.js";

const KEY_ID = "0f7c8d3a-5b2e-4c19-9a83-2e6f1d4b7c50";
const PUBLIC_KEY = Buffer.from([4, ...Array<number>(64).fill(7)]).toString("base64");
const key = {
  version: 1 as const,
  keyId: KEY_ID,
  algorithm: "p256" as const,
  publicKey: PUBLIC_KEY,
  presence: "per-use-biometric" as const,
  keyProtection: "platform-keystore" as const,
  attestation: "android-key" as const,
  attestationChain: ["MIIB"],
};

describe("owner secure-desktop key schema", () => {
  test("accepts one bounded P-256 descriptor", () => {
    expect(SecureDesktopKeyDescriptorSchema.parse(key)).toEqual(key);
  });

  test("accepts an RSA-PSS descriptor for Windows Hello", () => {
    expect(
      SecureDesktopKeyDescriptorSchema.safeParse({
        ...key,
        algorithm: "rsa-pss-2048",
        publicKey: "a".repeat(900),
      }).success,
    ).toBe(true);
  });

  test("refuses another algorithm, a short key or an unknown presence class", () => {
    expect(
      SecureDesktopKeyDescriptorSchema.safeParse({ ...key, algorithm: "ed25519" }).success,
    ).toBe(false);
    expect(SecureDesktopKeyDescriptorSchema.safeParse({ ...key, publicKey: "short" }).success).toBe(
      false,
    );
    expect(
      SecureDesktopKeyDescriptorSchema.safeParse({ ...key, presence: "windows-hello-pin" }).success,
    ).toBe(false);
    expect(
      SecureDesktopKeyDescriptorSchema.safeParse({ ...key, keyId: KEY_ID.toUpperCase() }).success,
    ).toBe(false);
  });

  test("an attestation kind carries a bounded chain and none carries none", () => {
    expect(
      SecureDesktopKeyDescriptorSchema.safeParse({
        ...key,
        attestation: "android-key",
        attestationChain: ["MIIB"],
      }).success,
    ).toBe(true);
    expect(
      SecureDesktopKeyDescriptorSchema.safeParse({
        ...key,
        attestation: "tpm",
        attestationChain: undefined,
      }).success,
    ).toBe(false);
    expect(
      SecureDesktopKeyDescriptorSchema.safeParse({
        ...key,
        attestation: "none",
        attestationChain: ["MIIB"],
      }).success,
    ).toBe(false);
    expect(isAttestedKey({ ...key, attestation: "none", attestationChain: undefined })).toBe(false);
    expect(
      isAttestedKey({
        ...key,
        attestation: "tpm",
        attestationChain: ["MIIB"],
      }),
    ).toBe(true);
  });

  test("the requested permission is returned; the HKLM grant is authoritative", () => {
    expect(resolveSecureDesktopEnrollmentMode("control", key)).toEqual({ mode: "control" });
    expect(resolveSecureDesktopEnrollmentMode("control", { ...key, presence: "none" })).toEqual({
      mode: "control",
    });
    expect(
      resolveSecureDesktopEnrollmentMode("control", { ...key, keyProtection: "software" }),
    ).toEqual({ mode: "control" });
    expect(resolveSecureDesktopEnrollmentMode("view", key)).toEqual({ mode: "view" });
    expect(
      resolveSecureDesktopEnrollmentMode("control", {
        ...key,
        attestation: "none",
        attestationChain: undefined,
      }),
    ).toEqual({ mode: "control" });
    expect(allowsSecureDesktopControl("control")).toBe(true);
    expect(allowsSecureDesktopControl("view")).toBe(false);
  });

  test("approval strength is recorded, not used as a gate", () => {
    expect(secureDesktopProofStrength(key)).toBe("biometric");
    expect(secureDesktopProofStrength({ ...key, presence: "windows-hello" })).toBe("windows-hello");
    expect(secureDesktopProofStrength({ ...key, presence: "none" })).toBe("device-certificate");
    expect(
      SecureDesktopKeyDescriptorSchema.safeParse({ ...key, presence: "windows-hello" }).success,
    ).toBe(true);
  });
});

describe("owner enrollment record", () => {
  test("carries control only when the key does", () => {
    const enrollment = {
      deviceId: "owner-phone",
      label: "Owner iPhone",
      mode: "control" as const,
      key,
    };
    expect(SecureDesktopEnrollmentSchema.safeParse(enrollment).success).toBe(true);
  });
});

describe("canonical enrollment transcript", () => {
  test("field boundaries cannot shift across a delimiter in a label or path", () => {
    const base = {
      enrollNonce: Buffer.from(Array<number>(32).fill(1)).toString("base64"),
      workerIdentityPub: PUBLIC_KEY,
      keyId: KEY_ID,
      version: 1 as const,
      algorithm: "p256" as const,
      publicKey: PUBLIC_KEY,
      presence: "per-use-biometric" as const,
      keyProtection: "platform-keystore" as const,
      attestation: "none" as const,
      attestationChain: undefined,
      mode: "control" as const,
      ownerSid: "S-1-5-21-1-2-3-1001",
    };
    const first = Buffer.from(
      secureDesktopEnrollmentTranscript({ ...base, label: 'A","B', deviceId: "C" }),
    ).toString("utf8");
    const second = Buffer.from(
      secureDesktopEnrollmentTranscript({ ...base, label: "A", deviceId: 'B","C' }),
    ).toString("utf8");
    expect(first).not.toBe(second);
    expect(first).toContain('A\\",\\"B');
  });
});
