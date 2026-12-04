import { describe, expect, test, vi } from "vitest";
import {
  createSecureDesktopKey,
  planSecureDesktopEnrollment,
  SECURE_DESKTOP_KEY_CREATION_FAILED,
  SECURE_DESKTOP_KEY_EXPORTABLE,
  SECURE_DESKTOP_KEY_INVALID,
  SECURE_DESKTOP_KEY_PROVIDER_UNAVAILABLE,
  type SecureDesktopKeyCandidate,
} from "./key-policy";

const PUBLIC_KEY = "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=";
const KEY_ID = "0f7c8d3a-5b2e-4c19-9a83-2e6f1d4b7c50";
const candidate = (
  overrides: Partial<SecureDesktopKeyCandidate> = {},
): SecureDesktopKeyCandidate => ({
  keyId: KEY_ID,
  publicKey: PUBLIC_KEY,
  presence: "biometric",
  hardwareBacked: true,
  exportable: false,
  ...overrides,
});

describe("planSecureDesktopEnrollment", () => {
  test("control needs a hardware-backed key with a presence gesture", () => {
    expect(planSecureDesktopEnrollment("control", candidate())).toMatchObject({
      status: "enrolled",
      mode: "control",
    });
  });

  test("an exportable key is refused even when it claims presence", () => {
    expect(planSecureDesktopEnrollment("control", candidate({ exportable: true }))).toEqual({
      status: "refused",
      code: SECURE_DESKTOP_KEY_EXPORTABLE,
    });
    expect(planSecureDesktopEnrollment("view", candidate({ exportable: true }))).toEqual({
      status: "refused",
      code: SECURE_DESKTOP_KEY_EXPORTABLE,
    });
  });

  test("a key without a presence gesture may enroll view-only, never control", () => {
    expect(planSecureDesktopEnrollment("control", candidate({ presence: "none" }))).toMatchObject({
      status: "enrolled",
      mode: "view",
      downgraded: "no-presence",
    });
    expect(planSecureDesktopEnrollment("view", candidate({ presence: "none" }))).toMatchObject({
      status: "enrolled",
      mode: "view",
    });
  });

  test("a software key may enroll view-only even when the platform can ask for presence", () => {
    expect(
      planSecureDesktopEnrollment("control", candidate({ hardwareBacked: false })),
    ).toMatchObject({ status: "enrolled", mode: "view", downgraded: "software-key" });
  });

  test("a malformed public key is refused instead of stored", () => {
    for (const publicKey of ["", "not-base64", `${PUBLIC_KEY}A`, "A".repeat(44)])
      expect(planSecureDesktopEnrollment("view", candidate({ publicKey }))).toEqual({
        status: "refused",
        code: SECURE_DESKTOP_KEY_INVALID,
      });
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

  test("a presence-gated hardware key can control", async () => {
    const provider = { create: vi.fn().mockResolvedValue(candidate()) };
    expect(await createSecureDesktopKey(provider, "control")).toMatchObject({
      status: "created",
      plan: { status: "enrolled", mode: "control" },
    });
  });
});
