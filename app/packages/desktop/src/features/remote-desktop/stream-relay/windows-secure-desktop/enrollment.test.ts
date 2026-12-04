import { describe, expect, test, vi } from "vitest";
import type { SecureDesktopEnrollment } from "@getpaseo/protocol/secure-desktop";
import {
  SECURE_DESKTOP_ENROLLMENT_INVALID_KEY,
  SECURE_DESKTOP_ENROLLMENT_REQUIRES_ADMIN,
  SECURE_DESKTOP_ENROLLMENT_UNSUPPORTED,
  SECURE_DESKTOP_ENROLLMENT_WRITE_FAILED,
  secureDesktopEnrollmentPath,
  windowsSecureDesktopEnrollmentScript,
  writeWindowsSecureDesktopEnrollment,
} from "./enrollment.js";

const KEY_ID = "0f7c8d3a-5b2e-4c19-9a83-2e6f1d4b7c50";
const PUBLIC_KEY = "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=";
const enrollment = (overrides: Partial<SecureDesktopEnrollment> = {}): SecureDesktopEnrollment => ({
  deviceId: "owner-phone",
  label: "Owner's iPhone",
  mode: "control",
  key: {
    version: 1,
    keyId: KEY_ID,
    algorithm: "ed25519",
    publicKey: PUBLIC_KEY,
    presence: "biometric",
    hardwareBacked: true,
  },
  ...overrides,
});

describe("secureDesktopEnrollmentPath", () => {
  test("builds a protected per-key HKLM path and rejects a path escape", () => {
    expect(secureDesktopEnrollmentPath(KEY_ID.toUpperCase())).toBe(
      `HKLM:\\SOFTWARE\\AmbleCode\\OwnerDesktop\\Keys\\${KEY_ID}`,
    );
    for (const id of ["", "..\\evil", "0f7c8d3a-5b2e-4c19-9a83", `${KEY_ID}\\x`])
      expect(secureDesktopEnrollmentPath(id)).toBeNull();
  });
});

describe("windowsSecureDesktopEnrollmentScript", () => {
  const script = windowsSecureDesktopEnrollmentScript(enrollment());

  test("the elevated writer protects the key with SYSTEM and Administrators only", () => {
    expect(script).toContain("SetAccessRuleProtection($true, $false)");
    expect(script).toContain(
      "Security.AccessControl.RegistryAccessRule('SYSTEM', 'FullControl', 'Allow')",
    );
    expect(script).toContain(
      "Security.AccessControl.RegistryAccessRule('BUILTIN\\Administrators', 'FullControl', 'Allow')",
    );
    expect(script).not.toContain("Everyone");
    expect(script).not.toContain("Authenticated Users");
    expect(script).not.toContain("BUILTIN\\Users");
  });

  test("it refuses to run unless the caller is elevated", () => {
    expect(script).toContain("IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)");
    expect(script).toContain("exit 2");
  });

  test("it writes public metadata only and never a private key", () => {
    expect(script).toContain("Name PublicKey");
    expect(script).toContain("Name Presence");
    expect(script).toContain("Name HardwareBacked");
    expect(script).toContain("Name Mode");
    expect(script).not.toContain("PrivateKey");
    expect(script).not.toContain("pfx");
    expect(script).not.toContain("Export");
  });
});

describe("writeWindowsSecureDesktopEnrollment", () => {
  test("other platforms are unsupported", async () => {
    expect(
      await writeWindowsSecureDesktopEnrollment({
        enrollment: enrollment(),
        elevated: true,
        platform: "darwin",
      }),
    ).toEqual({ status: "denied", code: SECURE_DESKTOP_ENROLLMENT_UNSUPPORTED });
  });

  test("a non-elevated caller cannot write the key", async () => {
    const run = vi.fn();
    expect(
      await writeWindowsSecureDesktopEnrollment({
        enrollment: enrollment(),
        elevated: false,
        platform: "win32",
        run,
      }),
    ).toEqual({ status: "denied", code: SECURE_DESKTOP_ENROLLMENT_REQUIRES_ADMIN });
    expect(run).not.toHaveBeenCalled();
  });

  test("an unsafe label or key id is refused before PowerShell runs", async () => {
    const run = vi.fn();
    for (const bad of [
      enrollment({ label: "Owner'; Remove-Item -Recurse C:\\ '" }),
      enrollment({ key: { ...enrollment().key, keyId: "not-a-uuid" } }),
    ]) {
      expect(
        await writeWindowsSecureDesktopEnrollment({
          enrollment: bad,
          elevated: true,
          platform: "win32",
          run,
        }),
      ).toEqual({ status: "denied", code: SECURE_DESKTOP_ENROLLMENT_INVALID_KEY });
    }
    expect(run).not.toHaveBeenCalled();
  });

  test("a control enrollment without presence is written view-only, never as control", async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    const result = await writeWindowsSecureDesktopEnrollment({
      enrollment: enrollment({
        key: { ...enrollment().key, presence: "none" },
      }),
      elevated: true,
      platform: "win32",
      run,
    });
    expect(result).toMatchObject({ status: "written", mode: "view" });
    const encoded = run.mock.calls[0]?.[1]?.at(-1) as string;
    const script = Buffer.from(encoded, "base64").toString("utf16le");
    expect(script).toContain("'view'");
  });

  test("a valid control enrollment runs one fixed PowerShell command and reports its path", async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    expect(
      await writeWindowsSecureDesktopEnrollment({
        enrollment: enrollment(),
        elevated: true,
        platform: "win32",
        run,
      }),
    ).toEqual({
      status: "written",
      path: `HKLM:\\SOFTWARE\\AmbleCode\\OwnerDesktop\\Keys\\${KEY_ID}`,
      mode: "control",
    });
    expect(run).toHaveBeenCalledOnce();
    const [file, args] = run.mock.calls[0]!;
    expect(file).toBe("powershell.exe");
    expect(args.slice(0, 3)).toEqual(["-NoProfile", "-NonInteractive", "-EncodedCommand"]);
    const script = Buffer.from(args[3]!, "base64").toString("utf16le");
    expect(script).toContain("SetAccessRuleProtection");
    expect(script).toContain(PUBLIC_KEY);
  });

  test("a failing elevated step is reported, not retried", async () => {
    const run = vi.fn().mockRejectedValue(new Error("cancelled"));
    expect(
      await writeWindowsSecureDesktopEnrollment({
        enrollment: enrollment(),
        elevated: true,
        platform: "win32",
        run,
      }),
    ).toEqual({ status: "denied", code: SECURE_DESKTOP_ENROLLMENT_WRITE_FAILED });
  });
});
