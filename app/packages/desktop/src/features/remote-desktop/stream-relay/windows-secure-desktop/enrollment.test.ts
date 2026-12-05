import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, test, vi } from "vitest";
import type { SecureDesktopEnrollment } from "@getpaseo/protocol/secure-desktop";
import {
  protectedEnrollerPath,
  SECURE_DESKTOP_ENROLLMENT_ENROLLER_MISSING,
  SECURE_DESKTOP_ENROLLMENT_ENROLLER_UNPROTECTED,
  SECURE_DESKTOP_ENROLLMENT_ENROLLER_UNVERIFIED,
  SECURE_DESKTOP_ENROLLMENT_INVALID_KEY,
  SECURE_DESKTOP_ENROLLMENT_REQUIRES_ADMIN,
  SECURE_DESKTOP_ENROLLMENT_UNSUPPORTED,
  SECURE_DESKTOP_ENROLLMENT_WRITE_FAILED,
  secureDesktopEnrollmentPath,
  secureDesktopEnrollmentRequest,
  writeWindowsSecureDesktopEnrollment,
} from "./enrollment.js";

const KEY_ID = "0f7c8d3a-5b2e-4c19-9a83-2e6f1d4b7c50";
const PUBLIC_KEY = Buffer.from([4, ...Array<number>(64).fill(7)]).toString("base64");
const INSTALL_ROOT = "C:\\Program Files\\Amble";
const POSSESSION = { signature: Buffer.from(Array<number>(64).fill(1)).toString("base64") };
const ENROLL_NONCE = Buffer.from(Array<number>(32).fill(3)).toString("base64");
const WORKER_PUB = Buffer.from([4, ...Array<number>(64).fill(9)]).toString("base64");
const OWNER_SID = "S-1-5-21-100-200-300-1001";
const enrollment = (overrides: Partial<SecureDesktopEnrollment> = {}): SecureDesktopEnrollment => ({
  deviceId: "owner-phone",
  label: "Owner iPhone",
  mode: "control",
  key: {
    version: 1,
    keyId: KEY_ID,
    algorithm: "p256",
    publicKey: PUBLIC_KEY,
    presence: "per-use-biometric",
    keyProtection: "platform-keystore",
    attestation: "android-key",
    attestationChain: ["MIIB"],
  },
  ...overrides,
});
type WriteOptions = Omit<
  Parameters<typeof writeWindowsSecureDesktopEnrollment>[0],
  "enrollment"
> & { enrollment?: SecureDesktopEnrollment };
const write = (options: WriteOptions) =>
  writeWindowsSecureDesktopEnrollment({
    enrollment: enrollment(),
    enrollNonce: ENROLL_NONCE,
    workerIdentityPub: WORKER_PUB,
    ownerSid: OWNER_SID,
    possession: POSSESSION,
    verifiedSignature: true,
    ...options,
  });

describe("secureDesktopEnrollmentPath", () => {
  test("accepts a lowercase UUID and rejects path escapes or uppercase ids", () => {
    expect(secureDesktopEnrollmentPath(KEY_ID)).toBe(
      `HKLM:\\SOFTWARE\\AmbleCode\\OwnerDesktop\\Keys\\${KEY_ID}`,
    );
    for (const id of [
      "",
      "..\\evil",
      KEY_ID.toUpperCase(),
      "0f7c8d3a-5b2e-4c19-9a83",
      `${KEY_ID}\\x`,
    ])
      expect(secureDesktopEnrollmentPath(id)).toBeNull();
  });
});

describe("protectedEnrollerPath", () => {
  test("only a fixed helper under Program Files is eligible", () => {
    expect(protectedEnrollerPath(INSTALL_ROOT, "C:\\Program Files")).toBe(
      `${INSTALL_ROOT}\\resources\\native-owner-desktop\\amble-owner-desktop.exe`,
    );
    expect(
      protectedEnrollerPath("C:\\Users\\Jon\\AppData\\Local\\Amble", "C:\\Program Files"),
    ).toBeNull();
    expect(protectedEnrollerPath("C:\\Program FilesEvil\\Amble", "C:\\Program Files")).toBeNull();
  });
});

describe("the enrollment client", () => {
  test("contains no PowerShell or shell-composed command", () => {
    const source = readFileSync(fileURLToPath(new URL("./enrollment.ts", import.meta.url)), "utf8");
    expect(source).not.toMatch(/powershell\.exe/i);
    expect(source).not.toMatch(/EncodedCommand/);
    expect(source).not.toMatch(/\bshell:\s*true/);
  });

  test("sends only bounded public metadata to the native enroller", () => {
    const request = JSON.parse(
      secureDesktopEnrollmentRequest(
        enrollment(),
        { enrollNonce: ENROLL_NONCE, workerIdentityPub: WORKER_PUB, ownerSid: OWNER_SID },
        POSSESSION,
      ),
    );
    expect(request).toMatchObject({
      version: 1,
      operation: "enroll",
      enrollment: { mode: "control", key: { keyId: KEY_ID, algorithm: "p256" } },
      possession: POSSESSION,
      enrollNonce: ENROLL_NONCE,
      workerIdentityPub: WORKER_PUB,
      ownerSid: OWNER_SID,
    });
  });
});

describe("writeWindowsSecureDesktopEnrollment", () => {
  test("other platforms are unsupported", async () => {
    expect(
      await write({
        enrollment: enrollment(),
        elevated: true,
        installRoot: INSTALL_ROOT,
        platform: "darwin",
      }),
    ).toEqual({ status: "denied", code: SECURE_DESKTOP_ENROLLMENT_UNSUPPORTED });
  });

  test("a non-elevated caller never reaches the enroller", async () => {
    const run = vi.fn();
    expect(
      await write({
        enrollment: enrollment(),
        elevated: false,
        installRoot: INSTALL_ROOT,
        platform: "win32",
        run,
      }),
    ).toEqual({ status: "denied", code: SECURE_DESKTOP_ENROLLMENT_REQUIRES_ADMIN });
    expect(run).not.toHaveBeenCalled();
  });

  test("a user-writable install or missing enroller is refused, never replaced by a script", async () => {
    const run = vi.fn();
    expect(
      await write({
        enrollment: enrollment(),
        elevated: true,
        installRoot: "C:\\Users\\Jon\\AppData\\Local\\Amble",
        programFiles: "C:\\Program Files",
        platform: "win32",
        run,
      }),
    ).toEqual({ status: "denied", code: SECURE_DESKTOP_ENROLLMENT_ENROLLER_UNPROTECTED });
    expect(
      await write({
        enrollment: enrollment(),
        elevated: true,
        installRoot: INSTALL_ROOT,
        programFiles: "C:\\Program Files",
        platform: "win32",
        exists: () => false,
        run,
      }),
    ).toEqual({ status: "denied", code: SECURE_DESKTOP_ENROLLMENT_ENROLLER_MISSING });
    expect(run).not.toHaveBeenCalled();
  });

  test("an uppercase key id is refused before any write", async () => {
    const run = vi.fn();
    expect(
      await write({
        enrollment: enrollment({
          key: { ...enrollment().key, keyId: KEY_ID.toUpperCase() },
        }),
        elevated: true,
        installRoot: INSTALL_ROOT,
        programFiles: "C:\\Program Files",
        platform: "win32",
        run,
      }),
    ).toEqual({ status: "denied", code: SECURE_DESKTOP_ENROLLMENT_INVALID_KEY });
    expect(run).not.toHaveBeenCalled();
  });

  test("a valid control enrollment runs the fixed enroller with --enroll", async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    expect(
      await write({
        enrollment: enrollment(),
        elevated: true,
        installRoot: INSTALL_ROOT,
        programFiles: "C:\\Program Files",
        platform: "win32",
        exists: () => true,
        run,
      }),
    ).toEqual({
      status: "written",
      path: `HKLM:\\SOFTWARE\\AmbleCode\\OwnerDesktop\\Keys\\${KEY_ID}`,
      mode: "control",
    });
    expect(run).toHaveBeenCalledOnce();
    const [file, args, input] = run.mock.calls[0]!;
    expect(file).toBe(`${INSTALL_ROOT}\\resources\\native-owner-desktop\\amble-owner-desktop.exe`);
    expect(args).toEqual(["--enroll"]);
    expect(JSON.parse(input as string).enrollment.key.keyId).toBe(KEY_ID);
  });

  test("a control enrollment without presence is written as control and recorded", async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    expect(
      await write({
        enrollment: enrollment({
          key: { ...enrollment().key, presence: "none" },
        }),
        elevated: true,
        installRoot: INSTALL_ROOT,
        programFiles: "C:\\Program Files",
        platform: "win32",
        exists: () => true,
        run,
      }),
    ).toMatchObject({ status: "written", mode: "control" });
    expect(run).toHaveBeenCalledOnce();
  });

  test("a control enrollment without a possession proof is refused", async () => {
    const run = vi.fn();
    expect(
      await write({
        enrollment: enrollment(),
        possession: { signature: "" },
        elevated: true,
        installRoot: INSTALL_ROOT,
        programFiles: "C:\\Program Files",
        platform: "win32",
        run,
      }),
    ).toEqual({ status: "denied", code: SECURE_DESKTOP_ENROLLMENT_INVALID_KEY });
    expect(run).not.toHaveBeenCalled();
  });

  test("a failing enroller is reported, not retried", async () => {
    const run = vi.fn().mockRejectedValue(new Error("cancelled"));
    expect(
      await write({
        enrollment: enrollment(),
        elevated: true,
        installRoot: INSTALL_ROOT,
        programFiles: "C:\\Program Files",
        platform: "win32",
        exists: () => true,
        run,
      }),
    ).toEqual({ status: "denied", code: SECURE_DESKTOP_ENROLLMENT_WRITE_FAILED });
  });
});

test("an unverified enroller signature is refused", async () => {
  const run = vi.fn();
  expect(
    await write({
      enrollment: enrollment(),
      elevated: true,
      installRoot: INSTALL_ROOT,
      programFiles: "C:\\Program Files",
      platform: "win32",
      exists: () => true,
      verifiedSignature: false,
      run,
    }),
  ).toEqual({ status: "denied", code: SECURE_DESKTOP_ENROLLMENT_ENROLLER_UNVERIFIED });
  expect(run).not.toHaveBeenCalled();
});
