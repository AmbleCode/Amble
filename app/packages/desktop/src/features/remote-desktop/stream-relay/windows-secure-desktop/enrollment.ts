import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import {
  SecureDesktopEnrollmentSchema,
  resolveSecureDesktopEnrollmentMode,
  type SecureDesktopEnrollment,
  type SecureDesktopEnrollmentMode,
} from "@getpaseo/protocol/secure-desktop";

/**
 * Local, elevated enrollment client for the owner secure-desktop key (ADR,
 * section 4). It never composes a script and never runs PowerShell: it hands a
 * bounded descriptor to the signed native enroller beside the service, which
 * performs the F2 ceremony and writes HKLM with the protected DACL.
 *
 * The native enroller does not exist until slice 4/5. Until then this module
 * refuses; it must never fall back to an unauthenticated or script-based write.
 */

export const SECURE_DESKTOP_ENROLLMENT_REQUIRES_ADMIN = "SECURE_DESKTOP_ENROLLMENT_REQUIRES_ADMIN";
export const SECURE_DESKTOP_ENROLLMENT_UNSUPPORTED = "SECURE_DESKTOP_ENROLLMENT_UNSUPPORTED";
export const SECURE_DESKTOP_ENROLLMENT_INVALID_KEY = "SECURE_DESKTOP_ENROLLMENT_INVALID_KEY";
export const SECURE_DESKTOP_ENROLLMENT_ENROLLER_MISSING =
  "SECURE_DESKTOP_ENROLLMENT_ENROLLER_MISSING";
export const SECURE_DESKTOP_ENROLLMENT_ENROLLER_UNPROTECTED =
  "SECURE_DESKTOP_ENROLLMENT_ENROLLER_UNPROTECTED";
export const SECURE_DESKTOP_ENROLLMENT_ENROLLER_UNVERIFIED =
  "SECURE_DESKTOP_ENROLLMENT_ENROLLER_UNVERIFIED";
export const SECURE_DESKTOP_ENROLLMENT_VIEW_ONLY_UNAVAILABLE =
  "SECURE_DESKTOP_ENROLLMENT_VIEW_ONLY_UNAVAILABLE";
export const SECURE_DESKTOP_ENROLLMENT_WRITE_FAILED = "SECURE_DESKTOP_ENROLLMENT_WRITE_FAILED";

export const SECURE_DESKTOP_ENROLLMENT_ROOT = "HKLM:\\SOFTWARE\\AmbleCode\\OwnerDesktop\\Keys";
export const SECURE_DESKTOP_ENROLLER_RELATIVE_PATH = join(
  "resources",
  "native-owner-desktop",
  "amble-owner-desktop.exe",
);

const KEY_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export type SecureDesktopEnrollmentResult =
  | { status: "written"; path: string; mode: SecureDesktopEnrollmentMode }
  | { status: "denied"; code: string };

export interface WindowsSecureDesktopEnrollmentOptions {
  enrollment: SecureDesktopEnrollment;
  /** Host-generated 32-byte enrollment nonce. */
  enrollNonce: string;
  /** Pinned worker identity public key (P-256 uncompressed point). */
  workerIdentityPub: string;
  /** Interactive session SID, resolved by the host, never the elevated token. */
  ownerSid: string;
  /** Detached proof over the canonical enrollment transcript. */
  possession: { signature: string };
  /** Result of the caller's own elevation check; the enroller checks again. */
  elevated: boolean;
  /** Program Files root of the all-users install. Required; never from env. */
  installRoot: string;
  programFiles?: string;
  /** Result of the caller's Authenticode check; the enroller checks again. */
  verifiedSignature?: boolean;
  platform?: NodeJS.Platform;
  /** Test seams; neither is allowed to reach a shell. */
  exists?: (path: string) => boolean;
  run?: (file: string, args: string[], input: string) => Promise<void> | void;
}

/** Lowercase UUID only; it becomes a registry subkey name. */
export function secureDesktopEnrollmentPath(keyId: string): string | null {
  if (!KEY_ID.test(keyId)) return null;
  return `${SECURE_DESKTOP_ENROLLMENT_ROOT}\\${keyId}`;
}

/**
 * The only executable allowed to write the key. It must be the signed, fixed
 * helper under the all-users Program Files install, never a user-writable copy.
 */
export function protectedEnrollerPath(
  installRoot: string,
  programFiles: string | undefined,
): string | null {
  if (!installRoot || !programFiles) return null;
  const root = resolve(installRoot);
  const protectedRoot = resolve(programFiles);
  if (!root.toLowerCase().startsWith(`${protectedRoot.toLowerCase()}${sep}`)) return null;
  return join(root, SECURE_DESKTOP_ENROLLER_RELATIVE_PATH);
}

/** What the native enroller receives. Public metadata, nonce and one proof. */
export function secureDesktopEnrollmentRequest(
  enrollment: SecureDesktopEnrollment,
  fields: { enrollNonce: string; workerIdentityPub: string; ownerSid: string },
  possession: { signature: string },
): string {
  return JSON.stringify({
    version: 1,
    operation: "enroll",
    enrollment,
    enrollNonce: fields.enrollNonce,
    workerIdentityPub: fields.workerIdentityPub,
    ownerSid: fields.ownerSid,
    possession,
  });
}

function defaultRun(file: string, args: string[], input: string): Promise<void> {
  return new Promise((resolveRun, reject) => {
    const child = spawn(file, args, {
      windowsHide: true,
      stdio: ["pipe", "ignore", "ignore"],
      shell: false,
    });
    child.once("error", reject);
    child.once("exit", (code) => {
      if (code === 0) resolveRun();
      else reject(new Error(`enroller exited ${code}`));
    });
    child.stdin.end(input);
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
  const path = secureDesktopEnrollmentPath(enrollment.key.keyId);
  if (!path) return { status: "denied", code: SECURE_DESKTOP_ENROLLMENT_INVALID_KEY };
  const mode = resolveSecureDesktopEnrollmentMode(enrollment.mode, enrollment.key).mode;
  if (mode !== "control")
    return {
      status: "denied",
      code: SECURE_DESKTOP_ENROLLMENT_VIEW_ONLY_UNAVAILABLE,
    };
  if (!options.possession.signature)
    return { status: "denied", code: SECURE_DESKTOP_ENROLLMENT_INVALID_KEY };
  if (!options.enrollNonce || !options.workerIdentityPub || !options.ownerSid)
    return { status: "denied", code: SECURE_DESKTOP_ENROLLMENT_INVALID_KEY };
  const enroller = protectedEnrollerPath(options.installRoot, options.programFiles);
  if (!enroller) return { status: "denied", code: SECURE_DESKTOP_ENROLLMENT_ENROLLER_UNPROTECTED };
  if (!(options.exists ?? existsSync)(enroller))
    return { status: "denied", code: SECURE_DESKTOP_ENROLLMENT_ENROLLER_MISSING };
  if (options.verifiedSignature !== true)
    return { status: "denied", code: SECURE_DESKTOP_ENROLLMENT_ENROLLER_UNVERIFIED };
  try {
    await (options.run ?? defaultRun)(
      enroller,
      ["--enroll"],
      secureDesktopEnrollmentRequest(
        enrollment,
        {
          enrollNonce: options.enrollNonce,
          workerIdentityPub: options.workerIdentityPub,
          ownerSid: options.ownerSid,
        },
        options.possession,
      ),
    );
    return { status: "written", path, mode };
  } catch {
    return { status: "denied", code: SECURE_DESKTOP_ENROLLMENT_WRITE_FAILED };
  }
}
