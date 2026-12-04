import { describe, expect, test, vi } from "vitest";
import {
  createSecureDesktopKey,
  planSecureDesktopEnrollment,
  SECURE_DESKTOP_KEY_CREATION_FAILED,
  SECURE_DESKTOP_KEY_EXPORTABLE,
  SECURE_DESKTOP_KEY_INVALID,
  SECURE_DESKTOP_KEY_PROVIDER_UNAVAILABLE,
  SECURE_DESKTOP_VIEW_ONLY_NOT_AVAILABLE,
  type SecureDesktopKeyCandidate,
} from "./key-policy";

const PUBLIC_KEY = Buffer.from([4, ...Array<number>(64).fill(7)]).toString("base64");
const KEY_ID = "0f7c8d3a-5b2e-4c19-9a83-2e6f1d4b7c50";
const candidate = (
  overrides: Partial<SecureDesktopKeyCandidate> = {},
): SecureDesktopKeyCandidate => ({
  keyId: KEY_ID,
  algorithm: "p256",
  publicKey: PUBLIC_KEY,
  presence: "per-use-biometric",
  keyProtection: "platform-keystore",
  attestation: "none",
  exportable: false,
  ...overrides,
});

describe("planSecureDesktopEnrollment", () => {
  test("control needs a platform key with a per-use biometric gesture", () => {
    expect(planSecureDesktopEnrollment("control", candidate())).toMatchObject({
      status: "enrolled",
      mode: "control",
    });
    expect(
      planSecureDesktopEnrollment(
        "control",
        candidate({
          presence: "windows-hello-biometric",
          algorithm: "rsa-pss-2048",
          publicKey: "a".repeat(900),
        }),
      ),
    ).toMatchObject({ status: "enrolled", mode: "control" });
  });

  test("an exportable key is refused even when it claims presence", () => {
    expect(planSecureDesktopEnrollment("control", candidate({ exportable: true }))).toEqual({
      status: "refused",
      code: SECURE_DESKTOP_KEY_EXPORTABLE,
    });
  });

  test("a key without a presence gesture is refused, not silently downgraded", () => {
    expect(planSecureDesktopEnrollment("control", candidate({ presence: "none" }))).toEqual({
      status: "refused",
      code: SECURE_DESKTOP_VIEW_ONLY_NOT_AVAILABLE,
    });
    // v1 has no view-only enrollment at all.
    expect(planSecureDesktopEnrollment("view", candidate())).toEqual({
      status: "refused",
      code: SECURE_DESKTOP_VIEW_ONLY_NOT_AVAILABLE,
    });
  });

  test("a software key is refused even when the platform can ask for presence", () => {
    expect(
      planSecureDesktopEnrollment("control", candidate({ keyProtection: "software" })),
    ).toEqual({ status: "refused", code: SECURE_DESKTOP_VIEW_ONLY_NOT_AVAILABLE });
  });

  test("a malformed public key is refused instead of stored", () => {
    for (const publicKey of [
      "",
      "not-base64",
      `${PUBLIC_KEY}A`,
      Buffer.from([5, 6, 7]).toString("base64"),
    ])
      expect(planSecureDesktopEnrollment("control", candidate({ publicKey }))).toEqual({
        status: "refused",
        code: SECURE_DESKTOP_KEY_INVALID,
      });
  });

  test("an RSA descriptor must carry a bounded key", () => {
    expect(
      planSecureDesktopEnrollment(
        "control",
        candidate({ algorithm: "rsa-pss-2048", publicKey: "a".repeat(900) }),
      ),
    ).toMatchObject({ status: "enrolled", mode: "control" });
    expect(
      planSecureDesktopEnrollment(
        "control",
        candidate({ algorithm: "rsa-pss-2048", publicKey: "a".repeat(10) }),
      ),
    ).toEqual({ status: "refused", code: SECURE_DESKTOP_KEY_INVALID });
  });
});

describe("createSecureDesktopKey", () => {
  test("an absent platform provider is reported, never replaced by a software key", async () => {
    expect(await createSecureDesktopKey(undefined, "control")).toEqual({
      status: "unavailable",
      code: SECURE_DESKTOP_KEY_PROVIDER_UNAVAILABLE,
    });
  });

  test("a provider failure is reported as unavailable", async () => {
    const provider = { create: vi.fn().mockRejectedValue(new Error("keystore locked")) };
    expect(await createSecureDesktopKey(provider, "control")).toEqual({
      status: "unavailable",
      code: SECURE_DESKTOP_KEY_CREATION_FAILED,
    });
  });

  test("a provider's exportable key is refused", async () => {
    const provider = { create: vi.fn().mockResolvedValue(candidate({ exportable: true })) };
    expect(await createSecureDesktopKey(provider, "control")).toEqual({
      status: "created",
      plan: { status: "refused", code: SECURE_DESKTOP_KEY_EXPORTABLE },
    });
  });

  test("a presence-gated platform key can control", async () => {
    const provider = { create: vi.fn().mockResolvedValue(candidate()) };
    expect(await createSecureDesktopKey(provider, "control")).toMatchObject({
      status: "created",
      plan: { status: "enrolled", mode: "control" },
    });
  });
});
