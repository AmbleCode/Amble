import { execFile } from "node:child_process";
import {
  resolveSecureDesktopEnrollmentMode,
  SecureDesktopEnrollmentSchema,
  type SecureDesktopEnrollment,
  type SecureDesktopEnrollmentMode,
} from "@getpaseo/protocol/secure-desktop";

/**
 * Local, elevated enrollment writer for the owner secure-desktop key (ADR
 * draft, section 4). It only ever writes public metadata to the machine store;
 * the private key stays in the viewer's platform keystore.
 *
 * This module never runs on its own. The local desktop app calls it after an
 * explicit owner consent, and the SYSTEM worker reads the result. Nothing here
 * can be reached from a protocol message, the relay or an agent.
 */

export const SECURE_DESKTOP_ENROLLMENT_REQUIRES_ADMIN = "SECURE_DESKTOP_ENROLLMENT_REQUIRES_ADMIN";
export const SECURE_DESKTOP_ENROLLMENT_UNSUPPORTED = "SECURE_DESKTOP_ENROLLMENT_UNSUPPORTED";
export const SECURE_DESKTOP_ENROLLMENT_INVALID_KEY = "SECURE_DESKTOP_ENROLLMENT_INVALID_KEY";
export const SECURE_DESKTOP_ENROLLMENT_WRITE_FAILED = "SECURE_DESKTOP_ENROLLMENT_WRITE_FAILED";

export const SECURE_DESKTOP_ENROLLMENT_ROOT = "HKLM:\\SOFTWARE\\AmbleCode\\OwnerDesktop\\Keys";

const KEY_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAFE_TEXT = /^[A-Za-z0-9 ._()'-]{1,80}$/;

export type SecureDesktopEnrollmentResult =
  | { status: "written"; path: string; mode: SecureDesktopEnrollmentMode }
  | { status: "denied"; code: string };

export interface WindowsSecureDesktopEnrollmentOptions {
  enrollment: SecureDesktopEnrollment;
  /** Result of the caller's own elevation check; never assumed. */
  elevated: boolean;
  platform?: NodeJS.Platform;
  /** Test seam. Runs one fixed executable with a fixed argument array. */
  run?: (file: string, args: string[]) => Promise<void> | void;
}

/** The protected per-key registry path; rejects anything that could escape it. */
export function secureDesktopEnrollmentPath(keyId: string): string | null {
  if (!KEY_ID.test(keyId)) return null;
  return `${SECURE_DESKTOP_ENROLLMENT_ROOT}\\${keyId.toLowerCase()}`;
}

/** What the key is allowed to do after the same descent the app applied. */
export function resolveEnrollmentMode(
  enrollment: SecureDesktopEnrollment,
): SecureDesktopEnrollmentMode {
  return resolveSecureDesktopEnrollmentMode(enrollment.mode, enrollment.key).mode;
}

function quoted(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * The fixed elevated script. It validates again, writes only public metadata,
 * and replaces inherited access with SYSTEM and Administrators.
 */
export function windowsSecureDesktopEnrollmentScript(
  enrollment: SecureDesktopEnrollment,
  mode: SecureDesktopEnrollmentMode = resolveEnrollmentMode(enrollment),
): string {
  return [
    "$ErrorActionPreference = 'Stop'",
    "$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())",
    "if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { exit 2 }",
    `$path = ${quoted(`${SECURE_DESKTOP_ENROLLMENT_ROOT}\\${enrollment.key.keyId}`)}`,
    "New-Item -Path $path -Force | Out-Null",
    `New-ItemProperty -Path $path -Name KeyId -Value ${quoted(enrollment.key.keyId)} -PropertyType String -Force | Out-Null`,
    `New-ItemProperty -Path $path -Name Algorithm -Value ${quoted(enrollment.key.algorithm)} -PropertyType String -Force | Out-Null`,
    `New-ItemProperty -Path $path -Name PublicKey -Value ${quoted(enrollment.key.publicKey)} -PropertyType String -Force | Out-Null`,
    `New-ItemProperty -Path $path -Name Presence -Value ${quoted(enrollment.key.presence)} -PropertyType String -Force | Out-Null`,
    `New-ItemProperty -Path $path -Name HardwareBacked -Value ${enrollment.key.hardwareBacked ? 1 : 0} -PropertyType DWord -Force | Out-Null`,
    `New-ItemProperty -Path $path -Name Mode -Value ${quoted(mode)} -PropertyType String -Force | Out-Null`,
    `New-ItemProperty -Path $path -Name DeviceId -Value ${quoted(enrollment.deviceId)} -PropertyType String -Force | Out-Null`,
    `New-ItemProperty -Path $path -Name Label -Value ${quoted(enrollment.label)} -PropertyType String -Force | Out-Null`,
    "New-ItemProperty -Path $path -Name EnrolledAt -Value ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds()) -PropertyType QWord -Force | Out-Null",
    "$acl = Get-Acl -Path $path",
    "$acl.SetAccessRuleProtection($true, $false)",
    "foreach ($rule in @($acl.Access)) { $acl.RemoveAccessRule($rule) | Out-Null }",
    "$system = New-Object Security.AccessControl.RegistryAccessRule('SYSTEM', 'FullControl', 'Allow')",
    "$admins = New-Object Security.AccessControl.RegistryAccessRule('BUILTIN\\Administrators', 'FullControl', 'Allow')",
    "$acl.AddAccessRule($system)",
    "$acl.AddAccessRule($admins)",
    "Set-Acl -Path $path -AclObject $acl",
  ].join("\n");
}

function defaultRun(file: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { windowsHide: true, timeout: 30_000 }, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

export async function writeWindowsSecureDesktopEnrollment(
  options: WindowsSecureDesktopEnrollmentOptions,
): Promise<SecureDesktopEnrollmentResult> {
  if ((options.platform ?? process.platform) !== "win32")
    return { status: "denied", code: SECURE_DESKTOP_ENROLLMENT_UNSUPPORTED };
  if (!options.elevated)
    return { status: "denied", code: SECURE_DESKTOP_ENROLLMENT_REQUIRES_ADMIN };
  const parsed = SecureDesktopEnrollmentSchema.safeParse(options.enrollment);
  if (!parsed.success) return { status: "denied", code: SECURE_DESKTOP_ENROLLMENT_INVALID_KEY };
  const enrollment = parsed.data;
  if (!secureDesktopEnrollmentPath(enrollment.key.keyId))
    return { status: "denied", code: SECURE_DESKTOP_ENROLLMENT_INVALID_KEY };
  // These values travel inside a fixed script; reject anything that could end
  // a quoted literal or span a line instead of relying on escaping alone.
  if (!SAFE_TEXT.test(enrollment.deviceId) || !SAFE_TEXT.test(enrollment.label))
    return { status: "denied", code: SECURE_DESKTOP_ENROLLMENT_INVALID_KEY };
  const mode = resolveEnrollmentMode(enrollment);
  if (mode === "control" && enrollment.key.presence === "none")
    return { status: "denied", code: SECURE_DESKTOP_ENROLLMENT_INVALID_KEY };
  const command = Buffer.from(
    windowsSecureDesktopEnrollmentScript(enrollment, mode),
    "utf16le",
  ).toString("base64");
  try {
    await (options.run ?? defaultRun)("powershell.exe", [
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      command,
    ]);
    return {
      status: "written",
      path: secureDesktopEnrollmentPath(enrollment.key.keyId)!,
      mode,
    };
  } catch {
    return { status: "denied", code: SECURE_DESKTOP_ENROLLMENT_WRITE_FAILED };
  }
}
